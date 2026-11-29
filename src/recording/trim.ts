import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { TrackConfig } from './chunkStore';

/**
 * Trim (spec 06 §6): cut a take to [IN, OUT] without re-encoding. Video starts at the keyframe at or
 * before IN (keyframes are every second, so the cut snaps to that grid); audio follows the same
 * window; timestamps shift to start at 0 and the chunks are re-muxed into a new MP4.
 * Pure (no DOM): mp4-muxer runs in Node too.
 */
export interface TrimChunk {
  kind: 'video' | 'audio';
  /** µs */
  timestamp: number;
  /** µs (0 when the encoder didn't say) */
  duration: number;
  key: boolean;
  data: Uint8Array;
}

export interface TrimSelection {
  video: TrimChunk[];
  audio: TrimChunk[];
  /** Absolute µs of the first kept video chunk (the snapped IN). */
  startUs: number;
  /** IN after snapping, in ms from the start of the take. */
  inMs: number;
  outMs: number;
}

/** Take start (µs): the first video chunk. */
const baseUs = (chunks: readonly TrimChunk[]) =>
  chunks.find((c) => c.kind === 'video')?.timestamp ?? chunks[0]?.timestamp ?? 0;

/** Keyframe times in ms from the start of the take. */
export function keyTimesMs(chunks: readonly TrimChunk[]): number[] {
  const b = baseUs(chunks);
  return chunks.filter((c) => c.kind === 'video' && c.key).map((c) => (c.timestamp - b) / 1000);
}

/** The keyframe at or before `inMs` (the first keyframe when IN is before it). */
export function snapIn(keyMs: readonly number[], inMs: number): number {
  let best = keyMs[0] ?? 0;
  for (const k of keyMs) if (k <= inMs + 1e-6) best = k;
  return best;
}

export function selectTrim(chunks: readonly TrimChunk[], inMs: number, outMs: number): TrimSelection | null {
  const b = baseUs(chunks);
  const keys = keyTimesMs(chunks);
  if (!keys.length || outMs <= inMs) return null;
  const a = snapIn(keys, Math.max(0, inMs));
  if (outMs <= a) return null;
  const startUs = b + a * 1000;
  const endUs = b + outMs * 1000;
  const video = chunks.filter((c) => c.kind === 'video' && c.timestamp >= startUs && c.timestamp < endUs);
  const audio = chunks.filter((c) => c.kind === 'audio' && c.timestamp >= startUs && c.timestamp < endUs);
  if (!video.length || !video[0].key) return null;
  return { video, audio, startUs, inMs: a, outMs };
}

/** Selected chunks shifted to start at 0 (the source for trimming the trimmed take again). */
export function shiftedChunks(sel: TrimSelection): TrimChunk[] {
  return [...sel.video, ...sel.audio]
    .map((c) => ({ ...c, timestamp: c.timestamp - sel.startUs }))
    .sort((x, y) => x.timestamp - y.timestamp || (x.kind === 'video' ? -1 : 1));
}

/** Duration of the trimmed take (ms). */
export function selectionMs(sel: TrimSelection): number {
  const last = sel.video[sel.video.length - 1];
  const frame = last.duration || frameGap(sel.video);
  return Math.min(sel.outMs - sel.inMs, (last.timestamp + frame - sel.startUs) / 1000);
}

function frameGap(v: readonly TrimChunk[]): number {
  return v.length > 1 ? v[v.length - 1].timestamp - v[v.length - 2].timestamp : 33_333;
}

const durations = (list: readonly TrimChunk[], fallback: number) =>
  list.map((c, i) => c.duration || (i + 1 < list.length ? list[i + 1].timestamp - c.timestamp : fallback));

/** Re-mux a selection into a progressive MP4 (moov up front). */
export function remux(sel: TrimSelection, tracks: { video?: TrackConfig; audio?: TrackConfig }): Uint8Array {
  const v = tracks.video;
  if (!v?.codedWidth || !v.codedHeight) throw new Error('missing video track config');
  const a = sel.audio.length ? tracks.audio : undefined;
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: v.codedWidth, height: v.codedHeight },
    audio: a
      ? {
          codec: a.codec.startsWith('opus') ? 'opus' : 'aac',
          numberOfChannels: a.numberOfChannels ?? 1,
          sampleRate: a.sampleRate ?? 48000,
        }
      : undefined,
    fastStart: 'in-memory',
    // Video starts at 0; audio keeps its offset from it (A/V stay in sync).
    firstTimestampBehavior: 'cross-track-offset',
  });
  const vd = durations(sel.video, frameGap(sel.video));
  // Interleave by time so the muxer gets both tracks in order.
  const items = [
    ...sel.video.map((c, i) => ({ c, d: vd[i] })),
    ...(a ? sel.audio.map((c, i, l) => ({ c, d: durations(l, 21_333)[i] })) : []),
  ].sort((x, y) => x.c.timestamp - y.c.timestamp || (x.c.kind === 'video' ? -1 : 1));
  let firstV = true;
  let firstA = true;
  for (const { c, d } of items) {
    const ts = c.timestamp - sel.startUs;
    if (c.kind === 'video') {
      muxer.addVideoChunkRaw(
        c.data,
        c.key ? 'key' : 'delta',
        ts,
        d,
        firstV ? { decoderConfig: decoderConfig(v) as unknown as VideoDecoderConfig } : undefined,
      );
      firstV = false;
    } else if (a) {
      muxer.addAudioChunkRaw(
        c.data,
        'key',
        ts,
        d,
        firstA ? { decoderConfig: decoderConfig(a) as unknown as AudioDecoderConfig } : undefined,
      );
      firstA = false;
    }
  }
  muxer.finalize();
  return new Uint8Array(target.buffer);
}

function decoderConfig(t: TrackConfig): Record<string, unknown> {
  const out: Record<string, unknown> = { codec: t.codec };
  if (t.description) out.description = t.description;
  if (t.codedWidth) out.codedWidth = t.codedWidth;
  if (t.codedHeight) out.codedHeight = t.codedHeight;
  if (t.sampleRate) out.sampleRate = t.sampleRate;
  if (t.numberOfChannels) out.numberOfChannels = t.numberOfChannels;
  return out;
}

/** "Cut beginning": IN at the first interaction or speech (minus a short lead-in), else null. */
export function firstActivityMs(
  events: readonly { t: number; type: string }[],
  speechStarts: readonly number[] = [],
  leadMs = 500,
): number | null {
  const ACT = ['scene', 'step', 'release', 'card', 'reveal', 'replay'];
  const ev = events.filter((e) => ACT.includes(e.type)).map((e) => e.t);
  const all = [...ev, ...speechStarts].filter((t) => t > 0);
  if (!all.length) return null;
  return Math.max(0, Math.min(...all) - leadMs);
}

/** "0:12.0" */
export const fmtTrimTime = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
};
