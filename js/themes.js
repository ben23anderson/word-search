// Turns whatever the player types into a ranked list of words.
import { curated_themes } from './categories.js';

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
export const SHARDS = 512;  // must match tools/build_themes.py
const FILLER = new Set('a an and the of in on at to for with from my our your his her their is are i we you about things thing stuff words word theme themed'.split(' '));

let word_list;   // [{ text, familiarity }], position = the word's code
let word_index;  // Map of word -> position, for spelling fixes
const shard_cache = {};

/** @private */
async function getFile(path) {
  const response = await fetch(new URL(`../${path}`, import.meta.url));  // works from campaign/ too
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}

/** @private Loads the word list once. */
async function loadWords() {
  if (word_list) return;
  const text = await (await getFile('data/words.txt')).text();
  word_list = text.split('\n').map(line => {
    const [word, familiarity] = line.split('\t');
    return { text: word, familiarity: Number(familiarity) };
  });
  word_index = new Map(word_list.map((word, i) => [word.text, i]));
}

/** Which file holds a theme. Same hash as shard_of() in the build script. */
export function shardOf(theme) {
  let hash = 0;
  for (const letter of theme.replaceAll(' ', '_')) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0;
  return hash % SHARDS;
}

/** @private Looks up one exact theme; returns its words or null. */
async function lookUp(theme) {
  const shard = shardOf(theme);
  shard_cache[shard] ??= await (await getFile(`data/themes/${shard}.json`)).json();
  if (!Object.hasOwn(shard_cache[shard], theme)) return null;
  return shard_cache[shard][theme].match(/.../g).map(code =>
    word_list[DIGITS.indexOf(code[0]) * 4096 + DIGITS.indexOf(code[1]) * 64 + DIGITS.indexOf(code[2])]);
}

/** @private Looks up a theme, also trying its singular and plural. */
async function lookUpAnyForm(theme) {
  const forms = [theme, theme.replace(/ies$/, 'y'), theme.replace(/es$/, ''), theme.replace(/s$/, ''), theme + 's'];
  for (const form of new Set(forms)) {
    const words = form.length > 1 && await lookUp(form);
    // Leave out the theme itself in another form, such as "movie" for "movies".
    if (words) return { name: form, words: words.filter(word => word.text !== form && !forms.includes(word.text)) };
  }
  return null;
}

/** @private Finds the most familiar known word one typo away. */
function fixSpelling(word) {
  const tries = new Set();
  for (let i = 0; i <= word.length; i++) {
    const before = word.slice(0, i), after = word.slice(i);
    tries.add(before + after.slice(1));
    if (after.length > 1) tries.add(before + after[1] + after[0] + after.slice(2));
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') tries.add(before + letter + after).add(before + letter + after.slice(1));
  }
  const known = [...tries].filter(guess => word_index.has(guess)).map(guess => word_list[word_index.get(guess)]);
  return known.sort((a, b) => b.familiarity - a.familiarity)[0]?.text;
}

export const tidy = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ').trim();

/** Reads a typed list such as "Maya, Theo, Grandma"; returns null for an ordinary theme. */
export function ownWords(text) {
  const parts = [...new Set(text.split(/[,;\n]/).map(part => part.trim()).filter(Boolean))];
  return parts.length >= 3 ? parts.map(part => ({ text: part })) : null;
}

/**
 * Finds words for any theme. Returns { words, matched }, where matched names
 * the known themes that were used, or null if nothing fits.
 */
export async function findTheme(text) {
  const wanted = tidy(text);
  if (!wanted) return null;
  const curated = curated_themes.find(theme => tidy(theme.name) === wanted);
  if (curated) return { words: curated.words.map(word => ({ text: word })), matched: [curated.name] };
  await loadWords();

  // ----- The whole phrase -----
  const whole = await lookUpAnyForm(wanted);
  if (whole) return { words: whole.words, matched: [whole.name] };

  // ----- Otherwise split it into the longest phrases we know -----
  const tokens = wanted.split(' ').slice(0, 8), parts = [];
  for (let start = 0; start < tokens.length;) {
    let end = Math.min(tokens.length, start + 3), part = null;
    for (; end > start; end--) {
      if (end - start === 1 && FILLER.has(tokens[start])) continue;
      part = await lookUpAnyForm(tokens.slice(start, end).join(' '));
      if (part) break;
    }
    if (!part && tokens[start].length > 3 && !FILLER.has(tokens[start])) {
      const guess = fixSpelling(tokens[start]);
      part = guess && await lookUpAnyForm(guess);
    }
    if (part) parts.push(part);
    start = part ? Math.max(end, start + 1) : start + 1;
  }
  if (!parts.length) return null;

  // ----- Blend: words near the top of several lists win -----
  const scores = new Map();
  for (const { words } of parts) words.forEach((word, rank) => scores.set(word, (scores.get(word) || 0) + 1 / (rank + 12)));
  return {
    words: [...scores].sort((a, b) => b[1] - a[1]).map(([word]) => word),
    matched: parts.map(part => part.name),
  };
}
