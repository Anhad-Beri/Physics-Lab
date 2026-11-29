import type { TakeEvent } from './eventLog';

/** Auto chapters (spec 06 §5): one per scene change, optional predict-card sub-chapters. */
export interface Chapter {
  start: number;
  end: number;
  title: string;
}

export interface ChapterOpts {
  /** YouTube needs chapters ≥ 10 s long. */
  minMs?: number;
  /** Add a sub-chapter at each predict card. */
  cards?: boolean;
  /** Title of the opening chapter when the take has no start event title. */
  firstTitle?: string;
}

const clip = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function buildChapters(
  events: readonly TakeEvent[],
  durationMs: number,
  opts: ChapterOpts = {},
): Chapter[] {
  const minMs = opts.minMs ?? 10_000;
  const end = Math.max(0, durationMs);
  const marks: { start: number; title: string }[] = [];
  const startEv = events.find((e) => e.type === 'start');
  marks.push({ start: 0, title: String(startEv?.data.title || opts.firstTitle || 'Intro') });
  for (const e of events) {
    if (e.t >= end) continue;
    if (e.type === 'scene' && e.data.title) marks.push({ start: e.t, title: clip(String(e.data.title)) });
    else if (opts.cards && e.type === 'card' && e.data.question)
      marks.push({ start: e.t, title: clip(`🤔 ${String(e.data.question)}`) });
  }
  marks.sort((a, b) => a.start - b.start);
  // Several marks at the same instant: the last one wins (it is what the viewer sees).
  let ch: Chapter[] = [];
  for (const m of marks) {
    const prev = ch[ch.length - 1];
    if (prev && m.start <= prev.start) prev.title = m.title;
    else ch.push({ start: m.start, end, title: m.title });
  }
  for (let i = 0; i < ch.length; i++) ch[i].end = i + 1 < ch.length ? ch[i + 1].start : end;
  ch = mergeSame(ch);
  // Merge chapters shorter than the minimum into a neighbour, keeping the longer one's title.
  for (;;) {
    if (ch.length < 2) break;
    const i = ch.findIndex((c) => c.end - c.start < minMs);
    if (i < 0) break;
    const j = i + 1 < ch.length ? i + 1 : i - 1;
    const [a, b] = i < j ? [ch[i], ch[j]] : [ch[j], ch[i]];
    const title = a.end - a.start >= b.end - b.start ? a.title : b.title;
    ch.splice(Math.min(i, j), 2, { start: a.start, end: b.end, title });
    ch = mergeSame(ch);
  }
  if (ch.length) ch[0].start = 0;
  return ch;
}

/** Adjacent chapters with the same title become one (going back to a scene). */
function mergeSame(ch: Chapter[]): Chapter[] {
  const out: Chapter[] = [];
  for (const c of ch) {
    const p = out[out.length - 1];
    if (p && p.title === c.title) p.end = c.end;
    else out.push({ ...c });
  }
  return out;
}

/** "1:12" / "1:02:03" (YouTube description timestamps). */
export function ytTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** YouTube chapter list for the video description (needs ≥ 3 chapters to show on YouTube). */
export function chaptersToYouTube(ch: readonly Chapter[]): string {
  return ch.map((c) => `${ytTime(c.start)} ${c.title}`).join('\n') + (ch.length ? '\n' : '');
}

/** "00:01:12.000" */
export function vttTime(ms: number): string {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor((t % 3_600_000) / 60_000);
  const s = Math.floor((t % 60_000) / 1000);
  const f = t % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}.${p(f, 3)}`;
}

/** WebVTT chapters track (kind="chapters"). */
export function chaptersToVtt(ch: readonly Chapter[]): string {
  const cues = ch.map(
    (c, i) => `${i + 1}\n${vttTime(c.start)} --> ${vttTime(c.end)}\n${c.title.replace(/-->/g, '→')}`,
  );
  return `WEBVTT\n\n${cues.join('\n\n')}${cues.length ? '\n' : ''}`;
}
