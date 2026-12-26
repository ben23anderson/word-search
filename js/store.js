// Saves settings and puzzles on this device with localStorage. The names say
// "campaign" because levels arrived with them; renaming them would lose saves.
const FINISHED_KEPT = 60;
const ASIDE = 'word_search_campaign_aside';

/** @private */
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

/** @private Returns false if the phone refuses (private browsing, or full). */
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Saves from before levels and accounts. Read once, below, and never changed.
const earlier_settings = read('word_search_settings', {});

// ----- Settings: defaults first, so new settings need no migration -----
export const settings = {
  color: '#ffd93b',
  custom_colors: [],
  difficulty: 'medium',
  directions: null,  // null = follow the difficulty
  players: 1,
  color_two: '#6fd0ff',
  show_timer: true,
  sounds: true,
  large_letters: false,
  open_group: 'Disney',  // the theme list left open on the home page
  look: 'auto',
  best_times: {},  // seconds, by difficulty
  together_mode: 'team',
  player_name: '',
  signed_in: '',  // the account backing up this phone
  daily_done: [],  // days finished on the day itself, for the streak
  recent_themes: [],
  levels_done: {},  // seconds taken, by level number
  plan: '',  // 'free', 'plus' or 'pro' while signed in
  ...earlier_settings,
  ...read('word_search_campaign_settings', {}),
};

export const saveSettings = () => write('word_search_campaign_settings', settings);

// ----- Listeners: the backup follows changes through this -----
const listeners = [];
export const onChange = listener => listeners.push(listener);

/** @private */
const tell = change => listeners.forEach(listener => listener(change));

/** Saves a new best time or daily finish. */
export function saveProgress() {
  saveSettings();
  tell({ progress: true });
}

// ----- Puzzles, newest first -----
export let games = read('word_search_campaign_games', []);

/** @private Another tab may have signed in, so this looks at what is stored too. */
const isMember = () => Boolean(settings.signed_in || read('word_search_campaign_settings', {}).signed_in);

let stored = true;  // false when the phone refuses to store anything

/** @private Stores the list, newest first, keeping every unfinished puzzle and the latest finished ones. A guest keeps a finished one only until the next. */
function keepGames(list) {
  let finished = 0;
  games = list.sort((a, b) => b.updated_at - a.updated_at).filter(game => !game.finished_at || ++finished <= FINISHED_KEPT);
  if (!isMember()) games = games.filter((game, i) => !i || !game.finished_at);
  stored = write('word_search_campaign_games', games);
  return stored;
}

/**
 * @private
 * Brings another copy of a puzzle into this one. The newer copy wins, but words
 * found in either stay found. Changed in place, because the puzzle may be on
 * screen. Returns true if this copy now has more than the other.
 */
function combine(mine, theirs) {
  if (mine.updated_at === theirs.updated_at) return false;
  const mine_newer = mine.updated_at > theirs.updated_at;
  const [newer, older] = mine_newer ? [mine, theirs] : [theirs, mine];
  const words = newer.words.map((word, i) => !word.found && older.words[i]?.found ? older.words[i] : word);
  const combined = words.some((word, i) => word !== newer.words[i]);
  const finished_at = newer.finished_at ?? older.finished_at ?? (words.every(word => word.found) ? Date.now() : undefined);
  Object.assign(mine, newer, { words, seconds: Math.max(mine.seconds, theirs.seconds) }, finished_at && { finished_at });
  if (combined) mine.updated_at = Date.now();
  return mine_newer || combined;
}

/** Picks up settings changed in another tab. */
export const refreshSettings = () => Object.assign(settings, read('word_search_campaign_settings', {}));

/**
 * After signing out: keeps the current puzzle and sets everything else aside.
 * Without an owner, every puzzle in progress stays.
 * Nothing is deleted. It returns when the same person signs in, or for progress
 * made without an account (owner ''), when anyone does.
 */
export function becomeGuest(owner) {
  refreshGames();
  const open_games = games.filter(game => !game.finished_at && !game.level);
  const kept = owner ? open_games.slice(0, 1) : open_games;
  const { best_times, daily_done, levels_done } = settings;
  const others = games.filter(game => !kept.includes(game));
  if (others.length || daily_done.length || Object.keys({ ...best_times, ...levels_done }).length) {
    const aside = { owner, games: others, progress: { best_times, daily_done, levels_done } };
    if (!write(ASIDE, [...read(ASIDE, []), aside])) return;  // no room to set it aside, so leave it where it is
  }
  Object.assign(settings, { signed_in: '', plan: '', best_times: {}, daily_done: [], levels_done: {} });
  saveSettings();
  keepGames(kept);
}

