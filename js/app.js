// Connects the page to the puzzle engine: home, play, and settings.
import { groups, curated_themes } from './categories.js';
import { DIFFICULTIES, DIRECTIONS, cellsBetween, levelFor, makePuzzle } from './grid.js';
import { SHARDS, findTheme, ownWords } from './themes.js';
import { dailyTheme, makeDaily, streak, today } from './daily.js';
import { checkPuzzle, inFoundOrder, packPuzzle, resultSquares, unpackPuzzle } from './share.js';
import { cloud_ready } from './cloud.js';
import { SEATS, allowance, claimWord, createShare, joinRoom, startRace, watchRoom } from './together.js';
import { finishSignIn, refused, leaveAccount, prepareSignIn, signIn, startBackup } from './backup.js';
import { playFinished, playFound, playSwipe, wakeSound } from './sound.js';
import { levels, makeLevel, sections } from './levels.js';
import * as store from './store.js';

const { settings } = store;
const $ = id => document.getElementById(id);
const DATA = 'word_data_2';  // must match sw.js
const PENS = ['#ffd93b', '#7be07b', '#6fd0ff', '#ff9ecb', '#ffb35c', '#c3a5ff'];
const DISNEY_PENS = ['#e0202b', '#ffd21f', '#1a1a1a'];  // red, yellow and black, in turn
const EXAMPLES = ['sea monsters', 'grandma\u2019s kitchen', 'jazz', 'road trip', 'dinosaurs', 'baking bread', 'haunted house', 'Japan', 'detectives'];

let game = null;        // the puzzle on screen
let trace = null;       // cells under the finger
let first_cell = null;  // first letter, when tapping instead of dragging
let cursor = null;      // keyboard position
let turn = null;        // in a race, the player who buzzed in: 0 or 1
let stop_watching = null;  // ends live updates for a game played together
let after_sign_in = null;  // what to carry on with once signed in
let group = null;       // the finished room whose players go on together
let moving = false;     // already on the way to the group's next puzzle
let invite = false;     // show the invite once a new game opens
let notice = null;      // a passing message under the title: { text, until }
let follow_to = null;   // the group's next puzzle, if they moved on while we were here
let following = null;   // the finished puzzle we are about to leave with the group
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

/** @private Disney puzzles have their own look. */
const disney_titles = new Set(groups.find(group => group.name === 'Disney').themes.map(theme => theme.name));
const isDisney = puzzle => Boolean(puzzle) && (disney_titles.has(puzzle.title) || /\b(disney|mickey)\b/i.test(puzzle.title));

/** @private A Disney puzzle played alone takes its three colors in turn. */
const hasDisneyPens = () => isDisney(game) && !game.room && !game.players;

/** @private The color a new mark will use. */
const penColor = () => hasDisneyPens() ? DISNEY_PENS[game.pen ?? 0] : game?.room ? PENS[game.room.seat] : game?.players ? game.players[turn]?.color ?? settings.color : settings.color;

/** @private Shows a passing message under the title. */
function notify(text) {
  notice = { text, until: Date.now() + 2600 };
  $('announce').textContent = text;
  drawStatus();
  setTimeout(() => { if (game) drawStatus(); }, 2700);
}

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
    if (tray.closest('#play') && hasDisneyPens()) {
      tray.replaceChildren(...DISNEY_PENS.map((color, i) => {
        const pen = make('button', { type: 'button', className: 'pen', ariaLabel: ['Red', 'Yellow', 'Black'][i], onclick: () => { game.pen = i; drawPens(); } }, make('i'));
        pen.style.setProperty('--swatch', color);
        pen.ariaPressed = String(i === (game.pen ?? 0));
        return pen;
      }));
      continue;
    }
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
  const race = settings.players === 2, together = settings.players === 'together';
  $('together_options').hidden = !together;
  $('together_note').textContent = settings.together_mode === 'team'
    ? 'Up to six phones, one puzzle. Find the words as a team.' : 'Up to six phones, one puzzle. Whoever marks a word first keeps it.';
  drawInviteNote();
  $('race_note').hidden = $('second_pens').hidden = !race;
  $('pens_label').textContent = race ? 'Player 1' : 'Highlighter';
}

/** @private Says which theme the invite will use. */
function drawInviteNote() {
  const typed = $('theme_input').value.trim();
  $('invite_note').textContent = typed ? `Makes a puzzle about ${typed}, then gives you a link to send.`
    : 'Makes a surprise puzzle, then gives you a link to send. To choose, type a theme above or tap a category below.';
  if (!settings.signed_in) $('invite_note').textContent += ' You\u2019ll sign in first. Your friends won\u2019t need to.';
}

/** @private A theme's button, highlighted once finished. */
function themeButton(theme) {
  const label = make('span', { textContent: theme.name });
  const finished = store.games.find(saved => saved.finished_at && saved.title === theme.name);
  if (finished) {
    const color = finished.words.at(-1).found;
    label.className = 'done';
    label.style.setProperty('--swatch', color);
    label.style.setProperty('--swatch_ink', inkOn(color));
  }
  return make('button', { type: 'button', onclick: () => start(theme.name) }, label);
}

/** @private Every theme, in lists that open one at a time. */
function drawThemes() {
  const played = new Set(store.games.filter(saved => saved.finished_at).map(saved => saved.title));
  $('categories').replaceChildren(...groups.map(group => {
    const done = group.themes.filter(theme => played.has(theme.name)).length;
    const list = make('details', { className: `group ${group.name === 'Disney' ? 'disney_group' : ''}`, open: settings.open_group === group.name },
      make('summary', {}, make('b', { textContent: group.name }), make('small', { textContent: done ? `${done} of ${group.themes.length} finished` : `${group.themes.length} themes` })),
      ...group.parts.flatMap(part => [...part.name ? [make('h3', { textContent: part.name })] : [], make('div', {}, ...part.themes.map(themeButton))]));
    list.name = 'themes';  // the browser closes the others
    list.ontoggle = () => {
      const open_group = list.open ? group.name : settings.open_group === group.name ? '' : settings.open_group;
      if (open_group === settings.open_group) return;
      settings.open_group = open_group;
      store.saveSettings();
      // Closing a long list above would carry this one off the screen.
      if (list.open && list.getBoundingClientRect().top < 0) list.scrollIntoView();
    };
    return list;
  }));
}

/** @private While typing, offers the themes that match. With nothing typed, the ones typed before. */
function drawSuggestions() {
  const typed = $('theme_input').value.trim().toLowerCase();
  const matches = typed.length > 1 ? curated_themes.map(theme => theme.name).filter(name => name.toLowerCase().includes(typed))
    .sort((a, b) => b.toLowerCase().startsWith(typed) - a.toLowerCase().startsWith(typed)).slice(0, 12) : settings.recent_themes;
  $('recent_themes').replaceChildren(...matches.map(theme =>
    make('button', { type: 'button', textContent: theme, onclick: () => { setThemeText(theme); startTyped(); } })));
}

