// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DIFFICULTIES, DIRECTIONS, cellsBetween, lettersOf, levelFor, makePuzzle } from '../js/grid.js';
import { curated_themes } from '../js/categories.js';
import { dailyTheme, makeDaily, streak, today } from '../js/daily.js';
import { packPuzzle, resultSquares, unpackPuzzle } from '../js/share.js';
import { findTheme, ownWords } from '../js/themes.js';

globalThis.fetch = async path => {
  const text = await readFile(path, 'utf8');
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
      const large = makePuzzle(theme.words.map(text => ({ text })), name, level.directions, { large: true });
      check(large, level.directions);
      assert.equal(large.words.length, levelFor(name, true).count, `${theme.name}, ${name}, large`);
      assert.ok(large.cols <= 10);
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
  const puzzle = makePuzzle(words, 'easy', ['e', 's'], { use_all: true });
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
  const puzzle = makePuzzle(ownWords('Zoë, Grandma Jo, Théo 🎉'), 'easy', ['e', 's'], { use_all: true });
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

test('each word appears once, and no crude word appears by chance', () => {
  const crude = 'SHPX FUVG PHAG GJNG PBPX QVPX CVFF NEFR'.replace(/[A-Z]/g, c => String.fromCharCode((c.charCodeAt(0) - 52) % 26 + 65)).split(' ');
  for (const theme of curated_themes) {
    for (const [name, level] of Object.entries(DIFFICULTIES)) {
      const { cols, rows, letters, words } = makePuzzle(theme.words.map(text => ({ text })), name, level.directions);
      const homes = words.map(word => cellsBetween(word.from, word.to, cols));
      const count = text => {
        let seen = 0;
        for (let cell = 0; cell < letters.length; cell++) {
          for (const { dx, dy } of Object.values(DIRECTIONS)) {
            const x = cell % cols + dx * (text.length - 1), y = Math.floor(cell / cols) + dy * (text.length - 1);
            if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
            const cells = cellsBetween(cell, y * cols + x, cols);
            if (cells.map(at => letters[at]).join('') === text && !homes.some(home => cells.every(at => home.includes(at)))) seen++;
          }
        }
        return seen;
      };
      for (const text of [...crude, ...words.map(word => word.letters)]) assert.equal(count(text), 0, `${theme.name}, ${name}: ${text}`);
    }
  }
});

test('a family list keeps every name, and says which could not fit', () => {
  const names = 'Maya, Theo, Grandma Jo, Ann, Anna, Jo, Christopher, Elizabeth, Sam, Olivia, Benjamin, Zo\u00eb';
  for (const large of [false, true]) {
    const puzzle = makePuzzle(ownWords(names), 'easy', ['e', 's'], { use_all: true, large });
    check(puzzle, ['e', 's']);
    assert.equal(puzzle.words.length, 12);
    assert.deepEqual(puzzle.left_out, []);
  }
  const { left_out } = makePuzzle(ownWords('Maya, Theo, Sam, \u5c0f\u660e, Bartholomew Montgomery'), 'easy', ['e', 's'], { use_all: true });
  assert.deepEqual(left_out, ['\u5c0f\u660e', 'Bartholomew Montgomery']);
});

test('a result carries a time to beat and gives no words away', () => {
  const game = { title: 'Cats', difficulty: 'easy', ...makePuzzle(ownWords('tabby, kitten, purr'), 'easy', ['e', 's'], { use_all: true }) };
  assert.deepEqual(unpackPuzzle(packPuzzle(game, { name: 'Maya', seconds: 161, hints: 1 })).rival, { name: 'Maya', seconds: 161, hints: 1 });
  assert.equal(unpackPuzzle(packPuzzle(game)).rival, undefined);
  for (const bad of [{ name: 'x'.repeat(13), seconds: 5, hints: 0 }, { name: 'x', seconds: -5, hints: 0 }, { name: 'x', seconds: 5, hints: '<b>' }]) assert.equal(unpackPuzzle(packPuzzle(game, bad)).rival, undefined);
  game.words.forEach((word, i) => Object.assign(word, { found: ['#e0202b', '#ffd21f', '#1a1a1a'][i], found_order: 3 - i }));
  game.words[1].hinted = true;
  assert.equal(resultSquares(game), '\u2b1b\u{1f4a1}\u{1f7e5}');
});
