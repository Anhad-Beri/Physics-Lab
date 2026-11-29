import { boot } from '../app/boot';
import { setupLiveFollow } from '../app/liveFollow';
import { lessonFromHash } from '../live/share';
import { parseLiveHash } from '../live/liveState';

/**
 * student.html (spec 08 §3–4): play a lesson shared by link (`#lesson=…`) or a .livelab file, or
 * follow a live class (`#live=<host>`), with the same engine as the teacher's app; never records.
 */
const app = boot(document.getElementById('app')!, { student: true });
let following = false;

async function route(): Promise<void> {
  await app.lessons?.ready;
  const live = parseLiveHash(location.hash);
  if (live) {
    // A live class takes over the page; a different class means a fresh start.
    if (following) return location.reload();
    following = true;
    setupLiveFollow(app, live.host, live.transport === 'bc' ? 'bc' : 'peer');
    return;
  }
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
void route();
window.addEventListener('hashchange', () => void route());
