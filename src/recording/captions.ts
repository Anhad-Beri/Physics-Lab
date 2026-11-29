/**
 * Live captions → cues → SRT / WebVTT (spec 06 §5). Times are recording ms.
 * A cue starts at the first interim result of its phrase and ends at the final result; long
 * phrases split into cues of at most 2 lines × 42 characters, timed by their share of the text.
 */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

export const MAX_CHARS = 42;
export const MAX_LINES = 2;
/** A cue is on screen at least this long. */
const MIN_CUE_MS = 700;
/** Estimated speaking time per character when a final arrives with no interim before it. */
const MS_PER_CHAR = 55;

/** Word-wrap to lines of at most `max` characters (very long words are hard-split). */
export function wrapLines(text: string, max = MAX_CHARS): string[] {
  const lines: string[] = [];
  let line = '';
  for (let w of text.trim().split(/\s+/).filter(Boolean)) {
    while (w.length > max) {
      if (line) lines.push(line);
      line = '';
      lines.push(w.slice(0, max));
      w = w.slice(max);
    }
    if (!line) line = w;
    else if (line.length + 1 + w.length <= max) line += ` ${w}`;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Split a cue into cues of ≤ MAX_LINES lines, time shared by character count. */
export function splitCue(c: Cue, max = MAX_CHARS, lines = MAX_LINES): Cue[] {
  const ls = wrapLines(c.text, max);
  if (ls.length === 0) return [];
  const chunks: string[] = [];
  for (let i = 0; i < ls.length; i += lines) chunks.push(ls.slice(i, i + lines).join('\n'));
  const total = chunks.reduce((s, x) => s + x.length, 0);
  const span = Math.max(0, c.end - c.start);
  const out: Cue[] = [];
  let t = c.start;
  chunks.forEach((text, i) => {
    const end = i === chunks.length - 1 ? c.end : Math.round(t + (span * text.length) / total);
    out.push({ start: Math.round(t), end, text });
    t = end;
  });
  return out;
}

/** Collects recognizer results into cues. */
export class CaptionCollector {
  private cues: Cue[] = [];
  private phraseStart: number | null = null;
  /** Latest text for burned-in captions (interim or final). */
  current = '';
  currentAt = 0;

  interim(text: string, t: number): void {
    if (!text.trim()) return;
    if (this.phraseStart === null) this.phraseStart = t;
    this.current = text.trim();
    this.currentAt = t;
  }

  final(text: string, t: number): void {
    const s = text.trim();
    const prevEnd = this.cues.length ? this.cues[this.cues.length - 1].end : 0;
    const start = Math.max(prevEnd, this.phraseStart ?? t - s.length * MS_PER_CHAR, 0);
    this.phraseStart = null;
    if (!s) return;
    const end = Math.max(t, start + MIN_CUE_MS);
    this.cues.push(...splitCue({ start, end, text: s }));
    this.current = s;
    this.currentAt = t;
  }

  /** Burn-in text at time t: what is being said now, held 3 s after a phrase ends. */
  textAt(t: number): string {
    return this.current && t - this.currentAt < 3000 ? this.current : '';
  }

  get list(): readonly Cue[] {
    return this.cues;
  }

  clear(): void {
    this.cues = [];
    this.phraseStart = null;
    this.current = '';
    this.currentAt = 0;
  }
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function stamp(ms: number, sep: ',' | '.'): string {
  const t = Math.max(0, Math.round(ms));
  return `${pad(Math.floor(t / 3_600_000))}:${pad(Math.floor((t % 3_600_000) / 60_000))}:${pad(Math.floor((t % 60_000) / 1000))}${sep}${pad(t % 1000, 3)}`;
}
export const srtTime = (ms: number) => stamp(ms, ',');
export const vttCueTime = (ms: number) => stamp(ms, '.');

/** SubRip: numbered cues, comma milliseconds, blank line between cues. */
export function toSrt(cues: readonly Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n');
}

/** WebVTT: header, dot milliseconds; "-->" in text is escaped. */
export function toVtt(cues: readonly Cue[]): string {
  const body = cues
    .map((c) => `${vttCueTime(c.start)} --> ${vttCueTime(c.end)}\n${c.text.replace(/-->/g, '→')}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

/** Shift cues by `ms` (trim), dropping those that end before 0 and clamping starts. */
export function shiftCues(cues: readonly Cue[], ms: number, durationMs = Infinity): Cue[] {
  return cues
    .map((c) => ({ ...c, start: Math.max(0, c.start + ms), end: Math.min(durationMs, c.end + ms) }))
    .filter((c) => c.end > c.start);
}
