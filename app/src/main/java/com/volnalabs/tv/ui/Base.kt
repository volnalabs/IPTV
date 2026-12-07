package com.volnalabs.tv.ui

import android.app.Activity
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.volnalabs.tv.R

/** Кнопки пульта в виде, удобном для логики экранов. */
enum class Key { UP, DOWN, LEFT, RIGHT, OK, BACK, CH_UP, CH_DOWN, RED, GREEN, YELLOW, BLUE, GUIDE, INFO, SEARCH, LAST, LIST, PLAY_PAUSE, PLAY, PAUSE, REW, FF, MENU, VOL_UP, VOL_DOWN, MUTE, DEL, DIGIT, AUDIO_TRACK, CAPTIONS, ZOOM, OTHER }

class DialogButton(val title: String, val danger: Boolean = false, val primary: Boolean = false, val icon: Int = 0, val action: () -> Unit)
class PopItem(val title: String = "", val icon: Int = 0, val key: String = "", val sub: String = "", val danger: Boolean = false, val off: Boolean = false,
    val sep: Boolean = false, val toggle: Boolean? = null, val keep: Boolean = false, val action: () -> Unit = {})
class ToastAction(val label: String, val run: () -> Unit, val expire: () -> Unit = {})

/**
 * Общая основа ТВ-экранов: корневой слой 1920×1080, масштаб, тосты, диалоги, всплывающее меню, подсказки кнопок.
 * Фокус ведётся самим экраном (одна зона — один выбранный элемент), а не системой: так переходы
 * предсказуемы на всех ТВ-приставках, а «Назад» всегда снимает ровно один слой.
 */
abstract class BaseActivity : Activity() {
    protected val handler = Handler(Looper.getMainLooper())
    lateinit var ui: Ui
    lateinit var root: FrameLayout

    private lateinit var popLayer: FrameLayout
    private lateinit var dialogLayer: FrameLayout
    private lateinit var toastLayer: FrameLayout

    /** Строит корневой слой: единица макета — px холста 1920×1080. */
    protected fun setupRoot(background: Int) {
        val dm = resources.displayMetrics
        ui = Ui(this, minOf(dm.widthPixels / 1920f, dm.heightPixels / 1080f))
        // Корень держит фокус сам: экраны ведут выбор без системного фокуса
        root = FrameLayout(this).apply { setBackgroundColor(background); isFocusable = true; isFocusableInTouchMode = true }
        setContentView(root)
        root.requestFocus()
    }

    /** Слои поверх содержимого экрана добавляются последними, чтобы быть выше остальных. */
    protected fun setupOverlays() {
        popLayer = ui.box { visibility = View.GONE }
        dialogLayer = ui.box { visibility = View.GONE; setBackgroundColor(C.SCRIM); isClickable = true }
        toastLayer = ui.box { visibility = View.GONE }
        root.addView(popLayer, ui.fr(MATCH, MATCH))
        root.addView(dialogLayer, ui.fr(MATCH, MATCH))
        root.addView(toastLayer, ui.fr(MATCH, MATCH))
        popLayer.setOnClickListener { closePop() }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    // ---------- тосты ----------
    private var toastAction: ToastAction? = null
    private val hideToastTask = Runnable { hideToast() }
    /** Где показывать тост: в плеере — вверху (не перекрывает инфо), в остальных слоях — над подсказками. */
    protected open val toastOnTop: Boolean get() = false

    /** Уведомление на 3 с; с действием («Вернуть») — 6 с. Новое заменяет старое. kind: ok, err, warn, fav, wait. */
    fun toast(text: String, kind: String = "", action: ToastAction? = null, ms: Long = 0) {
        toastAction?.expire?.invoke()
        toastAction = action
        val icon = when (kind) { "ok" -> R.drawable.ic_check to C.SUCCESS; "err" -> R.drawable.ic_alert to C.ERROR; "warn" -> R.drawable.ic_warning to C.WARNING
            "fav" -> R.drawable.ic_star_filled to C.ACCENT; else -> null }
        val u = ui
        val box = u.row {
            background = u.rect(C.S2, 999, C.LINE_CTL, 2)
            u.pad(this, 36, 16, 36, 16)
            minimumHeight = u.p(76)
            if (icon != null) addView(u.icon(icon.first, 34, icon.second), u.lin(34, 34, r = 16))
            addView(u.text(text + if (action != null) " · OK — " + action.label.lowercase() else "", 28, C.T1, 500, lines = 3, lineHeight = 38), u.lin(WRAP, WRAP, 1f))
        }
        toastLayer.removeAllViews()
        val top = toastOnTop
        toastLayer.addView(box, FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER_HORIZONTAL or if (top) Gravity.TOP else Gravity.BOTTOM).apply {
            topMargin = u.p(64); bottomMargin = u.p(144); leftMargin = u.p(360); rightMargin = u.p(360)
        })
        toastLayer.contentDescription = text
        toastLayer.visibility = View.VISIBLE
        handler.removeCallbacks(hideToastTask)
        handler.postDelayed(hideToastTask, if (ms > 0) ms else if (action != null) 6000 else 3000)
    }

