package app.couchtv.launcher

import android.content.Context
import android.provider.Settings

/**
 * Keeps ADB reachable on a TV that only has Wireless debugging (Google TV / Android 11+), so the PC can find it
 * again after a restart. Only runs where it was asked for: start the app once with `--ez adb_wifi true`
 * (stored in prefs "home", key "adb_wifi"); `--ez adb_wifi false` stops it. Needs WRITE_SECURE_SETTINGS
 * (granted once over ADB), without it this does nothing. It never turns ADB on for a TV that did not opt in.
 * The PC side (bridge/adbkeep.py) then connects and moves adbd to the fixed port 5555 until the next restart.
 */
object AdbKeeper {
    fun ensure(c: Context) {
        try {
            if (!c.getSharedPreferences("home", Context.MODE_PRIVATE).getBoolean("adb_wifi", false)) return
            kickAfterBoot(c)
            val cr = c.contentResolver
            var did = ""
            if (Settings.Global.getInt(cr, Settings.Global.ADB_ENABLED, 0) != 1) { Settings.Global.putInt(cr, Settings.Global.ADB_ENABLED, 1); did += " adb" }
            if (Settings.Global.getInt(cr, "adb_wifi_enabled", 0) != 1) { Settings.Global.putInt(cr, "adb_wifi_enabled", 1); did += " wireless" }
            if (did.isNotEmpty()) ScreenGuard.record(c, "adb keeper", "switched on:$did")
        } catch (e: Exception) {
            ScreenGuard.record(c, "adb keeper", "could not switch ADB on: $e")
        }
    }

    /**
     * After a restart Android checks Wireless debugging once, often before Wi-Fi is up ("Not connected to any
     * wireless network. Not enabling adbwifi"), and never tries again, while the setting still reads 1. So in
     * the first minutes after boot: wait for Wi-Fi, then switch Wireless debugging off and on once.
     */
    @Volatile private var kicked = false
    private fun kickAfterBoot(c: Context) {
        if (kicked || android.os.SystemClock.elapsedRealtime() > 15 * 60_000L) return
        kicked = true
        val app = c.applicationContext
        Thread({
            try {
                val cm = app.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
                var waited = 0
                while (waited < 10 * 60) {
                    val caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
                    if (caps != null && caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)) break
                    Thread.sleep(5_000); waited += 5
                }
                Thread.sleep(5_000)   // let the network settle
                val cr = app.contentResolver
                Settings.Global.putInt(cr, Settings.Global.ADB_ENABLED, 1)
                Settings.Global.putInt(cr, "adb_wifi_enabled", 0)
                Thread.sleep(1_500)
                Settings.Global.putInt(cr, "adb_wifi_enabled", 1)
                ScreenGuard.record(app, "adb keeper", "Wi-Fi up after ${waited}s: Wireless debugging switched off and on")
            } catch (e: Exception) {
                ScreenGuard.record(app, "adb keeper", "boot kick failed: $e")
            }
        }, "adb-keeper").apply { isDaemon = true }.start()
    }
}
