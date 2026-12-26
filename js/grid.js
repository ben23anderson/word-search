// Builds a word search: chooses words, places them, and fills the gaps.
// No page or storage code lives here, so it can be tested on its own.

export const DIRECTIONS = {
  nw: { dx: -1, dy: -1, label: 'Diagonal up, backward' },
  n: { dx: 0, dy: -1, label: 'Up' },
  ne: { dx: 1, dy: -1, label: 'Diagonal up' },
  w: { dx: -1, dy: 0, label: 'Backward' },
  e: { dx: 1, dy: 0, label: 'Across' },
  sw: { dx: -1, dy: 1, label: 'Diagonal down, backward' },
  s: { dx: 0, dy: 1, label: 'Down' },
  se: { dx: 1, dy: 1, label: 'Diagonal down' },
};

// familiarity: how common a word must be (about 2.5 is rare, 5 is everyday).
// decoys: fill gaps with letters from the hidden words, which makes false starts.
// large: what changes when the player asks for larger letters.
export const DIFFICULTIES = {
  easy: { label: 'Easy', cols: 8, rows: 9, count: 8, longest: 7, familiarity: 3.4, decoys: false, directions: ['e', 's'] },
  medium: { label: 'Medium', cols: 10, rows: 12, count: 12, longest: 9, familiarity: 3, decoys: false, directions: ['e', 's', 'se', 'ne'] },
  hard: { label: 'Hard', cols: 12, rows: 14, count: 15, longest: 11, familiarity: 2.5, decoys: true, directions: ['e', 's', 'se', 'ne', 'w', 'n'], large: { cols: 10, rows: 12, count: 12, longest: 9 } },
  expert: { label: 'Expert', cols: 13, rows: 15, count: 18, longest: 13, familiarity: 0, decoys: true, directions: Object.keys(DIRECTIONS), large: { cols: 10, rows: 12, count: 14, longest: 10 } },
};

/** A difficulty's grid, with or without larger letters. */
export const levelFor = (difficulty, large = false) => ({ ...DIFFICULTIES[difficulty], ...large && DIFFICULTIES[difficulty].large });

const COMMON_LETTERS = 'EEEEEEAAAAAIIIIOOOORRRRNNNNTTTTLLLLSSSSUUDDDGGBBCCMMPPFFHHVWWYYK';

// Crude words that must never appear by chance in the fill (ROT13, to keep the source clean).
const CRUDE = 'SHPX FUVG PHAG GJNG PBPX QVPX CVFF NEFR JNAX FYHG JUBER GVGF PHZ ENCR ANMV SNT AVTT FCVP XVXR TBBX PBBA GHEQ CRAVF NAHF OVGPU'
  .replace(/[A-Z]/g, c => String.fromCharCode((c.charCodeAt(0) - 52) % 26 + 65)).split(' ');

let random = Math.random;  // makePuzzle swaps this for a seeded one to make the daily puzzle

export const lettersOf = text => text.normalize('NFD').toUpperCase().replace(/[^A-Z]/g, '');

/** @private */
function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** @private Longest word that fits when only these directions are allowed. */
function longestFit(cols, rows, directions) {
  return Math.max(...directions.map(key => {
    const { dx, dy } = DIRECTIONS[key];
    return Math.min(dx ? cols : Infinity, dy ? rows : Infinity);
  }));
}

/**
 * @private
 * Orders words for placing. Words that suit the level come first, drawn at
 * random from the best matches so replays differ; the rest are backups.
 */
function chooseWords(words, level, longest, use_all) {
  const usable = words
    .map(word => ({ ...word, letters: lettersOf(word.text) }))
    .filter(word => word.letters.length >= (use_all ? 2 : 3) && word.letters.length <= longest);
  if (use_all) return shuffle(usable);

  const suits = word => word.letters.length <= level.longest && (word.familiarity ?? 9) >= level.familiarity;
  const best = usable.filter(suits);
  const pool = Math.max(24, level.count * 2);
  return [...shuffle(best.slice(0, pool)), ...best.slice(pool), ...usable.filter(word => !suits(word))];
}

/** @private Finds a spot for a word, preferring ones that cross other words. */
function findSpot(grid, letters, cols, rows, directions) {
  for (const key of directions) {
    const { dx, dy } = DIRECTIONS[key];
    let best = null;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const end_x = x + dx * (letters.length - 1), end_y = y + dy * (letters.length - 1);
        if (end_x < 0 || end_x >= cols || end_y < 0 || end_y >= rows) continue;
        let score = random() * 1.5;
        for (let i = 0; i < letters.length && score >= 0; i++) {
          const there = grid[(y + dy * i) * cols + x + dx * i];
          if (there === letters[i]) score += 1;
          else if (there) score = -1;
        }
        if (score >= letters.length) continue;  // hidden entirely under other words
        if (score >= 0 && (!best || score > best.score)) best = { score, from: y * cols + x, to: end_y * cols + end_x, key };
      }
    }
    if (best) return best;
  }
  return null;
}

/** Cells on the straight line between two cells, or null if they don't line up. */
export function cellsBetween(from, to, cols) {
  const x = from % cols, y = Math.floor(from / cols);
  const dx = to % cols - x, dy = Math.floor(to / cols) - y;
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return null;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  return Array.from({ length: steps + 1 }, (_, i) => (y + Math.sign(dy) * i) * cols + x + Math.sign(dx) * i);
}

/** @private Every full line of cells across, down and diagonally. */
function linesOf(cols, rows) {
  const lines = [];
  for (const { dx, dy } of [DIRECTIONS.e, DIRECTIONS.s, DIRECTIONS.se, DIRECTIONS.ne]) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const inside = (i, j) => i >= 0 && i < cols && j >= 0 && j < rows;
        if (inside(x - dx, y - dy)) continue;  // not where the line starts
        const line = [];
        for (let i = x, j = y; inside(i, j); i += dx, j += dy) line.push(j * cols + i);
        lines.push(line);
      }
    }
  }
  return lines;
}

