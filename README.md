# Word Search

Type any theme and get a word search about it. Built for iPhone, played in the browser, with no account and no server.

- **Any theme.** 208,000 themes and 11.9 million word-to-theme tags. Unknown phrases are blended from the parts it knows, and small typos are fixed. A comma-separated list ("Maya, Theo, Grandma") becomes its own puzzle.
- **Categories.** Hand-picked lists in `js/categories.js`. Add a line there to add one.
- **Your highlighter.** Six pens plus any custom color. Switch mid-puzzle; each word keeps the color that found it.
- **Two-step hints.** The first tap shades the quarter where a word starts; the second circles its first letter.
- **Daily puzzle.** The date picks the theme and the grid, so everyone gets the same one. Finishing on the day builds a streak.
- **Two-player race.** One phone, two colors: tap your color to claim a word, then mark it.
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
| `sw.js` | Offline support |
| `data/` | Theme index ([license](data/LICENSE.md)) |
| `tools/` | Rebuilds `data/` |
