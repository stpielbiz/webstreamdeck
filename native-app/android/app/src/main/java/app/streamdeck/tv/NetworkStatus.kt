package app.streamdeck.tv

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities

/** Whether the device currently has a working internet connection. */
object NetworkStatus {
    fun isOnline(context: Context): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        return try {
            val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        } catch (_: Exception) {
            true
        }
    }

    /**
     * Really contacts the app's website (any answer counts), because the device's
     * own "internet confirmed" signal can stay wrong while streaming would work.
     * The result is delivered on the main thread.
     */
    fun canReachApp(url: String, onResult: (Boolean) -> Unit) {
        val main = android.os.Handler(android.os.Looper.getMainLooper())
        Thread {
            val reachable = try {
                val origin = java.net.URL(url).let { java.net.URL(it.protocol, it.host, it.port, "/") }
                val connection = origin.openConnection() as java.net.HttpURLConnection
                try {
                    connection.requestMethod = "HEAD"
                    connection.connectTimeout = 4_000
                    connection.readTimeout = 4_000
                    connection.instanceFollowRedirects = false
                    connection.useCaches = false
                    connection.responseCode > 0
                } finally {
                    connection.disconnect()
                }
            } catch (_: Exception) {
                false
            }
            main.post { onResult(reachable) }
        }.start()
    }
}
