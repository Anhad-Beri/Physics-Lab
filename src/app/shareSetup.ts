import { signal } from '@preact/signals';
import { studentLink } from '../live/share';
import type { App } from './App';

/** The 🔗 Share dialog: the student link (or "too long → use the file"). */
export const shareUi = signal<{ open: boolean; url: string; tooLong: boolean; title: string }>({
  open: false,
  url: '',
  tooLong: false,
  title: '',
});

/** Student link for the open lesson (current scene folded in). */
export function currentStudentLink(app: App): { url: string; tooLong: boolean; title: string } | null {
  const l = app.lessons?.snapshot();
  if (!l) return null;
  return { ...studentLink(l, location.href), title: l.title };
}

export function setupShare(app: App): void {
  app.commands.register({
    name: 'share',
    label: 'Share with students',
    run: () => {
      const link = currentStudentLink(app);
      if (!link) return;
      shareUi.value = { open: true, ...link };
    },
  });
  app.escapeHandlers.unshift(() => {
    if (!shareUi.value.open) return false;
    shareUi.value = { ...shareUi.value, open: false };
    return true;
  });
}
