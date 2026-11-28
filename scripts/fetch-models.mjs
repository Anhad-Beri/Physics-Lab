#!/usr/bin/env node
// Downloads MediaPipe models into public/models/ and copies the tasks-vision wasm into public/wasm/.
// Idempotent: existing non-empty files are skipped. Logs a SHA-256 for each file.
// Usage: npm run models            (download + copy)
//        node scripts/fetch-models.mjs --check   (exit 1 if anything is missing; used by postinstall hint)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = join(root, 'public', 'models');
const wasmDir = join(root, 'public', 'wasm');
const wasmSrc = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');

export const MODELS = [
  {
    file: 'hand_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  },
  {
    file: 'blaze_face_short_range.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  },
  {
    file: 'selfie_segmenter.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
  },
];

const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);
const present = (p) => existsSync(p) && statSync(p).size > 0;

function missing() {
  const out = MODELS.filter((m) => !present(join(modelsDir, m.file))).map((m) => m.file);
  if (!existsSync(wasmDir) || readdirSync(wasmDir).length === 0) out.push('wasm/');
  return out;
}

if (process.argv.includes('--check')) {
  const m = missing();
  if (m.length) {
    console.log(`\n[livelab] MediaPipe assets missing (${m.join(', ')}). Run \`npm run models\` to download them.\n`);
  }
  process.exit(0);
}

mkdirSync(modelsDir, { recursive: true });
mkdirSync(wasmDir, { recursive: true });

let failed = 0;
for (const m of MODELS) {
  const dest = join(modelsDir, m.file);
  if (present(dest)) {
    console.log(`✓ ${m.file} (cached) sha256:${sha(readFileSync(dest))}`);
    continue;
  }
  try {
    const res = await fetch(m.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(dest, buf);
    console.log(`↓ ${m.file} ${(buf.length / 1024).toFixed(0)} KB sha256:${sha(buf)}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${m.file}: ${e.message}. Download it manually from ${m.url} into public/models/`);
  }
}

if (existsSync(wasmSrc)) {
  for (const f of readdirSync(wasmSrc)) {
    copyFileSync(join(wasmSrc, f), join(wasmDir, f));
  }
  console.log(`✓ wasm copied (${readdirSync(wasmDir).length} files) → public/wasm/`);
} else {
  failed++;
  console.error('✗ node_modules/@mediapipe/tasks-vision/wasm not found. Run npm install first.');
}

process.exit(failed ? 1 : 0);
