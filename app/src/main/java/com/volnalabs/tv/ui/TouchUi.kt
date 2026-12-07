package com.volnalabs.tv.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.SpannableString
import android.text.Spanned
import android.text.TextWatcher
import android.text.style.StyleSpan
import android.text.style.UnderlineSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.volnalabs.tv.R
import com.volnalabs.tv.data.Channel
import com.volnalabs.tv.data.Programme
import com.volnalabs.tv.data.Repo

/** Горизонтальный скролл с обратным вызовом onScrollChanged (совместимо с API 21). */
private class SyncHScroll(ctx: Context, var onScrollX: ((Int) -> Unit)? = null) : HorizontalScrollView(ctx) {
    init { isHorizontalScrollBarEnabled = false }
    override fun onScrollChanged(l: Int, t: Int, oldl: Int, oldt: Int) {
        super.onScrollChanged(l, t, oldl, oldt)
        if (l != oldl) onScrollX?.invoke(l)
    }
}

/**
 * Телефон и планшет (SPEC 7.3): касания вместо пульта, подсказок кнопок, мини-гида и ввода номера нет.
 * Телефон вертикально — видео сверху и вкладки «Каналы / Программа»; горизонтально — видео на весь экран.
 * Планшет 600–899 dp — как телефон, плюс кнопка «Сетка»; от 900 dp — список и программа рядом.
 */
class TouchUi(private val a: MainActivity) {
    private val u: Ui get() = a.ui
    private val h = Handler(Looper.getMainLooper())

    private lateinit var content: LinearLayout
    private lateinit var nowRow: LinearLayout
    private lateinit var plRow: LinearLayout
    private lateinit var tabs: LinearLayout
    private lateinit var chips: LinearLayout
    private lateinit var chipsScroll: HorizontalScrollView
    private lateinit var searchBar: LinearLayout
    private lateinit var searchField: EditText
    private lateinit var listView: RecyclerView
    private lateinit var listAdapter: ChannelListAdapter
    private lateinit var progCol: LinearLayout
    private lateinit var progDays: LinearLayout
    private lateinit var progView: RecyclerView
    private lateinit var progAdapter: ProgListAdapter
    private lateinit var progTop: LinearLayout
    private lateinit var columns: LinearLayout
    private lateinit var listCol: LinearLayout
    private lateinit var stateBox: FrameLayout
    private lateinit var overlay: FrameLayout
    private lateinit var sidePanel: FrameLayout
    private var sideRv: RecyclerView? = null
    private var sideAdapter: ChannelListAdapter? = null
    private lateinit var gridLayer: FrameLayout

    private var portrait = true
    private var wide = false
    private var tablet = false
    private var epgTab = false
    private var searching = false
    private var group = "all"
    private var list: List<Channel> = emptyList()
    private var progCh: Channel? = null
    private var videoH = 0

