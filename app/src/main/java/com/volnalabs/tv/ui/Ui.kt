package com.volnalabs.tv.ui

import android.app.ActivityManager
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import coil.dispose
import coil.load
import com.volnalabs.tv.R
import com.volnalabs.tv.data.Channel
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/** Токены дизайн-системы Modern TV Solid Dark Tech. Тёмная тема единственная. */
object C {
    const val BG = 0xFF0A0B0E.toInt()
    const val BG2 = 0xFF12141A.toInt()
    const val S1 = 0xFF12141A.toInt()
    const val S2 = 0xFF1A1D25.toInt()
    const val S3 = 0xFF232732.toInt()
    const val S3H = 0xFF2B303E.toInt()
    const val FOCUS_BG = 0xFF242836.toInt()
    const val DANGER_FOCUS_BG = 0xFF351B20.toInt()
    const val SCRIM = 0xE00A0B0E.toInt()
    const val SCRIM_GUIDE = 0xFF0A0B0E.toInt()
    const val WHITE = 0xFFFFFFFF.toInt()
    const val QR_BG = 0xFFFFFFFF.toInt()
    const val T1 = 0xFFF5F7FA.toInt()
    const val T2 = 0xFFA8B0C0.toInt()
    const val T2_FOCUS = 0xFFC2CAD8.toInt()
    const val T3 = 0xFF7B8498.toInt()
    const val TD = 0xFF4F5666.toInt()
    const val LINE = 0xFF282D3A.toInt()
    const val LINE_CTL = 0xFF3A4154.toInt()
    const val ACCENT = 0xFFFF6A4D.toInt()
    const val ACCENT_BORDER = 0xFFFF8A70.toInt()
    const val ACCENT_SOFT = 0xFFE88B5A.toInt()
    const val TRACK = 0xFF282D3A.toInt()
    const val TRACK_FOCUS = 0xFF3A4154.toInt()
    const val BUFFER = 0x52F5F7FA
    const val OSD_TRACK = 0xFF282D3A.toInt()
    const val OSD_TILE = 0xFF1A1D25.toInt()
    const val CTL_BTN = 0xFF1A1D25.toInt()
    const val CTL_SEP = 0xFF282D3A.toInt()
    const val KEY_ON_VIDEO = 0xFF1A1D25.toInt()
    const val LOGO_TILE = 0xFF1A1D25.toInt()
    const val ERROR = 0xFFF87171.toInt()
    const val ERROR_FOCUS = 0xFFFCA5A5.toInt()
    const val ERROR_SUBTLE = 0x24F87171
    const val WARNING = 0xFFFBBF24.toInt()
    const val SUCCESS = 0xFF34D399.toInt()
    const val NEW_TEXT = 0xFF0A0B0E.toInt()
}

const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT

/** Переиспользуемый ImageView логотипа: помнит последний ключ, чтобы не перезагружать картинку при рециклинге. */
class LogoView(ctx: Context) : ImageView(ctx) {
    var logoKey: String = ""
}

/** Переиспользуемая полоса прогресса: обновляется на месте без пересоздания View. */
class ProgressBarView(ctx: Context, part: Float, track: Int, fill: Int) : View(ctx) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var part: Float = part.coerceIn(0f, 1f)
    private var trackColor: Int = track
    private var fillColor: Int = fill

    fun setProgress(part: Float, track: Int = trackColor, fill: Int = fillColor) {
        val clamped = part.coerceIn(0f, 1f)
        if (this.part == clamped && trackColor == track && fillColor == fill) return
        this.part = clamped
        trackColor = track
        fillColor = fill
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val r = height / 2f
        paint.color = trackColor
        canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), r, r, paint)
        paint.color = fillColor
        val w = width * part
        if (w > 0f) canvas.drawRoundRect(0f, 0f, w, height.toFloat(), r, r, paint)
    }
}

/**
 * Помощник для сборки ТВ-экранов из обычных View. Размеры задаются в px холста 1920×1080
 * (scale = min(ширина ÷ 1920, высота ÷ 1080)).
 */
