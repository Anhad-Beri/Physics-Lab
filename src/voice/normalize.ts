/**
 * Spoken → typed command text (spec 05 §9): number words become digits ("two point five" → "2.5",
 * "twenty five" → "25"), spoken units become symbols ("kilograms" → "kg", "metres per second" → "m/s").
 * "a"/"an" are left alone (the parser reads them as counts).
 */
const SMALL: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
const FRACTIONS: Record<string, string> = { half: '0.5', quarter: '0.25' };

const isNumWord = (w: string) => w in SMALL || w in TENS || w === 'hundred' || w === 'thousand';

/** Parse a run of number words starting at i; returns the value and how many words it used. */
function readNumber(words: readonly string[], i: number): { value: string; used: number } | null {
  let total = 0;
  let cur = 0;
  let j = i;
  let any = false;
  while (j < words.length) {
    const w = words[j];
    if (w in SMALL) {
      // "one two" is two numbers; only tens + units combine.
      if (any && cur % 10 !== 0) break;
      if (any && cur >= 10 && cur < 20) break;
      cur += SMALL[w];
    } else if (w in TENS) {
      if (any && cur % 100 !== 0) break;
      cur += TENS[w];
    } else if (w === 'hundred' && any) cur = (cur || 1) * 100;
    else if (w === 'thousand' && any) {
      total += (cur || 1) * 1000;
      cur = 0;
    } else if (w === 'and' && any && j + 1 < words.length && isNumWord(words[j + 1])) {
      j++;
      continue;
    } else break;
    any = true;
    j++;
  }
  if (!any) return null;
  let value = String(total + cur);
  // Decimal part: "point five", "point two five".
  if (words[j] === 'point' && j + 1 < words.length && words[j + 1] in SMALL) {
    j++;
    let dec = '';
    while (j < words.length && words[j] in SMALL && SMALL[words[j]] < 10) dec += SMALL[words[j++]];
    value += `.${dec}`;
  }
  return { value, used: j - i };
}

const UNITS: [RegExp, string][] = [
  [/\bmet(?:er|re)s? per second\b/g, 'm/s'],
  [/\bnewtons? per met(?:er|re)\b/g, 'N/m'],
  [/\bkilo(?:gram)?s?\b/g, 'kg'],
  [/\bgrams?\b/g, 'g'],
  [/\bcentimet(?:er|re)s?\b/g, 'cm'],
  [/\bmet(?:er|re)s?\b/g, 'm'],
  [/\bnewtons?\b/g, 'N'],
  [/\bvolts?\b/g, 'V'],
  [/\bohms?\b/g, 'Ω'],
  [/\bhertz\b/g, 'Hz'],
  [/\bper ?cent\b/g, '%'],
];

export function normalizeSpoken(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[,!?]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const w = words[i];
    // "a half", "and a half"
    if ((w === 'a' || w === 'one') && words[i + 1] in FRACTIONS) {
      out.push(FRACTIONS[words[i + 1]]);
      i += 2;
      continue;
    }
    const n = readNumber(words, i);
    if (n) {
      // "two and a half" → 2.5
      if (words[i + n.used] === 'and' && words[i + n.used + 1] === 'a' && words[i + n.used + 2] in FRACTIONS) {
        out.push(String(Number(n.value) + Number(FRACTIONS[words[i + n.used + 2]])));
        i += n.used + 3;
        continue;
      }
      out.push(n.value);
      i += n.used;
      continue;
    }
    // Digits followed by "point five" from mixed recognizer output.
    if (/^\d+$/.test(w) && words[i + 1] === 'point' && /^\d+$/.test(words[i + 2] ?? '')) {
      out.push(`${w}.${words[i + 2]}`);
      i += 3;
      continue;
    }
    out.push(w);
    i++;
  }
  let s = out.join(' ');
  for (const [re, sym] of UNITS) s = s.replace(re, sym);
  return s.replace(/(\d) (kg|g|cm|m\/s|N\/m|m|N|V|Ω|Hz|%)(?=\s|$)/g, '$1 $2').trim();
}

/** Wake word: "LiveLab …" (recognizers also hear "live lab", "life lab", "lively lab"). */
const WAKE = /^\s*(?:hey\s+)?(?:live\s?lab|life\s?lab|lively\s?lab|live\s?lap)\b[\s,.:]*/i;

/** With the wake word required, returns the text after it (or null when it is missing). */
export function stripWakeWord(text: string, required: boolean): string | null {
  const m = text.match(WAKE);
  if (m) return text.slice(m[0].length).trim() || null;
  return required ? null : text.trim();
}

/** Voice-only commands (spec 05 §9) → app command names (or special actions). */
export const VOICE_COMMANDS: { re: RegExp; command: string }[] = [
  { re: /^(?:next|next step|next slide|go on)$/, command: 'next' },
  { re: /^(?:previous|back|previous step|go back)$/, command: 'prev' },
  { re: /^(?:pause|freeze|stop time|hold it)$/, command: ':pause' },
  { re: /^(?:resume|play|go|continue|unpause)$/, command: ':resume' },
  { re: /^(?:slow motion|slow mo|slowmo|slow down)$/, command: 'slowmo' },
  { re: /^(?:replay|instant replay|show that again)$/, command: 'replay' },
  { re: /^(?:undo|undo that)$/, command: 'undo' },
  { re: /^(?:reset|reset (?:the )?scene|start over)$/, command: 'reset' },
  { re: /^(?:start recording|record|begin recording)$/, command: 'recordStart' },
  { re: /^(?:stop recording|end recording|finish recording)$/, command: 'stop' },
  { re: /^(?:lock gestures|lock|gesture lock)$/, command: 'lock' },
  { re: /^(?:show forces|forces|show (?:the )?force arrows)$/, command: 'forces' },
  { re: /^(?:show (?:a |the )?graph|graph)$/, command: 'graph' },
];

export function voiceCommand(text: string): string | null {
  const s = text
    .toLowerCase()
    .replace(/[.!?,]/g, '')
    .replace(/\b(please|now|okay|ok)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return VOICE_COMMANDS.find((v) => v.re.test(s))?.command ?? null;
}
