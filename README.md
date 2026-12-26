# Word Search

Type any theme and get a word search about it. Built for iPhone, played in the browser.
Without an account you can start as many puzzles as you like, on any theme, and play them with friends. A free Google account saves progress and opens the campaign.

- **Campaign.** 48 levels in eight sections, easy to expert, listed in `js/levels.js`.
- **Any theme.** 208,000 themes and 11.9 million word-to-theme tags. Unknown phrases are blended from the parts it knows, and small typos are fixed. A comma-separated list ("Maya, Theo, Grandma") becomes its own puzzle, on a bigger grid if the names need it.
- **Themes to pick from.** 219 hand-picked lists in ten groups, in `js/categories.js`. Add a line there to add one. Disney puzzles have their own red, yellow and black look.
- **Your highlighter.** Six pens plus any custom color. Switch mid-puzzle; each word keeps the color that found it.
- **Two-step hints.** The first tap shades the quarter where a word starts; the second circles its first letter.
- **Daily puzzle.** The date picks the theme and the grid, so everyone gets the same one. Finishing on the day builds a streak.
- **Two-player race.** One phone, two colors: tap your color to claim a word, then mark it.
- **Playing together.** Up to six phones on one puzzle, as a team or a race. The first to mark a word keeps it.
- **Sharing.** Send a link to a puzzle, even halfway through. Nobody needs an account, and only whoever shared it picks the next one. Shared puzzles last 24 hours; each phone keeps its own copy.
- **Accounts.** Levels, puzzles, streak and best times are saved to the account, with a copy on the phone for playing offline. Without one, puzzles in progress stay on the phone.
- **Results.** Send a finished puzzle's result without giving words away, with a link that challenges a friend to beat your time. The puzzle travels in the link, so it doesn't use a daily share.
- **Larger letters.** A setting that keeps Hard and Expert to ten columns.
- **Best times** per difficulty, for full puzzles finished alone without hints.
- **Four difficulties**, and a direction picker to override which ways words run.
- **Saves.** Unfinished puzzles stay until deleted, along with the last 60 finished ones.

## Run it

```sh
npm start    # http://localhost:8000
npm test
```

There is no build step. Any static host works, including GitHub Pages from the repository root.
On an iPhone, open the site in Safari, then Share > Add to Home Screen.

## Plans

A free account shares 5 puzzles a day, Plus 100, and Pro has no limit. For now, guests have no limit either. To change someone's plan, open the
Firebase console: Firestore > `accounts` > find the email > set `plan` to `plus` or `pro`. An account appears
there after its first share. `firestore.rules` enforces the limits.

## Firebase

Accounts and playing together need a Firebase project (the free plan is enough):

1. Create a **Firestore** database, and paste `firestore.rules` into its Rules tab.
2. Under Authentication, turn on **Anonymous** and **Google**, and add the site's address under Settings > Authorized domains.
3. Put the project's values in `js/firebase-config.js`. They are public by design; the rules protect the data.

Shared puzzles older than 24 hours are deleted by the app itself, whenever someone signed in opens it.
Firebase's own timed delete does the same job but needs a billing account.

The `users` and `rooms` collections are from before levels. `users` is read once per account to bring its
progress into `campaigns`, and `rooms` empties itself.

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
| `js/levels.js` | Campaign sections and levels |
| `js/store.js` | Saved settings and puzzles |
| `js/daily.js` | Daily puzzle and streak |
| `js/share.js` | Puzzle links |
| `js/sound.js` | Sounds |
| `js/cloud.js` | Connects to Firebase, only when needed |
| `js/together.js` | Shared puzzles: limits, seats, finds, clean up |
| `js/backup.js` | Google sign-in and sync |
| `js/firebase-config.js` | Which Firebase project to use |
| `firestore.rules` | Who may read and write what |
| `sw.js` | Offline support |
| `data/` | Theme index ([license](data/LICENSE.md)) |
| `tools/` | Rebuilds `data/` |
