// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DIFFICULTIES, DIRECTIONS, cellsBetween, lettersOf, makePuzzle } from '../js/grid.js';
import { curated_themes } from '../js/categories.js';
import { dailyTheme, makeDaily, streak, today } from '../js/daily.js';
import { packPuzzle, unpackPuzzle } from '../js/share.js';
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

test('the daily puzzle repeats for a day, changes the next, and visits every theme', () => {
  const day = number => new Date(Date.UTC(2026, 11, 26 + number)).toISOString().slice(0, 10);
  assert.deepEqual(makeDaily(day(0)), makeDaily(day(0)));
  assert.notEqual(makeDaily(day(0)).letters, makeDaily(day(1)).letters);
  assert.equal(new Set(curated_themes.map((_, i) => dailyTheme(day(i)).name)).size, curated_themes.length);
  for (let i = 0; i < curated_themes.length; i++) {
    const puzzle = makeDaily(day(i));
    check(puzzle, DIFFICULTIES.medium.directions);
    assert.equal(puzzle.words.length, DIFFICULTIES.medium.count);
  }
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('streaks count days in a row, across months, and wait for today', () => {
  assert.equal(streak([], '2026-03-01'), 0);
  assert.equal(streak(['2026-02-27', '2026-02-28', '2026-03-01'], '2026-03-01'), 3);
  assert.equal(streak(['2026-02-27', '2026-02-28'], '2026-03-01'), 2);
  assert.equal(streak(['2026-02-26', '2026-02-27'], '2026-03-01'), 0);
});

test('a shared link carries the whole puzzle, and broken links are refused', () => {
  const puzzle = makePuzzle(ownWords('Zoë, Grandma Jo, Théo 🎉'), 'easy', ['e', 's'], true);
  const game = { title: 'Family & <friends> 🎉', difficulty: 'easy', ...puzzle };
  game.words[0].found = '#ffd93b';
  const opened = unpackPuzzle(packPuzzle(game));
  assert.equal(opened.title, game.title);
  assert.equal(opened.letters, game.letters);
  assert.deepEqual(opened.words.map(word => word.text), game.words.map(word => word.text));
  assert.ok(opened.words.every(word => word.found === null));
  const pack = value => btoa(JSON.stringify(value));
  const words = [['CAT', 0, 2]];
  assert.ok(unpackPuzzle(pack([1, 'x', 'easy', 3, 3, 'CATAAAAAA', words])));
  for (const bad of ['', '%%%', packPuzzle(game).slice(0, 80), pack(null), pack([1, 'x', 'easy', 3, 3, 'CATAAAAAA', [['DOG', 0, 2]]]),
    pack([1, 'x', 'constructor', 3, 3, 'CATAAAAAA', words]), pack([1, 'x', 'easy', 3, 1e9, 'CAT', words]), pack([1, 'x', 'easy', 3, 3, 'CATAAAAAA', [['CAT', 0, 99]]])]) {
    assert.equal(unpackPuzzle(bad), null);
  }
});
