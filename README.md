# LiveLab

**Teach physics with your hands.** LiveLab is a browser app for recording physics lectures from a laptop
webcam while you grab, throw, draw and measure live simulations with your bare hands, a mouse, the keyboard,
your voice or your phone. It records an MP4 with chapters, captions and a thumbnail, and shares lessons with
students as a link.

Everything runs in the browser. Nothing is uploaded unless you export or share something yourself, and it
works offline after the first load.

## Feature tour
- **Hands as the controller.** Pinch to grab and throw; hold poses for quick actions (fist = pause,
  thumbs up = release, peace = next step, open palm = gesture lock). Every gesture also has a mouse and a
  keyboard equivalent. Press `?` in the app for the cheat sheet.
- **Physically right numbers.** Matter.js with custom Coulomb friction, quadratic air drag, Hooke springs and
  rigid pendulums. Every preset and template has a validation test (`npm run test:physics`).
- **50+ pieces of equipment** in 9 categories plus ready-made experiments: balls, ramps, pendulums, springs, carts, pulleys, launchers,
  wave tanks, strings, lenses and mirrors, circuits, magnets, water tanks, gas boxes, orbits and more.
- **Teaching tools:** motion trails, strobe, velocity and acceleration vectors, free-body diagrams, live
  graphs, energy bars, stopwatch, speed gates, ruler and protractor, instant replay, slow motion, predict
  cards ("Which lands first?") with class votes.
- **Chalk** with shape snapping (a drawn circle becomes a ball, a triangle on the floor a ramp), arrows, laser pointer.
- **Lessons:** scenes and steps, speaker notes (never recorded), PDF/slide import onto the board, templates.
- **Recording:** WebCodecs H.264/AAC MP4 (WebM fallback), crash-safe chunk storage and recovery, layouts
  (full, board, side, teacher, vertical 9:16), background blur/replace, auto chapters, captions (SRT/VTT),
  trim, thumbnail picker, ZIP export bundle.
- **Sharing:** student links (play mode with prediction cards), `.livelab` files, Google Classroom share
  button, live class (students follow your stage in real time and vote), phone remote with notes.
- **Optional AI summary and quiz** with your own Anthropic API key (Settings → Integrations); it sends only
  the transcript text and scene titles, and only when you click.
- Keyboard accessible, colour-blind-safe palette, big-text mode, left-handed mode, installable PWA.

## Requirements
- Node 20+ and npm.
- Chrome or Edge (current versions) recommended: WebCodecs MP4 recording and the MediaPipe GPU delegate.
  Other browsers fall back to MediaRecorder for recording; test yours before a lesson.
- A webcam for hand tracking (optional: mouse, keyboard and touch work everywhere).

## Install and run
```bash
npm install
npm run models   # downloads the MediaPipe models and wasm (~41 MB) into public/
npm run dev      # http://localhost:5173
```
Open `http://localhost:5173`. The camera needs `localhost` or HTTPS.

Other pages: `/student.html` (student play / live view) and `/phone.html` (phone remote, opened by QR code).

## Scripts
| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck + production build of all three pages into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run check` | Typecheck + lint + unit tests + physics validation suite |
| `npm run e2e` | Playwright end-to-end tests (Chromium with a fake camera and mic) |
| `npm run models` | Download the MediaPipe models and copy the wasm into `public/` |
| `npm run templates` | Regenerate the lesson templates |

## Deploy to Netlify
The repo includes `netlify.toml`. Either:

1. **Connect the repo** in Netlify (Add new site → Import an existing project). The settings are read from
   `netlify.toml`: build command `npm run models && npm run build`, publish directory `dist`.
2. **Or deploy from your machine:**
   ```bash
   npm run models && npm run build
   npx netlify-cli deploy --prod --dir=dist
   ```

Netlify serves over HTTPS, which the camera, microphone and the PWA need. Any other static host works the
same way: upload `dist/` (it contains the models and wasm).

The phone remote and the live class use the public PeerJS broker by default. If a school network blocks it,
run your own PeerJS server and set its URL in Settings → 📡 Live.

## Documentation
- [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md): for teachers (quick start, gestures, recording, lessons, live class).
- [`CONTRIBUTING.md`](CONTRIBUTING.md): development workflow and how to add a piece of equipment.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the code fits together.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decisions and their trade-offs.
- [`docs/specs/`](docs/specs/): the detailed feature specs.

## Privacy
LiveLab has no server and no analytics. Recordings, lessons and settings stay in your browser (IndexedDB)
until you download or share them. Your Anthropic API key, if you add one, stays in local settings and is
never included in exports.

## Commit convention
[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary [Txxx]`, e.g.
`feat(gestures): fist hold toggles pause [T077]`. Types: `feat`, `fix`, `chore`, `test`, `docs`, `refactor`,
`perf`, `style`.
