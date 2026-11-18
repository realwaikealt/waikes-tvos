package app.couchtv.launcher

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import org.json.JSONObject

/**
 * Starts the screensaver after a quiet spell even while another app is open (the page only sees idle time while Home is showing).
 * [RemoteKeyService] calls [touch] on every remote key; ScreenGuard (always alive) calls [start] once. Every 30 s: if the screen
 * is on, the minutes in Settings > Screensaver have passed with no key, and nothing is playing sound (so it never covers a
 * movie), Home is brought forward and shows the saver. Once per quiet spell; any key re-arms it.
 */
object IdleSaver {
    private val main = Handler(Looper.getMainLooper())
    private var started = false
    @Volatile private var last = SystemClock.elapsedRealtime()
    @Volatile private var fired = false

    /** Packages that show the TV's HDMI and live inputs (the TCL TV app, Android TV's input apps). Never covered by the saver. */
    private val TV_INPUT_APPS = setOf(
        "com.tcl.tv", "com.tcl.tvinput", "com.android.tv", "com.google.android.tv", "com.google.android.tvtuner",
        "com.droidlogic.tv.settings", "com.mediatek.tv.tvinput", "com.mediatek.wwtv.tvcenter"
    )

    fun touch() { last = SystemClock.elapsedRealtime(); fired = false }

    private fun minutes(c: Context): Int = try {
        val raw = c.getSharedPreferences("page", Context.MODE_PRIVATE).getString("tvhome.settings", null)
        val s = if (raw == null) null else JSONObject(raw)
        if (s != null && s.has("saver")) s.optInt("saver", 10) else 10
    } catch (e: Exception) { 10 }

    private fun featureOn(c: Context): Boolean =
        c.getSharedPreferences("page", Context.MODE_PRIVATE).getString("tvhome.saver_on", "1") != "0"

    fun start(c: Context) {
        if (started) return
        started = true
        val app = c.applicationContext
        val tick = object : Runnable {
            override fun run() {
                try { check(app) } catch (e: Exception) { /* try again next time */ }
                main.postDelayed(this, 30_000)
            }
        }
        main.postDelayed(tick, 30_000)
    }

    private fun check(c: Context) {
        val pm = c.getSystemService(Context.POWER_SERVICE) as PowerManager
        // Screen off: nothing to read or do, and standby is not "a quiet spell" (else the saver came up seconds after power-on).
        if (!pm.isInteractive) { last = SystemClock.elapsedRealtime(); return }
        if (fired) return
        val m = minutes(c)
        if (m <= 0 || !featureOn(c)) return
        if ((c.getSystemService(Context.AUDIO_SERVICE) as AudioManager).isMusicActive) { last = SystemClock.elapsedRealtime(); return }
        if (SystemClock.elapsedRealtime() - last < m * 60_000L) return
        val top = ScreenGuard.topPackage(c)
        // On an HDMI input (an Xbox, a game console) the TV's own input app is in front and this app sees no key
        // presses, so "idle" is not true: bringing Home forward would kick the person off their input.
        if (top in TV_INPUT_APPS) { last = SystemClock.elapsedRealtime(); return }
        fired = true
        ScreenGuard.record(c, "screensaver", "idle ${m} min over $top")
        c.startActivity(Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("screensaver", true))
    }
}
