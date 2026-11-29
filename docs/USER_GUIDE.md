# LiveLab user guide (for teachers)

LiveLab turns your laptop into a physics studio. You stand (or sit) in front of the webcam, the
simulation appears around you, and you grab, throw and draw with your hands while LiveLab records an MP4
you can upload anywhere.

Everything you see on the **stage** (the 16:9 area with the objects) is recorded. Toolbars, side panels,
speaker notes and dialogs are **never** recorded, so you can keep your notes on screen.

---

## 1. Quick start (5 minutes)
1. Open LiveLab in Chrome or Edge. The first visit downloads the hand-tracking models; after that it
   also works offline.
2. On the start screen choose **📷 Use camera + hands** (or **🖱 Mouse & keyboard**). Allow the camera.
3. Hold up one hand, palm facing the camera. A ring cursor appears between your thumb and index finger.
4. **Pinch** (touch thumb and index) on the ball, move, open your fingers: you've thrown it. 🎉
5. **Pinch and hold** on empty space to open the equipment menu. Slide to an item and open your fingers
   to place it.
6. Press **F9** (or the ● button) to record. Press F9 again to stop and review.

No webcam? Everything works with the mouse: drag = pinch, right-click or **E** = menu, and the keys below.

---

## 2. Gestures cheat sheet
Every pose gesture needs a short **hold** and shows a filling ring, so it won't fire by accident.
Press **?** in the app for this list with your current settings.

| Gesture | Does | Key / mouse |
| --- | --- | --- |
| 🤏 Pinch | Grab, drag and throw things; tap to select | Mouse drag |
| 🤏⏳ Pinch and hold on empty space | Equipment menu | E |
| ✊ Fist (hold) | Pause / resume time | P |
| 👍 Thumbs up (hold) | Release / fire / reveal | Space |
| ✌️ Peace (hold) | Next step; swipe left for previous | → / ← |
| 🤙 Call me (hold) | Instant replay | Q |
| ☝️ Point (hold over a thing) | Inspect its numbers | Click |
| 🖐️💨 Palm swipe | Erase chalk | X |
| ✋ Palm to camera, still 1 s | Gesture lock on / off | L |
| 🤏🤏 Two-hand pinch | Stretch / rotate a thing; zoom on empty space | + / − |

**Gesture lock** (✋ held still for 1 s, or **L**) freezes all hand gestures so you can talk with your hands.
A lock icon shows on stage while it is on. Do the same again to unlock.

Each gesture can be turned off, and pinch sensitivity and hold time adjusted, in **Settings → ✋ Hands**.
Left-handed? Settings → ✋ Hands → Left-handed mode moves the panels.

