# Spec 06: Recording and export

## 1. Recorder state machine (`record/recorder.ts`)
`idle → preflight → countdown → recording ⇄ paused → finalizing → review → idle`
- **Preflight** (spec 09 §3) ends with the output preset chosen.
- **Countdown:** 3-2-1 big numbers on the HTML overlay (not recorded; recording starts after "1").
- **Recording:** a red border around the window and a timer + level meter in the toolbar (HTML only). `F9`/`Ctrl+R`/button/voice/phone toggles. **Pause/resume** keeps one file (timestamps continue without the gap).
- Switching to Present mode is automatic (spec 05 §2).
- **Finalizing:** flush the encoders, finish the muxer, write the final blob to IndexedDB.
- **Review** dialog: video player, duration, size, buttons: Download MP4 · Export bundle · Trim · Re-record (discard, confirm) · Back to lesson.

## 2. Output presets
| Preset | Size | fps | Video bitrate |
|---|---|---|---|
| 720p (default on low-end/performance mode) | 1280×720 | 30 | 4 Mbps |
| 1080p | 1920×1080 | 30 | 8 Mbps |
| Vertical (Shorts/Reels) | 1080×1920 | 30 | 8 Mbps |
The aspect ratio is chosen in preflight. The compositor renders the chosen layout at the output size every frame (spec 07 §1). The Vertical layout is forced for the vertical preset.

## 3. Encoding pipeline (`record/encoderMp4.ts`)
- Video: `new VideoFrame(outputCanvas, { timestamp })` each output frame (30 fps tick from the frame loop; drop frames rather than block). `VideoEncoder` config `avc1.640028` (High) → fallback `avc1.42E01F` (Baseline) via `VideoEncoder.isConfigSupported`, `latencyMode: 'realtime'`, **keyframe every 1 s** (`encode(frame, { keyFrame })`).
- Audio: mic `MediaStreamTrack` → `MediaStreamTrackProcessor` → `AudioData` → `AudioEncoder` (`mp4a.40.2` AAC, fallback Opus) 128 kbps, 48 kHz, mono.
- Muxer: `mp4-muxer` with `fastStart: 'fragmented'` (fragmented MP4) so chunks can be persisted progressively.
- **Fallback** (no WebCodecs): `MediaRecorder` on `outputCanvas.captureStream(30)` + mic → WebM (VP9/Opus → VP8/Opus). Label the review "WebM (your browser can't make MP4)". Offer conversion via ffmpeg.wasm **only if** it's installed (optional, lazy-loaded; skip if too heavy, and note in DECISIONS).
- Also keep the **encoded chunks** (video + audio EncodedChunks with timestamps and keyframe flags) in IndexedDB for trimming (§6) and crash recovery.

## 4. Crash safety (`record/chunkStore.ts`, `recovery.ts`)
- Persist muxer output fragments and encoded chunks to IndexedDB every ~2 s under a `recordingId`.
- On app start, if an unfinished recording exists → dialog "Recover your last recording (3:12)?" → rebuild the MP4 from the stored chunks → review. Or discard.
- Storage estimate (`navigator.storage.estimate()`) shown in preflight. Warn at < 1 GB free. Request persistent storage (`navigator.storage.persist()`).

## 5. Event log, chapters, captions
- **Event log** (`eventLog.ts`): during recording, append `{ t (recording time, excluding paused time), type, data }` for scene changes, steps, releases, predict card shows/reveals, replays, layout changes.
- **Chapters** (`chapters.ts`): one chapter per scene change (title = scene title), plus optional sub-chapters for predict cards. Export as YouTube-style text ("0:00 Intro\n1:12 Free fall …"; first chapter at 0:00, minimum 10 s apart, merge shorter ones) and as WebVTT chapters.
- **Captions** (`captions.ts`): if enabled in preflight and Web Speech is available, run a separate `SpeechRecognition` (continuous, interim on) during recording. Final results become cues {start, end, text}, with start = time of the first interim of that phrase, and long cues split into ≤ 42 chars × 2 lines. Export **.srt** and **.vtt**.
- **Burned-in captions** option: render the current caption text on the stage (bottom, above the floor strip, recorded) live during recording.

## 6. Trim (`record/trim.ts`)
- Trim editor (HTML dialog): video preview, timeline with a filmstrip (thumbnails every 2 s via a decoded keyframe or the video element), in/out handles, play selection.
- Re-mux without re-encoding: take the stored encoded chunks from the keyframe at or before IN to OUT (video), the matching audio chunks, shift timestamps to start at 0, and mux a new MP4. The cut snaps to the 1 s keyframe grid (show "snapped to 0:12.0"). Shift chapters and captions accordingly.
- Also "Cut out countdown/beginning silence" quick action (removes until the first speech or interaction event).

## 7. Thumbnail (`record/thumbnail.ts`)
- Candidate frames: the decoded frame at each Release/replay/predict reveal event + 1 s, and the frame with max total kinetic energy (from the event log samples). Show 4 candidates. Overlay the lesson/scene title in big type with theme colours. Export PNG 1280×720 (or 1080×1920).

## 8. Export bundle (`record/exportBundle.ts`)
The export dialog offers individual downloads or a ZIP (fflate) containing: `lesson.mp4`, `captions.srt`, `captions.vtt`, `chapters.txt`, `thumbnail.png`, `lesson.livelab`, and `student-link.txt` (spec 08 §3). Filenames use the lesson title slug + date.

## 9. Tests
- Unit: chapter generation, SRT/VTT formatting (timestamps, line splitting), trim chunk selection (keyframe snapping, timestamp shift), state machine transitions (including pause/resume timestamps).
- E2E (Chromium with fake media): record 5 s → stop → review shows duration ≈ 5 s (±0.5) → download produces a non-empty MP4 that `mp4box.js` (dev dependency) parses with 1 video + 1 audio track. Crash recovery: start recording, reload the page mid-way, accept recovery → a valid MP4.