class Ui(val ctx: Context, val scale: Float) {
    val isLowRam: Boolean = runCatching {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        am != null && (am.isLowRamDevice || am.memoryClass <= 128)
    }.getOrDefault(false)

    fun p(v: Int): Int = (v * scale).roundToInt()
    fun p(v: Float): Int = (v * scale).roundToInt()

    private val fonts = HashMap<Int, Typeface>()
    fun font(weight: Int): Typeface = fonts.getOrPut(weight) {
        val id = when { weight >= 700 -> R.font.onest_bold; weight >= 600 -> R.font.onest_semibold; weight >= 500 -> R.font.onest_medium; else -> R.font.onest_regular }
        runCatching { ResourcesCompat.getFont(ctx, id) }.getOrNull() ?: if (weight >= 600) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }

    /** Текст: кегль и высота строки в единицах макета, одна строка с многоточием (lines > 1 — несколько). */
    fun text(s: CharSequence, size: Int, color: Int, weight: Int = 400, lines: Int = 1, lineHeight: Int = 0): TextView = TextView(ctx).apply {
        text = s
        setTextSize(TypedValue.COMPLEX_UNIT_PX, size * scale)
        setTextColor(color)
        typeface = font(weight)
        fontFeatureSettings = "tnum"
        includeFontPadding = false
        maxLines = lines
        ellipsize = TextUtils.TruncateAt.END
        if (lines == 1) isSingleLine = true
        if (lineHeight > 0) setLineSpacing(lineHeight * scale - paint.getFontMetrics(null), 1f)
    }

    fun icon(res: Int, size: Int, color: Int): ImageView = ImageView(ctx).apply {
        setImageResource(res)
        setColorFilter(color)
        layoutParams = ViewGroup.LayoutParams(p(size), p(size))
    }

    fun rect(color: Int, radius: Int = 0, stroke: Int = 0, strokeWidth: Int = 0): GradientDrawable = GradientDrawable().apply {
        setColor(color)
        cornerRadius = radius * scale
        if (strokeWidth > 0) setStroke(p(strokeWidth).coerceAtLeast(1), stroke)
    }

    /** Прямоугольник со скруглением только справа (для ячеек сетки, начавшихся до левого края окна). */
    fun rectCut(color: Int, radius: Int, stroke: Int = 0, strokeWidth: Int = 0): GradientDrawable = GradientDrawable().apply {
        setColor(color)
        val r = radius * scale
        cornerRadii = floatArrayOf(0f, 0f, r, r, r, r, 0f, 0f)
        if (strokeWidth > 0) setStroke(p(strokeWidth).coerceAtLeast(1), stroke)
    }