/** @private Whoever shared the puzzle. */
const hostName = room => room.players.find(player => player.uid === room.host)?.name ?? 'The host';

/** @private Shows who is coming along to the next puzzle. */
function drawGroup() {
  $('group_card').hidden = !group;
  if (!group) return;
  const names = group.players.filter(player => player.seat !== group.seat).map(player => player.name);
  const friends = names.length ? new Intl.ListFormat('en').format(names) : 'your group';
  $('group_text').textContent = group.next_room ? 'Your group has a new puzzle ready.' : group.is_host ? `Playing with ${friends}. Pick a theme or level and everyone goes with you.`
    : `${hostName(group)} picks the next puzzle. You can join it here when it\u2019s ready.`;
  $('group_join').hidden = !group.next_room;
}

/** @private */
function leaveGroup() {
  group = null;
  stop_watching?.();
  stop_watching = null;
  drawGroup();
}

/** @private Keeps the group's players and next puzzle up to date on the home screen. */
function watchGroup() {
  const watched = group;
  stop_watching = watchRoom(group.id, ({ players, next_room, host, ended }) => {
    if (group !== watched) return;
    if (ended) return leaveGroup();
    if (host) group.host = host;
    if (players) group.players = players;
    if (next_room !== undefined) group.next_room = next_room;
    drawGroup();
  }, () => {});
  drawGroup();
}

/** @private */
function drawNames() {
  document.querySelectorAll('.player_name').forEach(input => { if (input !== document.activeElement) input.value = settings.player_name; });
}

/** @private Applies the light or dark choice, including the phone's status bar. */
function applyLook() {
  document.documentElement.dataset.look = settings.look;
  const paper = { light: '#f7f9fb', dark: '#12181f' };
  document.querySelectorAll('meta[name=theme-color]').forEach((meta, i) => { meta.content = isDisney(game) ? DISNEY_PENS[0] : paper[settings.look] ?? Object.values(paper)[i]; });
}

// ----- Home -----

/** @private */
function drawHome() {
  drawSegments('difficulty_picker', 'difficulty', Object.entries(DIFFICULTIES).map(([key, level]) => [key, level.label]));
  drawSegments('players_picker', 'players', [[1, 'Just me'], [2, 'One phone'], ...cloud_ready ? [['together', 'Together']] : []], drawPlayers);
  drawSegments('mode_picker', 'together_mode', [['team', 'Teamwork'], ['race', 'Race']], drawPlayers);
  $('plan_tag').textContent = { plus: 'Plus', pro: 'Pro' }[settings.plan] ?? '';
  $('plan_tag').hidden = !$('plan_tag').textContent;
  drawCampaign();
  drawNames();
  drawPlayers();

  // Today's puzzle
  const day = today(), daily = store.games.find(saved => saved.id === `daily-${day}`), days = streak(settings.daily_done, day);
  $('daily_text').textContent = `${dailyTheme(day).name}${daily ? `, ${daily.finished_at ? 'finished' : `${foundCount(daily)} of ${daily.words.length} found`}` : ''}`;
  $('daily_streak').textContent = days ? `${days} day${days > 1 ? 's' : ''} in a row` : '';

  drawSuggestions();

  // Unfinished puzzles
  const next = nextLevel()?.number;  // shown at the top instead
  const open_games = store.games.filter(saved => !saved.finished_at && saved.id !== `daily-${day}` && (!saved.level || saved.level !== next || saved.room));
  $('continue_section').hidden = !open_games.length;
  $('guest_note').hidden = Boolean(settings.signed_in) || (!open_games.length && !store.hasAside());
  $('guest_text').textContent = store.hasAside() ? 'Your earlier puzzles, streak and best times are safe on this phone.' : 'Without an account, only your current puzzle is kept.';
  $('guest_sign_in').textContent = store.hasAside() ? 'Sign in to get them back' : 'Sign in to save them all';
  $('continue_list').replaceChildren(...open_games.map(saved => {
    const bar = make('i');
    bar.style.width = `${foundCount(saved) / saved.words.length * 100}%`;
    const remove = make('button', { className: 'text_button', textContent: 'Delete', ariaLabel: `Delete ${saved.title}` });
    remove.onclick = () => { store.deleteGame(saved.id); drawHome(); };
    return make('div', { className: 'saved' },
      make('a', { href: `#puzzle/${saved.id}` },
        make('b', { textContent: saved.title }),
        make('small', { textContent: `${DIFFICULTIES[saved.difficulty].label}${saved.players ? ', two players' : saved.room ? ', together' : ''}, ${foundCount(saved)} of ${saved.words.length} found` }),
        make('span', { className: 'track' }, bar)),
      remove);
  }));

  drawThemes();
}

/** @private */
function setThemeText(text) {
  $('theme_input').value = text;
  $('theme_marker').textContent = text;
  $('theme_form').classList.toggle('has_text', Boolean(text));
  drawInviteNote();
}

/** @private Starts the typed theme, or a surprise if the line is empty. */
async function startTyped() {
  const typed = $('theme_input').value.trim();
  const text = typed || curated_themes[Math.floor(Math.random() * curated_themes.length)].name;
  $('theme_button').disabled = $('invite_friends_button').disabled = true;
  $('invite_note').textContent = 'Getting your game ready\u2026';
  $('theme_message').textContent = 'Gathering words\u2026';
  const problem = await start(text);
  $('theme_button').disabled = $('invite_friends_button').disabled = false;
  drawInviteNote();
  $('theme_message').textContent = problem ?? '';
  if (problem) $('invite_note').textContent = problem;
  if (problem || !typed) return;
  settings.recent_themes = [text, ...settings.recent_themes.filter(theme => theme.toLowerCase() !== text.toLowerCase())].slice(0, 8);
  store.saveSettings();
  setThemeText('');
}

/**
 * @private
 * Makes and opens a puzzle. Returns a message if it can't.
 * last_room is set when a group plays again, so everyone moves on together.
 */
async function start(text, last_room = null) {
  const own = ownWords(text);
  let found;
  try {
    found = own ? { words: own, matched: [] } : await findTheme(text);
  } catch {
    return 'That theme needs a connection. Try a category below, or download all themes in Settings when you\u2019re online.';
  }
  const puzzle = found && makePuzzle(found.words, settings.difficulty, activeDirections(), { use_all: Boolean(own), large: settings.large_letters });
  if (!puzzle) return own ? 'Those words don\u2019t fit this grid. Try a harder level, which has more room.'
    : 'No words found for that. Try a simpler word, or type your own list with commas.';

  if (group?.is_host && settings.players === 'together') last_room ??= group;
  if (last_room || settings.players === 'together') {
    const mode = last_room && last_room !== group ? last_room.mode : settings.together_mode;
    return shareGame({ title: text, difficulty: settings.difficulty, ...puzzle }, mode, last_room);
  }

  const new_id = Date.now().toString(36);
  if (!mayReplace(new_id)) return '';
  const typed_name = text.toLowerCase().trim();
  const blended = found.matched.length > 1 || (found.matched[0] && !typed_name.startsWith(found.matched[0].toLowerCase().slice(0, 4)));
  location.hash = `puzzle/${addGame({
    id: new_id,
    title: text,
    note: blended ? `Words about ${found.matched.join(' + ')}` : '',
    difficulty: settings.difficulty,
    ...settings.players === 2 && { players: [{ color: settings.color }, { color: settings.color_two }] },
    ...puzzle,
  })}`;
}

