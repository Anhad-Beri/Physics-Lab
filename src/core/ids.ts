let counter = 0;

/** Short unique id: prefix + time base36 + counter + random. Stable across serialization. */
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1_000_000;
  const rnd = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rnd}`;
}

/** Deterministic id generator for tests. */
export function seqIds(prefix = 't'): () => string {
  let n = 0;
  return () => `${prefix}${++n}`;
}
