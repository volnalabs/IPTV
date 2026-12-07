package com.volnalabs.tv.remote

import android.graphics.Bitmap
import android.graphics.Color
import android.util.Log
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import kotlin.concurrent.thread

/**
 * Локальный веб-сервер Android TV для приёма ссылок с телефона по QR-коду:
 * открывается страница на телефоне в той же сети, можно отправить плейлист,
 * отдельную ссылку на телепрограмму (EPG) или плагин (.js).
 */
class RemoteInputServer(
    private val currentPlaylist: () -> String,
    private val currentEpg: () -> String,
    private val currentName: () -> String = { "" },
    private val onSubmit: (name: String, playlist: String, epg: String) -> Unit,
    private val onEpg: (epg: String) -> Unit = {},
    private val onPlugin: (url: String) -> Unit = {},
) {
    private var server: ServerSocket? = null
    @Volatile private var running = false

    var port: Int = 0
        private set

    fun start(): Boolean {
        if (running) return true
        for (p in PORTS) {
            try {
                val sock = ServerSocket(p)
                server = sock
                port = sock.localPort
                break
            } catch (e: Exception) {
                Log.w(TAG, "port $p busy")
            }
        }
        val s = server ?: return false
        running = true
        thread(name = "iptv-remote", isDaemon = true) {
            while (running) {
                val client = try { s.accept() } catch (e: Exception) { break }
                thread(isDaemon = true) { handle(client) }
            }
        }
        return true
    }

    fun stop() {
        running = false
        runCatching { server?.close() }
        server = null
    }

    private fun handle(socket: Socket) {
        socket.use { sock ->
            sock.soTimeout = 15_000
            val input = sock.getInputStream()
            val reader = BufferedReader(InputStreamReader(input, Charsets.UTF_8))
            val requestLine = reader.readLine() ?: return
            var contentLength = 0
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) break
                if (line.startsWith("Content-Length:", ignoreCase = true)) {
                    contentLength = line.substringAfter(':').trim().toIntOrNull() ?: 0
                }
            }
            val method = requestLine.substringBefore(' ')
            val html = if (method == "POST") {
                val buf = CharArray(contentLength.coerceIn(0, 64 * 1024))
                var read = 0
                while (read < buf.size) {
                    val n = reader.read(buf, read, buf.size - read)
                    if (n < 0) break
                    read += n
                }
                val form = parseForm(String(buf, 0, read))
                val mode = form["mode"].orEmpty().trim().lowercase()
                val name = form["name"].orEmpty().trim()
                val playlist = form["playlist"].orEmpty().trim()
                val epg = form["epg"].orEmpty().trim()
                val plugin = form["plugin"].orEmpty().trim()

                when {
                    mode == "plugin" || (mode.isEmpty() && plugin.isNotEmpty() && playlist.isEmpty()) -> {
                        if (isHttpUrl(plugin)) {
                            onPlugin(plugin)
                            page("Готово", "<div class='msg ok'>Плагин отправлен на телевизор. Проверьте экран ТВ.</div><a class='back' href='/'>Отправить ещё</a>")
                        } else {
                            page("Ошибка", "<div class='msg err'>Ссылка на плагин должна начинаться с http:// или https://</div><a class='back' href='/'>Назад</a>")
                        }
                    }
                    mode == "epg" || (mode.isEmpty() && epg.isNotEmpty() && playlist.isEmpty()) -> {
                        if (isHttpUrl(epg)) {
                            onEpg(epg)
                            page("Готово", "<div class='msg ok'>Ссылка на телепрограмму отправлена на телевизор.</div><a class='back' href='/'>Отправить ещё</a>")
                        } else {
                            page("Ошибка", "<div class='msg err'>Ссылка на телепрограмму должна начинаться с http:// или https://</div><a class='back' href='/'>Назад</a>")
                        }
                    }
                    else -> {
                        if (isHttpUrl(playlist) && (epg.isEmpty() || isHttpUrl(epg))) {
                            if (isHttpUrl(plugin)) onPlugin(plugin)
                            onSubmit(name, playlist, epg)
                            page("Готово", "<div class='msg ok'>Плейлист отправлен на телевизор. Каналы загрузятся через несколько секунд.</div><a class='back' href='/'>Изменить ещё раз</a>")
                        } else {
                            page("Ошибка", "<div class='msg err'>Ссылка должна начинаться с http:// или https://</div><a class='back' href='/'>Назад</a>")
                        }
                    }
                }
            } else {
                page("IPTV", formHtml(currentName(), currentPlaylist(), currentEpg()))
            }
            val body = html.toByteArray(Charsets.UTF_8)
            val out = sock.getOutputStream()
            out.write(
                ("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n" +
                    "Content-Length: ${body.size}\r\nConnection: close\r\n\r\n").toByteArray()
            )
            out.write(body)
            out.flush()
        }
    }

    private fun isHttpUrl(s: String): Boolean =
        s.startsWith("http://", ignoreCase = true) || s.startsWith("https://", ignoreCase = true)

    private fun parseForm(body: String): Map<String, String> =
        body.split('&').mapNotNull { pair ->
            val k = pair.substringBefore('=', "")
            if (k.isEmpty()) null
            else runCatching {
                URLDecoder.decode(k, "UTF-8") to URLDecoder.decode(pair.substringAfter('=', ""), "UTF-8")
            }.getOrNull()
        }.toMap()

    private fun esc(s: String) = s.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;")

    private fun formHtml(name: String, playlist: String, epg: String) = """
        <div class="tabs">
          <button type="button" class="tab act" onclick="pick('playlist',this)">Плейлист</button>
          <button type="button" class="tab" onclick="pick('epg',this)">EPG</button>
          <button type="button" class="tab" onclick="pick('plugin',this)">Плагин</button>
        </div>
        <form id="f-playlist" method="post">
          <input type="hidden" name="mode" value="playlist">
          <label>Ссылка на плейлист (.m3u / .m3u8)</label>
          <input name="playlist" type="url" required placeholder="https://example.com/playlist.m3u8" value="${esc(playlist)}">
          <label>Название (необязательно)</label>
          <input name="name" type="text" maxlength="40" placeholder="Например: Домашний ТВ" value="${esc(name)}">
          <label>Телепрограмма EPG (необязательно)</label>
          <input name="epg" type="url" placeholder="Возьмётся из плейлиста (url-tvg)" value="${esc(epg)}">
          <button type="submit">Отправить на телевизор</button>
        </form>
        <form id="f-epg" method="post" class="hide">
          <input type="hidden" name="mode" value="epg">
          <label>Ссылка на телепрограмму (.xml / .xml.gz)</label>
          <input name="epg" type="url" required placeholder="https://example.com/epg.xml.gz" value="${esc(epg)}">
          <button type="submit">Обновить EPG на ТВ</button>
        </form>
        <form id="f-plugin" method="post" class="hide">
          <input type="hidden" name="mode" value="plugin">
          <label>Ссылка на файл плагина (.js)</label>
          <input name="plugin" type="url" required placeholder="https://example.com/plugin.js">
          <div class="warn">Устанавливайте плагины только из источников, которым доверяете.</div>
          <button type="submit">Установить плагин на ТВ</button>
        </form>
        <script>
          function pick(k, btn) {
            var fs = ['playlist', 'epg', 'plugin'];
            for (var i = 0; i < fs.length; i++) {
              document.getElementById('f-' + fs[i]).className = fs[i] === k ? '' : 'hide';
            }
            var bs = document.querySelectorAll('.tab');
            for (var j = 0; j < bs.length; j++) bs[j].className = bs[j] === btn ? 'tab act' : 'tab';
          }
        </script>
    """.trimIndent()

    private fun page(title: String, content: String) = """
        <!doctype html><html lang="ru"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
        <meta name="theme-color" content="#090A0C">
        <title>$title — IPTV</title>
        <style>
          *{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
          body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#090A0C;color:#F5F6F8;min-height:100vh;display:flex;justify-content:center;padding:24px 16px 44px}
          main{width:100%;max-width:460px}
          .head{display:flex;align-items:center;gap:14px;margin-bottom:20px}
          .mark{width:46px;height:46px;border-radius:14px;background:#1A1D23;border:1px solid #2E323C;display:flex;align-items:center;justify-content:center;flex:none}
          .mark svg{width:24px;height:24px;fill:none;stroke:#FFFFFF;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
          h1{font-size:20px;line-height:26px;font-weight:700;letter-spacing:-0.015em;color:#FFFFFF}
          .sub{font-size:13px;color:#9BA1AE;margin-top:2px}
          .card{background:#14161B;border:1px solid #262A33;border-radius:20px;padding:20px}
          .tabs{display:flex;gap:4px;padding:4px;margin-bottom:20px;border-radius:14px;background:#0F1013;border:1px solid #262A33}
          .tab{flex:1;height:40px;border:0;border-radius:10px;background:transparent;color:#9BA1AE;font-size:14px;font-weight:600;cursor:pointer}
          .tab.act{background:#F5F6F8;color:#090A0C;font-weight:700}
          label{display:block;font-size:13px;color:#9BA1AE;margin:14px 0 6px;font-weight:500}
          form label:first-of-type{margin-top:0}
          input{width:100%;height:48px;padding:0 14px;border-radius:12px;border:1px solid #2E323C;background:#0F1013;color:#F5F6F8;font-size:16px;outline:none}
          input:focus{border-color:#F5F6F8;background:#181A20}
          input::placeholder{color:#6B7280}
          .warn{margin-top:14px;padding:12px 14px;border-radius:12px;background:#1A1D23;border:1px solid #2E323C;font-size:13px;line-height:19px;color:#9BA1AE}
          button[type=submit]{margin-top:20px;width:100%;height:50px;border:0;border-radius:12px;background:#F5F6F8;color:#090A0C;font-size:16px;font-weight:700;cursor:pointer}
          button[type=submit]:active{opacity:.88}
          .msg{padding:14px 16px;border-radius:12px;font-size:15px;line-height:22px;border:1px solid #262A33;background:#0F1013}
          .msg.ok{border-color:rgba(52,211,153,.45);color:#34D399;background:rgba(52,211,153,.10)}
          .msg.err{border-color:rgba(239,68,68,.45);color:#FCA5A5;background:rgba(239,68,68,.12)}
          .back{display:inline-flex;align-items:center;margin-top:16px;padding:10px 16px;border-radius:10px;background:#1A1D23;border:1px solid #2E323C;color:#F5F6F8;font-size:14px;font-weight:600;text-decoration:none}
          .hide{display:none}
        </style></head><body><main>
        <div class="head"><div class="mark"><svg viewBox="0 0 24 24"><rect x="2.5" y="4.5" width="19" height="13" rx="2.5"/><path d="M8.5 20.5h7"/><polygon points="10.2,8.4 15.2,11 10.2,13.6" fill="#FFFFFF" stroke="none"/></svg></div>
        <div><h1>$title</h1><div class="sub">Настройка Android TV с телефона</div></div></div>
        <div class="card">$content</div></main></body></html>
    """.trimIndent()

    companion object {
        private const val TAG = "IptvRemote"
        private val PORTS = listOf(8321, 8322, 8323, 18321, 0)

        /** IPv4-адрес ТВ в домашней сети. */
        fun localIp(): String? = runCatching {
            NetworkInterface.getNetworkInterfaces().toList()
                .filter { it.isUp && !it.isLoopback }
                .flatMap { it.inetAddresses.toList() }
                .filterIsInstance<Inet4Address>()
                .sortedByDescending { it.isSiteLocalAddress }
                .firstOrNull()?.hostAddress
        }.getOrNull()

        /** Чёткий чёрно-белый QR-код (ECC-M, тихая зона >= 4 модуля) для уверенного сканирования с дивана. */
        fun qr(text: String, size: Int): Bitmap {
            val hints = mapOf(
                EncodeHintType.MARGIN to 4,
                EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
                EncodeHintType.CHARACTER_SET to "UTF-8",
            )
            val matrix = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size, hints)
            val pixels = IntArray(size * size)
            for (y in 0 until size) for (x in 0 until size) {
                pixels[y * size + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
            }
            return Bitmap.createBitmap(pixels, size, size, Bitmap.Config.RGB_565)
        }
    }
}
