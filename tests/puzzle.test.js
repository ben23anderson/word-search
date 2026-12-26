// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DIFFICULTIES, DIRECTIONS, cellsBetween, lettersOf, makePuzzle } from '../js/grid.js';
import { curated_themes } from '../js/categories.js';
import { findTheme, ownWords } from '../js/themes.js';

globalThis.fetch = async path => {
  const text = await readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
};

function check(puzzle, directions) {
  for (const word of puzzle.words) {
    const cells = cellsBetween(word.from, word.to, puzzle.cols);
    assert.equal(cells.map(cell => puzzle.letters[cell]).join(''), word.letters);
    const dx = Math.sign(word.to % puzzle.cols - word.from % puzzle.cols);
    const dy = Math.sign(Math.floor(word.to / puzzle.cols) - Math.floor(word.from / puzzle.cols));
    assert.ok(directions.some(key => DIRECTIONS[key].dx === dx && DIRECTIONS[key].dy === dy));
  }
  assert.match(puzzle.letters, new RegExp(`^[A-Z]{${puzzle.cols * puzzle.rows}}$`));
}

test('every category makes a full puzzle at every difficulty', () => {
  for (const theme of curated_themes) {
    assert.equal(new Set(theme.words.map(lettersOf)).size, theme.words.length, `${theme.name} repeats a word`);
    for (const [name, level] of Object.entries(DIFFICULTIES)) {
      const puzzle = makePuzzle(theme.words.map(text => ({ text })), name, level.directions);
      check(puzzle, level.directions);
      assert.equal(puzzle.words.length, level.count, `${theme.name}, ${name}`);
    }
  }
});

test('any single direction works', () => {
  for (const key of Object.keys(DIRECTIONS)) {
    for (const name of Object.keys(DIFFICULTIES)) {
      const puzzle = makePuzzle(curated_themes[0].words.map(text => ({ text })), name, [key]);
      check(puzzle, [key]);
      assert.ok(puzzle.words.length >= 6, `${name} ${key}: ${puzzle.words.length}`);
    }
  }
});

test('typed themes find words, blend phrases and forgive typos', async () => {
  for (const text of ['dogs', 'Harry Potter', 'harry potter spells', "my grandma's kitchen", 'dinasaur', '80s movies', 'Pokémon', 'mothers day', "Valentine's Day", 'New Zealand', 'bakeries', 'constructor']) {
    const found = await findTheme(text);
    assert.ok(found, text);
    const puzzle = makePuzzle(found.words, 'hard', DIFFICULTIES.hard.directions);
    check(puzzle, DIFFICULTIES.hard.directions);
    assert.ok(puzzle.words.length >= 12, `${text}: ${puzzle.words.length}`);
    console.log(`${text} -> ${found.matched.join(' + ')}: ${found.words.slice(0, 14).map(word => word.text).join(', ')}`);
  }
  assert.equal(await findTheme('zzqxv'), null);
  assert.equal(await findTheme('!!!'), null);
});

test('a comma-separated list becomes the puzzle', () => {
  const words = ownWords('Maya, Theo, Grandma Jo, Zoë');
  const puzzle = makePuzzle(words, 'easy', ['e', 's'], true);
  assert.equal(puzzle.words.length, 4);
  assert.equal(ownWords('rock, paper'), null);
});