    fun hideToast() {
        handler.removeCallbacks(hideToastTask)
        toastLayer.visibility = View.GONE
        val a = toastAction
        toastAction = null
        a?.expire?.invoke()
    }

    val toastText: String get() = if (toastLayer.visibility == View.VISIBLE) toastLayer.contentDescription?.toString().orEmpty() else ""

    /** OK при тосте с действием выполняет это действие («Вернуть»). */
    protected fun toastAct(): Boolean {
        val a = toastAction ?: return false
        toastAction = null
        handler.removeCallbacks(hideToastTask)
        toastLayer.visibility = View.GONE
        a.run()
        return true
    }

    // ---------- диалог ----------
    private var dialogButtons: List<DialogButton> = emptyList()
    private var dialogIndex = 0
    private var dialogBack: (() -> Unit)? = null
    private var dialogRow: LinearLayout? = null
    var dialogBusy = false
    val dialogOpen: Boolean get() = dialogLayer.visibility == View.VISIBLE
    var dialogProgress: View? = null
        private set

    /** Диалог: фокус заперт на кнопках, «Назад» = отмена. Свой вид вместо системного AlertDialog. */
    fun openDialog(title: String, text: String, buttons: List<DialogButton>, focus: Int = 0, progress: Float = -1f, onBack: (() -> Unit)? = null) {
        val u = ui
        dialogButtons = buttons; dialogIndex = focus; dialogBack = onBack; dialogBusy = false
        val row = u.row()
        dialogRow = row
        val box = u.col {
            background = u.rect(C.S2, 24, C.LINE, 2)
            isClickable = true
            u.pad(this, 48, 44, 48, 44)
            addView(u.text(title, 42, C.T1, 600, lines = 3, lineHeight = 50), u.lin(MATCH, WRAP, b = 16))
            addView(u.text(text, 28, C.T2, lines = 8, lineHeight = 38), u.lin(MATCH, WRAP))
            if (progress >= 0) addView(u.bar(progress, C.TRACK, C.ACCENT, 6).also { dialogProgress = it }, u.lin(MATCH, 6, t = 28))
            addView(row, u.lin(MATCH, WRAP, t = 36))
        }
        dialogLayer.removeAllViews()
        dialogLayer.addView(box, FrameLayout.LayoutParams(u.p(960), WRAP, Gravity.CENTER))
        dialogLayer.visibility = View.VISIBLE
        renderDialog()
    }

    private fun renderDialog() {
        val row = dialogRow ?: return
        row.removeAllViews()
        dialogButtons.forEachIndexed { i, b ->
            row.addView(button(b.title, b.icon, i == dialogIndex, b.danger, primary = b.primary).apply { setOnClickListener { if (!dialogBusy) b.action() } },
                ui.lin(WRAP, 64, r = 16))
        }
    }

    fun closeDialog() {
        dialogLayer.visibility = View.GONE
        dialogProgress = null
        onLayerClosed()
    }

