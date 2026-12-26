"""Builds the theme index the app reads from data/.

For every theme (a word or phrase from ConceptNet) it ranks the best puzzle
words, blending two signals:
  1. meaning   - cosine similarity of ConceptNet Numberbatch vectors
  2. knowledge - ConceptNet links such as "beagle IsA dog"

Usage:
  pip install numpy wordfreq
  python3 tools/build_themes.py SOURCE_DIR OUT_DIR [--sample "dog,kitchen"]

SOURCE_DIR holds T.txt and V.npy (terms and unit vectors), en.tsv (English
ConceptNet links as relation, start, end, weight) and bad.txt (blocked words).
tools/README.md shows how to make them. --sample is a dry run: it prints the
words for those themes and writes nothing.
"""
import json, os, re, shutil, sys
from collections import Counter, defaultdict
from multiprocessing import Pool
import numpy as np
from wordfreq import zipf_frequency
from reviewed_words import REMOVED, SAFE

SRC, OUT = sys.argv[1], sys.argv[2]
SAMPLE = sys.argv[4].split(',') if len(sys.argv) > 4 else None
WORDS_PER_THEME = 60
SHARDS = 512
DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_'

# How much each kind of link says "this word belongs to that theme".
WORD_TO_THEME = {'IsA': .34, 'HasContext': .24, 'AtLocation': .30, 'PartOf': .26, 'UsedFor': .20,
                 'RelatedTo': .12, 'InstanceOf': .3, 'dbpedia/genre': .2, 'CapableOf': .1, 'DefinedAs': .1}
THEME_TO_WORD = {'HasA': .24, 'UsedFor': .16, 'RelatedTo': .12, 'CapableOf': .14, 'MadeOf': .2,
                 'HasSubevent': .14, 'HasPrerequisite': .12, 'Causes': .1, 'HasProperty': .08}

STOP = set('''a an the and or but if of at by for with about into through to from up down in out on off over
under again then once here there when where why how all any both each few more most other some such no nor not
only own same so than too very can will just should now i me my we our you your he him his she her it its they
them their what which who whom this that these those am is are was were be been being have has had having do
does did doing would could ought also may might must shall get got one two three thing things something
anything someone somebody person people etc really much many lot'''.split())

# ----- Load terms, links and blocked words -----
terms = open(f'{SRC}/T.txt', encoding='utf8').read().split('\n')
vectors = np.load(f'{SRC}/V.npy', mmap_mode='r')
index = {t: i for i, t in enumerate(terms)}
blocked = {w.strip().lower().replace(' ', '_') for w in open(f'{SRC}/bad.txt')}
blocked |= set('''nazi hitler rapist molest molester pedophile incest whore slut hooker prostitute prostitution
brothel genital genitalia penis vagina erection orgasm masturbation intercourse foreplay fetish suicide
genocide holocaust terrorist lynching heroin meth cocaine porn erotic erotica stripper condom semen sperm
scrotum testicle anus rectum bastard damn piss pissed crap crappy arse asshole dumbass jackass negro
retard retarded cripple tranny dyke homo gook spic kike chink wetback paki coon darkie slave slavery
rape raped corpse murder murderer decapitate behead dildo libido horny copulation copulate coitus feces turd
fart farting bloody bugger wanker tosser twat prick dickhead bollocks bitch bitchy breast breasts boob boobs
nipple buttocks sexual sexy sexuality sex sexual_intercourse nude naked nudity shit cunnilingus transvestite pansy'''.split())

kinds, links = defaultdict(Counter), Counter()  # parts of speech (n, v, a, r) and how connected each term is
people = set()  # first and last names, which drift into unrelated themes ("Candice" in candy)
w2t, t2w, forms = defaultdict(dict), defaultdict(dict), {}
real_phrases = set()  # phrases WordNet or Wikipedia recognizes; crowd-typed ones like "wear sweater" are not
for line in open(f'{SRC}/en.tsv', encoding='utf8'):
    rel, a, b, _ = line.split('\t')
    for node in (a, b):
        parts = node.split('/')
        if '/wn/' in node or '/wp/' in node:
            real_phrases.add(parts[3])
        kinds[parts[3]][parts[4] if len(parts) > 4 else 'plain'] += 1
        if rel[3:] not in ('FormOf', 'DerivedFrom', 'EtymologicallyRelatedTo'):
            links[parts[3]] += 1
    rel, a, b = rel[3:], a.split('/')[3], b.split('/')[3]
    if rel == 'HasContext' and b in ('vulgar', 'offensive', 'ethnic_slur', 'ethnic_slurs', 'slur', 'pornography', 'bdsm', 'sexuality', 'derogatory'):
        if zipf_frequency(a.replace('_', ' '), 'en') < 3.6 and a not in SAFE:
            blocked.add(a)
    if b in ('given_name', 'male_given_name', 'female_given_name', 'surname') and rel in ('RelatedTo', 'IsA', 'HasContext', 'Synonym'):
        people.add(a)
    if rel == 'FormOf':
        forms[a] = b
    ia, ib = index.get(a), index.get(b)
    if ia is None or ib is None or ia == ib:
        continue
    if rel in WORD_TO_THEME:
        w2t[ib][ia] = max(w2t[ib].get(ia, 0), WORD_TO_THEME[rel])
    if rel in THEME_TO_WORD:
        t2w[ia][ib] = max(t2w[ia].get(ib, 0), THEME_TO_WORD[rel])

# ----- Pick the words that may appear in a grid, and the themes to index -----
def clean(term):
    return not any(p in blocked for p in term.split('_')) and term not in blocked

