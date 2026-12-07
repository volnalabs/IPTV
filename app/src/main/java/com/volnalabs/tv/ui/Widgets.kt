package com.volnalabs.tv.ui

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.CornerPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.os.SystemClock
import android.util.AttributeSet
import android.util.TypedValue
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.min
import kotlin.math.sin

private val NON_WORD_RE = Regex("[^0-9A-Za-zА-Яа-яЁё]+")

/** Буквы вместо логотипа: первые буквы слов названия («Россия К» → «РК»), не больше трёх. */
fun initials(name: String): String {
    val words = name.split(NON_WORD_RE).filter { it.isNotEmpty() }
    var out = ""
    for (w in words) {
        if (out.length >= 3) break
        out += if (w.all { it.isDigit() }) w.take(3 - out.length) else w.take(1)
    }
    if (out.length == 1 && words.isNotEmpty() && words[0].length > 1 && !words[0][0].isDigit()) out = words[0].take(2)
    return out.ifEmpty { "•" }.uppercase()
}

/** Заглушка логотипа: буквы названия на нейтральной графитовой плитке с тонкой рамкой. */
class LetterDrawable(name: String, private val density: Float, private val tile: Int = C.LOGO_TILE) : Drawable() {
    private val letters = initials(name)
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = tile }
    private val border = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = maxOf(1f, density)
        color = C.LINE
    }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = C.T1
        textAlign = Paint.Align.CENTER
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    private val rect = RectF()
    private val strokeRect = RectF()
    /** Радиус скругления плитки в px; меньше нуля — по размеру. */
    var corner = -1f

    /** Шрифт интерфейса (Onest) — задаёт тот, кто создаёт заглушку. */
    fun typeface(face: Typeface?): LetterDrawable { if (face != null) text.typeface = face; return this }

    override fun draw(canvas: Canvas) {
        val b = bounds
        rect.set(b)
        val radius = if (corner >= 0) corner else min(b.width(), b.height()) * 0.14f
        canvas.drawRoundRect(rect, radius, radius, fill)
        val half = border.strokeWidth * 0.5f
        strokeRect.set(rect.left + half, rect.top + half, rect.right - half, rect.bottom - half)
        canvas.drawRoundRect(strokeRect, (radius - half).coerceAtLeast(0f), (radius - half).coerceAtLeast(0f), border)
        text.textSize = min(b.height() * 0.42f, b.width() * 0.9f / letters.length.coerceAtLeast(2) * 1.4f)
        val y = rect.centerY() - (text.descent() + text.ascent()) / 2
        canvas.drawText(letters, rect.centerX(), y, text)
    }

    override fun getIntrinsicWidth() = (56 * density).toInt()
    override fun getIntrinsicHeight() = (42 * density).toInt()
    override fun setAlpha(alpha: Int) { fill.alpha = alpha; border.alpha = alpha; text.alpha = alpha }
    override fun setColorFilter(colorFilter: ColorFilter?) { fill.colorFilter = colorFilter }
    @Deprecated("Deprecated in Java")
    override fun getOpacity() = PixelFormat.TRANSLUCENT
}

/** Базовый класс для бесконечных анимаций: крутится, только пока вид на экране. */
abstract class AnimatedView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : View(context, attrs) {
    protected val dp = resources.displayMetrics.density
    protected val startedAt = SystemClock.uptimeMillis()
    private val animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 1000
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener { invalidate() }
    }

    /** Секунды с момента создания — от них считаются все фазы. */
    protected val time: Float get() = (SystemClock.uptimeMillis() - startedAt) / 1000f

    private fun sync() {
        val run = isAttachedToWindow && isShown
        if (run && !animator.isStarted) animator.start()
        if (!run && animator.isStarted) animator.cancel()
    }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); sync() }
    override fun onDetachedFromWindow() { animator.cancel(); super.onDetachedFromWindow() }
    override fun onVisibilityChanged(changedView: View, visibility: Int) { super.onVisibilityChanged(changedView, visibility); sync() }
}

/**
 * Заставка Solid Dark Tech: строгий геометрический знак без свечения,
 * название и три точки индикации загрузки на чистом графитовом фоне.
 */
class SplashView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : AnimatedView(context, attrs) {
    private val baseSize = 104f * dp
    private val mark = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = C.ACCENT }
    private val play = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = C.BG
        pathEffect = CornerPathEffect(baseSize * 0.045f)
    }
    private val title = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = C.T1
        textAlign = Paint.Align.CENTER
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 30f, resources.displayMetrics)
        letterSpacing = 0.32f
    }
    private val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = C.ACCENT_SOFT }
    private val baseRect = RectF(-baseSize / 2f, -baseSize / 2f, baseSize / 2f, baseSize / 2f)
    private val triangle = Path().apply {
        val r = baseSize * 0.2f
        moveTo(-r * 0.72f, -r)
        lineTo(r * 1.02f, 0f)
        lineTo(-r * 0.72f, r)
        close()
    }

    /** Подпись под точками (например, «Загружаю каналы…»). */
    var caption: String = ""
        set(value) { field = value; invalidate() }
    private val captionPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = C.T3
        textAlign = Paint.Align.CENTER
        textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 14f, resources.displayMetrics)
    }

    override fun onDraw(canvas: Canvas) {
        val t = time
        val cx = width / 2f
        val cy = height / 2f - 36 * dp

        // Быстрое появление: 0 → 1 за 0,2 с без свечения и тяжёлых градиентов
        val intro = (t / 0.2f).coerceIn(0f, 1f).let { 1 - (1 - it) * (1 - it) * (1 - it) }
        val scale = 0.92f + 0.08f * intro
        val size = baseSize * scale
        val alpha = (255 * intro).toInt()

        // Значок: плоский скруглённый квадрат #FF6A4D и треугольник «play» #0A0B0E
        canvas.save()
        canvas.translate(cx, cy)
        canvas.scale(scale, scale)
        mark.alpha = alpha
        canvas.drawRoundRect(baseRect, baseSize * 0.24f, baseSize * 0.24f, mark)
        play.alpha = alpha
        canvas.drawPath(triangle, play)
        canvas.restore()

        // Название
        val textIntro = ((t - 0.1f) / 0.2f).coerceIn(0f, 1f)
        title.alpha = (255 * textIntro).toInt()
        val ty = cy + size / 2f + 54 * dp + (1 - textIntro) * 8 * dp
        // letterSpacing добавляет отступ после последней буквы — сдвигаем, чтобы стояло ровно по центру
        canvas.drawText("IPTV", cx + title.textSize * 0.16f, ty, title)

        // Три точки
        val dotsY = ty + 40 * dp
        val gap = 18 * dp
        for (i in 0..2) {
            val phase = 0.5f + 0.5f * sin(t * 5f - i * 0.9f)
            dot.alpha = ((70 + 185 * phase) * textIntro).toInt()
            canvas.drawCircle(cx + (i - 1) * gap, dotsY, (3.2f + 1.4f * phase) * dp, dot)
        }

        if (caption.isNotEmpty()) {
            captionPaint.alpha = (255 * textIntro).toInt()
            canvas.drawText(caption, cx, dotsY + 44 * dp, captionPaint)
        }
    }
}
