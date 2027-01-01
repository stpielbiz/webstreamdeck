package app.streamdeck.tv

/** Acceptance and activity lifetime are separate: an old activity cannot release a newer player. */
class PlaybackOwnership {
    @Volatile private var owner: Any? = null
    @Volatile private var pending = false
    val isOpen: Boolean get() = pending || owner != null

    @Synchronized fun reserve(): Boolean {
        if (isOpen) return false
        pending = true
        return true
    }
    @Synchronized fun attach(instance: Any) { owner = instance; pending = false }
    @Synchronized fun release(instance: Any): Boolean {
        if (owner !== instance) return false
        owner = null
        return true
    }
    @Synchronized fun rejectPending() { pending = false }
}
