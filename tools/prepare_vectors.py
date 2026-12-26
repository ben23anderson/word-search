"""Turns the Numberbatch download into T.txt and V.npy for build_themes.py.

Usage: python3 tools/prepare_vectors.py SOURCE_DIR   (holds nb.txt.gz)
"""
import gzip, sys
import numpy as np

SRC = sys.argv[1]
terms = []
with gzip.open(f'{SRC}/nb.txt.gz', 'rt', encoding='utf8') as f:
    count, size = map(int, next(f).split())
    vectors = np.zeros((count, size), np.float32)
    for i, line in enumerate(f):
        term, _, numbers = line.partition(' ')
        terms.append(term)
        vectors[i] = np.array(numbers.split(), np.float32)
vectors /= np.linalg.norm(vectors, axis=1, keepdims=True) + 1e-9  # unit length, so a dot product is a cosine
np.save(f'{SRC}/V.npy', vectors)
open(f'{SRC}/T.txt', 'w', encoding='utf8').write('\n'.join(terms))