### Keyboard
| Key | Does | Key | Does |
| --- | --- | --- | --- |
| Space | Release / fire / reveal | Z / Shift+Z | Undo / redo |
| P | Pause / resume | R | Reset scene |
| S | Slow motion 1 → 0.5 → 0.25 → 0.1 | Del | Delete selection |
| . | Frame step (while paused) | E | Equipment menu |
| Q | Instant replay | D | Draw tool cycle |
| G | Graphs for the selection | U | Undo shape snap |
| F | Free-body diagram | L | Gesture lock |
| T | Motion trails | W | Stopwatch |
| + / − / 0 | Zoom in / out / reset | [ | Show / hide side panel |
| / | Command bar | N | Speaker notes |
| , | Settings | ? | Cheat sheet |
| F9 or Ctrl+R | Record / stop | Ctrl+S | Save lesson |

### The command bar (`/`)
Type what you want and press Enter. Suggestions appear as you type. Examples:
`add 3 balls`, `add a 2 kg box`, `ramp 30°`, `pendulum 1.5 m`, `gravity moon`, `air on`, `graph velocity`,
`forces on`, `trails on`, `slow motion 0.25`, `ask Which lands first? | Feather | *Same time | Ball`,
`chalk yellow`, `layout side`, `theme chalkboard`, `record`, `stop`.

With voice commands on (Settings → 🎙 Voice), you can say the same phrases, starting with "LiveLab…"
when the wake word is required.

---

## 3. Building a scene
- **Equip menu** (pinch-hold, **E**, or the ＋ Equip button): categories ring → items ring. The Quick slot has
  ball, box, ramp, pendulum, spring and draw.
- **Experiments** (🧪): ready-made setups such as free fall, feather vs ball, bouncing ball, inclined plane,
  pendulum, collision, spring, moon gravity, sound waves and a simple circuit. **Templates** in the lesson
  library cover whole topics (kinematics, Newton's laws, friction, energy, momentum, orbits, SHM, waves,
  optics, circuits).
- **Select** a thing (tap or click) to open its **properties** on the right: mass, size, material, friction,
  bounce, colour, plus 📈 graphs, strobe, FBD, freeze and delete. The readout block mirrors the numbers on
  stage.
- **Draw** (✏️ or **D**): chalk, arrows, laser. Drawn shapes snap to objects: a circle becomes a ball, a
  triangle on the floor a ramp. Press **U** right after to keep the plain drawing instead.
- **Measure** (📏): ruler, protractor, stopwatch, speed gates.
- **Undo** anything with **Z**; **R** resets the scene to how it was when you loaded it.

The numbers are real: 1 m = 100 px on the stage, g = 9.81 m/s² unless you change it, friction and drag use
proper physics models. Slow motion never changes the physics, only the playback speed.

---

## 4. Lessons, scenes and steps
- A **lesson** is a list of **scenes**; each scene can have **steps** (e.g. "add the ramp", "ask the
  prediction", "release"). ✌️ Peace / → goes to the next step, then the next scene.
- **Speaker notes** (N) sit in the side panel and on your phone remote. They are never recorded.
- **Lesson library** (📚): your lessons, templates, import of `.livelab` files and PDFs/slides (each page
  becomes a board background).
- Lessons autosave in the browser. Use **Export** in the lesson library to download a `.livelab` copy, and
  **📥 Import .livelab…** to open one on another computer.
- **Rehearse** (practice run) times each scene without recording and shows a summary.

---

## 5. Recording
1. Press **●** or **F9**. The **preflight** checks the camera, microphone, light, storage and browser, and
   lets you pick the quality (480p, 720p, 1080p, vertical 9:16), the layout, captions and a countdown.
2. Press **Start recording**. A red border shows around the window while recording (it is not in the
   video). **F9** pauses / stops; the timer is on the toolbar and your phone.
3. The **review** dialog opens: play it back, then
   - ✂ **Trim** the start and end (snaps to your first action);
   - 🖼 **Thumbnail**: pick from moments LiveLab suggests (highest energy, releases, reveals);
   - 📦 **Export**: MP4 plus chapters (for YouTube descriptions), captions (SRT/VTT), the thumbnail and the
     lesson file, as one ZIP or separate files;
   - ✨ **AI quiz** (optional, see §8).
4. Upload the MP4 to YouTube, Drive, your LMS… yourself. LiveLab never uploads anything.

**Layouts** (toolbar → Layout): *Full* (camera behind the stage), *Board* (stage with you in a bubble),
*Side* (you beside the stage), *Teacher* (mostly you), *Vertical* (9:16 for shorts).
**Camera background**: blur, replace or remove the room behind you.

**Never lose a take:** recordings are written to the browser in chunks while you record. If the browser
crashes, LiveLab offers to **recover** the recording the next time you open it.

**Zoom / Meet / Teams:** Settings or the command bar → "Use LiveLab in Zoom / Meet / Teams" explains how
to open the output window and capture it with OBS's virtual camera.

---

## 6. Sharing with students
- **Share with students** (🔗): creates a link that opens the lesson in **play mode** on
  `student.html`: students can run the scenes, answer the prediction cards and try things themselves. Large
  lessons are offered as a `.livelab` file for students to open instead. The **Share to Classroom** button
  posts the link to Google Classroom.
- Students' work stays in their own browser.

## 7. Live class
1. **🔴 Go live to students**: LiveLab shows a code, a link and a QR code.
2. Students open the link (or `student.html` and type the code) on any device. They see your stage live
   (about 0.15 s behind), read-only.
3. When you show a prediction card, students vote on their device and you see the tally. Reveal with 👍 /
   Space; each student sees whether they were right.
4. The toolbar shows "Live class: N students". End the class from the same dialog.

**Phone remote** (📱): scan the QR code with your phone to get Next / Previous / Release / Pause / Record
buttons, your speaker notes and the recording timer.

The live class and phone remote connect through the internet via a public relay (PeerJS). If your school
network blocks it, ask IT for your own PeerJS server and set it in Settings → 📡 Live.

## 8. AI summary and quiz (optional)
In the review dialog, **✨ AI quiz** writes a short summary, key terms and a 5-question multiple-choice
quiz from your take's captions. It needs your own Anthropic API key (Settings → 🔌 Integrations).
Only the transcript text and scene titles are sent, and only when you click **Make summary & quiz**.
Download it as Markdown, as CSV (for Kahoot or Google Forms) or as a printable page with the answers on a
separate sheet. Always read the questions before using them.

---

## 9. Tips
- **Lighting:** light from the front, not a window behind you. Preflight warns when it's too dark.
- **Distance:** sit about an arm's length away so both hands fit in the frame.
- **Slow laptop?** Settings → ⚡ Performance mode (turns on automatically when frames get slow).
- **Accessibility:** everything works from the keyboard (Tab, Enter, the keys above); Settings → 🎨 Display
  has big text, high contrast and a colour-blind-safe palette.
- **Something stuck?** Esc closes menus and dialogs; R resets the scene; Z undoes.
