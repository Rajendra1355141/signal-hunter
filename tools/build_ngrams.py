"""Build docs/decoder/ngrams.json (English quadgram log-probabilities + common words)
from public-domain Project Gutenberg novels. Run by the build-decoder workflow."""
import json, math, re, collections, urllib.request, os
BOOKS = [1342, 84, 11, 1661, 2701]   # Pride and Prejudice, Frankenstein, Alice, Sherlock Holmes, Moby Dick
text = ""
for b in BOOKS:
    u = f"https://www.gutenberg.org/cache/epub/{b}/pg{b}.txt"
    try:
        t = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "signal-hunter"}), timeout=60).read().decode("utf-8", "ignore")
        s, e = t.find("*** START"), t.find("*** END")
        text += t[s if s > 0 else 0:e if e > 0 else None] + "\n"
        print("ok", b, len(t))
    except Exception as ex:
        print("fail", b, ex)
T = text.upper()
L = re.sub("[^A-Z]", "", T)[:450000]          # keep size close to the calibration corpus
q = collections.Counter(L[i:i + 4] for i in range(len(L) - 3)); N = sum(q.values())
tab = {k: round(math.log10(v / N), 2) for k, v in q.most_common(20000)}
words = collections.Counter(re.findall(r"[A-Z]+", T))
w = [x for x, _ in words.most_common(600) if len(x) > 1][:400]
out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "decoder", "ngrams.json")
json.dump({"q": tab, "floor": round(math.log10(0.01 / N), 2), "w": w}, open(out, "w"), separators=(",", ":"))
print("letters", len(L), "quadgrams", len(tab), "bytes", os.path.getsize(out))
