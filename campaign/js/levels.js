// The campaign: a trip that starts at home and ends among the stars.
// Each section has six levels, and each level its own theme. A theme is a name
// from js/categories.js, or one of the lists here.
import { curated_themes } from '../../js/categories.js';
import { DIFFICULTIES, makePuzzle } from '../../js/grid.js';
import { seededRandom } from '../../js/daily.js';

const EXTRA_THEMES = {
  'Night sky': 'moon, stars, comet, meteor, twilight, midnight, planet, eclipse, telescope, aurora, constellation, crescent, satellite, owl, darkness, dusk, galaxy, moonlight, venus, wishing star, dawn, lantern, horizon, shadow',
  'Rockets': 'launch pad, countdown, booster, engine, capsule, astronaut, orbit, fuel, blastoff, thruster, payload, parachute, cockpit, gravity, mission, helmet, liftoff, nozzle, docking, crew, flight, landing, shuttle, module',
  'Constellations': 'orion, gemini, leo, taurus, scorpius, draco, pegasus, cygnus, aquila, lyra, virgo, aries, pisces, cancer, libra, aquarius, andromeda, cassiopeia, perseus, hercules, phoenix, hydra, sagittarius, capricornus',
  'Moon landing': 'apollo, eagle, crater, footprint, flag, lunar, module, astronaut, houston, rover, dust, helmet, spacesuit, orbit, tranquility, armstrong, aldrin, collins, rocket, gravity, mission, television, splashdown, ladder',
};

const E = 'easy', M = 'medium', H = 'hard', X = 'expert';
export const sections = [
  { name: 'At home', levels: [['Breakfast', E], ['Cats', E], ['Around the house', E], ['Colors', E], ['Dogs', E], ['In the kitchen', E]] },
  { name: 'Out in the yard', levels: [['Garden', E], ['Birds', E], ['Birthday party', E], ['Weather', M], ['Spring', M], ['On the farm', M]] },
  { name: 'Around town', levels: [['Pizza night', M], ['At school', M], ['Coffee shop', M], ['Jobs', M], ['At the movies', M], ['Music', M]] },
  { name: 'On the road', levels: [['Road trip', M], ['Cars', M], ['Theme park', M], ['Circus', H], ['United States', H], ['World cities', H]] },
  { name: 'Into the wild', levels: [['Camping', H], ['Forest', H], ['Safari', H], ['Autumn', H], ['Rocks & gems', H], ['Winter', H]] },
  { name: 'By the sea', levels: [['At the beach', H], ['Summer', H], ['Fruit', H], ['Ocean life', X], ['Countries', X], ['Pirates', X]] },
  { name: 'Into the stories', levels: [['Fairy tales', X], ['Superheroes', X], ['Games night', X], ['Dinosaurs', X], ['Halloween', X], ['Mythology', X]] },
  { name: 'Among the stars', levels: [['Science lab', X], ['Night sky', X], ['Rockets', X], ['Constellations', X], ['Moon landing', X], ['Outer space', X]] },
];

// Every level in order, numbered from 1.
export const levels = sections.flatMap(section => section.levels.map(([theme, difficulty], i) => ({ section, theme, difficulty, place: i + 1 })))
  .map((level, i) => ({ number: i + 1, ...level }));

/** The first two levels run across only, so anyone can find their feet. */
const directionsFor = level => level.number <= 2 ? ['e'] : DIFFICULTIES[level.difficulty].directions;

/** Makes a level's puzzle. It is the same for everyone, every time. */
export function makeLevel(number) {
  const level = levels[number - 1];
  const words = EXTRA_THEMES[level.theme]?.split(', ') ?? curated_themes.find(theme => theme.name === level.theme).words;
  const puzzle = makePuzzle(words.map(text => ({ text })), level.difficulty, directionsFor(level), false, seededRandom(number * 7919));
  return { title: level.theme, difficulty: level.difficulty, level: number, ...puzzle };
}
