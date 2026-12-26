# Rebuilding the theme data

You only need this to change how themes are ranked or filtered. The finished files are already in `data/`.

```sh
mkdir -p sources && cd sources
base=https://conceptnet.s3.amazonaws.com/downloads/2019
curl -fLo nb.txt.gz $base/numberbatch/numberbatch-en-19.08.txt.gz
curl -fLo cn.csv.gz $base/edges/conceptnet-assertions-5.7.0.csv.gz
curl -fLo bad.txt https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en
zcat cn.csv.gz | LC_ALL=C grep -P '\t/c/en/[^\t]*\t/c/en/' \
  | LC_ALL=C sed -E 's/^[^\t]*\t//; s/\{.*"weight": ([0-9.]+).*/\1/' > en.tsv
cd ..

pip install numpy wordfreq
python3 tools/prepare_vectors.py sources
python3 tools/build_themes.py sources data --sample "dog,kitchen"   # dry run: prints, writes nothing
python3 tools/build_themes.py sources data
```

The downloads total about 800 MB. Words to remove or rescue by hand are listed in `reviewed_words.py`.
After a rebuild, raise the number in `word_data_2` in both
`sw.js` and `js/app.js`, so phones drop the old files.