    fun build() {
        val root = a.root
        stateBox = u.box { visibility = View.GONE }
        root.addView(stateBox, u.fr(MATCH, MATCH))
        overlay = u.box { visibility = View.GONE }
        root.addView(overlay, u.fr(MATCH, MATCH))
        a.playerView.setOnClickListener { tapVideo() }
        a.playerView.setOnLongClickListener { a.cur?.let { channelMenu(it) }; true }
        stateBox.setOnClickListener { tapVideo() }

        content = u.col { setBackgroundColor(C.BG) }
        nowRow = u.row { u.pad(this, 16, 12, 16, 12); setOnClickListener { a.showInfo() } }
        plRow = u.row { u.pad(this, 8, 0, 4, 0) }
        tabs = u.row()
        chips = u.row { u.pad(this, 12, 0, 12, 0) }
        chipsScroll = HorizontalScrollView(a).apply { isHorizontalScrollBarEnabled = false; addView(chips) }
        searchField = EditText(a).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f); setTextColor(C.T1); setHintTextColor(C.T3)
            hint = "Название, номер или передача"; isSingleLine = true; background = null
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            typeface = u.font(400)
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, st: Int, c: Int, af: Int) {}
                override fun onTextChanged(s: CharSequence?, st: Int, b: Int, c: Int) {}
                override fun afterTextChanged(s: Editable?) {
                    if (searching) {
                        a.query = s.toString()
                        a.searchAsync { if (searching) renderList() }
                    }
                }
            })
            setOnEditorActionListener { v, _, _ -> hideKeyboard(v); true }
        }
        searchBar = u.row {
            visibility = View.GONE
            background = u.rect(C.S2, 8)
            u.pad(this, 12, 0, 4, 0)
            addView(u.icon(R.drawable.ic_search, 20, C.T2), u.lin(20, 20, r = 8))
            addView(searchField, u.lin(0, 48, 1f))
            addView(iconButton(R.drawable.ic_close, "Закрыть поиск") { closeSearch() })
        }
        listAdapter = ChannelListAdapter()
        listView = RecyclerView(a).apply { layoutManager = LinearLayoutManager(a); adapter = listAdapter; itemAnimator = null; clipToPadding = false }
        listCol = u.col {
            addView(chipsScroll, u.lin(MATCH, 48))
            addView(searchBar, u.lin(MATCH, 48, l = 12, t = 4, r = 12, b = 4))
            addView(listView, u.lin(MATCH, 0, 1f))
        }
        progAdapter = ProgListAdapter()
        progView = RecyclerView(a).apply { layoutManager = LinearLayoutManager(a); adapter = progAdapter; itemAnimator = null }
        progDays = u.row { u.pad(this, 12, 0, 12, 0) }
        progTop = u.row { u.pad(this, 16, 8, 8, 0) }
        progCol = u.col {
            addView(progTop, u.lin(MATCH, WRAP))
            addView(HorizontalScrollView(a).apply { isHorizontalScrollBarEnabled = false; addView(progDays) }, u.lin(MATCH, 48))
            addView(progView, u.lin(MATCH, 0, 1f))
        }
        columns = u.row(Gravity.TOP) {
            addView(listCol, u.lin(0, MATCH, 1f))
            addView(progCol, u.lin(0, MATCH, 1f))
        }
        content.addView(nowRow, u.lin(MATCH, WRAP))
        content.addView(plRow, u.lin(MATCH, 48))
        content.addView(tabs, u.lin(MATCH, 48))
        content.addView(columns, u.lin(MATCH, 0, 1f))
        root.addView(content, u.fr(MATCH, MATCH))

        sidePanel = u.box { visibility = View.GONE; setBackgroundColor(C.SCRIM); setOnClickListener { closeSide() } }
        root.addView(sidePanel, u.fr(MATCH, MATCH))
        gridLayer = u.box { visibility = View.GONE; setBackgroundColor(C.BG); isClickable = true }
        root.addView(gridLayer, u.fr(MATCH, MATCH))
        layout()
    }

    private fun iconButton(icon: Int, label: String, size: Int = 24, color: Int = C.T1, click: () -> Unit): View = u.box {
        addView(u.icon(icon, size, color), u.fr(size, size, Gravity.CENTER))
        contentDescription = label
        background = ripple()
        setOnClickListener { click() }
        layoutParams = ViewGroup.LayoutParams(u.p(48), u.p(48))
    }

    /** Нажатие строки — подсветка 100 мс цвета surface-3. */
    private fun ripple() = android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(C.S3), null, android.graphics.drawable.ColorDrawable(0xFFFFFFFF.toInt()))

    // ---------------------------------------------------------------- раскладка

    fun layout() {
        val cfg = a.resources.configuration
        portrait = cfg.orientation == Configuration.ORIENTATION_PORTRAIT
        tablet = cfg.smallestScreenWidthDp >= 600
        wide = cfg.screenWidthDp >= 900 && tablet
        val w = cfg.screenWidthDp
        val landscapeVideoOnly = !portrait && !tablet
        videoH = if (landscapeVideoOnly) MATCH else u.p(minOf(w * 9 / 16, if (tablet && !portrait) cfg.screenHeightDp * 45 / 100 else w * 9 / 16))
        a.playerView.layoutParams = FrameLayout.LayoutParams(MATCH, videoH, Gravity.TOP)
        stateBox.layoutParams = FrameLayout.LayoutParams(MATCH, videoH, Gravity.TOP)
        overlay.layoutParams = FrameLayout.LayoutParams(MATCH, videoH, Gravity.TOP)
        content.visibility = if (landscapeVideoOnly) View.GONE else View.VISIBLE
        (content.layoutParams as FrameLayout.LayoutParams).topMargin = if (landscapeVideoOnly) 0 else videoH
        content.requestLayout()
        immersive(landscapeVideoOnly)
        tabs.visibility = if (wide) View.GONE else View.VISIBLE
        progCol.visibility = if (wide || epgTab) View.VISIBLE else View.GONE
        listCol.visibility = if (wide || !epgTab) View.VISIBLE else View.GONE
        hideOverlay()
        onData()
    }

    private fun immersive(on: Boolean) {
        val win = a.window
        if (Build.VERSION.SDK_INT >= 30) {
            val c = win.insetsController ?: return
            if (on) { c.hide(WindowInsets.Type.systemBars()); c.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE }
            else c.show(WindowInsets.Type.systemBars())
        } else {
            @Suppress("DEPRECATION")
            win.decorView.systemUiVisibility = if (on) (View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY) else 0
        }
    }

    // ---------------------------------------------------------------- данные

    fun onPlaylists() { renderPlaylistRow() }

    fun onData() {
        if (!::content.isInitialized) return
        if (a.listOf(group) == null) group = "all"
        list = a.listOf(group) ?: emptyList()
        renderNow()
        renderPlaylistRow()
        renderTabs()
        renderChips()
        renderList()
        renderProg()
    }

    fun onEpg() { if (::content.isInitialized) { renderNow(); renderList(); renderProg() } }

    fun onPlay() { renderNow(); listAdapter.notifyDataSetChanged(); if (!epgTab || wide) renderProg(); if (overlay.visibility == View.VISIBLE) showOverlay() }

    fun onState() {
        val name = a.state
        stateBox.removeAllViews()
        if (name == null) { stateBox.visibility = View.GONE; return }
        stateBox.visibility = View.VISIBLE
        stateBox.setBackgroundColor(if (name == "buffer" || name == "noimage") 0 else 0xFF000000.toInt())
        if (name == "loading" || name == "buffer") {
            stateBox.addView(u.col(Gravity.CENTER_HORIZONTAL) {
                addView(Spinner(a, u.p(3).toFloat()), u.lin(40, 40))
                addView(u.text("Подгружаем поток…", 13, C.T2), u.lin(t = 12))
            }, u.fr(WRAP, WRAP, Gravity.CENTER))
            return
        }
        val (title, text) = when (name) {
            "error" -> "Канал не включился" to "Нет связи с сервером провайдера. Повторите или выберите другой канал."
            "denied" -> "Канал недоступен" to "Провайдер не отдаёт этот поток (ошибка ${a.stateCode}). Обычно это ограничение подписки."
            else -> "Есть звук, нет изображения" to "Канал передаёт только звук или изображение ещё не пришло."
        }
        stateBox.addView(u.col(Gravity.CENTER_HORIZONTAL) {
            u.pad(this, 24, 0, 24, 0)
            addView(u.icon(if (name == "error") R.drawable.ic_warning else R.drawable.ic_alert, 32, if (name == "error") C.WARNING else C.ERROR), u.lin(32, 32))
            addView(u.text(title, 17, C.T1, 600), u.lin(t = 8))
            addView(u.text(text, 13, C.T2, lines = 3).apply { gravity = Gravity.CENTER }, u.lin(t = 4))
            addView(a.button(if (name == "denied") "Другой канал" else "Повторить", focused = true).apply {
                setOnClickListener { if (name == "denied") { if (!portrait && !tablet) openSide() } else a.retryPlay() }
            }, u.lin(WRAP, 44, t = 12))
            contentDescription = title
        }, u.fr(MATCH, WRAP, Gravity.CENTER))
    }

    private var lastMinute = 0L
    fun tick() {
        if (!::content.isInitialized) return
        val m = System.currentTimeMillis() / MIN
        if (m != lastMinute) { lastMinute = m; renderNow(); listAdapter.notifyDataSetChanged(); renderProg() }
        if (overlay.visibility == View.VISIBLE && a.arch != null) showOverlay(rearm = false)
    }

    // ---------------------------------------------------------------- строка «сейчас», плейлист, вкладки, группы

    private fun renderNow() {
        nowRow.removeAllViews()
        val ch = a.cur ?: return
        val now = System.currentTimeMillis()
        val e = a.epg.forChannel(ch)
        val p = e?.indexAt(now) ?: -1
        nowRow.addView(u.logo(ch, 56, 42, 6), u.lin(56, 42, r = 12))
        nowRow.addView(u.col {
            addView(u.row {
                if (a.arch != null) addView(u.text("Запись", 12, C.TI, 600).apply { background = u.rect(C.PAPER, 4); u.pad(this, 6, 1, 6, 1) }, u.lin(r = 8))
                else addView(u.row { addView(View(a).apply { background = u.rect(C.ACCENT, 4) }, u.lin(8, 8, r = 4)); addView(u.text("Эфир", 12, C.ACCENT, 600)) }, u.lin(r = 8))
                addView(u.text(a.arch?.title ?: if (p >= 0) e!!.titles[p] else ch.group, 15, C.T1, 500), u.lin(0, WRAP, 1f))
            })
            addView(u.text("${ch.number} · ${ch.name}" + if (a.arch == null && p >= 0) " · до " + clock(e!!.stops[p]) else "", 13, C.T2), u.lin(t = 2))
        }, u.lin(0, WRAP, 1f))
        if (a.arch != null) nowRow.addView(a.button("В эфир", R.drawable.ic_back).apply { setOnClickListener { a.goLive() } }, u.lin(WRAP, 40))
    }

    private fun renderPlaylistRow() {
        if (!::plRow.isInitialized) return
        plRow.removeAllViews()
        val pl = Repo.active
        val many = Repo.playlists.value.size > 1
        plRow.addView(u.row {
            background = ripple()
            u.pad(this, 8, 0, 8, 0)
            addView(u.icon(R.drawable.ic_list, 20, C.T2), u.lin(20, 20, r = 8))
            addView(u.text((pl?.name ?: "IPTV") + " · " + a.playlist.channels.size, 15, C.T1, 500))
            if (many) addView(u.icon(R.drawable.ic_chevron_down, 20, C.T2), u.lin(20, 20, l = 4))
            if (!Repo.prefs.seen("playlists")) addView(u.newTag(size = 11), u.lin(l = 8))
            contentDescription = pl?.name
            if (many) setOnClickListener { playlistMenu() }
        }, u.lin(WRAP, 48))
        plRow.addView(View(a), u.lin(0, 1, 1f))
        plRow.addView(iconButton(R.drawable.ic_search, "Поиск") { openSearch() })
        plRow.addView(iconButton(R.drawable.ic_settings, "Настройки") { a.openSettings() })
    }

    private fun playlistMenu() {
        h.postDelayed({ Repo.prefs.markSeen("playlists") }, 4000)
        val items = Repo.playlists.value.map { p ->
            val bad = p.failed && p.id != Repo.activeId
            PopItem(p.name, if (p.id == Repo.activeId) R.drawable.ic_check else R.drawable.ic_list, sub = if (bad) "не загрузился" else if (p.count > 0) chCount(p.count) else "", off = bad) {
                a.activatePlaylist(p.id) { group = "all"; onData() }
            }
        } + PopItem(sep = true) + PopItem("Управлять плейлистами", R.drawable.ic_settings) { a.openSettings("playlists") }
        a.openPop("Плейлисты", items, 0, 0)
    }

    private fun renderTabs() {
        tabs.removeAllViews()
        for ((i, t) in listOf("Каналы", "Программа").withIndex()) {
            val sel = (i == 1) == epgTab
            tabs.addView(u.col(Gravity.CENTER_HORIZONTAL) {
                background = ripple()
                addView(u.text(t, 15, if (sel) C.T1 else C.T2, if (sel) 600 else 400), u.lin(t = 13))
                addView(View(a).apply { setBackgroundColor(if (sel) C.ACCENT else 0) }, u.lin(MATCH, 2, t = 12))
                contentDescription = t
                setOnClickListener { selectTab(i == 1) }
            }, u.lin(0, 48, 1f))
        }
    }

    private fun selectTab(epg: Boolean) {
        if (epg && searching) closeSearch()
        epgTab = epg
        if (epg) progCh = a.cur
        layout()
    }

    private fun chip(label: String, count: String, sel: Boolean, isNew: Boolean = false, click: () -> Unit): View = u.row(Gravity.CENTER) {
        background = if (sel) u.rect(C.PAPER, 16) else u.rect(C.S2, 16, C.LINE, 1)
        u.pad(this, 12, 0, 12, 0)
        addView(u.text(label, 13, if (sel) C.TI else C.T1, 500))
        if (count.isNotEmpty()) addView(u.text(count, 13, if (sel) C.TI2 else C.T3), u.lin(l = 6))
        if (isNew) addView(u.newTag(size = 10), u.lin(l = 6))
        contentDescription = label
        setOnClickListener { click() }
    }.also { it.layoutParams = u.lin(WRAP, 32, r = 8, t = 8) }

    private fun renderChips() {
        chips.removeAllViews()
        fun add(id: String, label: String, n: Int, isNew: Boolean = false) = chips.addView(chip(label, n.toString(), group == id, isNew) {
            group = id
            if (id == "recent") Repo.prefs.markSeen("recent")
            Repo.prefs.lastGroup = id
            onData()
            listView.scrollToPosition(list.indexOfFirst { it.key == a.cur?.key }.coerceAtLeast(0))
        })
        add("all", "Все", a.playlist.channels.size)
        add("fav", "Избранное", a.favList().size)
        add("recent", "Недавние", a.recentList().size, !Repo.prefs.seen("recent"))
        a.menu.filter { it.id.startsWith("g:") }.forEach { add(it.id, it.title, it.list.size) }
    }

    // ---------------------------------------------------------------- список каналов и поиск

    private sealed class ListItem {
        class ChannelItem(val ch: Channel, val name: CharSequence?, val from: List<Channel>?, val groupId: String) : ListItem()
        class EmptyItem(val icon: Int, val title: String, val text: String) : ListItem()
        class SectionItem(val name: String, val meta: String, val showNew: Boolean) : ListItem()
        class SearchItem(val found: Found) : ListItem()
    }

    private inner class ChannelListAdapter : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
        private var items: List<ListItem> = emptyList()

        @SuppressLint("NotifyDataSetChanged")
        fun submit(newItems: List<ListItem>) {
            items = newItems
            notifyDataSetChanged()
        }

        override fun getItemCount(): Int = items.size

        override fun getItemViewType(position: Int): Int = when (items[position]) {
            is ListItem.ChannelItem -> 0
            is ListItem.EmptyItem -> 1
            is ListItem.SectionItem -> 2
            is ListItem.SearchItem -> 3
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder = when (viewType) {
            0 -> ChannelVH()
            1 -> EmptyVH()
            2 -> SectionVH()
            else -> SearchItemVH()
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            val now = System.currentTimeMillis()
            when (val item = items[position]) {
                is ListItem.ChannelItem -> (holder as ChannelVH).bind(item, now)
                is ListItem.EmptyItem -> (holder as EmptyVH).bind(item)
                is ListItem.SectionItem -> (holder as SectionVH).bind(item)
                is ListItem.SearchItem -> (holder as SearchItemVH).bind(item, now)
            }
        }
    }

    /** Строка канала 64 dp: номер · логотип · название и передача · звезда (отдельная цель 48×48). */
    private inner class ChannelVH : RecyclerView.ViewHolder(
        u.row {
            background = ripple()
            minimumHeight = u.p(64)
            u.pad(this, 8, 0, 0, 0)
            layoutParams = RecyclerView.LayoutParams(MATCH, WRAP)
        }
    ) {
        private val root = itemView as LinearLayout
        private val num = u.text("", 13, C.T3).apply { gravity = Gravity.END }
        private val logo = u.logoView(56, 42)
        private val name = u.text("", 16, C.T1, 500)
        private val sub = u.text("", 13, C.T2)
        private val bar = u.bar(0f, C.TRACK, C.T3, 3)
        private val playingIcon = u.icon(R.drawable.ic_playing, 18, C.ACCENT)
        private val favIcon = u.icon(R.drawable.ic_star, 20, C.T2)
        private val favBtn = u.box {
            addView(favIcon, u.fr(20, 20, Gravity.CENTER))
            background = ripple()
            layoutParams = ViewGroup.LayoutParams(u.p(48), u.p(48))
        }
        private var boundCh: Channel? = null
        private var boundFrom: List<Channel>? = null
        private var boundGroup: String = "all"

        init {
            root.addView(num, u.lin(40, WRAP, r = 8))
            root.addView(logo, u.lin(56, 42, r = 12))
            root.addView(u.col {
                addView(name)
                addView(sub)
                addView(bar, u.lin(MATCH, 3, t = 4))
            }, u.lin(0, WRAP, 1f))
            root.addView(playingIcon, u.lin(18, 18, l = 8))
            root.addView(favBtn)
            favBtn.setOnClickListener { boundCh?.let { a.toggleFav(it) } }
            root.setOnClickListener { boundCh?.let { a.tuneTo(it, boundFrom ?: list, boundGroup); closeSide() } }
            root.setOnLongClickListener { val c = boundCh ?: return@setOnLongClickListener false; channelMenu(c); true }
        }

        fun bind(item: ListItem.ChannelItem, now: Long) {
            val c = item.ch
            boundCh = c
            boundFrom = item.from
            boundGroup = item.groupId
            val e = a.epg.forChannel(c)
            val p = e?.indexAt(now) ?: -1
            val playing = a.cur?.key == c.key
            val fav = a.isFav(c)
            if (num.text.toString() != c.numStr) num.text = c.numStr
            u.bindLogo(logo, c, 56, 42, 6)
            name.text = item.name ?: c.name
            val subStr = if (p >= 0) e!!.titles[p] else if (a.epg.byId.isNotEmpty()) "Нет телепрограммы" else c.group
            if (sub.text.toString() != subStr) sub.text = subStr
            sub.setTextColor(if (p >= 0) C.T2 else C.T3)
            if (p >= 0) {
                bar.visibility = View.VISIBLE
                bar.setProgress((now - e!!.starts[p]).toFloat() / (e.stops[p] - e.starts[p]).coerceAtLeast(1), C.TRACK, if (playing) C.ACCENT else C.T3)
            } else bar.visibility = View.GONE
            playingIcon.visibility = if (playing) View.VISIBLE else View.GONE
            favIcon.setImageResource(if (fav) R.drawable.ic_star_filled else R.drawable.ic_star)
            favIcon.setColorFilter(if (fav) C.ACCENT_SOFT else C.T2)
            favBtn.contentDescription = if (fav) "Убрать из избранного" else "В избранное"
            root.contentDescription = "${c.number}, ${c.name}" + if (p >= 0) ", сейчас: ${e!!.titles[p]}" else ""
        }
    }

    private inner class EmptyVH : RecyclerView.ViewHolder(
        u.col {
            u.pad(this, 24, 32, 24, 32)
            layoutParams = RecyclerView.LayoutParams(MATCH, WRAP)
        }
    ) {
        private val icon = u.icon(R.drawable.ic_alert, 32, C.T2)
        private val title = u.text("", 17, C.T1, 600, lines = 2)
        private val text = u.text("", 15, C.T2, lines = 3)

        init {
            val col = itemView as LinearLayout
            col.addView(icon, u.lin(32, 32))
            col.addView(title, u.lin(t = 12))
            col.addView(text, u.lin(t = 4))
        }

        fun bind(item: ListItem.EmptyItem) {
            if (item.icon != 0) {
                icon.visibility = View.VISIBLE
                icon.setImageResource(item.icon)
                (title.layoutParams as LinearLayout.LayoutParams).topMargin = u.p(12)
            } else {
                icon.visibility = View.GONE
                (title.layoutParams as LinearLayout.LayoutParams).topMargin = 0
            }
            title.text = item.title
            text.text = item.text
        }
    }

    private inner class SectionVH : RecyclerView.ViewHolder(
        u.row {
            u.pad(this, 16, 16, 16, 6)
            layoutParams = RecyclerView.LayoutParams(MATCH, WRAP)
        }
    ) {
        private val name = u.text("", 15, C.T1, 600)
        private val meta = u.text("", 13, C.T3, lines = 2)
        private val newTag = u.newTag(size = 10)

        init {
            val row = itemView as LinearLayout
            row.addView(name, u.lin(r = 8))
            row.addView(meta, u.lin(0, WRAP, 1f))
            row.addView(newTag, u.lin(l = 6))
        }

        fun bind(item: ListItem.SectionItem) {
            name.text = item.name
            meta.text = item.meta
            newTag.visibility = if (item.showNew) View.VISIBLE else View.GONE
        }
    }

    private inner class SearchItemVH : RecyclerView.ViewHolder(
        u.row {
            background = ripple()
            minimumHeight = u.p(56)
            u.pad(this, 16, 6, 16, 6)
            layoutParams = RecyclerView.LayoutParams(MATCH, WRAP)
        }
    ) {
        private val root = itemView as LinearLayout
        private val timeText = u.text("", 13, C.T2)
        private val typeIcon = u.icon(R.drawable.ic_folder, 20, C.T2)
        private val title = u.text("", 15, C.T1)
        private val sub = u.text("", 13, C.T2)
        private val recIcon = u.icon(R.drawable.ic_history, 18, C.T2)
        private var boundFound: Found? = null

        init {
            val left = u.box {
                addView(timeText, u.fr(WRAP, WRAP, Gravity.CENTER_VERTICAL))
                addView(typeIcon, u.fr(20, 20, Gravity.CENTER_VERTICAL))
            }
            root.addView(left, u.lin(48, WRAP, r = 8))
            root.addView(u.col {
                addView(title)
                addView(sub)
            }, u.lin(0, WRAP, 1f))
            root.addView(recIcon, u.lin(18, 18, l = 8))
            root.setOnClickListener {
                val f = boundFound ?: return@setOnClickListener
                val now = System.currentTimeMillis()
                hideKeyboard(searchField)
                a.resultChoose(f)
                if (f.type != "prog" || f.rec || f.start <= now) closeSearch()
            }
            root.setOnLongClickListener {
                val ch = boundFound?.ch ?: return@setOnLongClickListener false
                channelMenu(ch)
                true
            }
        }

        fun bind(item: ListItem.SearchItem, now: Long) {
            val f = item.found
            boundFound = f
            if (f.type == "prog") {
                timeText.visibility = View.VISIBLE
                typeIcon.visibility = View.GONE
                timeText.text = clock(f.start)
            } else {
                timeText.visibility = View.GONE
                typeIcon.visibility = View.VISIBLE
                typeIcon.setImageResource(if (f.type == "group") R.drawable.ic_folder else R.drawable.ic_list)
            }
            title.text = hl(f.title.ifEmpty { "Без названия" })
            val subStr = when (f.type) {
                "prog" -> f.ch!!.name + " · " + when {
                    f.start <= now && f.stop > now -> "идёт сейчас, до " + clock(f.stop)
                    f.rec -> "запись есть"
                    else -> dayTab(f.start, now).lowercase()
                }
                "group" -> chCount(a.menu.firstOrNull { it.id == f.id }?.list?.size ?: 0)
                else -> if (f.id == Repo.activeId) "Активный" else ""
            }
            if (subStr.isNotEmpty()) {
                sub.visibility = View.VISIBLE
                sub.text = subStr
            } else sub.visibility = View.GONE
            recIcon.visibility = if (f.rec) View.VISIBLE else View.GONE
            root.contentDescription = f.title
        }
    }

    private fun renderList() {
        val items = if (searching) buildSearchItems() else if (list.isEmpty()) {
            val (icon, t, x) = when (group) {
                "fav" -> Triple(R.drawable.ic_star, "В избранном пока пусто", "Нажмите звезду в строке канала, чтобы добавить его сюда.")
                "recent" -> Triple(R.drawable.ic_history, "Здесь появятся каналы, которые вы смотрели", "Последние 7 дней, до 20 каналов.")
                else -> Triple(R.drawable.ic_alert, "В плейлисте нет каналов", "Ссылка открылась, но в файле нет ни одного канала. Проверьте ссылку у провайдера.")
            }
            listOf(ListItem.EmptyItem(icon, t, x))
        } else list.map { ListItem.ChannelItem(it, null, null, group) }
        listAdapter.submit(items)
    }

    private fun channelMenu(c: Channel) {
        val fav = a.isFav(c)
        val items = arrayListOf(
            PopItem("Смотреть", R.drawable.ic_play) { a.tuneTo(c, list, group) },
            PopItem(if (fav) "Убрать из избранного" else "Добавить в избранное", if (fav) R.drawable.ic_star_filled else R.drawable.ic_star) { a.toggleFav(c) })
        if (a.epg.forChannel(c) != null) items += PopItem("Программа канала", R.drawable.ic_guide) { showProgramme(c, 0) }
        if (tablet && a.epg.byId.isNotEmpty()) items += PopItem("Найти в сетке телепрограммы", R.drawable.ic_grid) { openGrid(c) }
        if (a.cur?.key == c.key) items += PopItem("Параметры потока", R.drawable.ic_frame) { a.openStreamOptions() }
        a.openPop(c.name + " · " + c.number, items, 0, 0)
    }

    private fun openSearch() {
        if (!portrait && !tablet) return
        if (epgTab && !wide) { epgTab = false; layout() }
        searching = true
        a.query = ""; a.runSearch()
        chipsScroll.visibility = View.GONE
        searchBar.visibility = View.VISIBLE
        searchField.setText("")
        searchField.requestFocus()
        (a.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(searchField, 0)
        renderList()
    }

    private fun closeSearch() {
        searching = false
        a.query = ""; a.runSearch() // истории запросов нет; отменяет отложенный поиск
        hideKeyboard(searchField)
        searchField.clearFocus()
        searchBar.visibility = View.GONE
        chipsScroll.visibility = View.VISIBLE
        renderList()
    }

    private fun hideKeyboard(v: View) = (a.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(v.windowToken, 0)

    private fun hl(text: String): CharSequence {
        val q = a.query.trim()
        val at = text.lowercase().replace('ё', 'е').indexOf(q.lowercase().replace('ё', 'е'))
        if (q.isEmpty() || at < 0) return text
        return SpannableString(text).apply {
            setSpan(StyleSpan(android.graphics.Typeface.BOLD), at, at + q.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(UnderlineSpan(), at, at + q.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    /** Результаты поиска по разделам: плоский снимок элементов для RecyclerView. */
    private fun buildSearchItems(): List<ListItem> {
        val out = ArrayList<ListItem>()
        if (a.query.isBlank()) return out
        if (a.found.isEmpty() && a.foundSections.none { it.status.isNotEmpty() }) {
            out += ListItem.EmptyItem(0, "Ничего не нашлось", "Попробуйте короче или наберите номер канала цифрами.")
            return out
        }
        for (s in a.foundSections) {
            val meta = if (s.status.isNotEmpty()) s.status else listOf(s.note, if (s.count > 0) s.count.toString() else "не найдено").filter { it.isNotEmpty() }.joinToString(" · ")
            out += ListItem.SectionItem(s.name, meta, s.isNew.isNotEmpty() && s.count > 0 && !Repo.prefs.seen(s.isNew))
            for (i in s.from until s.from + s.count) {
                val f = a.found[i]
                if (f.type == "ch") out += ListItem.ChannelItem(f.ch!!, hl(f.ch.name), a.playlist.channels, "all")
                else out += ListItem.SearchItem(f)
            }
        }
        h.postDelayed({ Repo.prefs.markSeen("progsearch") }, 4000)
        return out
    }

    fun showGroup(id: String) { closeSearch(); group = id; epgTab = false; layout() }

    // ---------------------------------------------------------------- программа

    private sealed class ProgItem {
        class Empty(val title: String, val text: String) : ProgItem()
        class Entry(val prog: Prog, val ch: Channel?) : ProgItem()
        object Footer : ProgItem()
    }

    private inner class ProgListAdapter : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
        private var items: List<ProgItem> = emptyList()

        @SuppressLint("NotifyDataSetChanged")
        fun submit(newItems: List<ProgItem>) {
            items = newItems
            notifyDataSetChanged()
        }

        override fun getItemCount(): Int = items.size

        override fun getItemViewType(position: Int): Int = when (items[position]) {
            is ProgItem.Empty -> 0
            is ProgItem.Entry -> 1
            ProgItem.Footer -> 2
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder = when (viewType) {
            0 -> ProgEmptyVH()
            1 -> ProgVH()
            else -> ProgFooterVH()
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            when (val item = items[position]) {
                is ProgItem.Empty -> (holder as ProgEmptyVH).bind(item)
                is ProgItem.Entry -> (holder as ProgVH).bind(item, System.currentTimeMillis())
                ProgItem.Footer -> Unit
            }
        }
    }

    private inner class ProgEmptyVH : RecyclerView.ViewHolder(
        u.col {
            u.pad(this, 16, 24, 16, 24)
            layoutParams = RecyclerView.LayoutParams(MATCH, WRAP)
        }
    ) {
        private val title = u.text("", 17, C.T1, 600, lines = 2)
        private val text = u.text("", 15, C.T2, lines = 2)

        init {
            val col = itemView as LinearLayout
            col.addView(title)
            col.addView(text, u.lin(t = 4))
        }

        fun bind(item: ProgItem.Empty) {
            title.text = item.title
            if (item.text.isNotEmpty()) { text.visibility = View.VISIBLE; text.text = item.text }
            else text.visibility = View.GONE
        }
    }

    private inner class ProgVH : RecyclerView.ViewHolder(
        u.row(Gravity.CENTER_VERTICAL) {
            background = ripple()
            minimumHeight = u.p(52)
            u.pad(this, 16, 6, 16, 6)
            layoutParams = RecyclerView.LayoutParams(MATCH, WRAP)
        }
    ) {
        private val root = itemView as LinearLayout
        private val time = u.text("", 13, C.T2)
        private val title = u.text("", 15, C.T1, 400)
        private val bar = u.bar(0f, C.TRACK, C.ACCENT, 3)
        private val desc = u.text("", 13, C.T2, lines = 3)
        private val liveBadge = u.row {
            addView(View(a).apply { background = u.rect(C.ACCENT, 4) }, u.lin(8, 8, r = 4))
            addView(u.text("Эфир", 12, C.ACCENT, 600))
        }
        private val archIcon = u.icon(R.drawable.ic_history, 18, C.T2)
        private var boundProg: Prog? = null
        private var boundCh: Channel? = null

        init {
            root.addView(time, u.lin(48, WRAP, r = 12))
            root.addView(u.col {
                addView(title)
                addView(bar, u.lin(MATCH, 3, t = 4))
                addView(desc, u.lin(t = 4))
            }, u.lin(0, WRAP, 1f))
            root.addView(liveBadge, u.lin(l = 8))
            root.addView(archIcon, u.lin(18, 18, l = 8))
            root.setOnClickListener { val p = boundProg; val ch = boundCh; if (p != null && ch != null) a.chooseProgramme(p, ch) }
        }

        fun bind(item: ProgItem.Entry, now: Long) {
            val p = item.prog
            boundProg = p
            boundCh = item.ch
            val isNow = p.start <= now && p.stop > now
            val past = p.stop <= now
            val tm = clock(p.start)
            if (time.text.toString() != tm) time.text = tm
            if (title.text.toString() != p.title) title.text = p.title
            title.setTextColor(if (past) C.T2 else C.T1)
            title.typeface = u.font(if (isNow) 500 else 400)
            if (isNow) {
                bar.visibility = View.VISIBLE
                bar.setProgress((now - p.start).toFloat() / (p.stop - p.start).coerceAtLeast(1), C.TRACK, C.ACCENT)
            } else bar.visibility = View.GONE
            if (isNow && p.desc.isNotEmpty()) {
                desc.visibility = View.VISIBLE
                if (desc.text.toString() != p.desc) desc.text = p.desc
            } else desc.visibility = View.GONE
            liveBadge.visibility = if (isNow) View.VISIBLE else View.GONE
            archIcon.visibility = if (!isNow && past && p.arch) View.VISIBLE else View.GONE
            root.contentDescription = "$tm, ${p.title}"
        }
    }

    private inner class ProgFooterVH : RecyclerView.ViewHolder(
        u.text("Прошедшие передачи с часами — можно смотреть в записи.", 12, C.T3, lines = 2).apply {
            u.pad(this, 16, 12, 16, 16)
            layoutParams = RecyclerView.LayoutParams(MATCH, WRAP)
        }
    )

    private fun submitProg(ch: Channel?) {
        val items = if (a.prog.isEmpty()) {
            listOf(
                ProgItem.Empty(
                    if (a.epgLoading) a.epgStatus.ifEmpty { "Загружаю программу…" } else "Для этого канала телепрограммы нет",
                    if (a.epgLoading) "" else "Провайдер не передаёт расписание. Канал можно смотреть.",
                )
            )
        } else {
            val out = ArrayList<ProgItem>(a.prog.size + 1)
            for (p in a.prog) out += ProgItem.Entry(p, ch)
            out += ProgItem.Footer
            out
        }
        progAdapter.submit(items)
    }

    fun showProgramme(ch: Channel, start: Long) {
        if (searching) closeSearch()
        progCh = ch
        epgTab = true
        layout()
        if (start > 0) {
            a.loadProg(ch, dayStart(start))
            renderProg()
            a.prog.indexOfFirst { it.start == start }.takeIf { it >= 0 }?.let { progView.scrollToPosition(it) }
        }
    }

    private fun renderProg() {
        if (!::progCol.isInitialized || progCol.visibility != View.VISIBLE) return
        val ch = progCh ?: a.cur
        val day = if (a.epgCh?.key == ch?.key) a.day else null
        a.loadProg(ch, day)
        progTop.removeAllViews()
        progTop.addView(u.text("Программа", 15, C.T1, 600), u.lin(r = 8))
        if (ch != null) progTop.addView(u.text(ch.name + if (ch.hasArchive) " · записи за ${plural(ch.catchupDays, "день", "дня", "дней")}" else "", 13, C.T2), u.lin(0, WRAP, 1f))
        if (tablet && a.epg.byId.isNotEmpty()) progTop.addView(a.button("Сетка", R.drawable.ic_grid).apply { setOnClickListener { openGrid(ch) } }, u.lin(WRAP, 40))
        progDays.removeAllViews()
        val now = System.currentTimeMillis()
        a.days.forEach { d -> progDays.addView(chip(dayTab(d, now), "", d == a.day) { a.loadProg(ch, d); renderProg() }) }
        submitProg(ch)
        if (a.day == dayStart(now)) progView.scrollToPosition((a.pi - 1).coerceAtLeast(0))
    }

    // ---------------------------------------------------------------- видео: касание показывает инфо и панель

    private val hideTask = Runnable { hideOverlay() }

    private fun tapVideo() {
        if (a.state == "error" || a.state == "noimage") { a.retryPlay(); return }
        if (overlay.visibility == View.VISIBLE) hideOverlay() else showOverlay()
    }

    fun showInfo() = showOverlay()

    private fun showOverlay(rearm: Boolean = true) {
        val ch = a.cur ?: return
        val now = System.currentTimeMillis()
        val e = a.epg.forChannel(ch)
        val p = e?.indexAt(now) ?: -1
        overlay.removeAllViews()
        overlay.setOnClickListener { hideOverlay() }
        overlay.addView(View(a).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0, 0x9E000000.toInt())) }, u.fr(MATCH, MATCH))
        val arch = a.arch
        overlay.addView(u.col {
            u.pad(this, 16, 0, 8, 8)
            addView(u.row {
                addView(u.logo(ch, 40, 30, 4), u.lin(40, 30, r = 12))
                addView(u.col {
                    addView(u.text("${ch.number} · ${ch.name}", 16, C.T1, 600))
                    addView(u.text(arch?.let { "Запись · " + whenText(it.start, now) + " · " + it.title } ?: if (p >= 0) clock(e!!.starts[p]) + " – " + clock(e.stops[p]) + "  " + e.titles[p] else "Для этого канала нет телепрограммы", 13, C.T2))
                }, u.lin(0, WRAP, 1f))
            })
            if (arch != null) addView(scrubber(), u.lin(MATCH, 48))
            addView(u.row {
                if (arch != null) {
                    addView(iconButton(R.drawable.ic_rewind, "−30 с") { a.seek(-30); showOverlay() })
                    addView(iconButton(if (a.paused) R.drawable.ic_play else R.drawable.ic_pause, if (a.paused) "Продолжить" else "Пауза") { a.togglePause() })
                    addView(iconButton(R.drawable.ic_forward, "+30 с") { a.seek(30); showOverlay() })
                    addView(a.button("Вернуться в эфир", R.drawable.ic_back).apply { setOnClickListener { a.goLive() } }, u.lin(WRAP, 40, l = 8))
                } else {
                    if (!portrait && !tablet) addView(iconButton(R.drawable.ic_list, "Каналы") { openSide() })
                    addView(iconButton(R.drawable.ic_chevron_down, "Пред.") { a.zap(-1) })
                    addView(iconButton(R.drawable.ic_chevron_up, "След.") { a.zap(1) })
                    val fav = a.isFav(ch)
                    addView(iconButton(if (fav) R.drawable.ic_star_filled else R.drawable.ic_star, if (fav) "Убрать из избранного" else "В избранное", color = if (fav) C.ACCENT_SOFT else C.T1) { a.toggleFav(ch); showOverlay() })
                }
                addView(View(a), u.lin(0, 1, 1f))
                addView(iconButton(R.drawable.ic_frame, "Параметры потока") { hideOverlay(); a.openStreamOptions() })
                val full = !portrait && !tablet
                addView(iconButton(if (full) R.drawable.ic_exit_fs else R.drawable.ic_fullscreen, if (full) "Выйти из полноэкранного режима" else "На весь экран") { toggleFull() })
            }, u.lin(MATCH, 48))
        }, u.fr(MATCH, WRAP, Gravity.BOTTOM))
        overlay.visibility = View.VISIBLE
        if (rearm) { h.removeCallbacks(hideTask); if (!(a.arch != null && a.paused)) h.postDelayed(hideTask, 4000) }
    }

    private fun hideOverlay() { h.removeCallbacks(hideTask); overlay.visibility = View.GONE }

    /** Шкала записи: перетаскивание бегунка (область касания 48 dp), время над бегунком во время жеста. */
    @SuppressLint("ClickableViewAccessibility")
    private fun scrubber(): View {
        val len = a.archLength().coerceAtLeast(1)
        val pos = a.position().coerceAtMost(len)
        val label = u.text("", 12, C.T1, 600)
        val bar = u.bar(pos.toFloat() / len, C.TRACK, C.ACCENT, 4)
        return u.box {
            addView(label, u.fr(WRAP, WRAP))
            addView(u.row {
                addView(u.text(duration(pos), 12, C.T2), u.lin(r = 8))
                addView(bar, u.lin(0, 4, 1f))
                addView(u.text("−" + duration(len - pos), 12, C.T2), u.lin(l = 8))
            }, u.fr(MATCH, WRAP, Gravity.CENTER_VERTICAL))
            setOnTouchListener { v, ev ->
                val x0 = bar.left.toFloat()
                val part = ((ev.x - x0) / bar.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                h.removeCallbacks(hideTask)
                when (ev.action) {
                    MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> { label.text = duration((part * len).toLong()); label.translationX = ev.x - label.width / 2f }
                    MotionEvent.ACTION_UP -> { a.player.seekTo((part * len * 1000).toLong()); label.text = ""; h.postDelayed(hideTask, 4000); v.performClick() }
                }
                true
            }
        }
    }

    private fun toggleFull() {
        a.requestedOrientation = if (!portrait && !tablet) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT else ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        // После поворота руками возвращаем свободный поворот
        h.postDelayed({ a.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_USER }, 3000)
    }

    /** Горизонтально на телефоне: список каналов поверх видео по кнопке «Каналы». */
    private fun openSide() {
        hideOverlay()
        val adapter = sideAdapter ?: ChannelListAdapter().also { sideAdapter = it }
        val rv = sideRv ?: RecyclerView(a).apply {
            setBackgroundColor(C.BG)
            layoutManager = LinearLayoutManager(a)
            itemAnimator = null
            this.adapter = adapter
            isClickable = true
        }.also {
            sideRv = it
            sidePanel.removeAllViews()
            sidePanel.addView(it, u.fr(360, MATCH))
        }
        adapter.submit(list.map { ListItem.ChannelItem(it, null, list, group) })
        rv.scrollToPosition(list.indexOfFirst { it.key == a.cur?.key }.coerceAtLeast(0))
        sidePanel.visibility = View.VISIBLE
    }

    private fun closeSide() { sidePanel.visibility = View.GONE }

    // ---------------------------------------------------------------- сетка на планшете (SPEC 3.4)

    private class TabletCellHolder(
        val col: LinearLayout,
        val title: TextView,
        val time: TextView,
        val bgPast: Drawable,
        val bgNow: Drawable,
        val bgNorm: Drawable,
        var lastW: Int = -1,
        var lastL: Int = -1,
        var boundCh: Channel? = null,
        var boundProg: Programme? = null,
        var boundArch: Boolean = false,
    )

    private class GridRowVH(
        root: LinearLayout,
        val num: TextView,
        val name: TextView,
        val hScroll: SyncHScroll,
        val track: FrameLayout,
        val nowLine: View,
        val cellPool: ArrayList<TabletCellHolder>,
        var boundCh: Channel? = null,
    ) : RecyclerView.ViewHolder(root)

    private fun openGrid(focus: Channel?) {
        if (!tablet) return
        val now = System.currentTimeMillis()
        val t0 = now - now % (30 * MIN) - 60 * MIN
        val t1 = t0 + 12 * 60 * MIN
        val perMin = 4f // dp в минуту
        val rows = a.listOf(group) ?: a.playlist.channels
        val nowX = ((now - t0) / MIN * perMin).toInt()
        val timeW = ((t1 - t0) / MIN * perMin).toInt()
        h.postDelayed({ Repo.prefs.markSeen("grid") }, 4000)
        gridLayer.removeAllViews()

        var gridScrollX = u.p(maxOf(0, nowX - 120))
        var syncingScroll = false
        lateinit var scaleScroll: SyncHScroll
        lateinit var gridRv: RecyclerView

        fun syncAllHScroll(x: Int, source: SyncHScroll) {
            if (syncingScroll) return
            syncingScroll = true
            gridScrollX = x
            if (scaleScroll !== source && scaleScroll.scrollX != x) scaleScroll.scrollTo(x, 0)
            for (i in 0 until gridRv.childCount) {
                val vh = gridRv.getChildViewHolder(gridRv.getChildAt(i)) as? GridRowVH ?: continue
                if (vh.hScroll !== source && vh.hScroll.scrollX != x) vh.hScroll.scrollTo(x, 0)
            }
            syncingScroll = false
        }

        fun createCell(track: FrameLayout, nowLine: View): TabletCellHolder {
            val title = u.text("", 13, C.T1)
            val time = u.text("", 12, C.T3)
            val col = u.col {
                u.pad(this, 10, 8, 10, 0)
                addView(title)
                addView(time)
            }
            val holder = TabletCellHolder(
                col = col, title = title, time = time,
                bgPast = u.rect(0, 8, C.S2, 1), bgNow = u.rect(C.S2, 8, C.LINE_CTL, 1), bgNorm = u.rect(C.S1, 8, C.LINE, 1),
            )
            col.setOnClickListener {
                gridLayer.visibility = View.GONE
                val ch = holder.boundCh ?: return@setOnClickListener
                val pr = holder.boundProg
                if (holder.boundArch && pr != null) a.play(ch, pr) else a.tuneTo(ch, rows, group)
            }
            track.addView(col, u.fr(100, 56, l = 0, t = 4))
            nowLine.bringToFront()
            return holder
        }

        fun placeCell(hld: TabletCellHolder, w: Int, left: Int) {
            val wPx = u.p(w)
            val lPx = u.p(left)
            if (hld.lastW != wPx || hld.lastL != lPx) {
                val lp = hld.col.layoutParams as FrameLayout.LayoutParams
                lp.width = wPx
                lp.leftMargin = lPx
                hld.col.layoutParams = lp
                hld.lastW = wPx; hld.lastL = lPx
            }
        }

        val scale = u.box()
        var t = t0
        while (t < t1) {
            scale.addView(u.text(clock(t), 12, C.T3, 500), u.fr(WRAP, WRAP, l = ((t - t0) / MIN * perMin).toInt(), t = 8))
            t += 30 * MIN
        }
        scaleScroll = SyncHScroll(a).apply {
            addView(scale, FrameLayout.LayoutParams(u.p(timeW), u.p(32)))
            onScrollX = { x -> syncAllHScroll(x, this) }
        }

        val gridAdapter = object : RecyclerView.Adapter<GridRowVH>() {
            override fun getItemCount(): Int = rows.size

            override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): GridRowVH {
                val num = u.text("", 12, C.T3).apply { gravity = Gravity.END }
                val name = u.text("", 14, C.T1, 500)
                val nameBox = u.row {
                    u.pad(this, 8, 0, 8, 0)
                    background = ripple()
                    addView(num, u.lin(38, WRAP, r = 8))
                    addView(name, u.lin(0, WRAP, 1f))
                }
                val track = u.box()
                val nowLine = View(a).apply { setBackgroundColor(C.ACCENT) }
                track.addView(nowLine, u.fr(2, 64, l = nowX))
                val hScroll = SyncHScroll(a).apply {
                    addView(track, FrameLayout.LayoutParams(u.p(timeW), u.p(64)))
                }
                hScroll.onScrollX = { x -> syncAllHScroll(x, hScroll) }
                val root = u.row {
                    layoutParams = RecyclerView.LayoutParams(MATCH, u.p(64))
                    addView(nameBox, u.lin(200, MATCH))
                    addView(hScroll, u.lin(0, MATCH, 1f))
                }
                val vh = GridRowVH(root, num, name, hScroll, track, nowLine, ArrayList())
                nameBox.setOnClickListener {
                    gridLayer.visibility = View.GONE
                    vh.boundCh?.let { a.tuneTo(it, rows, group) }
                }
                return vh
            }

            override fun onBindViewHolder(holder: GridRowVH, position: Int) {
                val c = rows[position]
                holder.boundCh = c
                if (holder.num.text.toString() != c.numStr) holder.num.text = c.numStr
                if (holder.name.text.toString() != c.name) holder.name.text = c.name
                holder.name.setTextColor(if (a.cur?.key == c.key) C.ACCENT else C.T1)

                val e = a.epg.forChannel(c)
                var used = 0
                if (e == null) {
                    val hld = if (used < holder.cellPool.size) holder.cellPool[used] else createCell(holder.track, holder.nowLine).also { holder.cellPool += it }
                    used++
                    hld.col.visibility = View.VISIBLE
                    hld.col.background = hld.bgPast
                    placeCell(hld, timeW - 4, 0)
                    hld.title.visibility = View.VISIBLE
                    val noEpg = "Нет телепрограммы — канал можно смотреть, расписания нет"
                    if (hld.title.text.toString() != noEpg) hld.title.text = noEpg
                    hld.title.setTextColor(C.T3)
                    hld.time.visibility = View.GONE
                    hld.col.contentDescription = "Нет телепрограммы"
                    hld.boundCh = c; hld.boundProg = null; hld.boundArch = false
                } else {
                    var k = e.firstEndingAfter(t0)
                    while (k < e.size && e.starts[k] < t1) {
                        val s = maxOf(e.starts[k], t0)
                        val en = minOf(e.stops[k], t1)
                        val w = ((en - s) / MIN * perMin).toInt() - 4
                        if (w > 4) {
                            val hld = if (used < holder.cellPool.size) holder.cellPool[used] else createCell(holder.track, holder.nowLine).also { holder.cellPool += it }
                            used++
                            val isNow = e.starts[k] <= now && e.stops[k] > now
                            val past = e.stops[k] <= now
                            val arch = past && c.hasArchive && e.starts[k] >= now - c.catchupDays * DAY
                            val progTitle = e.titles[k]
                            hld.col.visibility = View.VISIBLE
                            hld.col.background = if (past) hld.bgPast else if (isNow) hld.bgNow else hld.bgNorm
                            placeCell(hld, w, ((s - t0) / MIN * perMin).toInt())
                            when {
                                w >= 115 -> {
                                    hld.title.visibility = View.VISIBLE
                                    val tStr = (if (e.starts[k] < t0) "← " else "") + progTitle
                                    if (hld.title.text.toString() != tStr) hld.title.text = tStr
                                    hld.title.setTextColor(if (past) C.T2 else C.T1)
                                    hld.time.visibility = View.VISIBLE
                                    val tm = clock(e.starts[k]) + "–" + clock(e.stops[k])
                                    if (hld.time.text.toString() != tm) hld.time.text = tm
                                }
                                w >= 80 -> {
                                    hld.title.visibility = View.GONE
                                    hld.time.visibility = View.VISIBLE
                                    val tm = "до " + clock(e.stops[k])
                                    if (hld.time.text.toString() != tm) hld.time.text = tm
                                }
                                else -> {
                                    hld.title.visibility = View.GONE
                                    hld.time.visibility = View.GONE
                                }
                            }
                            hld.col.contentDescription = progTitle
                            hld.boundCh = c
                            hld.boundProg = Programme(e.starts[k], e.stops[k], progTitle)
                            hld.boundArch = arch
                        }
                        k++
                    }
                }
                for (uIdx in used until holder.cellPool.size) holder.cellPool[uIdx].col.visibility = View.GONE
                if (holder.hScroll.scrollX != gridScrollX) holder.hScroll.scrollTo(gridScrollX, 0)
            }

            override fun onViewAttachedToWindow(holder: GridRowVH) {
                super.onViewAttachedToWindow(holder)
                holder.hScroll.post { if (holder.hScroll.scrollX != gridScrollX) holder.hScroll.scrollTo(gridScrollX, 0) }
            }
        }

        gridRv = RecyclerView(a).apply {
            layoutManager = LinearLayoutManager(a)
            adapter = gridAdapter
            itemAnimator = null
        }

        gridLayer.addView(u.col {
            addView(u.row {
                u.pad(this, 8, 0, 16, 0)
                addView(iconButton(R.drawable.ic_chevron_left, "Назад") { gridLayer.visibility = View.GONE })
                addView(u.text("Телепрограмма", 18, C.T1, 600), u.lin(l = 4))
                if (!Repo.prefs.seen("grid")) addView(u.newTag(size = 11), u.lin(l = 8))
                addView(View(a), u.lin(0, 1, 1f))
                addView(u.text(a.menuTitle(group), 14, C.T2))
            }, u.lin(MATCH, 56))
            addView(u.row {
                addView(View(a), u.lin(200, 32))
                addView(scaleScroll, u.lin(0, 32, 1f))
            }, u.lin(MATCH, 32))
            addView(gridRv, u.lin(MATCH, 0, 1f))
        }, u.fr(MATCH, MATCH))
        gridLayer.visibility = View.VISIBLE
        scaleScroll.post {
            scaleScroll.scrollTo(gridScrollX, 0)
            syncAllHScroll(gridScrollX, scaleScroll)
        }
        val row = rows.indexOfFirst { it.key == focus?.key }
        if (row > 3) gridRv.scrollToPosition((row - 3).coerceAtLeast(0))
    }

    /** Системный «назад»: снимает поиск, сетку, список поверх видео, вкладку программы; иначе — выход. */
    fun onBack(): Boolean = when {
        gridLayer.visibility == View.VISIBLE -> { gridLayer.visibility = View.GONE; true }
        sidePanel.visibility == View.VISIBLE -> { closeSide(); true }
        searching -> { closeSearch(); true }
        a.arch != null -> { a.goLive(); true }
        epgTab && !wide -> { selectTab(false); true }
        else -> false
    }
}
