// Hand-picked themes for the home page. One theme per line: "Name: words".
// Add a line and it appears in the app; nothing else needs to change.
const LISTS = {
  'Animals & nature': `
Dogs: beagle, poodle, corgi, collie, boxer, husky, terrier, bulldog, dachshund, dalmatian, spaniel, retriever, pug, greyhound, chihuahua, leash, puppy, fetch, kennel, whiskers, bark, treat, paws, collar, akita, mastiff, labrador, shepherd, wag, bone
Cats: tabby, siamese, persian, calico, kitten, whiskers, purr, meow, claws, catnip, bengal, sphynx, tomcat, pounce, yarn, litter, paws, tail, nap, tuxedo, ragdoll, manx, feline, mouser, hiss, scratch, groom, burmese
Ocean life: dolphin, octopus, jellyfish, seahorse, starfish, coral, lobster, whale, shark, squid, turtle, clam, oyster, urchin, anemone, stingray, barracuda, plankton, manatee, walrus, narwhal, marlin, shrimp, crab, kelp, tuna, orca, eel, mussel, reef
Birds: robin, eagle, sparrow, cardinal, falcon, heron, pelican, penguin, parrot, flamingo, hummingbird, woodpecker, owl, raven, magpie, finch, swan, goose, osprey, toucan, puffin, ostrich, warbler, bluebird, canary, stork, hawk, peacock, kingfisher, quail
Safari: elephant, giraffe, zebra, lion, leopard, cheetah, rhino, hippo, hyena, warthog, gazelle, buffalo, ostrich, meerkat, baboon, savanna, impala, jackal, crocodile, wildebeest, vulture, antelope, acacia, watering hole, jeep, binoculars, guide, herd
Garden: tulip, daisy, shovel, compost, trellis, rose, mulch, sunflower, watering can, lavender, seedling, hose, butterfly, ladybug, peony, marigold, fence, bloom, petal, orchid, rake, trowel, soil, basil, tomato, hydrangea, greenhouse, bulb, pollen, bee
Forest: maple, birch, mushroom, squirrel, fern, moss, acorn, cedar, deer, stream, trail, owl, pine cone, willow, badger, fox, spruce, canopy, log, bark, chipmunk, lichen, hemlock, hollow, clearing, timber, bramble, redwood, bear, thicket
Dinosaurs: raptor, fossil, triceratops, jurassic, stegosaurus, extinct, claws, reptile, tyrannosaurus, cretaceous, triassic, pterodactyl, skeleton, amber, dig, herbivore, carnivore, horns, tail, eggs, nest, ankylosaurus, allosaurus, museum, footprint, scales, meteor, bones
Weather: thunder, lightning, blizzard, rainbow, hurricane, tornado, drizzle, sunshine, fog, frost, hail, breeze, cloud, humidity, forecast, storm, snowflake, icicle, sleet, monsoon, drought, barometer, radar, gust, heat wave, puddle, umbrella, mist, dew, cyclone
Rocks & gems: diamond, emerald, sapphire, ruby, opal, topaz, amethyst, garnet, pearl, jade, quartz, granite, marble, slate, obsidian, turquoise, crystal, geode, limestone, onyx, agate, basalt, amber, shale, sandstone, peridot, aquamarine, citrine`,

  'Food & drink': `
Breakfast: pancake, waffle, bacon, omelet, cereal, bagel, toast, coffee, syrup, muffin, sausage, oatmeal, yogurt, granola, juice, croissant, butter, jam, eggs, hash browns, biscuit, crepe, fruit, milk, honey, scone, grits, gravy
Fruit: apple, banana, cherry, mango, papaya, peach, pear, plum, grape, kiwi, lemon, lime, orange, pineapple, strawberry, blueberry, raspberry, watermelon, coconut, apricot, fig, guava, lychee, nectarine, pomegranate, cantaloupe, tangerine, cranberry
Vegetables: carrot, broccoli, spinach, celery, potato, onion, pepper, zucchini, cabbage, cauliflower, radish, turnip, asparagus, eggplant, lettuce, cucumber, pumpkin, kale, beet, squash, artichoke, leek, parsnip, okra, garlic, corn, peas, arugula
Desserts: brownie, cupcake, cheesecake, pudding, cookie, donut, sundae, fudge, eclair, macaron, tiramisu, pie, tart, gelato, truffle, sprinkles, frosting, caramel, churro, parfait, cobbler, custard, marshmallow, sorbet, cannoli, meringue, baklava, toffee
Pizza night: pepperoni, mushroom, cheese, crust, oven, slice, basil, olive, sauce, mozzarella, sausage, pineapple, garlic, onion, delivery, napkin, margherita, calzone, anchovy, oregano, dough, topping, ham, box, parmesan, pepper, tomato, party
Coffee shop: espresso, latte, mocha, cappuccino, barista, muffin, scone, sugar, cream, beans, roast, grinder, foam, mug, americano, decaf, macchiato, pastry, tip jar, caramel, vanilla, steam, filter, aroma, chai, biscotti, laptop, saucer
In the kitchen: spatula, whisk, blender, oven, skillet, ladle, colander, apron, toaster, kettle, grater, peeler, fridge, sink, pantry, rolling pin, cutting board, saucepan, timer, freezer, spoon, knife, bowl, tongs, mixer, stove, recipe, measuring cup
Candy: lollipop, gumdrop, caramel, licorice, taffy, jellybean, chocolate, peppermint, toffee, nougat, fudge, gummy bear, candy cane, butterscotch, bubblegum, truffle, marshmallow, cotton candy, jawbreaker, brittle, praline, sour, wrapper, sweet, mint, sugar`,

  'Holidays & seasons': `
Christmas: reindeer, stocking, ornament, mistletoe, santa, sleigh, present, elf, snowman, carol, wreath, candy cane, chimney, gingerbread, tinsel, angel, star, eggnog, ribbon, holly, garland, rudolph, cookies, tree, bells, nutcracker, poinsettia, workshop
Halloween: pumpkin, ghost, witch, costume, candy, skeleton, vampire, zombie, bat, spider, cobweb, monster, haunted, broomstick, cauldron, mummy, lantern, mask, black cat, werewolf, graveyard, spooky, trick, treat, scarecrow, potion, goblin, midnight
Thanksgiving: turkey, gravy, stuffing, harvest, pilgrim, cranberry, family, pumpkin pie, grateful, feast, potatoes, cornucopia, parade, football, november, casserole, leftovers, thankful, corn, autumn, acorn, wishbone, rolls, yams, tradition, gather
Easter: bunny, basket, eggs, chocolate, lily, spring, chick, jellybean, bonnet, parade, lamb, hunt, sunday, tulip, grass, candy, dye, daffodil, rabbit, carrot, pastel, hidden, marshmallow, bloom, brunch, sunrise
Valentine's Day: heart, cupid, roses, chocolate, romance, sweetheart, arrow, love, card, candy, kiss, dinner, flowers, hug, valentine, darling, ribbon, february, letter, adore, red, pink, poem, candle, teddy bear, bouquet, admirer, crush
Mother's Day: flowers, brunch, card, love, hug, breakfast, bouquet, family, gift, children, necklace, perfume, tulips, thankful, spa, candle, tea, grandma, photo, chocolate, memories, garden, kiss, sunday, gentle, caring, poem
Father's Day: grill, necktie, fishing, tools, golf, hammer, family, card, barbecue, hug, hero, baseball, garage, jokes, wallet, socks, toolbox, camping, grandpa, steak, hammock, lawn mower, coffee, gift, nap, sunday, watch, remote
Birthday party: cake, candles, balloon, present, wish, streamers, party hat, ice cream, games, friends, invitation, confetti, ribbon, surprise, frosting, card, clown, pinata, music, singing, cupcake, goody bag, sprinkles, dancing, wrapping, bow
New Year: midnight, fireworks, countdown, confetti, resolution, champagne, toast, party, january, calendar, kiss, ball drop, sparkler, cheers, celebrate, clock, december, balloon, parade, music, hope, goals, friends, streamers, tradition, fresh start
Spring: blossom, rain, tulip, robin, umbrella, garden, bloom, puddle, butterfly, nest, daffodil, april, sprout, seeds, rainbow, bee, picnic, kite, chick, lamb, breeze, sunshine, showers, ladybug, thaw, bud, pollen, green
Summer: beach, sunshine, swimming, popsicle, vacation, barbecue, sandals, lemonade, sunscreen, camping, fireflies, watermelon, pool, hammock, ice cream, picnic, surfing, sunglasses, sprinkler, sandcastle, heat, july, road trip, baseball, fireworks, flip flops, tan, shorts
Autumn: leaves, pumpkin, sweater, harvest, acorn, cider, hayride, scarecrow, rake, apple, maple, october, bonfire, corn maze, orchard, scarf, football, crisp, squirrel, golden, cinnamon, foliage, flannel, chestnut, migration, wheat, amber, cozy
Winter: snowflake, mittens, sledding, icicle, scarf, skating, blizzard, cocoa, fireplace, snowman, frost, january, boots, shovel, skiing, igloo, parka, penguin, hockey, blanket, snowball, freeze, earmuffs, soup, frozen, slush, solstice, glacier`,

  'Places & travel': `
Outer space: planet, comet, galaxy, astronaut, rocket, telescope, saturn, jupiter, mercury, venus, mars, neptune, uranus, asteroid, nebula, orbit, satellite, eclipse, gravity, meteor, lunar, cosmos, crater, supernova, shuttle, black hole, solar, milky way, constellation, alien
At the beach: sandcastle, seashell, towel, umbrella, wave, surfboard, sunscreen, seagull, pier, bucket, shovel, tide, dune, lifeguard, boardwalk, cooler, flip flops, sunglasses, snorkel, crab, driftwood, swimsuit, breeze, volleyball, lighthouse, sand, shore, kite
Camping: tent, campfire, marshmallow, lantern, backpack, sleeping bag, canoe, hiking, compass, trail, firewood, flashlight, cooler, stars, cabin, fishing, map, forest, hammock, bug spray, smores, ranger, lake, boots, matches, kayak, canteen, wilderness
World cities: london, paris, tokyo, rome, cairo, sydney, madrid, berlin, moscow, toronto, dublin, lisbon, vienna, prague, athens, seoul, beijing, mumbai, bangkok, istanbul, havana, lima, oslo, stockholm, amsterdam, chicago, new york, singapore, nairobi, venice
Countries: france, brazil, japan, canada, egypt, mexico, italy, spain, greece, india, china, kenya, peru, norway, sweden, ireland, germany, australia, thailand, morocco, iceland, portugal, argentina, vietnam, poland, turkey, jamaica, finland, chile, nepal
United States: texas, florida, ohio, utah, maine, alaska, hawaii, oregon, nevada, georgia, kansas, iowa, idaho, vermont, montana, virginia, colorado, arizona, michigan, illinois, delaware, wyoming, nebraska, tennessee, oklahoma, louisiana, alabama, new york, minnesota, indiana
Road trip: highway, map, snacks, playlist, motel, gas station, suitcase, detour, radio, sunset, souvenir, diner, scenic, camera, postcard, traffic, windows, rest stop, landmark, bridge, billboard, convertible, compass, adventure, miles, exit, luggage, journey
Theme park: roller coaster, carousel, ferris wheel, popcorn, ticket, parade, fireworks, mascot, cotton candy, balloon, castle, souvenir, churro, bumper cars, log flume, line, map, thrill, turnstile, photo, monorail, haunted house, arcade, train, lemonade, magic, laughter, show
On the farm: tractor, barn, cow, pig, rooster, hay, chicken, goat, sheep, horse, silo, pasture, plow, fence, harvest, corn, wheat, farmer, windmill, duck, stable, eggs, milk, scarecrow, turkey, donkey, orchard, saddle, field, bale`,

  'Stories & fun': `
Fairy tales: princess, castle, dragon, wizard, fairy, knight, unicorn, giant, witch, prince, magic, troll, goblin, slipper, beanstalk, spell, kingdom, mermaid, wand, crown, forest, wolf, tower, frog, enchanted, dwarf, curse, spindle, gingerbread, carriage
Pirates: treasure, parrot, captain, ship, anchor, sword, map, island, cannon, eyepatch, jolly roger, plank, compass, gold, chest, sail, crew, rum, mutiny, plunder, cutlass, buccaneer, spyglass, doubloon, matey, cove, storm, voyage, hook, kraken
Superheroes: cape, mask, villain, sidekick, powers, rescue, justice, shield, secret, identity, strength, flight, gadget, comic, hero, lair, disguise, laser, invisible, courage, mutant, costume, city, battle, origin, team, speed, legend
At the movies: popcorn, screen, actor, director, comedy, drama, trailer, ticket, sequel, camera, script, studio, premiere, scene, action, credits, western, animation, oscar, soundtrack, thriller, romance, producer, matinee, stunt, film, extra, red carpet
Music: guitar, piano, violin, drums, trumpet, flute, melody, rhythm, harmony, chorus, concert, saxophone, banjo, harp, cello, clarinet, tempo, singer, band, orchestra, ukulele, lyrics, chord, treble, bass, tambourine, trombone, note, song, choir
Games night: chess, checkers, dice, cards, puzzle, domino, trivia, charades, bingo, poker, pawn, spinner, token, score, winner, snacks, timer, teams, board, rules, turn, shuffle, strategy, bluff, laughter, rematch, jigsaw, backgammon
Mythology: zeus, athena, apollo, hercules, medusa, poseidon, hermes, pegasus, minotaur, cyclops, titan, odin, thor, loki, phoenix, oracle, olympus, centaur, siren, hades, aphrodite, artemis, sphinx, pandora, valhalla, trident, labyrinth, nymph
Circus: clown, acrobat, juggler, trapeze, popcorn, tent, ringmaster, unicycle, tightrope, balloon, magician, peanuts, stilts, cannon, lion tamer, parade, costume, cotton candy, spotlight, big top, tumbler, audience, applause, wagon, hoop, calliope, ticket, seal`,

  'Sports & hobbies': `
Baseball: pitcher, catcher, glove, home run, inning, umpire, strike, dugout, bases, outfield, shortstop, bat, bunt, mound, diamond, slider, curveball, peanuts, cap, helmet, stadium, double play, foul, walk, hot dog, single, triple, coach, bullpen, slugger
Football: touchdown, quarterback, helmet, field goal, tackle, fumble, punt, referee, kickoff, huddle, blitz, end zone, receiver, linebacker, center, guard, stadium, coach, halftime, safety, playbook, tailgate, jersey, scrimmage, pass, sack, penalty, rally
Soccer: goal, striker, penalty, corner, keeper, midfield, dribble, header, referee, whistle, red card, offside, cleats, net, pass, defender, tackle, stadium, world cup, captain, free kick, volley, winger, pitch, jersey, throw in, fans, trophy
Olympics: medal, torch, gymnast, swimming, sprint, archery, fencing, javelin, relay, podium, anthem, hurdles, rowing, wrestling, diving, champion, marathon, judge, skating, luge, bobsled, discus, pole vault, stadium, gold, silver, bronze, rings, flag, record
Sewing & yarn: needle, thread, button, fabric, knitting, crochet, yarn, quilt, thimble, pattern, scissors, zipper, bobbin, stitch, hem, pin cushion, embroidery, lace, wool, seam, patch, velvet, cotton, ribbon, denim, felt, tailor, loom
Art studio: canvas, easel, brush, palette, watercolor, sketch, sculpture, clay, charcoal, portrait, mural, pastel, gallery, frame, ink, pottery, collage, crayon, landscape, marker, paint, eraser, artist, model, glaze, texture, shading, abstract`,

  'Everyday life': `
At school: teacher, pencil, eraser, notebook, backpack, recess, homework, library, chalkboard, locker, desk, science, history, ruler, crayon, principal, bus, lunch, spelling, reading, math, classroom, glue, scissors, globe, student, quiz, diploma, calculator, bell
Around the house: sofa, lamp, pillow, curtain, carpet, bookshelf, mirror, staircase, window, blanket, attic, basement, closet, dresser, doorbell, fireplace, chimney, garage, hallway, bathtub, clock, vase, table, rug, porch, faucet, laundry, broom
Jobs: teacher, doctor, plumber, pilot, nurse, chef, lawyer, farmer, engineer, baker, electrician, carpenter, dentist, mechanic, firefighter, artist, librarian, scientist, barber, cashier, architect, journalist, janitor, tailor, florist, waiter, judge, writer
Science lab: beaker, microscope, atom, molecule, experiment, hypothesis, magnet, electron, chemistry, biology, physics, gravity, neutron, proton, acid, theory, goggles, enzyme, laser, element, energy, cell, bacteria, test tube, carbon, oxygen, reaction, volt
Cars: engine, wheel, brake, clutch, bumper, headlight, steering, sedan, convertible, truck, muffler, windshield, seatbelt, trunk, dashboard, mirror, piston, radiator, coupe, hybrid, gearbox, tire, exhaust, battery, horn, garage, turbo, racing
Colors: crimson, turquoise, lavender, maroon, indigo, violet, scarlet, magenta, teal, coral, emerald, amber, ivory, charcoal, burgundy, beige, navy, olive, peach, salmon, silver, golden, purple, yellow, orange, cyan, mustard, periwinkle, mauve, copper
Kindness: gentle, caring, generous, helpful, patient, thankful, friend, smile, sharing, honest, warmth, listen, respect, support, hug, compassion, loyal, thoughtful, welcome, encourage, forgive, volunteer, gift, neighbor, cheer, comfort, love, trust`,
};

export const groups = Object.entries(LISTS).map(([name, text]) => ({
  name,
  themes: text.trim().split('\n').map(line => {
    const colon = line.indexOf(':');
    return { name: line.slice(0, colon), words: line.slice(colon + 1).split(',').map(word => word.trim()) };
  }),
}));

export const curated_themes = groups.flatMap(group => group.themes);