/**
 * @private
 * Shares a puzzle and opens it as a game together. Asks to sign in first if
 * needed. With replaces, the shared game takes over from a puzzle in progress.
 * Returns a message if it can't.
 */
async function shareGame(puzzle, mode, last_room = null, replaces = null) {
  if (!settings.signed_in) {
    askToSignIn('share', () => shareGame(puzzle, mode, last_room, replaces));
    return '';
  }
  moving = true;  // everyone else follows this phone
  try {
    const { problem, id, seat, used, limit } = await createShare(puzzle, mode, settings.player_name, PENS.indexOf(settings.color), last_room);
    if (problem) {
      showLimit(limit);
      return '';
    }
    $('share_count').textContent = limit === Infinity ? '' : `${used} of ${limit} shared today.`;
    const room = { id, mode, seat, is_host: true, players: [], started_at: null };
    addGame({ ...puzzle, id: `room-${id}`, room });
    if (replaces) store.deleteGame(replaces);
    invite = !last_room;
    const address = `#puzzle/room-${id}`;
    if (location.hash.startsWith('#puzzle/')) location.replace(address);
    else location.hash = address;
  } catch (error) {
    console.warn('Together:', error.code ?? error.message);
    return 'Couldn\u2019t share that puzzle. Check your connection and try again.';
  } finally {
    moving = false;
  }
}

/** @private Says that today's shares are used up. */
function showLimit(limit) {
  $('share_sheet').classList.add('limit');
  $('share_title').textContent = 'That\u2019s all for today';
  $('share_note').textContent = `You\u2019ve shared ${limit} puzzles today, the most your account allows. You can share again tomorrow, and keep playing on your own until then.`;
  $('share_cancel').textContent = 'OK';
  if (!$('share_sheet').open) $('share_sheet').showModal();
}

// Why an account is needed, wherever it is asked for.
const SIGN_IN = {
  result: ['Sign in to send your result', 'A free account lets you challenge friends, and keeps your puzzles. Your friends don\u2019t need one.'],
  share: ['Sign in to share', 'Sharing needs a free account, which can share 5 puzzles a day. The friends you invite don\u2019t need one.'],
  campaign: ['Sign in to play the campaign', 'A free account keeps your place, on this phone and any other.'],
  save: ['Sign in to save your puzzles', 'A free account keeps every puzzle, your streak and your best times. Without one, only your current puzzle is kept.'],
};

/** @private Offers to sign in, then carries on with what the player was doing. */
async function askToSignIn(reason, then = () => {}) {
  const [title, note] = SIGN_IN[reason];
  after_sign_in = then;
  $('share_sheet').classList.remove('limit');
  $('share_sheet').classList.toggle('no_name', !['share', 'result'].includes(reason));
  $('share_title').textContent = title;
  $('share_note').textContent = note;
  $('share_cancel').textContent = 'Not now';
  $('share_message').textContent = '';
  if (!$('share_sheet').open) $('share_sheet').showModal();
  // Loads the sign-in ahead of the tap. The main app may already be signed in.
  await prepareSignIn().catch(() => {});
  if (settings.signed_in && $('share_sheet').open) carryOn();
}

/** @private */
async function carryOn() {
  $('share_message').textContent = 'One moment\u2026';
  const problem = await after_sign_in?.();
  if (problem) $('share_message').textContent = problem;
  else if ($('share_sheet').open && !$('share_sheet').classList.contains('limit')) $('share_sheet').close();
}

/**
 * @private
 * Without an account a new puzzle takes the place of the current one, so ask
 * before losing any progress.
 */
function mayReplace(id) {
  const [current] = store.games;
  if (settings.signed_in || !current || current.id === id || current.finished_at || !foundCount(current)) return true;
  return confirm(`Start a new puzzle? It replaces ${current.title}, where you\u2019ve found ${foundCount(current)} of ${current.words.length}. Sign in to keep both.`);
}

/** @private Opens a puzzle in place of the link that asked for it. If the player would rather not, goes back to theirs. */
const openInstead = new_game => location.replace(`#puzzle/${mayReplace(new_game.id) ? addGame(new_game) : store.games[0].id}`);

/** @private */
async function signInFromSheet() {
  try {
    await signIn();
    if (settings.signed_in) carryOn();
  } catch (error) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code)) return;
    console.warn('Sign-in:', error.code ?? error.message);
    $('share_message').textContent = error.code === 'auth/popup-blocked' ? 'Your browser blocked the sign-in window. Allow pop-ups and try again.'
      : 'Sign-in didn\u2019t work. Check your connection and try again.';
  }
}

/** @private Opens a level: carries on with it, or makes it. */
async function startLevel(number, last_room = null) {
  if (!settings.signed_in) return askToSignIn('campaign');
  const level = makeLevel(number, settings.large_letters);
  if (last_room) return shareGame(level, last_room.mode, last_room);
  const open_game = store.games.find(saved => saved.level === number && !saved.finished_at);
  if (!open_game) store.deleteGame(`level-${number}`);  // a finished one is played again from the start
  location.hash = `#puzzle/${open_game?.id ?? addGame({ id: `level-${number}`, ...level })}`;
}

/** @private The first level not finished yet, or undefined at the end. */
const nextLevel = () => levels.find(level => !(level.number in settings.levels_done));

/** @private A section as a row of levels, highlighted as far as it is finished. */
function levelRow(section) {
  const row = levels.filter(level => level.section === section), next = nextLevel();
  const stroke = make('i');
  stroke.style.setProperty('--done', row.filter(level => level.number in settings.levels_done).length);
  return [stroke, ...row.map(level => {
    const done = level.number in settings.levels_done, is_next = level === next;
    return make('button', {
      type: 'button', textContent: level.number, disabled: !done && !is_next, className: done ? 'done' : is_next ? 'next' : '',
      ariaLabel: `Level ${level.number}, ${done || is_next ? level.theme : 'locked'}${done ? ', finished' : ''}`, onclick: () => startLevel(level.number),
    });
  })];
}

