package com.volnalabs.tv

import android.view.KeyEvent
import android.view.View
import com.volnalabs.tv.data.Plugins
import com.volnalabs.tv.data.Repo
import com.volnalabs.tv.ui.MainActivity
import com.volnalabs.tv.ui.SettingsActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.LooperMode

/** Ключевые сценарии SPEC, раздел 1, на телевизоре — только пультом. */
@RunWith(RobolectricTestRunner::class)
@LooperMode(LooperMode.Mode.PAUSED)
@Config(sdk = [34], qualifiers = "w960dp-h540dp-land-television")
class UiFlowTest : UiTestBase() {

    private fun main(): MainActivity {
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        waitSplash(a)
        waitFor(5000, "канал включился") { a.cur != null }
        return a
    }

    /** Сценарий 1. Первый запуск: ссылка с телефона по QR → загрузка → первый канал; ошибка оставляет на экране с причиной. */
    @Test fun firstRun() {
        assertNull(Repo.active)
        val sc = Robolectric.buildActivity(SettingsActivity::class.java).setup()
        val s = sc.get()
        try {
            idle(300)
            assertTrue("локальный сервер QR запущен", s.serverPort > 0)
            assertFalse("кнопки ручного ввода пультом нет", textOnScreen(s.root).contains("Ввести ссылку пультом"))
            assertTrue("на экране нет EditText", findEditsCount(s.root) == 0)

            postPhone(s.serverPort, mapOf("mode" to "playlist", "playlist" to "$base/missing.m3u"))
            waitFor(10_000, "ошибка ссылки") { textOnScreen(s.root).contains("Сервер ответил 404 — по этой ссылке плейлиста нет.") }
            assertNull(Repo.active)

            postPhone(s.serverPort, mapOf("mode" to "playlist", "playlist" to "$base/pl.m3u"))
            waitFor(10_000, "плейлист сохранён") { s.isFinishing }
            assertEquals("127.0.0.1", Repo.active?.name) // пустое название — имя сервера из ссылки
            assertEquals("$base/pl.m3u", Repo.prefs.playlistUrl) // старый ключ равен активному плейлисту
            waitFor(10_000, "каналы") { Repo.playlist.value.channels.size == 20 }
        } finally {
            sc.pause().stop().destroy()
        }
    }

