import { settings } from '../core/settings';
import { autoBrightness, lightingFilter, meanLuma } from '../render/lighting';
import type { App } from './App';

const SAMPLE_MS = 500;

/**
 * Lighting boost (spec 07 §2): brightness / contrast / saturation applied to the camera in the
 * preview and the recording; "auto" measures the camera's mean luma twice a second and eases the
 * brightness toward a target of 120.
 */
export function setupLighting(app: App): { autoB: () => number } {
  let autoB = 1;
  let lastSample = -Infinity;
  let probe: HTMLCanvasElement | null = null;
  app.hooks.frame.push((f) => {
    const l = settings.value.display.lighting;
    if (l.mode === 'auto' && f.video && app.now - lastSample > SAMPLE_MS && typeof document !== 'undefined') {
      lastSample = app.now;
      probe ??= Object.assign(document.createElement('canvas'), { width: 32, height: 18 });
      const g = probe.getContext('2d', { willReadFrequently: true });
      const src = app.camera?.video ?? f.video;
      if (g) {
        try {
          g.drawImage(src, 0, 0, 32, 18);
          const target = autoBrightness(meanLuma(g.getImageData(0, 0, 32, 18).data));
          autoB += (target - autoB) * 0.5;
        } catch {
          /* video not ready */
        }
      }
    }
    f.cameraFilter = lightingFilter(l, autoB);
  });
  return { autoB: () => autoB };
}
