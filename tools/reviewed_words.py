"""Decisions made by reading the word list by hand. Edit freely, then rebuild."""

# Innocent words the family filter would hide, because one slang sense is labeled crude.
SAFE = set('''aftercare anaconda ape apple atm baboon badger bagel baguette ballerina banana banshee barbarian barbie
bazooka big blackbird bloat bottom brainiac breeder brownie bubblegum buzzard cabbage cajun carrion chug clam clingy
cockroach coconut collar contraption coupling cracker crawfish crock cub digger disneyland dork dumpling dungeon eggplant
feeder flap flip floater floppy germ gnome gobble goofball goop gooseberry guinea hamburger handball headlight housemaid
hunchback jig jug juggernaut kebab khaki kimchi knob little maggot maroon maw melon muck mud munch mundane musk mutt nag
nerdy parachute pasty patchwork peddle piggy pinky playroom plough posh pouch puff queen rack sauerkraut scab scaly scrap
shocker showy shrek shrill slant slime slob slope snout sob sow spade spanner spawn squirt squish squishy starfish swine
switch sympathizer tang tart toaster top trot usher versatile wart weevil whine whiz yap zebra'''.split())

# Too grim, crude, or adult for a family puzzle.
UNFIT = '''agent orange, angel dust, bed wetting, birth canal, bowel movement, brain death, break wind, bunny girl, call girl,
car bomb, cerebral palsy, cervical smear, child abuse, child neglect, comfort woman, corpse, crude, date rape, dead body,
death camp, death penalty, deadly sin, designer drug, dirty bomb, drug abuse, drug addict, drug addiction, drug dealer,
electric chair, electric shock, ethnic group, exotic dancer, final solution, firing squad, french kiss, gas chamber, glory hole,
half blooded, half breed, hired gun, holding cell, human waste, jock itch, kill zone, lady killer, letter bomb, liver cancer,
liver disease, living death, lung cancer, making love, make love, marital status, mercy killing, mustard gas, nerve agent,
nerve gas, opium poppy, pipe bomb, prison camp, prostate gland, sanitary towel, self abuse, serial killer, sewer gas,
sixty nine, skin cancer, skin disease, skin flick, smear test, spanish fly, stag party, street drug, stretch mark, sugar daddy,
third reich, time bomb, trophy wife, urinary tract, venereal disease, wandering jew, war crime, young buck, defloration,
fetus, stillborn, unborn, embryo, abortion, homicide, massacre, torture, execution, hanging, noose, bomber, bombing, overdose,
marijuana, cannabis, opium, morphine, crack, junkie, addict, escort, brothel, concubine, harem, mistress, lust, seduction,
womb, uterus, ovary, menstrual, menstruation, discharge, enema, urine, urinate, urination, vomit, puke, diarrhea, pus,
lewd, seductive, sensual, hottie, badass, goddamn, dammit, gamergate, isis, hiv, aids, herpes, gonorrhea, syphilis, lynch'''

# Not really names of things: number words, verb phrases, and technical labels nobody would hunt for.
UNHELPFUL = '''seventy eight, seventy four, twenty five, twenty four, twenty nine, twenty seven, five hundred, eleven plus,
great hundred, long hundred, abc islands, around world, below belt, buy farm, buy food, chew fat, close hauled, custom made,
draw blank, draw line, face music, form class, form genus, given name, group action, hit bottle, hit home, hit sack, hog plum,
keep going, keep track, knee high, know nothing, large white, live forever, look alike, made man, make face, make grow,
make happy, make noise, make peace, make point, make sense, make way, making love, man child, male child, female child,
music genre, old lady, old woman, paint picture, pay cash, populated area, pull strings, raise hell, ready made, reptile family,
rope dope, round shape, shoot breeze, sister act, solid food, spill beans, straight man, strike chord, take advantage,
take apart, take bow, take care, take exception, take hold, take part, take place, take powder, take stand, take stock,
talk shop, touch nerve, touch type, turn tables, turn turtle, warm blooded, cold blooded, wear trousers, white man, wise man,
young man, young woman, brass family, breakfast food, clothing covering, cloth covering, floor covering, head covering,
body covering, outer garment, edible fruit, game equipment, sea animal, farm animal, literary work, medical man, eating place,
weight unit, unit cell, time unit, monetary unit, angular unit, language unit, political unit, plant product, animal product,
dairy product, optical device, storage device, military unit, army unit, special forces, next friend, power series,
species, genus, phrase, slang, thing, stuff, someone, something, somebody, etc, bom, fem, avi, dom, dominant, sub, chen,
jim crow, white trash, queen consort, first name, middle name, christian name, surname, family name, last name,
new london, run time, jane doe, john doe, john thomas, john smith, grace kelly, eternal sleep, little falls, twin falls,
johnson city, rock island, white island, blue peter, powder monkey, body english, sounding board, figured bass, reed stop,
computer user, company man, county seat, inner product, putting, haha'''

# Common filler that means nothing on its own.
FILLER = '''able, above, always, anyone, available, become, behind, believe, bit, due, else, enough, entire, even, every,
everyone, everything, following, former, forward, gonna, himself, however, include, involved, item, itself, last, let, like,
likely, listed, main, major, maybe, mean, member, minus, mom and, myself, near, need, next, nothing, ourselves, outside, own,
particular, per, please, possible, probably, provide, put, quite, rather, ready, really, reason, received, related, section,
seem, seven, several, similar, six, somewhat, sorry, such, system, take, tell, term, themselves, thus, toward, towards, try,
type, unless, upon, use, value, various, version, wait, want, well, whatever, whether, while, whole, whom, whose, worth, yes,
yourself, yet, else, etcetera, elsewhere, anyway, otherwise, therefore, although, because, either, neither, besides, instead,
across, along, among, around, toward, within, without, beyond, until, since, though, whereas, whichever, whoever'''


def listed(text):
    return {item.strip().replace(' ', '_') for item in text.replace('\n', ' ').split(',')}


REMOVED = listed(UNFIT) | listed(UNHELPFUL) | listed(FILLER)
