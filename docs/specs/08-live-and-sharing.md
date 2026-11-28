# Spec 08: Live classes, students and sharing

## 1. Zoom / Meet / Teams (virtual camera)
- **In-app OBS guide dialog** (HTML): step-by-step with screenshots drawn as simple illustrations: install OBS → add a "Window Capture" source of the LiveLab "Output window" → Start Virtual Camera → pick "OBS Virtual Camera" in Zoom.
- **Output window:** a button opens `index.html?output=1` in a popup that shows only the composited output canvas at 1280×720, with no UI (synced via BroadcastChannel by streaming the output canvas with `captureStream` → `RTCPeerConnection` loopback, or simpler: the popup renders from a `MediaStream` passed via `window.opener` (same origin)). This gives OBS a clean window to capture.
- A desktop app with a native virtual camera is **out of scope** for this build.

## 2. Phone remote (`live/phoneRemote.ts`, `phone.html`)
- The teacher clicks "📱 Phone remote" → a QR code (qrcode lib) with `phone.html#peer=<hostPeerId>&key=<random6>`.
- Connection: PeerJS (default public broker; broker URL configurable in settings). Data channel JSON messages; the host only accepts a client with the matching key.
- Phone UI: big buttons Previous · Next, Release/Fire, Pause/Resume, Slow-mo, Replay, Undo, Reset, Record/Stop, Lock gestures, plus the current scene/step title and **speaker notes** (large text, scrollable) and the recording timer.
- Protocol: `{ type: 'cmd', name, args? }` client→host; `{ type: 'state', scene, step, notes, recording, paused, timeScale }` host→client on change.
- Reconnect automatically. The host shows a 📱 connected indicator.

## 3. Share link and student play mode (`live/share.ts`, `student.html`)
- "🔗 Share with students" → builds `student.html#lesson=<lz-string compressToEncodedURIComponent(LessonJSON minus large assets)>`. If the URL is > 8 KB, offer "Download .livelab for students" instead (student.html can open a file too).
- **Student play mode:** the same engine and tools (equip, grab, draw, graphs, FBD, measurement, time control), no recording, no camera by default (mouse/touch first; an optional "use my camera for hands" toggle). Scene list to navigate. Speaker notes hidden; captions and predict cards shown, with answers revealed only after the student picks an option.
- Mobile-friendly: touch = pinch, two-finger touch = two-hand gesture.
- Google Classroom: a "Share to Classroom" button opening `https://classroom.google.com/share?url=<encoded student link>` (no API key needed).

## 4. Live class view (`live/liveHost.ts`)
- "🔴 Go live to students" → host peer id + join code + QR. Students open `student.html#live=<hostPeerId>`.
- Host broadcasts at 15 Hz: compact scene state (thing id, type, x, y, angle; full serialization on scene change or every 5 s), strokes (deltas), laser points, caption, card state, clock badges. Students render read-only with interpolation. Bandwidth target < 50 KB/s per student; up to 40 students (PeerJS mesh from the host; warn above 40).
- **Votes:** when a predict card is shown, students tap A–D (one vote, changeable until reveal). The host aggregates; tallies show as bars on the card (recorded). Students see the reveal.
- Student count shows in the HTML toolbar (not recorded).

## 5. Integrations
- **Out of scope for this build:** YouTube upload, Google Drive save, any Google OAuth. Teachers download the MP4/bundle and upload it themselves.
- **AI summary and quiz** (`integrations/aiQuiz.ts`): opt-in. The user pastes their own Anthropic API key in Settings (stored locally, never exported). Sends only the transcript text + scene titles to the Messages API (`https://api.anthropic.com/v1/messages`, header `anthropic-dangerous-direct-browser-access: true`, model id configurable, default `claude-sonnet-5-5`). Prompt asks for JSON: { summary (≤ 120 words), keyTerms[], quiz: [{ question, options[4], answerIndex, explanation }] × 5 }. Validate with zod. Outputs: shown in the review dialog, export as Markdown, CSV (Kahoot/Google Forms import format) and printable HTML. Tests mock fetch. Clearly label "uses your API key; sends transcript text".
