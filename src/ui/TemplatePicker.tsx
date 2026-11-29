import type { App } from '../app/App';
import { startFromTemplate, templatePickerOpen } from '../app/templatesSetup';
import { TEMPLATES } from '../lessons/templateCatalog';

/** Grid of the 10 lesson templates inside the library dialog. */
export function TemplatePicker({ app }: { app: App }) {
  return (
    <section class="template-picker" aria-label="Lesson templates">
      <p class="muted small">
        A ready-made lesson with scenes, steps, captions, speaker notes and prediction cards. You get your own
        copy to change.
      </p>
      <ul class="template-grid">
        {TEMPLATES.map((t) => (
          <li>
            <button
              type="button"
              class="template-card"
              aria-label={`${t.title} template: ${t.scenes.length} scenes`}
              onClick={() => void startFromTemplate(app, t.id)}
            >
              <span class="ticon" aria-hidden="true">
                {t.icon}
              </span>
              <strong>{t.title}</strong>
              <span class="muted small">{t.summary}</span>
              <span class="muted small">{t.scenes.join(' · ')}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => (templatePickerOpen.value = false)}>
        ← Back to my lessons
      </button>
    </section>
  );
}
