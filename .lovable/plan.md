# VLC fallback when the Fire TV player can't open a file

## What the user sees
1. Jolzplay always tries its own player first.
2. If the file can't be opened (like Dexter S1E3: unsupported file format, not a network problem), playback stops retrying and a dialog appears: "This file can't be played by Jolzplay's player. It plays fine in VLC."
3. If VLC is installed: the dialog says "Opening in VLC…" and VLC starts on its own after a short countdown (about 3 s), at the saved position when possible. A Cancel button stays focused so Back/OK can stop it.
4. If VLC is not installed: the dialog explains VLC is needed, with "Get VLC" (opens VLC in the Amazon Appstore) and "Close". After installing, playing the title again opens VLC automatically.
5. Every VLC hand-off shows a note: "Your watch time may not be saved when playing in VLC."
6. Network/provider errors keep the current reconnect behaviour — no VLC prompt for those.

## Technical details
- `PlayerActivity.kt` (and MultiViewActivity for single tiles): in `onPlayerError`, classify errors. Format/parse errors (`ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED`, `PARSING_CONTAINER_MALFORMED`, `DECODER_INIT_FAILED`, `DECODING_FORMAT_UNSUPPORTED`, extractor `UnrecognizedInputFormatException`) skip `scheduleReconnect` and go to the fallback; others keep reconnecting.
- Native fallback UI inside PlayerActivity (remote-friendly, focused buttons). VLC detection via `packageManager.getLaunchIntentForPackage("org.videolan.vlc")` (add `<queries>` package entry in the manifest).
- Launch VLC with `ACTION_VIEW`, `setPackage("org.videolan.vlc")`, data = stream URL, mime `video/*`, extra `position` (ms) and `title`. Save last known position before handing off; read VLC's result `extra_position` when it returns via `startActivityForResult` and save it as progress if provided (best effort — hence the warning).
- "Get VLC": `amzn://apps/android?p=org.videolan.vlc`, falling back to the Play Store URL.
- Remember per title on-device that it needs VLC, so the next play skips straight to the VLC step (still showing the warning).
- Report the fallback to the site via the existing close callback with a reason, so the web side can log it in diagnostics.
- Requires a new Fire TV app release; add a rule line to `native-app/AGENTS.md`.
