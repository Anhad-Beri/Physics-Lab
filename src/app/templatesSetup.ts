import { signal } from '@preact/signals';
import { findTemplate, loadTemplate } from '../lessons/templateCatalog';
import { libraryOpen } from './lessonSetup';
import type { App } from './App';

/** The library shows the template picker instead of the saved lessons. */
export const templatePickerOpen = signal(false);

/** Start a new lesson from a template by id or name. Returns false when none matches. */
export async function startFromTemplate(app: App, q: string): Promise<boolean> {
  const meta = findTemplate(q);
  const t = meta ? await loadTemplate(meta.id) : null;
  if (!t || !app.lessons) {
    app.toast(`No lesson template called "${q}"`, 'warn');
    return false;
  }
  await app.lessons.newFromTemplate(t);
  templatePickerOpen.value = false;
  libraryOpen.value = false;
  return true;
}

/** "New from template" (spec 05 §8): Library → 📋 New from template, or the `templates` command. */
export function setupTemplates(app: App): void {
  app.commands.register({
    name: 'templates',
    label: '📋 New lesson from a template',
    run: () => {
      void app.lessons?.refreshList();
      libraryOpen.value = true;
      templatePickerOpen.value = true;
    },
  });
  app.commands.register({
    name: 'newFromTemplate',
    label: 'New lesson from template',
    run: (args) => void startFromTemplate(app, String(args?.id ?? '')),
  });
}