    /** Кнопка: фокус — #242836 + рамка 3px #FF6A4D + #F5F7FA; главная кнопка в фокусе — #FF6A4D + #FFFFFF. */
    fun button(title: String, icon: Int = 0, focused: Boolean = false, danger: Boolean = false, off: Boolean = false, spin: Boolean = false, primary: Boolean = false): LinearLayout {
        val u = ui
        val color = when {
            off -> C.TD
            danger -> if (focused) C.WHITE else C.ERROR
            primary && focused -> C.WHITE
            focused -> C.T1
            else -> C.T1
        }
        val iconColor = when {
            off -> C.TD
            danger -> if (focused) C.ERROR_FOCUS else C.ERROR
            primary && focused -> C.WHITE
            focused -> C.T1
            else -> C.T2
        }
        return u.row(Gravity.CENTER) {
            background = when {
                off -> u.rect(0, 16, C.LINE, 1)
                danger && focused -> u.rect(C.DANGER_FOCUS_BG, 16, C.ERROR, 3)
                primary && focused -> u.rect(C.ACCENT, 16, C.ACCENT_BORDER, 2)
                focused -> u.rect(C.FOCUS_BG, 16, C.ACCENT, 3)
                primary -> u.rect(C.S3, 16, C.ACCENT_SOFT, 2)
                else -> u.rect(C.S3, 16, C.LINE, 1)
            }
            u.pad(this, 32, 0, 32, 0)
            if (spin) addView(Spinner(ctx = context, stroke = u.p(4).toFloat()), u.lin(34, 34, r = 16))
            else if (icon != 0) addView(u.icon(icon, 34, iconColor), u.lin(34, 34, r = 16))
            addView(u.text(title, 28, color, if (focused || primary) 600 else 500))
            contentDescription = title
        }
    }

    // ---------- всплывающее меню: плейлисты, действия с каналом, удержание OK в настройках ----------
    private var popItems: List<PopItem> = emptyList()
    private var popIndex = 0
    private var popBox: LinearLayout? = null
    private var popTitle = ""
    val popOpen: Boolean get() = popLayer.visibility == View.VISIBLE

    /** Меню в точке (x, y) холста. Фокус при открытии — на пункте [focus]. */
    fun openPop(title: String, items: List<PopItem>, x: Int, y: Int, focus: Int = 0) {
        val u = ui
        popItems = items; popTitle = title
        popIndex = focus
        while (popIndex < items.size - 1 && (items[popIndex].sep || items[popIndex].off)) popIndex++
        val box = u.col { background = u.rect(C.S2, 22, C.LINE_CTL, 2); isClickable = true; u.pad(this, 14, 14, 14, 14) }
        popBox = box
        popLayer.removeAllViews()
        popLayer.addView(box, FrameLayout.LayoutParams(WRAP, WRAP).apply { leftMargin = u.p(x); topMargin = u.p(y) })
        popLayer.visibility = View.VISIBLE
        renderPop()
    }

    private fun renderPop() {
        val box = popBox ?: return
        val u = ui
        box.removeAllViews()
        box.minimumWidth = u.p(520)
        if (popTitle.isNotEmpty()) box.addView(u.text(popTitle, 24, C.T3, 500).apply { u.pad(this, 22, 10, 22, 10) })
        popItems.forEachIndexed { i, it ->
            if (it.sep) { box.addView(View(this).apply { setBackgroundColor(C.LINE) }, u.lin(MATCH, 1, l = 14, t = 8, r = 14, b = 8)); return@forEachIndexed }
            val sel = i == popIndex
            val main = if (it.off) C.TD else if (it.danger) (if (sel) C.WHITE else C.ERROR) else if (sel) C.T1 else C.T1
            val second = if (it.off) C.TD else if (it.danger) (if (sel) C.ERROR_FOCUS else C.ERROR) else if (sel) C.T2_FOCUS else C.T2
            box.addView(u.row {
                if (sel) background = if (it.danger) u.rect(C.DANGER_FOCUS_BG, 14, C.ERROR, 3) else u.rect(C.FOCUS_BG, 14, C.ACCENT, 3)
                u.pad(this, 22, 0, 22, 0)
                addView(if (it.icon != 0) u.icon(it.icon, 34, if (sel && !it.danger) C.ACCENT else second) else View(context), u.lin(34, 34, r = 20))
                addView(u.text(it.title, 28, main, if (sel) 600 else 400), u.lin(0, WRAP, 1f))
                if (it.sub.isNotEmpty()) addView(u.text(it.sub, 24, if (sel) C.T2_FOCUS else C.T3), u.lin(l = 16))
                if (it.toggle != null) addView(u.switch(it.toggle, sel, 72), u.lin(72, 40, l = 16))
                if (it.key.isNotEmpty()) addView(u.text(it.key, 22, second), u.lin(l = 32))
                contentDescription = it.title
                setOnClickListener { _ -> if (!it.off) { popIndex = i; popChoose() } }
            }, u.lin(MATCH, 70, b = 4))
        }
    }

