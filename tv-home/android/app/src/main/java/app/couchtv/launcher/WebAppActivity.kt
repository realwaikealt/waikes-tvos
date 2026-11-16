package app.couchtv.launcher

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.IntentFilter
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.SystemClock
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.ConsoleMessage
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.util.Base64
import org.json.JSONObject
import org.json.JSONTokener
import android.widget.TextView
import java.io.ByteArrayInputStream

/**
 * A web app: one website full screen with a TV remote pointer, and no popups. Anything on the page
 * that tries to open another window, leave the site, start a download or open another app is
 * refused, and the ad and adult lists (assets/blocklist.txt) stop the requests themselves.
 *
 * Remote: arrows move the pointer (hold to go faster), OK clicks, up and down at the screen edge
 * scroll the page, Back goes back a page and then closes, Menu hides or shows the pointer.
 */
class WebAppActivity : Activity() {

    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private lateinit var cursor: CursorView
    private lateinit var note: TextView
    private val ui = Handler(Looper.getMainLooper())
    private var startUrl = ""
    private var allowedHosts: List<String> = emptyList()
    private var customView: View? = null
    private var customCallback: WebChromeClient.CustomViewCallback? = null
    private var blockedCount = 0
    private var cursorOn = true
    private val prefs by lazy { getSharedPreferences("webapps", Context.MODE_PRIVATE) }
    private var hostKey = "site"
    private var pointerMode = false           // false = jump between buttons, true = free pointer
    private var widthIdx = 3
    private var desktop = true
    private var lite = true
    private var liteLabel: TextView? = null
    private var defaultUa = ""
    private lateinit var toolbar: LinearLayout
    private lateinit var kbd: LinearLayout
    private lateinit var kbdText: TextView
    private lateinit var kbdLabel: TextView
    private val typed = StringBuilder()
    private var kbdOpen = false
    private var toolbarOpen = false
    private var navJs = ""
    private var okLongFired = false
    private var okPending = false
    private var modeLabel: TextView? = null
    private var uaLabel: TextView? = null
    private var zoomLabel: TextView? = null
    private var lastKey = 0
    private var heldSince = 0L

    private val blocklist: Blocklist by lazy {
        Blocklist(try { assets.open("blocklist.txt").bufferedReader().readLines() } catch (e: Exception) { emptyList() })
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        startUrl = intent.getStringExtra("url").orEmpty()
        allowedHosts = (intent.getStringExtra("hosts") ?: "").split(",").map { it.trim() }.filter { it.isNotEmpty() }
        hostKey = (Blocklist.hostOf(startUrl) ?: "site").replace(Regex("[^A-Za-z0-9.]"), "_")
        desktop = prefs.getBoolean("$hostKey.desktop", intent.getBooleanExtra("desktop", true))
        pointerMode = prefs.getString("$hostKey.mode", "focus") == "pointer"
        widthIdx = prefs.getInt("$hostKey.width", 3).coerceIn(0, WIDTHS.size - 1)
        lite = prefs.getBoolean("$hostKey.lite", true)
        navJs = try { assets.open("webnav.js").bufferedReader().readText() } catch (e: Exception) { "" }

        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        web = WebView(this)
        setUpWebView(web, desktop)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        cursor = CursorView(this)
        root.addView(cursor, FrameLayout.LayoutParams(-1, -1))
        cursorOn = pointerMode
        note = TextView(this).apply {
            setTextColor(Ui.TEXT)
            typeface = Ui.font(this@WebAppActivity, 560)
            setTextSize(TypedValue.COMPLEX_UNIT_PX, Ui.sp(this@WebAppActivity, 22))
            gravity = Gravity.CENTER
            setPadding(Ui.px(this@WebAppActivity, 32), Ui.px(this@WebAppActivity, 16), Ui.px(this@WebAppActivity, 32), Ui.px(this@WebAppActivity, 18))
            maxWidth = Ui.px(this@WebAppActivity, 1240)
            background = Ui.panel(this@WebAppActivity, 32, 0xF0221820.toInt())
            visibility = View.GONE
        }
        root.addView(note, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = Ui.px(this@WebAppActivity, 48) })
        buildToolbar()
        buildKeyboard()
        setContentView(root)
        hideBars()
        // The phone's commands arrive as a broadcast sent through ADB, so the receiver has to be open to other senders.
        // Android 14 refuses (and the screen crashed) unless that is said out loud.
        if (android.os.Build.VERSION.SDK_INT >= 33) registerReceiver(remote, IntentFilter(ACTION), Context.RECEIVER_EXPORTED)
        else registerReceiver(remote, IntentFilter(ACTION))

