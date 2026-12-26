// Connects the page to the puzzle engine: home, play, and settings.
import { groups, curated_themes } from './categories.js';
import { DIFFICULTIES, DIRECTIONS, cellsBetween, makePuzzle } from './grid.js';
import { SHARDS, findTheme, ownWords } from './themes.js';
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

/** @private The directions the next puzzle will use. */
const activeDirections = () => settings.directions ?? DIFFICULTIES[settings.difficulty].directions;

// ----- Highlighter -----

/** @private Applies the chosen color and redraws every pen tray. */
function drawPens() {
  document.documentElement.style.setProperty('--pen', settings.color);
  document.documentElement.style.setProperty('--pen_ink', inkOn(settings.color));
  for (const tray of document.querySelectorAll('.pens')) {
    const pens = [...PENS, ...settings.custom_colors].map((color, i) => {
      const pen = make('button', { type: 'button', className: 'pen', onclick: () => choosePen(color) }, make('i'));
      pen.style.setProperty('--swatch', color);
      pen.ariaPressed = String(color === settings.color);
      pen.ariaLabel = ['Yellow', 'Green', 'Blue', 'Pink', 'Orange', 'Purple'][i] ?? `Your color ${color}`;
      return pen;
    });
    const picker = make('input', { type: 'color', value: settings.color, ariaLabel: 'Choose any color' });
    picker.onchange = () => {
      if (!PENS.includes(picker.value)) settings.custom_colors = [...new Set([picker.value, ...settings.custom_colors])].slice(0, 2);
      choosePen(picker.value);
    };
    tray.replaceChildren(...pens, make('label', { className: 'pen pen_custom' }, make('i'), picker));
  }
}

/** @private */
function choosePen(color) {
  settings.color = color;
  store.saveSettings();
  drawPens();
}

// ----- Home -----

