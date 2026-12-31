package app.streamdeck.tv

/** Decides when the "No connection" screen is shown, kept or left. Pure, so it can be tested without a TV. */
object OfflineDecision {
    enum class Action { SHOW_OFFLINE, RELOAD, STAY }

    /** How often Jolzplay is contacted while the screen is shown. */
    const val PROBE_EVERY_MS = 15_000L

    /** After Jolzplay answered, the device's own "offline" signal is ignored for this long. */
    const val TRUST_MS = 60_000L

    /** Fire TV's own signal can be wrong for a while, so really reaching Jolzplay counts as connected too. */
    fun connected(systemOnline: Boolean, appReachable: Boolean): Boolean = systemOnline || appReachable

    fun next(screenShown: Boolean, systemOnline: Boolean, appReachable: Boolean): Action = when {
        connected(systemOnline, appReachable) -> Action.RELOAD
        screenShown -> Action.STAY
        else -> Action.SHOW_OFFLINE
    }

    fun shouldProbe(lastProbeAt: Long, now: Long): Boolean = lastProbeAt == 0L || now - lastProbeAt >= PROBE_EVERY_MS
}