        if (!Blocklist.isWebScheme(startUrl) || blocklist.isBlocked(startUrl)) {
            web.loadDataWithBaseURL(null, blockedPage(startUrl), "text/html", "utf-8", null)
        } else {
            web.loadUrl(startUrl)
        }
        flash(if (pointerMode) "Pointer: arrows move it, OK clicks. Hold OK to jump between buttons. Menu: tools" else "Arrows jump between buttons. OK selects. Hold OK for a free pointer. Menu: tools", 5000)
    }

    @Suppress("SetJavaScriptEnabled")
    private fun setUpWebView(w: WebView, desktop: Boolean) {
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(true)      // so onCreateWindow is called, and can say no
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            allowFileAccess = false
            allowContentAccess = false
            loadWithOverviewMode = true
            useWideViewPort = true
            cacheMode = WebSettings.LOAD_DEFAULT
            defaultUa = userAgentString
            if (desktop) userAgentString = desktopUa(defaultUa)
        }
        w.isFocusable = false
        w.setDownloadListener { _, _, _, _, _ -> flash("Downloads are blocked here.", 2500) }
        w.webChromeClient = object : WebChromeClient() {
            // every popup, new tab and window.open: no
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message?): Boolean {
                count("A popup was blocked")
                return false
            }

            override fun onShowCustomView(view: View, cb: CustomViewCallback) {
                if (customView != null) { cb.onCustomViewHidden(); return }
                customView = view
                customCallback = cb
                root.addView(view, root.indexOfChild(cursor), FrameLayout.LayoutParams(-1, -1))
                web.visibility = View.INVISIBLE
            }

            override fun onHideCustomView() { leaveFullscreen() }

            override fun onJsAlert(v: WebView, url: String, message: String, r: JsResult): Boolean { r.cancel(); count("A pop-up message was blocked"); return true }
            override fun onJsConfirm(v: WebView, url: String, message: String, r: JsResult): Boolean { r.cancel(); return true }
            override fun onJsPrompt(v: WebView, url: String, message: String, d: String?, r: JsPromptResult): Boolean { r.cancel(); return true }
            override fun onConsoleMessage(m: ConsoleMessage): Boolean = true
        }
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val url = req.url.toString()
                if (!req.isForMainFrame) return false
                return when {
                    !Blocklist.isWebScheme(url) -> { count("Opening another app was blocked"); true }
                    blocklist.isBlocked(url) -> { showBlocked(view, url); true }
                    !Blocklist.sameSite(startUrl, url, allowedHosts) && !Blocklist.sameSite(view.url ?: startUrl, url, allowedHosts) -> {
                        count("A redirect to another site was blocked"); true
                    }
                    else -> false
                }
            }

            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? {
                val url = req.url.toString()
                if (blocklist.isBlocked(url)) {
                    ui.post { blockedCount++ }
                    return if (req.isForMainFrame) {
                        WebResourceResponse("text/html", "utf-8", ByteArrayInputStream(blockedPage(url).toByteArray()))
                    } else {
                        WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                    }
                }
                // shouldOverrideUrlLoading is never asked about a form that is POSTed, so a page could leave the
                // site that way. Every page load passes here, so the same "stay on the site" rule is kept here too.
                if (req.isForMainFrame && Blocklist.isWebScheme(url) && !Blocklist.sameSite(startUrl, url, allowedHosts)) {
                    count("A redirect to another site was blocked")
                    return WebResourceResponse("text/html", "utf-8", ByteArrayInputStream(blockedPage(url).toByteArray()))
                }
                return null
            }

            // The page crashed or ran out of memory. Without this the whole app (home screen, screen guard and
            // remote buttons with it) is killed; close just this screen instead. onDestroy clears the page away.
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                finish()
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) { view.evaluateJavascript(GUARD_JS, null); inject(view) }
            override fun onPageFinished(view: WebView, url: String) { view.evaluateJavascript(GUARD_JS, null); inject(view) }
        }
    }

    private fun showBlocked(view: WebView, url: String) {
        blockedCount++
        view.loadDataWithBaseURL(null, blockedPage(url), "text/html", "utf-8", null)
    }

    private fun blockedPage(url: String): String {
        val host = Blocklist.hostOf(url) ?: ""
        val safe = host.replace("<", "").replace(">", "").replace("&", "").replace("\"", "")
        return "<html><head><meta name=viewport content=\"width=device-width,initial-scale=1\"></head>" +
            "<body style=\"margin:0;background:#120d13;color:#f5f5f7;font-family:-apple-system,Inter,system-ui,'Segoe UI',Roboto,sans-serif;" +
            "display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;-webkit-font-smoothing:antialiased\">" +
            "<div style=\"width:640px;max-width:90vw;padding:44px 40px 36px;border-radius:40px;background:#221820;box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 32px 80px rgba(0,0,0,.6)\">" +
            "<svg width=72 height=72 viewBox=\"0 0 72 72\" fill=none stroke=\"#f5f5f7\" stroke-width=5 stroke-linecap=round>" +
            "<circle cx=36 cy=36 r=28 opacity=.9 /><path d=\"M16 56 56 16\" /></svg>" +
            "<h1 style=\"margin:22px 0 10px;font-size:40px;line-height:48px;font-weight:700;letter-spacing:-.02em\">Page blocked</h1>" +
            "<p style=\"margin:0;font-size:22px;line-height:30px;color:rgba(245,245,247,.64)\">Asher\u2019s tvOS stopped this page from loading" + (if (safe.isEmpty()) "" else " ($safe)") + ".</p>" +
            "<p style=\"margin:22px 0 0;font-size:20px;color:rgba(245,245,247,.42)\">Press Back to return.</p></div></body></html>"
    }

    // ------------------------------------------------------------------ the pointer and keys

    override fun dispatchKeyEvent(e: KeyEvent): Boolean {
        val code = e.keyCode
        if (code == KeyEvent.KEYCODE_BACK) {
            if (e.action == KeyEvent.ACTION_UP) goBack()
            return true
        }
        // keyboard or toolbar open: the normal focus system walks their buttons
        if (kbdOpen || toolbarOpen) {
            if (toolbarOpen && (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_SETTINGS || code == KeyEvent.KEYCODE_INFO)) {
                if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount == 0) closeToolbar()
                return true
            }
            return super.dispatchKeyEvent(e)
        }
        val isOk = code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER || code == KeyEvent.KEYCODE_BUTTON_A
        if (isOk) {
            if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount == 0) {
                okLongFired = false
                okPending = true
                ui.postDelayed(okLong, 650)
            } else if (e.action == KeyEvent.ACTION_UP) {
                ui.removeCallbacks(okLong)
                if (okPending && !okLongFired) activate()
                okPending = false
            }
            return true
        }
        if (e.action != KeyEvent.ACTION_DOWN) {
            return when (code) {
                KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT,
                KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_SETTINGS, KeyEvent.KEYCODE_INFO, KeyEvent.KEYCODE_BUTTON_Y,
                KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_PAGE_DOWN, KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_CHANNEL_DOWN -> true
                else -> super.dispatchKeyEvent(e)
            }
        }
        when (code) {
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT -> {
                if (pointerMode) {
                    if (e.repeatCount == 0 || code != lastKey) heldSince = SystemClock.uptimeMillis()
                    lastKey = code
                    cursorOn = true
                    val held = SystemClock.uptimeMillis() - heldSince
                    // a tap moves a few pixels, holding speeds up smoothly
                    val step = if (e.repeatCount == 0) 12 else (24 + (held / 45).coerceAtMost(90)).toInt()
                    move(code, step)
                } else {
                    val dir = when (code) { KeyEvent.KEYCODE_DPAD_UP -> "up"; KeyEvent.KEYCODE_DPAD_DOWN -> "down"; KeyEvent.KEYCODE_DPAD_LEFT -> "left"; else -> "right" }
                    web.evaluateJavascript("window.__tvos?__tvos.nav('$dir'):'none'") { r ->
                        val v = r?.trim('"') ?: ""
                        if (v == "edge-up" && !pointerMode) openToolbar()
                        if (v == "none") scrollPage(if (dir == "up") -(root.height * 0.6f).toInt() else if (dir == "down") (root.height * 0.6f).toInt() else 0)
                    }
                }
                return true
            }
            KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_CHANNEL_UP -> { scrollPage(-(root.height * 0.75f).toInt()); return true }
            KeyEvent.KEYCODE_PAGE_DOWN, KeyEvent.KEYCODE_CHANNEL_DOWN -> { scrollPage((root.height * 0.75f).toInt()); return true }
            KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_SETTINGS, KeyEvent.KEYCODE_INFO, KeyEvent.KEYCODE_BUTTON_Y -> { if (e.repeatCount == 0) openToolbar(); return true }
        }
        return super.dispatchKeyEvent(e)
    }

    private val okLong = Runnable {
        okLongFired = true
        okPending = false
        setPointerMode(!pointerMode)
    }

    private fun setPointerMode(on: Boolean) {
        pointerMode = on
        cursorOn = on
        prefs.edit().putString("$hostKey.mode", if (on) "pointer" else "focus").apply()
        web.evaluateJavascript("window.__tvos&&__tvos.mode('${if (on) "pointer" else "focus"}')", null)
        cursor.wake()
        modeLabel?.text = if (on) "Pointer" else "Buttons"
        flash(if (on) "Free pointer. Hold OK to go back to jumping between buttons." else "Jumping between buttons. Hold OK for a free pointer.", 2600)
    }

    private fun activate() {
        if (pointerMode) {
            click()
            ui.postDelayed({ checkInput() }, 350)
        } else {
            web.evaluateJavascript("window.__tvos?__tvos.click():''") { r ->
                val info = parse(r)
                when (info?.optString("kind")) {
                    "input" -> openKeyboard(info.optString("label"), info.optString("value"))
                    "none" -> flash("Nothing selected. Press an arrow first.", 1600)
                    "clicked" -> ui.postDelayed({ checkInput() }, 350)
                }
            }
        }
    }

    /** After a click, if a text box got the focus, offer the keyboard. */
    private fun checkInput() {
        web.evaluateJavascript("window.__tvos?__tvos.pending():''") { r ->
            val info = parse(r)
            if (info != null && info.optString("kind") == "input" && !kbdOpen) openKeyboard(info.optString("label"), info.optString("value"))
        }
    }

    /** evaluateJavascript hands back JSON text; ours is itself a JSON string holding JSON. */
    private fun parse(r: String?): JSONObject? {
        if (r == null || r == "null") return null
        return try {
            val inner = JSONTokener(r).nextValue()
            if (inner is String && inner.isNotEmpty()) JSONObject(inner) else if (inner is JSONObject) inner else null
        } catch (e: Exception) { null }
    }

    private fun move(code: Int, step: Int) {
        val w = root.width
        val h = root.height
        var x = cursor.cx
        var y = cursor.cy
        when (code) {
            KeyEvent.KEYCODE_DPAD_LEFT -> x -= step
            KeyEvent.KEYCODE_DPAD_RIGHT -> x += step
            KeyEvent.KEYCODE_DPAD_UP -> if (y <= EDGE) scrollPage(-(h * 0.45f).toInt()) else y -= step
            KeyEvent.KEYCODE_DPAD_DOWN -> if (y >= h - EDGE) scrollPage((h * 0.45f).toInt()) else y += step
        }
        cursor.cx = x.coerceIn(0f, (w - 1).toFloat())
        cursor.cy = y.coerceIn(0f, (h - 1).toFloat())
        cursor.wake()
    }

    private fun scrollPage(dy: Int) {
        if (customView == null && dy != 0) web.scrollBy(0, dy)
    }

    /** A real touch at the pointer, so the page sees an ordinary tap. */
    private fun click() {
        val target: View = customView ?: web
        val t = SystemClock.uptimeMillis()
        val x = cursor.cx
        val y = cursor.cy
        val down = MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x, y, 0)
        val up = MotionEvent.obtain(t, t + 60, MotionEvent.ACTION_UP, x, y, 0)
        down.source = android.view.InputDevice.SOURCE_TOUCHSCREEN
        up.source = android.view.InputDevice.SOURCE_TOUCHSCREEN
        target.dispatchTouchEvent(down)
        ui.postDelayed({ target.dispatchTouchEvent(up); up.recycle() }, 60)
        down.recycle()
        cursor.pulse()
    }

    private fun goBack() {
        when {
            kbdOpen -> closeKeyboard()
            toolbarOpen -> closeToolbar()
            customView != null -> customCallback?.onCustomViewHidden() ?: leaveFullscreen()
            web.canGoBack() -> web.goBack()
            else -> finish()
        }
    }

    // ------------------------------------------------------------------ page helpers

    private fun inject(view: WebView) {
        if (navJs.isNotEmpty()) view.evaluateJavascript(navJs, null)
        view.evaluateJavascript("window.__tvos&&(__tvos.viewport(${WIDTHS[widthIdx]}),__tvos.lite($lite),__tvos.mode('${if (pointerMode) "pointer" else "focus"}'))", null)
    }

    private fun desktopUa(ua: String) = ua.replace("; wv", "").replace(Regex("Version/\\d+\\.\\d+ "), "").replace(" Mobile Safari", " Safari")

    private fun zoomPercent() = (960f / WIDTHS[widthIdx] * 100).toInt()

    private fun setWidth(i: Int) {
        widthIdx = i.coerceIn(0, WIDTHS.size - 1)
        prefs.edit().putInt("$hostKey.width", widthIdx).apply()
        web.evaluateJavascript("window.__tvos&&__tvos.viewport(${WIDTHS[widthIdx]})", null)
        zoomLabel?.text = "Zoom ${zoomPercent()}%"
        flash("Zoom ${zoomPercent()}%", 1200)
    }

    private fun toggleLite() {
        lite = !lite
        prefs.edit().putBoolean("$hostKey.lite", lite).apply()
        web.evaluateJavascript("window.__tvos&&__tvos.lite($lite)", null)
        liteLabel?.text = if (lite) "Smooth: on" else "Smooth: off"
        flash(if (lite) "Page animations off for smoother scrolling" else "Page animations on", 1800)
    }

    private fun toggleUa() {
        desktop = !desktop
        prefs.edit().putBoolean("$hostKey.desktop", desktop).apply()
        web.settings.userAgentString = if (desktop) desktopUa(defaultUa) else defaultUa
        uaLabel?.text = if (desktop) "Desktop site" else "Mobile site"
        flash(if (desktop) "Desktop site, reloading" else "Mobile site, reloading", 1500)
        web.reload()
    }

    // ------------------------------------------------------------------ toolbar

    private fun pill(text: String, size: Float = 22f, action: () -> Unit): TextView {
        val c = this
        return TextView(this).apply {
            this.text = text
            setTextSize(TypedValue.COMPLEX_UNIT_PX, Ui.sp(c, size))
            typeface = Ui.font(c, 600)
            gravity = Gravity.CENTER
            minHeight = Ui.px(c, 56)
            setPadding(Ui.px(c, 26), 0, Ui.px(c, 26), 0)
            setTextColor(Ui.TEXT)
            background = Ui.pillBg(c, false)
            isFocusable = true
            isClickable = true
            setOnClickListener { action() }
            setOnFocusChangeListener { v, f ->
                setTextColor(if (f) Ui.ON_WHITE else Ui.TEXT)
                background = Ui.pillBg(c, f)
                Ui.focusScale(v, f, 1.06f)
            }
        }
    }

    private fun lp(weight: Float = 0f, m: Int = 6) = LinearLayout.LayoutParams(if (weight > 0f) 0 else -2, -2, weight).apply {
        val g = Ui.px(this@WebAppActivity, m)
        setMargins(g, g, g, g)
    }

    private fun buildToolbar() {
        toolbar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(Ui.px(this@WebAppActivity, 18), Ui.px(this@WebAppActivity, 12), Ui.px(this@WebAppActivity, 18), Ui.px(this@WebAppActivity, 12))
            background = Ui.panel(this@WebAppActivity, 44, 0xF5221820.toInt())
            visibility = View.GONE
        }
        toolbar.addView(pill("Back") { closeToolbar(); if (web.canGoBack()) web.goBack() }, lp())
        toolbar.addView(pill("Reload") { closeToolbar(); web.reload() }, lp())
        toolbar.addView(pill("−") { setWidth(widthIdx + 1) }, lp())
        zoomLabel = pill("Zoom ${zoomPercent()}%") { setWidth(3) }
        toolbar.addView(zoomLabel, lp())
        toolbar.addView(pill("+") { setWidth(widthIdx - 1) }, lp())
        modeLabel = pill(if (pointerMode) "Pointer" else "Buttons") { setPointerMode(!pointerMode) }
        toolbar.addView(modeLabel, lp())
        uaLabel = pill(if (desktop) "Desktop site" else "Mobile site") { toggleUa() }
        toolbar.addView(uaLabel, lp())
        liteLabel = pill(if (lite) "Smooth: on" else "Smooth: off") { toggleLite() }
        toolbar.addView(liteLabel, lp())
        toolbar.addView(pill("Home") { finish() }, lp())
        root.addView(toolbar, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { topMargin = Ui.px(this@WebAppActivity, 32) })
    }

    private fun openToolbar() {
        if (toolbarOpen) return
        toolbarOpen = true
        Ui.enter(toolbar, 0.5f, 0f, 0.94f)
        toolbar.getChildAt(0).requestFocus()
    }

    private fun closeToolbar() {
        toolbarOpen = false
        Ui.leave(toolbar, 0.96f)
    }

    // ------------------------------------------------------------------ typing

    private fun buildKeyboard() {
        kbd = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(Ui.px(this@WebAppActivity, 40), Ui.px(this@WebAppActivity, 28), Ui.px(this@WebAppActivity, 40), Ui.px(this@WebAppActivity, 32))
            background = Ui.panel(this@WebAppActivity, 40, 0xFA221820.toInt(), top = true, bottom = false)
            visibility = View.GONE
        }
        kbdLabel = TextView(this).apply {
            setTextColor(Ui.TEXT_2); typeface = Ui.font(this@WebAppActivity, 560)
            setTextSize(TypedValue.COMPLEX_UNIT_PX, Ui.sp(this@WebAppActivity, 20))
        }
        kbd.addView(kbdLabel)
        kbdText = TextView(this).apply {
            setTextColor(Ui.TEXT); typeface = Ui.font(this@WebAppActivity, 600)
            setTextSize(TypedValue.COMPLEX_UNIT_PX, Ui.sp(this@WebAppActivity, 32))
            setPadding(Ui.px(this@WebAppActivity, 28), Ui.px(this@WebAppActivity, 12), Ui.px(this@WebAppActivity, 28), Ui.px(this@WebAppActivity, 12))
            background = Ui.pillBg(this@WebAppActivity, false, 28)
            minWidth = Ui.px(this@WebAppActivity, 900)
        }
        kbd.addView(kbdText, LinearLayout.LayoutParams(-2, -2).apply {
            val g = Ui.px(this@WebAppActivity, 10); setMargins(0, g, 0, g + Ui.px(this@WebAppActivity, 6))
        })
        val rows = listOf("1234567890", "qwertyuiop", "asdfghjkl'", "zxcvbnm.-_")
        for (r in rows) {
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
            for (ch in r) row.addView(pill(ch.toString(), 28f) { typeChar(ch) }.apply { minWidth = Ui.px(this@WebAppActivity, 84); minHeight = Ui.px(this@WebAppActivity, 64); setPadding(0, 0, 0, 0) }, lp(0f, 4))
            kbd.addView(row)
        }
        val last = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        last.addView(pill("Space", 22f) { typeChar(' ') }.apply { minWidth = Ui.px(this@WebAppActivity, 240) }, lp(0f, 4))
        last.addView(pill("⌫", 22f) { backspace() }, lp(0f, 4))
        last.addView(pill("Clear", 22f) { typed.clear(); pushText(false) }, lp(0f, 4))
        last.addView(pill("Search ↵", 22f) { submit() }, lp(0f, 4))
        last.addView(pill("Cancel", 22f) { closeKeyboard() }, lp(0f, 4))
        kbd.addView(last)
        root.addView(kbd, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
    }

    private fun openKeyboard(label: String, value: String) {
        typed.clear(); typed.append(value)
        kbdLabel.text = "$label  ·  type on the phone remote too"
        kbdOpen = true
        closeToolbar()
        Ui.enter(kbd, 0.5f, 1f, 1f, Ui.pxf(this, 70))
        refreshKbd()
        // start on the first letter row
        (((kbd.getChildAt(3)) as? LinearLayout)?.getChildAt(0))?.requestFocus()
    }

    private fun closeKeyboard() {
        kbdOpen = false
        Ui.leave(kbd, 1f, Ui.pxf(this, 70))
    }

    private fun refreshKbd() { kbdText.text = typed.toString() + "▏" }

    private fun typeChar(c: Char) { typed.append(c); pushText(false) }
    private fun backspace() { if (typed.isNotEmpty()) typed.deleteCharAt(typed.length - 1); pushText(false) }
    private fun submit() { pushText(true); closeKeyboard() }

    /** Put the text into the page's own field (every time, so suggestions follow along). */
    private fun pushText(submit: Boolean) {
        refreshKbd()
        web.evaluateJavascript("window.__tvos&&__tvos.setText(${JSONObject.quote(typed.toString())},$submit)", null)
    }

    /** From the phone: set the whole text, or press a named key. */
    private val remote = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val cmd = i.getStringExtra("cmd") ?: return
            val text = try {
                i.getStringExtra("b64")?.let { String(Base64.decode(it, Base64.DEFAULT), Charsets.UTF_8) }
            } catch (e: Exception) {
                return   // not base64: ignore the command rather than crash
            }
            ui.post { handleRemote(cmd, text) }
        }
    }

    private fun handleRemote(cmd: String, text: String?) {
        when (cmd) {
            "text", "enter", "backspace", "clear" -> {
                val apply = {
                    when (cmd) {
                        "text" -> { typed.clear(); typed.append(text ?: ""); pushText(false) }
                        "backspace" -> backspace()
                        "clear" -> { typed.clear(); pushText(false) }
                        "enter" -> { if (text != null) { typed.clear(); typed.append(text) }; submit() }
                    }
                }
                if (kbdOpen) apply() else {
                    web.evaluateJavascript("window.__tvos?__tvos.pending():''") { r ->
                        val info = parse(r)
                        if (info != null && info.optString("kind") == "input") {
                            openKeyboard(info.optString("label"), info.optString("value")); apply()
                        } else flash("Pick a search box on the TV first (arrows, then OK).", 3000)
                    }
                }
            }
            "toolbar" -> if (toolbarOpen) closeToolbar() else openToolbar()
            "zoom+" -> setWidth(widthIdx - 1)
            "zoom-" -> setWidth(widthIdx + 1)
            "reload" -> web.reload()
            "back" -> goBack()
            "mode" -> setPointerMode(!pointerMode)
            "ua" -> toggleUa()
            "lite" -> toggleLite()
            "up", "down", "left", "right" -> web.evaluateJavascript("window.__tvos&&__tvos.nav('$cmd')", null)
            "ok" -> activate()
            "pageup" -> scrollPage(-(root.height * 0.75f).toInt())
            "pagedown" -> scrollPage((root.height * 0.75f).toInt())
        }
    }

    private fun leaveFullscreen() {
        customView?.let { root.removeView(it) }
        customView = null
        customCallback = null
        web.visibility = View.VISIBLE
    }

    private fun count(msg: String) {
        ui.post {
            blockedCount++
            flash("$msg ($blockedCount blocked)", 2200)
        }
    }

    private fun flash(text: String, ms: Long) {
        ui.post {
            note.text = text
            ui.removeCallbacks(hideNote)
            if (note.visibility != View.VISIBLE || note.alpha < 1f) Ui.enter(note, 0.5f, 1f, 0.96f, Ui.pxf(this, 14))
            ui.postDelayed(hideNote, ms)
        }
    }

    private val hideNote = Runnable { Ui.leave(note, 0.97f, Ui.pxf(this, 8)) }

    private fun hideBars() {
        window.insetsController?.let {
            it.hide(WindowInsets.Type.systemBars())
            it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    override fun onResume() { super.onResume(); web.onResume() }
    override fun onPause() { web.onPause(); super.onPause() }
    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null)
        try { unregisterReceiver(remote) } catch (e: Exception) {}
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    /** The visible pointer. It fades after a few quiet seconds. */
    private inner class CursorView(c: Context) : View(c) {
        private var alphaNow = 1f
        private var pulseUntil = 0L
        private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; style = Paint.Style.FILL }
        private val edge = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF111111.toInt(); style = Paint.Style.STROKE; strokeWidth = 3f }
        private val fade = Runnable { alphaNow = 0.35f; invalidate() }
        private val arrow = Path().apply {
            moveTo(0f, 0f); lineTo(0f, 34f); lineTo(9f, 26f); lineTo(15f, 40f); lineTo(21f, 37f); lineTo(15f, 24f); lineTo(27f, 24f); close()
        }

        var cx = 0f
        var cy = 0f

        init {
            isFocusable = false
            isClickable = false
            post { cx = width / 2f; cy = height / 2f; wake() }
        }

        fun wake() { alphaNow = 1f; invalidate(); removeCallbacks(fade); postDelayed(fade, 4000) }
        fun pulse() { pulseUntil = SystemClock.uptimeMillis() + 160; wake() }

        override fun onDraw(c: Canvas) {
            if (!cursorOn) return
            fill.alpha = (255 * alphaNow).toInt()
            edge.alpha = (255 * alphaNow).toInt()
            val pulsing = SystemClock.uptimeMillis() < pulseUntil
            val s = if (pulsing) 1.25f else 1f
            c.save()
            c.translate(cx, cy)
            c.scale(s, s)
            c.drawPath(arrow, fill)
            c.drawPath(arrow, edge)
            c.restore()
            if (pulsing) postInvalidateDelayed(40)
        }
    }

    companion object {
        private const val EDGE = 40f
        const val ACTION = "app.couchtv.launcher.WEBAPP"
        // page layout widths in CSS px: smaller = bigger text. 960 = 100%
        private val WIDTHS = intArrayOf(640, 800, 960, 1100, 1280, 1440, 1600)

        // Runs on every page: window.open does nothing, links never open a new tab, and full-screen
        // ad layers laid over the whole page (with no video in them) are removed.
        private const val GUARD_JS = "(function(){" +
            "if(window.__tvosGuard)return;window.__tvosGuard=1;" +
            "try{window.open=function(){return null;};}catch(e){}" +
            "try{Object.defineProperty(window,'open',{value:function(){return null;},writable:false});}catch(e){}" +
            "document.addEventListener('click',function(ev){var a=ev.target&&ev.target.closest?ev.target.closest('a'):null;" +
            "if(a&&a.target&&a.target!=='_self'){a.target='_self';}},true);" +
            "function clean(){try{var vw=innerWidth,vh=innerHeight;var els=document.body?document.body.children:[];" +
            "for(var i=0;i<els.length;i++){var el=els[i];var cs=getComputedStyle(el);" +
            "if((cs.position==='fixed'||cs.position==='absolute')&&parseInt(cs.zIndex||'0',10)>=1000){" +
            "var r=el.getBoundingClientRect();" +
            "if(r.width>vw*0.6&&r.height>vh*0.6&&!el.querySelector('video,iframe[src*=\"player\"],iframe[src*=\"embed\"],canvas')&&!el.matches('video')){el.remove();}}}}catch(e){}}" +
            "setInterval(clean,1500);" +
            "})();"
    }
}