    /** Сценарии 2–4: включить канал из гида, быстрое переключение, номер канала. */
    @Test fun guideZapNumber() {
        legacyPlaylist()
        assertEquals("Мой плейлист", Repo.active?.name) // миграция прежней ссылки
        val a = main()
        assertEquals("Первый канал", a.cur?.name)
        assertTrue("инфо при запуске", a.t.osdShown())

        // ▲▼: десять нажатий за 2 с — один запуск потока, на десятом канале
        repeat(10) { a.key(KeyEvent.KEYCODE_DPAD_UP, wait = 60) }
        assertEquals("пока жмут — поток не переключается", "Первый канал", a.cur?.name)
        assertEquals(11, a.sel?.number)
        idle(600)
        assertNull(a.sel)
        assertEquals(11, a.cur?.number)

        // Номер «1»: подсказки 1, 10, 11, 12 → ▼ → OK
        a.key(KeyEvent.KEYCODE_1)
        assertTrue(a.t.numOpen())
        a.key(KeyEvent.KEYCODE_DPAD_DOWN)
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        idle(200)
        assertFalse(a.t.numOpen())
        assertEquals(10, a.cur?.number)
        // Нет канала с таким номером: через 2 с слой закрывается без переключения
        a.key(KeyEvent.KEYCODE_9); a.key(KeyEvent.KEYCODE_9)
        assertTrue(textOnScreen(a.t.numpad).contains("Канала с номером 99 нет"))
        idle(2300)
        assertFalse(a.t.numOpen())
        assertEquals(10, a.cur?.number)

        // Номер без ведущих нулей и без обрезки (ellipsize == null)
        a.showInfo()
        assertTrue(textOnScreen(a.t.osd).contains("10"))
        assertFalse(textOnScreen(a.t.osd).contains("010"))
        assertTrue("номер канала в OSD не должен иметь ellipsize", findTextView(a.t.osd, "10")?.ellipsize == null)
        // ◀ в эфире — гид целиком (мини-гида и панели кнопок в эфире нет)
        a.showState(null) // тестовые потоки не играют: без этого OK нажал бы кнопку блока ошибки
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        assertEquals("channels", a.zone)
        assertTrue(a.t.guideShown())
        a.key(KeyEvent.KEYCODE_BACK)
        assertEquals("play", a.zone)
        // OK в эфире — тоже гид, фокус на играющем канале
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertEquals("channels", a.zone)
        assertEquals(a.cur?.key, a.list[a.ci].key)
        assertTrue("в разметке не больше пяти плиток", a.t.gChans.childCount <= 5 + 2)
        // ▲ с «Избранного» — шапка: плейлист один, поэтому фокус сразу на «Поиске» (1); ▶ — шестерёнка «Настройки» (2)
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        assertEquals("groups", a.zone)
        assertTrue("«Настройки» в меню больше нет", a.menu.none { it.id == "settings" })
        assertTrue("«Поиск» вынесен в шапку", a.menu.none { it.id == "search" })
        a.key(KeyEvent.KEYCODE_DPAD_UP, 10)
        assertEquals(0, a.gi)
        assertEquals("head", a.zone)
        assertEquals(1, a.t.headIndex) // «Поиск»; ▶ — шестерёнка «Настройки»
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        assertEquals(1, a.t.headIndex)
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT)
        assertEquals(2, a.t.headIndex)
        a.key(KeyEvent.KEYCODE_DPAD_DOWN)
        assertEquals("groups", a.zone)
        a.key(KeyEvent.KEYCODE_DPAD_DOWN, 2) // «Все каналы» (0=Избранное, 1=Недавние, 2=Все каналы)
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT)
        assertEquals("channels", a.zone)
        a.key(KeyEvent.KEYCODE_DPAD_DOWN, 2)
        val target = a.list[a.ci]
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertEquals("play", a.zone)
        assertEquals(target.key, a.cur?.key)
        assertFalse(a.t.guideShown())
    }

    /** Сценарии 5–6: запись передачи и избранное через меню удержания OK. */
    @Test fun archiveAndFavourites() {
        legacyPlaylist()
        val a = main()
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT) // программа текущего канала
        assertEquals("epg", a.zone)
        assertTrue(a.prog.isNotEmpty())
        val now = System.currentTimeMillis()
        assertTrue("фокус на «идёт»", a.prog[a.pi].start <= now && a.prog[a.pi].stop > now)
        a.key(KeyEvent.KEYCODE_DPAD_UP) // прошедшая передача со значком записи
        assertTrue(a.prog[a.pi].arch)
        val title = a.prog[a.pi].title
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertEquals("play", a.zone)
        assertEquals(title, a.arch?.title)
        assertTrue(textOnScreen(a.t.archTag).startsWith("Запись · сегодня"))
        idle(150)
        a.showState(null) // тестовые потоки отдают 404 (denied): без этого OK открыл бы гид вместо паузы архива
        a.key(KeyEvent.KEYCODE_DPAD_CENTER) // пауза и панель с фокусом на «Пауза»
        assertTrue(a.paused)
        assertEquals("ctl", a.zone)
        a.key(KeyEvent.KEYCODE_BACK) // скрыть панель
        a.key(KeyEvent.KEYCODE_BACK) // в эфир
        assertNull(a.arch)
        assertEquals("Прямой эфир", a.toastText)
        // ▲ с первой передачи — строка даты
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT)
        repeat(a.pi + 1) { a.key(KeyEvent.KEYCODE_DPAD_UP) }
        assertEquals("date", a.zone)
        a.key(KeyEvent.KEYCODE_BACK)
        assertEquals("epg", a.zone)
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        assertEquals("channels", a.zone)

        // Удержание OK на плитке — сразу в избранное, без меню
        a.hold()
        assertFalse(a.popOpen)
        assertTrue(a.toastText.endsWith("добавлен в избранное"))
        assertEquals(1, Repo.prefs.favorites.size)
        // Зелёная — то же сразу
        a.key(KeyEvent.KEYCODE_PROG_GREEN)
        assertTrue(a.toastText.endsWith("убран из избранного"))
        assertEquals(0, Repo.prefs.favorites.size)
        assertTrue(Repo.prefs.recent.isNotEmpty())
    }

    /** Сценарий 7: поиск передачи по телепрограмме и переход в поиск из шапки гида. */
    @Test fun searchAndHeader() {
        legacyPlaylist()
        val a = main()
        a.key(KeyEvent.KEYCODE_PROG_RED)
        assertEquals("search", a.zone)
        // Своя экранная клавиатура: OK на «А» вводит букву, «Стереть» с пульта — стирает, цифры пульта — в строку
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertEquals("А", a.query)
        a.key(KeyEvent.KEYCODE_DEL)
        assertEquals("", a.query)
        a.key(KeyEvent.KEYCODE_DPAD_DOWN, 6); a.key(KeyEvent.KEYCODE_DPAD_RIGHT) // «EN»
        assertEquals(1, a.t.kc)
        a.key(KeyEvent.KEYCODE_DPAD_LEFT); a.key(KeyEvent.KEYCODE_DPAD_CENTER) // переключение раскладки
        assertTrue(textOnScreen(a.t.kb).contains("РУ"))
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertTrue(textOnScreen(a.t.kb).contains("EN"))
        a.key(KeyEvent.KEYCODE_DPAD_UP, 6)
        a.t.typeText("футбол")
        idle(200)
        assertTrue(a.foundSections.any { it.name == "Передачи" && it.count > 0 })
        assertTrue(a.foundSections.any { it.name == "Записи" && it.count > 0 })
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT, 8) // с последней клавиши ряда — к результатам
        assertEquals("results", a.zone)
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        assertEquals("search", a.zone)
        a.key(KeyEvent.KEYCODE_DPAD_RIGHT)
        assertEquals("results", a.zone)
        val f = a.found[a.fi]
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertEquals(f.ch?.key, a.cur?.key)
        assertEquals("play", a.zone)

        // Удержание OK в эфире — играющий канал в избранное и обратно
        a.hold()
        assertTrue(a.toastText.endsWith("добавлен в избранное"))
        a.hold()
        assertTrue(a.toastText.endsWith("убран из избранного"))
        assertEquals("play", a.zone)

        // Кнопка «Поиск» в шапке гида: ◀ → гид, ◀ → меню, ▲ → шапка (фокус на Поиске), OK → поиск, BACK → шапка
        a.key(KeyEvent.KEYCODE_DPAD_LEFT); a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        a.key(KeyEvent.KEYCODE_DPAD_UP, 10)
        assertEquals("head", a.zone)
        assertEquals(1, a.t.headIndex)
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertEquals("search", a.zone)
        a.key(KeyEvent.KEYCODE_BACK)
        assertEquals("head", a.zone)
        assertEquals(1, a.t.headIndex)
        assertTrue(a.t.guideShown())
        a.key(KeyEvent.KEYCODE_BACK)
        a.key(KeyEvent.KEYCODE_BACK)
        assertEquals("play", a.zone)

        // «Назад» в чистом плеере: скрыть инфо, тост, выход за 2 с
        a.t.hideInfo()
        a.key(KeyEvent.KEYCODE_BACK)
        assertEquals("Нажмите «Назад» ещё раз, чтобы выйти", a.toastText)
        a.key(KeyEvent.KEYCODE_BACK)
        assertTrue(a.isFinishing)
    }

    /** Сценарии 8–9: смена плейлиста в гиде; добавление и обновление ссылок только с телефона по QR. */
    @Test fun playlists() {
        legacyPlaylist()
        val sc = Robolectric.buildActivity(SettingsActivity::class.java).setup()
        val s = sc.get()
        try {
            idle(300)
            assertTrue("локальный сервер QR запущен", s.serverPort > 0)
            s.key(KeyEvent.KEYCODE_DPAD_CENTER) // в раздел «Плейлисты»
            s.key(KeyEvent.KEYCODE_DPAD_CENTER) // карточка «Мой плейлист» (plview)
            assertTrue("в карточке плейлиста нет EditText", findEditsCount(s.root) == 0)

            postPhone(s.serverPort, mapOf("mode" to "playlist", "playlist" to "$base/missing.m3u"))
            waitFor(10_000, "ошибка 404") { textOnScreen(s.root).contains("Сервер ответил 404 — по этой ссылке плейлиста нет. Работает прежний список: 20 каналов.") }
            assertEquals("$base/pl.m3u", Repo.active?.url)
            assertEquals(20, Repo.playlist.value.channels.size)
            s.key(KeyEvent.KEYCODE_BACK)

            // Добавить второй плейлист с телефона по QR
            s.key(KeyEvent.KEYCODE_DPAD_DOWN)
            s.key(KeyEvent.KEYCODE_DPAD_CENTER) // «Добавить плейлист» (pladd)
            postPhone(s.serverPort, mapOf("mode" to "playlist", "name" to "Спорт", "playlist" to "$base/sport.m3u"))
            waitFor(10_000, "сохранён") { Repo.playlists.value.size == 2 && s.toastText.contains("Спорт") }
            assertEquals("Плейлист «Спорт» сохранён · 4 канала", s.toastText)
            assertEquals("Мой плейлист", Repo.active?.name) // активный не меняется

            // Обновление отдельной ссылки EPG с телефона по QR
            postPhone(s.serverPort, mapOf("mode" to "epg", "epg" to "$base/epg.xml"))
            waitFor(10_000, "EPG сохранён") { Repo.active?.epgUrl == "$base/epg.xml" && Repo.epg.value.byId.isNotEmpty() }
        } finally {
            sc.pause().stop().destroy()
        }

        // Гид: ▲ с «Поиска» → заголовок-плейлист → OK → «Спорт»
        val a = main()
        a.showState(null)
        a.key(KeyEvent.KEYCODE_DPAD_CENTER) // OK в эфире — гид
        a.key(KeyEvent.KEYCODE_DPAD_LEFT)
        a.key(KeyEvent.KEYCODE_DPAD_UP, 6)
        assertEquals("head", a.zone)
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        assertEquals(listOf("Мой плейлист", "Спорт", "Управлять плейлистами"), a.popTitles)
        a.key(KeyEvent.KEYCODE_DPAD_DOWN)
        a.key(KeyEvent.KEYCODE_DPAD_CENTER)
        waitFor(10_000, "сменился плейлист") { Repo.activeId == "p2" && a.playlist.channels.size == 4 }
        assertEquals("$base/sport.m3u", Repo.prefs.playlistUrl)
    }

    /** Сценарий 10: плагин — карточка, выключение, удаление через диалог и «Вернуть». */
    @Test fun pluginDelete() {
        legacyPlaylist()
        RuntimeEnvironment.getApplication().getSharedPreferences("iptv_plugins", 0).edit().putString("list",
            """[{"url":"$base/a.js","enabled":false,"code":"","id":"sort","name":"Сортировка по алфавиту","version":"1.2","description":"Ставит каналы по алфавиту"},
               {"url":"$base/b.js","enabled":false,"code":"","id":"logos","name":"Логотипы из каталога","version":"0.9","author":"logos.example",
                "errorTime":${System.currentTimeMillis()},"errorMessage":"TypeError: Cannot read properties of undefined","errorHook":"playlist"}]""").commit()
        Plugins.init(RuntimeEnvironment.getApplication())
        val sc = Robolectric.buildActivity(SettingsActivity::class.java).setup()
        val s = sc.get()
        try {
            idle(300)
            s.key(KeyEvent.KEYCODE_DPAD_DOWN, 2) // «Плагины»
            s.key(KeyEvent.KEYCODE_DPAD_CENTER)
            val text = textOnScreen(s.root)
            assertTrue(text, text.contains("Сортировка по алфавиту") && text.contains("Добавить плагин"))
            assertTrue("«Добавить» в конце", text.indexOf("Добавить плагин") > text.indexOf("Логотипы из каталога"))
            s.key(KeyEvent.KEYCODE_DPAD_DOWN)
            s.key(KeyEvent.KEYCODE_DPAD_CENTER) // карточка второго плагина
            assertTrue(textOnScreen(s.root).contains("Плагин не запустился"))
            s.key(KeyEvent.KEYCODE_DPAD_RIGHT, 2)
            s.key(KeyEvent.KEYCODE_DPAD_CENTER) // «Удалить» → диалог, фокус на «Отмена»
            assertTrue(s.dialogOpen)
            s.key(KeyEvent.KEYCODE_DPAD_CENTER)
            assertFalse(s.dialogOpen)
            assertEquals(2, Plugins.items.value.size)
            s.key(KeyEvent.KEYCODE_DPAD_CENTER)
            s.key(KeyEvent.KEYCODE_DPAD_LEFT)
            s.key(KeyEvent.KEYCODE_DPAD_CENTER)
            waitFor(3000, "удалён") { Plugins.items.value.size == 1 && s.toastText.isNotEmpty() }
            assertTrue(s.toastText.startsWith("Плагин «Логотипы из каталога» удалён"))
            s.key(KeyEvent.KEYCODE_DPAD_CENTER) // OK — вернуть
            waitFor(3000, "возвращён") { Plugins.items.value.size == 2 }
            assertEquals("Логотипы из каталога", Plugins.items.value[1].name)
        } finally {
            sc.pause().stop().destroy()
        }
    }

    private fun findEditsCount(v: View): Int {
        var n = 0
        fun walk(x: View) { if (x is android.widget.EditText) n++; if (x is android.view.ViewGroup) for (i in 0 until x.childCount) walk(x.getChildAt(i)) }
        walk(v)
        return n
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
        val code = conn.responseCode
        conn.inputStream.use { it.readBytes() }
        conn.disconnect()
        assertEquals("HTTP 200 от RemoteInputServer", 200, code)
    }

    private fun textOnScreen(v: View): String {
        val sb = StringBuilder()
        fun walk(x: View) {
            if (x.visibility != View.VISIBLE) return
            if (x is android.widget.TextView) sb.append(x.text).append(' ')
            if (x is android.view.ViewGroup) for (i in 0 until x.childCount) walk(x.getChildAt(i))
        }
        walk(v)
        return sb.toString()
    }

    private fun findTextView(v: View, exact: String): android.widget.TextView? {
        if (v.visibility != View.VISIBLE) return null
        if (v is android.widget.TextView && v.text.toString() == exact) return v
        if (v is android.view.ViewGroup) {
            for (i in 0 until v.childCount) {
                findTextView(v.getChildAt(i), exact)?.let { return it }
            }
        }
        return null
    }
}
