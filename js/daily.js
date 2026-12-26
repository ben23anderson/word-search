// One puzzle a day, the same for everyone. The date picks the theme and seeds
// the shuffle, so no server is needed.
import { curated_themes } from './categories.js';
import { DIFFICULTIES, makePuzzle } from './grid.js';

/** Today on the player's own calendar, such as "2026-12-26". */
export function today(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');
}

const dayNumber = day => Date.parse(day) / 86400000;

/** Random numbers that repeat exactly for the same seed (mulberry32). */
export function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The day's theme. Stepping by a number that shares no factor with the count visits every theme before repeating. */
export function dailyTheme(day) {
  const count = curated_themes.length, shared = (a, b) => b ? shared(b, a % b) : a;
  let step = 23;
  while (shared(step, count) !== 1) step++;
  return curated_themes[dayNumber(day) * step % count];
}

export function makeDaily(day) {
  const theme = dailyTheme(day);
  const words = theme.words.map(text => ({ text }));
  return { title: theme.name, difficulty: 'medium', ...makePuzzle(words, 'medium', DIFFICULTIES.medium.directions, { random_source: seededRandom(dayNumber(day)) }) };
}

/** Days in a row up to today. Today not being done yet doesn't break it. */
export function streak(done_days, day) {
  const done = new Set(done_days.map(dayNumber));
  let last = dayNumber(day), count = 0;
  if (!done.has(last)) last--;
  while (done.has(last - count)) count++;
  return count;
}