    fun row(gravity: Int = Gravity.CENTER_VERTICAL, build: LinearLayout.() -> Unit = {}): LinearLayout = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        this.gravity = gravity
        build()
    }

    fun col(gravity: Int = Gravity.START, build: LinearLayout.() -> Unit = {}): LinearLayout = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        this.gravity = gravity
        build()
    }

    fun box(build: FrameLayout.() -> Unit = {}): FrameLayout = FrameLayout(ctx).apply(build)

    /** Параметры для LinearLayout: размеры и отступы в единицах макета; MATCH/WRAP передаются как есть. */
    fun lin(w: Int = WRAP, h: Int = WRAP, weight: Float = 0f, l: Int = 0, t: Int = 0, r: Int = 0, b: Int = 0, gravity: Int = -1) =
        LinearLayout.LayoutParams(size(w), size(h), weight).apply {
            setMargins(p(l), p(t), p(r), p(b))
            if (gravity != -1) this.gravity = gravity
        }

    fun fr(w: Int = WRAP, h: Int = WRAP, gravity: Int = Gravity.TOP or Gravity.START, l: Int = 0, t: Int = 0, r: Int = 0, b: Int = 0) =
        FrameLayout.LayoutParams(size(w), size(h), gravity).apply { setMargins(p(l), p(t), p(r), p(b)) }

    private fun size(v: Int) = if (v == MATCH || v == WRAP) v else p(v)

    fun pad(v: View, l: Int = 0, t: Int = 0, r: Int = 0, b: Int = 0) = v.setPadding(p(l), p(t), p(r), p(b))

    /** Пустой переиспользуемый контейнер логотипа для пулов ТВ-слоёв. */
    fun logoView(w: Int, h: Int): LogoView = LogoView(ctx).apply {
        scaleType = ImageView.ScaleType.FIT_CENTER
        layoutParams = ViewGroup.LayoutParams(p(w), p(h))
    }

    /** Привязывает логотип канала к переиспользуемому [LogoView] с точным размером декодирования Coil. */
    fun bindLogo(img: LogoView, ch: Channel, w: Int, h: Int, radius: Int, tile: Int = C.LOGO_TILE, inset: Int = 0) {
        val url = ch.logo
        val key = "${ch.name}|${url.orEmpty()}|$w|$h|$radius|$tile|$inset"
        if (img.logoKey == key) return
        img.logoKey = key
        val letters = LetterDrawable(ch.name, 1f, tile).typeface(font(600)).radius(radius * scale)
        if (url.isNullOrEmpty()) {
            img.dispose()
            img.background = null
            img.setPadding(0, 0, 0, 0)
            img.setImageDrawable(letters)
        } else {
            img.background = rect(tile, radius, C.LINE, 1)
            val padPx = if (inset > 0) p(inset) else 0
            img.setPadding(padPx, padPx, padPx, padPx)
            val reqW = (p(w) - padPx * 2).coerceAtLeast(1)
            val reqH = (p(h) - padPx * 2).coerceAtLeast(1)
            val lowRam = isLowRam
            img.load(url) {
                placeholder(letters)
                error(letters)
                crossfade(false)
                size(reqW, reqH)
                if (lowRam) allowRgb565(true)
            }
        }
    }

    /** Логотип канала: буквы на нейтральной графитовой плитке, картинка поверх после загрузки. */
    fun logo(ch: Channel, w: Int, h: Int, radius: Int, tile: Int = C.LOGO_TILE, inset: Int = 0): ImageView =
        logoView(w, h).also { bindLogo(it, ch, w, h, radius, tile, inset) }

    /** Полоса прогресса: дорожка и заполнение на долю [part]. */
    fun bar(part: Float, track: Int, fill: Int, height: Int): ProgressBarView =
        ProgressBarView(ctx, part, track, fill).apply { minimumHeight = p(height) }

    /** Метка «новое» (pill). */
    fun newTag(label: String = "новое", size: Int = 20): TextView = text(label, size, C.NEW_TEXT, 600).apply {
        background = rect(C.ACCENT_SOFT, 999)
        setPadding(p((size * 0.6f).roundToInt()), p((size * 0.15f).roundToInt()), p((size * 0.6f).roundToInt()), p((size * 0.15f).roundToInt()))
    }

    /** Переключатель: включён — акцент #FF6A4D + белый бегунок, выключен — графитовая дорожка. */
    fun switch(on: Boolean, focused: Boolean, w: Int = 72): View = box {
        val h = w * 40 / 72
        val pad = w * 4 / 72
        val knob = h - pad * 2
        val track = if (on) C.ACCENT else if (focused) C.LINE_CTL else C.S3H
        val stroke = if (on) 0 else C.LINE_CTL
        background = rect(track, h / 2, stroke, if (on) 0 else 1)
        layoutParams = ViewGroup.LayoutParams(p(w), p(h))
        addView(View(ctx).apply { background = rect(if (on) C.WHITE else C.T1, knob / 2) },
            fr(knob, knob, Gravity.CENTER_VERTICAL, l = if (on) w - knob - pad else pad))
    }
}

fun LetterDrawable.radius(r: Float): LetterDrawable { corner = r; return this }

fun Drawable.asBackground(v: View) { v.background = this }

// ---------- даты и подписи (те же тексты, что в web-версии) ----------

