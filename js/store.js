// Saves settings and puzzles on this device with localStorage.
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
  ...read('word_search_settings', {}),
};

export const saveSettings = () => write('word_search_settings', settings);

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
export let games = read('word_search_games', []);

/** @private Stores the list, newest first, keeping every unfinished puzzle and the latest finished ones. */
function keepGames(list) {
  let finished = 0;
  games = list.sort((a, b) => b.updated_at - a.updated_at).filter(game => !game.finished_at || ++finished <= FINISHED_KEPT);
  return write('word_search_games', games);
}

export function saveGame(game) {
  game.updated_at = Date.now();
  const saved = keepGames([game, ...games.filter(other => other.id !== game.id)]);
  tell({ game });
  return saved;
}

export function deleteGame(id) {
  keepGames(games.filter(game => game.id !== id));
  tell({ deleted: [id] });
}

export function deleteAllGames() {
  const deleted = games.map(game => game.id);
  keepGames([]);
  tell({ deleted });
}

/**
 * Merges puzzles from the backup. The newer copy wins, but words found on
 * either phone stay found. Returns puzzles whose copy here has more to send.
 */
export function receiveGames(incoming) {
  const to_send = [];
  let list = [...games];
  for (const theirs of incoming) {
    const mine = list.find(game => game.id === theirs.id);
    if (theirs.deleted) {
      if (mine && mine.updated_at <= theirs.updated_at) list = list.filter(game => game !== mine);
      else if (mine) to_send.push(mine);
      continue;
    }
    if (!mine) {
      list.push(theirs);
      continue;
    }
    if (mine.updated_at === theirs.updated_at) continue;
    const mine_newer = mine.updated_at > theirs.updated_at;
    const [newer, older] = mine_newer ? [mine, theirs] : [theirs, mine];
    const words = newer.words.map((word, i) => !word.found && older.words[i]?.found ? older.words[i] : word);
    const combined = words.some((word, i) => word !== newer.words[i]);
    const finished_at = newer.finished_at ?? older.finished_at ?? (words.every(word => word.found) ? Date.now() : undefined);
    // Changed in place, because the puzzle may be on screen.
    Object.assign(mine, newer, { words, seconds: Math.max(mine.seconds, theirs.seconds) }, finished_at && { finished_at });
    if (combined) mine.updated_at = Date.now();
    if (mine_newer || combined) to_send.push(mine);
  }
  keepGames(list);
  return to_send;
}

/** Merges best times and daily finishes. Returns true if this phone has something to add. */
export function receiveProgress({ best_times = {}, daily_done = [] }) {
  const days = [...new Set([...daily_done, ...settings.daily_done])].sort();
  const best = { ...best_times };
  for (const [level, seconds] of Object.entries(settings.best_times)) best[level] = Math.min(seconds, best[level] ?? Infinity);
  settings.daily_done = days;
  settings.best_times = best;
  saveSettings();
  return days.length > daily_done.length || Object.keys(best).some(level => best[level] !== best_times[level]);
}