/**
 * @private
 * Counts what shouldn't be there: a crude word, or a second copy of a listed
 * word. One that is simply part of a listed word (GRAPE, PEACOCK) is fine.
 */
function countProblems(letters, placed, cols, lines) {
  const homes = placed.map(({ from, to }) => new Set(cellsBetween(from, to, cols)));
  const unwanted = [...CRUDE, ...placed.map(word => word.letters)];
  let problems = 0;
  for (const line of lines) {
    const text = line.map(cell => letters[cell] || ' ').join('');
    for (const word of unwanted) {
      const backward = [...word].reverse().join('');
      for (const reading of word === backward ? [word] : [word, backward]) {
        for (let at = text.indexOf(reading); at >= 0; at = text.indexOf(reading, at + 1)) {
          const cells = line.slice(at, at + word.length);
          if (!homes.some(home => cells.every(cell => home.has(cell)))) problems++;
        }
      }
    }
  }
  return problems;
}

/** @private Picks the words to hide: each once, and none inside another (CAT in CATTLE). */
function pickWords(ordered, most, use_all) {
  const chosen = [];
  for (const word of ordered) {
    if (chosen.length === most) break;
    const backward = [...word.letters].reverse().join('');
    // On a player's own list, Ann and Anna both belong.
    const clashes = chosen.some(({ letters }) => use_all ? letters === word.letters
      : letters.includes(word.letters) || letters.includes(backward) || word.letters.includes(letters) || backward.includes(letters));
    if (!clashes) chosen.push(word);
  }
  return chosen;
}

/** @private Places the longest words first, and keeps the fullest of several tries. */
function placeWords(chosen, cols, rows, directions) {
  let best = { placed: [] };
  for (let attempt = 0; attempt < 30 && best.placed.length < chosen.length; attempt++) {
    const grid = Array(cols * rows).fill('');
    const used = Object.fromEntries(directions.map(key => [key, 0]));
    const placed = [];
    for (const word of shuffle(chosen).sort((a, b) => b.letters.length - a.letters.length)) {
      // Least-used direction first, so every chosen direction shows up.
      const spot = findSpot(grid, word.letters, cols, rows, shuffle(directions).sort((a, b) => used[a] - used[b]));
      if (!spot) continue;
      used[spot.key]++;
      cellsBetween(spot.from, spot.to, cols).forEach((cell, i) => { grid[cell] = word.letters[i]; });
      placed.push({ text: word.text, letters: word.letters, from: spot.from, to: spot.to, found: null });
    }
    if (placed.length > best.placed.length) best = { placed, grid };
  }
  return best;
}

/** @private Places the words and fills the gaps, starting again until the grid reads clean. */
function buildGrid(chosen, cols, rows, directions, decoys) {
  const lines = linesOf(cols, rows);
  let best = null;
  for (let round = 0; round < 12; round++) {
    const { placed, grid } = placeWords(chosen, cols, rows, directions);
    if (!placed.length) return { placed, letters: [] };
    const source = decoys ? placed.map(word => word.letters).join('') + COMMON_LETTERS : COMMON_LETTERS;
    const stuck = countProblems(grid, placed, cols, lines);  // new letters can't fix these
    for (let attempt = 0; attempt < (stuck ? 1 : 50); attempt++) {
      const letters = grid.map(letter => letter || source[Math.floor(random() * source.length)]);
      const problems = countProblems(letters, placed, cols, lines);
      if (!best || placed.length > best.placed.length || (placed.length === best.placed.length && problems < best.problems)) best = { placed, letters, problems };
      if (!problems) break;
    }
    if (!best.problems) break;
  }
  return best;
}

/**
 * Makes a puzzle from words, best first: [{ text, familiarity }].
 *   use_all: for a player's own list. Every word goes in, on a bigger grid if
 *            needed, and left_out names any that still don't fit.
 *   random_source: a seeded one makes the same puzzle every time.
 *   large: a smaller grid, for larger letters.
 * Returns null if fewer than three words fit.
 */
export function makePuzzle(words, difficulty, directions, { use_all = false, random_source = Math.random, large = false } = {}) {
  random = random_source;
  const level = levelFor(difficulty, large);
  const biggest = use_all ? levelFor('expert', large) : level;
  const longest = longestFit(biggest.cols, biggest.rows, directions);
  const pick = () => pickWords(chooseWords(words, level, longest, use_all), use_all ? 40 : level.count, use_all);

  let { cols, rows } = level, chosen = pick(), best = buildGrid(chosen, cols, rows, directions, level.decoys);
  // Now and then too many long words are drawn to fit, so draw again.
  for (let draw = 0; draw < 5 && !use_all && best.placed.length < chosen.length; draw++) {
    chosen = pick();
    const next = buildGrid(chosen, cols, rows, directions, level.decoys);
    if (next.placed.length > best.placed.length) best = next;
  }
  while (use_all && best.placed.length < chosen.length && cols < biggest.cols) {
    cols++;
    rows = Math.min(rows + 1, biggest.rows);
    best = buildGrid(chosen, cols, rows, directions, level.decoys);
  }
  if (best.placed.length < 3) return null;

  const puzzle = { cols, rows, letters: best.letters.join(''), words: shuffle(best.placed) };
  const fitted = new Set(best.placed.map(word => word.letters));
  if (use_all) puzzle.left_out = words.filter(({ text }) => !fitted.has(lettersOf(text))).map(({ text }) => text);
  return puzzle;
}