private val RU = Locale("ru")
private val MONTHS = arrayOf("января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря")
private val WDAYS = arrayOf("Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота")
private val WD = arrayOf("Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб")
private val TL_CLOCK = object : ThreadLocal<SimpleDateFormat>() {
    override fun initialValue(): SimpleDateFormat = SimpleDateFormat("HH:mm", RU)
}
private val TL_DATE = object : ThreadLocal<Date>() {
    override fun initialValue(): Date = Date()
}
private val TL_CAL = object : ThreadLocal<Calendar>() {
    override fun initialValue(): Calendar = Calendar.getInstance()
}
// Кэш последнего локального дня [dayStart, safeEnd] на поток: 23 часа безопасны даже при переводе часов (DST)
private val TL_DAY = object : ThreadLocal<LongArray>() {
    override fun initialValue(): LongArray = LongArray(2)
}
const val DAY = 86_400_000L
const val MIN = 60_000L

fun clock(t: Long): String {
    val d = TL_DATE.get()!!
    d.time = t
    return TL_CLOCK.get()!!.format(d)
}

fun dayStart(t: Long): Long {
    val cache = TL_DAY.get()!!
    if (t >= cache[0] && t < cache[1]) return cache[0]
    val c = TL_CAL.get()!!
    c.timeInMillis = t
    c.set(Calendar.HOUR_OF_DAY, 0)
    c.set(Calendar.MINUTE, 0)
    c.set(Calendar.SECOND, 0)
    c.set(Calendar.MILLISECOND, 0)
    val start = c.timeInMillis
    cache[0] = start
    cache[1] = start + 23 * 3_600_000L
    return start
}

fun dayDiff(t: Long, now: Long): Int = Math.round((dayStart(t) - dayStart(now)).toDouble() / DAY).toInt()
private fun cal(t: Long): Calendar = TL_CAL.get()!!.apply { timeInMillis = t }
fun dateText(t: Long): String = cal(t).let { "${it.get(Calendar.DAY_OF_MONTH)} ${MONTHS[it.get(Calendar.MONTH)]}" }
fun yearText(t: Long): String = cal(t).get(Calendar.YEAR).toString()
fun weekday(t: Long): String = WDAYS[cal(t).get(Calendar.DAY_OF_WEEK) - 1]
private fun wd(t: Long) = WD[cal(t).get(Calendar.DAY_OF_WEEK) - 1]

/** «Вчера, 10 ноября», «Сегодня, 11 ноября», дальше «Пт, 13 ноября». */
fun dayTitle(t: Long, now: Long): String = when (dayDiff(t, now)) { 0 -> "Сегодня"; -1 -> "Вчера"; 1 -> "Завтра"; else -> wd(t) } + ", " + dateText(t)
/** «Вчера», «Сегодня», «Завтра», «Пт 13». */
fun dayTab(t: Long, now: Long): String = when (dayDiff(t, now)) { 0 -> "Сегодня"; -1 -> "Вчера"; 1 -> "Завтра"; else -> wd(t) + " " + cal(t).get(Calendar.DAY_OF_MONTH) }
/** «сегодня, 18:00», «вчера, 21:10», «9 ноября, 12:00». */
fun whenText(t: Long, now: Long): String = when (dayDiff(t, now)) { 0 -> "сегодня"; -1 -> "вчера"; 1 -> "завтра"; else -> dateText(t) } + ", " + clock(t)
fun headDate(now: Long): String = wd(now) + ", " + dateText(now) + " · " + clock(now)
fun duration(sec: Long): String { val s = sec.coerceAtLeast(0); return "%d:%02d:%02d".format(s / 3600, s % 3600 / 60, s % 60) }

fun plural(n: Int, one: String, few: String, many: String): String {
    val a = n % 10
    val b = n % 100
    return "$n " + if (a == 1 && b != 11) one else if (a in 2..4 && (b < 12 || b > 14)) few else many
}
fun chCount(n: Int): String = plural(n, "канал", "канала", "каналов")

/** Длинная ссылка обрезается по середине: начало и имя файла остаются видны. */
fun midCut(s: String, max: Int): String {
    if (s.length <= max) return s
    val tail = (max * 0.4).toInt()
    return s.take(max - tail - 1) + "…" + s.takeLast(tail)
}
