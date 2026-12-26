// Connects the page to the puzzle engine: home, play, and settings.
import { groups, curated_themes } from './categories.js';
import { DIFFICULTIES, DIRECTIONS, cellsBetween, makePuzzle } from './grid.js';
import { SHARDS, findTheme, ownWords } from './themes.js';
import { dailyTheme, makeDaily, streak, today } from './daily.js';
import { packPuzzle, unpackPuzzle } from './share.js';
import { playFinished, playFound, playSwipe, wakeSound } from './sound.js';
import * as store from './store.js';

const { settings } = store;
const $ = id => document.getElementById(id);
const DATA = 'word_data_2';  // must match sw.js
const PENS = ['#ffd93b', '#7be07b', '#6fd0ff', '#ff9ecb', '#ffb35c', '#c3a5ff'];
const EXAMPLES = ['sea monsters', 'grandma\u2019s kitchen', 'jazz', 'road trip', 'dinosaurs', 'baking bread', 'haunted house', 'Japan', 'detectives'];

let game = null;        // the puzzle on screen
let trace = null;       // cells under the finger
let first_cell = null;  // first letter, when tapping instead of dragging
let cursor = null;      // keyboard position
let turn = null;        // in a race, the player who buzzed in: 0 or 1
let hint = null;        // { word, step }: step 1 shades a quarter, step 2 circles a letter

// ----- Small helpers -----

