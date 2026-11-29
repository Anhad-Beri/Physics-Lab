import { boot } from '../app/boot';
import { lessonFromHash } from '../live/share';

/**
 * student.html (spec 08 §3): play a lesson shared by link (`#lesson=…`) or a .livelab file, with the
 * same engine and tools as the teacher's app, no recording and no camera unless the student asks.
 */
const app = boot(document.getElementById('app')!, { student: true });

async function loadFromHash(): Promise<void> {
  await app.lessons?.ready;
  if (!/lesson=/.test(location.hash)) {
    app.toast('Open the link your teacher shared, or a .livelab lesson file', 'info');
    return;
  }
  const l = lessonFromHash(location.hash);
  if (!l) {
    app.toast('This lesson link is broken or incomplete: ask for the .livelab file instead', 'warn');
    return;
  }
  await app.lessons?.adopt(l);
  if (app.commands.has('mode')) app.commands.run('mode', { mode: 'present' });
  document.title = `${l.title} · LiveLab`;
}
void loadFromHash();
window.addEventListener('hashchange', () => void loadFromHash());
