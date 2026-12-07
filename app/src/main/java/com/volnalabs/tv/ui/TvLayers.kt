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
 * Слои телевизора поверх видео: инфо, панель записи, ввод номера, громкость, состояния плеера, гид,
 * сетка «каналы × время» и поиск. Размеры — px холста 1920×1080 (SPEC 3, 4); на Android TV это dp × 2.
 * Горячие слои (OSD, плитки, меню, программа, сетка, клавиатура) переиспользуют созданные View-пулы.
 */
class TvLayers(private val a: MainActivity) {
    private val u: Ui get() = a.ui
    private val h = Handler(Looper.getMainLooper())

    lateinit var osd: LinearLayout
    lateinit var archTag: LinearLayout
    lateinit var topRight: FrameLayout
    lateinit var zapChip: LinearLayout
    lateinit var vol: LinearLayout
    lateinit var ctl: LinearLayout
    lateinit var stateLayer: FrameLayout
    lateinit var guide: FrameLayout
    lateinit var gTitle: LinearLayout
    lateinit var gClock: LinearLayout
    lateinit var gGrid: FrameLayout
    lateinit var gSet: FrameLayout
    /** Фокус в шапке гида: 0 — плейлист, 1 — сетка телепрограммы, 2 — настройки. */
    var headIndex = 0
    /** Из какой зоны вошли в шапку гида (для симметричного возврата по ▼ и Назад). */
    var headFrom = "groups"
    lateinit var gMenu: LinearLayout
    lateinit var gChans: FrameLayout
    lateinit var gDet: LinearLayout
    lateinit var gHints: FrameLayout
    lateinit var grid: FrameLayout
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
        osd = u.row(Gravity.CENTER_VERTICAL) {
            visibility = View.GONE
            background = u.rect(C.S1, 22, C.LINE, 1)
            u.pad(this, 24, 18, 24, 18)
        }
        root.addView(osd, u.fr(MATCH, WRAP, Gravity.BOTTOM, l = 96, r = 96, b = 54))
        ctl = u.col {
            visibility = View.GONE
            background = u.rect(C.S1, 24, C.LINE, 1)
            u.pad(this, 32, 22, 32, 22)
        }
        root.addView(ctl, u.fr(MATCH, WRAP, Gravity.BOTTOM, l = 96, r = 96, b = 54))
        archTag = u.row()
        root.addView(archTag, u.fr(WRAP, 52, l = 96, t = 54))
        topRight = u.box { visibility = View.GONE }
        root.addView(topRight, u.fr(WRAP, WRAP, Gravity.TOP or Gravity.END, r = 96, t = 54))
        zapChip = u.row { visibility = View.GONE; background = u.rect(C.S1, 999, C.LINE, 1); u.pad(this, 22, 0, 22, 0) }
        root.addView(zapChip, u.fr(WRAP, 52, l = 96, t = 54))
        vol = u.row { visibility = View.GONE }
        root.addView(vol, u.fr(WRAP, WRAP, Gravity.TOP or Gravity.END, r = 96, t = 54))
        buildGuide()
        grid = u.box { visibility = View.GONE; setBackgroundColor(C.BG); isClickable = true }
        root.addView(grid, u.fr(MATCH, MATCH))
        buildSearch()
        numpad = u.col { visibility = View.GONE; background = u.rect(C.S1, 24, C.LINE, 2); u.pad(this, 16, 32, 16, 24) }
        root.addView(numpad, u.fr(720, WRAP, Gravity.TOP or Gravity.END, r = 96, t = 54))
        numHints = u.box { visibility = View.GONE }
        root.addView(numHints, u.fr(WRAP, 54, Gravity.BOTTOM or Gravity.END, r = 96, b = 54))
    }

    // ================================================================ общие куски

    /** Строка канала (поиск, ввод номера): номер · логотип · название и передача · «играет». */
    fun chRow(c: Channel, sel: Boolean, act: Boolean = false, digits: Int = 0, name: CharSequence? = null, bar: Boolean = true): LinearLayout {
        val now = System.currentTimeMillis()
        val e = a.epg.forChannel(c)
        val p = e?.indexAt(now) ?: -1
        val playing = a.cur?.key == c.key
        return u.row {
            background = if (sel) u.rect(C.FOCUS_BG, 16, C.ACCENT, 3) else if (act) u.rect(C.S3, 16, C.LINE, 1) else null
            u.pad(this, 12, 0, 28, 0)
            val num = c.number.toString()
            val no = if (digits > 0) SpannableString(num).apply {
                setSpan(StyleSpan(android.graphics.Typeface.BOLD), 0, minOf(digits, num.length), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                setSpan(ForegroundColorSpan(if (sel) C.ACCENT else C.T1), 0, minOf(digits, num.length), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else num
            addView(u.text(no, 28, if (sel) C.T2_FOCUS else C.T3, 500).apply { gravity = Gravity.END }, u.lin(72, WRAP, r = 24))
            addView(u.logo(c, 112, 84, 14), u.lin(112, 84, r = 24))
            addView(u.col {
                addView(u.text(name ?: c.name, 32, C.T1, if (sel) 600 else 500))
                val sub = if (p >= 0) e!!.titles[p] else if (a.epg.byId.isNotEmpty()) "Нет телепрограммы" else c.group
                addView(u.text(sub, 28, if (sel) C.T2_FOCUS else if (p < 0) C.T3 else C.T2))
                if (p >= 0 && bar) addView(u.bar((now - e!!.starts[p]).toFloat() / (e.stops[p] - e.starts[p]).coerceAtLeast(1), if (sel) C.TRACK_FOCUS else C.TRACK,
                    if (playing) C.ACCENT else if (sel) C.ACCENT_SOFT else C.T3, 4), u.lin(MATCH, 4, t = 8))
            }, u.lin(0, WRAP, 1f))
            if (a.isFav(c)) addView(u.icon(R.drawable.ic_star_filled, 36, if (sel) C.ACCENT_SOFT else C.T2), u.lin(36, 36, l = 16))
            contentDescription = "${c.number}, ${c.name}" + if (p >= 0) ", сейчас: ${e!!.titles[p]}" else ""
        }
    }

    private fun state(icon: Int, title: String, text: String): LinearLayout = u.col {
        u.pad(this, 0, 40, 0, 0)
        addView(u.icon(icon, 56, C.T2), u.lin(56, 56))
        addView(u.text(title, 36, C.T1, 600, lines = 2, lineHeight = 44), u.lin(MATCH, WRAP, t = 16))
        addView(u.text(text, 30, C.T2, lines = 4, lineHeight = 40), u.lin(MATCH, WRAP, t = 8))
    }

    private fun live(@Suppress("UNUSED_PARAMETER") sel: Boolean = false) = u.row {
        addView(View(a).apply { background = u.rect(C.ACCENT, 6) }, u.lin(12, 12, r = 8))
        addView(u.text("Эфир", 22, C.ACCENT, 600))
    }

    private fun newTagIf(feature: String, label: String = "новое"): View? = if (Repo.prefs.seen(feature)) null else u.newTag(label)

    private fun setHints(box: FrameLayout, vararg items: Pair<String, String>, onVideo: Boolean = false) {
        box.removeAllViews()
        box.addView(a.hints(*items, onVideo = onVideo), u.fr(WRAP, MATCH))
    }

    private fun spinner(size: Int, stroke: Int) = Spinner(a, u.p(stroke).toFloat()).apply { layoutParams = LinearLayout.LayoutParams(u.p(size), u.p(size)) }

    // ================================================================ инфо (OSD), верхняя строка, состояния

    fun osdShown() = osd.visibility == View.VISIBLE
    private val hideInfoTask = Runnable { hideInfo() }

    fun showInfo() {
        if (a.cur == null || !(a.zone == "play" || a.zone == "ctl")) return
        if (ctl.visibility == View.VISIBLE) { renderTopRight(); return } // у записи панель сама показывает канал и передачу
        renderOsd()
        osd.visibility = View.VISIBLE
        renderTopRight()
        h.removeCallbacks(hideInfoTask)
        if (!(a.arch != null && a.paused)) h.postDelayed(hideInfoTask, 5000)
    }

    fun hideInfo() {
        h.removeCallbacks(hideInfoTask)
        osd.visibility = View.GONE
        renderTopRight()
    }

    private fun archText(p: Programme) = "Запись · " + whenText(p.start, System.currentTimeMillis())

    private fun archTagView(p: Programme) = u.row {
        background = u.rect(C.ACCENT, 999)
        u.pad(this, 18, 0, 18, 0)
        addView(u.icon(R.drawable.ic_history, 26, C.WHITE), u.lin(26, 26, r = 10))
        addView(u.text(archText(p), 24, C.WHITE, 600))
    }

    private class OsdHolder(
        val leftArrow: ImageView,
        val leftBox: FrameLayout,
        val logo: LogoView,
        val numText: TextView,
        val nameText: TextView,
        val archBadge: LinearLayout,
        val archBadgeText: TextView,
        val liveBadge: LinearLayout,
        val groupText: TextView,
        val progTime: TextView,
        val progTitle: TextView,
        val progBar: ProgressBarView,
        val progEmpty: TextView,
        val nextRow: LinearLayout,
        val nextText: TextView,
        val streamBtn: FrameLayout,
        val rightBox: FrameLayout,
    )
    private var osdHolder: OsdHolder? = null
    private var topRightKey = ""
    private var topRightClock: TextView? = null

    private fun ensureOsdHolder(): OsdHolder {
        osdHolder?.let { return it }
        osd.removeAllViews()
        val leftArrow = u.icon(R.drawable.ic_chevron_left, 34, C.T3)
        val leftBox = u.box {
            addView(leftArrow, u.fr(34, 34, Gravity.CENTER))
            contentDescription = "Список каналов"
            setOnClickListener { if (a.arch == null) openGuide() }
        }
        osd.addView(leftBox, u.lin(36, 96, r = 12))
        val logo = u.logoView(128, 96)
        osd.addView(logo, u.lin(128, 96, r = 20))
        val numText = u.text("", 44, C.T1, 700).apply { gravity = Gravity.CENTER_HORIZONTAL }
        osd.addView(u.col(Gravity.CENTER_HORIZONTAL) {
            minimumWidth = u.p(88)
            addView(u.icon(R.drawable.ic_chevron_up, 22, C.T3), u.lin(22, 22))
            addView(numText, u.lin(MATCH, WRAP))
            addView(u.icon(R.drawable.ic_chevron_down, 22, C.T3), u.lin(22, 22))
        }, u.lin(WRAP, WRAP, r = 24))
        val nameText = u.text("", 36, C.T1, 700).apply { letterSpacing = -0.015f; maxWidth = u.p(680) }
        val archBadgeText = u.text("", 20, C.WHITE, 600)
        val archBadge = u.row {
            background = u.rect(C.ACCENT, 999)
            u.pad(this, 14, 0, 14, 0)
            addView(u.icon(R.drawable.ic_history, 22, C.WHITE), u.lin(22, 22, r = 8))
            addView(archBadgeText)
        }
        val liveBadge = live().apply { background = u.rect(C.S3, 999, C.LINE_CTL, 1); u.pad(this, 14, 4, 14, 4) }
        val groupText = u.text("", 22, C.T3)
        val progTime = u.text("", 24, C.T2, 500)
        val progTitle = u.text("", 26, C.T1, 500)
        val progBar = u.bar(0f, C.OSD_TRACK, C.ACCENT, 4)
        val progEmpty = u.text("", 24, C.T3)
        val nextText = u.text("", 22, C.T2)
        val nextRow = u.row {
            addView(u.text("Далее", 20, C.T3, 600), u.lin(r = 12))
            addView(nextText, u.lin(0, WRAP, 1f))
        }
        osd.addView(u.col {
            addView(u.row {
                addView(nameText, u.lin(WRAP, WRAP, r = 16))
                addView(archBadge, u.lin(WRAP, 34, r = 12))
                addView(liveBadge, u.lin(WRAP, WRAP, r = 12))
                addView(groupText, u.lin(0, WRAP, 1f))
            }, u.lin(MATCH, WRAP))
            addView(u.row {
                addView(progTime, u.lin(r = 16))
                addView(progTitle, u.lin(0, WRAP, 1f, r = 20))
                addView(progBar, u.lin(220, 4))
                addView(progEmpty, u.lin(0, WRAP, 1f))
            }, u.lin(MATCH, WRAP, t = 8))
            addView(nextRow, u.lin(MATCH, WRAP, t = 6))
        }, u.lin(0, WRAP, 1f))
        val streamBtn = u.box {
            background = u.rect(C.S2, 999, C.LINE, 1)
            addView(u.icon(R.drawable.ic_frame, 24, C.T2), u.fr(24, 24, Gravity.CENTER))
            contentDescription = "Параметры потока"
            setOnClickListener { a.openStreamOptions() }
        }
        osd.addView(streamBtn, u.lin(48, 48, l = 20))
        val rightBox = u.box {
            addView(u.icon(R.drawable.ic_chevron_right, 34, C.T3), u.fr(34, 34, Gravity.CENTER))
            contentDescription = "Программа канала"
            setOnClickListener { a.cur?.let { showProgramme(it) } }
        }
        osd.addView(rightBox, u.lin(36, 96, l = 10))
        return OsdHolder(
            leftArrow, leftBox, logo, numText, nameText, archBadge, archBadgeText, liveBadge, groupText,
            progTime, progTitle, progBar, progEmpty, nextRow, nextText, streamBtn, rightBox,
        ).also { osdHolder = it }
    }

    fun renderOsd() {
        val ch = a.sel ?: a.cur ?: return
        val now = System.currentTimeMillis()
        val arch = if (a.sel == null) a.arch else null
        val e = a.epg.forChannel(ch)
        val p = e?.indexAt(now) ?: -1
        val o = ensureOsdHolder()
        o.leftArrow.visibility = if (arch == null) View.VISIBLE else View.INVISIBLE
        o.rightBox.visibility = if (arch == null) View.VISIBLE else View.GONE
        u.bindLogo(o.logo, ch, 128, 96, 16, C.OSD_TILE, 10)
        if (o.logo.background == null) o.logo.background = u.rect(C.OSD_TILE, 16, C.LINE, 1)
        val numStr = a.numText(ch.number)
        if (o.numText.text.toString() != numStr) o.numText.text = numStr
        if (o.groupText.text.toString() != ch.group) o.groupText.text = ch.group
        if (arch != null) {
            o.archBadge.visibility = View.VISIBLE
            o.liveBadge.visibility = View.GONE
            val at = archText(arch)
            if (o.archBadgeText.text.toString() != at) o.archBadgeText.text = at
        } else {
            o.archBadge.visibility = View.GONE
            o.liveBadge.visibility = View.VISIBLE
        }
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
        when {
            arch != null -> {
                o.progEmpty.visibility = View.GONE
                o.progTime.visibility = View.VISIBLE
                o.progTitle.visibility = View.VISIBLE
                o.progBar.visibility = View.VISIBLE
                val tm = clock(arch.start) + " – " + clock(arch.stop)
                if (o.progTime.text.toString() != tm) o.progTime.text = tm
                if (o.progTitle.text.toString() != arch.title) o.progTitle.text = arch.title
                o.progBar.setProgress(a.position().toFloat() / a.archLength().coerceAtLeast(1), C.OSD_TRACK, C.ACCENT)
            }
            p >= 0 -> {
                o.progEmpty.visibility = View.GONE
                o.progTime.visibility = View.VISIBLE
                o.progTitle.visibility = View.VISIBLE
                o.progBar.visibility = View.VISIBLE
                val tm = clock(e!!.starts[p]) + " – " + clock(e.stops[p])
                val pt = e.titles[p].ifEmpty { "Без названия" }
                if (o.progTime.text.toString() != tm) o.progTime.text = tm
                if (o.progTitle.text.toString() != pt) o.progTitle.text = pt
                o.progBar.setProgress((now - e.starts[p]).toFloat() / (e.stops[p] - e.starts[p]).coerceAtLeast(1), C.OSD_TRACK, C.ACCENT)
            }
            else -> {
                o.progTime.visibility = View.GONE
                o.progTitle.visibility = View.GONE
                o.progBar.visibility = View.GONE
                o.progEmpty.visibility = View.VISIBLE
                val em = if (a.epgLoading) "Телепрограмма загружается…" else "Для этого канала нет телепрограммы"
                if (o.progEmpty.text.toString() != em) o.progEmpty.text = em
            }
        }
        if (nextProg != null) {
            o.nextRow.visibility = View.VISIBLE
            val nt = clock(nextProg.start) + " · " + nextProg.title.ifEmpty { "Без названия" }
            if (o.nextText.text.toString() != nt) o.nextText.text = nt
        } else {
            o.nextRow.visibility = View.GONE
        }
    }

    fun renderTopRight() {
        val ctlOn = ctl.visibility == View.VISIBLE
        val show = ctlOn || osdShown() && vol.visibility != View.VISIBLE
        topRight.visibility = if (show) View.VISIBLE else View.GONE
        if (!show) return
        if (ctlOn) {
            val k = "ctl|${ctlIndex < 0}|${scrub != null}|${a.paused}"
            if (topRightKey == k) return
            topRightKey = k
            topRightClock = null
            topRight.removeAllViews()
            topRight.background = u.rect(C.S1, 999, C.LINE, 1)
            u.pad(topRight, 24, 6, 24, 6)
            topRight.addView(if (ctlIndex < 0) a.hints("lr" to "Перемотка", "ok" to if (scrub != null) "Перейти" else if (a.paused) "Продолжить" else "Пауза", "d" to "Кнопки", "back" to "Скрыть", onVideo = true)
                else a.hints("lr" to "Выбор", "ok" to "Нажать", "u" to "Шкала", "back" to "Скрыть", onVideo = true), u.fr(WRAP, 54))
        } else {
            val clk = clock(System.currentTimeMillis())
            val k = "clk|$clk"
            if (topRightKey == k && topRightClock != null) return
            topRightKey = k
            val tvClk = topRightClock ?: u.text(clk, 34, C.T1, 600).also {
                topRight.removeAllViews()
                topRight.background = u.rect(C.S1, 999, C.LINE, 1)
                u.pad(topRight, 24, 10, 24, 10)
                topRight.addView(it, u.fr(WRAP, WRAP, Gravity.CENTER))
                topRightClock = it
            }
            if (tvClk.text.toString() != clk) tvClk.text = clk
        }
    }

    fun renderArchTag() {
        archTag.removeAllViews()
        val p = a.arch ?: return
        archTag.addView(archTagView(p), u.lin(WRAP, 46))
        if (a.paused) archTag.addView(u.text("Пауза", 24, C.T1, 600).apply { background = u.rect(C.S1, 999, C.LINE, 1); u.pad(this, 18, 0, 18, 0); gravity = Gravity.CENTER_VERTICAL }, u.lin(WRAP, 46, l = 12))
    }

    fun showZap() {
        zapChip.removeAllViews()
        zapChip.addView(u.icon(R.drawable.ic_chevron_up, 26, C.T2), u.lin(26, 26))
        zapChip.addView(u.icon(R.drawable.ic_chevron_down, 26, C.T2), u.lin(26, 26, r = 14))
        zapChip.addView(u.text("включится через 0,4 с после последнего нажатия", 24, C.T2))
        (zapChip.layoutParams as FrameLayout.LayoutParams).topMargin = u.p(if (a.arch != null) 114 else 54)
        zapChip.visibility = View.VISIBLE
    }

    fun hideZap() { zapChip.visibility = View.GONE }

    /** Загрузка, буфер и ошибки (SPEC 4.4). */
    fun renderState() {
        val name = a.state
        val ch = a.cur
        stateLayer.removeAllViews()
        if (name == null || ch == null) { stateLayer.visibility = View.GONE; return }
        stateLayer.visibility = View.VISIBLE
        stateLayer.setBackgroundColor(if (name == "buffer" || name == "noimage") 0 else 0xFF000000.toInt())
        fun chRowSmall() = u.row(Gravity.CENTER_VERTICAL) {
            addView(u.logo(ch, 96, 72, 14), u.lin(96, 72, r = 20))
            addView(u.text(ch.number.toString(), 28, C.T2), u.lin(r = 20))
            addView(u.text(ch.name, 28, C.T1))
        }
        if (name == "loading" || name == "buffer") {
            stateLayer.addView(u.col(Gravity.CENTER_HORIZONTAL) {
                addView(spinner(80, 6))
                addView(u.text("Подгружаем поток…", 28, C.T2), u.lin(t = 24))
            }, u.fr(WRAP, WRAP, Gravity.CENTER))
            if (name == "loading" && !osdShown()) stateLayer.addView(chRowSmall(), u.fr(WRAP, WRAP, Gravity.BOTTOM, l = 96, b = 54))
            return
        }
        val (icon, title, text) = when (name) {
            "error" -> Triple(R.drawable.ic_warning, "Канал не включился", "Нет связи с сервером провайдера. OK — выбрать, ◀▶ — кнопки, ▲▼ — другой канал.")
            "denied" -> Triple(R.drawable.ic_alert, "Канал недоступен", "Провайдер не отдаёт этот поток (ошибка ${a.stateCode}). Обычно это ограничение подписки.")
            else -> Triple(R.drawable.ic_alert, "Есть звук, нет изображения", "Канал передаёт только звук или изображение ещё не пришло.")
        }
        val buttons = when (name) { "error" -> listOf("Повторить", "Список каналов"); "denied" -> listOf("Другой канал"); else -> listOf("Повторить") }
        val selBtn = a.stateBtn.coerceIn(0, (buttons.size - 1).coerceAtLeast(0))
        stateLayer.addView(u.col(Gravity.CENTER_HORIZONTAL) {
            u.pad(this, 48, 64, 48, 64)
            addView(chRowSmall(), u.lin(b = 32))
            addView(u.icon(icon, 56, if (name == "error") C.WARNING else C.ERROR), u.lin(56, 56))
            addView(u.text(title, 36, C.T1, 600), u.lin(t = 16))
            addView(u.text(text, 30, C.T2, lines = 3, lineHeight = 40).apply { gravity = Gravity.CENTER }, u.lin(MATCH, WRAP, t = 12))
            addView(u.row(Gravity.CENTER) {
                buttons.forEachIndexed { i, t ->
                    addView(a.button(t, focused = i == selBtn, primary = i == 0).apply {
                        isClickable = true
                        setOnClickListener {
                            a.stateBtn = i
                            when (name) {
                                "error" -> if (i == 1) openGuide() else a.retryPlay()
                                "denied" -> openGuide()
                                else -> a.retryPlay()
                            }
                        }
                    }, u.lin(WRAP, 64, l = if (i > 0) 16 else 0))
                }
            }, u.lin(t = 32))
            contentDescription = title
        }, u.fr(960, WRAP, Gravity.CENTER))
    }

    // ================================================================ панель записи (как в YouTube для ТВ)
    // ctlIndex = -1 — фокус на шкале: ◀▶ двигают метку (шаг растёт при удержании), через 0,8 с или по OK
    // запись переходит туда. ▼ — к кнопкам «−30 с», «Пауза», «+30 с», «Вернуться в эфир».

    class Btn(val id: String, val icon: Int, val title: String, val off: Boolean = false, val big: Boolean = false, val wide: Boolean = false)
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
    private var ctlRemaining: TextView? = null

    private fun ctlButtons(): List<Btn> = listOf(
        Btn("rew", R.drawable.ic_rewind, "−30 с", off = a.position() < 1),
        Btn("pause", if (a.paused) R.drawable.ic_play else R.drawable.ic_pause, if (a.paused) "Продолжить" else "Пауза", big = true),
        Btn("fwd", R.drawable.ic_forward, "+30 с", off = a.archLength() - a.position() < 30),
        Btn("stream", R.drawable.ic_frame, "Параметры потока"),
        Btn("live", R.drawable.ic_back, "Вернуться в эфир", wide = true),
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
        ctlRemaining = null
        ctl.addView(u.text(SpannableString(ch.name + " · " + archText(arch)).apply {
            setSpan(ForegroundColorSpan(C.T1), 0, ch.name.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }, 26, C.T2), u.lin(MATCH, WRAP))
        ctl.addView(u.text(arch.title.ifEmpty { "Без названия" }, 38, C.T1, 700).apply { letterSpacing = -0.01f }, u.lin(MATCH, WRAP, t = 4, b = 8))
        // Шкала: дорожка, пройденное, бегунок и время над ним (место под время — внутри шкалы, чтобы не обрезалось)
        val bar = u.box()
        ctlBar = bar
        ctl.addView(bar, u.lin(MATCH, 92))
        bar.post {
            if (renderToken != ctlRenderToken || bar.parent !== ctl) return@post
            val w = bar.width
            if (w <= 0) return@post
            val x = (w * part).toInt()
            val mid = u.p(20) // от низа шкалы до центра дорожки
            bar.addView(View(a).apply { background = u.rect(C.OSD_TRACK, 4) }, FrameLayout.LayoutParams(w, u.p(8), Gravity.BOTTOM).apply { bottomMargin = mid - u.p(4) })
            val fill = View(a).apply { background = u.rect(C.ACCENT, 4) }
            bar.addView(fill, FrameLayout.LayoutParams(x.coerceAtLeast(u.p(8)).coerceAtMost(w), u.p(8), Gravity.BOTTOM).apply { bottomMargin = mid - u.p(4) })
            ctlFill = fill
            val k = u.p(if (onBar) 36 else 24)
            val thumb = View(a).apply { background = u.rect(C.T1, if (onBar) 18 else 12, if (onBar) C.ACCENT else 0, if (onBar) 4 else 0) }
            bar.addView(thumb,
                FrameLayout.LayoutParams(k, k, Gravity.BOTTOM).apply { leftMargin = (x - k / 2).coerceIn(0, w - k); bottomMargin = mid - k / 2 })
            ctlThumb = thumb
            if (onBar) {
                val bub = u.text(duration(pos), 26, C.T1, 600).apply { background = u.rect(C.FOCUS_BG, 999, C.ACCENT, 2); u.pad(this, 18, 6, 18, 6) }
                bub.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
                bar.addView(bub, FrameLayout.LayoutParams(WRAP, WRAP, Gravity.TOP).apply {
                    leftMargin = (x - bub.measuredWidth / 2).coerceIn(0, (w - bub.measuredWidth).coerceAtLeast(0))
                })
                ctlBubble = bub
            }
            updateCtlProgress()
        }
        bar.contentDescription = "Перемотка, " + duration(pos)
        ctl.addView(u.row {
            val elapsed = u.text(duration(pos) + " / " + duration(len), 26, C.T2)
            ctlElapsed = elapsed
            addView(elapsed)
            addView(View(a), u.lin(0, 1, 1f))
            val remaining = u.text("−" + duration(len - pos), 26, C.T2)
            ctlRemaining = remaining
            addView(remaining)
        }, u.lin(MATCH, WRAP, t = 8))
        // Кнопки: «−30 с», «Пауза», «+30 с», «Параметры потока» по центру, «Вернуться в эфир» справа
        val row = u.box()
        val group = u.row(Gravity.CENTER)
        btns.forEachIndexed { i, b ->
            val sel = focus && i == ctlIndex
            val color = when {
                b.off -> C.TD
                sel && b.big -> C.WHITE
                else -> C.T1
            }
            val v = u.row(Gravity.CENTER) {
                background = when {
                    b.off -> u.rect(C.S2, 999, C.LINE, 1)
                    sel && b.big -> u.rect(C.ACCENT, 999, C.ACCENT_BORDER, 2)
                    sel -> u.rect(C.FOCUS_BG, 999, C.ACCENT, 3)
                    else -> u.rect(C.CTL_BTN, 999, C.LINE, 1)
                }
                if (b.wide) u.pad(this, 24, 0, 28, 0)
                addView(u.icon(b.icon, if (b.big) 40 else 32, color), u.lin(if (b.big) 40 else 32, if (b.big) 40 else 32))
                if (b.wide) addView(u.text(b.title, 26, color, if (sel) 600 else 500), u.lin(l = 12))
                contentDescription = b.title
                setOnClickListener { ctlIndex = i; ctlPress(i) }
            }
            if (b.wide) row.addView(v, u.fr(WRAP, 68, Gravity.END or Gravity.CENTER_VERTICAL))
            else group.addView(v, u.lin(if (b.big) 88 else 68, if (b.big) 88 else 68, l = 10, r = 10))
        }
        row.addView(group, u.fr(WRAP, MATCH, Gravity.CENTER))
        ctl.addView(row, u.lin(MATCH, 88, t = 14))
        renderTopRight()
    }

    /** Обновляет только содержимое шкалы; не пересоздаёт панель и её фокусируемые элементы. */
    private fun updateCtlProgress() {
        val bar = ctlBar ?: return
        val w = bar.width
        if (w <= 0) return
        val len = a.archLength().coerceAtLeast(1)
        val pos = (scrub ?: a.position()).coerceIn(0, len)
        val x = (w * pos.toFloat() / len).toInt().coerceIn(0, w)
        ctlFill?.let { fill ->
            val params = fill.layoutParams as? FrameLayout.LayoutParams ?: return
            params.width = x.coerceAtLeast(u.p(8)).coerceAtMost(w)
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
        ctlRemaining?.text = "−" + duration(len - pos)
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
        ctlRemaining = null
        if (ctl.visibility != View.VISIBLE) return
        ctl.visibility = View.GONE
        if (a.zone == "ctl") a.zone = "play"
        renderTopRight()
    }

    /** Шаг перемотки по шкале: 10 с, при удержании — 30 с, минута, две. */
    fun scrubStep(dir: Int) {
        if (a.arch == null) return
        val now = System.currentTimeMillis()
        val len = a.archLength()
        val from = scrub
        if (from == null) scrubN = 0 else scrubN = if (now - scrubAt < 600) scrubN + 1 else 0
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
            "rew" -> { a.seek(-30); renderCtl() }
            "fwd" -> { a.seek(30); renderCtl() }
            "pause" -> a.togglePause()
            "stream" -> { closeCtl(); a.openStreamOptions() }
            "live" -> { closeCtl(); a.goLive() }
        }
    }

    fun keyCtl(key: Key): Boolean {
        armCtl()
        if (ctlIndex < 0) {
            when (key) {
                Key.LEFT, Key.REW -> scrubStep(-1)
                Key.RIGHT, Key.FF -> scrubStep(1)
                Key.DOWN -> { scrubCommit(); ctlIndex = 1; renderCtl() }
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
        vol.background = u.rect(C.S1, 999, C.LINE, 1)
        u.pad(vol, 28, 0, 28, 0)
        vol.minimumHeight = u.p(76)
        val m = a.muted
        vol.addView(u.icon(if (m) R.drawable.ic_mute else R.drawable.ic_volume, 36, C.T1), u.lin(36, 36, r = 18))
        vol.addView(u.text(if (m) "Без звука" else "Громкость", 28, if (m) C.T2 else C.T1, 500), u.lin(r = 18))
        vol.addView(u.bar(percent / 100f, C.TRACK, if (m) C.TD else C.ACCENT, 6), u.lin(320, 6, r = 18))
        vol.addView(u.text(percent.toString(), 28, C.T1, 600).apply { gravity = Gravity.END; minWidth = u.p(52) })
        (vol.layoutParams as FrameLayout.LayoutParams).topMargin = u.p(if (ctl.visibility == View.VISIBLE) 128 else 54)
        vol.visibility = View.VISIBLE
        renderTopRight()
        h.removeCallbacks(volTask)
        h.postDelayed(volTask, 2000)
    }

    /** Значок «Без звука» остаётся, пока звук выключен. */
    private fun muteTag() {
        vol.removeAllViews()
        if (!a.muted) { vol.visibility = View.GONE; renderTopRight(); return }
        vol.minimumHeight = u.p(64)
        u.pad(vol, 24, 0, 24, 0)
        vol.addView(u.icon(R.drawable.ic_mute, 34, C.T2), u.lin(34, 34, r = 16))
        vol.addView(u.text("Без звука", 26, C.T2, 500))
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
    /** Полоска таймера убывает линейно: обновляем её сами, а не аниматором, — так она идёт по тем же часам, что и таймер. */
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
        if (digits.length >= total.toString().length) digits = "" // номер набран целиком — начинаем новый
        if (digits.isEmpty() && d == 0) { if (numOpen()) numClose(); return } // номера начинаются с единицы
        digits += d
        numUpdate()
    }

    private fun numUpdate() {
        val n = digits.toInt()
        numItems = numMatches(digits, 4)
        numSel = 0
        if (!numOpen()) { hideInfo(); closeCtl() }
        renderNum()
        // Продолжения у номера нет — переключаем почти сразу; есть из чего выбрать — даём время прочитать
        numArm(if (numItems.isEmpty()) 2000 else if (n * 10 > a.playlist.channels.size) 1000 else 3000)
    }

    private fun renderNum() {
        numpad.removeAllViews()
        numpad.addView(u.row(Gravity.END or Gravity.CENTER_VERTICAL) {
            addView(u.text(digits, 112, C.T1, 600))
            addView(View(a).apply { setBackgroundColor(C.ACCENT) }, u.lin(6, 92, l = 10))
        }, u.lin(MATCH, 112, l = 24, r = 24, b = 24))
        if (numItems.isEmpty()) numpad.addView(u.text("Канала с номером ${digits.toInt()} нет", 30, C.T2), u.lin(l = 24, r = 24))
        numItems.forEachIndexed { i, c ->
            numpad.addView(chRow(c, i == numSel, digits = digits.length, bar = false).apply {
                isClickable = true
                setOnClickListener { numSel = i; numCommit() }
            }, u.lin(MATCH, 104, b = 4))
        }
        val bar = View(a).apply { setBackgroundColor(C.ACCENT); pivotX = 0f }
        numBar = bar
        numpad.addView(bar, u.lin(MATCH, 4, l = 24, t = 24, r = 24))
        setHints(numHints, "ud" to if (numItems.size > 1) "Выбрать" else "", "ok" to if (numItems.isNotEmpty()) "Включить" else "", "l" to "Стереть", "back" to "Отмена", onVideo = true)
        numpad.visibility = View.VISIBLE
        numHints.visibility = View.VISIBLE
    }

    /** Отсчёт до переключения: полоска убывает, по окончании включается выбранный канал. */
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
            Key.UP, Key.DOWN -> if (numItems.size > 1) { numSel = (numSel + if (key == Key.DOWN) 1 else -1).coerceIn(0, numItems.size - 1); renderNum(); numArm(3000) }
            Key.LEFT, Key.DEL -> { digits = digits.dropLast(1); if (digits.isEmpty()) numClose() else numUpdate() }
            Key.RIGHT -> Unit
            else -> { numClose(); return false }
        }
        return true
    }

    // ================================================================ гид (SPEC 3.1, 8.1)

    private fun buildGuide() {
        guide = u.box { visibility = View.GONE; setBackgroundColor(C.SCRIM_GUIDE); isClickable = true }
        gTitle = u.row {
            isClickable = true
            setOnClickListener { if (Repo.playlists.value.size > 1) headPress(0) }
        }
        gClock = u.row()
        guide.addView(u.row {
            addView(gTitle, u.lin(WRAP, 72))
            addView(View(a), u.lin(0, 1, 1f))
            addView(gClock)
            gGrid = u.box { isClickable = true; contentDescription = "Телепрограмма — сетка каналов"; setOnClickListener { headPress(1) } }
            addView(gGrid, u.lin(72, 72, l = 32))
            gSet = u.box { isClickable = true; contentDescription = "Настройки"; setOnClickListener { headPress(2) } }
            addView(gSet, u.lin(72, 72, l = 16))
        }, u.fr(MATCH, 72, l = 96, t = 54, r = 96))
        gMenu = u.col()
        gChans = u.box { clipChildren = true }
        gDet = u.col()
        guide.addView(u.row(Gravity.TOP) {
            addView(gMenu, u.lin(450, MATCH, r = 56))
            addView(gChans, u.lin(520, MATCH))
            addView(gDet, u.lin(0, MATCH, 1f, l = 38))
        }, u.fr(MATCH, 798, l = 96, t = 150, r = 96))
        gHints = u.box()
        guide.addView(gHints, u.fr(MATCH, 54, Gravity.BOTTOM, l = 96, r = 96, b = 54))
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

    /** Программа канала в гиде: фокус на текущей передаче (жёлтая, GUIDE, ▶ в плеере, «Программа канала»). */
    fun showProgramme(ch: Channel, at: Long = 0): Boolean {
        if (!guideShown()) openGuide("channels")
        var i = a.list.indexOfFirst { it.key == ch.key }
        if (i < 0) { a.selectMenu("all"); i = a.list.indexOfFirst { it.key == ch.key } }
        a.ci = i.coerceAtLeast(0)
        a.zone = "channels"
        progKey = ""
        if (!a.loadProg(ch)) { renderGuide(); a.toast(if (a.epgLoading) "Телепрограмма ещё загружается…" else "Для этого канала телепрограммы нет"); return false }
        progKey = progKeyFor(ch)
        if (at > 0) { a.loadProg(ch, dayStart(at)); a.prog.indexOfFirst { it.start == at }.takeIf { it >= 0 }?.let { a.pi = it } }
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
        val gridIcon: ImageView,
        val setIcon: ImageView,
        val titleIcon: ImageView,
        val titleText: TextView,
        val titleChev: ImageView,
        val titleNew: TextView,
        val clkTime: TextView,
        val clkDate: TextView,
        val clkDay: TextView,
        val bgGridNormal: Drawable,
        val bgGridSel: Drawable,
        val bgSetNormal: Drawable,
        val bgSetSel: Drawable,
        val bgTitleSel: Drawable,
    )
    private var headHolder: HeadHolder? = null
    private var headKey = ""

    private fun ensureHeadHolder(): HeadHolder {
        headHolder?.let { return it }
        val gridIcon = u.icon(R.drawable.ic_guide, 36, C.T1)
        gGrid.removeAllViews()
        gGrid.addView(gridIcon, u.fr(36, 36, Gravity.CENTER))
        val setIcon = u.icon(R.drawable.ic_gear, 36, C.T1)
        gSet.removeAllViews()
        gSet.addView(setIcon, u.fr(36, 36, Gravity.CENTER))
        val titleIcon = u.icon(R.drawable.ic_list, 36, C.T1)
        val titleText = u.text("IPTV", 44, C.T1).apply { maxWidth = u.p(900) }
        val titleChev = u.icon(R.drawable.ic_chevron_down, 36, C.T2)
        val titleNew = u.newTag()
        gTitle.removeAllViews()
        u.pad(gTitle, 20, 0, 20, 0)
        gTitle.addView(titleIcon, u.lin(36, 36, r = 16))
        gTitle.addView(titleText)
        gTitle.addView(titleChev, u.lin(36, 36, l = 16))
        gTitle.addView(titleNew, u.lin(l = 16))
        val clkTime = u.text("", 48, C.T1, 600)
        val clkDate = u.text("", 24, C.T2)
        val clkDay = u.text("", 24, C.T2)
        gClock.removeAllViews()
        gClock.addView(clkTime, u.lin(r = 16))
        gClock.addView(u.col { addView(clkDate); addView(clkDay) })
        return HeadHolder(
            gridIcon, setIcon, titleIcon, titleText, titleChev, titleNew, clkTime, clkDate, clkDay,
            u.rect(C.S2, 999, C.LINE, 1), u.rect(C.FOCUS_BG, 999, C.ACCENT, 3), u.rect(C.S2, 999, C.LINE, 1), u.rect(C.FOCUS_BG, 999, C.ACCENT, 3), u.rect(C.FOCUS_BG, 16, C.ACCENT, 3),
        ).also { headHolder = it }
    }

    fun renderHead() {
        val pl = Repo.active
        val many = Repo.playlists.value.size > 1
        val sel = a.zone == "head" && headIndex == 0
        val selGrid = a.zone == "head" && headIndex == 1
        val selSet = a.zone == "head" && headIndex == 2
        val now = System.currentTimeMillis()
        val showNew = !Repo.prefs.seen("playlists")
        val name = pl?.name ?: "IPTV"
        val key = "$sel|$selGrid|$selSet|$many|$showNew|$name|${now / MIN}"
        if (headKey == key && headHolder != null) return
        headKey = key
        val hld = ensureHeadHolder()
        gGrid.background = if (selGrid) hld.bgGridSel else hld.bgGridNormal
        hld.gridIcon.setColorFilter(C.T1)
        gSet.background = if (selSet) hld.bgSetSel else hld.bgSetNormal
        hld.setIcon.setColorFilter(C.T1)
        gTitle.background = if (sel) hld.bgTitleSel else null
        hld.titleIcon.setColorFilter(if (sel) C.ACCENT else C.T1)
        if (hld.titleText.text.toString() != name) hld.titleText.text = name
        hld.titleText.setTextColor(C.T1)
        hld.titleChev.visibility = if (many) View.VISIBLE else View.GONE
        hld.titleChev.setColorFilter(if (sel) C.T2_FOCUS else C.T2)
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
        var boundIndex: Int = -1,
    )
    private var menuTopRows: List<MenuRowHolder>? = null
    private var menuGroupHeader: TextView? = null
    private var menuGroupRows: List<MenuRowHolder>? = null

    private fun createMenuRowHolder(): MenuRowHolder {
        val icon = u.icon(R.drawable.ic_folder, 32, C.T2)
        val title = u.text("", 30, C.T2, 400)
        val newTag = u.newTag().apply { visibility = View.GONE }
        val dot = View(a).apply { visibility = View.GONE }
        val count = u.text("", 28, C.T3)
        val row = u.row {
            u.pad(this, 24, 0, 24, 0)
            addView(icon, u.lin(32, 32, r = 20))
            addView(title, u.lin(WRAP, WRAP))
            addView(newTag, u.lin(l = 12))
            addView(View(a), u.lin(0, 1, 1f))
            addView(dot, u.lin(12, 12, l = 16))
            addView(count, u.lin(l = 16))
        }
        val hld = MenuRowHolder(row, icon, title, newTag, dot, count, u.rect(C.FOCUS_BG, 16, C.ACCENT, 3), u.rect(C.S3, 16, C.LINE, 1), u.rect(C.ACCENT, 6))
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
        val topList = List(4) { createMenuRowHolder().also { gMenu.addView(it.row, u.lin(MATCH, 70)) } }
        val hdr = u.text("Группы", 24, C.T3).apply { gravity = Gravity.BOTTOM; u.pad(this, 24, 0, 24, 8) }
        gMenu.addView(hdr, u.lin(MATCH, 52))
        val grpList = List(6) { createMenuRowHolder().also { gMenu.addView(it.row, u.lin(MATCH, 70)) } }
        menuTopRows = topList
        menuGroupHeader = hdr
        menuGroupRows = grpList
    }

    private fun bindMenuRow(hld: MenuRowHolder, i: Int) {
        hld.boundIndex = i
        val m = a.menu[i]
        val sel = i == a.gi && a.zone == "groups"
        val act = m.id == a.menuId
        val n = m.list.size
        val here = a.cur?.group?.let { m.id == "g:$it" } == true
        val color = if (sel || act) C.T1 else C.T2
        hld.row.visibility = View.VISIBLE
        hld.row.background = if (sel) hld.bgSel else if (act) hld.bgAct else null
        hld.icon.setImageResource(m.icon)
        hld.icon.setColorFilter(if (sel) C.ACCENT else color)
        if (hld.title.text.toString() != m.title) hld.title.text = m.title
        hld.title.setTextColor(color)
        hld.title.typeface = u.font(if (sel) 600 else if (act) 500 else 400)
        hld.newTag.visibility = if (m.isNew.isNotEmpty() && !Repo.prefs.seen(m.isNew)) View.VISIBLE else View.GONE
        hld.dot.visibility = if (here) View.VISIBLE else View.GONE
        if (here) hld.dot.background = hld.dotNormal
        val showCount = !m.action && !(n == 0 && (m.id == "fav" || m.id == "recent"))
        hld.count.visibility = if (showCount) View.VISIBLE else View.GONE
        if (showCount) {
            val ns = n.toString()
            if (hld.count.text.toString() != ns) hld.count.text = ns
            hld.count.setTextColor(if (sel) C.T2_FOCUS else if (act) C.T2 else C.T3)
        }
        hld.row.contentDescription = m.title
    }

    fun renderMenu() {
        val total = a.menu.size
        if (total == 0) {
            menuTopRows?.forEach { it.boundIndex = -1; it.row.visibility = View.GONE }
            menuGroupHeader?.visibility = View.GONE
            menuGroupRows?.forEach { it.boundIndex = -1; it.row.visibility = View.GONE }
            return
        }
        ensureMenuPool()
        val topRows = menuTopRows!!
        val grpRows = menuGroupRows!!
        val top = 4
        for (i in 0 until top) {
            if (i < total) bindMenuRow(topRows[i], i) else { topRows[i].boundIndex = -1; topRows[i].row.visibility = View.GONE }
        }
        val n = total - top
        if (n > 0) {
            menuGroupHeader!!.visibility = View.VISIBLE
            val rows = 6
            val selG = if (a.gi >= top) a.gi - top else (a.menuIndex(a.menuId) - top).coerceAtLeast(0)
            val start = (selG - rows + 1).coerceAtLeast(0).let { s -> if (selG < s) selG else s }.coerceIn(0, (n - rows).coerceAtLeast(0))
            val shown = minOf(rows, n - start)
            for (s in 0 until rows) {
                if (s < shown) bindMenuRow(grpRows[s], top + start + s) else { grpRows[s].boundIndex = -1; grpRows[s].row.visibility = View.GONE }
            }
        } else {
            menuGroupHeader!!.visibility = View.GONE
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
        val cardNormalBg: Drawable,
        val cardPlayBg: Drawable,
        val cardSelBg: Drawable,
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
                val numText = u.text("", 48, C.T3, 600).apply { gravity = Gravity.END or Gravity.CENTER_VERTICAL }
                val letters = u.text("", 76, C.T1, 600).apply { letterSpacing = -0.02f; gravity = Gravity.CENTER }
                val logo = LogoView(a).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
                val nameText = u.text("", 26, C.T2).apply { maxWidth = u.p(290) }
                val favStar = u.icon(R.drawable.ic_star_filled, 30, C.ACCENT_SOFT).apply { visibility = View.GONE }
                val cardNormalBg = u.rect(C.S2, 20, C.LINE, 1)
                val cardPlayBg = u.rect(C.S2, 20, C.ACCENT_SOFT, 2)
                val cardSelBg = u.rect(C.FOCUS_BG, 20, C.ACCENT, 3)
                val card = u.box {
                    background = cardNormalBg
                    addView(u.col(Gravity.CENTER_HORIZONTAL) {
                        addView(u.box {
                            addView(letters, u.fr(MATCH, MATCH))
                            addView(logo, u.fr(MATCH, MATCH))
                        }, u.lin(240, 110))
                        addView(nameText, u.lin(t = 10))
                    }, u.fr(MATCH, WRAP, Gravity.CENTER))
                    addView(favStar, u.fr(30, 30, Gravity.TOP or Gravity.END, t = 16, r = 18))
                }
                val ring = u.box { addView(card, u.fr(340, 236, l = 14, t = 14)) }
                val row = u.box {
                    addView(numText, u.fr(136, MATCH))
                    addView(ring, u.fr(368, 264, l = 122))
                }
                val hld = TileHolder(
                    row, numText, ring, card, letters, logo, nameText, favStar,
                    cardNormalBg, cardPlayBg, cardSelBg,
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
            tileFadeTop = View(a).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(C.BG, 0x000A0B0E)) }
            tileFadeBottom = View(a).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0x000A0B0E, C.BG)) }
        }
        if (!tilePoolMounted) {
            gChans.removeAllViews()
            // В разметке ровно 5 переиспользуемых плиток + 2 затухания (childCount <= 5 + 2)
            tilePool!!.forEach { gChans.addView(it.row, u.fr(MATCH, 264)) }
            gChans.addView(tileFadeTop!!, u.fr(MATCH, 120))
            gChans.addView(tileFadeBottom!!, u.fr(MATCH, 120, Gravity.BOTTOM))
            tilePoolMounted = true
            tileLastFocusFade = null
        }
    }

    /** Плитки каналов: фокус на второй позиции, список двигается под ним. В разметке — не больше пяти плиток. */
    fun renderTiles() {
        val n = a.list.size
        if (n == 0) {
            tilePoolMounted = false
            gChans.removeAllViews()
            gChans.addView(emptyChannels(), u.fr(MATCH, WRAP, l = 40, t = 20, r = 20))
            return
        }
        ensureTilePool()
        val focus = a.zone == "channels"
        if (tileLastFocusFade != focus) {
            tileLastFocusFade = focus
            val lp = tileFadeTop!!.layoutParams as FrameLayout.LayoutParams
            lp.height = u.p(if (focus) 60 else 120)
            tileFadeTop!!.layoutParams = lp
        }
        val ci = a.ci
        val from = (ci - 1).coerceAtLeast(0)
        val to = minOf(n - 1, ci + if (ci == 0) 3 else 2)
        val slots = tilePool!!
        val logoW = u.p(240).coerceAtLeast(1)
        val logoH = u.p(110).coerceAtLeast(1)
        val lowRam = u.isLowRam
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
            val y = if (ci == 0) 18 + i * 264 else 152 + (i - ci) * 264
            hld.row.visibility = View.VISIBLE
            val lp = hld.row.layoutParams as FrameLayout.LayoutParams
            val topPx = u.p(y - 14)
            if (lp.topMargin != topPx) { lp.topMargin = topPx; hld.row.layoutParams = lp }
            val no = c.numStr
            if (hld.numText.text.toString() != no) hld.numText.text = no
            val numSize = if (no.length >= 5) 32f else if (no.length == 4) 40f else 48f
            hld.numText.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, numSize * u.scale)
            hld.numText.setTextColor(if (sel) C.T1 else C.T3)
            u.pad(hld.numText, 0, 0, if (no.length >= 4) 20 else 24, 0)
            hld.card.background = when { sel -> hld.cardSelBg; playing -> hld.cardPlayBg; else -> hld.cardNormalBg }
            hld.nameText.setTextColor(if (sel) C.T1 else C.T2)
            val logoKey = "${c.name}|${c.logo.orEmpty()}"
            if (hld.logo.logoKey != logoKey) {
                hld.logo.logoKey = logoKey
                val init = initials(c.name)
                if (hld.letters.text.toString() != init) hld.letters.text = init
                hld.letters.visibility = View.VISIBLE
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
                        listener(onSuccess = { _, _ -> if (hld.logo.logoKey == logoKey) hld.letters.visibility = View.INVISIBLE })
                    }
                }
            }
            if (hld.nameText.text.toString() != c.name) hld.nameText.text = c.name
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
        val archBadge = u.text("", 22, C.ACCENT_SOFT, 600).apply { background = u.rect(C.S2, 999, C.LINE, 1); gravity = Gravity.CENTER_VERTICAL; u.pad(this, 16, 0, 16, 0) }
        val nowTitle = u.text("", 30, C.T2)
        val topRow = u.row {
            addView(archBadge, u.lin(WRAP, 38, r = 16))
            addView(nowTitle)
        }
        gDet.addView(topRow, u.lin(MATCH, WRAP, l = 18, t = 10))
        val chName = u.text("", 72, C.T1, 700).apply { letterSpacing = -0.015f }
        gDet.addView(chName, u.lin(MATCH, WRAP, l = 18, t = 6))
        val emptyWrap = u.box { visibility = View.GONE }
        gDet.addView(emptyWrap, u.lin(MATCH, WRAP))
        val datePrev = u.icon(R.drawable.ic_chevron_left, 28, C.T2).apply {
            isClickable = true
            setOnClickListener { a.zone = "date"; shiftDay(-1) }
        }
        val dateText = u.text("", 28, C.T2)
        val dateNext = u.icon(R.drawable.ic_chevron_right, 28, C.T2).apply {
            isClickable = true
            setOnClickListener { a.zone = "date"; shiftDay(1) }
        }
        val dateRow = u.row {
            isClickable = true
            setOnClickListener { a.zone = "date"; renderGuide(F_DET or F_HINTS) }
            u.pad(this, 20, 0, 20, 0)
            addView(datePrev, u.lin(28, 28, r = 14))
            addView(dateText)
            addView(dateNext, u.lin(28, 28, l = 14))
        }
        gDet.addView(dateRow, u.lin(WRAP, 54, l = 148, t = 34, b = 10))
        val descNewTag = u.newTag("описание — новое").apply { visibility = View.GONE }
        gDet.addView(descNewTag, u.lin(l = 6, b = 4))
        val rows = List(5) {
            val timeText = u.text("", 30, C.T2, lineHeight = 40)
            val icon = u.icon(R.drawable.ic_play_filled, 28, C.ACCENT).apply { visibility = View.GONE }
            val titleText = u.text("", 30, C.T1, lineHeight = 40)
            val bar = u.bar(0f, C.TRACK, C.ACCENT, 4).apply { visibility = View.GONE }
            val descText = u.text("", 26, C.T2, lines = 4, lineHeight = 36).apply { visibility = View.GONE }
            val row = u.row(Gravity.TOP) {
                u.pad(this, 18, 12, 18, 12)
                addView(timeText, u.lin(116, WRAP))
                addView(u.box { addView(icon, u.fr(28, 28, t = 6)) }, u.lin(48, 40))
                addView(u.col {
                    addView(titleText)
                    addView(bar, u.lin(MATCH, 4, t = 14))
                    addView(descText, u.lin(MATCH, WRAP, t = 14))
                }, u.lin(0, WRAP, 1f))
            }
            gDet.addView(row, u.lin(MATCH, WRAP, b = 4))
            val hld = ProgRowHolder(row, timeText, icon, titleText, bar, descText, u.rect(C.FOCUS_BG, 16, C.ACCENT, 3))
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
        return DetHolder(topRow, archBadge, nowTitle, chName, emptyWrap, dateRow, datePrev, dateText, dateNext, u.rect(C.FOCUS_BG, 999, C.ACCENT, 3), descNewTag, rows).also { detHolder = it }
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
        if (ch.hasArchive) {
            d.archBadge.visibility = View.VISIBLE
            val at = "Архив · ${ch.catchupDays} дн"
            if (d.archBadge.text.toString() != at) d.archBadge.text = at
        } else d.archBadge.visibility = View.GONE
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
                if (a.epgLoading) d.emptyWrap.addView(u.row {
                    addView(spinner(32, 4), u.lin(32, 32, r = 16))
                    addView(u.text(a.epgStatus.ifEmpty { "Загружаю программу…" }, 28, C.T2))
                }, u.fr(WRAP, WRAP, l = 18, t = 48))
                else if (hasSrc) d.emptyWrap.addView(state(R.drawable.ic_guide, "Для этого канала телепрограммы нет", "Провайдер не передаёт расписание. Канал можно смотреть."), u.fr(MATCH, WRAP, l = 18, t = 8))
                else d.emptyWrap.addView(state(R.drawable.ic_guide, "Телепрограммы нет", "В плейлисте нет ссылки на телепрограмму. Её можно указать в настройках плейлиста."), u.fr(MATCH, WRAP, l = 18, t = 8))
            }
            d.emptyWrap.visibility = View.VISIBLE
            return
        }
        d.emptyWrap.visibility = View.GONE
        d.dateRow.visibility = View.VISIBLE
        val di = a.days.indexOf(a.day)
        val dsel = a.zone == "date"
        d.dateRow.background = if (dsel) d.dateSelBg else null
        val dc = if (dsel) C.T1 else C.T2
        d.datePrev.visibility = if (dsel && di > 0) View.VISIBLE else View.INVISIBLE
        d.datePrev.setColorFilter(dc)
        val dt = dayTitle(a.day, now)
        if (d.dateText.text.toString() != dt) d.dateText.text = dt
        d.dateText.setTextColor(dc)
        d.dateNext.visibility = if (dsel && di < a.days.size - 1) View.VISIBLE else View.INVISIBLE
        d.dateNext.setColorFilter(dc)
        d.dateRow.contentDescription = dt

        val cur = a.prog.getOrNull(a.pi)
        val showDescNew = cur != null && cur.desc.isNotEmpty() && !Repo.prefs.seen("desc")
        d.descNewTag.visibility = if (showDescNew) View.VISIBLE else View.GONE
        if (showDescNew) h.postDelayed({ Repo.prefs.markSeen("desc") }, 4000)

        val n = a.prog.size
        var visible = d.rows.size
        // Видно одну прошедшую, текущую и следующие; если у текущей есть описание — уменьшаем число строк, чтобы низ не обрезался
        var start = (a.pi - 1).coerceIn(0, (n - visible).coerceAtLeast(0))
        var descLen = 0
        for (k in start until minOf(n, start + visible)) {
            val pr = a.prog[k]
            if (pr.start <= now && pr.stop > now && pr.desc.isNotEmpty()) { descLen = pr.desc.length; break }
        }
        if (descLen > 0) {
            visible = if (descLen > 60) 3 else 4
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
            hld.timeText.setTextColor(if (sel) C.T2_FOCUS else C.T2)
            val iconRes = if (isNow || playing) R.drawable.ic_play_filled else if (past && pr.arch) R.drawable.ic_history else 0
            if (iconRes != 0) {
                hld.icon.visibility = View.VISIBLE
                hld.icon.setImageResource(iconRes)
                hld.icon.setColorFilter(if (isNow || playing) C.ACCENT else if (sel) C.T2_FOCUS else C.T2)
            } else hld.icon.visibility = View.GONE
            if (hld.titleText.text.toString() != pr.title) hld.titleText.text = pr.title
            hld.titleText.setTextColor(if (sel) C.T1 else if (past) C.T2 else C.T1)
            if (isNow) {
                hld.bar.visibility = View.VISIBLE
                hld.bar.setProgress((now - pr.start).toFloat() / (pr.stop - pr.start).coerceAtLeast(1), if (sel) C.TRACK_FOCUS else C.TRACK, C.ACCENT)
            } else hld.bar.visibility = View.GONE
            if (isNow && pr.desc.isNotEmpty()) {
                hld.descText.visibility = View.VISIBLE
                if (hld.descText.text.toString() != pr.desc) hld.descText.text = pr.desc
                hld.descText.setTextColor(if (sel) C.T2_FOCUS else C.T2)
            } else hld.descText.visibility = View.GONE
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
            a.zone == "channels" -> setHints(gHints, "ok" to if (ch != null) "Смотреть" else "", "hold" to favWord(ch),
                "r" to if (ch != null && a.prog.isNotEmpty()) "Программа" else "", "l" to "Меню", "0–9" to "Номер", "u" to if (a.ci == 0) "Настройки" else "", "back" to "Закрыть")
            a.zone == "groups" -> setHints(gHints, "ud" to "Раздел", "ok" to "Открыть", "u" to if (Repo.playlists.value.size > 1) "сверху Плейлист" else "сверху Сетка и настройки", "back" to "Закрыть")
            a.zone == "epg" -> setHints(gHints, "ud" to "Передачи", "ok" to "Смотреть", "u" to "сверху День", "l" to "К каналам", "back" to "Закрыть")
            a.zone == "date" -> setHints(gHints, "lr" to "День", "d" to "К передачам", "u" to "Настройки", "back" to "К передачам")
            a.zone == "head" -> {
                val hBack = when (headFrom) { "channels" -> "К каналам"; "date" -> "К передачам"; else -> "К меню" }
                setHints(gHints, "ok" to when (headIndex) { 0 -> "Сменить плейлист"; 1 -> "Сетка телепрограммы"; else -> "Настройки" }, "lr" to "Выбор",
                    "d" to hBack, "back" to hBack)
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
        a.openPop("", items, 96, 136, pls.indexOfFirst { it.id == Repo.activeId }.coerceAtLeast(0))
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

    /** Кнопки шапки гида: плейлист, сетка телепрограммы, настройки. */
    fun headPress(i: Int) {
        when (i) {
            2 -> a.openSettings()
            1 -> openGrid(a.list.getOrNull(a.ci) ?: a.cur)
            else -> openPlaylistMenu()
        }
    }

    /** Подпись удержания OK: что сделает с каналом. */
    fun favWord(ch: Channel?): String = if (ch == null) "" else if (a.isFav(ch)) "Из избранного" else "В избранное"

    private fun keyGroups(key: Key) {
        val last = a.menu.size - 1
        when (key) {
            Key.UP -> if (a.gi > 0) a.gi-- else { headFrom = "groups"; a.zone = "head"; headIndex = if (Repo.playlists.value.size > 1) 0 else 1; renderGuide(); return }
            Key.DOWN -> if (a.gi < last) a.gi++ else return
            Key.CH_UP -> a.gi = (a.gi - 5).coerceAtLeast(0)
            Key.CH_DOWN -> a.gi = (a.gi + 5).coerceAtMost(last)
            Key.OK, Key.RIGHT -> {
                val m = a.menu[a.gi]
                when (m.id) {
                    "search" -> openSearch()
                    else -> {
                        a.selectMenu(m.id)
                        if (a.list.isNotEmpty()) a.zone = "channels" // пустой раздел — фокус остаётся в меню
                        renderGuide()
                    }
                }
                return
            }
            else -> return
        }
        // При движении по разделам сразу показываем их каналы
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
            Key.RIGHT -> { if (a.prog.isNotEmpty() && a.epgCh?.key == a.list.getOrNull(a.ci)?.key) { a.zone = "epg"; renderGuide(F_TILES or F_DET or F_HINTS) }; return }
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

    // ================================================================ сетка «каналы × время» (SPEC 3.4)

    var gridHead = -1
    var gridList: List<Channel> = emptyList()
    var gridRow = 0
    private var gridGroup = "all"
    private var gridBack = "play"
    private var t0 = 0L
    private var ft = 0L
    private val span = 150L * MIN
    private val gridW = 1348

    private fun half(t: Long) = t - Math.floorMod(t, 30 * MIN)
    private fun gridDays(now: Long): List<Long> { val d = dayStart(now); return listOf(d - DAY, d, d + DAY, d + 2 * DAY) }

    fun openGrid(ch: Channel?) {
        if (a.playlist.channels.isEmpty()) return
        if (a.epg.byId.isEmpty()) { a.toast(if (a.epgLoading) "Телепрограмма ещё загружается…" else "Телепрограмма не загружена"); return }
        val back = if (a.zone == "ctl") "play" else a.zone
        var g = Repo.prefs.lastGroup ?: "all"
        var l = a.listOf(g)
        val target = ch ?: a.cur
        if (l == null || l.none { it.key == target?.key }) { g = "all"; l = a.playlist.channels }
        closeCtl(); hideInfo()
        guide.visibility = View.GONE // гид под сеткой не просвечивает; вернётся по «Назад»
        gridBack = if (back == "grid") gridBack else back
        gridList = l; gridGroup = g
        gridRow = l.indexOfFirst { it.key == target?.key }.coerceAtLeast(0)
        val now = System.currentTimeMillis()
        t0 = half(now) - 30 * MIN; ft = now; gridHead = -1
        a.zone = "grid"
        h.postDelayed({ Repo.prefs.markSeen("grid") }, 4000)
        grid.visibility = View.VISIBLE
        renderGrid()
    }

    fun closeGrid() {
        grid.removeCallbacks(gridRenderTask)
        gridPending = false
        grid.visibility = View.GONE
        a.zone = gridBack
        if (a.inGuide()) guide.visibility = View.VISIBLE
        if (a.zone == "play") showInfo()
        renderZone()
    }

    /** Номер передачи канала в «колонке времени»; -1 — программы нет. */
    private fun gridProg(ch: Channel): Int {
        val e = a.epg.forChannel(ch) ?: return -1
        if (e.size == 0) return -1
        var lo = 0; var hi = e.size - 1; var found = 0
        while (lo <= hi) { val mid = (lo + hi) ushr 1; if (e.starts[mid] <= ft) { found = mid; lo = mid + 1 } else hi = mid - 1 }
        if (e.stops[found] <= t0 && found + 1 < e.size) found++
        return if (e.stops[found] > t0 && e.starts[found] < t0 + span) found else -1
    }

    private fun gridStatus(s: Long, e: Long, arch: Boolean, now: Long): String = when {
        s <= now && e > now -> "идёт сейчас, до " + clock(e)
        s > now -> ((s - now) / MIN).let { if (it <= 180) "начнётся через $it мин" else dayTitle(s, now).lowercase() }
        dayDiff(s, now) == 0 -> if (arch) "запись есть" else "сегодня"
        else -> (if (dayDiff(s, now) == -1) "вчера" else dateText(s)) + if (arch) " · запись есть" else ""
    }

    private class GridDayTab(val text: TextView, val bgSel: Drawable, val bgCur: Drawable)

    private class GridRowHeader(val line: View, val row: LinearLayout, val num: TextView, val logo: LogoView, val name: TextView, var boundRow: Int = -1)

    private class GridCellHolder(
        val box: FrameLayout,
        val row1: LinearLayout,
        val archIcon: ImageView,
        val titleText: TextView,
        val timeText: TextView,
        val progBar: View,
        val bgSel: Drawable,
        val bgPast: Drawable,
        val bgNow: Drawable,
        val bgNorm: Drawable,
        val bgSelCut: Drawable,
        val bgPastCut: Drawable,
        val bgNowCut: Drawable,
        val bgNormCut: Drawable,
        var lastW: Int = -1,
        var lastL: Int = -1,
        var lastT: Int = -1,
        var titleSize: Int = 28,
        var lastBarW: Int = -1,
        var boundRow: Int = -1,
        var boundStart: Long = -1L,
    )

    private class GridPool(
        val newTag: TextView,
        val dayTabs: List<GridDayTab>,
        val grpBox: LinearLayout,
        val grpBgSel: Drawable,
        val grpLabel: TextView,
        val grpTitle: TextView,
        val grpIcon: ImageView,
        val clockText: TextView,
        val focusLine1: TextView,
        val focusLine2: TextView,
        val timeLabels: List<TextView>,
        val timeMargins: IntArray,
        val rowHeaders: List<GridRowHeader>,
        val cells: List<GridCellHolder>,
        val nowLine: View,
        val nowDot: View,
        val hints: FrameLayout,
        var lastNowX: Int = Int.MIN_VALUE,
        var hintsKey: String = "",
    )

    private var gridPool: GridPool? = null
    private var gridPending = false
    private val gridRenderTask = Runnable {
        gridPending = false
        if (a.zone == "grid") renderGrid()
    }

    private fun ensureGridPool(): GridPool {
        gridPool?.let { return it }
        grid.removeAllViews()
        val newTag = u.newTag().apply { visibility = View.GONE }
        val dayTabs = List(4) { k ->
            GridDayTab(
                text = u.text("", 28, C.T2, 400).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    u.pad(this, 28, 0, 28, 0)
                    isClickable = true
                    setOnClickListener {
                        val now = System.currentTimeMillis()
                        val d = gridDays(now).getOrNull(k) ?: return@setOnClickListener
                        val tod = ft - dayStart(ft)
                        ft = if (d == dayStart(now)) now else d + tod
                        t0 = half(ft) - 30 * MIN
                        gridHead = -1
                        renderGrid()
                    }
                },
                bgSel = u.rect(C.FOCUS_BG, 16, C.ACCENT, 3),
                bgCur = u.rect(C.S2, 16, C.LINE, 1),
            )
        }
        val grpLabel = u.text("Группа", 28, C.T2)
        val grpTitle = u.text("", 28, C.T1, 500)
        val grpIcon = u.icon(R.drawable.ic_chevron_down, 28, C.T2)
        val grpBgSel = u.rect(C.FOCUS_BG, 16, C.ACCENT, 3)
        val grpBox = u.row {
            isClickable = true
            setOnClickListener { gridHead = gridDays(System.currentTimeMillis()).size; gridGroupMenu() }
            u.pad(this, 28, 0, 28, 0)
            addView(grpLabel, u.lin(r = 12))
            addView(grpTitle, u.lin(r = 12))
            addView(grpIcon, u.lin(28, 28))
        }
        val clockText = u.text("", 40, C.T1, 500)
        grid.addView(u.row {
            addView(u.text("Телепрограмма", 44, C.T1, 600))
            addView(newTag, u.lin(l = 12))
            addView(View(a), u.lin(40, 1))
            dayTabs.forEach { addView(it.text, u.lin(WRAP, 64, r = 8)) }
            addView(grpBox, u.lin(WRAP, 64, l = 24))
            addView(View(a), u.lin(0, 1, 1f))
            addView(clockText)
        }, u.fr(MATCH, 64, l = 96, t = 54, r = 96))

        val focusLine1 = u.text("", 28, C.T2)
        val focusLine2 = u.text("", 36, C.T1, 600)
        grid.addView(u.col {
            addView(focusLine1)
            addView(focusLine2, u.lin(t = 4))
        }, u.fr(MATCH, WRAP, l = 96, t = 146, r = 96))

        val body = u.box()
        grid.addView(body, u.fr(MATCH, MATCH, l = 96, t = 262, r = 96, b = 132))

        val timeLabels = List(6) {
            u.text("", 26, C.T3, 500).apply { visibility = View.GONE }.also {
                body.addView(it, u.fr(WRAP, WRAP, l = 380, t = 12))
            }
        }
        val timeMargins = IntArray(6) { Int.MIN_VALUE }

        val rowHeaders = List(6) { r ->
            val y = 56 + r * 106
            val line = View(a).apply { setBackgroundColor(C.LINE); visibility = View.GONE }
            body.addView(line, u.fr(MATCH, 2, t = y))
            val num = u.text("", 28, C.T3).apply { gravity = Gravity.END }
            val logo = u.logoView(72, 54)
            val name = u.text("", 30, C.T1, 500)
            val row = u.row {
                visibility = View.GONE
                u.pad(this, 12, 0, 20, 0)
                addView(num, u.lin(56, WRAP, r = 20))
                addView(logo, u.lin(72, 54, r = 20))
                addView(name, u.lin(0, WRAP, 1f))
            }
            body.addView(row, u.fr(380, 104, t = y + 2))
            val rh = GridRowHeader(line, row, num, logo, name)
            row.isClickable = true
            row.setOnClickListener {
                val idx = rh.boundRow
                val ch = gridList.getOrNull(idx) ?: return@setOnClickListener
                gridRow = idx
                gridHead = -1
                a.tuneTo(ch, gridList, gridGroup)
            }
            row.setOnLongClickListener {
                val idx = rh.boundRow
                val ch = gridList.getOrNull(idx) ?: return@setOnLongClickListener false
                gridRow = idx
                a.toggleFav(ch)
                true
            }
            rh
        }

        // B-15: 6 строк × до 12 ячеек = 72 слота, чтобы плотные короткие передачи не «съедали» пул нижних строк.
        val cells = List(72) {
            val archIcon = u.icon(R.drawable.ic_history, 24, C.T2).apply { visibility = View.GONE }
            val titleText = u.text("", 28, C.T1)
            val row1 = u.row {
                addView(archIcon, u.lin(24, 24, r = 8))
                addView(titleText)
            }
            val timeText = u.text("", 24, C.T3)
            val col = u.col {
                u.pad(this, 20, 14, 20, 0)
                addView(row1)
                addView(timeText)
            }
            val progBar = View(a).apply { visibility = View.GONE }
            val box = u.box {
                visibility = View.GONE
                addView(col, u.fr(MATCH, MATCH))
                addView(progBar, u.fr(1, 4, Gravity.BOTTOM))
            }
            body.addView(box, u.fr(100, 91, l = 380, t = 64))
            val hld = GridCellHolder(
                box = box, row1 = row1, archIcon = archIcon, titleText = titleText, timeText = timeText, progBar = progBar,
                bgSel = u.rect(C.FOCUS_BG, 14, C.ACCENT, 3),
                bgPast = u.rect(C.BG, 14, C.S2, 1),
                bgNow = u.rect(C.S2, 14, C.LINE_CTL, 1),
                bgNorm = u.rect(C.S1, 14, C.LINE, 1),
                bgSelCut = u.rectCut(C.FOCUS_BG, 14, C.ACCENT, 3),
                bgPastCut = u.rectCut(C.BG, 14, C.S2, 1),
                bgNowCut = u.rectCut(C.S2, 14, C.LINE_CTL, 1),
                bgNormCut = u.rectCut(C.S1, 14, C.LINE, 1),
            )
            box.isClickable = true
            box.setOnClickListener {
                val idx = hld.boundRow
                if (idx !in gridList.indices) return@setOnClickListener
                gridRow = idx
                gridHead = -1
                if (hld.boundStart >= 0L) ft = maxOf(hld.boundStart, t0) + MIN
                gridChoose()
            }
            box.setOnLongClickListener {
                val idx = hld.boundRow
                val ch = gridList.getOrNull(idx) ?: return@setOnLongClickListener false
                gridRow = idx
                a.toggleFav(ch)
                true
            }
            hld
        }

        val nowLine = View(a).apply { setBackgroundColor(C.ACCENT); visibility = View.GONE }
        val nowDot = View(a).apply { background = u.rect(C.ACCENT, 8); visibility = View.GONE }
        body.addView(nowLine, u.fr(3, MATCH, l = 380, t = 44))
        body.addView(nowDot, u.fr(15, 15, l = 374, t = 38))

        val hints = u.box()
        grid.addView(hints, u.fr(WRAP, 54, Gravity.BOTTOM, l = 96, b = 54))

        return GridPool(
            newTag = newTag, dayTabs = dayTabs, grpBox = grpBox, grpBgSel = grpBgSel,
            grpLabel = grpLabel, grpTitle = grpTitle, grpIcon = grpIcon, clockText = clockText,
            focusLine1 = focusLine1, focusLine2 = focusLine2, timeLabels = timeLabels, timeMargins = timeMargins,
            rowHeaders = rowHeaders, cells = cells, nowLine = nowLine, nowDot = nowDot, hints = hints,
        ).also { gridPool = it }
    }

    private fun placeGridCell(hld: GridCellHolder, w: Int, left: Int, top: Int) {
        val wPx = u.p(w)
        val lPx = u.p(left)
        val tPx = u.p(top)
        if (hld.lastW != wPx || hld.lastL != lPx || hld.lastT != tPx) {
            val lp = hld.box.layoutParams as FrameLayout.LayoutParams
            lp.width = wPx
            lp.leftMargin = lPx
            lp.topMargin = tPx
            hld.box.layoutParams = lp
            hld.lastW = wPx; hld.lastL = lPx; hld.lastT = tPx
        }
    }

    private fun bindGridCell(
        hld: GridCellHolder,
        sel: Boolean,
        past: Boolean,
        isNow: Boolean,
        arch: Boolean,
        cut: Boolean,
        w: Int,
        left: Int,
        top: Int,
        title: String,
        s: Long,
        e: Long,
        part: Float,
    ) {
        hld.box.visibility = View.VISIBLE
        hld.box.tag = "cell"
        hld.box.background = if (cut) {
            when { sel -> hld.bgSelCut; past -> hld.bgPastCut; isNow -> hld.bgNowCut; else -> hld.bgNormCut }
        } else {
            when { sel -> hld.bgSel; past -> hld.bgPast; isNow -> hld.bgNow; else -> hld.bgNorm }
        }
        hld.box.contentDescription = title
        placeGridCell(hld, w, left, top)
        val main = if (sel) C.T1 else if (past) C.T2 else C.T1
        val second = if (sel) C.T2_FOCUS else C.T3
        when {
            w >= 230 -> {
                hld.row1.visibility = View.VISIBLE
                if (arch) {
                    hld.archIcon.visibility = View.VISIBLE
                    hld.archIcon.setColorFilter(if (sel) C.T2_FOCUS else C.T2)
                } else hld.archIcon.visibility = View.GONE
                hld.titleText.visibility = View.VISIBLE
                if (hld.titleSize != 28) { hld.titleText.setTextSize(TypedValue.COMPLEX_UNIT_PX, 28 * u.scale); hld.titleSize = 28 }
                val txt = (if (cut) "← " else "") + title.ifEmpty { "Без названия" }
                if (hld.titleText.text.toString() != txt) hld.titleText.text = txt
                hld.titleText.setTextColor(main)
                hld.timeText.visibility = View.VISIBLE
                val tm = clock(s) + "–" + clock(e)
                if (hld.timeText.text.toString() != tm) hld.timeText.text = tm
                hld.timeText.setTextColor(second)
            }
            w >= 160 -> {
                hld.row1.visibility = View.VISIBLE
                if (arch) {
                    hld.archIcon.visibility = View.VISIBLE
                    hld.archIcon.setColorFilter(if (sel) C.T2_FOCUS else C.T2)
                } else hld.archIcon.visibility = View.GONE
                hld.titleText.visibility = View.VISIBLE
                if (hld.titleSize != 24) { hld.titleText.setTextSize(TypedValue.COMPLEX_UNIT_PX, 24 * u.scale); hld.titleSize = 24 }
                val txt = "до " + clock(e)
                if (hld.titleText.text.toString() != txt) hld.titleText.text = txt
                hld.titleText.setTextColor(second)
                hld.timeText.visibility = View.GONE
            }
            arch && w >= 44 -> {
                hld.row1.visibility = View.VISIBLE
                hld.archIcon.visibility = View.VISIBLE
                hld.archIcon.setColorFilter(if (sel) C.T2_FOCUS else C.T2)
                hld.titleText.visibility = View.GONE
                hld.timeText.visibility = View.GONE
            }
            else -> {
                hld.row1.visibility = View.GONE
                hld.timeText.visibility = View.GONE
            }
        }
        if (isNow) {
            hld.progBar.visibility = View.VISIBLE
            hld.progBar.setBackgroundColor(C.ACCENT)
            val bwPx = u.p((w * part).toInt().coerceAtLeast(1))
            if (hld.lastBarW != bwPx) {
                (hld.progBar.layoutParams as FrameLayout.LayoutParams).width = bwPx
                hld.progBar.requestLayout()
                hld.lastBarW = bwPx
            }
        } else hld.progBar.visibility = View.GONE
    }

    fun renderGrid() {
        val g = ensureGridPool()
        val now = System.currentTimeMillis()
        val t1 = t0 + span
        val scale = gridW.toFloat() / span
        val days = gridDays(now)
        val curDay = dayStart(ft)

        g.newTag.visibility = if (Repo.prefs.seen("grid")) View.GONE else View.VISIBLE
        for (k in g.dayTabs.indices) {
            val tab = g.dayTabs[k]
            if (k >= days.size) { tab.text.visibility = View.GONE; continue }
            tab.text.visibility = View.VISIBLE
            val d = days[k]
            val sel = gridHead == k
            val lbl = dayTab(d, now)
            if (tab.text.text.toString() != lbl) tab.text.text = lbl
            tab.text.setTextColor(if (sel || d == curDay) C.T1 else C.T2)
            tab.text.typeface = u.font(if (sel) 600 else if (d == curDay) 500 else 400)
            tab.text.background = if (sel) tab.bgSel else if (d == curDay) tab.bgCur else null
        }
        val gsel = gridHead == days.size
        g.grpBox.background = if (gsel) g.grpBgSel else null
        g.grpLabel.setTextColor(if (gsel) C.T2_FOCUS else C.T2)
        val gt = a.menuTitle(gridGroup)
        if (g.grpTitle.text.toString() != gt) g.grpTitle.text = gt
        g.grpTitle.setTextColor(C.T1)
        g.grpIcon.setColorFilter(if (gsel) C.T2_FOCUS else C.T2)
        val clk = clock(now)
        if (g.clockText.text.toString() != clk) g.clockText.text = clk

        val fch = gridList.getOrNull(gridRow)
        val fe = fch?.let { a.epg.forChannel(it) }
        val fp = fch?.let { gridProg(it) } ?: -1
        val line1 = if (fch == null) "" else "${fch.number} · ${fch.name}" + if (fp >= 0) " · ${clock(fe!!.starts[fp])}–${clock(fe.stops[fp])} · " +
            gridStatus(fe.starts[fp], fe.stops[fp], fch.hasArchive && fe.starts[fp] >= now - fch.catchupDays * DAY, now) else ""
        val line2 = if (fp >= 0) fe!!.titles[fp].ifEmpty { "Без названия" } else if (fch != null) "Нет телепрограммы" else ""
        if (g.focusLine1.text.toString() != line1) g.focusLine1.text = line1
        if (g.focusLine2.text.toString() != line2) g.focusLine2.text = line2

        var t = t0
        var ti = 0
        while (t < t1 && ti < g.timeLabels.size) {
            val tv = g.timeLabels[ti]
            tv.visibility = View.VISIBLE
            val lbl = clock(t)
            if (tv.text.toString() != lbl) tv.text = lbl
            val lPx = u.p(380 + ((t - t0) * scale).toInt())
            if (g.timeMargins[ti] != lPx) {
                (tv.layoutParams as FrameLayout.LayoutParams).leftMargin = lPx
                tv.requestLayout()
                g.timeMargins[ti] = lPx
            }
            t += 30 * MIN; ti++
        }
        while (ti < g.timeLabels.size) { g.timeLabels[ti].visibility = View.GONE; ti++ }

        val n = gridList.size
        val rows = 6
        val top = (gridRow - rows + 1).coerceAtLeast(0).let { s -> minOf(s, gridRow) }.coerceIn(0, (n - rows).coerceAtLeast(0))
        var cells = 0
        val countRows = minOf(rows, (n - top).coerceAtLeast(0))
        for (r in 0 until rows) {
            val rh = g.rowHeaders[r]
            if (r >= countRows) {
                rh.boundRow = -1
                rh.line.visibility = View.GONE
                rh.row.visibility = View.GONE
                continue
            }
            val i = top + r
            val c = gridList[i]
            val y = 56 + r * 106
            rh.boundRow = i
            rh.line.visibility = View.VISIBLE
            rh.row.visibility = View.VISIBLE
            if (rh.num.text.toString() != c.numStr) rh.num.text = c.numStr
            u.bindLogo(rh.logo, c, 72, 54, 10)
            if (rh.name.text.toString() != c.name) rh.name.text = c.name
            rh.name.setTextColor(if (a.cur?.key == c.key) C.ACCENT else C.T1)

            val e = a.epg.forChannel(c)
            val sel = if (i == gridRow && gridHead < 0) gridProg(c) else -1
            var drawn = 0
            if (e != null) {
                var k = e.firstEndingAfter(t0)
                while (k < e.size && e.starts[k] < t1 && drawn < 12 && cells < g.cells.size) {
                    val s = maxOf(e.starts[k], t0)
                    val en = minOf(e.stops[k], t1)
                    val w = ((en - s) * scale).toInt() - 8
                    if (w >= 4) {
                        val past = e.stops[k] <= now
                        val isNow = e.starts[k] <= now && e.stops[k] > now
                        val arch = past && c.hasArchive && e.starts[k] >= now - c.catchupDays * DAY
                        val cellHld = g.cells[cells]
                        cellHld.boundRow = i
                        cellHld.boundStart = e.starts[k]
                        bindGridCell(
                            hld = cellHld, sel = k == sel, past = past, isNow = isNow, arch = arch, cut = e.starts[k] < t0,
                            w = w, left = 380 + ((s - t0) * scale).toInt(), top = y + 8,
                            title = e.titles[k], s = e.starts[k], e = e.stops[k],
                            part = if (isNow) (now - s).toFloat() / (en - s) else 0f,
                        )
                        drawn++; cells++
                    }
                    k++
                }
            }
            if (drawn == 0 && cells < g.cells.size) {
                val hld = g.cells[cells++]
                val isSel = i == gridRow && gridHead < 0
                hld.boundRow = i
                hld.boundStart = -1L
                hld.box.visibility = View.VISIBLE
                hld.box.tag = "cell"
                hld.box.background = if (isSel) hld.bgSel else hld.bgPast
                hld.box.contentDescription = "Нет телепрограммы"
                placeGridCell(hld, gridW - 8, 380, y + 8)
                hld.row1.visibility = View.VISIBLE
                hld.archIcon.visibility = View.GONE
                hld.titleText.visibility = View.VISIBLE
                if (hld.titleSize != 28) { hld.titleText.setTextSize(TypedValue.COMPLEX_UNIT_PX, 28 * u.scale); hld.titleSize = 28 }
                val noEpg = "Нет телепрограммы — канал можно смотреть, расписания нет"
                if (hld.titleText.text.toString() != noEpg) hld.titleText.text = noEpg
                hld.titleText.setTextColor(if (isSel) C.T1 else C.T3)
                hld.timeText.visibility = View.GONE
                hld.progBar.visibility = View.GONE
            }
        }
        for (uIdx in cells until g.cells.size) {
            val hld = g.cells[uIdx]
            hld.boundRow = -1
            hld.boundStart = -1L
            hld.box.visibility = View.GONE
            hld.box.tag = null
        }

        if (now in t0 until t1) {
            val x = 380 + ((now - t0) * scale).toInt()
            g.nowLine.visibility = View.VISIBLE
            g.nowDot.visibility = View.VISIBLE
            if (g.lastNowX != x) {
                (g.nowLine.layoutParams as FrameLayout.LayoutParams).leftMargin = u.p(x)
                (g.nowDot.layoutParams as FrameLayout.LayoutParams).leftMargin = u.p(x - 6)
                g.nowLine.requestLayout()
                g.nowDot.requestLayout()
                g.lastNowX = x
            }
        } else {
            g.nowLine.visibility = View.GONE
            g.nowDot.visibility = View.GONE
        }

        val fw = favWord(gridList.getOrNull(gridRow))
        if (g.hintsKey != fw || g.hints.childCount == 0) {
            g.hintsKey = fw
            setHints(g.hints, "ud" to "Каналы", "lr" to "Время", "ok" to "Включить канал", "hold" to fw, "CH±" to "Страница", "back" to "Закрыть")
        }
    }

    private fun gridMove(dir: Int) {
        val ch = gridList.getOrNull(gridRow) ?: return
        val e = a.epg.forChannel(ch)
        val p = gridProg(ch)
        val now = System.currentTimeMillis()
        val minT = dayStart(now) - 14 * DAY
        val maxT = dayStart(now) + 3 * DAY
        if (e == null || p < 0) {
            val nt = t0 + dir * 30 * MIN
            if (nt < minT || nt > maxT) return
            t0 = nt; ft += dir * 30 * MIN
            return
        }
        val q = p + dir
        if (q < 0 || q >= e.size) return
        if (dir > 0) while (e.starts[q] >= t0 + span - 30 * MIN) t0 += 60 * MIN
        else if (e.starts[q] < t0) t0 = half(maxOf(e.starts[q], e.stops[q] - 90 * MIN))
        ft = maxOf(e.starts[q], t0) + MIN
    }

    fun gridChoose() {
        val ch = gridList.getOrNull(gridRow) ?: return
        val e = a.epg.forChannel(ch)
        val p = gridProg(ch)
        val now = System.currentTimeMillis()
        if (e != null && p >= 0 && e.stops[p] <= now && ch.hasArchive && e.starts[p] >= now - ch.catchupDays * DAY) {
            closeLayers()
            a.play(ch, e[p])
        } else a.tuneTo(ch, gridList, gridGroup)
    }

    private fun gridGroupMenu() {
        val items = arrayListOf(PopItem("Все каналы", if (gridGroup == "all") R.drawable.ic_check else 0) { gridSetGroup("all") })
        a.menu.filter { it.id.startsWith("g:") }.take(8).forEach { m ->
            items += PopItem(m.title, if (gridGroup == m.id) R.drawable.ic_check else 0, sub = m.list.size.toString()) { gridSetGroup(m.id) }
        }
        a.openPop("Группа", items, 1160, 126, 0)
    }

    private fun gridSetGroup(id: String) {
        val keep = gridList.getOrNull(gridRow)
        gridGroup = id
        gridList = a.listOf(id) ?: a.playlist.channels
        gridRow = gridList.indexOfFirst { it.key == keep?.key }.coerceAtLeast(0)
        gridHead = -1
        renderGrid()
    }

    fun keyGrid(key: Key) {
        val n = gridList.size
        val now = System.currentTimeMillis()
        val tabs = gridDays(now).size
        if (gridHead >= 0) {
            when (key) {
                Key.LEFT -> gridHead = (gridHead - 1).coerceAtLeast(0)
                Key.RIGHT -> gridHead = (gridHead + 1).coerceAtMost(tabs)
                Key.DOWN -> gridHead = -1
                Key.OK -> {
                    if (gridHead == tabs) { gridGroupMenu(); return }
                    val d = gridDays(now)[gridHead]
                    val tod = ft - dayStart(ft)
                    ft = if (d == dayStart(now)) now else d + tod
                    t0 = half(ft) - 30 * MIN
                    gridHead = -1
                }
                else -> return
            }
            renderGrid()
            return
        }
        when (key) {
            Key.UP -> if (gridRow > 0) gridRow-- else gridHead = gridDays(now).indexOf(dayStart(ft)).coerceAtLeast(0)
            Key.DOWN -> if (gridRow < n - 1) gridRow++ else return
            Key.CH_UP -> gridRow = (gridRow - 6).coerceAtLeast(0)
            Key.CH_DOWN -> gridRow = (gridRow + 6).coerceAtMost(n - 1)
            Key.LEFT -> gridMove(-1)
            Key.RIGHT -> gridMove(1)
            else -> return
        }
        if (!gridPending) {
            gridPending = true
            grid.postOnAnimation(gridRenderTask)
        }
    }

    // ================================================================ поиск (SPEC 3.5): поле + экранная клавиатура

    private var searchBack = "play"

    /** Клавиша экранной клавиатуры: t — надпись, w — ширина в клавишах, act — действие. */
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
        searchHead = u.text("", 28, C.T2)
        search.addView(u.row {
            addView(u.text("Поиск", 44, C.T1, 600))
            addView(View(a), u.lin(0, 1, 1f))
            addView(searchHead)
        }, u.fr(MATCH, 64, l = 96, t = 54, r = 96))
        searchText = u.text("", 40, C.T1, 500).apply { ellipsize = android.text.TextUtils.TruncateAt.START }
        search.addView(u.row {
            background = u.rect(C.S2, 16, C.LINE_CTL, 2)
            u.pad(this, 28, 0, 28, 0)
            addView(u.icon(R.drawable.ic_search, 40, C.T2), u.lin(40, 40, r = 20))
            addView(searchText, u.lin(WRAP, WRAP).apply { width = WRAP })
            addView(View(a).apply { setBackgroundColor(C.ACCENT) }, u.lin(4, 44, l = 4))
        }, u.fr(640, 96, l = 96, t = 150))
        kb = u.col()
        search.addView(kb, u.fr(648, WRAP, l = 92, t = 266))
        search.addView(u.text("Цифры — поиск по номеру канала. Пульт с цифрами тоже работает.", 24, C.T3, lines = 3, lineHeight = 32), u.fr(640, WRAP, l = 96, t = 850))
        results = u.col()
        search.addView(results, u.fr(MATCH, MATCH, l = 820, t = 150, r = 96, b = 132))
        searchHints = u.box()
        search.addView(searchHints, u.fr(MATCH, 54, Gravity.BOTTOM, l = 96, r = 96, b = 54))
        a.root.addView(search, u.fr(MATCH, MATCH))
    }

    fun openSearch() {
        if (a.playlist.channels.isEmpty()) return
        val back = if (guideShown()) "groups" else "play"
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
        a.query = ""; a.runSearch() // истории запросов нет; отменяет отложенный поиск
        a.zone = "play"
        if (searchBack == "groups") { openGuide("groups"); a.gi = 0; renderGuide() } else showInfo()
    }

    /** Дописывает символы в строку поиска (клавиша экранной клавиатуры, цифра пульта, буква с клавиатуры). */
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

    /** OK на экранной клавиатуре. */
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
                        val bgSel = u.rect(C.FOCUS_BG, 14, C.ACCENT, 3)
                        val bgNorm = u.rect(C.S2, 14, C.LINE, 1)
                        var iconV: ImageView? = null
                        var textV: TextView? = null
                        val box = u.box {
                            background = bgNorm
                            if (k.icon != 0) {
                                iconV = u.icon(k.icon, 36, C.T2)
                                addView(iconV, u.fr(36, 36, Gravity.CENTER))
                            } else {
                                textV = u.text(k.t, if (k.sv) 26 else 32, if (k.sv) C.T2 else C.T1, 500).apply { gravity = Gravity.CENTER }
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
        hld.icon?.setColorFilter(if (sel) C.T1 else C.T2)
        hld.text?.setTextColor(if (sel) C.T1 else if (hld.sv) C.T2 else C.T1)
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
                // остаёмся в той же колонке: ищем клавишу, которая накрывает ту же позицию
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
            setSpan(ForegroundColorSpan(if (sel) C.ACCENT else C.T1), at, at + q.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    private fun resultRow(f: Found, sel: Boolean): View {
        val now = System.currentTimeMillis()
        if (f.type == "ch") {
            val q = a.query.trim()
            val num = q.isNotEmpty() && q.all { it.isDigit() } && f.ch!!.numStr.startsWith(q)
            return chRow(f.ch!!, sel, digits = if (num) q.length else 0, name = if (num) f.ch.name else hl(f.ch.name, sel), bar = false)
        }
        return u.row {
            background = if (sel) u.rect(C.FOCUS_BG, 16, C.ACCENT, 3) else null
            u.pad(this, 24, 0, 28, 0)
            if (f.type == "prog") addView(u.text(clock(f.start), 30, if (sel) C.T2_FOCUS else C.T2), u.lin(96, WRAP, r = 24))
            else addView(u.box { addView(u.icon(if (f.type == "group") R.drawable.ic_folder else R.drawable.ic_list, 36, if (sel) C.ACCENT else C.T2), u.fr(36, 36)) }, u.lin(96, 36, r = 24))
            val sub = when (f.type) {
                "prog" -> f.ch!!.name + " · " + when {
                    f.start <= now && f.stop > now -> "идёт сейчас, до " + clock(f.stop)
                    f.rec -> (when (dayDiff(f.start, now)) { 0 -> "сегодня"; -1 -> "вчера"; else -> dateText(f.start) }) + " · запись есть"
                    else -> when (dayDiff(f.start, now)) { 0 -> "сегодня"; 1 -> "завтра"; else -> dateText(f.start) }
                }
                "group" -> chCount(a.menu.firstOrNull { it.id == f.id }?.list?.size ?: 0)
                else -> Repo.playlists.value.firstOrNull { it.id == f.id }?.let { if (it.id == Repo.activeId) "Активный" else if (it.count > 0) chCount(it.count) else "" }.orEmpty()
            }
            addView(u.col {
                addView(u.text(hl(f.title.ifEmpty { "Без названия" }, sel), 30, C.T1, if (sel) 600 else 400, lineHeight = 44))
                addView(u.text(sub, 28, if (sel) C.T2_FOCUS else C.T2))
            }, u.lin(0, WRAP, 1f))
            if (f.type == "prog" && f.start <= now && f.stop > now) addView(live(sel), u.lin(l = 24))
            else if (f.rec) addView(u.icon(R.drawable.ic_history, 36, if (sel) C.T2_FOCUS else C.T2), u.lin(36, 36, l = 24))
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
                // Окно результатов: строка в фокусе всегда видна
                val budget = 798 - 16
                var skip = 0
                if (focus) {
                    var used = 0
                    for (s in a.foundSections) { used += 64; for (i in s.from until s.from + s.count) { used += 106; if (i == a.fi && used > budget) skip = used - budget } }
                }
                var y = 0
                for (s in a.foundSections) {
                    y += 64
                    if (y > skip) results.addView(u.row(Gravity.BOTTOM) {
                        u.pad(this, 24, 16, 24, 0)
                        addView(u.text(s.name, 28, C.T1, 600), u.lin(r = 16))
                        addView(u.text(if (s.status.isNotEmpty()) "" else (if (s.note.isNotEmpty()) s.note + if (s.count > 0) " · " else " · не найдено" else "") +
                            if (s.count > 0) s.count.toString() else if (s.note.isEmpty()) "не найдено" else "", 28, C.T3))
                        if (s.isNew.isNotEmpty() && s.count > 0) newTagIf(s.isNew)?.let { addView(it, u.lin(l = 10)) }
                    }, u.lin(MATCH, 64))
                    if (s.status.isNotEmpty() && y > skip) results.addView(u.row { addView(spinner(32, 4), u.lin(32, 32, r = 16)); addView(u.text(s.status, 28, C.T2)) }, u.lin(l = 24, t = 8))
                    for (i in s.from until s.from + s.count) {
                        y += 106
                        if (y > skip) {
                            results.addView(resultRow(a.found[i], focus && i == a.fi).apply {
                                isClickable = true
                                setOnClickListener {
                                    a.zone = "results"
                                    a.fi = i
                                    a.found.getOrNull(i)?.let { f -> a.resultChoose(f) }
                                }
                                setOnLongClickListener {
                                    a.found.getOrNull(i)?.ch?.let { c -> a.fi = i; a.toggleFav(c); true } ?: false
                                }
                            }, u.lin(MATCH, 104, b = 2))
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
            if (!focus) setHints(searchHints, "ok" to "Ввести букву", "r" to if (a.found.isNotEmpty()) "К результатам" else "", "0–9" to "Цифры", "back" to "Закрыть")
            else setHints(searchHints, "ok" to if (f?.rec == true) "Смотреть запись" else "Смотреть", "hold" to favWord(f?.ch),
                "l" to "К клавиатуре", "back" to "К клавиатуре")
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
        grid.removeCallbacks(gridRenderTask)
        gridPending = false
        grid.visibility = View.GONE; guide.visibility = View.GONE; search.visibility = View.GONE
        a.closePop()
        hideInfo()
        a.zone = "play"
    }

    fun renderZone() {
        when (a.zone) {
            "groups", "channels", "epg", "date", "head" -> renderGuide()
            "grid" -> renderGrid()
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
            if (a.zone == "grid") renderGrid()
        }
    }
}

/** Номер канала как есть: «5», «1465» — без ведущих нулей. */
@Suppress("UnusedReceiverParameter")
fun MainActivity.numText(n: Int): String = n.toString()
