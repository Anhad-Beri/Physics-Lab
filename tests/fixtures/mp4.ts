import { createFile, MP4BoxBuffer } from 'mp4box';

export interface Mp4Info {
  duration: number;
  fragmented: boolean;
  tracks: {
    type: string;
    codec: string;
    samples: number;
    duration: number;
    width?: number;
    height?: number;
  }[];
}

/** Parse an MP4 with mp4box.js; resolves with the movie info (tracks, codecs, sample counts). */
export function parseMp4(bytes: Uint8Array): Promise<Mp4Info> {
  return new Promise((resolve, reject) => {
    const f = createFile();
    f.onError = (_m, e) => reject(new Error(String(e)));
    f.onReady = (info) => {
      // Count samples by extracting them.
      const counts = new Map<number, number>();
      const span = new Map<number, { min: number; max: number; ts: number }>();
      f.onSamples = (id, _u, samples) => {
        counts.set(id, (counts.get(id) ?? 0) + samples.length);
        for (const x of samples) {
          const sp = span.get(id) ?? { min: Infinity, max: -Infinity, ts: x.timescale };
          sp.min = Math.min(sp.min, x.cts);
          sp.max = Math.max(sp.max, x.cts + x.duration);
          span.set(id, sp);
        }
      };
      for (const t of info.tracks) f.setExtractionOptions(t.id, null, { nbSamples: 100000 });
      f.start();
      f.flush();
      resolve({
        duration: info.duration / info.timescale,
        fragmented: info.isFragmented,
        tracks: info.tracks.map((t) => ({
          type: t.type ?? (t.video ? 'video' : t.audio ? 'audio' : 'other'),
          codec: t.codec,
          width: t.video?.width ?? t.track_width,
          height: t.video?.height ?? t.track_height,
          samples: counts.get(t.id) ?? t.nb_samples,
          // Fragmented files have no track duration in moov: use the sample span.
          duration: span.has(t.id)
            ? (span.get(t.id)!.max - span.get(t.id)!.min) / span.get(t.id)!.ts
            : t.duration / t.timescale,
        })),
      });
    };
    const buf = MP4BoxBuffer.fromArrayBuffer(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      0,
    );
    f.appendBuffer(buf);
    f.flush();
  });
}