/** After signing in: brings back what was set aside for this person. */
export function becomeMember(email) {
  settings.signed_in = email;
  saveSettings();
  const all = read(ASIDE, []), isTheirs = aside => !aside.owner || aside.owner === email;
  for (const { games: puzzles, progress } of all.filter(isTheirs)) {
    receiveGames(puzzles);
    receiveProgress(progress);
  }
  write(ASIDE, all.filter(aside => !isTheirs(aside)));
}

/** Whether progress is waiting here for someone to sign in. */
export const hasAside = () => read(ASIDE, []).length > 0;

/** Picks up what other tabs have saved. Without this, the last tab to save would erase their progress. */
export function refreshGames() {
  if (!stored) return;
  games = read('word_search_campaign_games', []).map(theirs => {
    const mine = games.find(game => game.id === theirs.id);
    if (mine) combine(mine, theirs);
    return mine ?? theirs;
  });
}

export function saveGame(game) {
  refreshGames();
  const other = games.find(item => item.id === game.id);
  if (other && other !== game) combine(game, other);
  game.updated_at = Date.now();
  const saved = keepGames([game, ...games.filter(item => item.id !== game.id)]);
  tell({ game });
  return saved;
}

export function deleteGame(id) {
  refreshGames();
  keepGames(games.filter(game => game.id !== id));
  tell({ deleted: [id] });
}

export function deleteAllGames() {
  refreshGames();
  const deleted = games.map(game => game.id);
  keepGames([]);
  tell({ deleted });
}

/** Merges puzzles from the backup. Returns those whose copy here has more to send. */
export function receiveGames(incoming) {
  refreshGames();
  const to_send = [];
  let list = [...games];
  for (const theirs of incoming) {
    const mine = list.find(game => game.id === theirs.id);
    if (theirs.deleted) {
      if (mine && mine.updated_at <= theirs.updated_at) list = list.filter(game => game !== mine);
      else if (mine) to_send.push(mine);
    } else if (!mine) {
      list.push(theirs);
    } else if (combine(mine, theirs)) {
      to_send.push(mine);
    }
  }
  keepGames(list);
  return to_send;
}

/** Merges best times and daily finishes. Returns true if this phone has something to add. */
export function receiveProgress({ best_times = {}, daily_done = [], levels_done = {} }) {
  const levels = { ...settings.levels_done, ...levels_done };
  const days = [...new Set([...daily_done, ...settings.daily_done])].sort();
  const best = { ...best_times };
  for (const [level, seconds] of Object.entries(settings.best_times)) best[level] = Math.min(seconds, best[level] ?? Infinity);
  settings.daily_done = days;
  settings.best_times = best;
  settings.levels_done = levels;
  saveSettings();
  return days.length > daily_done.length || Object.keys(levels).length > Object.keys(levels_done).length || Object.keys(best).some(level => best[level] !== best_times[level]);
}

/** @private Brings in puzzles and progress saved before levels and accounts, once. */
function bringEarlier() {
  const earlier = read('word_search_games', []), owner = earlier_settings.signed_in || '';
  const { best_times = {}, daily_done = [], levels_done = {} } = earlier_settings;
  if (isMember() && owner && owner !== settings.signed_in) {
    if (!write(ASIDE, [...read(ASIDE, []), { owner, games: earlier, progress: { best_times, daily_done, levels_done } }])) return;
  } else {
    // Stored whole, even for a guest: becomeGuest then sets aside what a guest can't keep.
    const known = new Set(games.map(game => game.id));
    const all = [...games, ...earlier.filter(game => !known.has(game.id))].sort((a, b) => b.updated_at - a.updated_at);
    if (!write('word_search_campaign_games', all)) return;
    games = all;
    receiveProgress({ best_times, daily_done, levels_done });
    if (!isMember()) becomeGuest(owner);
  }
  settings.brought_earlier = true;
  saveSettings();
}
if (!settings.brought_earlier && (read('word_search_settings', null) || read('word_search_games', null))) bringEarlier();

// Progress made here before accounts were needed.
if (!isMember() && (games.some((game, i) => game.level || (i && game.finished_at)) || settings.daily_done.length || Object.keys({ ...settings.best_times, ...settings.levels_done }).length)) becomeGuest('');
