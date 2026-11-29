import '../equipment';
import { Lab } from '../sim/lab';
import { seqIds } from '../core/ids';
import { Renderer } from '../render/renderer';
import { CORE_LAYERS } from '../render/layers/core';
import { View } from '../render/view';
import { getTheme } from '../render/themes';
import { makeFmt } from '../core/format';
import type { Frame } from '../render/frame';
import { buildDemoScene } from './demoScene';

/** Renders a fixed demo scene into a canvas (visual regression harness: /?snapshot=demo). */
export function renderSnapshot(
  root: HTMLElement,
  opts: { theme?: string; bigText?: boolean; colorBlind?: boolean } = {},
): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  canvas.id = 'snapshot';
  canvas.style.display = 'block';
  root.appendChild(canvas);
  const lab = new Lab({ ids: seqIds('s') });
  buildDemoScene(lab);
  const selected = lab.things.find((t) => t.type === 'ball')?.id ?? null;
  const theme = getTheme(opts.theme ?? 'dark', !!opts.colorBlind);
  const frame: Frame = {
    lab,
    rc: {
      theme,
      now: 10_000,
      simTime: 0,
      selectedId: selected,
      hoverId: null,
      bigText: !!opts.bigText,
      recording: false,
      editMode: true,
      reducedMotion: true,
      pxScale: 1,
      g: lab.world.g,
      fmt: makeFmt(),
    },
    gName: 'Earth',
    air: false,
    vectors: true,
    showMomentum: true,
    caption: { title: 'Demo scene', text: 'Ramps, balls, pendulum and spring' },
    badges: ['⏸ PAUSED', '🐢 0.25×'],
    drawBackground: true,
    grid: false,
    showReadout: true,
    selected,
    ext: {},
  };
  const r = new Renderer();
  for (const l of CORE_LAYERS) r.add(l);
  r.render(canvas.getContext('2d')!, View.fit(1600, 900), frame);
  canvas.dataset.ready = '1';
}
