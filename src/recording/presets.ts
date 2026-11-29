import type { RecordOptions } from './recorder';

export interface OutputPreset {
  id: RecordOptions['preset'];
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
}

/** Output presets (spec 06 §2). 480p is the low-end fallback. */
export const OUTPUT_PRESETS: Record<RecordOptions['preset'], OutputPreset> = {
  '480p': { id: '480p', width: 854, height: 480, fps: 30, videoBitrate: 2_000_000 },
  '720p': { id: '720p', width: 1280, height: 720, fps: 30, videoBitrate: 4_000_000 },
  '1080p': { id: '1080p', width: 1920, height: 1080, fps: 30, videoBitrate: 8_000_000 },
  vertical: { id: 'vertical', width: 1080, height: 1920, fps: 30, videoBitrate: 8_000_000 },
};

export const AUDIO_BITRATE = 128_000;

/** H.264 profiles to try, best first (High → Main → Baseline, level 4.0 fits 1080p30). */
export const AVC_CODECS = ['avc1.640028', 'avc1.4D4028', 'avc1.42E028', 'avc1.42E01F'];

/** Even dimensions (H.264 needs them). */
export const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
