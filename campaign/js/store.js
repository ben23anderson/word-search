// Saves settings and puzzles on this device with localStorage. Kept apart from
// the main app's saves, so this preview can't affect them.
const FINISHED_KEPT = 60;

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

// Start from the choices already made in the main app.
const { color, look, sounds, show_timer, player_name, signed_in } = read('word_search_settings', {});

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
  look: 'auto',
  best_times: {},  // seconds, by difficulty
  together_mode: 'team',
  player_name: '',
  signed_in: '',  // the account backing up this phone
  daily_done: [],  // days finished on the day itself, for the streak
  recent_themes: [],
  levels_done: {},  // seconds taken, by level number
  ...JSON.parse(JSON.stringify({ color, look, sounds, show_timer, player_name, signed_in })),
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

let stored = true;  // false when the phone refuses to store anything

/** @private Stores the list, newest first, keeping every unfinished puzzle and the latest finished ones. */
function keepGames(list) {
  let finished = 0;
  games = list.sort((a, b) => b.updated_at - a.updated_at).filter(game => !game.finished_at || ++finished <= FINISHED_KEPT);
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
