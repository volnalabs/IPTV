package com.volnalabs.tv.data

import java.net.URLDecoder
import kotlin.math.roundToLong

/**
 * Разбор M3U/M3U8-плейлистов IPTV.
 *
 * Поддерживает атрибуты #EXTINF (в двойных, одинарных или без кавычек: tvg-id, tvg-name,
 * tvg-logo, tvg-shift, group-title, catchup, catchup-days, catchup-source, timeshift),
 * строки #EXTGRP, #EXTVLCOPT (http-user-agent, http-referrer), #EXTHTTP (JSON-заголовки),
 * #KODIPROP (stream_headers), pipe-заголовки в URL (`url|User-Agent=...&Referer=...`),
 * а также настройки архива и сдвига EPG из заголовка #EXTM3U.
 */
object M3uParser {

    private val ATTR = Regex("""([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))""")

    fun parse(text: String): Playlist {
        val lines = text.replace("\uFEFF", "").lineSequence()
        val channels = ArrayList<Channel>()
        val epgUrls = ArrayList<String>()

        var headerCatchup: String? = null
        var headerCatchupDays = 0
        var headerCatchupSource: String? = null
        var headerShiftMs = 0L

        var info: Map<String, String>? = null
        var name: String? = null
        var extGroup: String? = null
        var userAgent: String? = null
        var referrer: String? = null
        var extraHeaders = LinkedHashMap<String, String>()

        fun reset() {
            info = null; name = null; extGroup = null; userAgent = null; referrer = null
            if (extraHeaders.isNotEmpty()) extraHeaders = LinkedHashMap()
        }

        fun applyHeader(rawKey: String, rawValue: String) {
            val k = rawKey.trim()
            val v = rawValue.trim()
            if (k.isEmpty() || v.isEmpty()) return
            when (k.lowercase()) {
                "user-agent", "http-user-agent" -> userAgent = v
                "referer", "referrer", "http-referer", "http-referrer" -> referrer = v
                else -> extraHeaders[k] = v
            }
        }

        fun parseQueryHeaders(raw: String) {
            for (part in raw.split('&')) {
                val eq = part.indexOf('=')
                if (eq <= 0) continue
                val k = decodeHeaderPart(part.substring(0, eq))
                val v = decodeHeaderPart(part.substring(eq + 1))
                applyHeader(k, v)
            }
        }

        for (raw in lines) {
            val line = raw.trim()
            if (line.isEmpty()) continue

            when {
                line.startsWith("#EXTM3U", ignoreCase = true) -> {
                    val attrs = attributes(line)
                    (attrs["url-tvg"] ?: attrs["x-tvg-url"] ?: attrs["tvg-url"])
                        ?.split(',')
                        ?.map { it.trim() }
                        ?.filter { it.isNotEmpty() }
                        ?.let { epgUrls.addAll(it) }
                    headerCatchup = attrs["catchup"] ?: headerCatchup
                    headerCatchupDays = (attrs["catchup-days"] ?: attrs["timeshift"])?.toIntOrNull() ?: headerCatchupDays
                    headerCatchupSource = attrs["catchup-source"] ?: headerCatchupSource
                    attrs["tvg-shift"]?.let { parseShiftMs(it) }?.let { headerShiftMs = it }
                }

                line.startsWith("#EXTINF", ignoreCase = true) -> {
                    reset()
                    info = attributes(line)
                    name = titleOf(line)
                }

                line.startsWith("#EXTGRP:", ignoreCase = true) -> {
                    extGroup = line.substringAfter(':').trim().ifEmpty { null }
                }

                line.startsWith("#EXTVLCOPT:", ignoreCase = true) -> {
                    val opt = line.substringAfter(':')
                    val key = opt.substringBefore('=').trim().lowercase()
                    val value = opt.substringAfter('=', "").trim()
                    when (key) {
                        "http-user-agent" -> if (value.isNotEmpty()) userAgent = value
                        "http-referrer", "http-referer" -> if (value.isNotEmpty()) referrer = value
                    }
                }

                line.startsWith("#EXTHTTP:", ignoreCase = true) -> {
                    val json = line.substringAfter(':').trim()
                    parseExtHttpJson(json) { k, v -> applyHeader(k, v) }
                }

                line.startsWith("#KODIPROP:", ignoreCase = true) -> {
                    val prop = line.substringAfter(':').trim()
                    val eq = prop.indexOf('=')
                    if (eq > 0) {
                        val key = prop.substring(0, eq).trim().lowercase()
                        val value = prop.substring(eq + 1).trim()
                        if (key == "inputstream.adaptive.stream_headers" || key == "inputstream.adaptive.manifest_headers") {
                            parseQueryHeaders(value)
                        }
                    }
                }

                line.startsWith("#") -> Unit // прочие директивы пропускаем

                else -> {
                    val attrs = info ?: emptyMap()
                    var url = line
                    val pipeIdx = line.indexOf('|')
                    if (pipeIdx > 0) {
                        val tail = line.substring(pipeIdx + 1).trim()
                        if (tail.contains('=')) {
                            url = line.substring(0, pipeIdx).trim()
                            parseQueryHeaders(tail)
                        }
                    }
                    if (url.isEmpty()) {
                        reset()
                        continue
                    }

                    val group = attrs["group-title"]?.takeIf { it.isNotBlank() }
                        ?: extGroup
                        ?: "Без группы"

                    val catchupType = (attrs["catchup"] ?: attrs["catchup-type"] ?: headerCatchup)
                        ?.lowercase()?.takeIf { it.isNotBlank() }
                    val catchupDays = (attrs["catchup-days"] ?: attrs["timeshift"] ?: attrs["tvg-rec"])
                        ?.toIntOrNull() ?: headerCatchupDays
                    val shiftMs = attrs["tvg-shift"]?.let { parseShiftMs(it) } ?: headerShiftMs

                    channels += Channel(
                        number = channels.size + 1,
                        name = name?.takeIf { it.isNotBlank() } ?: attrs["tvg-name"] ?: "Канал ${channels.size + 1}",
                        url = url,
                        group = group,
                        logo = attrs["tvg-logo"]?.takeIf { it.isNotBlank() },
                        tvgId = attrs["tvg-id"]?.takeIf { it.isNotBlank() },
                        tvgName = attrs["tvg-name"]?.takeIf { it.isNotBlank() },
                        catchup = if (catchupDays > 0 || catchupType != null) catchupType ?: "shift" else null,
                        catchupDays = if (catchupType != null && catchupDays == 0) 1 else catchupDays,
                        catchupSource = attrs["catchup-source"] ?: headerCatchupSource,
                        userAgent = userAgent,
                        referrer = referrer,
                        epgShiftMs = shiftMs,
                        headers = if (extraHeaders.isEmpty()) emptyMap() else LinkedHashMap(extraHeaders),
                    )
                    reset()
                }
            }
        }
        return Playlist(channels, epgUrls)
    }

