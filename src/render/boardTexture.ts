/** Procedural chalkboard texture (spec 07 §3): faint smudges + chalk dust, deterministic, cached. */
let cached: HTMLCanvasElement | null = null;

function rng(seed: number): () => number {
  let h = seed >>> 0;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    h = (h + 0x9e3779b9) >>> 0;
    return h / 4294967296;
  };
}

export function chalkboardTexture(): HTMLCanvasElement | null {
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 800;
  c.height = 450;
  const g = c.getContext('2d');
  if (!g) return null;
  const r = rng(1234567);
  // Old eraser smudges: wide, very faint white clouds.
  for (let i = 0; i < 70; i++) {
    const x = r() * 800;
    const y = r() * 450;
    const rad = 30 + r() * 110;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(255,255,255,${0.012 + r() * 0.03})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, y, rad * (1.2 + r()), rad * 0.6, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // Horizontal eraser swipes.
  g.lineCap = 'round';
  for (let i = 0; i < 25; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.01 + r() * 0.02})`;
    g.lineWidth = 12 + r() * 30;
    const y = r() * 450;
    const x = r() * 700;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 60, y + (r() - 0.5) * 30, x + 80 + r() * 200, y + (r() - 0.5) * 20);
    g.stroke();
  }
  // Dust specks.
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.08})`;
    g.fillRect(r() * 800, r() * 450, 1, 1);
  }
  cached = c;
  return c;
}
