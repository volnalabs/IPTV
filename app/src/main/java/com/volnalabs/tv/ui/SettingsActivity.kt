package com.volnalabs.tv.ui

import android.content.Intent
import android.graphics.Bitmap
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.volnalabs.tv.BuildConfig
import com.volnalabs.tv.R
import com.volnalabs.tv.data.LoadState
import com.volnalabs.tv.data.PlaylistInfo
import com.volnalabs.tv.data.Plugins
import com.volnalabs.tv.data.Prefs
import com.volnalabs.tv.data.Repo
import com.volnalabs.tv.data.Updater
import com.volnalabs.tv.remote.RemoteInputServer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Настройки Android TV: разделы «Плейлисты», «Воспроизведение», «Плагины», «Приложение»,
 * карточка плейлиста/плагина и первый запуск.
 * Добавление и смена ссылок (плейлисты, EPG, плагины) — только с телефона по QR-коду.
 */
class SettingsActivity : BaseActivity() {

    private companion object {
        const val PANE_L = 584
        const val QR_W = 420
        val QR_VIEWS = setOf("plview", "pladd", "plugadd")
    }

    /** Элемент панели. r — ряд: ▲▼ ходят по рядам, ◀▶ — внутри ряда кнопок. */
    class Item(
        val type: String, val r: Int = 0, val icon: Int = 0, val title: String = "", val desc: String = "",
        val value: String = "", val valueColor: Int = 0, val valueIcon: Int = 0, val sw: Boolean? = null, val chev: Boolean = false,
        val order: Int = 0, val spin: Boolean = false, val off: Boolean = false, val danger: Boolean = false, val primary: Boolean = false,
        val view: (() -> View)? = null, val hold: (() -> Unit)? = null, val del: (() -> Unit)? = null, val action: (() -> Unit)? = null,
    )

    private val scope = MainScope()
    private var view = "playlists"
    private var cat = 0
    private var index = 0
    private var inPane = false
    private var items: List<Item> = emptyList()

    private lateinit var catsBox: LinearLayout
    private lateinit var pane: LinearLayout
    private lateinit var paneScroll: ScrollView
    private lateinit var hintsBox: FrameLayout
    private lateinit var qrCard: FrameLayout
    private lateinit var headDate: TextView
    private lateinit var title: TextView

    private var detailPlId: String? = null
    private var pendingUrl = ""
    private var pairError = ""
    private var busy: Job? = null
    private var plugIndex = -1
    private var updStatus = ""
    private var updColor = 0
    private var manualCheck = false

    private val cats: List<Pair<String, String>> get() = listOf(
        "playlists" to "Плейлисты", "playback" to "Воспроизведение", "plugins" to "Плагины", "app" to "Приложение")

    /** Приём ссылок с телефона по QR-коду в локальной сети. */
    private val server = RemoteInputServer(
        currentPlaylist = { currentTargetPlaylist()?.url.orEmpty() },
        currentEpg = { currentTargetPlaylist()?.epgUrl.orEmpty() },
        currentName = { currentTargetPlaylist()?.name.orEmpty() },
        onSubmit = { name, playlist, epg -> runOnUiThread { fromPhonePlaylist(name, playlist, epg) } },
        onEpg = { epg -> runOnUiThread { fromPhoneEpg(epg) } },
        onPlugin = { link -> runOnUiThread { fromPhonePlugin(link) } },
    )

    internal val serverPort: Int get() = server.port

