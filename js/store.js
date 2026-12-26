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
  daily_done: [],  // days finished on the day itself, for the streak
  recent_themes: [],
  ...read('word_search_settings', {}),
};

export const saveSettings = () => write('word_search_settings', settings);

// ----- Puzzles, newest first -----
export let games = read('word_search_games', []);

export function saveGame(game) {
  game.updated_at = Date.now();
  games = [game, ...games.filter(other => other.id !== game.id)];
  let finished = 0;
  games = games.filter(other => !other.finished_at || ++finished <= FINISHED_KEPT);
  return write('word_search_games', games);
}

export function deleteGame(id) {
  games = games.filter(game => game.id !== id);
  write('word_search_games', games);
}

export function deleteAllGames() {
  games = [];
  write('word_search_games', games);
}
