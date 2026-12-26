// Packs a puzzle into a link and safely unpacks one. Nothing is uploaded:
// the whole puzzle sits after the # in the address, which servers never see.
import { DIFFICULTIES, cellsBetween, lettersOf } from './grid.js';

/** Turns a puzzle into link text, without the sender's progress. */
export function packPuzzle(game) {
  const words = game.words.map(word => [word.text, word.from, word.to]);
  const json = JSON.stringify([1, game.title, game.difficulty, game.cols, game.rows, game.letters, words]);
  const bytes = String.fromCharCode(...new TextEncoder().encode(json));
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Reads link text. Links can come from anyone, so anything odd returns null. */
export function unpackPuzzle(packed) {
  try {
    const bytes = Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    const [version, title, difficulty, cols, rows, letters, words] = JSON.parse(new TextDecoder().decode(bytes));
    const cells = cols * rows;
    const valid = version === 1 && typeof title === 'string' && title.length <= 400 && Object.hasOwn(DIFFICULTIES, difficulty)
      && [cols, rows].every(size => Number.isInteger(size) && size >= 3 && size <= 20)
      && typeof letters === 'string' && letters.length === cells && /^[A-Z]+$/.test(letters)
      && Array.isArray(words) && words.length >= 1 && words.length <= 40;
    if (!valid) return null;
    const checked = words.map(([text, from, to]) => {
      if (typeof text !== 'string' || text.length > 60 || ![from, to].every(cell => Number.isInteger(cell) && cell >= 0 && cell < cells)) throw new Error('bad word');
      const word = { text, letters: lettersOf(text), from, to, found: null };
      if (!word.letters || cellsBetween(from, to, cols)?.map(cell => letters[cell]).join('') !== word.letters) throw new Error('bad word');
      return word;
    });
    return { title, difficulty, cols, rows, letters, words: checked };
  } catch {
    return null;
  }
}