    private fun currentTargetPlaylist(): PlaylistInfo? =
        if (view == "plview" && detailPlId != null) Repo.playlists.value.firstOrNull { it.id == detailPlId }
        else if (view == "pladd") null
        else Repo.active

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setupRoot(C.BG)
        build()
        setupOverlays()
        val start = intent.getStringExtra("view").orEmpty()
        when {
            start == "onb" || Repo.active == null -> openView("onb")
            start.isNotEmpty() -> openView(start)
            else -> { view = "playlists"; inPane = false }
        }
        scope.launch { Repo.playlists.collect { render() } }
        scope.launch { Repo.playlistState.collect { render() } }
        scope.launch { Repo.epgState.collect { render() } }
        scope.launch { Repo.epg.collect { if (view == "playlists") render() } }
        scope.launch { Plugins.items.collect { render() } }
        scope.launch { Updater.state.collect { onUpdate(it) } }
        render()
    }

    override fun onResume() {
        super.onResume()
        startServer()
        render()
    }

    override fun onPause() {
        server.stop()
        super.onPause()
    }

    override fun onDestroy() {
        server.stop()
        scope.cancel()
        super.onDestroy()
    }

    private var serverUrl = ""
    private fun startServer() {
        val started = server.start()
        val ip = RemoteInputServer.localIp()
        serverUrl = if (started && ip != null) "http://$ip:${server.port}" else ""
    }

    // ---------------------------------------------------------------- разметка

    private fun build() {
        val u = ui
        title = u.text("Настройки", 42, C.WHITE, 600)
        headDate = u.text("", 28, C.T2)
        catsBox = u.col()
        pane = u.col()
        paneScroll = ScrollView(this).apply { isVerticalScrollBarEnabled = false; isFocusable = false; addView(pane) }
        hintsBox = u.box()
        root.addView(u.row { addView(title, u.lin(0, WRAP, 1f)); addView(headDate) }, u.fr(MATCH, 64, l = 96, t = 54, r = 96))
        root.addView(catsBox, u.fr(440, WRAP, l = 96, t = 150))
        root.addView(paneScroll, u.fr(MATCH, 798, l = PANE_L, t = 150, r = 96))
        qrCard = u.box { visibility = View.GONE }
        root.addView(qrCard, u.fr(QR_W, WRAP, Gravity.TOP or Gravity.END, r = 96, t = 150))
        root.addView(hintsBox, u.fr(MATCH, 54, Gravity.BOTTOM, l = 96, r = 96, b = 54))
    }

    private fun openView(v: String, focus: Int = 0) {
        if (v != view) pairError = ""
        view = v
        index = focus
        inPane = v != "playlists" && v != "playback" && v != "plugins" && v != "app" || inPane
        cat = when (v) { "playback" -> 1; "plugins", "plugin", "plugadd" -> 2; "app" -> 3; else -> 0 }
        if (v == "playlists") this@SettingsActivity.handler.postDelayed({ Repo.prefs.markSeen("playlists") }, 4000)
        render()
    }

    private fun openPlaylistDetail(p: PlaylistInfo) {
        detailPlId = p.id
        pairError = ""
        openView("plview", 0)
    }

    // ---------------------------------------------------------------- содержимое разделов

    private fun aspectLabel(mode: String): String = when (mode) {
        Prefs.ASPECT_FILL -> "Заполнить"
        Prefs.ASPECT_16_9 -> "16:9"
        Prefs.ASPECT_4_3 -> "4:3"
        else -> "Вписать"
    }

    private fun plStatus(p: PlaylistInfo): Triple<String, Int, Int> = when {
        p.failed && !(p.id == Repo.activeId && Repo.playlist.value.channels.isNotEmpty()) -> Triple("Не загрузился", C.ERROR, R.drawable.ic_alert)
        p.id == Repo.activeId -> Triple("Активный", C.T2, R.drawable.ic_check)
        else -> Triple("", 0, 0)
    }

    private fun epgDesc(now: Long): String = when (val st = Repo.epgState.value) {
        is LoadState.Loading -> st.message.ifEmpty { "Обновляем телепрограмму…" }
        is LoadState.Error -> st.message
        else -> {
            val upd = Repo.epg.value.updated
            if (upd > 0L) "Обновлена " + whenText(upd, now)
            else "Загрузить или переобновить телепрограмму"
        }
    }

    private fun build(v: String): Pair<List<View>, List<Item>> {
        val u = ui
        val head = ArrayList<View>()
        val out = ArrayList<Item>()
        val now = System.currentTimeMillis()
        fun h1(t: String, newKey: String = "") = head.add(u.row {
            addView(u.text(t, 44, C.T1, 600))
            if (newKey.isNotEmpty() && !Repo.prefs.seen(newKey)) addView(u.newTag(size = 20), u.lin(l = 12))
        })
        fun lead(t: String) = head.add(u.text(t, 28, C.T2, lines = 4, lineHeight = 36).apply { u.pad(this, 0, 8, 0, 32) })
        fun stepList(steps: List<String>): View = u.col {
            steps.forEachIndexed { i, t ->
                addView(u.row {
                    addView(u.text("${i + 1}", 22, C.WHITE, 700).apply { gravity = Gravity.CENTER; background = u.rect(C.S2, 999, C.LINE_CTL, 1) }, u.lin(44, 44, r = 18))
                    addView(u.text(t, 28, C.T1, lines = 2, lineHeight = 36), u.lin(0, WRAP, 1f))
                }, u.lin(MATCH, WRAP, t = if (i == 0) 8 else 16))
            }
        }
        when (v) {
            "playlists" -> {
                title.text = "Настройки"
                h1("Плейлисты", "playlists")
                lead("Каналы берутся из активного плейлиста. Добавление и смена ссылок — с телефона по QR-коду.")
                Repo.playlists.value.forEach { p ->
                    val (st, color, icon) = plStatus(p)
                    val bad = color == C.ERROR
                    val countPart = if (!bad && p.count > 0) chCount(p.count) else ""
                    val valText = listOf(st, countPart).filter { it.isNotEmpty() }.joinToString(" · ")
                    out += Item("row", out.size, R.drawable.ic_list, p.name,
                        if (bad) p.errorMessage + " · " + whenText(p.errorTime, now) else midCut(p.url, 46),
                        value = valText,
                        valueColor = color, valueIcon = icon, chev = true, hold = { playlistMenu(p) }, action = { openPlaylistDetail(p) })
                }
                out += Item("row", out.size, R.drawable.ic_plus, "Добавить плейлист", "С телефона по QR-коду (плейлист или EPG)", chev = true, action = { detailPlId = null; openView("pladd") })
                out += Item("view", view = { u.text("Обновление данных", 26, C.T3).apply { u.pad(this, 28, 36, 28, 12) } })
                val a = Repo.active
                val loading = Repo.playlistState.value is LoadState.Loading
                out += Item("row", out.size, R.drawable.ic_refresh, "Обновить каналы",
                    if (loading) "Обновляем список…" else "Активный плейлист" + if (a != null && a.updated > 0) " · обновлён " + whenText(a.updated, now) else "",
                    spin = loading, action = { refreshChannels() })
                val epgLoading = Repo.epgState.value is LoadState.Loading
                out += Item("row", out.size, R.drawable.ic_guide, "Обновить телепрограмму",
                    epgDesc(now), spin = epgLoading, action = { refreshEpgManual() })
            }
            "plview" -> {
                title.text = "Настройки"
                val p = Repo.playlists.value.firstOrNull { it.id == detailPlId } ?: return head to out
                val isAct = p.id == Repo.activeId
                h1(p.name)
                lead(listOfNotNull(
                    if (p.count > 0) chCount(p.count) else null,
                    if (p.updated > 0) "обновлён " + whenText(p.updated, now) else null,
                    if (isAct) "активный" else "не активный",
                ).joinToString(" · "))
                if (pairError.isNotEmpty()) {
                    head += banner(R.drawable.ic_alert, C.ERROR, C.ERROR_SUBTLE, "Не удалось применить ссылку", pairError)
                }
                if (!isAct) out += Item("btn", 0, R.drawable.ic_check, "Сделать активным", primary = true, action = { activate(p) })
                out += Item("btn", 0, R.drawable.ic_refresh, "Обновить каналы", spin = isAct && Repo.playlistState.value is LoadState.Loading, action = { if (isAct) refreshChannels() else recheck(p) })
                out += Item("btn", 0, R.drawable.ic_trash, "Удалить", danger = true, off = isAct, action = { askDeletePlaylist(p) })
                out += Item("view", view = { u.col {
                    u.pad(this, 0, 32, 0, 0)
                    addView(kv("Плейлист", p.url, mono = true))
                    addView(kv("Телепрограмма", p.epgUrl.ifEmpty { "Из плейлиста (url-tvg)" }, mono = true))
                    if (isAct) addView(u.text("Чтобы удалить активный плейлист, сначала сделайте активным другой.", 24, C.T3, lines = 2), u.lin(t = 16))
                } })
            }
            "pladd" -> {
                title.text = "Настройки"
                h1("Добавить с телефона")
                lead("Отсканируйте QR-код справа и отправьте ссылку на плейлист (.m3u / .m3u8) или телепрограмму (EPG).")
                if (pairError.isNotEmpty()) {
                    head += banner(R.drawable.ic_alert, C.ERROR, C.ERROR_SUBTLE, "Ссылка не подошла", pairError)
                }
                out += Item("view", view = { stepList(listOf(
                    "Наведите камеру телефона на QR-код справа",
                    "Вставьте ссылку на плейлист или отдельную ссылку EPG",
                    "Телевизор проверит и сохранит её автоматически",
                )) })
                out += Item("btn", 0, R.drawable.ic_back, "Назад", primary = true, action = { openView("playlists", Repo.playlists.value.size) })
            }
            "playback" -> {
                title.text = "Настройки"
                h1("Воспроизведение")
                out += Item("row", 0, R.drawable.ic_volume, "Запоминать громкость", "Канал включается с той громкостью, что была при выходе", sw = Repo.prefs.rememberVolume, action = {
                    Repo.prefs.rememberVolume = !Repo.prefs.rememberVolume
                    toast("Запоминать громкость — " + if (Repo.prefs.rememberVolume) "включено" else "выключено"); render()
                })
                val aspectMode = Repo.prefs.aspectMode
                out += Item("row", 1, R.drawable.ic_frame, "Формат кадра", "Вписать, заполнить экран или задать пропорции 16:9 / 4:3",
                    value = aspectLabel(aspectMode), action = {
                        val modes = Prefs.ASPECT_MODES
                        val next = modes[(modes.indexOf(Repo.prefs.aspectMode) + 1) % modes.size]
                        Repo.prefs.aspectMode = next
                        toast("Формат кадра: " + aspectLabel(next)); render()
                    })
                val bufLarge = Repo.prefs.bufferMode == Prefs.BUFFER_LARGE
                out += Item("row", 2, R.drawable.ic_clock, "Режим буфера",
                    if (bufLarge) "Увеличенный запас для нестабильного интернета" else "Быстрое переключение каналов и экономия памяти",
                    value = if (bufLarge) "Увеличенный" else "Стандартный", action = {
                        val nextLarge = Repo.prefs.bufferMode != Prefs.BUFFER_LARGE
                        Repo.prefs.bufferMode = if (nextLarge) Prefs.BUFFER_LARGE else Prefs.BUFFER_STANDARD
                        toast("Режим буфера: " + if (nextLarge) "увеличенный" else "стандартный"); render()
                    })
            }
            "app" -> {
                title.text = "Настройки"
                h1("Приложение")
                out += Item("row", 0, R.drawable.ic_download, "Обновлять автоматически", sw = Repo.prefs.autoUpdate, action = {
                    Repo.prefs.autoUpdate = !Repo.prefs.autoUpdate
                    if (Repo.prefs.autoUpdate) Updater.autoCheck(this)
                    toast("Обновлять автоматически — " + if (Repo.prefs.autoUpdate) "включено" else "выключено"); render()
                })
                out += Item("row", 1, R.drawable.ic_refresh, "Проверить обновления", value = updStatus.ifEmpty { "Версия " + BuildConfig.VERSION_NAME },
                    valueColor = if (updColor != 0) updColor else C.T2, action = { checkUpdate() })
                out += Item("view", view = { u.text("Версия " + BuildConfig.VERSION_NAME, 28, C.T3).apply { u.pad(this, 28, 24, 0, 0) } })
            }
            "plugins" -> {
                title.text = "Настройки"
                h1("Плагины")
                lead("Плагин меняет список каналов или адрес потока. Работают по порядку — сверху вниз. Установка — с телефона по QR-коду.")
                Plugins.items.value.forEachIndexed { i, p ->
                    val (st, color, icon) = when { !p.enabled -> Triple("Выключен", C.T3, 0); p.failed -> Triple("Ошибка запуска", C.ERROR, R.drawable.ic_alert); else -> Triple("Работает", C.T2, R.drawable.ic_check) }
                    out += Item("row", out.size, title = p.title, desc = listOf(if (p.version.isNotEmpty()) "Версия " + p.version else "", p.description).filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { midCut(p.url, 46) },
                        order = i + 1, value = st, valueColor = color, valueIcon = icon, chev = true,
                        hold = { pluginMenu(i) }, del = { askDeletePlugin(i) }, action = { plugIndex = i; openView("plugin") })
                }
                out += Item("row", out.size, R.drawable.ic_plus, "Добавить плагин", "С телефона по QR-коду (файл .js)", chev = true, action = { pairError = ""; openView("plugadd") })
            }
            "plugin" -> {
                title.text = "Настройки"
                val p = Plugins.items.value.getOrNull(plugIndex) ?: return head to out
                h1(p.title)
                if (p.description.isNotEmpty()) lead(p.description)
                if (p.failed) {
                    head += banner(R.drawable.ic_alert, C.ERROR, C.ERROR_SUBTLE, "Плагин не запустился " + whenText(p.errorTime, now).replace(", ", " в "),
                        p.errorMessage + ". " + if (p.errorHook == "stream") "Потоки включаются без него." else "Каналы показаны без него.")
                }
                out += Item("btn", 0, title = if (p.enabled) "Выключить" else "Включить", action = { togglePlugin(plugIndex) })
                out += Item("btn", 0, R.drawable.ic_refresh, "Обновить код", action = { refreshPluginCode(plugIndex) })
                out += Item("btn", 0, R.drawable.ic_trash, "Удалить", danger = true, action = { askDeletePlugin(plugIndex) })
                val all = Plugins.items.value
                out += Item("view", view = { u.col {
                    u.pad(this, 0, 36, 0, 0)
                    addView(kv("Версия и автор", listOf(p.version, p.author).filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { "—" }))
                    addView(kv("Файл", p.url, mono = true))
                    addView(kv("Порядок", "${plugIndex + 1} из ${all.size}" + if (plugIndex > 0) " — работает после «${all[plugIndex - 1].title}»" else " — работает первым"))
                    val can = ArrayList<String>()
                    if (p.hasPlaylist) can += "менять список каналов"
                    if (p.hasStream) can += "менять адреса потоков"
                    can += listOf("показывать уведомления", "хранить свои данные")
                    val text = can.joinToString(", ").replaceFirstChar { it.uppercase() } + "." + (if (p.hasStream) "" else " Адреса потоков не меняет.") + (if (p.hasPlaylist) "" else " Список каналов не меняет.")
                    addView(u.row {
                        addView(u.text("Что может плагин", 30, C.T1, 500))
                        if (!Repo.prefs.seen("plugcan")) addView(u.newTag(size = 20), u.lin(l = 12))
                    }, u.lin(t = 28))
                    addView(u.text(text, 28, C.T2, lines = 4, lineHeight = 36))
                    this@SettingsActivity.handler.postDelayed({ Repo.prefs.markSeen("plugcan") }, 4000)
                } })
            }
            "plugadd" -> {
                title.text = "Настройки"
                h1("Добавить плагин")
                lead("Отсканируйте QR-код телефоном и отправьте ссылку на файл плагина (.js).")
                if (pairError.isNotEmpty()) {
                    head += banner(R.drawable.ic_alert, C.ERROR, C.ERROR_SUBTLE, "Не удалось установить плагин", pairError)
                }
                out += Item("view", view = { banner(R.drawable.ic_shield, C.WARNING, C.S1, "Ставьте плагины только из источников, которым доверяете",
                    "Плагин видит список каналов и адреса потоков и может их менять. Ещё он может показывать уведомления и хранить свои данные на устройстве.") })
                out += Item("btn", 0, R.drawable.ic_back, "Назад", primary = true, action = { openView("plugins", Plugins.items.value.size) })
            }
            "onb" -> {
                title.text = "Добро пожаловать"
                if (busy != null) {
                    head += u.col(Gravity.CENTER_HORIZONTAL) {
                        u.pad(this, 0, 180, 0, 0)
                        addView(PillLoaderView(this@SettingsActivity), u.lin(220, 4))
                        addView(u.text("Загружаем каналы", 44, C.WHITE, 600), u.lin(t = 28))
                        addView(u.text(Repo.hostOf(pendingUrl) + " · обычно это занимает несколько секунд", 28, C.T2), u.lin(t = 12))
                        addView(u.text("Первый канал включится сам. Телепрограмма догрузится потом.", 28, C.T2, lines = 3).apply { gravity = Gravity.CENTER }, u.lin(t = 8))
                    }
                    return head to out
                }
                head += u.row(Gravity.TOP) {
                    addView(u.col {
                        addView(u.text("Добро пожаловать", 64, C.WHITE, 700).apply { letterSpacing = -0.01f })
                        addView(u.text("Отправьте ссылку на плейлист с телефона — набирать адрес пультом не нужно.", 28, C.T2, lines = 3, lineHeight = 38), u.lin(MATCH, WRAP, t = 12))
                        listOf("Наведите камеру телефона на QR-код справа", "Вставьте ссылку на плейлист провайдера (.m3u / .m3u8)", "Нажмите «Отправить на телевизор» — каналы включатся сами").forEachIndexed { i, t ->
                            addView(u.row {
                                addView(u.text("${i + 1}", 22, C.WHITE, 700).apply { gravity = Gravity.CENTER; background = u.rect(C.S2, 999, C.LINE_CTL, 1) }, u.lin(44, 44, r = 18))
                                addView(u.text(t, 28, C.T1, lines = 2, lineHeight = 36), u.lin(0, WRAP, 1f))
                            }, u.lin(MATCH, WRAP, t = if (i == 0) 40 else 18))
                        }
                        if (pairError.isNotEmpty()) {
                            addView(banner(R.drawable.ic_alert, C.ERROR, C.ERROR_SUBTLE, "Не удалось открыть плейлист", pairError))
                        }
                    }, u.lin(0, WRAP, 1f, r = 84))
                    addView(qrBlock(), u.lin(460, WRAP))
                }
            }
        }
        return head to out
    }

    private fun kv(key: String, value: String, mono: Boolean = false): View = ui.col {
        addView(View(context).apply { setBackgroundColor(C.LINE) }, ui.lin(MATCH, 2))
        addView(ui.row(Gravity.TOP) {
            ui.pad(this, 0, 14, 0, 14)
            addView(ui.text(key, 26, C.T3), ui.lin(240, WRAP))
            addView(ui.text(value, if (mono) 22 else 26, C.T1, lines = 3).apply { if (mono) typeface = android.graphics.Typeface.MONOSPACE }, ui.lin(0, WRAP, 1f))
        })
    }

    private fun banner(icon: Int, iconColor: Int, bg: Int, title: String, text: String): View = ui.row(Gravity.TOP) {
        background = ui.rect(bg, 16, C.LINE, 1)
        ui.pad(this, 28, 22, 28, 22)
        addView(ui.icon(icon, 36, iconColor), ui.lin(36, 36, r = 18))
        addView(ui.col {
            addView(ui.text(title, 28, C.T1, 500, lines = 3, lineHeight = 36))
            addView(ui.text(text, 26, C.T2, lines = 6, lineHeight = 34), ui.lin(MATCH, WRAP, t = 4))
        }, ui.lin(0, WRAP, 1f))
    }.also { it.layoutParams = ui.lin(MATCH, WRAP, t = 20, b = 8) }

    private var qrJob: Job? = null
    private var qrCachedUrl: String = ""
    private var qrCachedBitmap: Bitmap? = null

    private fun bindQr(img: ImageView, url: String) {
        if (url.isEmpty()) return
        if (qrCachedUrl == url && qrCachedBitmap != null) {
            img.setImageBitmap(qrCachedBitmap)
            return
        }
        img.tag = url
        qrJob?.cancel()
        qrJob = scope.launch {
            val bmp = withContext(Dispatchers.Default) { RemoteInputServer.qr(url, 420) }
            qrCachedUrl = url
            qrCachedBitmap = bmp
            if (img.tag == url) img.setImageBitmap(bmp)
        }
    }

    /** Карточка «С телефона» справа от разделов плейлистов и плагинов. */
    private fun renderQrCard() {
        val show = view in QR_VIEWS
        qrCard.visibility = if (show) View.VISIBLE else View.GONE
        (paneScroll.layoutParams as? FrameLayout.LayoutParams)?.rightMargin = ui.p(if (show) 96 + QR_W + 48 else 96 + 120)
        if (!show) return
        if (serverUrl.isEmpty()) startServer()
        val cardKey = "$serverUrl|${busy != null}|$view"
        if (qrCard.tag == cardKey && qrCard.childCount > 0) return
        qrCard.tag = cardKey
        qrCard.removeAllViews()
        val u = ui
        val caption = when (view) {
            "plview" -> "Изменить этот плейлист или EPG"
            "plugadd", "plugins" -> "Отправить ссылку на плагин (.js)"
            else -> "Добавить плейлист или EPG"
        }
        qrCard.addView(u.col(Gravity.CENTER_HORIZONTAL) {
            background = u.rect(0xFF14161B.toInt(), 22, 0xFF262A33.toInt(), 1)
            u.pad(this, 28, 28, 28, 28)
            addView(ImageView(context).apply {
                background = u.rect(C.QR_BG, 20)
                u.pad(this, 18, 18, 18, 18)
                bindQr(this, serverUrl)
                contentDescription = "QR-код для телефона"
            }, u.lin(300, 300))
            addView(u.text("С телефона", 30, C.T1, 600), u.lin(t = 20))
            addView(u.text(caption, 24, C.T2, lines = 2, lineHeight = 32).apply { gravity = Gravity.CENTER }, u.lin(MATCH, WRAP, t = 4))
            addView(u.text(serverUrl.ifEmpty { "Подключите ТВ к Wi-Fi или кабелю" }, 24, C.T1, 600).apply { gravity = Gravity.CENTER }, u.lin(MATCH, WRAP, t = 16))
            addView(u.row(Gravity.CENTER_VERTICAL) {
                addView(Spinner(context, ui.p(3).toFloat()), u.lin(24, 24, r = 12))
                addView(u.text(if (busy != null) "Проверяем ссылку…" else "Ждём ссылку с телефона…", 22, C.T2))
            }, u.lin(t = 14))
            addView(u.text("Телефон и ТВ — в одной сети", 22, C.T3).apply { gravity = Gravity.CENTER }, u.lin(MATCH, WRAP, t = 6))
        }, u.fr(MATCH, WRAP))
    }

    private fun qrBlock(): View = ui.col(Gravity.CENTER_HORIZONTAL) {
        if (serverUrl.isEmpty()) startServer()
        background = ui.rect(C.S1, 24, C.LINE, 2)
        ui.pad(this, 32, 32, 32, 32)
        addView(ImageView(context).apply {
            background = ui.rect(C.QR_BG, 20)
            ui.pad(this, 20, 20, 20, 20)
            bindQr(this, serverUrl)
            contentDescription = "QR-код для телефона"
        }, ui.lin(340, 340))
        addView(ui.text("Наведите камеру на код", 28, C.T1, 600), ui.lin(t = 22))
        addView(ui.text(serverUrl.ifEmpty { "Нет подключения к сети" }, 26, C.T1, 500), ui.lin(t = 8))
        addView(ui.row {
            addView(Spinner(context, ui.p(3).toFloat()), ui.lin(28, 28, r = 14))
            addView(ui.text("Ждём ссылку с телефона…", 24, C.T2))
        }, ui.lin(t = 18))
        addView(ui.text("Телефон и ТВ должны быть в одной сети", 22, C.T3), ui.lin(t = 6))
    }

    // ---------------------------------------------------------------- отрисовка

    private fun render() {
        val u = ui
        if (!::pane.isInitialized) return
        val (head, list) = build(view)
        items = list.filter { it.type != "view" }
        index = index.coerceIn(0, (items.size - 1).coerceAtLeast(0))
        headDate.text = headDate(System.currentTimeMillis())
        catsBox.removeAllViews()
        val onb = view == "onb"
        catsBox.visibility = if (!onb) View.VISIBLE else View.GONE
        if (!onb) cats.forEachIndexed { i, (id, t) ->
            val sel = !inPane && i == cat
            val act = i == cat
            val color = if (sel) C.INK else if (act) C.WHITE else C.T2
            catsBox.addView(u.row {
                background = if (sel) u.rect(C.WHITE, 14) else if (act) u.rect(C.S3H, 14) else null
                u.pad(this, 22, 0, 22, 0)
                val icon = when (id) { "playlists" -> R.drawable.ic_list; "playback" -> R.drawable.ic_frame; "plugins" -> R.drawable.ic_plug; else -> R.drawable.ic_info }
                addView(u.icon(icon, 32, if (sel) C.INK else if (act) C.WHITE else C.T3), u.lin(32, 32, r = 18))
                addView(u.text(t, 28, color, if (sel) 600 else if (act) 500 else 400))
                if (id == "playlists" && !Repo.prefs.seen("playlists")) addView(u.newTag(), u.lin(l = 12))
                addView(View(context), u.lin(0, 1, 1f))
                val count = when (id) {
                    "playlists" -> Repo.playlists.value.size.toString()
                    "plugins" -> Plugins.items.value.let { l -> if (l.isEmpty()) "нет" else "${l.count { it.enabled }} из ${l.size}" }
                    else -> ""
                }
                addView(u.text(count, 24, if (sel) C.INK else if (act) C.T2_FOCUS else C.T3))
                contentDescription = t
                setOnClickListener { inPane = false; cat = i; openView(id) }
            }, u.lin(MATCH, 72, b = 6))
        }
        (paneScroll.layoutParams as? FrameLayout.LayoutParams)?.leftMargin = u.p(if (onb) 96 else PANE_L)
        renderQrCard()
        paneScroll.requestLayout()

        pane.removeAllViews()
        head.forEach { pane.addView(it) }
        var k = 0
        var btnRow: LinearLayout? = null
        for (it in list) {
            if (it.type != "btn") btnRow = null
            when (it.type) {
                "view" -> pane.addView(it.view!!())
                "row" -> { pane.addView(row(it, k), u.lin(MATCH, WRAP, b = 12)); k++ }
                "btn" -> {
                    if (btnRow == null) { btnRow = u.row(); pane.addView(btnRow, u.lin(MATCH, WRAP, t = 28)) }
                    val i = k
                    val sel = inPane && i == index
                    btnRow.addView(button(it.title, it.icon, sel, it.danger, it.off, it.spin, primary = it.primary).apply {
                        setOnClickListener { _ -> if (!it.off) { index = i; inPane = true; it.action?.invoke() } }
                    }, u.lin(WRAP, 60, r = 14))
                    k++
                }
            }
        }
        renderHints()
        paneScroll.post { pane.findViewWithTag<View>("sel")?.let { v -> paneScroll.smoothScrollTo(0, (v.top - u.p(120)).coerceAtLeast(0)) } }
    }

    private fun row(it: Item, i: Int): View {
        val u = ui
        val sel = inPane && i == index
        val main = if (it.off) C.TD else if (sel) C.INK else C.T1
        val second = if (sel) C.INK_MUTED else C.T2
        return u.row {
            background = if (sel) u.rect(C.WHITE, 18, C.WHITE, 2) else u.rect(0xFF14161B.toInt(), 18, 0xFF262A33.toInt(), 2)
            minimumHeight = u.p(96)
            u.pad(this, 24, 18, 28, 18)
            if (sel) tag = "sel"
            val chip = if (sel) 0x1A0B0C0E else C.S3
            when {
                it.order > 0 -> addView(u.text(it.order.toString(), 26, if (sel) C.INK else C.T2, 600).apply { gravity = Gravity.CENTER; background = u.rect(chip, 999) }, u.lin(60, 60, r = 22))
                it.spin -> addView(u.box { background = u.rect(chip, 999); addView(Spinner(context, u.p(4).toFloat()), u.fr(30, 30, Gravity.CENTER)) }, u.lin(60, 60, r = 22))
                it.icon != 0 -> addView(u.box { background = u.rect(chip, 999); addView(u.icon(it.icon, 32, if (sel) C.INK else C.T1), u.fr(32, 32, Gravity.CENTER)) }, u.lin(60, 60, r = 22))
            }
            addView(u.col {
                addView(u.text(it.title, 28, main, if (sel) 600 else 500))
                if (it.desc.isNotEmpty()) addView(u.text(it.desc, 24, second, lines = 2))
            }, u.lin(0, WRAP, 1f))
            if (it.value.isNotEmpty()) addView(u.row {
                val c = if (it.valueColor == C.ERROR) C.ERROR else if (sel) C.INK_MUTED else if (it.valueColor != 0) it.valueColor else C.T2
                if (it.valueIcon != 0) addView(u.icon(it.valueIcon, 28, if (it.valueIcon == R.drawable.ic_check) C.SUCCESS else c), u.lin(28, 28, r = 10))
                addView(u.text(it.value, 26, c))
            }, u.lin(l = 24))
            if (it.sw != null) addView(u.switch(it.sw, sel, 72), u.lin(72, 40, l = 24))
            else if (it.chev) addView(u.icon(R.drawable.ic_chevron_right, 26, second), u.lin(26, 26, l = 16))
            contentDescription = it.title + if (it.value.isNotEmpty()) ", " + it.value else ""
            if (it.sw != null) stateDescription(this, it.sw)
            setOnClickListener { _ -> index = i; inPane = true; it.action?.invoke() }
            if (it.hold != null) setOnLongClickListener { _ -> index = i; inPane = true; it.hold.invoke(); true }
        }
    }

    private fun stateDescription(v: View, on: Boolean) { if (android.os.Build.VERSION.SDK_INT >= 30) v.stateDescription = if (on) "включено" else "выключено" }

    private fun renderHints() {
        hintsBox.removeAllViews()
        val cur = items.getOrNull(index)
        val h: Array<Pair<String, String>> = when {
            view == "onb" -> arrayOf("back" to "Выйти")
            !inPane -> arrayOf("ud" to "Выбор", "ok" to "Открыть", "back" to "Назад")
            view == "plview" || view == "pladd" || view == "plugadd" || view == "plugin" -> arrayOf("lr" to "Кнопки", "ok" to "Нажать", "back" to "К списку")
            view == "plugins" -> arrayOf("ok" to "Открыть", "hold" to if (cur?.hold != null) "Вкл/выкл · Удалить" else "", "back" to "Закрыть")
            view == "playlists" -> arrayOf("ok" to "Открыть", "hold" to if (cur?.hold != null) "Сделать активным · Обновить · Удалить" else "", "l" to "Разделы", "back" to "Назад")
            else -> arrayOf("ud" to "Выбор", "ok" to "Открыть / Переключить", "l" to "Разделы", "back" to "Назад")
        }
        hintsBox.addView(hints(*h), ui.fr(WRAP, MATCH))
    }

    // ---------------------------------------------------------------- действия

    private var refreshJob: Job? = null
    private var epgToastJob: Job? = null

    private fun refreshChannels() {
        Repo.refreshAsync(forceEpg = false)
        refreshJob?.cancel()
        refreshJob = scope.launch {
            var seenLoading = false
            Repo.playlistState.collect { st ->
                if (st is LoadState.Loading) seenLoading = true
                else if (seenLoading) {
                    if (st is LoadState.Ready) toast("Список обновлён · " + chCount(Repo.playlist.value.channels.size), "ok")
                    else if (st is LoadState.Error) toast("Не удалось обновить список: " + st.message.replaceFirstChar { it.lowercase() } + " Работает прежний список.", "warn")
                    refreshJob = null
                    throw CancellationException()
                }
            }
        }
        render()
    }

    private fun refreshEpgManual() {
        toast("Обновляем телепрограмму…", "wait")
        Repo.refreshEpg(force = true)
        epgToastJob?.cancel()
        epgToastJob = scope.launch {
            var seenLoading = false
            Repo.epgState.collect { st ->
                if (st is LoadState.Loading) seenLoading = true
                else if (seenLoading) {
                    if (st is LoadState.Ready) toast("Телепрограмма обновлена", "ok")
                    else if (st is LoadState.Error) toast(st.message, "warn")
                    epgToastJob = null
                    throw CancellationException()
                }
            }
        }
        render()
    }

    private fun askDeletePlaylist(p: PlaylistInfo) {
        if (p.id == Repo.activeId) return
        openDialog("Удалить плейлист «${p.name}»?", "Избранное останется. Чтобы вернуть плейлист, понадобится его ссылка.", listOf(
            DialogButton("Удалить", danger = true, icon = R.drawable.ic_trash) {
                closeDialog()
                val i = Repo.playlists.value.indexOfFirst { it.id == p.id }
                Repo.deletePlaylist(p.id)
                toast("Плейлист «${p.name}» удалён")
                openView("playlists", i.coerceAtMost(Repo.playlists.value.size - 1).coerceAtLeast(0))
            },
            DialogButton("Отмена") { closeDialog() }), focus = 1)
    }

    private fun playlistMenu(p: PlaylistInfo) {
        val active = p.id == Repo.activeId
        openPop(p.name, listOf(
            PopItem("Сделать активным", R.drawable.ic_check, off = active) { activate(p) },
            PopItem("Обновить", R.drawable.ic_refresh) { if (active) refreshChannels() else recheck(p) },
            PopItem("Изменить по QR", R.drawable.ic_phone) { openPlaylistDetail(p) },
            PopItem("Удалить…", R.drawable.ic_trash, danger = true, off = active) { askDeletePlaylist(p) }), 1240, 300, if (active) 1 else 0)
    }

    private fun activate(p: PlaylistInfo) {
        toast("Загружаем «${p.name}»…", "wait")
        scope.launch {
            val error = Repo.activate(p.id)
            if (error == null) toast("Плейлист «${p.name}» · " + chCount(Repo.playlist.value.channels.size), "ok")
            else toast("«${p.name}» не загрузился: " + error.trimEnd('.').replaceFirstChar { it.lowercase() }, "warn")
            render()
        }
    }

    private fun recheck(p: PlaylistInfo) {
        toast("Обновляем «${p.name}»…", "wait")
        scope.launch {
            val error = Repo.recheck(p.id)
            if (error == null) toast("Список обновлён · " + chCount(Repo.playlists.value.firstOrNull { it.id == p.id }?.count ?: 0), "ok")
            else toast("«${p.name}» не загрузился: " + error.trimEnd('.').replaceFirstChar { it.lowercase() }, "warn")
        }
    }

    /** Плейлист, пришедший с телефона по QR: проверяется и сохраняется сразу без ручных полей. */
    private fun fromPhonePlaylist(name: String, playlist: String, epg: String) {
        if (busy != null) return
        val url = playlist.trim()
        val isOnb = Repo.active == null || view == "onb"
        val targetId = if (!isOnb && view == "plview") detailPlId else null
        pairError = ""
        pendingUrl = url
        busy = scope.launch {
            val error = Repo.savePlaylist(targetId, name, url, epg)
            busy = null
            if (error != null) {
                val chs = Repo.playlist.value.channels.size
                pairError = if (!isOnb && targetId == Repo.activeId && chs > 0) "$error Работает прежний список: ${chCount(chs)}." else error
                render()
                return@launch
            }
            if (isOnb) {
                finish()
                return@launch
            }
            val p = Repo.playlists.value.firstOrNull { it.url == url && (targetId == null || it.id == targetId) }
            toast("Плейлист «${p?.name ?: name}» сохранён" + if ((p?.count ?: 0) > 0) " · " + chCount(p!!.count) else "", "ok")
            openView("playlists", Repo.playlists.value.indexOfFirst { it.id == p?.id }.coerceAtLeast(0))
        }
        render()
    }

    /** Отдельная ссылка на телепрограмму (EPG), пришедшая с телефона по QR. */
    private fun fromPhoneEpg(epg: String) {
        if (busy != null) return
        val targetId = if (view == "plview") detailPlId else Repo.activeId
        pairError = ""
        busy = scope.launch {
            val error = Repo.updateEpgUrl(targetId, epg)
            busy = null
            if (error != null) { pairError = error; toast(error, "warn"); render(); return@launch }
            toast("Телепрограмма обновлена", "ok")
            if (view == "pladd") openView("playlists", 0) else render()
        }
        render()
    }

    /** Плагин (.js), пришедший с телефона по QR. */
    private fun fromPhonePlugin(link: String) {
        if (busy != null) return
        pairError = ""
        busy = scope.launch {
            val error = Plugins.add(link)
            busy = null
            if (error != null) { pairError = error; toast(error, "warn"); render(); return@launch }
            val list = Plugins.items.value
            toast("Плагин «${list.last().title}» добавлен", "ok")
            openView("plugins", list.size - 1)
        }
        render()
    }

    private fun checkUpdate() {
        val ready = Updater.state.value as? Updater.State.Ready
        if (ready != null) startActivity(Intent(this, UpdateActivity::class.java))
        else { manualCheck = true; Updater.check(this) }
    }

    private fun onUpdate(st: Updater.State) {
        val (text, color) = when (st) {
            Updater.State.Idle -> "" to 0
            Updater.State.Checking -> "Проверяю…" to C.T2
            is Updater.State.UpToDate -> "У вас последняя версия" to C.T2
            is Updater.State.Downloading -> "Скачиваю ${st.version}… ${st.percent}%" to C.T2
            is Updater.State.Ready -> "Готова ${st.version} — нажмите ОК" to C.SUCCESS
            is Updater.State.Error -> "Не получилось проверить" to C.ERROR
        }
        updStatus = text; updColor = color
        if (st is Updater.State.Ready && manualCheck) { manualCheck = false; startActivity(Intent(this, UpdateActivity::class.java)) }
        if (view == "app") render()
    }

    // ---------- плагины ----------
    private fun togglePlugin(i: Int) {
        val p = Plugins.items.value.getOrNull(i) ?: return
        scope.launch {
            Plugins.setEnabled(i, !p.enabled)
            toast(if (p.enabled) "Плагин выключен" else "Плагин включён")
            render()
        }
    }

    private fun refreshPluginCode(i: Int) {
        toast("Загружаем код плагина…", "wait")
        scope.launch { toast(Plugins.refreshOne(i)); render() }
    }

    private fun pluginMenu(i: Int) {
        val p = Plugins.items.value.getOrNull(i) ?: return
        openPop(p.title, listOf(
            PopItem(if (p.enabled) "Выключить" else "Включить", if (p.enabled) R.drawable.ic_close else R.drawable.ic_check) { togglePlugin(i) },
            PopItem("Удалить…", R.drawable.ic_trash, danger = true) { askDeletePlugin(i) }), 1240, 300, 0)
    }

    private fun askDeletePlugin(i: Int) {
        val p = Plugins.items.value.getOrNull(i) ?: return
        openDialog("Удалить плагин «${p.title}»?", "Каналы останутся без его изменений. Чтобы вернуть плагин, понадобится ссылка на его файл.", listOf(
            DialogButton("Удалить", danger = true, icon = R.drawable.ic_trash) { closeDialog(); deletePlugin(i) },
            DialogButton("Отмена") { closeDialog() }), focus = 1)
    }

    /** Удаление с «Вернуть» на 6 с; фокус — на следующем плагине, иначе на предыдущем, иначе на «Добавить плагин». */
    private fun deletePlugin(i: Int) {
        scope.launch {
            val item = Plugins.remove(i) ?: return@launch
            openView("plugins", i.coerceAtMost(Plugins.items.value.size - 1).coerceAtLeast(0).let { if (Plugins.items.value.isEmpty()) 0 else it })
            toast("Плагин «${item.title}» удалён", action = ToastAction("Вернуть", {
                scope.launch { Plugins.restore(i, item); toast("Плагин возвращён"); if (view == "plugins") { index = i; render() } }
            }))
        }
    }

    // ---------------------------------------------------------------- кнопки пульта

    override fun holdable(): Boolean = inPane && items.getOrNull(index)?.hold != null

    override fun onHoldOk(): Boolean { val h = items.getOrNull(index)?.hold ?: return false; h(); return true }

    override fun onOk() {
        if (view == "onb") return
        if (!inPane) { if (items.isNotEmpty()) { inPane = true; index = 0; render() }; return }
        val it = items.getOrNull(index) ?: return
        if (it.off) return
        it.action?.invoke()
    }

    private fun move(dir: Int) {
        val cur = items.getOrNull(index)
        var i = index + dir
        while (i in items.indices) {
            if (items[i].r != cur?.r && !items[i].off) {
                while (dir < 0 && i > 0 && items[i - 1].r == items[i].r && !items[i - 1].off) i--
                index = i; break
            }
            i += dir
        }
        render()
    }

    override fun onKey(key: Key, event: KeyEvent) {
        if (view == "onb") return
        if (!inPane) {
            when (key) {
                Key.UP -> if (cat > 0) { cat--; view = cats[cat].first; index = 0; render() }
                Key.DOWN -> if (cat < cats.size - 1) { cat++; view = cats[cat].first; index = 0; render() }
                Key.RIGHT -> onOk()
                else -> Unit
            }
            if (view == "playlists") this@SettingsActivity.handler.postDelayed({ Repo.prefs.markSeen("playlists") }, 4000)
            return
        }
        val cur = items.getOrNull(index)
        when (key) {
            Key.UP -> move(-1)
            Key.DOWN -> move(1)
            Key.LEFT -> if (index > 0 && items[index - 1].r == cur?.r && !items[index - 1].off) { index--; render() }
                else if (view in listOf("playlists", "playback", "app", "plugins")) { inPane = false; render() }
            Key.RIGHT -> if (index < items.size - 1 && items[index + 1].r == cur?.r && !items[index + 1].off) { index++; render() }
            Key.DEL -> cur?.del?.invoke()
            else -> Unit
        }
    }

    override fun onBack() {
        when (view) {
            "onb" -> {
                if (busy != null) { busy?.cancel(); busy = null; render(); return }
                finishAffinity()
            }
            "plview", "pladd" -> {
                if (busy != null) { busy?.cancel(); busy = null; render(); return }
                val i = if (view == "plview") Repo.playlists.value.indexOfFirst { it.id == detailPlId } else -1
                pairError = ""
                openView("playlists", if (i >= 0) i else Repo.playlists.value.size)
            }
            "plugadd" -> {
                if (busy != null) { busy?.cancel(); busy = null; render(); return }
                pairError = ""
                openView("plugins", Plugins.items.value.size)
            }
            "plugin" -> openView("plugins", plugIndex)
            else -> if (inPane) { inPane = false; render() } else finish()
        }
    }

    override fun onLayerClosed() = render()
}