/** @private Builds an element; text is always set as plain text. */
function make(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

/** @private */
function makeSvg(tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

/** @private Dark or light text, whichever is easier to read on a color. */
function inkOn(color) {
  const [r, g, b] = [1, 3, 5].map(i => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2);
  return .2126 * r + .7152 * g + .0722 * b > .19 ? '#17212c' : '#ffffff';
}

/** @private */
function clock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** @private */
const foundCount = saved => saved.words.filter(word => word.found).length;

/** @private How many words each player has found. */
const scores = saved => saved.players.map((_, player) => saved.words.filter(word => word.found_by === player).length);

/** @private The color a new mark will use. */
const penColor = () => game?.players ? game.players[turn]?.color ?? settings.color : settings.color;

/** @private The directions the next puzzle will use. */
const activeDirections = () => settings.directions ?? DIFFICULTIES[settings.difficulty].directions;

// ----- Highlighter -----

/** @private */
function setPenColor(color) {
  document.documentElement.style.setProperty('--pen', color);
  document.documentElement.style.setProperty('--pen_ink', inkOn(color));
}

/** @private Applies the chosen colors and redraws every pen tray. */
function drawPens() {
  setPenColor(penColor());
  for (const tray of document.querySelectorAll('.pens')) {
    const key = tray.dataset.setting;
    const pens = [...PENS, ...settings.custom_colors].map((color, i) => {
      const pen = make('button', { type: 'button', className: 'pen', onclick: () => choosePen(key, color) }, make('i'));
      pen.style.setProperty('--swatch', color);
      pen.ariaPressed = String(color === settings[key]);
      pen.ariaLabel = ['Yellow', 'Green', 'Blue', 'Pink', 'Orange', 'Purple'][i] ?? `Your color ${color}`;
      return pen;
    });
    const picker = make('input', { type: 'color', value: settings[key], ariaLabel: 'Choose any color' });
    picker.onchange = () => {
      if (!PENS.includes(picker.value)) settings.custom_colors = [...new Set([picker.value, ...settings.custom_colors])].slice(0, 2);
      choosePen(key, picker.value);
    };
    tray.replaceChildren(...pens, make('label', { className: 'pen pen_custom' }, make('i'), picker));
  }
}

/** @private Two players never share a color: taking the other's swaps them. */
function choosePen(key, color) {
  const other = key === 'color' ? 'color_two' : 'color';
  if (settings[other] === color) settings[other] = settings[key];
  settings[key] = color;
  store.saveSettings();
  drawPens();
}

/** @private Fills a row of choices, such as Easy to Expert, tied to one setting. */
function drawSegments(id, key, choices, changed = () => {}) {
  const picker = $(id);
  picker.querySelectorAll('label').forEach(label => label.remove());
  for (const [value, text] of choices) {
    const input = make('input', { type: 'radio', name: id, checked: value === settings[key] });
    input.onchange = () => { settings[key] = value; store.saveSettings(); changed(); };
    picker.append(make('label', {}, input, make('span', { textContent: text })));
  }
}

/** @private */
function drawPlayers() {
  const race = settings.players === 2;
  $('race_note').hidden = $('second_pens').hidden = !race;
  $('pens_label').textContent = race ? 'Player 1' : 'Highlighter';
}

/** @private Applies the light or dark choice, including the phone's status bar. */
function applyLook() {
  document.documentElement.dataset.look = settings.look;
  const paper = { light: '#f7f9fb', dark: '#12181f' };
  document.querySelectorAll('meta[name=theme-color]').forEach((meta, i) => { meta.content = paper[settings.look] ?? Object.values(paper)[i]; });
}

// ----- Home -----

/** @private */
function drawHome() {
  drawSegments('difficulty_picker', 'difficulty', Object.entries(DIFFICULTIES).map(([key, level]) => [key, level.label]));
  drawSegments('players_picker', 'players', [[1, 'One'], [2, 'Two']], drawPlayers);
  drawPlayers();

  // Today's puzzle
  const day = today(), daily = store.games.find(saved => saved.id === `daily-${day}`), days = streak(settings.daily_done, day);
  $('daily_text').textContent = `${dailyTheme(day).name}${daily ? `, ${daily.finished_at ? 'finished' : `${foundCount(daily)} of ${daily.words.length} found`}` : ''}`;
  $('daily_streak').textContent = days ? `${days} day${days > 1 ? 's' : ''} in a row` : '';

  // Themes typed before
  $('recent_themes').replaceChildren(...settings.recent_themes.map(theme =>
    make('button', { type: 'button', textContent: theme, onclick: () => { setThemeText(theme); startTyped(); } })));

  // Unfinished puzzles
  const open_games = store.games.filter(saved => !saved.finished_at && saved.id !== `daily-${day}`);
  $('continue_section').hidden = !open_games.length;
  $('continue_list').replaceChildren(...open_games.map(saved => {
    const bar = make('i');
    bar.style.width = `${foundCount(saved) / saved.words.length * 100}%`;
    const remove = make('button', { className: 'text_button', textContent: 'Delete', ariaLabel: `Delete ${saved.title}` });
    remove.onclick = () => { store.deleteGame(saved.id); drawHome(); };
    return make('div', { className: 'saved' },
      make('a', { href: `#puzzle/${saved.id}` },
        make('b', { textContent: saved.title }),
        make('small', { textContent: `${DIFFICULTIES[saved.difficulty].label}${saved.players ? ', two players' : ''}, ${foundCount(saved)} of ${saved.words.length} found` }),
        make('span', { className: 'track' }, bar)),
      remove);
  }));

  // Categories, highlighted once finished
  $('categories').replaceChildren(...groups.map(group => make('div', { className: 'group' },
    make('h2', { textContent: group.name }),
    make('div', {}, ...group.themes.map(theme => {
      const label = make('span', { textContent: theme.name });
      const finished = store.games.find(saved => saved.finished_at && saved.title === theme.name);
      if (finished) {
        const color = finished.words.at(-1).found;
        label.className = 'done';
        label.style.setProperty('--swatch', color);
        label.style.setProperty('--swatch_ink', inkOn(color));
      }
      return make('button', { type: 'button', onclick: () => start(theme.name) }, label);
    })))));
}

/** @private */
function setThemeText(text) {
  $('theme_input').value = text;
  $('theme_marker').textContent = text;
  $('theme_form').classList.toggle('has_text', Boolean(text));
}

/** @private Starts the typed theme, or a surprise if the line is empty. */
async function startTyped() {
  const typed = $('theme_input').value.trim();
  const text = typed || curated_themes[Math.floor(Math.random() * curated_themes.length)].name;
  $('theme_button').disabled = true;
  $('theme_message').textContent = 'Gathering words\u2026';
  const problem = await start(text);
  $('theme_button').disabled = false;
  $('theme_message').textContent = problem ?? '';
  if (problem || !typed) return;
  settings.recent_themes = [text, ...settings.recent_themes.filter(theme => theme.toLowerCase() !== text.toLowerCase())].slice(0, 8);
  store.saveSettings();
  setThemeText('');
}

/** @private Makes and opens a puzzle. Returns a message if it can't. */
async function start(text) {
  const own = ownWords(text);
  let found;
  try {
    found = own ? { words: own, matched: [] } : await findTheme(text);
  } catch {
    return 'That theme needs a connection. Try a category below, or download all themes in Settings when you\u2019re online.';
  }
  const puzzle = found && makePuzzle(found.words, settings.difficulty, activeDirections(), Boolean(own));
  if (!puzzle) return own ? 'Those words don\u2019t fit this grid. Try a harder level, which has more room.'
    : 'No words found for that. Try a simpler word, or type your own list with commas.';

  const typed_name = text.toLowerCase().trim();
  const blended = found.matched.length > 1 || (found.matched[0] && !typed_name.startsWith(found.matched[0].toLowerCase().slice(0, 4)));
  location.hash = `puzzle/${addGame({
    id: Date.now().toString(36),
    title: text,
    note: blended ? `Words about ${found.matched.join(' + ')}` : '',
    difficulty: settings.difficulty,
    ...settings.players === 2 && { players: [{ color: settings.color }, { color: settings.color_two }] },
    ...puzzle,
  })}`;
}

/** @private Saves a new puzzle, or finds it if it was already started. Returns its id. */
function addGame(new_game) {
  if (!store.games.some(saved => saved.id === new_game.id)) store.saveGame({ note: '', seconds: 0, hints: 0, ...new_game });
  navigator.storage?.persist?.();
  return new_game.id;
}

// ----- Play -----

/** @private */
function drawBoard() {
  const { cols, rows, letters } = game;
  const board = $('board');
  board.setAttribute('viewBox', `0 0 ${cols} ${rows}`);
  board.replaceChildren(makeSvg('g', { id: 'shade' }), makeSvg('g', { id: 'strokes' }), makeSvg('g', { id: 'letters', transform: 'scale(.01)' }), makeSvg('g', { id: 'marks' }));
  [...letters].forEach((letter, cell) => {
    const text = makeSvg('text', { x: (cell % cols) * 100 + 50, y: Math.floor(cell / cols) * 100 + 52 });
    text.textContent = letter;
    $('letters').append(text);
  });
  drawStrokes();
}

/** @private Draws found words and the current drag, then recolors letters. */
function drawStrokes(fresh_word) {
  const { cols } = game;
  const inks = {};
  let order = 0;
  const stroke = (from, to, color, class_name = '') => {
    for (const cell of cellsBetween(from, to, cols)) inks[cell] = inkOn(color);
    // The tiny offset lets a single letter show as a round dot in Safari.
    const ends = { x1: from % cols + .5, y1: Math.floor(from / cols) + .5, x2: to % cols + .501, y2: Math.floor(to / cols) + .5 };
    // A paper-colored edge keeps crossing words apart when they share a color.
    return [makeSvg('line', { ...ends, class: 'edge' }), makeSvg('line', { ...ends, stroke: color, class: class_name, style: `--order: ${order++}` })];
  };
  const strokes = game.words.filter(word => word.found).flatMap(word => stroke(word.marked_from, word.marked_to, word.found, word === fresh_word ? 'fresh' : ''));
  if (trace) strokes.push(...stroke(trace[0], trace.at(-1), penColor()));
  else if (first_cell !== null) strokes.push(...stroke(first_cell, first_cell, penColor()));
  $('strokes').replaceChildren(...strokes);
  [...$('letters').children].forEach((text, cell) => { text.style.fill = inks[cell] ?? ''; text.classList.toggle('used', cell in inks); });
  $('board').classList.toggle('finished', Boolean(game.finished_at));

  $('play').classList.toggle('tracing', Boolean(trace));
  if (trace) $('trace').replaceChildren(make('span', { textContent: trace.map(cell => game.letters[cell]).join('') }));
}

/** @private */
function drawWords() {
  $('word_list').replaceChildren(...game.words.map(word => {
    const item = make('li', { textContent: word.text });
    if (word === hint?.word) item.className = 'hinted';
    if (word.found) {
      item.style.background = word.found;
      item.style.color = inkOn(word.found);
      item.append(make('span', { className: 'hidden_text', textContent: ', found' }));
    }
    return item;
  }));
}

/** @private */
function drawStatus() {
  if (game.players) drawRace();
  $('hint_button').textContent = hint?.step === 1 ? 'Show me' : 'Hint';
  if (hint) {
    $('play_status').textContent = hint.step === 1 ? `${hint.word.text}: starts ${quarterOf(hint.word.from).name}` : `${hint.word.text}: starts at the circle`;
    return;
  }
  const time = settings.show_timer ? `, ${clock(game.seconds)}` : '';
  // For a blended theme, open by saying what it was made from.
  $('play_status').textContent = game.note && game.seconds < 5 && !foundCount(game) ? game.note : `${foundCount(game)} of ${game.words.length}${time}`;
}

/** @private The two player buttons, each with a score. */
function drawRace() {
  setPenColor(penColor());
  const totals = scores(game);
  $('race_bar').replaceChildren(...game.players.map(({ color }, player) => {
    const button = make('button', { type: 'button', disabled: Boolean(game.finished_at) },
      make('span', { textContent: `Player ${player + 1}` }), make('b', { textContent: totals[player] }));
    button.style.setProperty('--swatch', color);
    button.style.setProperty('--swatch_ink', inkOn(color));
    button.ariaPressed = String(player === turn);
    button.onclick = () => {
      if (trace) return;  // no stealing a word while it is being marked
      turn = player;
      first_cell = null;
      drawStrokes();
      drawStatus();
    };
    return button;
  }));
}

/** @private In a race, someone must buzz in first. */
function canMark() {
  if (!game.players || turn !== null) return true;
  $('play_status').textContent = $('announce').textContent = 'Tap your color first';
  $('race_bar').classList.remove('nudge');
  $('race_bar').getBoundingClientRect();  // lets the nudge play again
  $('race_bar').classList.add('nudge');
  return false;
}

/** @private Checks the marked letters, in either reading direction. */
function mark(cells) {
  const forward = cells.map(cell => game.letters[cell]).join('');
  const backward = [...forward].reverse().join('');
  const word = game.words.find(item => !item.found && (item.letters === forward || item.letters === backward));
  if (word) {
    Object.assign(word, { found: penColor(), marked_from: cells[0], marked_to: cells.at(-1), ...game.players && { found_by: turn } });
    turn = null;
    if (word === hint?.word) hint = null;
    drawMarks();
    $('announce').textContent = `Found ${word.text}`;
    playFound(foundCount(game) / game.words.length);
    if (foundCount(game) === game.words.length) finishGame();
    if (!store.saveGame(game)) $('announce').textContent = 'This device is not allowing saves.';
    drawWords();
    drawStatus();
  }
  drawStrokes(word);
  if (word && game.finished_at) celebrate();
}

/** @private Records the finish: daily streak and best time. */
function finishGame() {
  game.finished_at = Date.now();
  $('hint_button').disabled = true;
  if (game.id === `daily-${today()}`) settings.daily_done = [...new Set([...settings.daily_done, today()])];

  // A best time means a full puzzle, alone, with no hints.
  const fair = !game.players && !game.hints && game.words.length === DIFFICULTIES[game.difficulty].count;
  const best = settings.best_times[game.difficulty];
  if (fair && (best === undefined || game.seconds < best)) {
    settings.best_times = { ...settings.best_times, [game.difficulty]: game.seconds };
    game.new_best = true;
  }
  store.saveSettings();
}

/** @private Lights up every word in turn, then shows the panel. */
function celebrate() {
  const finished = game, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  playFinished();
  $('board').classList.toggle('celebrating', !still);
  setTimeout(() => {
    $('board').classList.remove('celebrating');
    if (game === finished) showFinished();
  }, still ? 500 : game.words.length * 75 + 900);
}

/** @private The cell under a finger, held to the edges of the grid. */
function cellAt(event) {
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform($('board').getScreenCTM().inverse());
  const inside = x > -.3 && y > -.3 && x < game.cols + .3 && y < game.rows + .3;
  return { inside, x: Math.min(Math.max(Math.floor(x), 0), game.cols - 1), y: Math.min(Math.max(Math.floor(y), 0), game.rows - 1) };
}

/** @private Snaps a drag to the nearest of the eight directions. */
function snap(from, x, y) {
  const { cols, rows } = game;
  const from_x = from % cols, from_y = Math.floor(from / cols);
  const angle = Math.round(Math.atan2(y - from_y, x - from_x) / (Math.PI / 4)) * Math.PI / 4;
  const dx = Math.round(Math.cos(angle)), dy = Math.round(Math.sin(angle));
  const room_x = dx > 0 ? cols - 1 - from_x : dx < 0 ? from_x : Infinity;
  const room_y = dy > 0 ? rows - 1 - from_y : dy < 0 ? from_y : Infinity;
  const steps = Math.min(Math.max(Math.abs(x - from_x), Math.abs(y - from_y)), room_x, room_y);
  return cellsBetween(from, from + (dy * cols + dx) * steps, cols);
}

/** @private Tapping: the first tap sets one end, the second tap the other. */
function tapCell(cell) {
  if (!canMark()) return;
  const line = first_cell !== null && first_cell !== cell && cellsBetween(first_cell, cell, game.cols);
  first_cell = line || first_cell === cell ? null : cell;
  if (line) mark(line);
  else drawStrokes();
}

/** @private */
function listenToBoard() {
  const board = $('board');
  // Stops Safari's magnifier, scrolling, and swipe-back from stealing a drag.
  board.addEventListener('touchstart', event => event.preventDefault(), { passive: false });
  board.addEventListener('pointerdown', event => {
    if (!game || game.finished_at || !event.isPrimary) return;
    const { inside, x, y } = cellAt(event);
    if (!inside || !canMark()) return;
    board.setPointerCapture(event.pointerId);
    trace = [y * game.cols + x];
    cursor = null;
    drawMarks();
    drawStrokes();
  });
  board.addEventListener('pointermove', event => {
    if (!trace || !event.isPrimary) return;
    const { x, y } = cellAt(event);
    const line = snap(trace[0], x, y);
    if (line.at(-1) === trace.at(-1)) return;
    trace = line;
    playSwipe();
    drawStrokes();
  });
  board.addEventListener('pointerup', event => {
    if (!trace || !event.isPrimary) return;
    const cells = trace;
    trace = null;
    if (cells.length === 1) return tapCell(cells[0]);
    first_cell = null;
    mark(cells);
  });
  board.addEventListener('pointercancel', () => { trace = null; if (game) drawStrokes(); });
  board.addEventListener('keydown', event => {
    if (!game || game.finished_at) return;
    const { cols, rows } = game;
    cursor ??= 0;
    const x = cursor % cols, y = Math.floor(cursor / cols);
    if (event.key === 'ArrowLeft') cursor = y * cols + Math.max(x - 1, 0);
    else if (event.key === 'ArrowRight') cursor = y * cols + Math.min(x + 1, cols - 1);
    else if (event.key === 'ArrowUp') cursor = Math.max(y - 1, 0) * cols + x;
    else if (event.key === 'ArrowDown') cursor = Math.min(y + 1, rows - 1) * cols + x;
    else if (event.key === 'Enter' || event.key === ' ') tapCell(cursor);
    else return;
    event.preventDefault();
    if (game.finished_at) return;
    drawMarks();
    $('announce').textContent = game.letters[cursor];
  });
}

/** @private The quarter of the grid a cell is in. Odd grids give the middle to the top and left. */
function quarterOf(cell) {
  const { cols, rows } = game;
  const middle_x = Math.ceil(cols / 2), middle_y = Math.ceil(rows / 2);
  const right = cell % cols >= middle_x, low = Math.floor(cell / cols) >= middle_y;
  return {
    name: `${low ? 'bottom' : 'top'} ${right ? 'right' : 'left'}`,
    x: right ? middle_x : 0, y: low ? middle_y : 0,
    width: right ? cols - middle_x : middle_x, height: low ? rows - middle_y : middle_y,
  };
}

/** @private Draws the hint and the keyboard position. */
function drawMarks() {
  const circle = (cell, class_name) => makeSvg('circle', { cx: cell % game.cols + .5, cy: Math.floor(cell / game.cols) + .5, r: .44, class: class_name });
  const { name, ...area } = hint ? quarterOf(hint.word.from) : {};
  $('shade').replaceChildren(...hint ? [makeSvg('rect', { ...area, rx: .5 })] : []);
  $('marks').replaceChildren(...hint?.step === 2 ? [circle(hint.word.from, 'hint')] : [], ...cursor !== null ? [circle(cursor, 'cursor')] : []);
}

/** @private First tap: which quarter a word starts in. Second tap: its first letter. */
function giveHint() {
  if (hint) {
    hint.step = 2;
  } else {
    const left = game.words.filter(word => !word.found);
    if (!left.length) return;
    hint = { word: left[Math.floor(Math.random() * left.length)], step: 1 };
    game.hints++;
    store.saveGame(game);
  }
  drawMarks();
  drawWords();
  drawStatus();
  const { word, step } = hint;
  $('announce').textContent = step === 1 ? `${word.text} starts in the ${quarterOf(word.from).name}`
    : `${word.text} starts at row ${Math.floor(word.from / game.cols) + 1}, column ${word.from % game.cols + 1}`;
}

/** @private */
function showFinished() {
  if (!game?.finished_at) return;
  const hints = game.hints ? ` with ${game.hints} hint${game.hints > 1 ? 's' : ''}` : '';
  const time = settings.show_timer ? ` in ${clock(game.seconds)}` : '';
  const level = DIFFICULTIES[game.difficulty].label;
  let title = 'Every word found', color = game.words.at(-1).found, best = '';
  if (game.players) {
    const [one, two] = scores(game);
    title = one === two ? `A tie, ${one} each` : `Player ${one > two ? 1 : 2} wins, ${Math.max(one, two)} to ${Math.min(one, two)}`;
    if (one !== two) color = game.players[one > two ? 0 : 1].color;
  } else if (settings.show_timer && game.new_best) {
    best = `Your best ${level} time yet.`;
  } else if (settings.show_timer && settings.best_times[game.difficulty] !== undefined) {
    best = `Your best ${level} time is ${clock(settings.best_times[game.difficulty])}.`;
  }
  const days = streak(settings.daily_done, today());
  if (game.id === `daily-${today()}` && days > 1) best = `${days} daily puzzles in a row. ${best}`;
  setPenColor(color);
  $('finished_title').textContent = title;
  $('finished_best').textContent = best;
  $('finished_text').textContent = `${game.title}, ${level.toLowerCase()}: ${game.words.length} words${time}${hints}.`;
  $('harder_button').hidden = game.difficulty === 'expert';
  if (!$('finished_sheet').open) $('finished_sheet').showModal();
}

/** @private Makes a fresh puzzle on the same theme. */
async function playAgain(difficulty) {
  settings.difficulty = difficulty;
  store.saveSettings();
  $('finished_text').textContent = await start(game.title) ?? '';
}

/** @private Opens the phone's share sheet, or copies the link where there isn't one. */
async function sharePuzzle(button) {
  const url = `${location.href.split('#')[0]}#shared/${packPuzzle(game)}`;
  try {
    if (navigator.share) return await navigator.share({ title: `Word search: ${game.title}`, url });
    await navigator.clipboard.writeText(url);
    if (button === $('share_button')) $('play_status').textContent = 'Link copied';
    else button.textContent = 'Link copied';
  } catch (error) {
    if (error.name !== 'AbortError') prompt('Copy this link to share the puzzle:', url);
  }
}

// ----- Settings -----

/** @private */
function drawSettings() {
  $('match_directions').checked = !settings.directions;
  $('show_timer').checked = settings.show_timer;
  $('sounds').checked = settings.sounds;
  drawSegments('look_picker', 'look', [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']], applyLook);
  const active = activeDirections();
  const buttons = Object.entries(DIRECTIONS).map(([key, { dx, dy, label }]) => {
    const button = make('button', { type: 'button', ariaLabel: label });
    button.ariaPressed = String(active.includes(key));
    const arrow = makeSvg('svg', { viewBox: '0 0 24 24' });
    arrow.append(makeSvg('path', { d: 'M4 12h16m-6-6 6 6-6 6', transform: `rotate(${Math.atan2(dy, dx) * 180 / Math.PI} 12 12)` }));
    button.append(arrow);
    button.onclick = () => toggleDirection(key);
    return button;
  });
  buttons.splice(4, 0, make('span', { textContent: 'A', ariaHidden: 'true' }));
  $('compass').replaceChildren(...buttons);
  $('directions_note').textContent = settings.directions
    ? 'Every new puzzle uses these directions, at any difficulty.'
    : `These are the ${DIFFICULTIES[settings.difficulty].label} directions. Tap an arrow to choose your own.`;

  const open_count = store.games.filter(saved => !saved.finished_at).length;
  $('saves_note').textContent = `${open_count} in progress and ${store.games.length - open_count} finished, saved on this device. Add the app to your Home Screen to keep them safer: Safari can clear a website\u2019s saves after a week without a visit.`;
  $('delete_button').disabled = !store.games.length;
}

/** @private Turns a direction on or off, always leaving at least one. */
function toggleDirection(key) {
  const active = activeDirections();
  const next = active.includes(key) ? active.filter(other => other !== key) : [...active, key];
  if (!next.length) {
    $('directions_note').textContent = 'Keep at least one direction on.';
    return;
  }
  settings.directions = next;
  store.saveSettings();
  drawSettings();
}

/** @private Fetches every theme file; the service worker keeps them. */
async function downloadAll() {
  const button = $('download_button');
  button.disabled = true;
  try {
    await navigator.serviceWorker.ready;
    const paths = ['data/words.txt', ...Array.from({ length: SHARDS }, (_, i) => `data/themes/${i}.json`)];
    let done = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (paths.length) {
        const response = await fetch(paths.pop());
        if (!response.ok) throw new Error(response.status);
        await response.arrayBuffer();
        button.textContent = `Downloading, ${Math.round(++done / (SHARDS + 1) * 100)}%`;
      }
    }));
    const kept = await (await caches.open(DATA)).keys();
    if (kept.length < SHARDS + 1) throw new Error('not all files were kept');
    settings.downloaded_data = DATA;
    store.saveSettings();
    button.textContent = 'All themes downloaded';
  } catch {
    button.textContent = 'Download stopped. Tap to continue';
    button.disabled = false;
  }
}

// ----- Moving between screens: the address decides, so swipe-back works -----

/** @private */
function showScreen() {
  // Links that make a puzzle first: swap in its own address, so Back still goes home.
  if (location.hash === '#daily') return location.replace(`#puzzle/${addGame({ id: `daily-${today()}`, ...makeDaily(today()) })}`);
  const packed = location.hash.match(/^#shared\/(.+)/)?.[1], shared = packed && unpackPuzzle(packed);
  if (shared) {
    // The same link always opens the same saved puzzle.
    let code = 0;
    for (const letter of packed) code = (Math.imul(code, 31) + letter.charCodeAt(0)) >>> 0;
    return location.replace(`#puzzle/${addGame({ id: `shared-${code.toString(36)}`, ...shared })}`);
  }

  const id = location.hash.match(/^#puzzle\/(.+)/)?.[1];
  document.querySelectorAll('dialog[open]').forEach(sheet => sheet.close());
  if (game && !game.finished_at && store.games.some(saved => saved.id === game.id)) store.saveGame(game);
  game = store.games.find(saved => saved.id === id) ?? null;
  trace = first_cell = cursor = hint = turn = null;
  $('home').hidden = Boolean(game);
  $('play').hidden = !game;
  $('board').classList.remove('celebrating');
  $('finished_share_button').textContent = 'Share this puzzle';
  scrollTo(0, 0);
  drawPens();
  $('theme_message').textContent = packed ? 'That puzzle link is incomplete. Ask for it again.' : '';
  if (!game) return drawHome();
  $('play_pens').hidden = Boolean(game.players);
  $('race_bar').hidden = !game.players;
  $('play_name').textContent = game.title;
  $('hint_button').disabled = Boolean(game.finished_at);
  $('announce').textContent = game.note;
  drawBoard();
  drawWords();
  drawStatus();
}

// ----- Start up -----

$('theme_input').placeholder = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)];
$('theme_input').oninput = event => { setThemeText(event.target.value); $('theme_message').textContent = ''; };
$('theme_input').onscroll = event => { $('theme_marker').scrollLeft = event.target.scrollLeft; };
$('theme_form').onsubmit = event => { event.preventDefault(); document.activeElement.blur(); startTyped(); };
$('hint_button').onclick = giveHint;
$('share_button').onclick = event => sharePuzzle(event.currentTarget);
$('finished_share_button').onclick = event => sharePuzzle(event.currentTarget);
$('again_button').onclick = () => playAgain(game.difficulty);
$('harder_button').onclick = () => {
  const levels = Object.keys(DIFFICULTIES);
  playAgain(levels[levels.indexOf(game.difficulty) + 1]);
};
$('home_button').onclick = () => { location.hash = ''; };

$('match_directions').onchange = event => {
  settings.directions = event.target.checked ? null : [...activeDirections()];
  store.saveSettings();
  drawSettings();
};
$('show_timer').onchange = event => { settings.show_timer = event.target.checked; store.saveSettings(); };
$('sounds').onchange = event => { settings.sounds = event.target.checked; store.saveSettings(); wakeSound(); };
$('download_button').onclick = downloadAll;
$('delete_button').onclick = () => {
  if (!confirm('Delete every saved puzzle on this device? This can\u2019t be undone.')) return;
  store.deleteAllGames();
  drawHome();
  drawSettings();
};

document.querySelector('[data-open]').onclick = () => { drawSettings(); $('settings_sheet').showModal(); };
document.querySelector('[data-close]').onclick = () => $('settings_sheet').close();
$('settings_sheet').onclick = event => { if (event.target === $('settings_sheet') && event.offsetY < 0) $('settings_sheet').close(); };

setInterval(() => {
  if (!game || game.finished_at || document.hidden) return;
  game.seconds++;
  drawStatus();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !game) drawHome();  // the day may have changed
  if (document.hidden && game && !game.finished_at) store.saveGame(game);
});

// Capture phase, so sound is awake before the tap it belongs to is handled.
addEventListener('pointerup', wakeSound, true);
addEventListener('click', wakeSound, true);

listenToBoard();
applyLook();
showScreen();
addEventListener('hashchange', showScreen);
if (settings.downloaded_data === DATA) Object.assign($('download_button'), { textContent: 'All themes downloaded', disabled: true });
navigator.serviceWorker?.register('sw.js');
