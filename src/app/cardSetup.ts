import { signal } from '@preact/signals';
import { STAGE_H, STAGE_W } from '../core/units';
import { uid } from '../core/ids';
import type { Theme, Vec } from '../core/types';
import type { Interceptor } from '../input/interaction';
import type { Layer } from '../render/renderer';
import {
  CardController,
  LETTERS,
  cardFromAsk,
  type CardPhase,
  type PredictCard,
} from '../teaching/predictCard';
import type { App } from './App';

/** Cards of the current scene (saved in scene.cards). */
export const sceneCards = signal<PredictCard[]>([]);
/** What the UI shows (mirrors the controller). */
export const cardView = signal<{ phase: CardPhase; card: PredictCard | null; votes: number[] | null }>({
  phase: 'hidden',
  card: null,
  votes: null,
});
/** The 🗳 Ask quick dialog. */
export const askOpen = signal(false);

/** Corner card rectangle (revealed / answered). */
const CORNER = { x: 16, y: 16, w: 380, h: 0 };

export function setupCards(app: App): CardController {
  const ctl = new CardController({
    isPaused: () => app.clock.paused,
    pause: () => app.pause(),
    resume: () => app.resume(),
  });
  const sync = () => {
    cardView.value = { phase: ctl.phase, card: ctl.card, votes: ctl.votes };
  };
  const show = (card: PredictCard) => {
    // A new card replaces the one up (giving the sim back first).
    if (ctl.phase !== 'hidden') ctl.hide();
    ctl.show(card, app.now);
    sync();
    app.bus.emit('card:show', { id: card.id });
  };
  const reveal = () => {
    if (ctl.phase === 'hidden') return false;
    const before = ctl.phase;
    ctl.reveal();
    sync();
    if (before === 'asking') app.bus.emit('card:reveal', { id: ctl.card!.id });
    return before !== ctl.phase;
  };

  app.commands.register({
    name: 'ask',
    label: 'Ask a prediction question',
    run: (args) => {
      const card = cardFromAsk(
        uid('card'),
        String(args?.question ?? ''),
        Array.isArray(args?.options) ? args.options.map(String) : [],
        Array.isArray(args?.correct) ? args.correct.map(Number) : [],
        Number(args?.thinkSeconds) || undefined,
      );
      if (!card) {
        app.toast('A question needs at least 2 options: ask Question | A | B', 'warn');
        return;
      }
      sceneCards.value = [...sceneCards.value, card];
      show(card);
    },
  });
  app.commands.register({
    name: 'askDialog',
    label: 'Ask (prediction card)',
    run: () => (askOpen.value = true),
  });
  app.commands.register({
    name: 'cardShow',
    label: 'Show a prediction card',
    run: (args) => {
      const card = sceneCards.value.find((c) => c.id === args?.id) ?? sceneCards.value[0];
      if (card) show(card);
    },
  });
  app.commands.register({ name: 'cardReveal', label: 'Reveal', run: () => void reveal() });
  app.commands.register({
    name: 'cardHide',
    label: 'Hide the card',
    run: () => {
      ctl.hide();
      sync();
    },
  });
  // Live-mode hook (spec 08 §4): vote tallies per option.
  app.commands.register({
    name: 'cardVotes',
    label: 'Card votes',
    run: (args) => {
      ctl.setVotes(Array.isArray(args?.counts) ? args.counts.map(Number) : []);
      sync();
    },
  });

  // Space reveals while a card is up (then falls back to Release).
  const release = app.commands.get('release');
  if (release)
    app.commands.register({
      ...release,
      run: (args) => {
        if (ctl.phase === 'asking' || ctl.phase === 'revealed') reveal();
        else release.run(args);
      },
    });
  // Thumbs-up pose (pose stage) reveals.
  app.bus.on('gesture:pose', ({ pose }) => {
    if (pose === 'thumbsUp') reveal();
  });
  // Pausing after the reveal ends the experiment: show the answer.
  app.bus.on('clock:pause', () => {
    if (ctl.phase !== 'revealed') return;
    ctl.experimentEnded();
    sync();
  });
  app.escapeHandlers.unshift(() => {
    if (ctl.phase === 'hidden') return false;
    ctl.hide();
    sync();
    return true;
  });
  app.bus.on('scene:load', () => {
    ctl.hide();
    sync();
    sceneCards.value = (app.scene?.cards ?? []).map((c) => ({ ...c }));
  });

  // A press anywhere reveals the asking card; a press on the corner card shows the answer.
  let held: string | null = null;
  const interceptor: Interceptor = {
    name: 'card',
    press(e) {
      const inCorner = ctl.phase !== 'asking' && ctl.phase !== 'hidden' && insideCorner(e.at, app);
      if (ctl.phase !== 'asking' && !inCorner) return false;
      held = e.hand;
      return true;
    },
    release(e) {
      if (held !== e.hand) return;
      held = null;
      reveal();
    },
    tap: (e) => ctl.phase === 'asking' || (ctl.phase !== 'hidden' && insideCorner(e.at, app)),
  };
  app.input?.interaction.interceptors.unshift(interceptor);

  const layer: Layer = {
    name: 'card',
    order: 118,
    enabled: () => ctl.phase !== 'hidden' && !!ctl.card,
    draw(g, f) {
      const card = ctl.card!;
      const th = f.rc.theme;
      if (ctl.phase === 'asking') {
        g.save();
        g.fillStyle = 'rgba(0,0,0,0.3)';
        g.fillRect(0, 0, STAGE_W, STAGE_H);
        g.restore();
        drawCard(g, card, ctl, th, f.rc.bigText, { x: STAGE_W / 2 - 450, y: 0, w: 900 }, 1, f.rc.now, true);
      } else {
        drawCard(g, card, ctl, th, f.rc.bigText, CORNER, 0.42, f.rc.now, false);
      }
    },
  };
  app.addLayer(layer);
  return ctl;
}

