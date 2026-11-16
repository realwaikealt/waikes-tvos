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
            val cr = c.contentResolver
            var did = ""
            if (Settings.Global.getInt(cr, Settings.Global.ADB_ENABLED, 0) != 1) { Settings.Global.putInt(cr, Settings.Global.ADB_ENABLED, 1); did += " adb" }
            if (Settings.Global.getInt(cr, "adb_wifi_enabled", 0) != 1) { Settings.Global.putInt(cr, "adb_wifi_enabled", 1); did += " wireless" }
            if (did.isNotEmpty()) ScreenGuard.record(c, "adb keeper", "switched on:$did")
        } catch (e: Exception) {
            ScreenGuard.record(c, "adb keeper", "could not switch ADB on: $e")
        }
    }
}
