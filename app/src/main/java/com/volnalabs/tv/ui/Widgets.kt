package com.volnalabs.tv.ui

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.os.SystemClock
import android.util.AttributeSet
import android.view.View
import android.view.animation.LinearInterpolator
import androidx.core.content.res.ResourcesCompat
import com.volnalabs.tv.R
import kotlin.math.min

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

/** Заглушка логотипа: буквы названия на нейтральной графитовой плитке. */
class LetterDrawable(
    name: String,
    private val density: Float,
    private val tile: Int = C.LOGO_TILE,
    private val drawBorder: Boolean = true
) : Drawable() {
    private val letters = initials(name)
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = tile }
    private val border = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = maxOf(1f, density)
        color = C.LINE
    }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = C.WHITE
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
        if (drawBorder) {
            val half = border.strokeWidth * 0.5f
            strokeRect.set(rect.left + half, rect.top + half, rect.right - half, rect.bottom - half)
            canvas.drawRoundRect(strokeRect, (radius - half).coerceAtLeast(0f), (radius - half).coerceAtLeast(0f), border)
        }
        text.textSize = min(b.height() * 0.44f, b.width() * 0.88f / letters.length.coerceAtLeast(2) * 1.4f)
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

/** Тонкий монохромный горизонтальный индикатор загрузки (белый бегущий луч по графитовой полосе). */
class PillLoaderView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : AnimatedView(context, attrs) {
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF22252E.toInt() }
    private val beamPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = C.WHITE }
    private val trackRect = RectF()
    private val beamRect = RectF()

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return
        val r = h / 2f
        trackRect.set(0f, 0f, w, h)
        canvas.drawRoundRect(trackRect, r, r, trackPaint)
        val beamW = w * 0.38f
        val cycle = (time / 1.15f) % 1f
        val eased = if (cycle < 0.5f) 2f * cycle * cycle else 1f - (-2f * cycle + 2f) * (-2f * cycle + 2f) / 2f
        val left = -beamW + (w + beamW) * eased
        val clampedLeft = left.coerceIn(0f, w)
        val clampedRight = (left + beamW).coerceIn(0f, w)
        if (clampedRight > clampedLeft) {
            beamRect.set(clampedLeft, 0f, clampedRight, h)
            canvas.drawRoundRect(beamRect, r, r, beamPaint)
        }
    }
}

/**
 * Монохромная заставка IPTV: графитовый фон #0F1013, лаконичная эмблема 84×84 (#1A1D23 + рамка #2E323C)
 * со строгим ТВ-контуром и белым треугольником play, wordmark IPTV (Onest),
 * тонкий горизонтальный индикатор загрузки 220×3 и подпись состояния.
 */
class SplashView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : AnimatedView(context, attrs) {
    private val boldFont: Typeface = runCatching { ResourcesCompat.getFont(context, R.font.onest_bold) }.getOrNull() ?: Typeface.DEFAULT_BOLD
    private val regularFont: Typeface = runCatching { ResourcesCompat.getFont(context, R.font.onest_regular) }.getOrNull() ?: Typeface.DEFAULT

    private val boxFill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF1A1D23.toInt() }
    private val boxStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = C.LINE }
    private val tvStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
        color = C.T2
    }
    private val playFill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = C.WHITE }
    private val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = C.WHITE
        textAlign = Paint.Align.CENTER
        typeface = boldFont
        letterSpacing = 0.16f
    }
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF22252E.toInt() }
    private val beamPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = C.WHITE }
    private val captionPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = C.T2
        textAlign = Paint.Align.CENTER
        typeface = regularFont
    }

    private val boxRect = RectF()
    private val tvRect = RectF()
    private val trackRect = RectF()
    private val beamRect = RectF()
    private val playPath = Path()

    /** Подпись под индикатором (например, «Запуск…»). */
    var caption: String = "Запуск…"
        set(value) { field = value; invalidate() }

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(C.BG)
        val s = min(width / 1920f, height / 1080f).coerceAtLeast(0.5f)
        val t = time
        val cx = width / 2f
        val cy = height / 2f - 54f * s

        val intro = (t / 0.18f).coerceIn(0f, 1f).let { 1f - (1f - it) * (1f - it) }
        val alpha = (255 * intro).toInt()

        // Эмблема 84×84 в координатах 1920×1080
        val boxSize = 84f * s
        val half = boxSize / 2f
        boxRect.set(cx - half, cy - half, cx + half, cy + half)
        boxFill.alpha = alpha
        boxStroke.alpha = alpha
        boxStroke.strokeWidth = maxOf(1f, 1.5f * s)
        val boxRad = 22f * s
        canvas.drawRoundRect(boxRect, boxRad, boxRad, boxFill)
        canvas.drawRoundRect(boxRect, boxRad, boxRad, boxStroke)

        // Векторный контур экрана + белый треугольник play (вписываем в 44×44 внутри 84×84)
        val ic = 44f * s
        val icL = cx - ic / 2f
        val icT = cy - ic / 2f
        val unit = ic / 24f
        tvStroke.alpha = alpha
        tvStroke.strokeWidth = maxOf(1.2f, 1.6f * unit)
        tvRect.set(icL + 3f * unit, icT + 5f * unit, icL + 21f * unit, icT + 17.5f * unit)
        canvas.drawRoundRect(tvRect, 2.6f * unit, 2.6f * unit, tvStroke)
        canvas.drawLine(icL + 8.5f * unit, icT + 20f * unit, icL + 15.5f * unit, icT + 20f * unit, tvStroke)

        playPath.reset()
        playPath.moveTo(icL + 10.2f * unit, icT + 8.7f * unit)
        playPath.lineTo(icL + 15.4f * unit, icT + 11.25f * unit)
        playPath.lineTo(icL + 10.2f * unit, icT + 13.8f * unit)
        playPath.close()
        playFill.alpha = alpha
        canvas.drawPath(playPath, playFill)

        // Слово IPTV
        titlePaint.textSize = 36f * s
        titlePaint.alpha = alpha
        val wordY = cy + half + 54f * s
        canvas.drawText("IPTV", cx + titlePaint.textSize * 0.12f, wordY, titlePaint)

        // Тонкая горизонтальная полоса загрузки 220×3
        val barW = 220f * s
        val barH = maxOf(2f, 3f * s)
        val barY = wordY + 34f * s
        val barL = cx - barW / 2f
        val barR = barH / 2f
        trackPaint.alpha = alpha
        trackRect.set(barL, barY, barL + barW, barY + barH)
        canvas.drawRoundRect(trackRect, barR, barR, trackPaint)

        val beamW = 84f * s
        val cycle = (t / 1.15f) % 1f
        val eased = if (cycle < 0.5f) 2f * cycle * cycle else 1f - (-2f * cycle + 2f) * (-2f * cycle + 2f) / 2f
        val bL = (barL - beamW + (barW + beamW) * eased).coerceIn(barL, barL + barW)
        val bR = (barL - beamW + (barW + beamW) * eased + beamW).coerceIn(barL, barL + barW)
        if (bR > bL) {
            beamPaint.alpha = alpha
            beamRect.set(bL, barY, bR, barY + barH)
            canvas.drawRoundRect(beamRect, barR, barR, beamPaint)
        }

        // Подпись состояния
        if (caption.isNotEmpty()) {
            captionPaint.textSize = 22f * s
            captionPaint.alpha = alpha
            canvas.drawText(caption, cx, barY + 38f * s, captionPaint)
        }
    }
}
