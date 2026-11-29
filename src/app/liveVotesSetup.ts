import { VoteBox } from '../live/votes';
import { cardView } from './cardSetup';
import { liveMessageListeners } from './liveSetup';
import type { App } from './App';

/**
 * Host side of live votes (spec 08 §4): votes count while the card is asking; the tallies go onto
 * the card (bars, recorded) through `cardVotes`.
 */
export function setupLiveVotes(app: App): VoteBox {
  const box = new VoteBox();
  let lastCard: string | null = null;
  const push = () => {
    const c = cardView.value.card;
    if (!c) return;
    app.commands.run('cardVotes', { counts: box.tally(c.id, c.options.length) });
  };
  app.bus.on('card:show', ({ id }) => {
    if (id === lastCard) return;
    lastCard = id;
    box.clear();
  });
  liveMessageListeners.push((who, m) => {
    if (m === null) {
      if (box.remove(who)) push();
      return;
    }
    if (m.t !== 'vote') return;
    const v = cardView.value;
    const open = v.card && v.phase === 'asking' ? { card: v.card.id, options: v.card.options.length } : null;
    if (box.vote(who, m.card, m.option, open)) push();
  });
  return box;
}
