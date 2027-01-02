# Playlists screen remote navigation and missing Home screen image on Fire TV

## What I found

**Playlists screen.** The buttons on the list of playlists (Use, Test, Edit, Delete, Add a source) are the only buttons in the TV experience that do not carry the shared green selection highlight. The remote does move between them, but the only sign is a one-pixel outline that is practically invisible on a TV, so it looks as if nothing can be selected. The other steps of that screen (choosing a type, entering details, confirming a delete) are highlighted correctly. This has been the case since the shared highlight was introduced in October; it was not caused by a recent update, and it affects every account, not only your sister's.

I could not watch her device, so I have not confirmed this is exactly what she sees. The first step below checks it, and the second makes the screen hold up even if something else is involved.

**Home screen image.** The app's image files and the setting that tells Fire TV which image to show have not changed since early November, and every app update since then contains the same image. Fire TV keeps its own copy of each app's picture and sometimes drops it when an app is updated in place, which matches "the app works but the image disappeared after an update". I can't confirm that from here; restarting the Fire Stick (Settings → My Fire TV → Restart) normally brings it back and is worth trying today.

## Steps

1. Reproduce on the Playlists screen in TV mode with a remote-style keyboard: confirm the selection moves but is not visible, on an account with one playlist and with several.
2. Give every button in the playlist list the same unmistakable highlight as the rest of the TV app, and make the screen always start with a visibly selected button (the first playlist's Edit, or Add a source when there are none).
3. Make the screen recover by itself: if the selection is ever lost (for example after a playlist is deleted or the list reloads), the next arrow press selects the first button instead of doing nothing.
4. Record remote presses on this screen in the diagnostic log, so if your sister still has trouble her log shows exactly what happened.
5. Fire TV image: declare the image on the app's start screen entry as well as on the app itself, and add the larger size Fire TV asks for on newer sticks, so the picture is found again after an update instead of depending on Fire TV's saved copy.
6. Check: remote navigation through every button and step of the Playlists screen in the browser, existing tests still passing, and the Android files still valid.

## What arrives when

- Steps 2–4 are site changes: live for everyone as soon as you publish, no app update needed.
- Step 5 arrives with the next Fire TV app update. I can't test the Home screen image on a real Fire Stick, so tell me whether it returns after that update (or after a restart).

## Technical details

- `src/routes/_authenticated/playlists.tsx`: add `data-tv-focus` to the five list buttons (`[data-pl-row]`), which the shared rule `[data-tv-focus]:focus` in `src/styles.css` styles. The page's own capture-phase arrow handler stays the owner of movement (it calls `stopPropagation`, so the shell's `useSpatialNav` does not double-handle). In the list step, when `document.activeElement` is not one of the row buttons, focus the entry button; re-run the entry-focus effect when the list query settles. Add `debugLog("keys", …)` for arrow presses and the resulting target.
- `native-app/android/app/src/main/AndroidManifest.xml`: add `android:banner="@drawable/banner"` and `android:icon` to the `MainActivity` entry (the one with `LEANBACK_LAUNCHER`), keeping the application-level values.
- `native-app/android/app/src/main/res`: the banner exists only as `drawable-xhdpi/banner.png` (320×180). Add a default-density copy under `drawable/` so a lookup at another density cannot come back empty.
- No data, sign-in or playback code changes.