    fun closePop() {
        if (!popOpen) return
        popLayer.visibility = View.GONE
        onLayerClosed()
    }

    private fun popChoose() {
        val it = popItems.getOrNull(popIndex) ?: return
        if (it.sep || it.off) return
        if (it.keep) { it.action(); return }
        popLayer.visibility = View.GONE
        it.action()
        if (!popOpen && !dialogOpen) onLayerClosed()
    }

    val popTitles: List<String> get() = if (popOpen) popItems.filter { !it.sep }.map { it.title } else emptyList()

    /** Меню или диалог закрылись: экран возвращает фокус на элемент, который их открыл. */
    protected open fun onLayerClosed() {}

    // ---------- подсказки кнопок ----------
    /** Подсказка «кнопка — что она делает». k: ok, hold, back, l, r, u, d, lr, ud или текст кнопки («0–9», «CH±»). */
    fun hint(k: String, label: String, onVideo: Boolean = false): LinearLayout {
        val u = ui
        val capBg = if (onVideo) C.KEY_ON_VIDEO else C.S3
        fun arrow(res: Int) = u.icon(res, 26, C.T1)
        fun cap(build: LinearLayout.() -> Unit, wide: Int = 0) = u.row(Gravity.CENTER) { background = u.rect(capBg, 22, C.LINE_CTL, 1); minimumWidth = u.p(44); u.pad(this, wide, 0, wide, 0); build() }
        fun label(s: String) = u.text(s, 19, C.T1, 700).apply { letterSpacing = 0.02f }
        val arrows = mapOf("l" to R.drawable.ic_chevron_left, "r" to R.drawable.ic_chevron_right, "u" to R.drawable.ic_chevron_up, "d" to R.drawable.ic_chevron_down)
        return u.row {
            when {
                k == "hold" -> {
                    addView(u.text("удерж.", 22, C.T3), u.lin(r = 10))
                    addView(u.box { background = u.rect(0, 27, C.T3, 2); addView(cap({ addView(label("OK")) }), u.fr(44, 44, Gravity.CENTER)) }, u.lin(54, 54, r = 14))
                }
                k == "ok" -> addView(cap({ addView(label("OK")) }), u.lin(44, 44, r = 14))
                k == "back" -> addView(cap({ addView(label("Назад")) }, 16), u.lin(WRAP, 44, r = 14))
                arrows[k] != null -> addView(cap({ addView(arrow(arrows.getValue(k)), u.lin(26, 26)) }), u.lin(44, 44, r = 14))
                k == "lr" -> addView(cap({ addView(arrow(R.drawable.ic_chevron_left), u.lin(26, 26)); addView(arrow(R.drawable.ic_chevron_right), u.lin(26, 26)) }, 10), u.lin(WRAP, 44, r = 14))
                k == "ud" -> addView(cap({ addView(arrow(R.drawable.ic_chevron_up), u.lin(26, 26)); addView(arrow(R.drawable.ic_chevron_down), u.lin(26, 26)) }, 10), u.lin(WRAP, 44, r = 14))
                else -> addView(cap({ addView(label(k)) }, 16), u.lin(WRAP, 44, r = 14))
            }
            addView(u.text(label, 24, C.T2))
            contentDescription = label
        }
    }

    /** Строка подсказок: пары «кнопка — подпись». Пустая подпись пропускается (действие сейчас недоступно). */
    fun hints(vararg items: Pair<String, String>, onVideo: Boolean = false): LinearLayout = ui.row {
        var first = true
        for ((k, label) in items) {
            if (label.isEmpty()) continue
            addView(hint(k, label, onVideo), ui.lin(WRAP, 54, l = if (first) 0 else 52))
            first = false
        }
    }

