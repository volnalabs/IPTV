package com.volnalabs.tv.ui

import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.text.style.UnderlineSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import coil.dispose
import coil.load
import com.volnalabs.tv.R
import com.volnalabs.tv.data.Channel
import com.volnalabs.tv.data.Programme
import com.volnalabs.tv.data.Repo

/**
 * Слои телевизора поверх видео: открытый Live OSD, монохромная панель архива, ввод номера,
 * громкость, плавающая карточка состояний, 3-колоночный гид и поиск.
 * Размеры — px холста 1920×1080; на Android TV это dp × 2.
 * Горячие слои (OSD, плитки, меню, программа, клавиатура) переиспользуют созданные View-пулы.
 */
class TvLayers(private val a: MainActivity) {
    private val u: Ui get() = a.ui
    private val h = Handler(Looper.getMainLooper())

    lateinit var osdScrimTop: View
    lateinit var topLeft: LinearLayout
    lateinit var osdBack: FrameLayout
    lateinit var osdMeta: LinearLayout
    lateinit var osd: LinearLayout
    lateinit var archTag: LinearLayout
    lateinit var topRight: FrameLayout
    lateinit var zapChip: LinearLayout
    lateinit var vol: LinearLayout
    lateinit var ctl: LinearLayout
    lateinit var stateLayer: FrameLayout
    lateinit var guide: FrameLayout
    lateinit var gTitle: LinearLayout
    lateinit var gSearch: FrameLayout
    lateinit var gClock: LinearLayout
    lateinit var gSet: FrameLayout
    /** Фокус в шапке гида: 0 — плейлист, 1 — поиск, 2 — настройки. */
    var headIndex = 0
    /** Из какой зоны вошли в шапку гида (для симметричного возврата по ▼ и Назад). */
    var headFrom = "groups"
    lateinit var gMenu: LinearLayout
    lateinit var gChans: FrameLayout
    lateinit var gDet: LinearLayout
    lateinit var gHints: FrameLayout
    lateinit var search: FrameLayout
    lateinit var searchText: TextView
    lateinit var kb: LinearLayout
    lateinit var searchHead: TextView
    lateinit var results: LinearLayout
    lateinit var searchHints: FrameLayout
    lateinit var numpad: LinearLayout
    lateinit var numHints: FrameLayout

    var progKey = ""

    fun build() {
        val root = a.root
        stateLayer = u.box { visibility = View.GONE }
        root.addView(stateLayer, u.fr(MATCH, MATCH))

        osdScrimTop = View(a).apply {
            visibility = View.GONE
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(0xB8000000.toInt(), 0x00000000),
            )
        }
        root.addView(osdScrimTop, u.fr(MATCH, 136, Gravity.TOP))

