import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTIES } from '../js/grid.js';
import { levels, makeLevel, sections } from '../js/levels.js';

test('every campaign level makes a full puzzle, the same each time, and never gets easier', () => {
  const order = Object.keys(DIFFICULTIES);
  assert.equal(levels.length, sections.length * 6);
  assert.equal(new Set(levels.map(level => level.theme)).size, levels.length);
  levels.forEach((level, i) => {
    const puzzle = makeLevel(level.number);
    assert.equal(puzzle.words.length, DIFFICULTIES[level.difficulty].count, `level ${level.number}, ${level.theme}`);
    assert.deepEqual(makeLevel(level.number), puzzle);
    assert.ok(makeLevel(level.number, true).cols <= 10);
    if (i) assert.ok(order.indexOf(level.difficulty) >= order.indexOf(levels[i - 1].difficulty));
  });
});