    fun hintTexts(v: View?): List<String> = (v as? LinearLayout)?.let { row -> (0 until row.childCount).map { row.getChildAt(it).contentDescription?.toString().orEmpty() } } ?: emptyList()

    // ---------- кнопки пульта ----------
    private var okDown = false
    private var okHeld = false
    private val holdTask = Runnable { okHeld = true; if (!onHoldOk()) onOk() }

    private fun map(code: Int): Key = when (code) {
        KeyEvent.KEYCODE_DPAD_UP -> Key.UP; KeyEvent.KEYCODE_DPAD_DOWN -> Key.DOWN; KeyEvent.KEYCODE_DPAD_LEFT -> Key.LEFT; KeyEvent.KEYCODE_DPAD_RIGHT -> Key.RIGHT
        KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_BUTTON_A -> Key.OK
        KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE, KeyEvent.KEYCODE_BUTTON_B -> Key.BACK
        KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_PAGE_UP -> Key.CH_UP; KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_PAGE_DOWN -> Key.CH_DOWN
        KeyEvent.KEYCODE_PROG_RED -> Key.RED; KeyEvent.KEYCODE_PROG_GREEN -> Key.GREEN; KeyEvent.KEYCODE_PROG_YELLOW -> Key.YELLOW; KeyEvent.KEYCODE_PROG_BLUE -> Key.BLUE
        KeyEvent.KEYCODE_GUIDE -> Key.GUIDE; KeyEvent.KEYCODE_INFO -> Key.INFO; KeyEvent.KEYCODE_SEARCH -> Key.SEARCH; KeyEvent.KEYCODE_LAST_CHANNEL -> Key.LAST
        KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> Key.PLAY_PAUSE; KeyEvent.KEYCODE_MEDIA_PLAY -> Key.PLAY; KeyEvent.KEYCODE_MEDIA_PAUSE -> Key.PAUSE
        KeyEvent.KEYCODE_MEDIA_REWIND -> Key.REW; KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> Key.FF
        KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_SETTINGS -> Key.MENU
        // CH LIST: у пультов Android TV своей кнопки «Список каналов» нет; ближайшая — «Содержание»
        KeyEvent.KEYCODE_TV_CONTENTS_MENU -> Key.LIST
        KeyEvent.KEYCODE_VOLUME_UP -> Key.VOL_UP; KeyEvent.KEYCODE_VOLUME_DOWN -> Key.VOL_DOWN; KeyEvent.KEYCODE_VOLUME_MUTE, KeyEvent.KEYCODE_MUTE -> Key.MUTE
        KeyEvent.KEYCODE_DEL, KeyEvent.KEYCODE_FORWARD_DEL -> Key.DEL
        KeyEvent.KEYCODE_MEDIA_AUDIO_TRACK -> Key.AUDIO_TRACK
        KeyEvent.KEYCODE_CAPTIONS -> Key.CAPTIONS
        KeyEvent.KEYCODE_TV_ZOOM_MODE -> Key.ZOOM
        in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9, in KeyEvent.KEYCODE_NUMPAD_0..KeyEvent.KEYCODE_NUMPAD_9 -> Key.DIGIT
        else -> Key.OTHER
    }

    protected fun digitOf(code: Int): Int = when (code) {
        in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 -> code - KeyEvent.KEYCODE_0
        in KeyEvent.KEYCODE_NUMPAD_0..KeyEvent.KEYCODE_NUMPAD_9 -> code - KeyEvent.KEYCODE_NUMPAD_0
        else -> -1
    }