/** @private */
function drawCampaign() {
  const next = nextLevel(), section = next?.section ?? sections.at(-1);
  const started = next && store.games.find(saved => saved.level === next.number && !saved.finished_at);
  $('campaign_title').textContent = next ? next.section.name : 'You made it to the stars';
  $('campaign_text').textContent = !settings.signed_in ? `${levels.length} levels, from easy to expert. Sign in to play and keep your place.` : next ? `Level ${next.number}: ${next.theme}${started ? `, ${foundCount(started)} of ${started.words.length} found` : ''}` : `All ${levels.length} levels finished. Play any of them again.`;
  $('campaign_levels').replaceChildren(...levelRow(section));
  // Without an account, typing a theme comes first: it can be played right away.
  const first = settings.signed_in ? $('campaign_card') : $('theme_form'), second = settings.signed_in ? $('theme_form') : $('campaign_card');
  if (first.nextElementSibling !== second) first.after(second);
  $('theme_label').textContent = settings.signed_in ? 'Or play any theme' : 'What should it be about?';
  $('campaign_button').className = settings.signed_in ? 'primary' : 'secondary';
  $('campaign_button').hidden = !next;
  $('campaign_button').textContent = settings.signed_in ? `${started ? 'Continue' : 'Play'} level ${next?.number}` : 'Sign in to start';
}

/** @private */
function drawMap() {
  const next = nextLevel();
  $('sections').replaceChildren(...sections.map(section => {
    const row = levels.filter(level => level.section === section), done = row.filter(level => level.number in settings.levels_done).length;
    const locked = !done && next?.section !== section, buttons = make('div', { className: 'levels' }, ...levelRow(section));
    const text = done === row.length ? 'Finished' : locked ? `Finish ${sections[sections.indexOf(section) - 1].name} to open` : `Next: ${next.theme}`;
    return make('section', { className: `section ${locked ? 'locked' : ''}` }, make('h2', { textContent: section.name }), make('p', { textContent: text }), buttons);
  }));
}

