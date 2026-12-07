package com.volnalabs.tv

import android.view.KeyEvent
import com.volnalabs.tv.data.Plugins
import com.volnalabs.tv.data.Repo
import com.volnalabs.tv.ui.MainActivity
import com.volnalabs.tv.ui.SettingsActivity
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.annotation.LooperMode

/**
 * Снимки экранов нового интерфейса для сверки с эталонами docs/design/handoff/screens.
 * Папка — переменная IPTV_SHOTS (по умолчанию build/shots). Видео заменено картинкой-заглушкой.
 */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ScreenshotTest : UiTestBase() {

    private fun main(): MainActivity {
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        waitSplash(a)
        waitFor(5000, "канал") { a.cur != null }
        a.fakeVideo()
        idle(300)
        return a
    }

    private fun plugins() {
        RuntimeEnvironment.getApplication().getSharedPreferences("iptv_plugins", 0).edit().putString("list",
            """[{"url":"https://example.org/iptv/sort.js","enabled":false,"code":"","id":"sort","name":"Сортировка по алфавиту","version":"1.2","description":"Ставит каналы по алфавиту внутри групп"},
               {"url":"https://logos.example/iptv/logo-catalog.js","enabled":false,"code":"","id":"logos","name":"Логотипы из каталога","version":"0.9","author":"logos.example",
                "description":"Подставляет логотипы каналов, которых нет в плейлисте.","hasPlaylist":true,
                "errorTime":${System.currentTimeMillis() - 600_000},"errorMessage":"TypeError: Cannot read properties of undefined (reading «tvg»)","errorHook":"playlist"}]""").commit()
        Plugins.init(RuntimeEnvironment.getApplication())
    }

    @Test
    @Config(sdk = [34], qualifiers = "w960dp-h540dp-land-television-xhdpi")
    fun tv() {
        val first = Robolectric.buildActivity(SettingsActivity::class.java).setup().get()
        idle(300)
        shot(first, "tv-01-onboarding")
        first.finish()

        legacyPlaylist()
        val a = main()
        shot(a, "tv-10-osd")
        a.key(KeyEvent.KEYCODE_DPAD_UP, 3, wait = 60)
        a.fakeVideo(); shot(a, "tv-12-zap")
        idle(600)
        a.key(KeyEvent.KEYCODE_1)
        a.fakeVideo(); shot(a, "tv-13-number")
        a.key(KeyEvent.KEYCODE_BACK)
        a.key(KeyEvent.KEYCODE_DPAD_LEFT) // ◀ в эфире — гид целиком
        a.key(KeyEvent.KEYCODE_DPAD_DOWN, 4)
        a.fakeVideo(); shot(a, "tv-20-guide")
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT)
        a.fakeVideo(); shot(a, "tv-21-programme")
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        a.hold() // удержание OK — сразу в избранное
        a.fakeVideo(); shot(a, "tv-22-fav")
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        a.fakeVideo(); shot(a, "tv-23-menu")
        a.key(KeyEvent.KEYCODE_DPAD_UP, 5) // шапка: «Телепрограмма» и шестерёнка «Настройки»
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT)
        a.fakeVideo(); shot(a, "tv-24-settings-button")
        a.key(KeyEvent.KEYCODE_DPAD_LEFT); a.key(KeyEvent.KEYCODE_DPAD_CENTER) // сетка
        a.key(KeyEvent.KEYCODE_DPAD_DOWN, 3); a.key(KeyEvent.KEYCODE_DPAD_RIGHT, 2)
        a.fakeVideo(); shot(a, "tv-30-grid")
        a.key(KeyEvent.KEYCODE_BACK); a.key(KeyEvent.KEYCODE_BACK); a.key(KeyEvent.KEYCODE_BACK)
        a.key(KeyEvent.KEYCODE_PROG_RED)
        a.t.typeText("футбол"); idle(200)
        a.key(KeyEvent.KEYCODE_DPAD_DOWN, 2); a.key(KeyEvent.KEYCODE_DPAD_RIGHT, 3)
        shot(a, "tv-31-search")
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT, 5)
        shot(a, "tv-31b-results")
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        a.fakeVideo(); shot(a, "tv-32-player-after-search")
        a.key(KeyEvent.KEYCODE_BACK)
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT)
        a.key(KeyEvent.KEYCODE_DPAD_UP)
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        idle(150); a.showState(null)
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        a.fakeVideo(); shot(a, "tv-33-archive")
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT, 3) // перемотка по шкале: время над бегунком
        a.fakeVideo(); shot(a, "tv-33b-archive-scrub")
        a.showState("error"); a.t.hideInfo()
        shot(a, "tv-34-error")

        plugins()
        val s = Robolectric.buildActivity(SettingsActivity::class.java).setup().get()
        idle(300)
        shot(s, "tv-40-settings")
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        postPhone(s.serverPort, mapOf("mode" to "playlist", "playlist" to "$base/missing.m3u"))
        idle(1500)
        shot(s, "tv-41-playlist-error")
        s.key(KeyEvent.KEYCODE_BACK); s.key(KeyEvent.KEYCODE_BACK)
        s.key(KeyEvent.KEYCODE_DPAD_DOWN)
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        shot(s, "tv-42-playback")
        s.key(KeyEvent.KEYCODE_BACK)
        s.key(KeyEvent.KEYCODE_DPAD_DOWN)
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        shot(s, "tv-43-plugins")
        s.key(KeyEvent.KEYCODE_DPAD_DOWN)
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        shot(s, "tv-44-plugin")
        s.key(KeyEvent.KEYCODE_DPAD_RIGHT, 2)
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        shot(s, "tv-45-plugin-delete")
        s.key(KeyEvent.KEYCODE_BACK); s.key(KeyEvent.KEYCODE_BACK)
        s.key(KeyEvent.KEYCODE_DPAD_DOWN)
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        shot(s, "tv-46-plugin-add")
        s.key(KeyEvent.KEYCODE_BACK); s.key(KeyEvent.KEYCODE_BACK)
        s.key(KeyEvent.KEYCODE_DPAD_DOWN)
        s.key(KeyEvent.KEYCODE_DPAD_CENTER)
        shot(s, "tv-47-app")
    }

    private fun postPhone(port: Int, params: Map<String, String>) {
        val body = params.entries.joinToString("&") { (k, v) ->
            java.net.URLEncoder.encode(k, "UTF-8") + "=" + java.net.URLEncoder.encode(v, "UTF-8")
        }.toByteArray(Charsets.UTF_8)
        val conn = java.net.URL("http://127.0.0.1:$port/").openConnection() as java.net.HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 5000
        conn.readTimeout = 5000
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
        conn.setRequestProperty("Content-Length", body.size.toString())
        conn.outputStream.use { it.write(body) }
        conn.inputStream.use { it.readBytes() }
        conn.disconnect()
    }
}
