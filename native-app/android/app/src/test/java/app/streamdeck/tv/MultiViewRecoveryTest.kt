package app.streamdeck.tv

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MultiViewRecoveryTest {
    @Test
    fun `retry delays increase and remain capped`() {
        assertEquals(2_000L, MultiViewRecovery.retryDelayMs(0, 0))
        assertEquals(5_000L, MultiViewRecovery.retryDelayMs(1, 0))
        assertEquals(10_000L, MultiViewRecovery.retryDelayMs(2, 0))
        assertEquals(20_000L, MultiViewRecovery.retryDelayMs(3, 0))
        assertEquals(30_000L, MultiViewRecovery.retryDelayMs(4, 0))
        assertEquals(30_000L, MultiViewRecovery.retryDelayMs(20, 0))
    }

    @Test
    fun `screens do not retry in the same instant`() {
        assertEquals(2_000L, MultiViewRecovery.retryDelayMs(0, 0))
        assertEquals(2_400L, MultiViewRecovery.retryDelayMs(0, 1))
        assertEquals(2_800L, MultiViewRecovery.retryDelayMs(0, 2))
        assertEquals(3_200L, MultiViewRecovery.retryDelayMs(0, 3))
    }

    @Test
    fun `only a full minute of playback counts as steady`() {
        assertFalse(MultiViewRecovery.isSteady(0L, 120_000L))
        assertFalse(MultiViewRecovery.isSteady(1_000L, 61_000L))
        assertTrue(MultiViewRecovery.isSteady(1_000L, 61_001L))
    }

    @Test
    fun `failure window starts only after a failure`() {
        assertFalse(MultiViewRecovery.shouldGiveUp(0L, 500_000L))
        assertFalse(MultiViewRecovery.shouldGiveUp(10_000L, 190_000L))
        assertTrue(MultiViewRecovery.shouldGiveUp(10_000L, 190_001L))
    }
}