/** @private Takes a seat in a game and opens it. Returns a message if it can't. */
async function enterRoom(id) {
  if (!mayReplace(`room-${id}`)) return '';
  const { problem, room, seat, is_host } = await joinRoom(id, settings.player_name, PENS.indexOf(settings.color));
  if (problem === 'full') return 'This game already has six players.';
  const puzzle = room && checkPuzzle(room);
  if (!puzzle) return 'That game has ended. Shared puzzles last 24 hours, so ask for a new link.';
  // Replacing keeps the invite link out of the way, so Back goes home.
  const address = `#puzzle/${addGame({ id: `room-${id}`, ...puzzle, room: { id, mode: room.mode, seat, is_host, players: [], started_at: null } })}`;
  if (location.hash === address) showScreen();
  else if (location.hash.startsWith('#together/') || location.hash.startsWith('#puzzle/')) location.replace(address);
  else location.hash = address;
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
  if (game.room) drawRoom();
  if (notice && Date.now() < notice.until) {
    $('play_status').textContent = notice.text;
    return;
  }
  $('hint_button').textContent = hint?.step === 1 ? 'Show me' : 'Hint';
  if (hint) {
    $('play_status').textContent = hint.step === 1 ? `${hint.word.text}: starts ${quarterOf(hint.word.from).name}` : `${hint.word.text}: starts at the circle`;
    return;
  }
  // A team may come and go over days, so its time means nothing.
  const time = settings.show_timer && game.room?.mode !== 'team' ? `, ${clock(game.seconds)}` : '';
  if (game.left_out?.length && !foundCount(game)) {
    $('play_status').textContent = `No room for ${new Intl.ListFormat('en').format(game.left_out)}`;
    return;
  }
  const to_beat = settings.show_timer && game.rival && !game.finished_at ? `, beat ${clock(game.rival.seconds)}` : '';
  // For a blended theme, open by saying what it was made from.
  $('play_status').textContent = game.note && game.seconds < 5 && !foundCount(game) ? game.note : `${foundCount(game)} of ${game.words.length}${time}${to_beat}`;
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
  if (word && game.room) {
    // The database decides who was first; the answer comes back through applyRoom.
    const { room, words } = game;
    claimWord(room.id, words.indexOf(word), room.seat, cells[0], cells.at(-1))
      .then(kept => { if (!kept && game?.room === room) notify(`Someone else got ${word.text} first`); })
      .catch(() => { if (game?.room === room) notify('Couldn\u2019t send that word. Try again.'); });
    drawStrokes();
    return;
  }
  if (word) {
    Object.assign(word, { found: penColor(), found_order: foundCount(game) + 1, marked_from: cells[0], marked_to: cells.at(-1), ...game.players && { found_by: turn } });
    if (hasDisneyPens()) {
      game.pen = ((game.pen ?? 0) + 1) % DISNEY_PENS.length;
      drawPens();
    }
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
  finishSignIn();
  $('hint_button').disabled = true;
  if (!settings.signed_in) return;  // streaks, best times and levels need an account

  // In a shared level, only the host is on that level.
  if (game.level) settings.levels_done = { ...settings.levels_done, [game.level]: Math.min(game.seconds, settings.levels_done[game.level] ?? Infinity) };
  if (game.id === `daily-${today()}`) settings.daily_done = [...new Set([...settings.daily_done, today()])];

  // A best time means a full puzzle, alone, with no hints.
  const key = bestKey(game), best = settings.best_times[key];
  const fair = !game.level && !game.id.startsWith('room-') && !game.players && !game.room && !game.hints && game.words.length === levelFor(game.difficulty, key !== game.difficulty).count;
  if (fair && (best === undefined || game.seconds < best)) {
    settings.best_times = { ...settings.best_times, [key]: game.seconds };
    game.new_best = true;
  }
  store.saveProgress();
}

/** @private Larger letters mean fewer words, so those best times are kept apart. */
function bestKey({ difficulty, cols }) {
  const { large } = DIFFICULTIES[difficulty];
  return large && cols === large.cols ? `${difficulty}_large` : difficulty;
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
    hint.word.hinted = true;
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
  const time = settings.show_timer && game.room?.mode !== 'team' ? ` in ${clock(game.seconds)}` : '';
  const level = DIFFICULTIES[game.difficulty].label;
  let title = 'Every word found', color = game.words.at(-1).found, best = '';
  if (game.room) {
    const ranked = roomScores().sort((a, b) => b.score - a.score), [top, second] = ranked;
    if (game.room.mode === 'race' && top) {
      title = top.score === second?.score ? `A tie, ${top.score} each` : `${top.name} wins`;
      color = PENS[top.seat];
    }
    best = ranked.map(player => `${player.name} ${player.score}`).join(', ');
  } else if (game.players) {
    const [one, two] = scores(game);
    title = one === two ? `A tie, ${one} each` : `Player ${one > two ? 1 : 2} wins, ${Math.max(one, two)} to ${Math.min(one, two)}`;
    if (one !== two) color = game.players[one > two ? 0 : 1].color;
  } else if (settings.show_timer && game.new_best) {
    best = `Your best ${level} time yet.`;
  } else if (settings.show_timer && settings.best_times[bestKey(game)] !== undefined) {
    best = `Your best ${level} time is ${clock(settings.best_times[bestKey(game)])}.`;
  }
  if (!settings.signed_in && !game.room) best = 'Sign in to keep your streak, best times and finished puzzles.';
  const days = streak(settings.daily_done, today());
  if (game.id === `daily-${today()}` && days > 1) best = `${days} daily puzzles in a row. ${best}`;
  if (game.rival && !game.room) {
    const { name, seconds, hints: rival_hints } = game.rival, gap = seconds - game.seconds, friend = name || 'Your friend';
    const ahead = clock(Math.abs(gap));
    title = gap > 0 ? `You beat ${name || 'your friend'}` : gap ? title : `A tie with ${name || 'your friend'}`;
    best = `${gap > 0 ? `You were ${ahead} faster` : gap ? `${friend} was ${ahead} faster` : 'The very same time'}${rival_hints ? `, and ${name || 'they'} used ${rival_hints} hint${rival_hints > 1 ? 's' : ''}` : ''}.`;
  }
  setPenColor(color);
  $('finished_marks').replaceChildren(...canSendResult() ? inFoundOrder(game.words).map(word => {
    const mark_shown = make('i', { className: word.hinted ? 'hinted' : '' });
    mark_shown.style.setProperty('--swatch', word.found);
    return mark_shown;
  }) : []);
  $('finished_title').textContent = title;
  $('finished_best').textContent = best;
  $('finished_text').textContent = `${game.title}, ${level.toLowerCase()}: ${game.words.length} words${time}${hints}.`;
  if (game.level) {
    const { section, place } = levels[game.level - 1];
    title = place < section.levels.length ? `Level ${game.level} finished` : game.level < levels.length ? `${section.name} finished` : 'You made it to the stars';
    $('finished_title').textContent = title;
  }
  drawFinishedButtons();
  if (!$('finished_sheet').open) $('finished_sheet').showModal();
  followGroup();
}

/** @private Only the host of a shared puzzle chooses what comes next. */
function drawFinishedButtons() {
  if (!game?.finished_at) return;
  const { room, level } = game, guest = room && !room.is_host, last = level === levels.length;
  $('again_button').textContent = room?.next_room ? 'Join the next puzzle' : last ? 'Back to all levels' : level ? `Play level ${level + 1}` : 'Another one like this';
  $('again_button').hidden = Boolean(guest && !room.next_room);
  $('harder_button').hidden = Boolean(guest || level || room?.next_room || game.difficulty === 'expert');
  $('finished_share_button').hidden = Boolean(room);
  $('finished_share_button').textContent = canSendResult() ? 'Send my result' : 'Share this puzzle';
  $('home_button').textContent = guest || level ? 'Back to home' : 'Pick a new theme';
  if (guest && !room.next_room) $('finished_best').textContent = `${roomSummary()}. ${hostName(room)} picks the next puzzle, and you\u2019ll go along.`;
}

/** @private Everyone's score, highest first. */
const roomSummary = () => roomScores().sort((a, b) => b.score - a.score).map(player => `${player.name} ${player.score}`).join(', ');

/** @private Goes to the puzzle the group is on now. Any problem is written to message. */
async function joinNext(room, message) {
  if (moving) return;
  moving = true;
  try {
    message.textContent = await enterRoom(room.next_room) ?? '';
  } catch (error) {
    console.warn('Together:', error.code ?? error.message);
    message.textContent = 'Couldn\u2019t join. Check your connection and try again.';
  }
  moving = false;
}

/** @private Makes a fresh puzzle on the same theme. */
async function playAgain(difficulty) {
  const { room, title } = game;
  $('finished_text').textContent = room ? 'Getting the next puzzle\u2026' : '';
  if (room?.next_room) return joinNext(room, $('finished_text'));
  if (game.level === levels.length) {
    location.hash = 'map';
    return;
  }
  let problem;
  if (game.level) {
    problem = await startLevel(game.level + 1, room);
  } else {
    settings.difficulty = difficulty;
    store.saveSettings();
    problem = await start(title, room);
  }
  $('finished_text').textContent = problem ?? '';
}

/** @private A result is one player's own time. */
const canSendResult = () => Boolean(game?.finished_at && !game.room && !game.players);

/**
 * @private
 * Sends the result without giving any words away, and a link to try to beat it.
 * The puzzle travels in the link, so this uses none of the day's shares.
 */
async function sendResult() {
  if (!settings.signed_in) return askToSignIn('result');
  const { title, difficulty, words, seconds, hints } = game;
  const time = settings.show_timer ? ` in ${clock(seconds)}` : '';
  const text = [`Word Search: ${title}`, `${DIFFICULTIES[difficulty].label}, ${words.length} words${time}, ${hints ? `${hints} hint${hints > 1 ? 's' : ''}` : 'no hints'}`,
    resultSquares(game), 'Can you beat me?'].join('\n');
  const url = `${location.href.split('#')[0]}#shared/${packPuzzle(game, { name: settings.player_name.slice(0, 12), seconds: Math.max(1, seconds), hints: Math.min(hints, 40) })}`;
  try {
    if (navigator.share) return await navigator.share({ text, url });
    await navigator.clipboard.writeText(`${text}\n${url}`);
    $('finished_share_button').textContent = 'Result copied';
  } catch (error) {
    if (error.name !== 'AbortError') prompt('Copy this to share your result:', url);
  }
}

/** @private Keeps the clock and the letters back until the player is ready. */
function offerChallenge() {
  const { name, seconds, hints } = game.rival;
  $('challenge_title').textContent = `Beat ${name || 'your friend'}`;
  $('challenge_text').textContent = `${name || 'Your friend'} finished \u201c${game.title}\u201d in ${clock(seconds)} with ${hints ? `${hints} hint${hints > 1 ? 's' : ''}` : 'no hints'}. Your time starts when you do.`;
  $('play').classList.add('waiting');
  $('challenge_sheet').showModal();
}

/** @private Opens the phone's share sheet, or copies the link where there isn't one. */
async function sharePuzzle(button) {
  if (!game.room) {
    // A puzzle in progress becomes the shared one, finds and all. A finished one is shared fresh.
    const fresh = Boolean(game.finished_at || game.players);
    const { title, difficulty, cols, rows, letters, note, level, seconds, hints } = game;
    const words = fresh ? game.words.map(({ text, letters, from, to }) => ({ text, letters, from, to, found: null })) : game.words;
    const puzzle = { title, difficulty, cols, rows, letters, words, note, level, ...!fresh && { seconds, hints } };
    const problem = await shareGame(puzzle, 'team', null, fresh ? null : game.id);
    if (problem && button === $('finished_share_button')) $('finished_text').textContent = problem;
    else if (problem) notify(problem);
    return;
  }
  const url = `${location.href.split('#')[0]}#together/${game.room.id}`;
  try {
    if (navigator.share) return await navigator.share({ title: `Play a word search with me: ${game.title}`, url });
    await navigator.clipboard.writeText(url);
    if (button === $('share_button')) $('play_status').textContent = 'Link copied';
    else button.textContent = 'Link copied';
  } catch (error) {
    if (error.name !== 'AbortError') prompt('Copy this link to share the puzzle:', url);
  }
}

// ----- Playing together -----

/** @private How many words each player has found, in seat order. */
const roomScores = () => [...game.room.players].sort((a, b) => a.seat - b.seat)
  .map(player => ({ ...player, score: game.words.filter(word => word.found && word.found_by === player.seat).length }));

/** @private A player's name on their own color. */
function nameTag({ seat, name }, ...extra) {
  const tag = make('li', { className: seat === game.room.seat ? 'me' : '' }, make('span', { textContent: name }), ...extra);
  tag.style.setProperty('--swatch', PENS[seat]);
  tag.style.setProperty('--swatch_ink', inkOn(PENS[seat]));
  return tag;
}

/** @private */
function drawRoom() {
  const tags = roomScores().map(player => nameTag(player, make('b', { textContent: player.score })));
  if (tags.length < SEATS && !game.finished_at) {
    tags.push(make('li', { className: 'add' }, make('button', { type: 'button', textContent: 'Invite', onclick: () => { invite = true; drawRoomSheet(); } })));
  }
  if (game.finished_at && game.room.next_room) {
    tags.push(make('li', { className: 'add' }, make('button', { type: 'button', textContent: 'Next puzzle', onclick: () => playAgain(game.difficulty) })));
  }
  $('room_bar').replaceChildren(...tags);
}

/** @private The shared copy is gone after a day. This phone keeps the puzzle and everything found. */
function endRoom() {
  if (!game?.room) return;
  game.room = null;
  store.saveGame(game);
  showScreen();
  if (!game.finished_at) notify('Sharing ended. Now playing solo');
}

/** @private Follows a game that lives in the database. */
function watchGame() {
  const playing = game;
  let first = true;
  // Signing in or out changes who this phone is, so make sure the seat is still ours.
  if (!playing.finished_at) {
    joinRoom(playing.room.id, settings.player_name, playing.room.seat).then(({ problem, seat, is_host }) => {
      if (game !== playing) return;
      if (problem === 'missing') return endRoom();
      if (problem) return notify('This game already has six players');
      Object.assign(playing.room, { seat, is_host });
      drawStatus();
      drawRoomSheet();
    }).catch(() => {});  // offline: carry on with the saved seat
  }
  stop_watching = watchRoom(playing.room.id, state => {
    if (game !== playing) return;
    if (state.ended) return endRoom();
    const fresh = applyRoom(state, first);
    if (state.finds) first = false;
    drawStrokes(fresh);
    drawWords();
    drawStatus();
    drawRoomSheet();
    drawFinishedButtons();
    followGroup();
  }, () => { if (game === playing) notify('Not connected. Trying again\u2026'); });
}

/** @private Copies the database's view into the puzzle. Returns a newly found word, if any. */
function applyRoom({ players, finds, complete, started_at, next_room, host }, first) {
  const { room, words } = game, before = JSON.stringify(game);
  if (players) room.players = players;
  if (host) room.host = host;
  if (started_at !== undefined) room.started_at = started_at;
  // Go along only if the group moves on while we are here, not when opening an old link.
  if (next_room && room.next_room === null) follow_to = next_room;
  if (next_room !== undefined) room.next_room = next_room;

  let fresh, finder;
  if (finds) {
    const by_word = new Map(finds.map(find => [find.word, find]));
    words.forEach((word, i) => {
      const find = by_word.get(i), cells = game.letters.length;
      if (find && find.from < cells && find.to < cells && cellsBetween(find.from, find.to, game.cols)) {
        if (!word.found) { fresh = word; finder = find.seat; }
        Object.assign(word, { found: PENS[find.seat], found_by: find.seat, marked_from: find.from, marked_to: find.to });
      } else if (complete) {
        word.found = null;  // someone else was first, and the database said no to ours
      }
    });
    if (room.mode === 'race' && room.started_at) {
      const end = foundCount(game) === words.length ? Math.max(...finds.map(find => find.at)) : Date.now();
      game.seconds = Math.max(0, Math.round((end - room.started_at) / 1000));
    }
  }
  if (hint?.word.found) hint = null;
  drawMarks();

  if (fresh && !first) {
    playFound(foundCount(game) / words.length);
    if (finder !== room.seat) notify(`${room.players.find(player => player.seat === finder)?.name ?? 'Someone'} found ${fresh.text}`);
    else $('announce').textContent = `Found ${fresh.text}`;
  }
  const done = foundCount(game) === words.length && !game.finished_at;
  if (done) finishGame();
  if (JSON.stringify(game) !== before) store.saveGame(game);
  if (done) celebrate();
  return first ? undefined : fresh;
}

/** @private The invite. In a race it also holds everyone until the host starts. */
function drawRoomSheet() {
  const { mode, is_host, started_at, players } = game.room;
  const waiting = mode === 'race' && !started_at && !game.finished_at;
  const was_waiting = $('play').classList.contains('waiting');
  $('play').classList.toggle('waiting', waiting);
  if (was_waiting && !waiting && $('room_sheet').open) $('room_sheet').close();
  if ((waiting || invite) && !$('room_sheet').open) $('room_sheet').showModal();
  invite = false;
  $('room_title').textContent = mode === 'race' ? 'Race together' : 'Play together';
  $('room_note').textContent = waiting && !is_host ? 'The race begins when the host starts it.'
    : waiting ? 'Send the link. Start when everyone is here.' : 'Send the link. Friends can join at any time for the next 24 hours.';
  $('room_players').replaceChildren(...[...players].sort((a, b) => a.seat - b.seat).map(player => nameTag(player)));
  $('begin_button').hidden = waiting && !is_host;
  $('begin_button').textContent = waiting ? 'Start the race' : foundCount(game) ? 'Keep playing' : 'Start playing';
}

/** @private Starts the race, or simply closes the invite for a team. */
async function begin() {
  if (game.room.mode === 'team' || game.room.started_at) return $('room_sheet').close();
  $('begin_button').disabled = true;
  try {
    await startRace(game.room.id);
  } catch {
    $('room_note').textContent = 'Couldn\u2019t start. Check your connection and try again.';
  }
  $('begin_button').disabled = false;
}

/** @private The game a link points to. A copied address names the sender's saved copy, which works too. */
const linkedRoom = link => link.match(/#(?:together\/|puzzle\/room-)([A-Za-z0-9]{20})$/)?.[1];

/** @private Moves on with the group a moment after someone picks the next puzzle. */
function followGroup() {
  const finished = game;
  if (!finished?.room || !follow_to || follow_to !== finished.room.next_room || moving || !$('finished_sheet').open || finished === following) return;
  following = finished;
  $('finished_text').textContent = 'Your group has a new puzzle. Taking you there\u2026';
  setTimeout(() => {
    following = null;
    if (game === finished && !moving && $('finished_sheet').open) playAgain(finished.difficulty);
  }, 2500);
}

/** @private Joins the game in the address after someone opens an invite. */
async function join() {
  $('join_button').disabled = true;
  $('join_message').textContent = 'Joining\u2026';
  try {
    $('join_message').textContent = await enterRoom(linkedRoom(location.hash)) ?? '';
  } catch (error) {
    console.warn('Together:', error.code ?? error.message);
    $('join_message').textContent = 'Couldn\u2019t join. Check your connection and try again.';
  }
  $('join_button').disabled = false;
}

// ----- Backup -----

/** @private */
const inGroupGame = () => Boolean(game?.room && !game.finished_at);

/** @private */
function drawBackup() {
  const account = settings.signed_in;
  $('backup_section').hidden = !cloud_ready;
  $('backup_note').textContent = account ? `Backed up to ${account}. Sign in on another phone to pick up where you left off.`
    : 'Sign in to save your progress, play the campaign and share puzzles. Without an account, only your current puzzle is kept.';
  if (account && refused) $('backup_note').textContent = `Signed in as ${account}, but your account isn\u2019t accepting saves right now. Your progress is safe on this phone. Reopen the app later to try again.`;
  $('backup_button').textContent = account ? 'Sign out' : 'Sign in with Google';
  // Signing out would give up the player's seat.
  $('backup_button').hidden = Boolean(account && inGroupGame());
  $('plan_note').hidden = !account;
}

/** @private */
async function toggleBackup() {
  try {
    if (settings.signed_in) {
      const on_level = Boolean(game?.level);
      await leaveAccount();
      if (on_level) location.hash = '';  // the campaign needs an account
    }
    else if (await signIn(inGroupGame())) {
      $('backup_note').textContent = 'You\u2019re signed in. Your backup starts when this puzzle ends.';
      $('backup_button').hidden = true;
      return;
    }
    drawBackup();
  } catch (error) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code)) return;
    console.warn('Backup:', error.code ?? error.message);
    $('backup_note').textContent = error.code === 'auth/popup-blocked' ? 'Your browser blocked the sign-in window. Allow pop-ups and try again.'
      : 'Sign-in didn\u2019t work. Check your connection and try again.';
  }
}

