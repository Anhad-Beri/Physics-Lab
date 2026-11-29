import { snapChip } from '../app/solidSetup';

/** Shown near a snapped shape for 4 s; one tap (or U) keeps the raw drawing instead. HTML: not recorded. */
export function SnapChip() {
  const c = snapChip.value;
  if (!c) return null;
  return (
    <div class="panel snap-chip" role="status" style={{ left: `${c.at.x}px`, top: `${c.at.y - 70}px` }}>
      <span>{c.text}</span>
      <button type="button" class="small" onClick={() => c.undo()}>
        Undo snap <kbd>U</kbd>
      </button>
    </div>
  );
}
