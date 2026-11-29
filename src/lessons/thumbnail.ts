import type { RenderCtx } from '../core/types';
import { GROUND_Y, STAGE_H, STAGE_W } from '../core/units';
import { EventBus } from '../core/events';
import { getDef } from '../equipment/registry';
import { Lab } from '../sim/lab';
import type { SceneJSON } from './schema';

export const THUMB_W = 160;
export const THUMB_H = 90;

/**
 * Render a scene (from its JSON, without touching the live stage) to a 160×90 PNG data URL
 * (spec 05 §1). Returns '' where there is no DOM canvas (Node tests).
 */
export function renderThumbnail(scene: SceneJSON, rc: RenderCtx, w = THUMB_W, h = THUMB_H): string {
  if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  if (!c) return '';
  const k = w / STAGE_W;
  c.scale(k, (h / STAGE_H) as number);
  const th = rc.theme;
  const grad = c.createLinearGradient(0, 0, 0, STAGE_H);
  grad.addColorStop(0, th.bg);
  grad.addColorStop(1, th.bg2);
  c.fillStyle = grad;
  c.fillRect(0, 0, STAGE_W, STAGE_H);
  c.fillStyle = th.ground;
  c.fillRect(0, GROUND_Y, STAGE_W, STAGE_H - GROUND_Y);
  // Chalk strokes (thick enough to read at thumbnail size).
  for (const s of scene.strokes) {
    if (s.points.length < 2) continue;
    c.strokeStyle = s.color;
    c.lineWidth = Math.max(s.width, 6);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(s.points[0].x, s.points[0].y);
    for (const p of s.points.slice(1)) c.lineTo(p.x, p.y);
    c.stroke();
  }
  const lab = new Lab({ bus: new EventBus() });
  try {
    lab.loadThings(scene.things);
    for (const t of lab.things) {
      if (t.hidden) continue;
      try {
        getDef(t.type)?.draw(c, t, rc);
      } catch {
        // A thing that cannot draw outside the live app is left out of the thumbnail.
      }
    }
  } finally {
    lab.clear();
  }
  if (scene.caption?.text) {
    c.fillStyle = th.text;
    c.font = '600 64px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(scene.caption.text.slice(0, 40), STAGE_W / 2, 110);
  }
  return cv.toDataURL('image/png');
}
