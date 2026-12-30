package app.streamdeck.tv

/** Pure timing rules for Multi-view recovery, kept separate for unit tests. */
internal object MultiViewRecovery {
    private const val GIVE_UP_MS = 180_000L
    private const val STEADY_MS = 60_000L
    private const val RETRY_STAGGER_MS = 400L
    private val RETRY_DELAYS_MS = longArrayOf(2_000L, 5_000L, 10_000L, 20_000L, 30_000L)

    /** Increasing delays, with a small per-screen offset to avoid retry bursts. */
    fun retryDelayMs(attempt: Int, screenIndex: Int): Long {
        val base = RETRY_DELAYS_MS[attempt.coerceIn(0, RETRY_DELAYS_MS.lastIndex)]
        return base + screenIndex.coerceAtLeast(0) * RETRY_STAGGER_MS
    }

    fun isSteady(playingSince: Long, now: Long): Boolean =
        playingSince > 0L && now - playingSince > STEADY_MS

    fun shouldGiveUp(failingSince: Long, now: Long): Boolean =
        failingSince > 0L && now - failingSince > GIVE_UP_MS
}
