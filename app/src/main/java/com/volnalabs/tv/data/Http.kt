package com.volnalabs.tv.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import java.io.BufferedInputStream
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicReference
import java.util.zip.GZIPInputStream

/** Сервер ответил кодом ошибки: по нему интерфейс объясняет, что не так со ссылкой. */
class StatusException(val code: Int) : IOException("сервер ответил $code")

object Http {
    const val USER_AGENT = "IPTV/1.0 (Android TV)"

    /**
     * Открывает поток по ссылке. Сам проходит редиректы (в том числе http↔https,
     * которые HttpURLConnection не обрабатывает) и распаковывает gzip, если файл сжат.
     */
    fun open(url: String, readTimeoutMs: Int = 60_000): InputStream =
        openInternal(url, readTimeoutMs, activeConn = null, onHop = null)

    fun readText(url: String): String = open(url).use { it.readBytes().toString(Charsets.UTF_8) }

    /** Корутинная загрузка текста: при отмене Job сокет немедленно закрывается. */
    suspend fun readTextCancellable(url: String, readTimeoutMs: Int = 60_000): String =
        useStream(url, readTimeoutMs) { it.readBytes().toString(Charsets.UTF_8) }

    /** Открывает поток с привязкой к отмене текущей корутины и гарантированным disconnect(). */
    suspend fun <T> useStream(url: String, readTimeoutMs: Int = 60_000, block: (InputStream) -> T): T {
        val ctx = currentCoroutineContext()
        ctx.ensureActive()
        val activeConn = AtomicReference<HttpURLConnection?>(null)
        val handle = ctx[Job]?.invokeOnCompletion { cause ->
            if (cause is CancellationException) {
                runCatching { activeConn.getAndSet(null)?.disconnect() }
            }
        }
        try {
            val stream = openInternal(url, readTimeoutMs, activeConn) { ctx.ensureActive() }
            return stream.use { input ->
                val result = block(input)
                ctx.ensureActive()
                result
            }
        } catch (e: Throwable) {
            // Если корутина уже отменена, пробрасываем CancellationException вместо IOException от закрытого сокета
            ctx.ensureActive()
            throw e
        } finally {
            handle?.dispose()
            runCatching { activeConn.getAndSet(null)?.disconnect() }
        }
    }

    private fun openInternal(
        url: String,
        readTimeoutMs: Int,
        activeConn: AtomicReference<HttpURLConnection?>?,
        onHop: (() -> Unit)?,
    ): InputStream {
        var current = url
        repeat(8) {
            onHop?.invoke()
            val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = readTimeoutMs
                instanceFollowRedirects = false
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty("Accept-Encoding", "gzip")
            }
            activeConn?.set(conn)
            val code = try {
                conn.responseCode
            } catch (e: Throwable) {
                activeConn?.compareAndSet(conn, null)
                runCatching { conn.disconnect() }
                throw e
            }
            if (code in 300..399) {
                val location = conn.getHeaderField("Location")
                activeConn?.compareAndSet(conn, null)
                runCatching { conn.disconnect() }
                if (location.isNullOrBlank()) throw IOException("Редирект без адреса ($code)")
                current = URL(URL(current), location).toString()
                return@repeat
            }
            if (code !in 200..299) {
                activeConn?.compareAndSet(conn, null)
                runCatching { conn.disconnect() }
                throw StatusException(code)
            }
            return try {
                val body = maybeGunzip(conn.inputStream)
                object : FilterInputStream(body) {
                    override fun close() {
                        try {
                            super.close()
                        } finally {
                            activeConn?.compareAndSet(conn, null)
                            runCatching { conn.disconnect() }
                        }
                    }
                }
            } catch (e: Throwable) {
                activeConn?.compareAndSet(conn, null)
                runCatching { conn.disconnect() }
                throw e
            }
        }
        throw IOException("Слишком много перенаправлений")
    }

    /** Распаковывает gzip по сигнатуре 1F 8B, независимо от заголовков сервера. */
    fun maybeGunzip(input: InputStream): InputStream {
        val buffered = BufferedInputStream(input, 64 * 1024)
        buffered.mark(2)
        val b1 = buffered.read()
        val b2 = buffered.read()
        buffered.reset()
        return if (b1 == 0x1f && b2 == 0x8b) BufferedInputStream(GZIPInputStream(buffered, 64 * 1024), 64 * 1024) else buffered
    }
}
