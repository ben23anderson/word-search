# Word Search

Type any theme and get a word search about it. Built for iPhone, played in the browser. No account needed.

- **Any theme.** 208,000 themes and 11.9 million word-to-theme tags. Unknown phrases are blended from the parts it knows, and small typos are fixed. A comma-separated list ("Maya, Theo, Grandma") becomes its own puzzle.
- **Categories.** Hand-picked lists in `js/categories.js`. Add a line there to add one.
- **Your highlighter.** Six pens plus any custom color. Switch mid-puzzle; each word keeps the color that found it.
- **Two-step hints.** The first tap shades the quarter where a word starts; the second circles its first letter.
- **Daily puzzle.** The date picks the theme and the grid, so everyone gets the same one. Finishing on the day builds a streak.
- **Two-player race.** One phone, two colors: tap your color to claim a word, then mark it.
- **Playing together.** Up to six phones on one puzzle, as a team or a race. The first to mark a word keeps it.
- **Backup.** Optional Google sign-in keeps puzzles, streak and best times in step across phones.
- **Sharing.** A link holds the whole puzzle. Nothing is uploaded.
- **Best times** per difficulty, for full puzzles finished alone without hints.
- **Four difficulties**, and a direction picker to override which ways words run.
- **Saves on the device.** Unfinished puzzles stay until deleted, along with the last 60 finished ones.

## Run it

```sh
npm start    # http://localhost:8000
npm test
```

There is no build step. Any static host works, including GitHub Pages from the repository root.
On an iPhone, open the site in Safari, then Share > Add to Home Screen.

## Campaign preview

`campaign/` is a trial version with levels and accounts, at its own address. It shares the puzzle code in
`js/`, but keeps its own saves and its own Firestore collections, so it can't affect the main app.

- **Without an account** only the current puzzle is kept. The campaign, streaks, best times, finished puzzles
  and sharing need a Google account. Progress is saved to the account, with a copy on the phone for playing offline.
- **Levels** are listed in `campaign/js/levels.js`: a section, then its themes and difficulties in order.
- **Sharing** needs a Google account, which may share 5 puzzles a day. Friends join as guests, and only the
  account that shared can pick the next puzzle. `firestore.rules` enforces all of this.
- **Plans** are set in the Firebase console: Firestore > `accounts` > find the email > change `plan` to
  `plus` (100 a day) or `pro` (no limit). An account appears there after its first share.

## Firebase

Playing together and backup need a Firebase project (the free plan is enough):

1. Create a **Firestore** database, and paste `firestore.rules` into its Rules tab.
2. Under Authentication, turn on **Anonymous** and **Google**, and add the site's address under Settings > Authorized domains.
3. Put the project's values in `js/firebase-config.js`. They are public by design; the rules protect the data.

To test without touching the real project, run `npm install`, then `npm run emulators` and open
`http://localhost:8000/?emulator`. `npm run test:rules` tries to break the rules.
`js/vendor/firebase.js` is built from the Firebase package with `npm run build:firebase`.

## Where things are

| File | Job |
| --- | --- |
| `js/app.js` | Screens, touch, settings |
| `js/grid.js` | Difficulty levels, word placement, letter fill |
| `js/themes.js` | Typed text to words |
| `js/categories.js` | Hand-picked themes |
| `js/store.js` | Saved settings and puzzles |
| `js/daily.js` | Daily puzzle and streak |
| `js/share.js` | Puzzle links |
| `js/sound.js` | Sounds |
| `js/cloud.js` | Connects to Firebase, only when needed |
| `js/together.js` | Games on several phones |
| `js/backup.js` | Google sign-in and sync |
| `js/firebase-config.js` | Which Firebase project to use |
| `firestore.rules` | Who may read and write what |
| `sw.js` | Offline support |
| `data/` | Theme index ([license](data/LICENSE.md)) |
| `tools/` | Rebuilds `data/` |
