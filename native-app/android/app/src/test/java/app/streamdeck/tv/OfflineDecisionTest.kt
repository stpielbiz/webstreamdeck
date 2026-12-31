package app.streamdeck.tv

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineDecisionTest {
    @Test
    fun `a reachable Jolzplay reloads instead of showing No connection`() {
        assertEquals(OfflineDecision.Action.RELOAD, OfflineDecision.next(screenShown = false, systemOnline = false, appReachable = true))
    }

    @Test
    fun `the screen is shown only when both checks fail`() {
        assertEquals(OfflineDecision.Action.SHOW_OFFLINE, OfflineDecision.next(screenShown = false, systemOnline = false, appReachable = false))
        assertEquals(OfflineDecision.Action.STAY, OfflineDecision.next(screenShown = true, systemOnline = false, appReachable = false))
    }

    @Test
    fun `either check succeeding closes a shown screen`() {
        assertEquals(OfflineDecision.Action.RELOAD, OfflineDecision.next(screenShown = true, systemOnline = false, appReachable = true))
        assertEquals(OfflineDecision.Action.RELOAD, OfflineDecision.next(screenShown = true, systemOnline = true, appReachable = false))
    }

    @Test
    fun `Jolzplay is contacted at most every fifteen seconds while waiting`() {
        assertTrue(OfflineDecision.shouldProbe(0L, 5_000L))
        assertFalse(OfflineDecision.shouldProbe(10_000L, 24_999L))
        assertTrue(OfflineDecision.shouldProbe(10_000L, 25_000L))
    }
}
