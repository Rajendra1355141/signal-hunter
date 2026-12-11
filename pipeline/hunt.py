"""Daily automatic SETI hunt on Breakthrough Listen open data.

Reads only the needed 1-coarse-channel slices of GBT high-resolution HDF5
files over HTTP range requests, runs a de-Doppler narrowband search, filters
known RFI, and checks surviving hits with the ON/OFF cadence (the same test
professional SETI searches use). Writes results for the dashboard.
"""
import argparse, json, os, random, re, time, datetime as dt
import numpy as np
import requests, fsspec, h5py, hdf5plugin  # noqa: F401  (hdf5plugin registers filters)

API = "http://seti.berkeley.edu/opendata/api"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(ROOT, "pipeline", "state.json")
RUNS = os.path.join(ROOT, "docs", "data", "runs.json")
ALERT = os.path.join(ROOT, "alert.md")
CH = 1048576            # fine channels per coarse channel (= HDF5 chunk)
SNR_MIN = 10.0          # detection threshold (same as turboSETI default)
SNR_CHECK = 6.0         # lower threshold when checking the other scans
MAX_DRIFT = 4.0         # Hz/s
UA = {"User-Agent": "signal-hunter (personal citizen-science, github actions)"}

# Known human transmitters (MHz). A hit here is treated as interference.
RFI = [(960, 1215, "aviation DME/ADS-B"), (1164, 1189, "GPS L5/Galileo E5a"), (1215, 1240, "GPS L2/GLONASS"),
       (1240, 1300, "radar/GNSS"), (1525, 1559, "Inmarsat"), (1559, 1610, "GPS L1/Galileo/GLONASS"),
       (1610, 1627, "Iridium"), (1880, 2025, "mobile/satellite"), (2110, 2200, "mobile"), (2400, 2500, "Wi-Fi/ISM"),
       (2200, 2300, "satellite downlink (S-band)")]

def rfi_band(f):
    for a, b, n in RFI:
        if a <= f <= b:
            return n
    return None

def load(p, default):
    try:
        with open(p) as f: return json.load(f)
    except Exception: return default

def save(p, obj):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f: json.dump(obj, f, indent=1)

def api(path, **params):
    r = requests.get(f"{API}/{path}", params=params, headers=UA, timeout=60); r.raise_for_status(); return r.json()

# ---------- choosing data ----------
def find_cadence(rng, done=(), tries=40):
    """Pick a nearby star (L-band first) that has a full GBT ON/OFF cadence of hi-res files."""
    pool = []
    for d in "123456789":
        try:
            fs = api("query-files", target=f"HIP{d}%", telescopes="GBT", **{"file-types": "HDF5"}, limit=500).get("data", [])
            pool += [f for f in fs if f["url"].endswith(".gpuspec.0000.h5") and f["target"] not in done]
        except Exception as e:
            print("query fail", d, e)
    print("pool of hi-res files:", len(pool), flush=True)
    lband = [f for f in pool if f.get("center_freq", 0) < 2000]
    rng.shuffle(lband); rest = [f for f in pool if f not in lband]; rng.shuffle(rest)
    for f in (lband + rest)[:tries]:
        tgt = f["target"]; d = f["url"].rsplit("/", 1)[0] + "/"
        try: html = requests.get(d, headers=UA, timeout=60).text
        except Exception: continue
        m = re.search(r"guppi_(\d+)_(\d+)_" + re.escape(tgt) + r"_(\d{4})\.gpuspec\.0000\.h5", f["url"])
        if not m: continue
        mjd = m.group(1)
        names = set(re.findall(r'href="([^"]*guppi_' + mjd + r'_\d+_[^"_]+_\d{4}\.gpuspec\.0000\.h5)"', html))
        names = [n.rsplit("/", 1)[-1] for n in names]
        scans = sorted((int(re.search(r"_(\d{4})\.gpuspec", n).group(1)), re.search(r"guppi_\d+_\d+_(.+)_\d{4}\.gpuspec", n).group(1), n) for n in names)
        cad = []
        for s_ in [s_ for s_ in scans if s_[1] == tgt]:
            off = next((o for o in scans if o[0] == s_[0] + 1 and o[1] != tgt), None)
            if off: cad += [(d + s_[2], "ON"), (d + off[2], "OFF")]
            if len(cad) == 6: break
        if len(cad) == 6:
            return {"target": tgt, "utc": f.get("utc"), "files": cad, "ra": f.get("ra"), "dec": f.get("decl"), "band_mhz": f.get("center_freq")}
    return None