freq = {}
puzzle_ids, theme_ids = [], []
for i, t in enumerate(terms):
    parts = t.split('_')
    if not clean(t) or not re.fullmatch(r'[a-z0-9_]{2,30}', t):
        continue
    z = min(zipf_frequency(p, 'en') for p in parts)
    letters = t.replace('_', '')
    if len(parts) <= 3 and z >= (1.8 if len(parts) == 1 else 2.6) and t not in STOP and not all(p in STOP for p in parts):
        theme_ids.append(i)
    if not re.fullmatch(r'[a-z]{3,13}', letters) or len(parts) > 2 or any(p in STOP or len(p) < 3 for p in parts):
        continue
    if z < (2.5 if len(parts) == 1 else 3.2) or (len(parts) == 2 and len(letters) < 7):
        continue
    base = forms.get(t)
    if base in index and zipf_frequency(base, 'en') >= z - .3:
        continue
    if t in REMOVED:
        continue
    kind = kinds[t]
    if len(parts) == 2:
        # Well-connected phrases are ones people say; "boat bug" has 6 links, "polar bear" 29.
        if t not in real_phrases or links[t] < 12 or not kind['plain'] or kind['v'] > kind['n']:
            continue
    elif t not in real_phrases:
        # Words WordNet lists only as adverbs or fillers, scraps, and abbreviations.
        if len(t) < 4 or links[t] < 5 or kind['r'] or not kind['n'] + kind['a']:
            continue
    if not re.search('[aeiouy]', t):  # abbreviations such as "mlb"
        continue
    freq[i] = z if len(parts) == 1 else z - 1.2
    puzzle_ids.append(i)
puzzle_ids = np.array(puzzle_ids)
column = {int(i): c for c, i in enumerate(puzzle_ids)}
puzzle_vectors = np.array(vectors[puzzle_ids])
ease = np.array([min(freq[int(i)], 4.4) for i in puzzle_ids], np.float32) * .06
is_person = np.array([terms[i] in people and not kinds[terms[i]]['v'] and freq[int(i)] < 5 for i in puzzle_ids])
puzzle_words = [terms[i] for i in puzzle_ids]

# ----- Rank words for a block of themes -----
def stem(word):
    return re.sub(r'(ings?|ers?|ed|ies|es|s|y|e|ly|ness)$', '', word) if len(word) > 4 else word

def pick(theme, scores):
    """Takes the best words in order, skipping near-duplicates of the theme and each other."""
    theme_stems, chosen, seen = {stem(p) for p in theme.split('_')}, [], set()
    count = min(260, len(scores) - 1)
    best = np.argpartition(-scores, count)[:count]
    for c in best[np.argsort(-scores[best])]:
        if scores[c] < .48 or len(chosen) == WORDS_PER_THEME:
            break
        word = puzzle_words[c]
        stems = {stem(p) for p in word.split('_')}
        joined = word.replace('_', '')
        if stems & theme_stems or stems & seen or theme.replace('_', '') in joined:
            continue
        seen |= stems
        chosen.append(int(c))
    return chosen

def rank(block):
    scores = np.array(vectors[block]) @ puzzle_vectors.T + ease
    out = []
    for row, i in zip(scores, block):
        if terms[i] not in people:
            row[is_person] -= .12
        for links in (w2t.get(i, {}), t2w.get(i, {})):
            for word, bonus in links.items():
                if word in column:
                    row[column[word]] += bonus
        out.append((terms[i], pick(terms[i], row)))
    return out

def shard_of(theme):
    # Same hash as shardOf() in js/themes.js.
    h = 0
    for ch in theme:
        h = (h * 31 + ord(ch)) & 0xffffffff
    return h % SHARDS

def code(n):
    return DIGITS[n >> 12] + DIGITS[n >> 6 & 63] + DIGITS[n & 63]

if __name__ == '__main__':
    if '--words' in sys.argv:
        sys.exit(print('\n'.join(puzzle_words)))
    print(f'{len(puzzle_ids):,} puzzle words, {len(theme_ids):,} candidate themes, {len(blocked):,} blocked')
    if SAMPLE:
        for theme, words in rank([index[s] for s in SAMPLE if s in index]):
            print(f'\n{theme} ({len(words)}): ' + ', '.join(puzzle_words[c] for c in words))
        sys.exit()

    blocks = [theme_ids[i:i + 256] for i in range(0, len(theme_ids), 256)]
    shards, tags, used = [{} for _ in range(SHARDS)], 0, set()
    with Pool(os.cpu_count()) as pool:
        for result in pool.imap_unordered(rank, blocks):
            for theme, words in result:
                if len(words) >= 8:
                    shards[shard_of(theme)][theme.replace('_', ' ')] = ''.join(map(code, words))
                    tags += len(words)
                    used.update(words)

    # ----- Write files -----
    shutil.rmtree(f'{OUT}/themes', ignore_errors=True)
    os.makedirs(f'{OUT}/themes')
    for n, shard in enumerate(shards):
        json.dump(shard, open(f'{OUT}/themes/{n}.json', 'w'), separators=(',', ':'), sort_keys=True)
    # One "word<tab>familiarity" per line; the line number is the word's code.
    with open(f'{OUT}/words.txt', 'w') as f:
        f.write('\n'.join(f"{w.replace('_', ' ')}\t{round(freq[int(i)], 1)}" for w, i in zip(puzzle_words, puzzle_ids)))
    stats = {'themes': sum(map(len, shards)), 'words': len(used), 'tags': tags, 'shards': SHARDS}
    json.dump(stats, open(f'{OUT}/stats.json', 'w'))
    print(stats)