        osd = u.row(Gravity.BOTTOM) {
            visibility = View.GONE
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(0x00000000, 0xA8000000.toInt(), 0xE8000000.toInt()),
            )
            u.pad(this, 96, 0, 96, 48)
        }
        root.addView(osd, u.fr(MATCH, 220, Gravity.BOTTOM))

        ctl = u.col {
            visibility = View.GONE
            background = u.rect(C.S1, 22, C.CTL_SEP, 1)
            u.pad(this, 32, 22, 32, 22)
        }
        root.addView(ctl, u.fr(MATCH, WRAP, Gravity.BOTTOM, l = 96, r = 96, b = 48))

        osdBack = u.box {
            visibility = View.GONE
            background = u.rect(0x7A0F1013, 999, 0x33FFFFFF, 1)
            addView(u.icon(R.drawable.ic_chevron_left, 28, C.WHITE), u.fr(28, 28, Gravity.CENTER))
            contentDescription = "Список каналов"
            setOnClickListener { if (a.arch == null) openGuide() }
        }
        osdMeta = u.row(Gravity.CENTER_VERTICAL) { visibility = View.GONE }
        archTag = u.row(Gravity.CENTER_VERTICAL) { visibility = View.GONE }
        topLeft = u.row(Gravity.CENTER_VERTICAL) {
            addView(osdBack, u.lin(44, 44, r = 14))
            addView(osdMeta, u.lin(WRAP, WRAP))
            addView(archTag, u.lin(WRAP, 46))
        }
        root.addView(topLeft, u.fr(WRAP, WRAP, Gravity.TOP or Gravity.START, l = 96, t = 48))

        topRight = u.box { visibility = View.GONE }
        root.addView(topRight, u.fr(WRAP, WRAP, Gravity.TOP or Gravity.END, r = 96, t = 48))

        zapChip = u.row {
            visibility = View.GONE
            background = u.rect(C.S1, 999, C.CTL_SEP, 1)
            u.pad(this, 22, 0, 22, 0)
        }
        root.addView(zapChip, u.fr(WRAP, 48, l = 96, t = 108))

        vol = u.row { visibility = View.GONE }
        root.addView(vol, u.fr(WRAP, WRAP, Gravity.TOP or Gravity.END, r = 96, t = 48))

        buildGuide()
        buildSearch()

        numpad = u.col {
            visibility = View.GONE
            background = u.rect(C.S1, 22, C.CTL_SEP, 1)
            u.pad(this, 16, 28, 16, 22)
        }
        root.addView(numpad, u.fr(720, WRAP, Gravity.TOP or Gravity.END, r = 96, t = 48))

        numHints = u.box { visibility = View.GONE }
        root.addView(numHints, u.fr(WRAP, 54, Gravity.BOTTOM or Gravity.END, r = 96, b = 48))
    }

    // ================================================================ общие куски

    /** Строка канала (поиск, ввод номера): номер · логотип · название и передача · избранное. */
    fun chRow(c: Channel, sel: Boolean, act: Boolean = false, digits: Int = 0, name: CharSequence? = null, bar: Boolean = true): LinearLayout {
        val now = System.currentTimeMillis()
        val e = a.epg.forChannel(c)
        val p = e?.indexAt(now) ?: -1
        val inkMain = if (sel) C.INK else C.T1
        val inkSub = if (sel) C.INK_MUTED else if (p < 0) C.T3 else C.T2
        val inkNum = if (sel) C.INK_MUTED else C.T3
        return u.row {
            background = when {
                sel -> u.rect(C.FOCUS_BG, 14)
                act -> u.rect(C.S3H, 14)
                else -> null
            }
            u.pad(this, 16, 0, 24, 0)
            val num = c.number.toString()
            val no: CharSequence = if (digits > 0) SpannableString(num).apply {
                setSpan(StyleSpan(android.graphics.Typeface.BOLD), 0, minOf(digits, num.length), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                setSpan(ForegroundColorSpan(if (sel) C.INK else C.WHITE), 0, minOf(digits, num.length), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else num
            addView(u.numLabel(no, 28, inkNum, 600).apply { gravity = Gravity.END; minimumWidth = u.p(72) }, u.lin(WRAP, WRAP, r = 20))
            addView(u.logo(c, 104, 76, 12, C.TILE, inset = 8, withBorder = false), u.lin(104, 76, r = 20))
            addView(u.col {
                addView(u.text(name ?: c.name, 30, inkMain, if (sel) 700 else 500))
                val sub = if (p >= 0) e!!.titles[p] else if (a.epg.byId.isNotEmpty()) "Нет телепрограммы" else c.group
                addView(u.text(sub, 24, inkSub))
                if (p >= 0 && bar) addView(
                    u.bar(
                        (now - e!!.starts[p]).toFloat() / (e.stops[p] - e.starts[p]).coerceAtLeast(1),
                        if (sel) 0x330B0C0E else C.TRACK,
                        if (sel) C.INK else C.WHITE,
                        3,
                    ),
                    u.lin(MATCH, 3, t = 8),
                )
            }, u.lin(0, WRAP, 1f))
            if (a.isFav(c)) addView(u.icon(R.drawable.ic_star_filled, 30, if (sel) C.INK else C.T2), u.lin(30, 30, l = 16))
            contentDescription = "${c.number}, ${c.name}" + if (p >= 0) ", сейчас: ${e!!.titles[p]}" else ""
        }
    }

    private fun state(icon: Int, title: String, text: String): LinearLayout = u.col {
        u.pad(this, 0, 36, 0, 0)
        addView(u.icon(icon, 52, C.T2), u.lin(52, 52))
        addView(u.text(title, 34, C.T1, 600, lines = 2, lineHeight = 42), u.lin(MATCH, WRAP, t = 16))
        addView(u.text(text, 28, C.T2, lines = 4, lineHeight = 38), u.lin(MATCH, WRAP, t = 8))
    }

    private fun live(sel: Boolean = false) = u.row {
        val fg = if (sel) C.INK else C.WHITE
        addView(View(a).apply { background = u.rect(fg, 5) }, u.lin(10, 10, r = 8))
        addView(u.text("Эфир", 22, fg, 600))
    }

    private fun newTagIf(feature: String, label: String = "новое"): View? = if (Repo.prefs.seen(feature)) null else u.newTag(label)

    private fun setHints(box: FrameLayout, vararg items: Pair<String, String>, onVideo: Boolean = false) {
        box.removeAllViews()
        box.addView(a.hints(*items, onVideo = onVideo), u.fr(WRAP, MATCH))
    }

    private fun spinner(size: Int, stroke: Int) = Spinner(a, u.p(stroke).toFloat()).apply { layoutParams = LinearLayout.LayoutParams(u.p(size), u.p(size)) }

    // ================================================================ открытый Live OSD, верхняя полоса, состояния

    fun osdShown() = osd.visibility == View.VISIBLE
    private val hideInfoTask = Runnable { hideInfo() }

    private fun syncTopScrim() {
        val show = osdShown() || ctl.visibility == View.VISIBLE
        osdScrimTop.visibility = if (show) View.VISIBLE else View.GONE
    }

    fun showInfo() {
        if (a.cur == null || !(a.zone == "play" || a.zone == "ctl")) return
        if (ctl.visibility == View.VISIBLE) { syncTopScrim(); renderTopMeta(); renderTopRight(); return }
        renderOsd()
        osd.visibility = View.VISIBLE
        syncTopScrim()
        renderTopMeta()
        renderTopRight()
        h.removeCallbacks(hideInfoTask)
        if (!(a.arch != null && a.paused)) h.postDelayed(hideInfoTask, 5000)
    }

    fun hideInfo() {
        h.removeCallbacks(hideInfoTask)
        osd.visibility = View.GONE
        syncTopScrim()
        renderTopMeta()
        renderTopRight()
    }

    private fun archText(p: Programme) = "Запись · " + whenText(p.start, System.currentTimeMillis())

    private fun archTagView(p: Programme) = u.row(Gravity.CENTER_VERTICAL) {
        background = u.rect(C.S1, 999, C.LINE_CTL, 1)
        u.pad(this, 18, 0, 18, 0)
        addView(u.icon(R.drawable.ic_history, 22, C.WHITE), u.lin(22, 22, r = 10))
        addView(u.text(archText(p), 22, C.WHITE, 600))
    }

    private var topMetaKey = ""
    fun renderTopMeta() {
        val showLive = osdShown() && a.arch == null && a.cur != null
        osdBack.visibility = if (showLive) View.VISIBLE else View.GONE
        if (!showLive) {
            osdMeta.visibility = View.GONE
            topMetaKey = ""
            return
        }
        val res = a.videoRes
        val k = "live|$res"
        if (topMetaKey == k && osdMeta.visibility == View.VISIBLE) return
        topMetaKey = k
        osdMeta.removeAllViews()
        if (res.isNotEmpty()) {
            osdMeta.addView(
                u.text(res, 20, C.WHITE, 600).apply {
                    background = u.rect(0x7A0F1013, 999, 0x33FFFFFF, 1)
                    u.pad(this, 16, 0, 16, 0)
                    gravity = Gravity.CENTER
                },
                u.lin(WRAP, 40, r = 10),
            )
        }
        osdMeta.addView(
            u.row(Gravity.CENTER_VERTICAL) {
                background = u.rect(0x7A0F1013, 999, 0x33FFFFFF, 1)
                u.pad(this, 16, 0, 16, 0)
                addView(View(a).apply { background = u.rect(C.WHITE, 4) }, u.lin(8, 8, r = 8))
                addView(u.text("Эфир", 20, C.WHITE, 600))
            },
            u.lin(WRAP, 40),
        )
        osdMeta.visibility = View.VISIBLE
    }

    private class OsdHolder(
        val logo: LogoView,
        val numText: TextView,
        val groupText: TextView,
        val nameText: TextView,
        val progTime: TextView,
        val progTitle: TextView,
        val progBar: ProgressBarView,
        val nextSep: TextView,
        val nextText: TextView,
        val progEmpty: TextView,
        val streamBtn: FrameLayout,
    )
    private var osdHolder: OsdHolder? = null
    private var topRightKey = ""
    private var topRightClock: TextView? = null

    private fun ensureOsdHolder(): OsdHolder {
        osdHolder?.let { return it }
        osd.removeAllViews()
        val logo = u.logoView(108, 80)
        osd.addView(logo, u.lin(108, 80, r = 24))

        // Вертикальный блок ^ номер v: WRAP_CONTENT без ellipsize — номера 1, 10, 1465, 12345 никогда не обрезаются в «1...»
        val numText = u.numLabel("", 44, C.WHITE, 700).apply { gravity = Gravity.CENTER_HORIZONTAL }
        osd.addView(
            u.col(Gravity.CENTER_HORIZONTAL) {
                minimumWidth = u.p(72)
                addView(u.icon(R.drawable.ic_chevron_up, 20, C.T2), u.lin(20, 20, b = 2))
                addView(numText, u.lin(WRAP, WRAP))
                addView(u.icon(R.drawable.ic_chevron_down, 20, C.T2), u.lin(20, 20, t = 2))
            },
            u.lin(WRAP, WRAP, r = 28),
        )

        val groupText = u.text("", 22, C.T2, 500)
        val nameText = u.text("", 48, C.WHITE, 700).apply { letterSpacing = -0.02f }
        val progTime = u.text("", 22, C.T2, 500)
        val progTitle = u.text("", 24, C.WHITE, 500).apply { maxWidth = u.p(520) }
        val progBar = u.bar(0f, C.OSD_TRACK, C.WHITE, 3)
        val nextSep = u.text("|", 22, C.T3, 400)
        val nextText = u.text("", 22, C.T2, 400)
        val progEmpty = u.text("", 24, C.T2)

        osd.addView(
            u.col {
                addView(groupText, u.lin(MATCH, WRAP))
                addView(nameText, u.lin(MATCH, WRAP, t = 2))
                addView(
                    u.row(Gravity.CENTER_VERTICAL) {
                        addView(progTime, u.lin(WRAP, WRAP, r = 14))
                        addView(progTitle, u.lin(WRAP, WRAP, r = 16))
                        addView(progBar, u.lin(160, 3, r = 18))
                        addView(nextSep, u.lin(WRAP, WRAP, r = 14))
                        addView(nextText, u.lin(0, WRAP, 1f))
                        addView(progEmpty, u.lin(0, WRAP, 1f))
                    },
                    u.lin(MATCH, WRAP, t = 10),
                )
            },
            u.lin(0, WRAP, 1f),
        )

        val streamBtn = u.box {
            background = u.rect(0x8814161B.toInt(), 999, 0x33FFFFFF, 1)
            addView(u.icon(R.drawable.ic_frame, 24, C.WHITE), u.fr(24, 24, Gravity.CENTER))
            contentDescription = "Параметры потока"
            setOnClickListener { a.openStreamOptions() }
        }
        osd.addView(streamBtn, u.lin(48, 48, l = 24, b = 12))

        return OsdHolder(
            logo, numText, groupText, nameText, progTime, progTitle, progBar, nextSep, nextText, progEmpty, streamBtn,
        ).also { osdHolder = it }
    }

    fun renderOsd() {
        val ch = a.sel ?: a.cur ?: return
        val now = System.currentTimeMillis()
        val arch = if (a.sel == null) a.arch else null
        val e = a.epg.forChannel(ch)
        val p = e?.indexAt(now) ?: -1
        val o = ensureOsdHolder()

        u.bindLogo(o.logo, ch, 108, 80, 14, C.TILE, inset = 10, withBorder = false)
        val numStr = a.numText(ch.number)
        if (o.numText.text.toString() != numStr) o.numText.text = numStr
        val numSz = when {
            numStr.length >= 5 -> 30f
            numStr.length == 4 -> 36f
            else -> 44f
        }
        o.numText.setTextSize(TypedValue.COMPLEX_UNIT_PX, numSz * u.scale)

        if (o.groupText.text.toString() != ch.group) o.groupText.text = ch.group
        if (o.nameText.text.toString() != ch.name) o.nameText.text = ch.name

        val nextProg: Programme? = when {
            arch != null && e != null -> {
                val ai = e.starts.indexOf(arch.start)
                if (ai >= 0 && ai + 1 < e.size) e[ai + 1] else null
            }
            p >= 0 && e != null && p + 1 < e.size -> e[p + 1]
            e != null -> e.next(now)
            else -> null
        }

        val hasCur = arch != null || p >= 0
        if (hasCur) {
            o.progEmpty.visibility = View.GONE
            o.progTime.visibility = View.VISIBLE
            o.progTitle.visibility = View.VISIBLE
            o.progBar.visibility = View.VISIBLE
            if (arch != null) {
                val tm = clock(arch.start) + " – " + clock(arch.stop)
                if (o.progTime.text.toString() != tm) o.progTime.text = tm
                if (o.progTitle.text.toString() != arch.title) o.progTitle.text = arch.title
                o.progBar.setProgress(a.position().toFloat() / a.archLength().coerceAtLeast(1), C.OSD_TRACK, C.WHITE)
            } else {
                val tm = clock(e!!.starts[p]) + " – " + clock(e.stops[p])
                val pt = e.titles[p].ifEmpty { "Без названия" }
                if (o.progTime.text.toString() != tm) o.progTime.text = tm
                if (o.progTitle.text.toString() != pt) o.progTitle.text = pt
                o.progBar.setProgress((now - e.starts[p]).toFloat() / (e.stops[p] - e.starts[p]).coerceAtLeast(1), C.OSD_TRACK, C.WHITE)
            }
            if (nextProg != null) {
                o.nextSep.visibility = View.VISIBLE
                o.nextText.visibility = View.VISIBLE
                val nt = clock(nextProg.start) + " " + nextProg.title.ifEmpty { "Без названия" }
                if (o.nextText.text.toString() != nt) o.nextText.text = nt
            } else {
                o.nextSep.visibility = View.GONE
                o.nextText.visibility = View.GONE
            }
        } else {
            o.progTime.visibility = View.GONE
            o.progTitle.visibility = View.GONE
            o.progBar.visibility = View.GONE
            o.nextSep.visibility = View.GONE
            o.nextText.visibility = View.GONE
            o.progEmpty.visibility = View.VISIBLE
            val em = if (a.epgLoading) "Телепрограмма загружается…" else "Для этого канала нет телепрограммы"
            if (o.progEmpty.text.toString() != em) o.progEmpty.text = em
        }
    }

    fun renderTopRight() {
        val ctlOn = ctl.visibility == View.VISIBLE
        val show = ctlOn || (osdShown() && vol.visibility != View.VISIBLE)
        topRight.visibility = if (show) View.VISIBLE else View.GONE
        if (!show) return
        if (ctlOn) {
            val k = "ctl|${ctlIndex < 0}|${scrub != null}|${a.paused}"
            if (topRightKey == k) return
            topRightKey = k
            topRightClock = null
            topRight.removeAllViews()
            topRight.background = u.rect(C.S1, 999, C.CTL_SEP, 1)
            u.pad(topRight, 22, 4, 22, 4)
            topRight.addView(
                if (ctlIndex < 0) a.hints(
                    "lr" to "Перемотка",
                    "ok" to if (scrub != null) "Перейти" else if (a.paused) "Продолжить" else "Пауза",
                    "d" to "Кнопки",
                    "back" to "Скрыть",
                    onVideo = true,
                ) else a.hints(
                    "lr" to "Выбор",
                    "ok" to "Нажать",
                    "u" to "Шкала",
                    "back" to "Скрыть",
                    onVideo = true,
                ),
                u.fr(WRAP, 46),
            )
        } else {
            val clk = clock(System.currentTimeMillis())
            val k = "clk|$clk"
            if (topRightKey == k && topRightClock != null) return
            topRightKey = k
            val tvClk = topRightClock ?: u.text(clk, 38, C.WHITE, 600).also {
                topRight.removeAllViews()
                topRight.background = null
                u.pad(topRight, 0, 2, 0, 0)
                topRight.addView(it, u.fr(WRAP, WRAP, Gravity.CENTER))
                topRightClock = it
            }
            if (tvClk.text.toString() != clk) tvClk.text = clk
        }
    }

    fun renderArchTag() {
        archTag.removeAllViews()
        val p = a.arch
        if (p == null) {
            archTag.visibility = View.GONE
            renderTopMeta()
            return
        }
        archTag.visibility = View.VISIBLE
        archTag.addView(archTagView(p), u.lin(WRAP, 44))
        if (a.paused) {
            archTag.addView(
                u.text("Пауза", 22, C.INK, 700).apply {
                    background = u.rect(C.WHITE, 999)
                    u.pad(this, 18, 0, 18, 0)
                    gravity = Gravity.CENTER_VERTICAL
                },
                u.lin(WRAP, 44, l = 10),
            )
        }
        renderTopMeta()
    }

    fun showZap() {
        zapChip.removeAllViews()
        zapChip.addView(u.icon(R.drawable.ic_chevron_up, 24, C.T2), u.lin(24, 24))
        zapChip.addView(u.icon(R.drawable.ic_chevron_down, 24, C.T2), u.lin(24, 24, r = 12))
        zapChip.addView(u.text("включится через 0,4 с после последнего нажатия", 22, C.T2))
        (zapChip.layoutParams as FrameLayout.LayoutParams).topMargin = u.p(if (a.arch != null || osdShown()) 108 else 48)
        zapChip.visibility = View.VISIBLE
    }

    fun hideZap() { zapChip.visibility = View.GONE }

    /** Плавающая монохромная карточка загрузки, буфера и ошибок. */
    fun renderState() {
        val name = a.state
        val ch = a.cur
        stateLayer.removeAllViews()
        if (name == null || ch == null) { stateLayer.visibility = View.GONE; return }
        stateLayer.visibility = View.VISIBLE
        stateLayer.setBackgroundColor(if (name == "buffer" || name == "noimage") 0 else 0xFF000000.toInt())

        fun chRowSmall() = u.row(Gravity.CENTER_VERTICAL) {
            addView(u.logo(ch, 84, 62, 12, C.TILE, inset = 8, withBorder = false), u.lin(84, 62, r = 18))
            addView(u.numLabel(a.numText(ch.number), 26, C.T2, 600), u.lin(WRAP, WRAP, r = 14))
            addView(u.text(ch.name, 26, C.WHITE, 600))
        }

        if (name == "loading" || name == "buffer") {
            stateLayer.addView(
                u.col(Gravity.CENTER_HORIZONTAL) {
                    background = u.rect(C.S1, 20, C.CTL_SEP, 1)
                    u.pad(this, 40, 30, 40, 30)
                    addView(PillLoaderView(a), u.lin(220, 4))
                    addView(u.text(if (name == "loading") "Подключаемся к каналу…" else "Подгружаем поток…", 24, C.T2, 500), u.lin(t = 18))
                },
                u.fr(WRAP, WRAP, Gravity.CENTER),
            )
            if (name == "loading" && !osdShown()) {
                stateLayer.addView(chRowSmall(), u.fr(WRAP, WRAP, Gravity.BOTTOM, l = 96, b = 48))
            }
            return
        }

        val (icon, title, text) = when (name) {
            "error" -> Triple(R.drawable.ic_warning, "Канал не включился", "Нет связи с сервером провайдера. OK — выбрать, ◀▶ — кнопки, ▲▼ — другой канал.")
            "denied" -> Triple(R.drawable.ic_alert, "Канал недоступен", "Провайдер не отдаёт этот поток (ошибка ${a.stateCode}). Обычно это ограничение подписки.")
            else -> Triple(R.drawable.ic_alert, "Есть звук, нет изображения", "Канал передаёт только звук или изображение ещё не пришло.")
        }
        val buttons = when (name) {
            "error" -> listOf("Повторить", "Список каналов")
            "denied" -> listOf("Другой канал")
            else -> listOf("Повторить")
        }
        val selBtn = a.stateBtn.coerceIn(0, (buttons.size - 1).coerceAtLeast(0))
        stateLayer.addView(
            u.col(Gravity.CENTER_HORIZONTAL) {
                background = u.rect(C.S1, 20, C.CTL_SEP, 1)
                u.pad(this, 48, 44, 48, 44)
                addView(chRowSmall(), u.lin(b = 26))
                addView(u.icon(icon, 52, if (name == "denied") C.ERROR else C.WHITE), u.lin(52, 52))
                addView(u.text(title, 34, C.WHITE, 700), u.lin(t = 14))
                addView(u.text(text, 26, C.T2, lines = 3, lineHeight = 36).apply { gravity = Gravity.CENTER }, u.lin(MATCH, WRAP, t = 10))
                addView(
                    u.row(Gravity.CENTER) {
                        buttons.forEachIndexed { i, label ->
                            addView(
                                a.button(label, focused = i == selBtn, primary = i == 0).apply {
                                    isClickable = true
                                    setOnClickListener {
                                        a.stateBtn = i
                                        when (name) {
                                            "error" -> if (i == 1) openGuide() else a.retryPlay()
                                            "denied" -> openGuide()
                                            else -> a.retryPlay()
                                        }
                                    }
                                },
                                u.lin(WRAP, 60, l = if (i > 0) 14 else 0),
                            )
                        }
                    },
                    u.lin(t = 28),
                )
                contentDescription = title
            },
            u.fr(820, WRAP, Gravity.CENTER),
        )
    }

    // ================================================================ панель архива (монохромный YouTube TV док)
    // ctlIndex = -1 — фокус на шкале; ▼ — на кнопку Пауза/Воспроизведение.

    class Btn(
        val id: String,
        val icon: Int,
        val title: String,
        val off: Boolean = false,
        val big: Boolean = false,
        val wide: Boolean = false,
        val side: Boolean = false,
    )
    var ctlIndex = -1
    /** Куда переходим по шкале, с; null — не перематываем. */
    var scrub: Long? = null
    private var scrubN = 0
    private var scrubAt = 0L
    private var btns: List<Btn> = emptyList()
    private val ctlTask = Runnable { if (scrub == null) closeCtl() else armCtl() }
    private val scrubTask = Runnable { scrubCommit() }
    private var ctlRenderToken = 0
    private var ctlBar: FrameLayout? = null
    private var ctlFill: View? = null
    private var ctlThumb: View? = null
    private var ctlBubble: TextView? = null
    private var ctlElapsed: TextView? = null

    private fun ctlButtons(): List<Btn> = listOf(
        Btn("prev", R.drawable.ic_skip_prev, "Предыдущая передача", off = a.adjArchive(-1) == null),
        Btn("rew", R.drawable.ic_rewind, "−30 с", off = a.position() < 1),
        Btn("pause", if (a.paused) R.drawable.ic_play else R.drawable.ic_pause, if (a.paused) "Продолжить" else "Пауза", big = true),
        Btn("fwd", R.drawable.ic_forward, "+30 с", off = a.archLength() - a.position() < 30),
        Btn("next", R.drawable.ic_skip_next, "Следующая передача", off = a.adjArchive(1) == null),
        Btn("live", R.drawable.ic_back, "В эфир", wide = true, side = true),
        Btn("stream", R.drawable.ic_frame, "Параметры потока", side = true),
    )

    fun renderCtl() {
        val ch = a.cur ?: return
        val arch = a.arch ?: return
        btns = ctlButtons()
        if (ctlIndex >= btns.size) ctlIndex = btns.size - 1
        while (ctlIndex >= 0 && btns[ctlIndex].off) ctlIndex--
        val focus = a.zone == "ctl"
        val onBar = focus && ctlIndex < 0
        val len = a.archLength().coerceAtLeast(1)
        val pos = (scrub ?: a.position()).coerceIn(0, len)
        val part = pos.toFloat() / len
        val renderToken = ++ctlRenderToken

        ctl.removeAllViews()
        ctlBar = null
        ctlFill = null
        ctlThumb = null
        ctlBubble = null
        ctlElapsed = null

        // Строка 1: название передачи, номер + канал + бейдж «Запись» слева; таймкоды справа
        val elapsed = u.text(duration(pos) + " / " + duration(len), 24, C.T2, 500)
        ctlElapsed = elapsed
        ctl.addView(
            u.row(Gravity.CENTER_VERTICAL) {
                addView(
                    u.col {
                        addView(u.text(arch.title.ifEmpty { "Без названия" }, 30, C.WHITE, 700).apply { letterSpacing = -0.01f })
                        addView(
                            u.row(Gravity.CENTER_VERTICAL) {
                                addView(u.numLabel(a.numText(ch.number), 22, C.T2, 600), u.lin(WRAP, WRAP, r = 10))
                                addView(u.text(ch.name, 22, C.T1, 500), u.lin(WRAP, WRAP, r = 12))
                                addView(
                                    u.text("Запись", 18, C.WHITE, 600).apply {
                                        background = u.rect(C.S3, 999, C.LINE_CTL, 1)
                                        u.pad(this, 12, 2, 12, 2)
                                    },
                                    u.lin(WRAP, WRAP, r = 10),
                                )
                                addView(u.text(whenText(arch.start, System.currentTimeMillis()), 20, C.T3))
                            },
                            u.lin(MATCH, WRAP, t = 4),
                        )
                    },
                    u.lin(0, WRAP, 1f, r = 24),
                )
                addView(elapsed, u.lin(WRAP, WRAP))
            },
            u.lin(MATCH, WRAP),
        )

        // Строка 2: монохромный таймлайн (6px -> 10px, белый ползунок, белый пузырёк времени с clamp [0, w-bubW])
        val bar = u.box()
        ctlBar = bar
        ctl.addView(bar, u.lin(MATCH, 72, t = 6))
        bar.post {
            if (renderToken != ctlRenderToken || bar.parent !== ctl) return@post
            val w = bar.width
            if (w <= 0) return@post
            val x = (w * part).toInt().coerceIn(0, w)
            val trackH = if (onBar) 10 else 6
            val trackR = trackH / 2
            val mid = u.p(16)
            bar.addView(
                View(a).apply { background = u.rect(0xFF2B303A.toInt(), trackR) },
                FrameLayout.LayoutParams(w, u.p(trackH), Gravity.BOTTOM).apply { bottomMargin = mid - u.p(trackH) / 2 },
            )
            val fill = View(a).apply { background = u.rect(C.WHITE, trackR) }
            bar.addView(
                fill,
                FrameLayout.LayoutParams(x.coerceAtLeast(u.p(trackH)).coerceAtMost(w), u.p(trackH), Gravity.BOTTOM).apply {
                    bottomMargin = mid - u.p(trackH) / 2
                },
            )
            ctlFill = fill
            val k = u.p(if (onBar) 22 else 16)
            val thumb = View(a).apply { background = u.rect(C.WHITE, if (onBar) 11 else 8, if (onBar) C.INK else 0, if (onBar) 2 else 0) }
            bar.addView(
                thumb,
                FrameLayout.LayoutParams(k, k, Gravity.BOTTOM).apply {
                    leftMargin = (x - k / 2).coerceIn(0, (w - k).coerceAtLeast(0))
                    bottomMargin = mid - k / 2
                },
            )
            ctlThumb = thumb
            if (onBar) {
                val bub = u.text(duration(pos), 22, C.INK, 700).apply {
                    background = u.rect(C.WHITE, 999)
                    u.pad(this, 16, 4, 16, 4)
                }
                bub.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
                bar.addView(
                    bub,
                    FrameLayout.LayoutParams(WRAP, WRAP, Gravity.TOP).apply {
                        leftMargin = (x - bub.measuredWidth / 2).coerceIn(0, (w - bub.measuredWidth).coerceAtLeast(0))
                    },
                )
                ctlBubble = bub
            }
            updateCtlProgress()
        }
        bar.contentDescription = "Перемотка, " + duration(pos)

        // Строка 3: по центру prev, -30с, Play/Pause, +30с, next; справа «В эфир» и параметры потока
        val row = u.box()
        val centerGroup = u.row(Gravity.CENTER)
        val rightGroup = u.row(Gravity.CENTER_VERTICAL)
        btns.forEachIndexed { i, b ->
            val sel = focus && i == ctlIndex
            val fg = when {
                b.off -> C.TD
                sel -> C.INK
                else -> C.WHITE
            }
            val bg = when {
                b.off -> u.rect(0xFF16181D.toInt(), 999, C.LINE, 1)
                sel -> u.rect(C.FOCUS_BG, 999)
                else -> u.rect(C.CTL_BTN, 999, C.LINE, 1)
            }
            val iconSz = if (b.big) 36 else 28
            val v = u.row(Gravity.CENTER) {
                background = bg
                if (b.wide) u.pad(this, 20, 0, 22, 0)
                addView(u.icon(b.icon, iconSz, fg), u.lin(iconSz, iconSz))
                if (b.wide) addView(u.text(b.title, 22, fg, if (sel) 700 else 600), u.lin(l = 10))
                contentDescription = b.title
                setOnClickListener { ctlIndex = i; ctlPress(i) }
            }
            if (b.side) {
                val w = if (b.wide) WRAP else 56
                rightGroup.addView(v, u.lin(w, 56, l = if (rightGroup.childCount > 0) 12 else 0))
            } else {
                val sz = if (b.big) 72 else 56
                centerGroup.addView(v, u.lin(sz, sz, l = 8, r = 8))
            }
        }
        row.addView(centerGroup, u.fr(WRAP, MATCH, Gravity.CENTER))
        row.addView(rightGroup, u.fr(WRAP, MATCH, Gravity.END or Gravity.CENTER_VERTICAL))
        ctl.addView(row, u.lin(MATCH, 76, t = 12))
        syncTopScrim()
        renderTopRight()
    }

    /** Обновляет только шкалу и таймкод без пересоздания панели. */
    private fun updateCtlProgress() {
        val bar = ctlBar ?: return
        val w = bar.width
        if (w <= 0) return
        val len = a.archLength().coerceAtLeast(1)
        val pos = (scrub ?: a.position()).coerceIn(0, len)
        val x = (w * pos.toFloat() / len).toInt().coerceIn(0, w)
        ctlFill?.let { fill ->
            val params = fill.layoutParams as? FrameLayout.LayoutParams ?: return
            params.width = x.coerceAtLeast(u.p(6)).coerceAtMost(w)
            bar.updateViewLayout(fill, params)
        }
        ctlThumb?.let { thumb ->
            val params = thumb.layoutParams as? FrameLayout.LayoutParams ?: return
            params.leftMargin = (x - params.width / 2).coerceIn(0, (w - params.width).coerceAtLeast(0))
            bar.updateViewLayout(thumb, params)
        }
        ctlBubble?.let { bubble ->
            bubble.text = duration(pos)
            bubble.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
            val params = bubble.layoutParams as? FrameLayout.LayoutParams ?: return
            params.leftMargin = (x - bubble.measuredWidth / 2).coerceIn(0, (w - bubble.measuredWidth).coerceAtLeast(0))
            bar.updateViewLayout(bubble, params)
        }
        ctlElapsed?.text = duration(pos) + " / " + duration(len)
        bar.contentDescription = "Перемотка, " + duration(pos)
    }

    fun armCtl() {
        h.removeCallbacks(ctlTask)
        if (!(a.arch != null && a.paused)) h.postDelayed(ctlTask, 4000)
    }

    /** focus: "bar" — шкала, иначе id кнопки. */
    fun openCtl(focus: String? = null) {
        if (a.cur == null || a.arch == null || !(a.zone == "play" || a.zone == "ctl")) return
        if (a.zone != "ctl" || focus != null) ctlIndex = ctlButtons().indexOfFirst { it.id == focus }
        a.zone = "ctl"
        hideInfo()
        ctl.visibility = View.VISIBLE
        renderCtl()
        armCtl()
    }

    fun closeCtl() {
        h.removeCallbacks(ctlTask)
        h.removeCallbacks(scrubTask)
        scrub = null
        ctlRenderToken++
        ctlBar = null
        ctlFill = null
        ctlThumb = null
        ctlBubble = null
        ctlElapsed = null
        if (ctl.visibility != View.VISIBLE) return
        ctl.visibility = View.GONE
        if (a.zone == "ctl") a.zone = "play"
        syncTopScrim()
        renderTopRight()
    }

    /** Шаг перемотки по шкале: 10 с, при удержании — 30 с, минута, две. */
    fun scrubStep(dir: Int) {
        if (a.arch == null) return
        val now = System.currentTimeMillis()
        val len = a.archLength()
        val from = scrub
        scrubN = if (from == null) 0 else if (now - scrubAt < 600) scrubN + 1 else 0
        scrubAt = now
        val step = when { scrubN < 4 -> 10; scrubN < 12 -> 30; scrubN < 24 -> 60; else -> 120 }
        scrub = ((from ?: a.position()) + dir * step).coerceIn(0, (len - 1).coerceAtLeast(0))
        h.removeCallbacks(scrubTask)
        h.postDelayed(scrubTask, 800)
        updateCtlProgress()
        armCtl()
    }

    fun scrubCommit() {
        h.removeCallbacks(scrubTask)
        val to = scrub ?: return
        scrub = null
        a.seek((to - a.position()).toInt())
        updateCtlProgress()
        armCtl()
    }

    /** ◀▶ и перемотка на пульте во время записи: открыть панель на шкале и сделать шаг. */
    fun archKey(dir: Int) { openCtl("bar"); scrubStep(dir) }

    /** OK на панели. */
    fun ctlOk() { if (ctlIndex < 0) { if (scrub != null) scrubCommit() else a.togglePause() } else ctlPress(ctlIndex) }

    fun ctlPress(i: Int) {
        val b = btns.getOrNull(i) ?: return
        if (b.off) return
        armCtl()
        when (b.id) {
            "prev" -> a.adjArchive(-1)?.let { p -> a.cur?.let { ch -> a.play(ch, p) } }
            "rew" -> { a.seek(-30); renderCtl() }
            "pause" -> a.togglePause()
            "fwd" -> { a.seek(30); renderCtl() }
            "next" -> a.adjArchive(1)?.let { p -> a.cur?.let { ch -> a.play(ch, p) } }
            "live" -> { closeCtl(); a.goLive() }
            "stream" -> { closeCtl(); a.openStreamOptions() }
        }
    }

    fun keyCtl(key: Key): Boolean {
        armCtl()
        if (ctlIndex < 0) {
            when (key) {
                Key.LEFT, Key.REW -> scrubStep(-1)
                Key.RIGHT, Key.FF -> scrubStep(1)
                Key.DOWN -> {
                    scrubCommit()
                    ctlIndex = btns.indexOfFirst { it.id == "pause" && !it.off }.coerceAtLeast(0)
                    renderCtl()
                }
                Key.UP -> Unit
                else -> return false
            }
            return true
        }
        when (key) {
            Key.LEFT -> { var i = ctlIndex - 1; while (i >= 0) { if (!btns[i].off) { ctlIndex = i; break }; i-- }; renderCtl() }
            Key.RIGHT -> { var i = ctlIndex + 1; while (i < btns.size) { if (!btns[i].off) { ctlIndex = i; break }; i++ }; renderCtl() }
            Key.UP -> { ctlIndex = -1; renderCtl() }
            Key.DOWN -> Unit
            else -> return false
        }
        return true
    }

    // ================================================================ громкость

    private val volTask = Runnable { muteTag() }

    fun showVol(percent: Int) {
        Repo.prefs.markSeen("volume")
        vol.removeAllViews()
        vol.background = u.rect(C.S1, 999, C.CTL_SEP, 1)
        u.pad(vol, 26, 0, 26, 0)
        vol.minimumHeight = u.p(68)
        val m = a.muted
        vol.addView(u.icon(if (m) R.drawable.ic_mute else R.drawable.ic_volume, 32, C.WHITE), u.lin(32, 32, r = 16))
        vol.addView(u.text(if (m) "Без звука" else "Громкость", 26, if (m) C.T2 else C.T1, 500), u.lin(r = 16))
        vol.addView(u.bar(percent / 100f, C.TRACK, if (m) C.TD else C.WHITE, 4), u.lin(280, 4, r = 16))
        vol.addView(u.text(percent.toString(), 26, C.WHITE, 600).apply { gravity = Gravity.END; minWidth = u.p(48) })
        (vol.layoutParams as FrameLayout.LayoutParams).topMargin = u.p(if (ctl.visibility == View.VISIBLE) 118 else 48)
        vol.visibility = View.VISIBLE
        renderTopRight()
        h.removeCallbacks(volTask)
        h.postDelayed(volTask, 2000)
    }

    /** Значок «Без звука» остаётся, пока звук выключен. */
    private fun muteTag() {
        vol.removeAllViews()
        if (!a.muted) { vol.visibility = View.GONE; renderTopRight(); return }
        vol.minimumHeight = u.p(58)
        u.pad(vol, 22, 0, 22, 0)
        vol.addView(u.icon(R.drawable.ic_mute, 30, C.T2), u.lin(30, 30, r = 14))
        vol.addView(u.text("Без звука", 24, C.T2, 500))
        renderTopRight()
    }

    // ================================================================ ввод номера

    private var digits = ""
    private var numItems: List<Channel> = emptyList()
    private var numSel = 0
    private val numTask = Runnable { numCommit() }
    private var numBar: View? = null
    private var numStart = 0L
    private var numLength = 1L
    private val numBarTask = object : Runnable {
        override fun run() {
            val left = 1f - (android.os.SystemClock.uptimeMillis() - numStart).toFloat() / numLength
            numBar?.scaleX = left.coerceIn(0f, 1f)
            if (left > 0 && numOpen()) h.postDelayed(this, 50)
        }
    }

    fun numOpen() = numpad.visibility == View.VISIBLE

    /** Каналы, чей номер начинается с набранных цифр: сам номер, потом 10–19, потом 100–199 и так далее. */
    private fun numMatches(d: String, max: Int): List<Channel> {
        val n = d.toIntOrNull() ?: return emptyList()
        val all = a.playlist.channels
        val out = ArrayList<Channel>()
        if (n in 1..all.size) out += all[n - 1]
        var mult = 10
        while (n.toLong() * mult <= all.size && out.size < max) {
            var k = n * mult
            while (k < (n + 1) * mult && k <= all.size && out.size < max) { out += all[k - 1]; k++ }
            mult *= 10
        }
        return out
    }

    fun typeDigit(d: Int) {
        val total = a.playlist.channels.size
        if (total == 0 || d < 0) return
        if (digits.length >= total.toString().length) digits = ""
        if (digits.isEmpty() && d == 0) { if (numOpen()) numClose(); return }
        digits += d
        numUpdate()
    }

    private fun numUpdate() {
        val n = digits.toInt()
        numItems = numMatches(digits, 4)
        numSel = 0
        if (!numOpen()) { hideInfo(); closeCtl() }
        renderNum()
        numArm(if (numItems.isEmpty()) 2000 else if (n * 10 > a.playlist.channels.size) 1000 else 3000)
    }

    private fun renderNum() {
        numpad.removeAllViews()
        numpad.addView(
            u.row(Gravity.END or Gravity.CENTER_VERTICAL) {
                addView(u.numLabel(digits, 108, C.WHITE, 600))
                addView(View(a).apply { setBackgroundColor(C.WHITE) }, u.lin(5, 86, l = 10))
            },
            u.lin(MATCH, 108, l = 24, r = 24, b = 20),
        )
        if (numItems.isEmpty()) {
            numpad.addView(u.text("Канала с номером ${digits.toInt()} нет", 28, C.T2), u.lin(l = 24, r = 24))
        }
        numItems.forEachIndexed { i, c ->
            numpad.addView(
                chRow(c, i == numSel, digits = digits.length, bar = false).apply {
                    isClickable = true
                    setOnClickListener { numSel = i; numCommit() }
                },
                u.lin(MATCH, 96, b = 4),
            )
        }
        val bar = View(a).apply { setBackgroundColor(C.WHITE); pivotX = 0f }
        numBar = bar
        numpad.addView(bar, u.lin(MATCH, 3, l = 24, t = 20, r = 24))
        setHints(
            numHints,
            "ud" to if (numItems.size > 1) "Выбрать" else "",
            "ok" to if (numItems.isNotEmpty()) "Включить" else "",
            "l" to "Стереть",
            "back" to "Отмена",
            onVideo = true,
        )
        numpad.visibility = View.VISIBLE
        numHints.visibility = View.VISIBLE
    }

    private fun numArm(ms: Long) {
        h.removeCallbacks(numTask)
        h.postDelayed(numTask, ms)
        numStart = android.os.SystemClock.uptimeMillis(); numLength = ms
        h.removeCallbacks(numBarTask); h.post(numBarTask)
    }

    fun numClose() {
        h.removeCallbacks(numTask)
        digits = ""
        numpad.visibility = View.GONE
        numHints.visibility = View.GONE
    }

    fun numCommit() {
        val ch = numItems.getOrNull(numSel)
        numClose()
        if (ch != null) a.tuneTo(ch, a.playlist.channels, "all")
    }

    fun numKey(key: Key, event: android.view.KeyEvent): Boolean {
        when (key) {
            Key.DIGIT -> typeDigit(a.digit(event.keyCode))
            Key.UP, Key.DOWN -> if (numItems.size > 1) {
                numSel = (numSel + if (key == Key.DOWN) 1 else -1).coerceIn(0, numItems.size - 1)
                renderNum()
                numArm(3000)
            }
            Key.LEFT, Key.DEL -> { digits = digits.dropLast(1); if (digits.isEmpty()) numClose() else numUpdate() }
            Key.RIGHT -> Unit
            else -> { numClose(); return false }
        }
        return true
    }

    // ================================================================ 3-колоночный гид в стиле Lampa

    private fun buildGuide() {
        guide = u.box { visibility = View.GONE; setBackgroundColor(C.BG); isClickable = true }

        gTitle = u.row(Gravity.CENTER_VERTICAL) {
            isClickable = true
            setOnClickListener { if (Repo.playlists.value.size > 1) headPress(0) }
        }
        gSearch = u.box {
            isClickable = true
            contentDescription = "Поиск"
            setOnClickListener { headPress(1) }
        }
        gClock = u.row(Gravity.CENTER_VERTICAL)
        gSet = u.box {
            isClickable = true
            contentDescription = "Настройки"
            setOnClickListener { headPress(2) }
        }

        val headLeft = u.row(Gravity.CENTER_VERTICAL) {
            addView(gTitle, u.lin(0, 60, 1f))
            addView(gSearch, u.lin(56, 56, l = 12))
        }
        guide.addView(
            u.row(Gravity.CENTER_VERTICAL) {
                addView(headLeft, u.lin(468, 60))
                addView(View(a), u.lin(0, 1, 1f))
                addView(gClock, u.lin(WRAP, WRAP, r = 20))
                addView(gSet, u.lin(56, 56))
            },
            u.fr(MATCH, 64, l = 96, t = 48, r = 96),
        )

        gMenu = u.col()
        gChans = u.box { clipChildren = true }
        gDet = u.col()
        guide.addView(
            u.row(Gravity.TOP) {
                addView(gMenu, u.lin(468, MATCH, r = 44))
                addView(gChans, u.lin(504, MATCH))
                addView(gDet, u.lin(0, MATCH, 1f, l = 44))
            },
            u.fr(MATCH, 824, l = 96, t = 136, r = 96),
        )

        gHints = u.box()
        guide.addView(gHints, u.fr(MATCH, 54, Gravity.BOTTOM, l = 96, r = 96, b = 44))
        a.root.addView(guide, u.fr(MATCH, MATCH))
    }

    fun guideShown() = guide.visibility == View.VISIBLE

    fun openGuide(zone: String? = null) {
        if (a.playlist.channels.isEmpty() && Repo.active == null) return
        closeLayers()
        val g = Repo.prefs.lastGroup ?: "all"
        val gl = a.listOf(g)
        a.selectMenu(if (gl != null && gl.any { it.key == a.cur?.key }) g else "all")
        a.zone = zone ?: if (a.list.isNotEmpty()) "channels" else "groups"
        progKey = ""
        guide.visibility = View.VISIBLE
        renderGuide()
    }

    fun closeGuide() {
        a.zone = "play"
        guide.visibility = View.GONE
    }

    /** Программа канала в гиде: фокус на текущей передаче (жёлтая, GUIDE, ▶ в плеере). */
    fun showProgramme(ch: Channel, at: Long = 0): Boolean {
        if (!guideShown()) openGuide("channels")
        var i = a.list.indexOfFirst { it.key == ch.key }
        if (i < 0) { a.selectMenu("all"); i = a.list.indexOfFirst { it.key == ch.key } }
        a.ci = i.coerceAtLeast(0)
        a.zone = "channels"
        progKey = ""
        if (!a.loadProg(ch)) {
            renderGuide()
            a.toast(if (a.epgLoading) "Телепрограмма ещё загружается…" else "Для этого канала телепрограммы нет")
            return false
        }
        progKey = progKeyFor(ch)
        if (at > 0) {
            a.loadProg(ch, dayStart(at))
            a.prog.indexOfFirst { it.start == at }.takeIf { it >= 0 }?.let { a.pi = it }
        }
        a.zone = "epg"
        renderGuide()
        return true
    }

    private fun progKeyFor(ch: Channel) = ch.key + "|" + a.epg.updated + "|" + (if (a.arch != null && a.cur?.key == ch.key) a.arch?.start else 0) + "|" + System.currentTimeMillis() / MIN

    /** Подробности следуют за выбранным каналом — программу видно, ещё не заходя в неё. */
    private fun syncEpg() {
        if (a.zone == "epg" || a.zone == "date") return
        val ch = a.list.getOrNull(a.ci) ?: a.cur
        val key = if (ch == null) "" else progKeyFor(ch)
        if (key == progKey) return
        progKey = key
        a.loadProg(ch)
    }

    private var guideDirtyFlags = 0
    private var guideQueued = false
    private val F_HEAD = 1
    private val F_MENU = 2
    private val F_TILES = 4
    private val F_DET = 8
    private val F_HINTS = 16
    private val F_ALL = F_HEAD or F_MENU or F_TILES or F_DET or F_HINTS

    fun renderGuide() = renderGuide(F_ALL)

    private fun renderGuide(flags: Int) {
        if (!guideShown()) return
        if ((flags and (F_DET or F_TILES or F_HINTS)) != 0) syncEpg()
        if ((flags and F_HEAD) != 0) renderHead()
        if ((flags and F_MENU) != 0) renderMenu()
        if ((flags and F_TILES) != 0) renderTiles()
        if ((flags and F_DET) != 0) renderDetails()
        if ((flags and F_HINTS) != 0) renderHints()
    }

    /** При удержании ▲▼ перерисовываем не чаще одного кадра и только затронутые зоны. */
    private fun renderGuideSoon(flags: Int = F_ALL) {
        guideDirtyFlags = guideDirtyFlags or flags
        if (guideQueued) return
        guideQueued = true
        guide.postOnAnimation {
            guideQueued = false
            val f = guideDirtyFlags
            guideDirtyFlags = 0
            renderGuide(f)
        }
    }

    private class HeadHolder(
        val searchIcon: ImageView,
        val setIcon: ImageView,
        val titleIcon: ImageView,
        val titleText: TextView,
        val titleChev: ImageView,
        val titleNew: TextView,
        val clkTime: TextView,
        val clkDate: TextView,
        val clkDay: TextView,
        val bgBtnNormal: Drawable,
        val bgBtnSel: Drawable,
        val bgTitleSel: Drawable,
    )
    private var headHolder: HeadHolder? = null
    private var headKey = ""

    private fun ensureHeadHolder(): HeadHolder {
        headHolder?.let { return it }
        val searchIcon = u.icon(R.drawable.ic_search, 28, C.T1)
        gSearch.removeAllViews()
        gSearch.addView(searchIcon, u.fr(28, 28, Gravity.CENTER))

        val setIcon = u.icon(R.drawable.ic_gear, 28, C.T1)
        gSet.removeAllViews()
        gSet.addView(setIcon, u.fr(28, 28, Gravity.CENTER))

        val titleIcon = u.icon(R.drawable.ic_list, 28, C.T1)
        val titleText = u.text("IPTV", 36, C.T1, 700).apply { maxWidth = u.p(300) }
        val titleChev = u.icon(R.drawable.ic_chevron_down, 28, C.T2)
        val titleNew = u.newTag()
        gTitle.removeAllViews()
        u.pad(gTitle, 16, 0, 16, 0)
        gTitle.addView(titleIcon, u.lin(28, 28, r = 14))
        gTitle.addView(titleText, u.lin(WRAP, WRAP))
        gTitle.addView(titleChev, u.lin(28, 28, l = 10))
        gTitle.addView(titleNew, u.lin(l = 12))

        val clkTime = u.text("", 40, C.WHITE, 600)
        val clkDate = u.text("", 18, C.T2)
        val clkDay = u.text("", 18, C.T3)
        gClock.removeAllViews()
        gClock.addView(clkTime, u.lin(r = 14))
        gClock.addView(u.col { addView(clkDate); addView(clkDay) })

        return HeadHolder(
            searchIcon, setIcon, titleIcon, titleText, titleChev, titleNew, clkTime, clkDate, clkDay,
            u.rect(C.S2, 999, C.LINE, 1),
            u.rect(C.FOCUS_BG, 999),
            u.rect(C.FOCUS_BG, 14),
        ).also { headHolder = it }
    }

    fun renderHead() {
        val pl = Repo.active
        val many = Repo.playlists.value.size > 1
        val sel = a.zone == "head" && headIndex == 0
        val selSearch = a.zone == "head" && headIndex == 1
        val selSet = a.zone == "head" && headIndex == 2
        val now = System.currentTimeMillis()
        val showNew = !Repo.prefs.seen("playlists")
        val name = pl?.name ?: "IPTV"
        val key = "$sel|$selSearch|$selSet|$many|$showNew|$name|${now / MIN}"
        if (headKey == key && headHolder != null) return
        headKey = key
        val hld = ensureHeadHolder()

        gSearch.background = if (selSearch) hld.bgBtnSel else hld.bgBtnNormal
        hld.searchIcon.setColorFilter(if (selSearch) C.INK else C.T1)

        gSet.background = if (selSet) hld.bgBtnSel else hld.bgBtnNormal
        hld.setIcon.setColorFilter(if (selSet) C.INK else C.T1)

        gTitle.background = if (sel) hld.bgTitleSel else null
        hld.titleIcon.setColorFilter(if (sel) C.INK else C.T1)
        if (hld.titleText.text.toString() != name) hld.titleText.text = name
        hld.titleText.setTextColor(if (sel) C.INK else C.WHITE)
        hld.titleChev.visibility = if (many) View.VISIBLE else View.GONE
        hld.titleChev.setColorFilter(if (sel) C.INK else C.T2)
        hld.titleNew.visibility = if (showNew) View.VISIBLE else View.GONE
        gTitle.contentDescription = pl?.name

        val tm = clock(now)
        val dt = dateText(now) + " " + yearText(now)
        val wd = weekday(now)
        if (hld.clkTime.text.toString() != tm) hld.clkTime.text = tm
        if (hld.clkDate.text.toString() != dt) hld.clkDate.text = dt
        if (hld.clkDay.text.toString() != wd) hld.clkDay.text = wd
    }

    private class MenuRowHolder(
        val row: LinearLayout,
        val icon: ImageView,
        val title: TextView,
        val newTag: TextView,
        val dot: View,
        val count: TextView,
        val bgSel: Drawable,
        val bgAct: Drawable,
        val dotNormal: Drawable,
        val dotSel: Drawable,
        var boundIndex: Int = -1,
    )
    private var menuTopRows: List<MenuRowHolder>? = null
    private var menuSep: View? = null
    private var menuGroupRows: List<MenuRowHolder>? = null

    private fun createMenuRowHolder(): MenuRowHolder {
        val icon = u.icon(R.drawable.ic_folder, 26, C.T2)
        val title = u.text("", 26, C.T2, 400)
        val newTag = u.newTag().apply { visibility = View.GONE }
        val dot = View(a).apply { visibility = View.GONE }
        val count = u.text("", 24, C.T3, 500)
        val row = u.row {
            u.pad(this, 20, 0, 20, 0)
            addView(icon, u.lin(26, 26, r = 16))
            addView(title, u.lin(WRAP, WRAP))
            addView(newTag, u.lin(l = 10))
            addView(View(a), u.lin(0, 1, 1f))
            addView(dot, u.lin(8, 8, l = 12))
            addView(count, u.lin(l = 12))
        }
        val hld = MenuRowHolder(
            row, icon, title, newTag, dot, count,
            bgSel = u.rect(C.FOCUS_BG, 14),
            bgAct = u.rect(C.S3H, 14),
            dotNormal = u.rect(C.WHITE, 4),
            dotSel = u.rect(C.INK, 4),
        )
        row.isClickable = true
        row.setOnClickListener {
            val idx = hld.boundIndex
            if (idx in a.menu.indices) {
                a.zone = "groups"
                a.gi = idx
                keyGroups(Key.OK)
            }
        }
        return hld
    }

    private fun ensureMenuPool() {
        if (menuTopRows != null) return
        gMenu.removeAllViews()
        val topList = List(3) { createMenuRowHolder().also { gMenu.addView(it.row, u.lin(MATCH, 64, b = 6)) } }
        val sep = View(a).apply { setBackgroundColor(0xFF262830.toInt()) }
        gMenu.addView(sep, u.lin(MATCH, 1, l = 14, t = 10, r = 14, b = 12))
        val grpList = List(8) { createMenuRowHolder().also { gMenu.addView(it.row, u.lin(MATCH, 64, b = 6)) } }
        menuTopRows = topList
        menuSep = sep
        menuGroupRows = grpList
    }

    private fun bindMenuRow(hld: MenuRowHolder, i: Int) {
        hld.boundIndex = i
        val m = a.menu[i]
        val sel = i == a.gi && a.zone == "groups"
        val act = m.id == a.menuId
        val n = m.list.size
        val here = a.cur?.group?.let { m.id == "g:$it" } == true
        val fg = when {
            sel -> C.INK
            act -> C.WHITE
            else -> C.T2
        }
        hld.row.visibility = View.VISIBLE
        hld.row.background = if (sel) hld.bgSel else if (act) hld.bgAct else null
        hld.icon.setImageResource(m.icon)
        hld.icon.setColorFilter(fg)
        if (hld.title.text.toString() != m.title) hld.title.text = m.title
        hld.title.setTextColor(fg)
        hld.title.typeface = u.font(if (sel) 700 else if (act) 600 else 400)
        hld.newTag.visibility = if (m.isNew.isNotEmpty() && !Repo.prefs.seen(m.isNew)) View.VISIBLE else View.GONE
        hld.dot.visibility = if (here) View.VISIBLE else View.GONE
        if (here) hld.dot.background = if (sel) hld.dotSel else hld.dotNormal
        val ns = n.toString()
        hld.count.visibility = View.VISIBLE
        if (hld.count.text.toString() != ns) hld.count.text = ns
        hld.count.setTextColor(if (sel) C.INK_MUTED else if (act) C.T2_FOCUS else C.T3)
        hld.row.contentDescription = m.title
    }

    fun renderMenu() {
        val total = a.menu.size
        if (total == 0) {
            menuTopRows?.forEach { it.boundIndex = -1; it.row.visibility = View.GONE }
            menuSep?.visibility = View.GONE
            menuGroupRows?.forEach { it.boundIndex = -1; it.row.visibility = View.GONE }
            return
        }
        ensureMenuPool()
        val topRows = menuTopRows!!
        val grpRows = menuGroupRows!!
        val top = 3
        for (i in 0 until top) {
            if (i < total) bindMenuRow(topRows[i], i) else { topRows[i].boundIndex = -1; topRows[i].row.visibility = View.GONE }
        }
        val n = total - top
        if (n > 0) {
            menuSep!!.visibility = View.VISIBLE
            val rows = grpRows.size
            val selG = if (a.gi >= top) a.gi - top else (a.menuIndex(a.menuId) - top).coerceAtLeast(0)
            val start = (selG - rows + 1).coerceAtLeast(0).let { s -> if (selG < s) selG else s }.coerceIn(0, (n - rows).coerceAtLeast(0))
            val shown = minOf(rows, n - start)
            for (s in 0 until rows) {
                if (s < shown) bindMenuRow(grpRows[s], top + start + s) else { grpRows[s].boundIndex = -1; grpRows[s].row.visibility = View.GONE }
            }
        } else {
            menuSep!!.visibility = View.GONE
            for (s in grpRows.indices) { grpRows[s].boundIndex = -1; grpRows[s].row.visibility = View.GONE }
        }
    }

    private fun emptyChannels(): View = when (a.menuId) {
        "fav" -> state(R.drawable.ic_star, "В избранном пока пусто", "Удержите OK на канале или нажмите зелёную кнопку, чтобы добавить его сюда.")
        "recent" -> state(R.drawable.ic_history, "Здесь появятся каналы, которые вы смотрели", "Последние 7 дней, до 20 каналов.")
        else -> state(R.drawable.ic_alert, "В плейлисте нет каналов", "Ссылка открылась, но в файле нет ни одного канала. Проверьте ссылку у провайдера.")
    }

    private class TileHolder(
        val row: FrameLayout,
        val numText: TextView,
        val ring: FrameLayout,
        val card: FrameLayout,
        val letters: TextView,
        val logo: LogoView,
        val nameText: TextView,
        val favStar: ImageView,
        val ringSelBg: Drawable,
        val ringPlayBg: Drawable,
        var boundIndex: Int = -1,
    )
    private var tilePool: List<TileHolder>? = null
    private var tileFadeTop: View? = null
    private var tileFadeBottom: View? = null
    private var tilePoolMounted = false
    private var tileLastFocusFade: Boolean? = null

    private fun ensureTilePool() {
        if (tilePool == null) {
            val list = List(5) {
                // Номер канала слева: без ellipsize — 4-5 цифр не режутся в «1...»
                val numText = u.numLabel("", 42, C.T3, 600).apply { gravity = Gravity.END or Gravity.CENTER_VERTICAL }
                val letters = u.text("", 68, C.WHITE, 700).apply { letterSpacing = -0.02f; gravity = Gravity.CENTER }
                val logo = LogoView(a).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
                val nameText = u.text("", 24, C.T2, 500).apply { maxWidth = u.p(268); gravity = Gravity.CENTER_HORIZONTAL }
                val favStar = u.icon(R.drawable.ic_star_filled, 26, C.WHITE).apply { visibility = View.GONE }

                val card = u.box {
                    background = u.rect(C.TILE, 18)
                    addView(
                        u.col(Gravity.CENTER_HORIZONTAL) {
                            addView(
                                u.box {
                                    addView(letters, u.fr(MATCH, MATCH))
                                    addView(logo, u.fr(MATCH, MATCH))
                                },
                                u.lin(228, 108),
                            )
                            addView(nameText, u.lin(WRAP, WRAP, t = 8))
                        },
                        u.fr(MATCH, WRAP, Gravity.CENTER),
                    )
                    addView(favStar, u.fr(26, 26, Gravity.TOP or Gravity.END, t = 14, r = 16))
                }
                val ringSelBg = u.rect(0x00000000, 24, C.WHITE, 3)
                val ringPlayBg = u.rect(0x00000000, 24, 0x59FFFFFF, 2)
                val ring = u.box {
                    addView(card, u.fr(316, 210, l = 9, t = 9))
                }
                val row = u.box {
                    addView(numText, u.fr(148, MATCH))
                    addView(ring, u.fr(334, 228, l = 158))
                }
                val hld = TileHolder(
                    row, numText, ring, card, letters, logo, nameText, favStar,
                    ringSelBg, ringPlayBg,
                )
                row.isClickable = true
                row.setOnClickListener {
                    val idx = hld.boundIndex
                    val ch = a.list.getOrNull(idx) ?: return@setOnClickListener
                    a.zone = "channels"
                    a.ci = idx
                    a.tuneTo(ch, a.list, a.menuId)
                }
                row.setOnLongClickListener {
                    val idx = hld.boundIndex
                    val ch = a.list.getOrNull(idx) ?: return@setOnLongClickListener false
                    a.ci = idx
                    a.toggleFav(ch)
                    true
                }
                hld
            }
            tilePool = list
            tileFadeTop = View(a).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(C.BG, 0x000F1013)) }
            tileFadeBottom = View(a).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0x000F1013, C.BG)) }
        }
        if (!tilePoolMounted) {
            gChans.removeAllViews()
            // В разметке ровно 5 переиспользуемых плиток + 2 затухания (childCount <= 5 + 2)
            tilePool!!.forEach { gChans.addView(it.row, u.fr(MATCH, 228)) }
            gChans.addView(tileFadeTop!!, u.fr(MATCH, 110))
            gChans.addView(tileFadeBottom!!, u.fr(MATCH, 110, Gravity.BOTTOM))
            tilePoolMounted = true
            tileLastFocusFade = null
        }
    }

    /** Плитки каналов в стиле Lampa: #32353D карточка + внешняя белая рамка с зазором 7px при фокусе. */
    fun renderTiles() {
        val n = a.list.size
        if (n == 0) {
            tilePoolMounted = false
            gChans.removeAllViews()
            gChans.addView(emptyChannels(), u.fr(MATCH, WRAP, l = 32, t = 20, r = 20))
            return
        }
        ensureTilePool()
        val focus = a.zone == "channels"
        if (tileLastFocusFade != focus) {
            tileLastFocusFade = focus
            val lp = tileFadeTop!!.layoutParams as FrameLayout.LayoutParams
            lp.height = u.p(if (focus) 54 else 110)
            tileFadeTop!!.layoutParams = lp
        }
        val ci = a.ci
        val from = (ci - 1).coerceAtLeast(0)
        val to = minOf(n - 1, ci + if (ci == 0) 3 else 2)
        val slots = tilePool!!
        val logoW = u.p(228).coerceAtLeast(1)
        val logoH = u.p(108).coerceAtLeast(1)
        val lowRam = u.isLowRam
        val pitch = 246
        for (s in slots.indices) {
            val i = from + s
            val hld = slots[s]
            if (i > to) {
                hld.boundIndex = -1
                hld.row.visibility = View.GONE
                continue
            }
            hld.boundIndex = i
            val c = a.list[i]
            val playing = a.cur?.key == c.key
            val sel = i == ci && focus
            val y = if (ci == 0) 14 + i * pitch else 148 + (i - ci) * pitch
            hld.row.visibility = View.VISIBLE
            val lp = hld.row.layoutParams as FrameLayout.LayoutParams
            val topPx = u.p(y - 9)
            if (lp.topMargin != topPx) { lp.topMargin = topPx; hld.row.layoutParams = lp }

            val no = c.numStr
            if (hld.numText.text.toString() != no) hld.numText.text = no
            val numSize = when {
                no.length >= 5 -> 28f
                no.length == 4 -> 34f
                else -> 42f
            }
            hld.numText.setTextSize(TypedValue.COMPLEX_UNIT_PX, numSize * u.scale)
            hld.numText.setTextColor(if (sel) C.WHITE else C.T3)
            u.pad(hld.numText, 0, 0, if (no.length >= 4) 14 else 18, 0)

            hld.ring.background = when {
                sel -> hld.ringSelBg
                playing -> hld.ringPlayBg
                else -> null
            }

            val logoKey = "${c.name}|${c.logo.orEmpty()}"
            if (hld.logo.logoKey != logoKey) {
                hld.logo.logoKey = logoKey
                val init = initials(c.name)
                if (hld.letters.text.toString() != init) hld.letters.text = init
                hld.letters.visibility = View.VISIBLE
                hld.nameText.visibility = View.VISIBLE
                val url = c.logo
                if (url.isNullOrEmpty()) {
                    hld.logo.dispose()
                    hld.logo.setImageDrawable(null)
                    hld.logo.visibility = View.GONE
                } else {
                    hld.logo.visibility = View.VISIBLE
                    hld.logo.load(url) {
                        crossfade(false)
                        size(logoW, logoH)
                        if (lowRam) allowRgb565(true)
                        listener(
                            onSuccess = { _, _ ->
                                if (hld.logo.logoKey == logoKey) {
                                    hld.letters.visibility = View.GONE
                                    hld.nameText.visibility = View.GONE
                                }
                            },
                            onError = { _, _ ->
                                if (hld.logo.logoKey == logoKey) {
                                    hld.letters.visibility = View.VISIBLE
                                    hld.nameText.visibility = View.VISIBLE
                                }
                            },
                        )
                    }
                }
            }
            if (hld.nameText.text.toString() != c.name) hld.nameText.text = c.name
            hld.nameText.setTextColor(if (sel) C.WHITE else C.T2)
            hld.favStar.visibility = if (a.isFav(c)) View.VISIBLE else View.GONE
            hld.row.contentDescription = "${c.number}, ${c.name}"
            hld.row.isSelected = sel
        }
    }

    private class ProgRowHolder(
        val row: LinearLayout,
        val timeText: TextView,
        val icon: ImageView,
        val titleText: TextView,
        val bar: ProgressBarView,
        val descText: TextView,
        val bgSel: Drawable,
        var boundIndex: Int = -1,
    )
    private class DetHolder(
        val topRow: LinearLayout,
        val archBadge: TextView,
        val qualBadge: TextView,
        val nowTitle: TextView,
        val chName: TextView,
        val emptyWrap: FrameLayout,
        val dateRow: LinearLayout,
        val datePrev: ImageView,
        val dateText: TextView,
        val dateNext: ImageView,
        val dateSelBg: Drawable,
        val descNewTag: TextView,
        val rows: List<ProgRowHolder>,
    )
    private var detHolder: DetHolder? = null
    private var detEmptyKey = ""

    private fun ensureDetHolder(): DetHolder {
        detHolder?.let { return it }
        gDet.removeAllViews()
        val archBadge = u.text("A", 20, C.WHITE, 700).apply {
            background = u.rect(C.TILE, 7)
            gravity = Gravity.CENTER
        }
        val qualBadge = u.text("", 18, C.WHITE, 700).apply {
            background = u.rect(C.TILE, 7)
            gravity = Gravity.CENTER
            u.pad(this, 10, 0, 10, 0)
        }
        val nowTitle = u.text("", 26, C.T2, 400)
        val topRow = u.row(Gravity.CENTER_VERTICAL) {
            addView(archBadge, u.lin(34, 34, r = 10))
            addView(qualBadge, u.lin(WRAP, 34, r = 12))
            addView(nowTitle, u.lin(0, WRAP, 1f))
        }
        gDet.addView(topRow, u.lin(MATCH, WRAP, l = 14, t = 8))

        val chName = u.text("", 64, C.WHITE, 700).apply { letterSpacing = -0.02f }
        gDet.addView(chName, u.lin(MATCH, WRAP, l = 14, t = 6))

        val emptyWrap = u.box { visibility = View.GONE }
        gDet.addView(emptyWrap, u.lin(MATCH, WRAP))

        val datePrev = u.icon(R.drawable.ic_chevron_left, 24, C.T2).apply {
            isClickable = true
            setOnClickListener { a.zone = "date"; shiftDay(-1) }
        }
        val dateText = u.text("", 24, C.T2, 500)
        val dateNext = u.icon(R.drawable.ic_chevron_right, 24, C.T2).apply {
            isClickable = true
            setOnClickListener { a.zone = "date"; shiftDay(1) }
        }
        val dateRow = u.row(Gravity.CENTER_VERTICAL) {
            isClickable = true
            setOnClickListener { a.zone = "date"; renderGuide(F_DET or F_HINTS) }
            u.pad(this, 18, 0, 18, 0)
            addView(datePrev, u.lin(24, 24, r = 12))
            addView(dateText)
            addView(dateNext, u.lin(24, 24, l = 12))
        }
        gDet.addView(dateRow, u.lin(WRAP, 48, l = 120, t = 28, b = 10))

        val descNewTag = u.newTag("описание — новое").apply { visibility = View.GONE }
        gDet.addView(descNewTag, u.lin(l = 14, b = 4))

        val rows = List(6) {
            val timeText = u.text("", 26, C.T2, 500, lineHeight = 36)
            val icon = u.icon(R.drawable.ic_play_filled, 24, C.WHITE).apply { visibility = View.GONE }
            val titleText = u.text("", 26, C.T1, 400, lineHeight = 36)
            val bar = u.bar(0f, C.TRACK, C.WHITE, 3).apply { visibility = View.GONE }
            val descText = u.text("", 22, C.T2, lines = 3, lineHeight = 32).apply { visibility = View.GONE }
            val row = u.row(Gravity.TOP) {
                u.pad(this, 16, 12, 16, 12)
                addView(timeText, u.lin(104, WRAP))
                addView(u.box { addView(icon, u.fr(24, 24, t = 6)) }, u.lin(40, 36))
                addView(
                    u.col {
                        addView(titleText)
                        addView(bar, u.lin(MATCH, 3, t = 12))
                        addView(descText, u.lin(MATCH, WRAP, t = 10))
                    },
                    u.lin(0, WRAP, 1f),
                )
            }
            gDet.addView(row, u.lin(MATCH, WRAP, b = 4))
            val hld = ProgRowHolder(row, timeText, icon, titleText, bar, descText, u.rect(C.FOCUS_CARD, 14, C.WHITE, 2))
            row.isClickable = true
            row.setOnClickListener {
                val idx = hld.boundIndex
                val ch = a.epgCh ?: return@setOnClickListener
                val pr = a.prog.getOrNull(idx) ?: return@setOnClickListener
                a.zone = "epg"
                a.pi = idx
                a.chooseProgramme(pr, ch)
            }
            hld
        }
        return DetHolder(
            topRow, archBadge, qualBadge, nowTitle, chName, emptyWrap,
            dateRow, datePrev, dateText, dateNext,
            u.rect(C.FOCUS_BG, 999),
            descNewTag, rows,
        ).also { detHolder = it }
    }

    fun renderDetails() {
        val ch = a.epgCh
        if (ch == null) {
            detHolder?.let { d ->
                d.topRow.visibility = View.GONE; d.chName.visibility = View.GONE; d.emptyWrap.visibility = View.GONE
                d.dateRow.visibility = View.GONE; d.descNewTag.visibility = View.GONE
                d.rows.forEach { it.boundIndex = -1; it.row.visibility = View.GONE }
            }
            return
        }
        val d = ensureDetHolder()
        val now = System.currentTimeMillis()
        val e = a.epg.forChannel(ch)
        val p = e?.indexAt(now) ?: -1
        val inEpg = a.zone == "epg"

        d.topRow.visibility = View.VISIBLE
        d.chName.visibility = View.VISIBLE
        d.archBadge.visibility = if (ch.hasArchive) View.VISIBLE else View.GONE
        val qual = chQualityBadge(ch.name)
        if (qual.isNotEmpty()) {
            d.qualBadge.visibility = View.VISIBLE
            if (d.qualBadge.text.toString() != qual) d.qualBadge.text = qual
        } else {
            d.qualBadge.visibility = View.GONE
        }
        val nt = if (p >= 0) e!!.titles[p] else ch.group
        if (d.nowTitle.text.toString() != nt) d.nowTitle.text = nt
        if (d.chName.text.toString() != ch.name) d.chName.text = ch.name

        if (a.prog.isEmpty()) {
            d.dateRow.visibility = View.GONE
            d.descNewTag.visibility = View.GONE
            d.rows.forEach { it.boundIndex = -1; it.row.visibility = View.GONE }
            val hasSrc = a.epg.byId.isNotEmpty() || Repo.epgSourceUrls().isNotEmpty()
            val ek = "${a.epgLoading}|${a.epgStatus}|$hasSrc"
            if (detEmptyKey != ek) {
                detEmptyKey = ek
                d.emptyWrap.removeAllViews()
                if (a.epgLoading) {
                    d.emptyWrap.addView(
                        u.row {
                            addView(spinner(28, 3), u.lin(28, 28, r = 14))
                            addView(u.text(a.epgStatus.ifEmpty { "Загружаю программу…" }, 26, C.T2))
                        },
                        u.fr(WRAP, WRAP, l = 14, t = 44),
                    )
                } else if (hasSrc) {
                    d.emptyWrap.addView(
                        state(R.drawable.ic_guide, "Для этого канала телепрограммы нет", "Провайдер не передаёт расписание. Канал можно смотреть."),
                        u.fr(MATCH, WRAP, l = 14, t = 8),
                    )
                } else {
                    d.emptyWrap.addView(
                        state(R.drawable.ic_guide, "Телепрограммы нет", "В плейлисте нет ссылки на телепрограмму. Её можно указать в настройках плейлиста."),
                        u.fr(MATCH, WRAP, l = 14, t = 8),
                    )
                }
            }
            d.emptyWrap.visibility = View.VISIBLE
            return
        }
        d.emptyWrap.visibility = View.GONE
        d.dateRow.visibility = View.VISIBLE

        val di = a.days.indexOf(a.day)
        val dsel = a.zone == "date"
        d.dateRow.background = if (dsel) d.dateSelBg else null
        val dc = if (dsel) C.INK else C.T2
        d.datePrev.visibility = if (dsel && di > 0) View.VISIBLE else View.INVISIBLE
        d.datePrev.setColorFilter(dc)
        val dt = dayTitle(a.day, now)
        if (d.dateText.text.toString() != dt) d.dateText.text = dt
        d.dateText.setTextColor(dc)
        d.dateText.typeface = u.font(if (dsel) 700 else 500)
        d.dateNext.visibility = if (dsel && di < a.days.size - 1) View.VISIBLE else View.INVISIBLE
        d.dateNext.setColorFilter(dc)
        d.dateRow.contentDescription = dt

        val cur = a.prog.getOrNull(a.pi)
        val showDescNew = cur != null && cur.desc.isNotEmpty() && !Repo.prefs.seen("desc")
        d.descNewTag.visibility = if (showDescNew) View.VISIBLE else View.GONE
        if (showDescNew) h.postDelayed({ Repo.prefs.markSeen("desc") }, 4000)

        val n = a.prog.size
        var visible = d.rows.size
        var start = (a.pi - 1).coerceIn(0, (n - visible).coerceAtLeast(0))
        var descLen = 0
        for (k in start until minOf(n, start + visible)) {
            val pr = a.prog[k]
            if (pr.start <= now && pr.stop > now && pr.desc.isNotEmpty()) { descLen = pr.desc.length; break }
        }
        if (descLen > 0) {
            visible = if (descLen > 60) 4 else 5
            start = (a.pi - 1).coerceIn(0, (n - visible).coerceAtLeast(0))
        }
        for (s in d.rows.indices) {
            val idx = start + s
            val hld = d.rows[s]
            if (s >= visible || idx >= n) { hld.boundIndex = -1; hld.row.visibility = View.GONE; continue }
            hld.boundIndex = idx
            val pr = a.prog[idx]
            val isNow = pr.start <= now && pr.stop > now
            val past = pr.stop <= now
            val playing = a.arch != null && a.cur?.key == a.epgCh?.key && a.arch?.start == pr.start
            val sel = idx == a.pi && inEpg
            hld.row.visibility = View.VISIBLE
            hld.row.background = if (sel) hld.bgSel else null
            val tm = clock(pr.start)
            if (hld.timeText.text.toString() != tm) hld.timeText.text = tm
            hld.timeText.setTextColor(if (sel || isNow) C.WHITE else C.T2)
            val iconRes = if (isNow || playing) R.drawable.ic_play_filled else if (past && pr.arch) R.drawable.ic_history else 0
            if (iconRes != 0) {
                hld.icon.visibility = View.VISIBLE
                hld.icon.setImageResource(iconRes)
                hld.icon.setColorFilter(if (isNow || playing || sel) C.WHITE else C.T2)
            } else {
                hld.icon.visibility = View.GONE
            }
            if (hld.titleText.text.toString() != pr.title) hld.titleText.text = pr.title
            hld.titleText.setTextColor(if (sel || isNow) C.WHITE else if (past) C.T2 else C.T1)
            hld.titleText.typeface = u.font(if (sel || isNow) 600 else 400)
            if (isNow) {
                hld.bar.visibility = View.VISIBLE
                hld.bar.setProgress((now - pr.start).toFloat() / (pr.stop - pr.start).coerceAtLeast(1), C.TRACK, C.WHITE)
            } else {
                hld.bar.visibility = View.GONE
            }
            if (isNow && pr.desc.isNotEmpty()) {
                hld.descText.visibility = View.VISIBLE
                if (hld.descText.text.toString() != pr.desc) hld.descText.text = pr.desc
                hld.descText.setTextColor(if (sel) C.T2_FOCUS else C.T2)
            } else {
                hld.descText.visibility = View.GONE
            }
            hld.row.contentDescription = "$tm, ${pr.title}"
        }
    }

    private var guideHintsKey = ""
    fun renderHints() {
        val ch = a.list.getOrNull(a.ci)
        val key = "${a.popOpen}|${a.zone}|$headIndex|$headFrom|${a.ci == 0}|${ch?.key}|${favWord(ch)}|${a.prog.isNotEmpty()}|${Repo.playlists.value.size > 1}"
        if (guideHintsKey == key && gHints.childCount > 0) return
        guideHintsKey = key
        when {
            a.popOpen -> setHints(gHints, "ud" to "Выбор", "ok" to "Выбрать", "back" to "Закрыть")
            a.zone == "channels" -> setHints(
                gHints,
                "ok" to if (ch != null) "Смотреть" else "",
                "hold" to favWord(ch),
                "r" to if (ch != null && a.prog.isNotEmpty()) "Программа" else "",
                "l" to "Категории",
                "0–9" to "Номер",
                "u" to if (a.ci == 0) "Настройки" else "",
                "back" to "Закрыть",
            )
            a.zone == "groups" -> setHints(
                gHints,
                "ud" to "Раздел",
                "ok" to "Открыть",
                "u" to if (Repo.playlists.value.size > 1) "сверху Плейлист и поиск" else "сверху Поиск и настройки",
                "back" to "Закрыть",
            )
            a.zone == "epg" -> setHints(gHints, "ud" to "Передачи", "ok" to "Смотреть", "u" to "сверху День", "l" to "К каналам", "back" to "Закрыть")
            a.zone == "date" -> setHints(gHints, "lr" to "День", "d" to "К передачам", "u" to "Настройки", "back" to "К передачам")
            a.zone == "head" -> {
                val hBack = when (headFrom) { "channels" -> "К каналам"; "date" -> "К передачам"; else -> "К категориям" }
                setHints(
                    gHints,
                    "ok" to when (headIndex) { 0 -> "Сменить плейлист"; 1 -> "Поиск"; else -> "Настройки" },
                    "lr" to "Выбор",
                    "d" to hBack,
                    "back" to hBack,
                )
            }
        }
    }

    fun openPlaylistMenu() {
        val pls = Repo.playlists.value
        val items = pls.map { p ->
            val bad = p.failed && p.id != Repo.activeId
            PopItem(p.name, if (p.id == Repo.activeId) R.drawable.ic_check else 0, sub = if (bad) "не загрузился" else if (p.count > 0) chCount(p.count) else "", off = bad) {
                if (p.id != Repo.activeId) a.activatePlaylist(p.id) { ok -> if (ok && guideShown()) openGuide() }
            }
        } + PopItem(sep = true) + PopItem("Управлять плейлистами", R.drawable.ic_settings) { a.openSettings("playlists") }
        h.postDelayed({ Repo.prefs.markSeen("playlists") }, 4000)
        a.openPop("", items, 96, 126, pls.indexOfFirst { it.id == Repo.activeId }.coerceAtLeast(0))
        renderHints()
    }

    private fun shiftDay(dir: Int) {
        val i = a.days.indexOf(a.day) + dir
        if (i < 0 || i >= a.days.size) return
        a.loadProg(a.epgCh, a.days[i])
        renderGuide(F_DET)
    }

    fun leaveHead() {
        when {
            headFrom == "channels" && a.list.isNotEmpty() -> { a.zone = "channels"; a.ci = 0 }
            headFrom == "date" && a.prog.isNotEmpty() -> a.zone = "date"
            else -> { a.zone = "groups"; a.gi = 0 }
        }
        renderGuide()
    }

    fun keyGuide(key: Key) {
        when (a.zone) {
            "head" -> when (key) {
                Key.DOWN -> leaveHead()
                Key.LEFT -> if (headIndex > (if (Repo.playlists.value.size > 1) 0 else 1)) { headIndex--; renderGuide(F_HEAD or F_HINTS) }
                Key.RIGHT -> if (headIndex < 2) { headIndex++; renderGuide(F_HEAD or F_HINTS) }
                Key.OK -> headPress(headIndex)
                else -> Unit
            }
            "groups" -> keyGroups(key)
            "channels" -> keyChannels(key)
            "epg" -> keyEpg(key)
            "date" -> when (key) {
                Key.UP -> { headFrom = "date"; a.zone = "head"; headIndex = 2; renderGuide() }
                Key.LEFT -> shiftDay(-1)
                Key.RIGHT -> shiftDay(1)
                Key.DOWN -> { a.zone = "epg"; a.pi = 0; renderGuide(F_DET or F_HINTS) }
                else -> Unit
            }
        }
    }

    /** Кнопки шапки гида: 0 — плейлист, 1 — поиск, 2 — настройки. */
    fun headPress(i: Int) {
        when (i) {
            2 -> a.openSettings()
            1 -> openSearch()
            else -> openPlaylistMenu()
        }
    }

    /** Подпись удержания OK: что сделает с каналом. */
    fun favWord(ch: Channel?): String = if (ch == null) "" else if (a.isFav(ch)) "Из избранного" else "В избранное"

    private fun keyGroups(key: Key) {
        val last = a.menu.size - 1
        when (key) {
            Key.UP -> if (a.gi > 0) a.gi-- else {
                headFrom = "groups"
                a.zone = "head"
                headIndex = if (Repo.playlists.value.size > 1) 0 else 1
                renderGuide()
                return
            }
            Key.DOWN -> if (a.gi < last) a.gi++ else return
            Key.CH_UP -> a.gi = (a.gi - 5).coerceAtLeast(0)
            Key.CH_DOWN -> a.gi = (a.gi + 5).coerceAtMost(last)
            Key.OK, Key.RIGHT -> {
                val m = a.menu[a.gi]
                a.selectMenu(m.id)
                if (a.list.isNotEmpty()) a.zone = "channels"
                renderGuide()
                return
            }
            else -> return
        }
        val m = a.menu[a.gi]
        if (!m.action) {
            a.menuId = m.id; a.list = a.listOf(m.id) ?: emptyList()
            a.ci = a.list.indexOfFirst { it.key == a.cur?.key }.coerceAtLeast(0)
            if (m.id == "recent") Repo.prefs.markSeen("recent")
        }
        renderGuideSoon(F_MENU or F_TILES or F_DET)
    }

    private fun keyChannels(key: Key) {
        val n = a.list.size
        when (key) {
            Key.UP -> if (a.ci > 0) a.ci-- else { headFrom = "channels"; a.zone = "head"; headIndex = 2; renderGuide(); return }
            Key.DOWN -> if (a.ci < n - 1) a.ci++ else return
            Key.CH_UP -> a.ci = (a.ci - 7).coerceAtLeast(0)
            Key.CH_DOWN -> a.ci = (a.ci + 7).coerceAtMost(n - 1)
            Key.LEFT -> { a.zone = "groups"; a.gi = a.menuIndex(a.menuId); renderGuide(); return }
            Key.RIGHT -> {
                if (a.prog.isNotEmpty() && a.epgCh?.key == a.list.getOrNull(a.ci)?.key) {
                    a.zone = "epg"
                    renderGuide(F_TILES or F_DET or F_HINTS)
                }
                return
            }
            else -> return
        }
        renderGuideSoon(F_TILES or F_DET or F_HINTS)
    }

    private fun keyEpg(key: Key) {
        val n = a.prog.size
        when (key) {
            Key.UP -> if (a.pi > 0) a.pi-- else { a.zone = "date"; renderGuide(F_DET or F_HINTS); return }
            Key.DOWN -> if (a.pi < n - 1) a.pi++ else return
            Key.CH_UP -> a.pi = (a.pi - 5).coerceAtLeast(0)
            Key.CH_DOWN -> a.pi = (a.pi + 5).coerceAtMost(n - 1)
            Key.LEFT -> { a.zone = "channels"; progKey = ""; renderGuide(F_TILES or F_DET or F_HINTS); return }
            Key.OK -> { val ch = a.epgCh; val p = a.prog.getOrNull(a.pi); if (ch != null && p != null) a.chooseProgramme(p, ch); return }
            else -> return
        }
        renderGuideSoon(F_DET)
    }

    // ================================================================ поиск: поле + экранная клавиатура

    private var searchBack = "play"

    private class KbKey(val t: String, val w: Int = 1, val act: String = "", val icon: Int = 0, val label: String = "") { val sv get() = act.isNotEmpty() }
    private class KbKeyHolder(
        val box: FrameLayout,
        val icon: ImageView?,
        val text: TextView?,
        val sv: Boolean,
        val bgSel: Drawable,
        val bgNorm: Drawable,
    )

    private var kbEn = false
    var kr = 0
    var kc = 0
    private var kbRuView: LinearLayout? = null
    private var kbEnView: LinearLayout? = null
    private var kbRuHolders: List<List<KbKeyHolder>> = emptyList()
    private var kbEnHolders: List<List<KbKeyHolder>> = emptyList()
    private var lastKbEn: Boolean? = null
    private var lastKbFocus = false
    private var lastKr = -1
    private var lastKc = -1
    private var searchHintsKey = ""

    private fun buildKbRows(en: Boolean): List<List<KbKey>> {
        val letters = if (en) "ABCDEFGHIJKLMNOPQRSTUVWXYZ" else "АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ"
        val rows = letters.chunked(8).map { r -> r.map { KbKey(it.toString()) } }.toMutableList()
        rows += (1..8).map { KbKey(it.toString()) }
        rows += listOf(KbKey("9"), KbKey("0"), KbKey("Пробел", 3, "space"), KbKey("", 2, "bksp", R.drawable.ic_backspace, "Стереть"))
        rows += listOf(KbKey(if (en) "РУ" else "EN", 2, "lang"), KbKey("Очистить", 3, "clear"))
        return rows
    }

    private val kbRowsRu by lazy { buildKbRows(false) }
    private val kbRowsEn by lazy { buildKbRows(true) }
    private fun kbRows(): List<List<KbKey>> = if (kbEn) kbRowsEn else kbRowsRu

    private fun buildSearch() {
        search = u.box { visibility = View.GONE; setBackgroundColor(C.BG); isClickable = true }
        searchHead = u.text("", 26, C.T2)
        search.addView(
            u.row {
                addView(u.text("Поиск", 42, C.WHITE, 700))
                addView(View(a), u.lin(0, 1, 1f))
                addView(searchHead)
            },
            u.fr(MATCH, 64, l = 96, t = 48, r = 96),
        )
        searchText = u.text("", 38, C.WHITE, 500).apply { ellipsize = android.text.TextUtils.TruncateAt.START }
        search.addView(
            u.row {
                background = u.rect(C.S2, 16, C.LINE_CTL, 2)
                u.pad(this, 26, 0, 26, 0)
                addView(u.icon(R.drawable.ic_search, 36, C.T2), u.lin(36, 36, r = 18))
                addView(searchText, u.lin(WRAP, WRAP).apply { width = WRAP })
                addView(View(a).apply { setBackgroundColor(C.WHITE) }, u.lin(4, 42, l = 4))
            },
            u.fr(640, 88, l = 96, t = 140),
        )
        kb = u.col()
        search.addView(kb, u.fr(648, WRAP, l = 92, t = 252))
        search.addView(u.text("Цифры — поиск по номеру канала. Пульт с цифрами тоже работает.", 24, C.T3, lines = 3, lineHeight = 32), u.fr(640, WRAP, l = 96, t = 838))
        results = u.col()
        search.addView(results, u.fr(MATCH, MATCH, l = 820, t = 140, r = 96, b = 124))
        searchHints = u.box()
        search.addView(searchHints, u.fr(MATCH, 54, Gravity.BOTTOM, l = 96, r = 96, b = 44))
        a.root.addView(search, u.fr(MATCH, MATCH))
    }

    fun openSearch() {
        if (a.playlist.channels.isEmpty()) return
        val back = when {
            a.zone == "head" -> "head"
            guideShown() -> "groups"
            else -> "play"
        }
        closeLayers()
        searchBack = back
        a.query = ""; a.fi = 0
        kbEn = false; kr = 0; kc = 0
        a.zone = "search"
        search.visibility = View.VISIBLE
        a.runSearch()
        renderSearch()
    }

    fun closeSearch() {
        search.visibility = View.GONE
        a.query = ""; a.runSearch()
        a.zone = "play"
        when (searchBack) {
            "head" -> { openGuide("head"); headIndex = 1; renderGuide() }
            "groups" -> { openGuide("groups"); a.gi = 0; renderGuide() }
            else -> showInfo()
        }
    }

    fun typeText(t: String) {
        if (a.query.length >= 40) return
        a.query = (a.query + t).take(40)
        queryChanged()
    }

    private fun queryChanged() {
        a.fi = 0
        searchText.text = a.query
        renderKb()
        a.searchAsync { if (search.visibility == View.VISIBLE) renderSearch() }
    }

    fun kbPress() {
        val k = kbRows().getOrNull(kr)?.getOrNull(kc) ?: return
        when (k.act) {
            "space" -> if (a.query.isNotEmpty() && !a.query.endsWith(" ")) typeText(" ")
            "bksp" -> { a.query = a.query.dropLast(1); queryChanged() }
            "clear" -> { a.query = ""; queryChanged() }
            "lang" -> { kbEn = !kbEn; kr = kbRows().size - 1; kc = 0; renderKb() }
            else -> typeText(if (a.query.isEmpty()) k.t else k.t.lowercase())
        }
    }

    private fun buildKbLayout(en: Boolean): Pair<LinearLayout, List<List<KbKeyHolder>>> {
        val rows = if (en) kbRowsEn else kbRowsRu
        val holders = ArrayList<List<KbKeyHolder>>(rows.size)
        val root = u.col {
            rows.forEachIndexed { r, row ->
                val rowHolders = ArrayList<KbKeyHolder>(row.size)
                addView(u.row {
                    row.forEachIndexed { c, k ->
                        val bgSel = u.rect(C.FOCUS_BG, 14)
                        val bgNorm = u.rect(C.S2, 14, C.LINE, 1)
                        var iconV: ImageView? = null
                        var textV: TextView? = null
                        val box = u.box {
                            background = bgNorm
                            if (k.icon != 0) {
                                iconV = u.icon(k.icon, 34, C.T2)
                                addView(iconV, u.fr(34, 34, Gravity.CENTER))
                            } else {
                                textV = u.text(k.t, if (k.sv) 24 else 30, if (k.sv) C.T2 else C.T1, 500).apply { gravity = Gravity.CENTER }
                                addView(textV, u.fr(MATCH, MATCH))
                            }
                            contentDescription = k.label.ifEmpty { k.t }
                            setOnClickListener { a.zone = "search"; kr = r; kc = c; kbPress() }
                        }
                        addView(box, u.lin(k.w * 80 - 8, 72, l = 4, t = 4, r = 4, b = 4))
                        rowHolders += KbKeyHolder(box, iconV, textV, k.sv, bgSel, bgNorm)
                    }
                })
                holders += rowHolders
            }
        }
        return root to holders
    }

    private fun ensureKb() {
        if (kbRuView != null) return
        val (ruV, ruH) = buildKbLayout(false)
        val (enV, enH) = buildKbLayout(true)
        kbRuView = ruV; kbRuHolders = ruH
        kbEnView = enV; kbEnHolders = enH
        enV.visibility = View.GONE
        kb.removeAllViews()
        kb.addView(ruV)
        kb.addView(enV)
    }

    private fun applyKbKey(hld: KbKeyHolder, sel: Boolean) {
        hld.box.background = if (sel) hld.bgSel else hld.bgNorm
        hld.icon?.setColorFilter(if (sel) C.INK else C.T2)
        hld.text?.setTextColor(if (sel) C.INK else if (hld.sv) C.T2 else C.T1)
        hld.text?.typeface = u.font(if (sel) 700 else 500)
    }

    private fun renderKb() {
        ensureKb()
        val focus = a.zone == "search"
        if (lastKbEn != null && lastKbFocus && lastKr >= 0 && lastKc >= 0) {
            val prev = (if (lastKbEn == true) kbEnHolders else kbRuHolders).getOrNull(lastKr)?.getOrNull(lastKc)
            if (prev != null) applyKbKey(prev, false)
        }
        if (lastKbEn != kbEn) {
            kbRuView?.visibility = if (kbEn) View.GONE else View.VISIBLE
            kbEnView?.visibility = if (kbEn) View.VISIBLE else View.GONE
        }
        lastKbEn = kbEn; lastKbFocus = focus; lastKr = kr; lastKc = kc
        if (focus) {
            val cur = (if (kbEn) kbEnHolders else kbRuHolders).getOrNull(kr)?.getOrNull(kc)
            if (cur != null) applyKbKey(cur, true)
        }
    }

    fun keySearch(key: Key, event: android.view.KeyEvent) {
        val rows = kbRows()
        val row = rows[kr]
        when (key) {
            Key.DIGIT -> { typeText(a.digit(event.keyCode).toString()); return }
            Key.DEL -> { a.query = a.query.dropLast(1); queryChanged(); return }
            Key.LEFT -> if (kc > 0) { kc--; renderKb(); return } else return
            Key.RIGHT -> if (kc < row.size - 1) { kc++; renderKb(); return } else {
                if (a.query.isNotBlank() && a.searchPending) a.runSearch()
                if (a.found.isNotEmpty()) { a.zone = "results"; renderSearch() }
                return
            }
            Key.UP, Key.DOWN -> {
                val r = kr + if (key == Key.UP) -1 else 1
                if (r < 0 || r >= rows.size) return
                val x = row.take(kc).sumOf { it.w }
                var acc = 0
                var col = rows[r].size - 1
                for ((i, k) in rows[r].withIndex()) { if (x < acc + k.w) { col = i; break }; acc += k.w }
                kr = r; kc = col
                renderKb()
                return
            }
            Key.GREEN, Key.YELLOW -> return
            else -> return
        }
    }

    /** Подсветка совпадения: жирно и подчёркнуто. */
    private fun hl(text: String, sel: Boolean): CharSequence {
        val q = a.query.trim()
        if (q.isEmpty()) return text
        val at = text.lowercase().replace('ё', 'е').indexOf(q.lowercase().replace('ё', 'е'))
        if (at < 0) return text
        return SpannableString(text).apply {
            setSpan(StyleSpan(android.graphics.Typeface.BOLD), at, at + q.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(UnderlineSpan(), at, at + q.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(ForegroundColorSpan(if (sel) C.INK else C.WHITE), at, at + q.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    private fun resultRow(f: Found, sel: Boolean): View {
        val now = System.currentTimeMillis()
        if (f.type == "ch") {
            val q = a.query.trim()
            val num = q.isNotEmpty() && q.all { it.isDigit() } && f.ch!!.numStr.startsWith(q)
            return chRow(f.ch!!, sel, digits = if (num) q.length else 0, name = if (num) f.ch.name else hl(f.ch.name, sel), bar = false)
        }
        val fgMain = if (sel) C.INK else C.T1
        val fgSub = if (sel) C.INK_MUTED else C.T2
        return u.row {
            background = if (sel) u.rect(C.FOCUS_BG, 14) else null
            u.pad(this, 22, 0, 24, 0)
            if (f.type == "prog") {
                addView(u.text(clock(f.start), 28, fgSub, 500), u.lin(92, WRAP, r = 20))
            } else {
                addView(
                    u.box {
                        addView(u.icon(if (f.type == "group") R.drawable.ic_folder else R.drawable.ic_list, 32, fgMain), u.fr(32, 32))
                    },
                    u.lin(92, 32, r = 20),
                )
            }
            val sub = when (f.type) {
                "prog" -> f.ch!!.name + " · " + when {
                    f.start <= now && f.stop > now -> "идёт сейчас, до " + clock(f.stop)
                    f.rec -> (when (dayDiff(f.start, now)) { 0 -> "сегодня"; -1 -> "вчера"; else -> dateText(f.start) }) + " · запись есть"
                    else -> when (dayDiff(f.start, now)) { 0 -> "сегодня"; 1 -> "завтра"; else -> dateText(f.start) }
                }
                "group" -> chCount(a.menu.firstOrNull { it.id == f.id }?.list?.size ?: 0)
                else -> Repo.playlists.value.firstOrNull { it.id == f.id }?.let { if (it.id == Repo.activeId) "Активный" else if (it.count > 0) chCount(it.count) else "" }.orEmpty()
            }
            addView(
                u.col {
                    addView(u.text(hl(f.title.ifEmpty { "Без названия" }, sel), 28, fgMain, if (sel) 700 else 500, lineHeight = 40))
                    addView(u.text(sub, 24, fgSub))
                },
                u.lin(0, WRAP, 1f),
            )
            if (f.type == "prog" && f.start <= now && f.stop > now) addView(live(sel), u.lin(l = 20))
            else if (f.rec) addView(u.icon(R.drawable.ic_history, 32, fgSub), u.lin(32, 32, l = 20))
            contentDescription = f.title
        }
    }

    fun renderSearch() {
        val hd = headDate(System.currentTimeMillis())
        if (searchHead.text.toString() != hd) searchHead.text = hd
        if (searchText.text.toString() != a.query) searchText.text = a.query
        renderKb()
        results.removeAllViews()
        val focus = a.zone == "results"
        val q = a.query.trim()
        if (q.isNotEmpty()) {
            if (a.found.isEmpty() && a.foundSections.none { it.status.isNotEmpty() }) {
                results.addView(state(R.drawable.ic_search, "Ничего не нашлось", "Попробуйте короче или наберите номер канала цифрами."), u.lin(MATCH, WRAP, l = 24))
            } else {
                val budget = 798 - 16
                var skip = 0
                if (focus) {
                    var used = 0
                    for (s in a.foundSections) {
                        used += 60
                        for (i in s.from until s.from + s.count) {
                            used += 100
                            if (i == a.fi && used > budget) skip = used - budget
                        }
                    }
                }
                var y = 0
                for (s in a.foundSections) {
                    y += 60
                    if (y > skip) {
                        results.addView(
                            u.row(Gravity.BOTTOM) {
                                u.pad(this, 22, 14, 22, 0)
                                addView(u.text(s.name, 26, C.WHITE, 600), u.lin(r = 14))
                                addView(
                                    u.text(
                                        if (s.status.isNotEmpty()) "" else (if (s.note.isNotEmpty()) s.note + if (s.count > 0) " · " else " · не найдено" else "") +
                                            if (s.count > 0) s.count.toString() else if (s.note.isEmpty()) "не найдено" else "",
                                        24,
                                        C.T3,
                                    ),
                                )
                                if (s.isNew.isNotEmpty() && s.count > 0) newTagIf(s.isNew)?.let { addView(it, u.lin(l = 10)) }
                            },
                            u.lin(MATCH, 60),
                        )
                    }
                    if (s.status.isNotEmpty() && y > skip) {
                        results.addView(
                            u.row {
                                addView(spinner(28, 3), u.lin(28, 28, r = 14))
                                addView(u.text(s.status, 24, C.T2))
                            },
                            u.lin(l = 22, t = 8),
                        )
                    }
                    for (i in s.from until s.from + s.count) {
                        y += 100
                        if (y > skip) {
                            results.addView(
                                resultRow(a.found[i], focus && i == a.fi).apply {
                                    isClickable = true
                                    setOnClickListener {
                                        a.zone = "results"
                                        a.fi = i
                                        a.found.getOrNull(i)?.let { f -> a.resultChoose(f) }
                                    }
                                    setOnLongClickListener {
                                        a.found.getOrNull(i)?.ch?.let { c -> a.fi = i; a.toggleFav(c); true } ?: false
                                    }
                                },
                                u.lin(MATCH, 96, b = 4),
                            )
                        }
                    }
                }
                if (focus) h.postDelayed({ Repo.prefs.markSeen("progsearch") }, 4000)
            }
        }
        val f = a.found.getOrNull(a.fi)
        val hk = "$focus|${a.found.isNotEmpty()}|${f?.rec}|${favWord(f?.ch)}"
        if (searchHintsKey != hk || searchHints.childCount == 0) {
            searchHintsKey = hk
            if (!focus) {
                setHints(searchHints, "ok" to "Ввести букву", "r" to if (a.found.isNotEmpty()) "К результатам" else "", "0–9" to "Цифры", "back" to "Закрыть")
            } else {
                setHints(
                    searchHints,
                    "ok" to if (f?.rec == true) "Смотреть запись" else "Смотреть",
                    "hold" to favWord(f?.ch),
                    "l" to "К клавиатуре",
                    "back" to "К клавиатуре",
                )
            }
        }
    }

    fun keyResults(key: Key) {
        when (key) {
            Key.UP -> if (a.fi > 0) a.fi-- else return
            Key.DOWN -> if (a.fi < a.found.size - 1) a.fi++ else return
            Key.LEFT -> a.zone = "search"
            Key.GREEN -> { a.found.getOrNull(a.fi)?.ch?.let { a.toggleFav(it) }; return }
            else -> return
        }
        renderSearch()
    }

    // ================================================================ общее

    /** Закрывает все слои с фокусом поверх плеера: два фокусируемых слоя одновременно не открыты. */
    fun closeLayers() {
        if (numOpen()) numClose()
        closeCtl()
        guide.visibility = View.GONE
        search.visibility = View.GONE
        a.closePop()
        hideInfo()
        a.zone = "play"
    }

    fun renderZone() {
        when (a.zone) {
            "groups", "channels", "epg", "date", "head" -> renderGuide()
            "search", "results" -> renderSearch()
            "ctl" -> renderCtl()
        }
    }

    private var minute = 0L
    fun tick() {
        val now = System.currentTimeMillis()
        if (osdShown()) { renderOsd(); renderTopRight() }
        if (ctl.visibility == View.VISIBLE && a.arch != null) updateCtlProgress()
        if (now / MIN != minute) {
            minute = now / MIN
            if (guideShown()) { progKey = ""; renderGuide() }
        }
    }
}

/** Номер канала как есть: «5», «1465» — без ведущих нулей. */
@Suppress("UnusedReceiverParameter")
fun MainActivity.numText(n: Int): String = n.toString()