/** @private Redraws whatever is on screen after another phone's changes arrive. */
function redraw() {
  drawBackup();
  if (!game) {
    drawMap();
    return drawHome();
  }
  drawStrokes();
  drawWords();
  drawStatus();
}

// ----- Settings -----

/** @private */
function drawSettings() {
  $('match_directions').checked = !settings.directions;
  $('show_timer').checked = settings.show_timer;
  $('sounds').checked = settings.sounds;
  $('large_letters').checked = settings.large_letters;
  $('large_note').textContent = 'New Hard and Expert puzzles use a smaller grid, so every letter is bigger.';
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
  $('saves_note').textContent = settings.signed_in ? `${open_count} in progress and ${store.games.length - open_count} finished, saved to your account.`
    : 'Only your current puzzle is kept on this phone. Sign in to save them all.';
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
  if (location.hash === '#daily') return openInstead({ id: `daily-${today()}`, ...makeDaily(today()) });
  const packed = location.hash.match(/^#shared\/(.+)/)?.[1], shared = packed && unpackPuzzle(packed);
  if (shared) {
    // Your own puzzle, or one opened before: carry on with the copy that has the most found.
    store.refreshGames();
    const [known] = store.games.filter(saved => !saved.room && saved.letters === shared.letters && saved.cols === shared.cols)
      .sort((a, b) => foundCount(b) - foundCount(a));
    if (known) {
      // Played already, such as today's puzzle: compare times. Your own link has nothing to compare.
      const { rival } = shared, own = rival && known.finished_at && rival.seconds === known.seconds && rival.name === settings.player_name.trim();
      if (rival && !own) {
        known.rival = rival;
        store.saveGame(known);
      }
      return location.replace(`#puzzle/${known.id}`);
    }
    // Today's puzzle from a friend still counts as today's puzzle.
    if (shared.letters === makeDaily(today()).letters) return openInstead({ id: `daily-${today()}`, ...shared });
    let code = 0;
    for (const letter of packed) code = (Math.imul(code, 31) + letter.charCodeAt(0)) >>> 0;
    return openInstead({ id: `shared-${code.toString(36)}`, ...shared });
  }

  store.refreshGames();
  const room_id = linkedRoom(location.hash), id = location.hash.match(/^#puzzle\/(.+)/)?.[1];
  const day = id?.match(/^daily-(\d{4}-\d\d-\d\d)$/)?.[1];
  if (day && day <= today() && !store.games.some(saved => saved.id === id)) {
    if (!mayReplace(id)) return location.replace(`#puzzle/${store.games[0].id}`);
    addGame({ id, ...makeDaily(day) });
  }
  // A link to a game in progress here opens it. A finished one may have moved on, so ask the database.
  const saved_room = room_id && store.games.find(saved => saved.id === `room-${room_id}`);
  if (!id && saved_room && !saved_room.finished_at) return location.replace(`#puzzle/${saved_room.id}`);

  document.querySelectorAll('dialog[open]').forEach(sheet => sheet.close());
  stop_watching?.();
  stop_watching = notice = follow_to = null;
  $('play').classList.remove('waiting');
  if (game && !game.finished_at && store.games.some(saved => saved.id === game.id)) store.saveGame(game);
  game = store.games.find(saved => saved.id === id) ?? null;
  trace = first_cell = cursor = hint = turn = null;
  const on_map = location.hash === '#map';
  $('home').hidden = Boolean(game) || on_map;
  $('map').hidden = !on_map;
  $('play').hidden = !game;
  document.documentElement.classList.toggle('disney', isDisney(game));
  document.documentElement.classList.toggle('large_letters', settings.large_letters);
  applyLook();
  $('board').classList.remove('celebrating');
  scrollTo(0, 0);
  drawPens();
  $('theme_message').textContent = packed ? 'That puzzle link is incomplete. Ask for it again.' : '';
  if (!game) {
    finishSignIn();
    drawHome();
    drawMap();
    drawGroup();
    if (room_id && cloud_ready) $('join_sheet').showModal();
    else if (id?.startsWith('level-') && !settings.signed_in) askToSignIn('campaign', () => showScreen());
    else if (id) $('theme_message').textContent = 'That puzzle isn\u2019t saved on this phone. To send a puzzle, open it and use its share button.';
    else if (group) watchGroup();
    else if (location.hash.startsWith('#together')) $('theme_message').textContent = 'That invite can\u2019t be opened. Ask for the link again.';
    return;
  }
  if (game.room) group = null;
  $('play_pens').hidden = Boolean(game.players || game.room);
  $('room_bar').hidden = !game.room;
  $('share_button').ariaLabel = game.room ? 'Invite a friend' : 'Share this puzzle';
  // In a race on separate phones, only you would see the hint.
  $('hint_button').hidden = game.room?.mode === 'race';
  $('race_bar').hidden = !game.players;
  $('play_name').textContent = game.level ? `${game.level}. ${game.title}` : game.title;
  $('hint_button').disabled = Boolean(game.finished_at);
  $('announce').textContent = game.note;
  drawBoard();
  drawWords();
  drawStatus();
  if (!inGroupGame()) finishSignIn();
  if (game.rival && !game.room && !game.seconds && !foundCount(game)) offerChallenge();
  if (game.room) {
    drawRoomSheet();
    watchGame();
  }
}

// ----- Start up -----

$('theme_input').placeholder = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)];
$('theme_input').oninput = event => { setThemeText(event.target.value); drawSuggestions(); $('theme_message').textContent = ''; };
$('theme_input').onscroll = event => { $('theme_marker').scrollLeft = event.target.scrollLeft; };
$('theme_form').onsubmit = event => { event.preventDefault(); document.activeElement.blur(); startTyped(); };
$('hint_button').onclick = giveHint;
$('invite_friends_button').onclick = startTyped;
$('share_sign_in').onclick = signInFromSheet;
$('share_cancel').onclick = () => $('share_sheet').close();
$('share_sheet').onclose = () => { after_sign_in = null; };
$('guest_sign_in').onclick = () => askToSignIn('save');
$('campaign_button').onclick = () => startLevel(nextLevel().number);
$('invite_button').onclick = event => sharePuzzle(event.currentTarget);
$('begin_button').onclick = begin;
$('leave_button').onclick = $('join_cancel').onclick = () => { location.hash = ''; };
$('room_sheet').oncancel = event => { if (game?.room.mode === 'race' && !game.room.started_at) event.preventDefault(); };
$('join_sheet').oncancel = event => event.preventDefault();
$('join_form').onsubmit = event => { event.preventDefault(); join(); };
document.querySelectorAll('.player_name').forEach(input => {
  input.oninput = () => { settings.player_name = input.value.trim(); store.saveSettings(); drawNames(); };
});
$('backup_button').onclick = toggleBackup;
$('share_button').onclick = event => sharePuzzle(event.currentTarget);
$('finished_share_button').onclick = event => canSendResult() ? sendResult() : sharePuzzle(event.currentTarget);
$('challenge_button').onclick = () => $('challenge_sheet').close();
$('challenge_sheet').onclose = () => $('play').classList.remove('waiting');
$('again_button').onclick = () => playAgain(game.difficulty);
$('harder_button').onclick = () => {
  const levels = Object.keys(DIFFICULTIES);
  playAgain(levels[levels.indexOf(game.difficulty) + 1]);
};
$('home_button').onclick = () => {
  if (game.room) {
    // Stay with the same friends: whatever is picked next, they come along.
    group = game.room;
    if (group.is_host) Object.assign(settings, { players: 'together', together_mode: group.mode });
    store.saveSettings();
  }
  location.hash = '';
};
$('group_leave').onclick = leaveGroup;
$('group_join').onclick = () => joinNext(group, $('group_text'));
$('link_input').oninput = event => {
  const id = linkedRoom(event.target.value.trim());
  if (!id) return;
  event.target.value = '';
  location.hash = `together/${id}`;
};