/** Card height for a given width/scale (layout shared by drawing and hit tests). */
function cardHeight(card: PredictCard, scale: number, big: boolean): number {
  const k = scale * (big ? 1.2 : 1);
  return (110 + card.options.length * 76 + 24) * k;
}

function insideCorner(p: Vec, app: App): boolean {
  const card = cardView.value.card;
  if (!card) return false;
  const h = cardHeight(card, 0.42, app.renderCtx().bigText);
  return p.x >= CORNER.x && p.x <= CORNER.x + CORNER.w && p.y >= CORNER.y && p.y <= CORNER.y + h;
}

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  // Two lines fit the card header.
  return lines.slice(0, 2);
}

function drawCard(
  g: CanvasRenderingContext2D,
  card: PredictCard,
  ctl: CardController,
  th: Theme,
  big: boolean,
  box: { x: number; y: number; w: number },
  scale: number,
  now: number,
  centred: boolean,
): void {
  const k = scale * (big ? 1.2 : 1);
  const h = cardHeight(card, scale, big);
  const w = box.w;
  const x = box.x;
  const y = centred ? STAGE_H / 2 - h / 2 : box.y;
  const pad = 28 * k;
  g.save();
  g.fillStyle = th.panel;
  g.strokeStyle = th.accent;
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(x, y, w, h, 18 * k);
  g.fill();
  g.stroke();
  g.fillStyle = th.text;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.font = `700 ${Math.round(34 * k)}px system-ui, sans-serif`;
  const qLines = wrap(g, card.question, w - pad * 2 - 70 * k);
  qLines.forEach((l, i) => g.fillText(l, x + pad, y + pad + i * 38 * k));
  // Think countdown ring.
  const left = ctl.thinkLeft(now);
  if (left !== null) {
    const cx = x + w - pad - 24 * k;
    const cy = y + pad + 22 * k;
    g.strokeStyle = th.grid;
    g.lineWidth = 6 * k;
    g.beginPath();
    g.arc(cx, cy, 20 * k, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = th.accent2;
    g.beginPath();
    g.arc(cx, cy, 20 * k, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
    g.stroke();
    g.fillStyle = th.textDim;
    g.font = `600 ${Math.round(14 * k)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('think…', cx, cy + 34 * k);
  }
  const top = y + 110 * k;
  const total = ctl.votes ? ctl.votes.reduce((s, v) => s + v, 0) : 0;
  card.options.forEach((opt, i) => {
    const oy = top + i * 76 * k;
    const correct = ctl.phase === 'answered' && card.answer === i;
    g.fillStyle = correct ? th.ok : th.bg2;
    g.globalAlpha = correct ? 0.35 : 0.9;
    g.beginPath();
    g.roundRect(x + pad, oy, w - pad * 2, 64 * k, 12 * k);
    g.fill();
    g.globalAlpha = 1;
    if (ctl.votes && total > 0) {
      g.fillStyle = th.accent;
      g.globalAlpha = 0.25;
      g.fillRect(x + pad, oy, ((w - pad * 2) * ctl.votes[i]) / total, 64 * k);
      g.globalAlpha = 1;
    }
    g.fillStyle = correct ? th.ok : th.accent;
    g.font = `800 ${Math.round(28 * k)}px system-ui, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(LETTERS[i], x + pad + 18 * k, oy + 32 * k);
    g.fillStyle = th.text;
    g.font = `600 ${Math.round(26 * k)}px system-ui, sans-serif`;
    g.fillText(opt, x + pad + 64 * k, oy + 32 * k);
    g.textAlign = 'right';
    if (correct) {
      g.fillStyle = th.ok;
      g.font = `800 ${Math.round(30 * k)}px system-ui, sans-serif`;
      g.fillText('✔', x + w - pad - 18 * k, oy + 32 * k);
    } else if (ctl.votes) {
      g.fillStyle = th.textDim;
      g.font = `600 ${Math.round(20 * k)}px ui-monospace, Menlo, Consolas, monospace`;
      g.fillText(String(ctl.votes[i]), x + w - pad - 18 * k, oy + 32 * k);
    }
  });
  if (centred) {
    g.fillStyle = th.textDim;
    g.font = `600 ${Math.round(16 * k)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText('👍 / Space / click to reveal', x + w / 2, y + h - 6 * k);
  }
  g.restore();
}
