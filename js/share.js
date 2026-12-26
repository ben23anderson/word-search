// Packs a puzzle into a link and safely unpacks one. Nothing is uploaded:
// the whole puzzle sits after the # in the address, which servers never see.
import { DIFFICULTIES, cellsBetween, lettersOf } from './grid.js';

/**
 * Turns a puzzle into link text, without the sender's progress. With a rival,
 * { name, seconds, hints }, it becomes a time to beat.
 */
export function packPuzzle(game, rival = null) {
  const words = game.words.map(word => [word.text, word.from, word.to]);
  const json = JSON.stringify([1, game.title, game.difficulty, game.cols, game.rows, game.letters, words, ...rival ? [[rival.name, rival.seconds, rival.hints]] : []]);
  const bytes = String.fromCharCode(...new TextEncoder().encode(json));
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/**
 * Checks a puzzle that came from someone else. Returns a clean copy with
 * nothing found yet, or null if anything about it is odd.
 */
export function checkPuzzle({ title, difficulty, cols, rows, letters, words }) {
  const cells = cols * rows;
  const valid = typeof title === 'string' && title.length <= 400 && Object.hasOwn(DIFFICULTIES, difficulty)
    && [cols, rows].every(size => Number.isInteger(size) && size >= 3 && size <= 20)
    && typeof letters === 'string' && letters.length === cells && /^[A-Z]+$/.test(letters)
    && Array.isArray(words) && words.length >= 1 && words.length <= 40;
  if (!valid) return null;
  const checked = [];
  for (const { text, from, to } of words) {
    if (typeof text !== 'string' || text.length > 60 || ![from, to].every(cell => Number.isInteger(cell) && cell >= 0 && cell < cells)) return null;
    const word = { text, letters: lettersOf(text), from, to, found: null };
    if (!word.letters || cellsBetween(from, to, cols)?.map(cell => letters[cell]).join('') !== word.letters) return null;
    checked.push(word);
  }
  return { title, difficulty, cols, rows, letters, words: checked };
}

/** @private A time to beat, or null if there is none or it is odd. */
function checkRival(rival) {
  if (!Array.isArray(rival)) return null;
  const [name, seconds, hints] = rival;
  const valid = typeof name === 'string' && name.length <= 12 && Number.isInteger(seconds) && seconds > 0 && seconds < 360000 && Number.isInteger(hints) && hints >= 0 && hints <= 40;
  return valid ? { name: name.trim(), seconds, hints } : null;
}

/** Reads link text; returns null if it is broken or not a puzzle. */
export function unpackPuzzle(packed) {
  try {
    const bytes = Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    const [version, title, difficulty, cols, rows, letters, words, rival] = JSON.parse(new TextDecoder().decode(bytes));
    if (version !== 1) return null;
    const puzzle = checkPuzzle({ title, difficulty, cols, rows, letters, words: words.map(([text, from, to]) => ({ text, from, to })) });
    const time = checkRival(rival);
    return puzzle && time ? { ...puzzle, rival: time } : puzzle;
  } catch {
    return null;
  }
}

// Hues, in degrees, and the square nearest to each.
const SQUARES = [[15, '\u{1F7E5}'], [42, '\u{1F7E7}'], [70, '\u{1F7E8}'], [165, '\u{1F7E9}'], [250, '\u{1F7E6}'], [310, '\u{1F7EA}'], [361, '\u{1F7E5}']];

/** @private The colored square closest to a highlighter color. */
function squareFor(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
  const most = Math.max(r, g, b), spread = most - Math.min(r, g, b);
  if (spread < .15) return most > .5 ? '\u2B1C' : '\u2B1B';
  const hue = (most === r ? (g - b) / spread + 6 : most === g ? (b - r) / spread + 2 : (r - g) / spread + 4) * 60 % 360;
  return SQUARES.find(([end]) => hue < end)[1];
}

/** Found words, first to last. */
export const inFoundOrder = words => [...words].sort((a, b) => (a.found_order ?? 0) - (b.found_order ?? 0));

/** A row of squares, one per word in the order found, that gives no words away. A light bulb is a hint. */
export const resultSquares = game => inFoundOrder(game.words).map(word => word.hinted ? '\u{1F4A1}' : squareFor(word.found)).join('');