$('match_directions').onchange = event => {
  settings.directions = event.target.checked ? null : [...activeDirections()];
  store.saveSettings();
  drawSettings();
};
$('show_timer').onchange = event => {
  settings.show_timer = event.target.checked;
  store.saveSettings();
  if (game) drawStatus();
};
$('large_letters').onchange = event => {
  settings.large_letters = event.target.checked;
  store.saveSettings();
  document.documentElement.classList.toggle('large_letters', settings.large_letters);
};
$('sounds').onchange = event => { settings.sounds = event.target.checked; store.saveSettings(); wakeSound(); };
$('download_button').onclick = downloadAll;
$('delete_button').onclick = () => {
  if (!confirm(settings.signed_in ? 'Delete every saved puzzle from your account, on all your phones? Finished levels stay finished. This can\u2019t be undone.' : 'Delete your current puzzle? This can\u2019t be undone.')) return;
  store.deleteAllGames();
  drawHome();
  drawSettings();
};

document.querySelectorAll('[data-open]').forEach(button => { button.onclick = openSettings; });

/** @private On the puzzle page, only what matters while playing. */
function openSettings() {
  $('settings_sheet').classList.toggle('in_play', Boolean(game));
  drawSettings();
  drawBackup();
  $('settings_sheet').showModal();
  if (cloud_ready && !settings.signed_in) prepareSignIn().catch(() => {});
  $('plan_note').textContent = '';
  if (settings.signed_in) {
    allowance().then(({ plan, used, limit }) => {
      const name = { free: 'Free', plus: 'Plus', pro: 'Pro' }[plan] ?? 'Free';
      $('plan_note').textContent = `${name} account: ${used} ${limit === Infinity ? 'puzzles' : `of ${limit}`} shared today.`;
    }).catch(() => {});
  }
}
document.querySelector('[data-close]').onclick = () => $('settings_sheet').close();
$('settings_sheet').onclick = event => { if (event.target === $('settings_sheet') && event.offsetY < 0) $('settings_sheet').close(); };

