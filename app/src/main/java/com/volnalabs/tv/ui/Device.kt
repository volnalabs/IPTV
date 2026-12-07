package com.volnalabs.tv.ui

import android.app.Activity
import android.content.pm.ActivityInfo

/** Приложение рассчитано строго на телевизоры и ТВ-приставки: экран всегда в ландшафтной ориентации. */
fun Activity.applyOrientation() {
    // Прозрачным окнам Android 8.0 запрещает менять ориентацию — там просто оставляем как есть
    runCatching { requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE }
}
