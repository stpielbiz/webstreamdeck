package app.streamdeck.tv

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Handler
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.media3.common.PlaybackException

/** Files our player can't decode (e.g. zlib-compressed MKV subtitles) are handed to VLC. */
object VlcFallback {
    const val VLC_PACKAGE = "org.videolan.vlc"
    private const val PREFS = "streamdeck.vlcFallback"
    private val ACCENT = Color.rgb(121, 218, 141)

    fun isFormatError(e: PlaybackException): Boolean {
        val codes = setOf(
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
            PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
        )
        if (e.errorCode in codes) return true
        var cause: Throwable? = e.cause
        while (cause != null) {
            if (cause.javaClass.simpleName == "UnrecognizedInputFormatException") return true
            cause = cause.cause
        }
        return false
    }

    private fun key(url: String) = url.substringBefore('?')
    fun remember(ctx: Context, url: String) =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(key(url), true).apply()
    fun needsVlc(ctx: Context, url: String) =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(key(url), false)

    fun isInstalled(ctx: Context) = try {
        ctx.packageManager.getPackageInfo(VLC_PACKAGE, 0); true
    } catch (_: Exception) { false }

    fun playIntent(url: String, title: String, positionMs: Long) = Intent(Intent.ACTION_VIEW).apply {
        setPackage(VLC_PACKAGE)
        setDataAndTypeAndNormalize(Uri.parse(url), "video/*")
        putExtra("title", title)
        if (positionMs > 0) { putExtra("position", positionMs); putExtra("from_start", false) }
    }

    private fun storeIntent(ctx: Context): Intent {
        val amazon = Intent(Intent.ACTION_VIEW, Uri.parse("amzn://apps/android?p=$VLC_PACKAGE"))
        if (amazon.resolveActivity(ctx.packageManager) != null) return amazon
        return Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$VLC_PACKAGE"))
    }

    fun show(activity: Activity, root: FrameLayout, handler: Handler, title: String, onLaunch: () -> Unit, onClose: () -> Unit) {
        fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), activity.resources.displayMetrics).toInt()
        val installed = isInstalled(activity)
        val box = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(36), dp(30), dp(36), dp(30))
            background = GradientDrawable().apply { cornerRadius = dp(18).toFloat(); setColor(Color.rgb(18, 24, 38)); setStroke(dp(2), Color.rgb(33, 57, 59)) }
        }
        fun text(s: String, size: Float, color: Int = Color.WHITE) = TextView(activity).apply {
            text = s; textSize = size; setTextColor(color); setPadding(0, 0, 0, dp(12))
        }
        box.addView(text(if (title.isNotBlank()) title else "This title", 22f))
        box.addView(text("This file can't be played by Jolzplay's player. It plays fine in VLC.", 17f))
        val status = text(
            if (installed) "Opening in VLC…" else "VLC isn't installed on this device. Install it, then play this title again.",
            17f, ACCENT,
        )
        box.addView(status)
        box.addView(text("Your watch time may not be saved when playing in VLC.", 14f, Color.rgb(170, 180, 190)))
        val row = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL; setPadding(0, dp(8), 0, 0) }
        fun button(label: String, onClick: () -> Unit) = Button(activity).apply {
            text = label; isAllCaps = false; textSize = 17f; isFocusable = true
            setTextColor(Color.WHITE)
            val bg = { focused: Boolean -> GradientDrawable().apply {
                cornerRadius = dp(10).toFloat()
                setColor(if (focused) Color.rgb(33, 57, 59) else Color.argb(120, 255, 255, 255))
                setStroke(dp(3), if (focused) ACCENT else Color.TRANSPARENT)
            } }
            background = bg(false)
            setOnFocusChangeListener { _, f -> background = bg(f) }
            setOnClickListener { onClick() }
            setPadding(dp(24), dp(10), dp(24), dp(10))
        }
        val overlay = FrameLayout(activity).apply { setBackgroundColor(Color.argb(200, 0, 0, 0)); isClickable = true }
        var countdown: Runnable? = null
        if (installed) {
            var left = 3
            val now = button("Open VLC now") { countdown?.let { handler.removeCallbacks(it) }; onLaunch() }
            val cancel = button("Cancel") { countdown?.let { handler.removeCallbacks(it) }; onClose() }
            row.addView(now); row.addView(cancel, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(16) })
            countdown = object : Runnable {
                override fun run() {
                    if (left <= 0 || activity.isFinishing) { if (!activity.isFinishing) onLaunch(); return }
                    status.text = "Opening in VLC in $left…"
                    left--
                    handler.postDelayed(this, 1_000)
                }
            }
            handler.post(countdown)
            cancel.post { cancel.requestFocus() }
        } else {
            val get = button("Get VLC") {
                try { activity.startActivity(storeIntent(activity)) } catch (_: Exception) {}
                onClose()
            }
            val close = button("Close") { onClose() }
            row.addView(get); row.addView(close, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(16) })
            get.post { get.requestFocus() }
        }
        box.addView(row)
        overlay.addView(box, FrameLayout.LayoutParams(dp(620), -2, Gravity.CENTER))
        root.addView(overlay, FrameLayout.LayoutParams(-1, -1))
        overlay.visibility = View.VISIBLE
    }
}