# ---------- reading + search ----------
_open = {}
def dataset(url):
    if url not in _open:
        import aiohttp
        fo = fsspec.open(url, "rb", block_size=8 * 2**20, headers=UA,
                         client_kwargs={"timeout": aiohttp.ClientTimeout(total=None, sock_connect=30, sock_read=90)}).open()
        h = h5py.File(fo, "r"); _open[url] = h["data"]
    return _open[url]

def header(ds):
    a = ds.attrs; return {k: (a[k].item() if hasattr(a[k], "item") else a[k]) for k in ("fch1", "foff", "tsamp", "tstart", "nchans", "source_name")}

def dedoppler(x, foff_hz, tsamp):
    x = np.asarray(x, dtype=np.float32); nt, n = x.shape
    spec = x.mean(0); step = 64
    from scipy.ndimage import median_filter
    bp = np.repeat(median_filter(spec[::step], size=33, mode="nearest"), step)[:n]
    bp[bp <= 0] = np.median(bp[bp > 0]) if np.any(bp > 0) else 1.0
    x /= bp; x -= 1.0; y = x                # in place: keeps memory low
    y[:, n // 2 - 3:n // 2 + 4] = 0.0       # DC spike of the polyphase filterbank
    K = int(np.ceil(MAX_DRIFT * tsamp / abs(foff_hz)))
    best = np.full(n, -np.inf, np.float32); bd = np.zeros(n, np.int16)
    for d in range(-K, K + 1):
        s = np.zeros(n, np.float32)
        for t in range(nt): s += np.roll(y[t], -d * t)
        m = s > best; best[m] = s[m]; bd[m] = d
    med = np.median(best); noise = 1.4826 * np.median(np.abs(best - med)) or 1e-9
    snr = (best - med) / noise
    return snr, bd

def peaks(snr, bd, thr, win=100):
    idx = np.where(snr > thr)[0]; out = []
    for i in idx:
        lo, hi = max(0, i - win), min(len(snr), i + win + 1)
        if snr[i] == snr[lo:hi].max(): out.append((int(i), float(snr[i]), int(bd[i])))
    return out

def read_chunk(url, c):
    ds = dataset(url); return ds[:, 0, c * CH:(c + 1) * CH], header(ds)

def freq_of(h, c, i): return h["fch1"] + h["foff"] * (c * CH + i)

# ---------- scoring ----------
def score(h):
    base = min(40, 15 + 2 * (h["snr"] - SNR_MIN))
    if h["status"] == "candidate": return int(min(95, 80 + (h["snr"] - SNR_MIN) * 0.5))
    if h["status"] in ("rfi-band", "zero-drift", "in-off", "rfi-dense"): return int(min(10, base / 4))
    if h["status"] == "not-repeated": return int(min(30, base))
    return int(base)

_scan_cache = {}
def scan_snr(url, c):
    """De-Doppler result of one scan for one coarse channel, computed once."""
    key = (url, c)
    if key not in _scan_cache:
        if len(_scan_cache) > 12: _scan_cache.clear()
        x, h = read_chunk(url, c); snr, _ = dedoppler(x, h["foff"] * 1e6, h["tsamp"]); del x
        _scan_cache[key] = (snr, h)
    return _scan_cache[key]

def check_cadence(cad, c, hit, h1):
    """Hit must be in every ON scan and in no OFF scan (drift-extrapolated window)."""
    t1 = h1["tstart"]; seen = {"ON": 0, "OFF": 0}; detail = []
    for k, (url, kind) in enumerate(cad["files"]):
        if k == 0: seen["ON"] += 1; detail.append(["ON", round(hit["snr"], 1)]); continue
        try: snr, h = scan_snr(url, c)
        except Exception: detail.append([kind, None]); continue
        dt_s = (h["tstart"] - t1) * 86400.0
        f_exp = hit["freq_mhz"] + hit["drift"] * dt_s / 1e6
        tol = (abs(hit["drift"]) * 30 + 600) / 1e6     # MHz
        lo = int(round((f_exp + tol - h["fch1"]) / h["foff"])) - c * CH
        hi = int(round((f_exp - tol - h["fch1"]) / h["foff"])) - c * CH
        lo, hi = sorted((lo, hi)); lo, hi = max(0, lo), min(CH, hi + 1)
        best = float(snr[lo:hi].max()) if hi > lo else 0.0
        detail.append([kind, round(best, 1)])
        if best > SNR_CHECK: seen[kind] += 1
    return seen, detail


# ---------- message extraction (for the decoder) ----------
def track(y, i, d):
    """Power along the drift path of a hit, one value per time step (max of +-1 channel)."""
    nt, n = y.shape; v = []
    for t in range(nt):
        j = i + d * t; lo, hi = max(0, j - 1), min(n, j + 2)
        v.append(float(y[t, lo:hi].max()) if hi > lo else 0.0)
    return v

def to_bits(v):
    if not v: return ""
    lo, hi = min(v), max(v)
    if hi - lo <= 0: return "0" * len(v)
    th = lo + (hi - lo) / 2
    return "".join("1" if x > th else "0" for x in v)

def comb_numbers(i, d, pk, h):
    """Other tones near this one with the same drift: their spacing as small whole numbers."""
    near = sorted(j for j, s, dd in pk if abs(dd - d) <= 1 and abs(j - i) < 72000)
    if len(near) < 3: return []
    offs = [j - near[0] for j in near]; g = 0
    import math
    for o in offs[1:]: g = math.gcd(g, o)
    return [o // g for o in offs] if g > 3 else []

def run_decoder(items):
    """Pass extracted payloads through the Human-code + Alien/maths engine (node)."""
    import subprocess
    if not items: return {}
    try:
        r = subprocess.run(["node", os.path.join(ROOT, "tools", "decode.js")], input=json.dumps(items),
                           capture_output=True, text=True, timeout=600)
        return {o["id"]: o["best"] for o in json.loads(r.stdout or "[]")}
    except Exception as e:
        print("decoder failed", e); return {}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--minutes", type=float, default=25); ap.add_argument("--seed", type=int, default=None)
    a = ap.parse_args(); t0 = time.time(); rng = random.Random(a.seed)
    state = load(STATE, {"cadence": None, "done": []}); runs = load(RUNS, [])
    if not state.get("cadence"):
        state["cadence"] = find_cadence(rng, done={x["target"] for x in state.get("done", [])})
        if not state["cadence"]: raise SystemExit("No cadence found today (archive unreachable?)")
    cad = state["cadence"]; on1 = cad["files"][0][0]
    h1 = header(dataset(on1))
    nco = int(h1["nchans"]) // CH
    # water hole (1420-1720 MHz) first, then the rest in order
    order = sorted(range(nco), key=lambda c: (0 if 1400 <= freq_of(h1, c, CH // 2) <= 1720 else 1, c))
    todo = [c for c in order if c not in set(cad.get("chunks_done", []))]
    hits, n_chunks, mhz = [], 0, 0.0
    import signal
    class Stop(Exception): pass
    def _stop(*_): raise Stop()
    signal.signal(signal.SIGTERM, _stop)
    deadline = t0 + a.minutes * 60
    try:
      for c in todo:
          if time.time() > deadline: break
          try: x, h = read_chunk(on1, c)
          except Exception as e: print("read fail", c, e); continue
          snr, bd = dedoppler(x, h["foff"] * 1e6, h["tsamp"])
          pk = peaks(snr, bd, SNR_MIN)
          cad.setdefault("chunks_done", []).append(c); n_chunks += 1; mhz += abs(h["foff"]) * CH
          dense = len(pk) > 40
          for i, s, d in sorted(pk, key=lambda p: -p[1])[:25]:
              f = freq_of(h, c, i); drift = d * h["foff"] * 1e6 / h["tsamp"]
              hit = {"freq_mhz": round(f, 6), "snr": round(s, 1), "drift": round(drift, 3), "chunk": c,
                     "bits": to_bits(track(x, i, d)), "comb": comb_numbers(i, d, pk, h), "_i": i, "_d": d}
              band = rfi_band(f)
              if band: hit["status"], hit["why"] = "rfi-band", band
              elif d == 0: hit["status"], hit["why"] = "zero-drift", "Not moving with the sky = human"
              elif dense: hit["status"], hit["why"] = "rfi-dense", "Too many signals in this band = interference"
              else:
                  if time.time() > deadline + 300:
                      hit["status"], hit["why"] = "unchecked", "Out of time: will be checked later"; hit["surity"] = score(hit); hits.append(hit); continue
                  seen, detail = check_cadence(cad, c, hit, h1); hit["cadence"] = detail
                  if seen["OFF"] > 0: hit["status"], hit["why"] = "in-off", "Also seen when pointing away = human"
                  elif seen["ON"] == 3: hit["status"], hit["why"] = "candidate", "In all 3 ON scans, none of the OFF scans"
                  else: hit["status"], hit["why"] = "not-repeated", "Seen in only one ON scan"
              hit["surity"] = score(hit); hits.append(hit)
          del x, snr, bd
          print(f"chunk {c} {freq_of(h, c, CH // 2):.2f} MHz peaks={len(pk)} t={time.time()-t0:.0f}s", flush=True)
    except Stop:
        print("stopped by time limit, saving partial results", flush=True)
    signal.signal(signal.SIGTERM, signal.SIG_IGN)   # finish saving even if asked to stop again
    for hh in hits:
        if hh["status"] == "candidate":            # add the other two ON scans: up to 48 bits
            more = ""
            for url, kind in cad["files"][2::2]:
                try:
                    x2, h2 = read_chunk(url, hh["chunk"]); dedoppler(x2, h2["foff"] * 1e6, h2["tsamp"])
                    dt_s = (h2["tstart"] - h1["tstart"]) * 86400.0
                    f_exp = hh["freq_mhz"] + hh["drift"] * dt_s / 1e6
                    j = int(round((f_exp - h2["fch1"]) / h2["foff"])) - hh["chunk"] * CH
                    lo, hi = max(0, j - 300), min(CH, j + 301)
                    j = lo + int(np.argmax(x2[:, lo:hi].sum(0))) if hi > lo else j
                    more += to_bits(track(x2, j, hh["_d"])); del x2
                except Exception as e: print("track fail", e)
            hh["bits"] += more
    items = []
    for k, hh in enumerate(hits):
        if hh["status"] in ("candidate", "not-repeated") or hh["surity"] >= 15:
            pl = [hh["bits"]] + ([" ".join(map(str, hh["comb"]))] if hh["comb"] else [])
            items.append({"id": k, "payloads": pl})
    dec = run_decoder(items)
    message = None
    for k, hh in enumerate(hits):
        hh.pop("_i", None); hh.pop("_d", None)
        if k in dec and dec[k]:
            hh["decode"] = dec[k]
            if hh["status"] == "candidate" and dec[k]["surity"] >= 60 and (not message or dec[k]["surity"] > message["surity"]):
                message = {**dec[k], "freq_mhz": hh["freq_mhz"]}
    cand = [h for h in hits if h["status"] == "candidate"]
    best = max([h["surity"] for h in hits], default=0)
    run = {"date": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"), "target": cad["target"], "obs_utc": cad.get("utc"),
           "ra": cad.get("ra"), "dec": cad.get("dec"), "chunks": n_chunks, "mhz": round(mhz, 1),
           "progress": f"{len(cad['chunks_done'])}/{nco}", "hits": len(hits), "candidates": len(cand), "surity": best,
           "verdict": "Candidate: passed the ON/OFF test" if cand else ("Only human interference / noise" if hits else "Nothing found"),
           "top": sorted(hits, key=lambda h: -h["surity"])[:15], "files": [u.rsplit('/', 1)[-1] for u, _ in cad["files"]],
           "seconds": int(time.time() - t0), "message": message, "decoded": len(dec)}
    runs.append(run); save(RUNS, runs[-400:])
    if len(cad["chunks_done"]) >= nco:
        state["done"].append({"target": cad["target"], "finished": run["date"]}); state["cadence"] = None
    save(STATE, state)
    if cand and message:      # email only when a real hidden message was decoded
        lines = [f"# Possible hidden message: star {cad['target']}", "", f"Surity: **{max(h['surity'] for h in cand)}%**", "",
                 "| Freq (MHz) | SNR | Drift (Hz/s) | Cadence (ON/OFF SNR) |", "|---|---|---|---|"]
        lines += [f"| {h['freq_mhz']} | {h['snr']} | {h['drift']} | {h.get('cadence')} |" for h in cand]
        if message:
            lines += ["", f"## The decoder found something message-like ({message['surity']}% sure)", "", f"- Branch: {message['branch']}", f"- Result: {message['title']} {message['text']}", f"- Layers: {' > '.join(message['path'])}", f"- Raw bits/numbers: `{message['payload']}`"]
        lines += ["", "This is only a candidate. Compare it with Breakthrough Listen's published interference and candidate lists first.", f"Files: {', '.join(run['files'])}"]
        with open(ALERT, "w") as f: f.write("\n".join(lines))
    print(json.dumps({k: run[k] for k in ("target", "chunks", "mhz", "hits", "candidates", "surity", "verdict")}))

if __name__ == "__main__":
    main()
