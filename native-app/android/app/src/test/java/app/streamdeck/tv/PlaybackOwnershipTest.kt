package app.streamdeck.tv
import org.junit.Assert.*
import org.junit.Test

class PlaybackOwnershipTest {
    @Test fun rapidSwitchesNeverDropTheNextLaunch() {
        val state = PlaybackOwnership()
        repeat(15) {
            assertTrue(state.reserve())
            assertTrue(state.isOpen)
            assertFalse(state.reserve())
            val activity = Any()
            state.attach(activity)
            assertTrue(state.release(activity))
            assertFalse(state.isOpen)
        }
    }
    @Test fun lateDestroyCannotReleaseNewerPlayer() {
        val state = PlaybackOwnership()
        val first = Any(); val second = Any()
        assertTrue(state.reserve()); state.attach(first)
        assertTrue(state.release(first))
        assertTrue(state.reserve()); state.attach(second)
        assertFalse(state.release(first))
        assertTrue(state.isOpen)
        assertTrue(state.release(second))
    }
    @Test fun failedStartReleasesReservation() {
        val state = PlaybackOwnership()
        assertTrue(state.reserve())
        state.rejectPending()
        assertFalse(state.isOpen)
        assertTrue(state.reserve())
    }
}