    /** Идёт ввод в текстовое поле: кнопки достаются полю и системной клавиатуре. */
    protected open fun typing(): Boolean = currentFocus is android.widget.EditText

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val key = map(event.keyCode)
        if (typing() && key != Key.BACK && !typingKey(key, event)) return super.dispatchKeyEvent(event)
        if (key == Key.OTHER) return super.dispatchKeyEvent(event)
        if (key == Key.VOL_UP || key == Key.VOL_DOWN || key == Key.MUTE) {
            return if (event.action == KeyEvent.ACTION_DOWN && onVolumeKey(key)) true else if (event.action == KeyEvent.ACTION_UP && volumeHandled) true else super.dispatchKeyEvent(event)
        }
        if (event.action == KeyEvent.ACTION_UP) {
            if (key == Key.OK && okDown) {
                okDown = false
                handler.removeCallbacks(holdTask)
                if (!okHeld) onOk()
            }
            return true
        }
        if (event.action != KeyEvent.ACTION_DOWN) return true
        if (key == Key.BACK) { if (event.repeatCount == 0) back(); return true }
        // Диалог и меню запирают фокус на себе
        if (dialogOpen) { if (!dialogBusy) dialogKey(key); return true }
        if (popOpen) { popKey(key); return true }
        if (key == Key.OK) {
            if (event.repeatCount > 0) return true
            if (toastAct()) return true
            // Удержание OK (650 мс) — меню действий; короткое нажатие срабатывает на отпускании
            if (holdable()) { okDown = true; okHeld = false; handler.postDelayed(holdTask, 650) } else onOk()
            return true
        }
        onKey(key, event)
        return true
    }

    private fun dialogKey(key: Key) {
        when (key) {
            Key.LEFT, Key.UP -> dialogIndex = (dialogIndex - 1).coerceAtLeast(0)
            Key.RIGHT, Key.DOWN -> dialogIndex = (dialogIndex + 1).coerceAtMost(dialogButtons.size - 1)
            Key.OK -> { dialogButtons.getOrNull(dialogIndex)?.action?.invoke(); return }
            else -> return
        }
        renderDialog()
    }

    private fun popKey(key: Key) {
        val step = when (key) { Key.UP -> -1; Key.DOWN -> 1; Key.OK -> { popChoose(); return }; else -> return }
        var i = popIndex + step
        while (i in popItems.indices) { if (!popItems[i].sep && !popItems[i].off) { popIndex = i; break }; i += step }
        renderPop()
    }

    private fun back() {
        when {
            dialogOpen -> if (!dialogBusy) { val b = dialogBack; if (b != null) b() else closeDialog() }
            popOpen -> closePop()
            else -> onBack()
        }
    }

    /** Нажатия для автотестов и подсказок: то же, что кнопка пульта. */
    fun press(code: Int, hold: Boolean = false) {
        dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
        if (hold) holdTask.run()
        dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    }

    private var volumeHandled = false
    /** Кнопки громкости: true — экран обработал сам и показал свою шкалу. */
    protected open fun onVolumeKey(key: Key): Boolean { volumeHandled = false; return false }
    protected fun volumeTaken() { volumeHandled = true }
    /** Кнопки во время ввода текста, которые экран берёт себе (▲▼ между полями). */
    protected open fun typingKey(key: Key, event: KeyEvent): Boolean = false
    /** Есть ли у элемента в фокусе действие по удержанию OK. */
    protected open fun holdable(): Boolean = false
    protected open fun onHoldOk(): Boolean = false
    protected abstract fun onOk()
    protected abstract fun onBack()
    protected abstract fun onKey(key: Key, event: KeyEvent)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyOrientation()
    }

    protected fun label(v: TextView?): String = v?.text?.toString().orEmpty()
}

/** Индикатор загрузки: дуга, которая бежит по кругу (оборот 0,85 с). */
class Spinner(ctx: android.content.Context, private val stroke: Float) : AnimatedView(ctx) {
    private val track = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { style = android.graphics.Paint.Style.STROKE; strokeWidth = stroke; color = 0x24F3F5F8 }
    private val arc = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { style = android.graphics.Paint.Style.STROKE; strokeWidth = stroke; strokeCap = android.graphics.Paint.Cap.ROUND; color = C.ACCENT }
    private val oval = android.graphics.RectF()
    override fun onDraw(canvas: android.graphics.Canvas) {
        val pad = stroke / 2 + 1
        oval.set(pad, pad, width - pad, height - pad)
        canvas.drawOval(oval, track)
        canvas.drawArc(oval, (time / 0.85f * 360f) % 360f, 90f, false, arc)
    }
}