/** @private */
function drawHome() {
  // Difficulty
  const picker = $('difficulty_picker');
  picker.querySelectorAll('label').forEach(label => label.remove());
  for (const [key, level] of Object.entries(DIFFICULTIES)) {
    const input = make('input', { type: 'radio', name: 'difficulty', value: key, checked: key === settings.difficulty });
    input.onchange = () => { settings.difficulty = key; store.saveSettings(); };
    picker.append(make('label', {}, input, make('span', { textContent: level.label })));
  }

  // Themes typed before
  $('recent_themes').replaceChildren(...settings.recent_themes.map(theme =>
    make('button', { type: 'button', textContent: theme, onclick: () => { setThemeText(theme); startTyped(); } })));

  // Unfinished puzzles
  const open_games = store.games.filter(saved => !saved.finished_at);
  $('continue_section').hidden = !open_games.length;
  $('continue_list').replaceChildren(...open_games.map(saved => {
    const bar = make('i');
    bar.style.width = `${foundCount(saved) / saved.words.length * 100}%`;
    const remove = make('button', { className: 'text_button', textContent: 'Delete', ariaLabel: `Delete ${saved.title}` });
    remove.onclick = () => { store.deleteGame(saved.id); drawHome(); };
    return make('div', { className: 'saved' },
      make('a', { href: `#puzzle/${saved.id}` },
        make('b', { textContent: saved.title }),
        make('small', { textContent: `${DIFFICULTIES[saved.difficulty].label}, ${foundCount(saved)} of ${saved.words.length} found` }),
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
  const new_game = {
    id: Date.now().toString(36),
    title: text,
    note: blended ? `Words about ${found.matched.join(' + ')}` : '',
    difficulty: settings.difficulty,
    seconds: 0,
    hints: 0,
    ...puzzle,
  };
  store.saveGame(new_game);
  navigator.storage?.persist?.();
  location.hash = `puzzle/${new_game.id}`;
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
  const stroke = (from, to, color, class_name = '') => {
    for (const cell of cellsBetween(from, to, cols)) inks[cell] = inkOn(color);
    // The tiny offset lets a single letter show as a round dot in Safari.
    const ends = { x1: from % cols + .5, y1: Math.floor(from / cols) + .5, x2: to % cols + .501, y2: Math.floor(to / cols) + .5 };
    // A paper-colored edge keeps crossing words apart when they share a color.
    return [makeSvg('line', { ...ends, class: 'edge' }), makeSvg('line', { ...ends, stroke: color, class: class_name })];
  };
  const strokes = game.words.filter(word => word.found).flatMap(word => stroke(word.marked_from, word.marked_to, word.found, word === fresh_word ? 'fresh' : ''));
  if (trace) strokes.push(...stroke(trace[0], trace.at(-1), settings.color));
  else if (first_cell !== null) strokes.push(...stroke(first_cell, first_cell, settings.color));
  $('strokes').replaceChildren(...strokes);
  [...$('letters').children].forEach((text, cell) => { text.style.fill = inks[cell] ?? ''; });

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
  $('hint_button').textContent = hint?.step === 1 ? 'Show me' : 'Hint';
  if (hint) {
    $('play_status').textContent = hint.step === 1 ? `${hint.word.text}: starts ${quarterOf(hint.word.from).name}` : `${hint.word.text}: starts at the circle`;
    return;
  }
  const time = settings.show_timer ? `, ${clock(game.seconds)}` : '';
  // For a blended theme, open by saying what it was made from.
  $('play_status').textContent = game.note && game.seconds < 5 && !foundCount(game) ? game.note : `${foundCount(game)} of ${game.words.length}${time}`;
}

/** @private Checks the marked letters, in either reading direction. */
function mark(cells) {
  const forward = cells.map(cell => game.letters[cell]).join('');
  const backward = [...forward].reverse().join('');
  const word = game.words.find(item => !item.found && (item.letters === forward || item.letters === backward));
  if (word) {
    Object.assign(word, { found: settings.color, marked_from: cells[0], marked_to: cells.at(-1) });
    if (word === hint?.word) hint = null;
    drawMarks();
    $('announce').textContent = `Found ${word.text}`;
    if (game.words.every(item => item.found)) game.finished_at = Date.now();
    if (!store.saveGame(game)) $('announce').textContent = 'This device is not allowing saves.';
    drawWords();
    drawStatus();
  }
  drawStrokes(word);
  if (word && game.finished_at) setTimeout(showFinished, 600);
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
    if (!inside) return;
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
  $('finished_title').textContent = 'Every word found';
  $('finished_text').textContent = `${game.title}, ${DIFFICULTIES[game.difficulty].label.toLowerCase()}: ${game.words.length} words${time}${hints}.`;
  $('harder_button').hidden = game.difficulty === 'expert';
  if (!$('finished_sheet').open) $('finished_sheet').showModal();
}

/** @private Makes a fresh puzzle on the same theme. */
async function playAgain(difficulty) {
  settings.difficulty = difficulty;
  store.saveSettings();
  $('finished_text').textContent = await start(game.title) ?? '';
}

// ----- Settings -----

/** @private */
function drawSettings() {
  $('match_directions').checked = !settings.directions;
  $('show_timer').checked = settings.show_timer;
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
  const id = location.hash.match(/^#puzzle\/(.+)/)?.[1];
  document.querySelectorAll('dialog[open]').forEach(sheet => sheet.close());
  if (game && !game.finished_at && store.games.some(saved => saved.id === game.id)) store.saveGame(game);
  game = store.games.find(saved => saved.id === id) ?? null;
  trace = first_cell = cursor = hint = null;
  $('home').hidden = Boolean(game);
  $('play').hidden = !game;
  scrollTo(0, 0);
  if (!game) return drawHome();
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
  if (document.hidden && game && !game.finished_at) store.saveGame(game);
});

listenToBoard();
drawPens();
showScreen();
addEventListener('hashchange', showScreen);
if (settings.downloaded_data === DATA) Object.assign($('download_button'), { textContent: 'All themes downloaded', disabled: true });
navigator.serviceWorker?.register('sw.js');