    private fun decodeHeaderPart(s: String): String =
        runCatching { URLDecoder.decode(s.trim(), "UTF-8") }.getOrDefault(s.trim())

    /**
     * Разбор плоского JSON-объекта из `#EXTHTTP:{...}` на чистом Kotlin (без org.json.JSONObject,
     * который в локальных JVM unit-тестах Android является заглушкой).
     */
    private fun parseExtHttpJson(raw: String, onEntry: (String, String) -> Unit) {
        val n = raw.length
        var i = 0
        fun skipWs() { while (i < n && raw[i].isWhitespace()) i++ }
        fun readString(): String? {
            if (i >= n || raw[i] != '"') return null
            i++
            val sb = StringBuilder()
            while (i < n) {
                val c = raw[i++]
                when (c) {
                    '"' -> return sb.toString()
                    '\\' -> {
                        if (i >= n) return null
                        when (val esc = raw[i++]) {
                            '"', '\\', '/' -> sb.append(esc)
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000C')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (i + 4 > n) return null
                                val code = raw.substring(i, i + 4).toIntOrNull(16) ?: return null
                                sb.append(code.toChar())
                                i += 4
                            }
                            else -> sb.append(esc)
                        }
                    }
                    else -> sb.append(c)
                }
            }
            return null
        }
        fun skipNested(open: Char, close: Char) {
            var depth = 0
            while (i < n) {
                when (raw[i]) {
                    '"' -> if (readString() == null) return
                    open -> { depth++; i++ }
                    close -> { depth--; i++; if (depth <= 0) return }
                    else -> i++
                }
            }
        }
        fun readPrimitive(): String? {
            val start = i
            while (i < n && raw[i] != ',' && raw[i] != '}' && !raw[i].isWhitespace()) i++
            val token = raw.substring(start, i)
            return if (token.isEmpty() || token == "null") null else token
        }

        skipWs()
        if (i >= n || raw[i] != '{') return
        i++
        while (i < n) {
            skipWs()
            if (i >= n || raw[i] == '}') return
            val key = readString() ?: return
            skipWs()
            if (i >= n || raw[i] != ':') return
            i++
            skipWs()
            if (i >= n) return
            when (raw[i]) {
                '"' -> {
                    val value = readString() ?: return
                    onEntry(key, value)
                }
                '{' -> skipNested('{', '}')
                '[' -> skipNested('[', ']')
                else -> readPrimitive()?.let { onEntry(key, it) }
            }
            skipWs()
            if (i < n && raw[i] == ',') { i++; continue }
            if (i < n && raw[i] == '}') return
            return
        }
    }

    /** «+3», «-2», «1.5», «+02:30» -> сдвиг в миллисекундах. */
    internal fun parseShiftMs(raw: String): Long? {
        val s = raw.trim()
        if (s.isEmpty()) return null
        val colon = Regex("""^([+-]?)(\d{1,2}):(\d{2})$""").matchEntire(s)
        if (colon != null) {
            val sign = if (colon.groupValues[1] == "-") -1L else 1L
            val h = colon.groupValues[2].toLongOrNull() ?: return null
            val m = colon.groupValues[3].toLongOrNull() ?: return null
            return sign * (h * 3600L + m * 60L) * 1000L
        }
        val hours = s.replace(',', '.').toDoubleOrNull() ?: return null
        return (hours * 3_600_000.0).roundToLong()
    }

    private fun attributes(line: String): Map<String, String> {
        val map = HashMap<String, String>()
        // Атрибуты ищем только до запятой названия канала, чтобы «x=y» внутри названия не мешали
        val headerPart = if (line.startsWith("#EXTINF", ignoreCase = true)) {
            val comma = titleCommaIndex(line)
            if (comma >= 0) line.substring(0, comma) else line
        } else line
        for (m in ATTR.findAll(headerPart)) {
            val v = m.groups[2]?.value ?: m.groups[3]?.value ?: m.groups[4]?.value ?: ""
            map[m.groupValues[1].lowercase()] = v.trim()
        }
        return map
    }

    private fun titleCommaIndex(line: String): Int {
        var quote = '\u0000'
        for (i in line.indices) {
            val c = line[i]
            when {
                quote != '\u0000' -> if (c == quote) quote = '\u0000'
                c == '"' || c == '\'' -> quote = c
                c == ',' -> return i
            }
        }
        return -1
    }

    /** Название канала — текст после первой запятой, которая стоит вне кавычек. */
    private fun titleOf(line: String): String {
        val idx = titleCommaIndex(line)
        return if (idx >= 0) line.substring(idx + 1).trim() else ""
    }
}
