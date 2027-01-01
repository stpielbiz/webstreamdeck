package app.streamdeck.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject

/**
 * Hosts the Jolzplay website full screen. When the site asks to play
 * something, playback is handed to [PlayerActivity], which fetches the stream
 * over this device's own connection (VPN included) — like TiviMate does.
 */
class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var appUpdater: AppUpdater
    private var lastPlayerClosedAt = 0L

    // Watchdog: if the page stops answering (stuck script or memory thrash),
    // reload it; if a reload doesn't bring it back, restart the app — nobody
    // should have to force stop it.
    private val watchdog = Handler(Looper.getMainLooper())
    private var isResumed = false
    private var lastPong = 0L
    private var lastRecovery = 0L
    private var pingInFlight = false
    private var slowPongs = 0
    private var reloadedAt = 0L
    // Page heartbeat (once a second) and the last step it reported.
    @Volatile private var lastBeatAt = 0L
    @Volatile private var lastBeatStep = ""
    private var beatGapLogged = false

    private fun beatInfo(): String {
        if (lastBeatAt == 0L) return "no heartbeat from page"
        return "last heartbeat ${SystemClock.elapsedRealtime() - lastBeatAt} ms ago, last step: $lastBeatStep"
    }

    /** Notes when the page's heartbeat stops and starts again — also while the player covers it. */
    private fun checkBeat() {
        if (lastBeatAt == 0L) return
        val gap = SystemClock.elapsedRealtime() - lastBeatAt
        if (gap > 8_000 && !beatGapLogged) {
            beatGapLogged = true
            NativeLog.add("Page heartbeat stopped (player open=${PlayerActivity.isOpen}, ${beatInfo()})")
        }
    }
    private val ping = object : Runnable {
        override fun run() {
            checkBeat()
            if (isResumed && ::webView.isInitialized && !PlayerActivity.isOpen && !MultiViewActivity.isOpen) {
                val now = SystemClock.elapsedRealtime()
                val stuck = now - lastPong > STUCK_MS || slowPongs >= SLOW_PONGS_LIMIT
                if (offlineView != null) {
                    // Waiting on the connection: come back by ourselves once it returns.
                    lastPong = now
                    slowPongs = 0
                    if (NetworkStatus.isOnline(this@MainActivity)) {
                        leaveOffline("connection is back")
                    } else if (probes == 0 && OfflineDecision.shouldProbe(lastProbeAt, now)) {
                        // The device's own signal can stay wrong: ask Jolzplay directly now and then.
                        probe { reachable -> if (reachable && offlineView != null) leaveOffline("Jolzplay answered although the device reports no internet") }
                    }
                } else if (probes > 0) {
                    // Waiting for the connection check started below.
                } else if (stuck && now >= reachableUntil && !NetworkStatus.isOnline(this@MainActivity)) {
                    // The device says it is offline. Check for real before saying so:
                    // that signal is sometimes wrong while the internet works.
                    probe { reachable ->
                        if (!isResumed || PlayerActivity.isOpen || MultiViewActivity.isOpen) {
                            // The screen changed while checking; the next check starts afresh.
                        } else if (offlineView == null && OfflineDecision.next(false, false, reachable) == OfflineDecision.Action.SHOW_OFFLINE) {
                            // No internet: reloading or restarting can't help and loops. Say so instead.
                            NativeLog.add("Watchdog: page not answering, device reports no internet and Jolzplay is unreachable, showing No connection (${beatInfo()})")
                            lastPong = SystemClock.elapsedRealtime()
                            slowPongs = 0
                            pingInFlight = false
                            reloadedAt = 0L
                            showOffline()
                        } else if (reachable) {
                            // Connected after all: the next check treats this as a stuck page (reload, then restart).
                            NativeLog.add("Watchdog: device reports no internet but Jolzplay answered, recovering the page instead")
                            reachableUntil = SystemClock.elapsedRealtime() + OfflineDecision.TRUST_MS
                        }
                    }
                } else if (stuck && ((reloadedAt > 0 && now - reloadedAt > STUCK_MS) || now - lastRecovery < RECOVERY_COOLDOWN_MS)) {
                    // A reload didn't help (or it froze again soon after): restart the app.
                    NativeLog.add("Watchdog: page still stuck after reload, restarting app (${beatInfo()})")
                    restartApp()
                    return
                } else if (stuck) {
                    NativeLog.add("Watchdog: page not answering for ${now - lastPong} ms (slow answers: $slowPongs, ${beatInfo()}), reloading")
                    lastRecovery = now
                    reloadedAt = now
                    lastPong = now
                    slowPongs = 0
                    pingInFlight = false
                    showLoading("Preparing your content…", "page stopped answering")
                    webView.reload()
                } else if (!pingInFlight) {
                    pingInFlight = true
                    val sentAt = now
                    webView.evaluateJavascript("1") {
                        pingInFlight = false
                        val answered = SystemClock.elapsedRealtime()
                        lastPong = answered
                        slowPongs = if (answered - sentAt > SLOW_PONG_MS) slowPongs + 1 else 0
                        if (slowPongs > 0) NativeLog.add("Watchdog: page answered after ${answered - sentAt} ms")
                        if (slowPongs == 0) reloadedAt = 0L
                    }
                }
            } else {
                lastPong = SystemClock.elapsedRealtime()
                slowPongs = 0
            }
            // While the player covers the page, keep running so a page that
            // stops mid-playback is noticed (no recovery here, just a note).
            watchdog.postDelayed(this, 3_000)
        }
    }

    private var loadingView: android.view.View? = null
    private var loadingText: android.widget.TextView? = null
    private val loadingTimeout = Runnable { hideLoading("no answer from the page after ${LOADING_MAX_MS / 1000} s") }

    /** Full-screen "Preparing your content" drawn natively, for moments the page has nothing to show. Never takes the remote's focus. */
    private fun showLoading(message: String, why: String) {
        if (isFinishing || offlineView != null) return
        NativeLog.add("Loading screen shown: $why")
        watchdog.removeCallbacks(loadingTimeout)
        watchdog.postDelayed(loadingTimeout, LOADING_MAX_MS)
        if (loadingView != null) { loadingText?.text = message; return }
        val dp = resources.displayMetrics.density
        val label = android.widget.TextView(this).apply {
            text = message
            textSize = 20f
            setTextColor(0xFFE6EAF0.toInt())
            gravity = android.view.Gravity.CENTER
            setPadding(0, (24 * dp).toInt(), 0, 0)
        }
        val box = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            gravity = android.view.Gravity.CENTER
            setBackgroundColor(0xFF121826.toInt())
            isFocusable = false
            isClickable = false
            addView(android.widget.ProgressBar(this@MainActivity).apply {
                isIndeterminate = true
                indeterminateTintList = android.content.res.ColorStateList.valueOf(0xFF79DA8D.toInt())
            }, android.widget.LinearLayout.LayoutParams((96 * dp).toInt(), (96 * dp).toInt()))
            addView(label)
        }
        addContentView(box, android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT))
        loadingView = box
        loadingText = label
    }

    private fun hideLoading(why: String) {
        watchdog.removeCallbacks(loadingTimeout)
        val v = loadingView ?: return
        loadingView = null
        loadingText = null
        (v.parent as? android.view.ViewGroup)?.removeView(v)
        NativeLog.add("Loading screen hidden: $why")
    }

    private var offlineView: android.view.View? = null
    private var offlineStatus: android.widget.TextView? = null
    private var offlineFocus: android.view.View? = null
    private var retrying = false
    // Connection checks in flight, when the last one started, and how long a success is trusted.
    private var probes = 0
    private var lastProbeAt = 0L
    private var reachableUntil = 0L

    /** Asks Jolzplay directly whether the internet works; the answer arrives on the main thread. */
    private fun probe(onResult: (Boolean) -> Unit) {
        probes += 1
        lastProbeAt = SystemClock.elapsedRealtime()
        NetworkStatus.canReachApp(BuildConfig.START_URL) { reachable ->
            probes -= 1
            if (!isFinishing) onResult(reachable)
        }
    }

    /** Full-screen "No connection" message drawn natively, so it works even when the page is stuck. It owns the remote while shown. */
    private fun showOffline() {
        if (offlineView != null || isFinishing) return
        hideLoading("no connection")
        val dp = resources.displayMetrics.density
        fun button(label: String, onClick: () -> Unit) = android.widget.Button(this).apply {
            text = label
            textSize = 18f
            isAllCaps = false
            isFocusable = true
            isFocusableInTouchMode = true
            stateListAnimator = null
            fun shape(fill: Int, stroke: Int) = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 10 * dp
                setColor(fill)
                setStroke((3 * dp).toInt(), stroke)
            }
            // The selected button is solid green; the others are dark, so the choice is unmistakable.
            background = android.graphics.drawable.StateListDrawable().apply {
                addState(intArrayOf(android.R.attr.state_focused), shape(0xFF79DA8D.toInt(), 0xFFFFFFFF.toInt()))
                addState(intArrayOf(), shape(0xFF263044.toInt(), 0xFF3A465C.toInt()))
            }
            setTextColor(android.content.res.ColorStateList(
                arrayOf(intArrayOf(android.R.attr.state_focused), intArrayOf()),
                intArrayOf(0xFF0B1220.toInt(), 0xFFE6EAF0.toInt()),
            ))
            setPadding((28 * dp).toInt(), (14 * dp).toInt(), (28 * dp).toInt(), (14 * dp).toInt())
            setOnFocusChangeListener { v, focused -> if (focused) offlineFocus = v }
            setOnClickListener { onClick() }
        }
        val retry = button("Try again") { tryAgain() }
        val restart = button("Restart app") {
            NativeLog.add("No connection: Restart app pressed")
            offlineStatus?.text = "Restarting Jolzplay…"
            // restartApp restarts the watchdog itself when it has to keep a recording alive.
            watchdog.removeCallbacks(ping)
            reachableUntil = SystemClock.elapsedRealtime() + OfflineDecision.TRUST_MS
            restartApp()
        }
        val settings = button("Network settings") {
            val opened = listOf(android.provider.Settings.ACTION_WIFI_SETTINGS, android.provider.Settings.ACTION_SETTINGS).any { action ->
                try { startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (_: Exception) { false }
            }
            NativeLog.add("No connection: Network settings pressed (opened=$opened)")
            if (!opened) offlineStatus?.text = "Couldn't open the settings from here. Hold the Home button on your remote, then choose Settings and Network."
        }
        val buttons = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER
            listOf(retry, restart, settings).forEachIndexed { index, b ->
                if (index > 0) addView(android.widget.Space(this@MainActivity), android.widget.LinearLayout.LayoutParams((16 * dp).toInt(), 1))
                b.id = android.view.View.generateViewId()
                addView(b)
            }
        }
        // Up and Down have nowhere to go, so they keep the current button selected.
        listOf(retry, restart, settings).forEach { b -> b.nextFocusUpId = b.id; b.nextFocusDownId = b.id }
        retry.nextFocusLeftId = retry.id
        settings.nextFocusRightId = settings.id
        val status = android.widget.TextView(this).apply {
            textSize = 16f
            setTextColor(0xFFF2C94C.toInt())
            gravity = android.view.Gravity.CENTER
            setPadding((32 * dp).toInt(), (20 * dp).toInt(), (32 * dp).toInt(), 0)
        }
        val box = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            gravity = android.view.Gravity.CENTER
            setBackgroundColor(0xFF121826.toInt())
            isClickable = true
            addView(android.widget.TextView(this@MainActivity).apply {
                text = "No connection"
                textSize = 32f
                setTextColor(0xFF79DA8D.toInt())
                gravity = android.view.Gravity.CENTER
            })
            addView(android.widget.TextView(this@MainActivity).apply {
                text = "Jolzplay can't reach the internet.\nCheck your Wi-Fi or router, then choose Try again. If it keeps happening, restart the app.\nThis screen closes by itself when the connection is back."
                textSize = 18f
                setTextColor(0xFFE6EAF0.toInt())
                gravity = android.view.Gravity.CENTER
                setPadding((32 * dp).toInt(), (12 * dp).toInt(), (32 * dp).toInt(), (24 * dp).toInt())
            })
            addView(buttons)
            addView(status)
        }
        addContentView(box, android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT))
        offlineView = box
        offlineStatus = status
        offlineFocus = retry
        retrying = false
        retry.requestFocus()
    }

    /** Keeps the remote on the No connection buttons; the page behind them must never take it. */
    private fun focusOffline() {
        val target = offlineFocus ?: return
        if (!target.hasFocus()) target.requestFocus()
    }

    /** Try again (button or Back): always answers, by really checking the connection. */
    private fun tryAgain() {
        if (offlineView == null || retrying) return
        if (NetworkStatus.isOnline(this)) { leaveOffline("Try again pressed"); return }
        retrying = true
        offlineStatus?.text = "Checking your connection…"
        probe { reachable ->
            retrying = false
            if (offlineView == null) return@probe
            NativeLog.add("No connection: Try again pressed (device reports no internet, Jolzplay reachable=$reachable)")
            if (reachable) leaveOffline("Try again pressed, Jolzplay answered")
            else offlineStatus?.text = "Still can't reach the internet. Check your Wi-Fi or router, or restart the app."
        }
    }

    /** The connection works again: close the screen and load the page afresh. */
    private fun leaveOffline(why: String) {
        NativeLog.add("Leaving No connection: $why")
        val now = SystemClock.elapsedRealtime()
        hideOffline()
        reloadedAt = 0L
        lastPong = now
        slowPongs = 0
        pingInFlight = false
        reachableUntil = now + OfflineDecision.TRUST_MS
        showLoading("Preparing your content…", why)
        webView.reload()
    }

    private fun hideOffline() {
        val v = offlineView ?: return
        offlineView = null
        offlineStatus = null
        offlineFocus = null
        (v.parent as? android.view.ViewGroup)?.removeView(v)
        webView.requestFocus()
    }

    /** Relaunch the app in a fresh process (the page's stuck process goes with it). */
    private fun restartApp() {
        if (RecordingManager.isRunning()) {
            // Killing the process would stop a recording: rebuild the page instead.
            reloadedAt = 0L
            lastPong = SystemClock.elapsedRealtime()
            rebuildWebView()
            watchdog.postDelayed(ping, 3_000)
            return
        }
        val intent = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        val pending = android.app.PendingIntent.getActivity(
            this, 4242, intent,
            android.app.PendingIntent.FLAG_CANCEL_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE,
        )
        val alarms = getSystemService(ALARM_SERVICE) as android.app.AlarmManager
        alarms.set(android.app.AlarmManager.RTC, System.currentTimeMillis() + 800, pending)
        NativeLog.flush()
        finishAffinity()
        android.os.Process.killProcess(android.os.Process.myPid())
    }

    companion object {
        private const val STUCK_MS = 12_000L
        private const val LOADING_MAX_MS = 20_000L
        private const val WAKE_ANSWER_MS = 8_000L
        private const val SLOW_PONG_MS = 4_000L
        private const val SLOW_PONGS_LIMIT = 4
        private const val RECOVERY_COOLDOWN_MS = 120_000L
        private const val BODY_PATH = "/__native-body/"
        private const val BODY_MAX_AGE_MS = 180_000L
    }

    /** Provider responses waiting for the page to download them from /__native-body/<id>. */
    private val bodies = java.util.concurrent.ConcurrentHashMap<String, Pair<Long, ByteArray>>()

    private inner class Client : WebViewClient() {
        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
            NativeLog.add("Page loading: ${android.net.Uri.parse(url ?: "").path}")
        }

        override fun onPageFinished(view: WebView, url: String?) {
            NativeLog.add("Page finished loading: ${android.net.Uri.parse(url ?: "").path}")
        }

        // The page itself could not be loaded (for example starting or restarting without
        // internet): show No connection instead of the browser's own error page.
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
            if (!request.isForMainFrame || view !== webView) return
            NativeLog.add("Page failed to load (${error.errorCode} ${error.description})")
            if (offlineView != null || probes > 0 || NetworkStatus.isOnline(this@MainActivity)) return
            probe { reachable ->
                if (!reachable && offlineView == null && !NetworkStatus.isOnline(this@MainActivity)) {
                    NativeLog.add("Page failed to load and Jolzplay is unreachable, showing No connection")
                    showOffline()
                }
            }
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val path = request.url?.path ?: return null
            if (!path.startsWith(BODY_PATH)) return null
            val bytes = bodies.remove(path.removePrefix(BODY_PATH))?.second ?: ByteArray(0)
            return WebResourceResponse(
                "text/plain", "utf-8", 200, "OK",
                mapOf("Cache-Control" to "no-store"),
                java.io.ByteArrayInputStream(bytes),
            )
        }

        // The page crashed or ran out of memory: start it again instead of
        // leaving a dead screen (or letting Android close the app).
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            val why = if (android.os.Build.VERSION.SDK_INT >= 26) "crashed=${detail.didCrash()}, priority=${detail.rendererPriorityAtExit()}" else "unknown"
            NativeLog.add("Page process ended ($why, playerOpen=${PlayerActivity.isOpen}), rebuilding")
            runOnUiThread { rebuildWebView() }
            return true
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(): WebView {
        val view = WebView(this)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            useWideViewPort = true
            loadWithOverviewMode = true
            textZoom = 100
            // Present as the same player the providers already accept, so the
            // in-page Live TV preview can fetch streams directly from this
            // device instead of being refused like a browser.
            userAgentString = "TiviMate/4.7.0 (Linux; Android 9) StreamDeckTV/${BuildConfig.VERSION_NAME}"
        }
        view.webViewClient = Client()
        view.webChromeClient = WebChromeClient()
        // Keep the page's process important while the full-screen player covers
        // it, so Android doesn't kill it first when memory runs low.
        if (android.os.Build.VERSION.SDK_INT >= 26) {
            view.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        }
        view.addJavascriptInterface(Bridge(), "StreamDeckNative")
        return view
    }

    private fun rebuildWebView() {
        if (isFinishing) return
        val old = webView
        bodies.clear()
        webView = createWebView()
        offlineView = null
        offlineStatus = null
        offlineFocus = null
        // setContentView drops every layered view, the loading screen included.
        loadingView = null
        loadingText = null
        setContentView(webView)
        showLoading("Preparing your content…", "page rebuilt")
        try { old.destroy() } catch (_: Exception) {}
        lastPong = SystemClock.elapsedRealtime()
        webView.loadUrl(BuildConfig.START_URL)
        webView.requestFocus()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        NativeLog.init(applicationContext)
        NativeLog.add("App started (${BuildConfig.VERSION_NAME})${if (savedInstanceState != null) " — restored" else ""}")
        webView = createWebView()
        setContentView(webView)
        showLoading("Preparing your content…", "app start")
        appUpdater = AppUpdater(this)

        PlayerActivity.listener = object : PlayerActivity.Listener {
            override fun onProgress(positionSeconds: Double, durationSeconds: Double) {
                runOnUiThread {
                    webView.evaluateJavascript(
                        "window.__streamDeckProgress && window.__streamDeckProgress($positionSeconds, $durationSeconds)",
                        null,
                    )
                }
            }

            override fun onEnded() {
                runOnUiThread {
                    webView.evaluateJavascript("window.__streamDeckEnded && window.__streamDeckEnded()", null)
                }
            }

            override fun onClosed() {
                lastPlayerClosedAt = android.os.SystemClock.elapsedRealtime()
                NativeLog.add("Player closed (${beatInfo()})")
                runOnUiThread {
                    val sentAt = SystemClock.elapsedRealtime()
                    webView.evaluateJavascript("window.__streamDeckClosed && window.__streamDeckClosed(), 1") {
                        NativeLog.add("Page handled the close message after ${SystemClock.elapsedRealtime() - sentAt} ms")
                    }
                    if (offlineView == null) webView.requestFocus() else focusOffline()
                }
            }

            override fun onChannelSwitched(title: String) {
                runOnUiThread {
                    webView.evaluateJavascript(
                        "window.__streamDeckChannelSwitched && window.__streamDeckChannelSwitched(" + JSONObject.quote(title) + ")",
                        null,
                    )
                }
            }
        }

        // Fresh site files on every launch; saved data (IndexedDB/localStorage) is kept.
        webView.clearCache(false)
        if (savedInstanceState != null) webView.restoreState(savedInstanceState)
        else webView.loadUrl(BuildConfig.START_URL)
        webView.requestFocus()
        appUpdater.checkAtLaunch()
        RecordingManager.onChange = {
            runOnUiThread {
                if (::webView.isInitialized) webView.evaluateJavascript("window.__streamDeckRecordingUpdate && window.__streamDeckRecordingUpdate()", null)
            }
        }
        Thread { RecordingManager.reschedule(applicationContext) }.start()
    }

    private var pausedAt = 0L

    override fun onPause() {
        super.onPause()
        NativeLog.add("App paused (playerOpen=${PlayerActivity.isOpen})")
        isResumed = false
        watchdog.removeCallbacks(ping)
        // Keep checking the page's heartbeat while the player covers it.
        watchdog.postDelayed(ping, 3_000)
        pausedAt = android.os.SystemClock.elapsedRealtime()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        NativeLog.add("Android asked to free memory (level $level, playerOpen=${PlayerActivity.isOpen})")
    }

    override fun onResume() {
        super.onResume()
        isResumed = true
        lastPong = SystemClock.elapsedRealtime()
        watchdog.removeCallbacks(ping)
        watchdog.postDelayed(ping, 3_000)
        if (::appUpdater.isInitialized) appUpdater.onResume()
        if (::webView.isInitialized) {
            // Hand the remote back to the page: without Android focus the WebView gets no arrow/OK presses.
            val hadFocus = webView.hasFocus()
            if (offlineView == null) webView.requestFocus() else focusOffline()
            NativeLog.add("App resumed (page had focus=$hadFocus, has focus=${webView.hasFocus()})")
            webView.evaluateJavascript("window.__streamDeckResumed && window.__streamDeckResumed()", null)
        }
        val now = android.os.SystemClock.elapsedRealtime()
        val sincePlayer = now - lastPlayerClosedAt
        // Returning after a long absence (not from our own player): let the page refresh in place — reloading blanked the screen for 5-10 s.
        if (pausedAt > 0 && now - pausedAt > 30 * 60 * 1000 && sincePlayer > 5000 && ::webView.isInitialized) {
            NativeLog.add("Woke after ${(now - pausedAt) / 60000} min, refreshing in place")
            var answered = false
            webView.evaluateJavascript("(window.__streamDeckWokeAfter ? (window.__streamDeckWokeAfter(${now - pausedAt}), 1) : 0)") {
                answered = true
                NativeLog.add("Page answered the wake after ${android.os.SystemClock.elapsedRealtime() - now} ms")
                hideLoading("page answered the wake")
            }
            // A page that is slow to answer gets the loading screen instead of a blank one…
            watchdog.postDelayed({ if (!answered && isResumed) showLoading("Updating your content…", "page slow to answer after waking") }, 500)
            // …and one that never answers is started again right away rather than left blank.
            watchdog.postDelayed({
                if (!answered && isResumed && !isFinishing && offlineView == null && !PlayerActivity.isOpen) {
                    val at = SystemClock.elapsedRealtime()
                    NativeLog.add("Page did not answer ${WAKE_ANSWER_MS / 1000} s after waking, reloading (${beatInfo()})")
                    lastRecovery = at
                    reloadedAt = at
                    lastPong = at
                    slowPongs = 0
                    pingInFlight = false
                    showLoading("Preparing your content…", "page did not answer after waking")
                    webView.reload()
                }
            }, WAKE_ANSWER_MS)
        }
        pausedAt = 0L
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (!hasFocus || !::webView.isInitialized) return
        if (offlineView != null) focusOffline()
        else if (!webView.hasFocus()) webView.requestFocus()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    private var keysLoggedAfterClose = 0

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (offlineView != null) {
            // Back retries instead of doing nothing; every other press belongs to the buttons.
            if (event.keyCode == KeyEvent.KEYCODE_BACK) {
                if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) tryAgain()
                return true
            }
            focusOffline()
            return super.dispatchKeyEvent(event)
        }
        if (event.keyCode == KeyEvent.KEYCODE_SEARCH || event.keyCode == KeyEvent.KEYCODE_VOICE_ASSIST) {
            if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) {
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('streamdeck-app-search'))", null)
            }
            return true
        }
        val sinceClose = android.os.SystemClock.elapsedRealtime() - lastPlayerClosedAt
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            if (sinceClose > 30_000) keysLoggedAfterClose = 0
            else if (keysLoggedAfterClose < 12) {
                keysLoggedAfterClose += 1
                NativeLog.add("Key ${KeyEvent.keyCodeToString(event.keyCode)} ${sinceClose} ms after player closed (page focus=${webView.hasFocus()}, focused view=${currentFocus?.javaClass?.simpleName})")
            }
        }
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP && !event.isCanceled &&
                sinceClose > 600) {
                webView.evaluateJavascript(
                    "(() => { const e = new CustomEvent('streamdeck-back', {cancelable:true}); if (window.dispatchEvent(e)) { const close = document.querySelector('[data-dialog-back]'); if (close) close.click(); else if (location.pathname !== '/tv' && location.pathname !== '/tv/') location.assign('/tv'); } })()",
                    null,
                )
            }
            return true
        }
        // The page lost Android focus (e.g. after the player): give it back and
        // hand it this press directly, so the remote never goes dead.
        if (::webView.isInitialized && !webView.hasFocus()) {
            NativeLog.add("Page didn't have focus for ${KeyEvent.keyCodeToString(event.keyCode)}, handing it over")
            webView.requestFocus()
            if (webView.dispatchKeyEvent(event)) return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onDestroy() {
        PlayerActivity.listener = null
        RecordingManager.onChange = null
        if (::appUpdater.isInitialized) appUpdater.close()
        webView.destroy()
        super.onDestroy()
    }

    inner class Bridge {
        @JavascriptInterface
        fun isPlayerOpen(): Boolean = PlayerActivity.isOpen || MultiViewActivity.isOpen

        @JavascriptInterface
        fun immediatePlayback(): Boolean = true

        private fun launchFailed(reason: String) {
            NativeLog.add("Play request refused: $reason")
            webView.evaluateJavascript("window.__streamDeckLaunchFailed && window.__streamDeckLaunchFailed()", null)
        }

        /** Private backup of the sign-in so a lost web view session doesn't need a new code. */
        @JavascriptInterface
        fun saveAuthBackup(value: String) {
            getSharedPreferences("streamdeck.auth", MODE_PRIVATE).edit().putString("session", value.take(20000)).apply()
        }

        @JavascriptInterface
        fun readAuthBackup(): String =
            getSharedPreferences("streamdeck.auth", MODE_PRIVATE).getString("session", "") ?: ""

        @JavascriptInterface
        fun clearAuthBackup() {
            getSharedPreferences("streamdeck.auth", MODE_PRIVATE).edit().remove("session").apply()
            NativeLog.add("Sign-in backup cleared")
        }

        @JavascriptInterface
        fun nativeLog(): String = NativeLog.json()

        /** A step from the page's trail, kept even if the page freezes right after. */
        @JavascriptInterface
        fun trace(message: String) {
            lastBeatStep = message.take(200)
            NativeLog.add("page: ${message.take(300)}")
        }

        /** Page heartbeat, once a second. */
        @JavascriptInterface
        fun beat(step: String) {
            val now = SystemClock.elapsedRealtime()
            if (beatGapLogged && lastBeatAt > 0) {
                NativeLog.add("Page heartbeat back after ${now - lastBeatAt} ms (last step: $step)")
            }
            beatGapLogged = false
            lastBeatAt = now
            lastBeatStep = step.take(200)
        }

        /** Open Multi-view with up to four live channels: JSON array of {url,title}. */
        @JavascriptInterface
        fun playMulti(json: String) {
            runOnUiThread {
                if (PlayerActivity.isOpen || !MultiViewActivity.reserveLaunch()) {
                    launchFailed("another player is open")
                    return@runOnUiThread
                }
                val intent = Intent(this@MainActivity, MultiViewActivity::class.java).apply {
                    putExtra(MultiViewActivity.EXTRA_SCREENS, json)
                }
                try { startActivity(intent) } catch (_: Exception) {
                    MultiViewActivity.rejectLaunch()
                    launchFailed("Multi-view could not open")
                }
            }
        }

        @JavascriptInterface
        fun play(json: String) {
            val request = try { JSONObject(json) } catch (_: Exception) {
                runOnUiThread { launchFailed("invalid request") }; return
            }
            val url = request.optString("url")
            if (!url.startsWith("http")) {
                runOnUiThread { launchFailed("invalid stream address") }; return
            }
            runOnUiThread {
                if (MultiViewActivity.isOpen || !PlayerActivity.reserveLaunch()) {
                    launchFailed("another player is open")
                    return@runOnUiThread
                }
                NativeLog.add("Opening player (live=${request.optBoolean("live")})")
                if (!request.optBoolean("live")) PlayerActivity.recentChannels = emptyList()
                val intent = Intent(this@MainActivity, PlayerActivity::class.java).apply {
                    putExtra(PlayerActivity.EXTRA_URL, url)
                    putExtra(PlayerActivity.EXTRA_TITLE, request.optString("title"))
                    putExtra(PlayerActivity.EXTRA_LIVE, request.optBoolean("live"))
                    putExtra(PlayerActivity.EXTRA_START, request.optDouble("startPosition", 0.0))
                    putExtra(PlayerActivity.EXTRA_HAS_NEXT, request.optBoolean("hasNext"))
                }
                try { startActivity(intent) } catch (_: Exception) {
                    PlayerActivity.rejectLaunch()
                    launchFailed("player could not open")
                }
            }
        }

        /** Fetch provider data over this device's own connection (VPN included). */
        @JavascriptInterface
        fun fetchText(requestId: String, url: String, userAgent: String) {
            if (!url.startsWith("http")) return
            Thread {
                var status = 0
                var body = ""
                try {
                    val conn = java.net.URL(url).openConnection() as java.net.HttpURLConnection
                    conn.instanceFollowRedirects = true
                    conn.connectTimeout = 20_000
                    conn.readTimeout = 90_000
                    conn.setRequestProperty("User-Agent", userAgent)
                    conn.setRequestProperty("Accept", "*/*")
                    status = conn.responseCode
                    val stream = if (status >= 400) conn.errorStream else conn.inputStream
                    body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                    conn.disconnect()
                } catch (_: Exception) {
                    status = 0
                }
                val script = "window.__streamDeckFetchDone && window.__streamDeckFetchDone(" +
                    JSONObject.quote(requestId) + "," + status + "," + JSONObject.quote(body) + ")"
                runOnUiThread { webView.evaluateJavascript(script, null) }
            }.start()
        }

        /**
         * Same as [fetchText], but the body is kept as bytes and the page
         * downloads it from /__native-body/<id> — no multi-megabyte script
         * string for the page to compile, which froze Fire Sticks.
         */
        @JavascriptInterface
        fun fetchToUrl(requestId: String, url: String, userAgent: String) {
            if (!url.startsWith("http")) return
            Thread {
                var status = 0
                var bytes = ByteArray(0)
                try {
                    val conn = java.net.URL(url).openConnection() as java.net.HttpURLConnection
                    conn.instanceFollowRedirects = true
                    conn.connectTimeout = 20_000
                    conn.readTimeout = 90_000
                    conn.setRequestProperty("User-Agent", userAgent)
                    conn.setRequestProperty("Accept", "*/*")
                    status = conn.responseCode
                    val stream = if (status >= 400) conn.errorStream else conn.inputStream
                    bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
                    conn.disconnect()
                } catch (_: Exception) {
                    status = 0
                } catch (_: OutOfMemoryError) {
                    status = 0
                    bytes = ByteArray(0)
                }
                val now = SystemClock.elapsedRealtime()
                for (key in bodies.keys.toList()) { val entry = bodies[key]; if (entry != null && now - entry.first > BODY_MAX_AGE_MS) bodies.remove(key) }
                if (status > 0) bodies[requestId] = now to bytes
                val script = "window.__streamDeckFetchReady && window.__streamDeckFetchReady(" +
                    JSONObject.quote(requestId) + "," + status + ")"
                runOnUiThread { webView.evaluateJavascript(script, null) }
            }.start()
        }


        @JavascriptInterface
        fun version(): String = BuildConfig.VERSION_NAME

        /** The page has something on screen: the native loading screen can go. */
        @JavascriptInterface
        fun pageReady() {
            runOnUiThread { hideLoading("page ready") }
        }

        @JavascriptInterface
        fun checkForUpdates() {
            runOnUiThread { appUpdater.checkManually() }
        }

        /** Drops cached site files and reloads the newest published version. */
        @JavascriptInterface
        fun reloadApp(url: String) {
            runOnUiThread {
                NativeLog.add("Page asked for a fresh start (update check)")
                showLoading("Updating to the latest version…", "page asked for a fresh start")
                webView.clearCache(false)
                webView.loadUrl(url)
            }
        }

        /** Hands the player's bottom bar the recent channels: JSON array of {title, url}. */
        @JavascriptInterface
        fun setRecentChannels(json: String) {
            try {
                val array = org.json.JSONArray(json)
                val list = mutableListOf<Pair<String, String>>()
                for (i in 0 until minOf(array.length(), 10)) {
                    val entry = array.getJSONObject(i)
                    val url = entry.optString("url")
                    if (url.startsWith("http")) list.add(entry.optString("title") to url)
                }
                PlayerActivity.recentChannels = list
            } catch (_: Exception) {
            }
        }

        /** Keeps the screen on during long background updates. */
        @JavascriptInterface
        fun setKeepAwake(enabled: Boolean) {
            runOnUiThread {
                if (enabled) webView.keepScreenOn = true else webView.keepScreenOn = false
            }
        }

        /** Records a live channel: JSON {title, programme, url, startAt, endAt} (ms). Returns the id, or "". */
        @JavascriptInterface
        fun startRecording(json: String): String = try {
            RecordingManager.add(applicationContext, json)
        } catch (_: Exception) {
            ""
        }

        @JavascriptInterface
        fun cancelRecording(id: String) = RecordingManager.cancel(applicationContext, id)

        @JavascriptInterface
        fun deleteRecording(id: String) = RecordingManager.delete(applicationContext, id)

        @JavascriptInterface
        fun listRecordings(): String = RecordingManager.listJson(applicationContext)

        @JavascriptInterface
        fun getStorageInfo(): String = RecordingManager.storageJson(applicationContext)

        /** Plays a saved recording in the built-in player. */
        @JavascriptInterface
        fun playRecording(id: String) {
            val file = RecordingManager.filePath(applicationContext, id) ?: return
            val entry = RecordingManager.find(applicationContext, id)
            runOnUiThread {
                if (MultiViewActivity.isOpen || !PlayerActivity.reserveLaunch()) {
                    launchFailed("another player is open")
                    return@runOnUiThread
                }
                PlayerActivity.recentChannels = emptyList()
                val intent = Intent(this@MainActivity, PlayerActivity::class.java).apply {
                    putExtra(PlayerActivity.EXTRA_URL, android.net.Uri.fromFile(file).toString())
                    putExtra(PlayerActivity.EXTRA_TITLE, entry?.optString("title") ?: "Recording")
                    putExtra(PlayerActivity.EXTRA_LIVE, false)
                    putExtra(PlayerActivity.EXTRA_START, 0.0)
                }
                try { startActivity(intent) } catch (_: Exception) {
                    PlayerActivity.rejectLaunch()
                    launchFailed("recording could not open")
                }
            }
        }

    }
}