setInterval(() => {
  if (!game || game.finished_at || document.hidden) return;
  if (!game.room) game.seconds += $('settings_sheet').open || $('challenge_sheet').open ? 0 : 1;  // neither is playing
  else if (game.room.mode === 'race' && game.room.started_at) game.seconds = Math.max(0, Math.round((Date.now() - game.room.started_at) / 1000));
  drawStatus();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    store.refreshGames();
    if (game) redraw();
    else drawHome();  // the day may have changed
  }
  if (document.hidden && game && !game.finished_at) store.saveGame(game);
});

// Capture phase, so sound is awake before the tap it belongs to is handled.
addEventListener('pointerup', wakeSound, true);
addEventListener('click', wakeSound, true);

listenToBoard();
applyLook();
if (settings.players === 'together' && !cloud_ready) settings.players = 1;
showScreen();
addEventListener('hashchange', showScreen);
addEventListener('storage', event => {
  // Another tab saved a puzzle.
  if (event.key === 'word_search_campaign_settings') store.refreshSettings();
  else if (event.key !== 'word_search_campaign_games') return;
  store.refreshGames();
  redraw();
});
if (settings.downloaded_data === DATA) Object.assign($('download_button'), { textContent: 'All themes downloaded', disabled: true });
navigator.serviceWorker?.register('sw.js');
startBackup(redraw);
