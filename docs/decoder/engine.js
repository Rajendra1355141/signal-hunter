// Signal decoder engine: Human-code branch + Alien/maths branch + surity score.
// Works in browser (window.Engine) and in node (module.exports). Needs NG = {q, floor, w}.
(function (root) {
'use strict';
let NG = null;
const EN_FREQ = [8.17,1.49,2.78,4.25,12.7,2.23,2.02,6.09,6.97,.15,.77,4.03,2.41,6.75,7.51,1.93,.1,5.99,6.33,9.06,2.76,.98,2.36,.15,1.97,.07];
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const COMMON = 'THE BE TO OF AND A IN THAT HAVE I IT FOR NOT ON WITH HE AS YOU DO AT THIS BUT HIS BY FROM THEY WE SAY HER SHE OR AN WILL MY ONE ALL WOULD THERE THEIR WHAT SO UP OUT IF ABOUT WHO GET WHICH GO ME WHEN MAKE CAN LIKE TIME NO JUST HIM KNOW TAKE PEOPLE INTO YEAR YOUR GOOD SOME COULD THEM SEE OTHER THAN THEN NOW LOOK ONLY COME ITS OVER THINK ALSO BACK AFTER USE TWO HOW OUR WORK FIRST WELL WAY EVEN NEW WANT BECAUSE ANY THESE GIVE DAY MOST US IS ARE WAS WERE BEEN HAS HAD AM HELLO HI SOS HELP MEET FIND MAP KEY CODE SECRET MESSAGE SIGNAL STAR STARS SKY EARTH SUN MOON PLANET LIFE HOME WORLD PEACE FRIEND HERE WHERE COME TOMORROW TODAY NIGHT AT OLD FORT BRING NINE TEN ONE TWO THREE YES ALIVE ALONE'.split(' ');
const HINGLISH = ['HAI','HAIN','KYA','NAHI','MAIN','MERA','MERI','TUM','HUM','AAP','KAR','KARO','AUR','KI','KA','KE','KO','SE','YE','WO','HO','THA','THI','RAHA','BHI','EK','DO','TEEN','JAB','TAB','KAISE','KAHAN','KYUN','PYAR','DOST','GHAR','DIN','RAAT','SAMAY'];
let WORDS = new Set();
function init(ng) { NG = ng; WORDS = new Set([...ng.w, ...COMMON, ...HINGLISH]); }

// ---------- scoring ----------
const RAND_Q = -7.55, ENG_Q = -5.0;  // avg quadgram log10: random letters vs English (calibrated in tests)
function letters(s) { return s.toUpperCase().replace(/[^A-Z]/g, ''); }
function quadAvg(L) {
  if (L.length < 4) return RAND_Q;
  let s = 0, n = 0;
  for (let i = 0; i + 4 <= L.length; i++) { s += (NG.q[L.substr(i, 4)] ?? NG.floor); n++; }
  return s / n;
}
function printable(s) { if (!s.length) return 0; let ok = 0; for (const c of s) { const k = c.charCodeAt(0); if ((k >= 32 && k < 127) || k === 10 || k === 13 || k === 9 || k > 0x900) ok++; } return ok / s.length; }
function wordHits(s) {
  const ws = s.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  if (!ws.length) return 0;
  let h = 0, len = 0; for (const w of ws) { len += w.length; if (WORDS.has(w)) h += w.length; }
  return h / len;
}
// 0..100: how much this looks like real language
function surity(s) {
  if (!s) return 0;
  const pr = printable(s);
  const L = letters(s);
  if (L.length < 3) return 0;
  const lr = L.length / s.replace(/\s/g, '').length || 0;
  let q = (quadAvg(L) - RAND_Q) / (ENG_Q - RAND_Q); q = Math.max(0, Math.min(1.1, q));
  const spaced = /\s/.test(s.trim());
  const wh = spaced ? wordHits(s) : 0;
  let sc = spaced ? 0.55 * q + 0.45 * Math.min(1, wh / 0.6) : q;
  sc *= Math.min(1, pr) * (0.4 + 0.6 * Math.min(1, lr / 0.8));
  const lenF = Math.min(1, (L.length - 2) / 12);   // short text = less sure
  return Math.round(Math.max(0, Math.min(1, sc)) * 100 * (0.35 + 0.65 * lenF));
}

// ---------- classic ciphers ----------
const shift = (s, k) => s.replace(/[A-Za-z]/g, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + k + 26) % 26 + b); });
function caesar(s) { let best = null; for (let k = 1; k < 26; k++) { const t = shift(s, 26 - k); const sc = quadAvg(letters(t)); if (!best || sc > best.sc) best = { t, sc, k }; } return best && { text: best.t, note: 'shift ' + best.k }; }
const atbash = s => s.replace(/[A-Za-z]/g, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(25 - (c.charCodeAt(0) - b) + b); });
function ioc(L) { const f = new Array(26).fill(0); for (const c of L) f[c.charCodeAt(0) - 65]++; const n = L.length; return n < 2 ? 0 : f.reduce((a, x) => a + x * (x - 1), 0) / (n * (n - 1)); }
function chiShift(col) {
  let best = 0, bs = 1e9; const n = col.length;
  for (let k = 0; k < 26; k++) { const f = new Array(26).fill(0); for (const c of col) f[(c.charCodeAt(0) - 65 - k + 26) % 26]++; let x = 0; for (let i = 0; i < 26; i++) { const e = EN_FREQ[i] / 100 * n; x += (f[i] - e) ** 2 / e; } if (x < bs) { bs = x; best = k; } }
  return best;
}
function vigenere(s) {
  const L = letters(s); if (L.length < 30) return null;
  const cands = [];
  for (let m = 1; m <= 16; m++) { let t = 0; for (let j = 0; j < m; j++) { let col = ''; for (let i = j; i < L.length; i += m) col += L[i]; t += ioc(col); } cands.push([t / m, m]); }
  cands.sort((a, b) => b[0] - a[0]);
  let best = null;
  for (const [, m] of cands.slice(0, 4)) {
    const key = []; for (let j = 0; j < m; j++) { let col = ''; for (let i = j; i < L.length; i += m) col += L[i]; key.push(chiShift(col)); }
    let i = 0; const t = s.replace(/[A-Za-z]/g, c => { const b = c <= 'Z' ? 65 : 97; const r = String.fromCharCode((c.charCodeAt(0) - b - key[i % m] + 26) % 26 + b); i++; return r; });
    const sc = quadAvg(letters(t)); if (!best || sc > best.sc) best = { t, sc, key: key.map(k => A[k]).join('') };
  }
  return best && { text: best.t, note: 'key ' + best.key };
}
function substitution(s, effort = 1) {
  const L = letters(s); if (L.length < 40) return null;
  const sample = L.slice(0, 600);
  const dec = (txt, key) => { let o = ''; for (const c of txt) o += key[c.charCodeAt(0) - 65]; return o; };
  const order = 'ETAOINSHRDLCUMWFGYPBVKJXQZ';
  const f = new Array(26).fill(0); for (const c of L) f[c.charCodeAt(0) - 65]++;
  const byFreq = [...Array(26).keys()].sort((a, b) => f[b] - f[a]);
  let gBest = null;
  for (let r = 0; r < 10 * effort; r++) {
    const key = new Array(26); byFreq.forEach((ci, i) => key[ci] = order[i]);
    if (r) for (let i = 0; i < r * 3; i++) { const a = Math.random() * 26 | 0, b = Math.random() * 26 | 0; [key[a], key[b]] = [key[b], key[a]]; }
    let cur = quadAvg(dec(sample, key)), stale = 0;
    while (stale < 2500) {
      const a = Math.random() * 26 | 0, b = Math.random() * 26 | 0; if (a === b) continue;
      [key[a], key[b]] = [key[b], key[a]];
      const sc = quadAvg(dec(sample, key));
      if (sc > cur) { cur = sc; stale = 0; } else { [key[a], key[b]] = [key[b], key[a]]; stale++; }
    }
    if (!gBest || cur > gBest.sc) gBest = { sc: cur, key: key.slice() };
  }
  const t = s.replace(/[A-Za-z]/g, c => { const u = gBest.key[c.toUpperCase().charCodeAt(0) - 65]; return c <= 'Z' ? u : u.toLowerCase(); });
  return { text: t, note: 'substitution key ' + A.split('').map((c, i) => c + '→' + gBest.key[i]).join(' ').slice(0, 60) + '…' };
}
function railFence(s) {
  const t = s.replace(/\s/g, ''); if (t.length < 12) return null; let best = null;
  for (let r = 2; r <= 8; r++) {
    const pat = []; let row = 0, d = 1; for (let i = 0; i < t.length; i++) { pat.push(row); if (row === 0) d = 1; else if (row === r - 1) d = -1; row += d; }
    const idx = [...pat.keys()].sort((a, b) => pat[a] - pat[b] || a - b); const out = new Array(t.length); idx.forEach((p, i) => out[p] = t[i]);
    const o = out.join(''), sc = quadAvg(letters(o)); if (!best || sc > best.sc) best = { o, sc, r };
  }
  return best && { text: best.o, note: best.r + ' rails' };
}

// ---------- encodings ----------
const MORSE = { '.-':'A','-...':'B','-.-.':'C','-..':'D','.':'E','..-.':'F','--.':'G','....':'H','..':'I','.---':'J','-.-':'K','.-..':'L','--':'M','-.':'N','---':'O','.--.':'P','--.-':'Q','.-.':'R','...':'S','-':'T','..-':'U','...-':'V','.--':'W','-..-':'X','-.--':'Y','--..':'Z','-----':'0','.----':'1','..---':'2','...--':'3','....-':'4','.....':'5','-....':'6','--...':'7','---..':'8','----.':'9','.-.-.-':'.','--..--':',','..--..':'?','-..-.':'/','.--.-.':'@' };
function fromMorse(s) {
  let t = s.trim().replace(/[•·]/g, '.').replace(/[–—_]/g, '-').replace(/\bdit\b/gi, '.').replace(/\bdah\b/gi, '-');
  if (!/^[.\-\s/|]+$/.test(t) || !/[.-]/.test(t)) return null;
  const out = t.split(/\s*[\/|]\s*|\s{3,}/).map(w => w.trim().split(/\s+/).map(c => MORSE[c] ?? '?').join('')).join(' ');
  return (out.match(/\?/g) || []).length > out.length / 3 ? null : { text: out };
}
const bitsOnly = s => s.replace(/[\s,]/g, '');
function fromBinary(s, w) {
  const b = bitsOnly(s); if (!/^[01]+$/.test(b) || b.length < w * 2) return null;
  const groups = /\s/.test(s.trim()) ? s.trim().split(/[\s,]+/) : null;
  let parts = groups && groups.every(g => g.length === w) ? groups : null;
  if (!parts) { if (b.length % w) return null; parts = b.match(new RegExp('.{' + w + '}', 'g')); }
  const t = parts.map(p => String.fromCharCode(parseInt(p, 2))).join('');
  return printable(t) > .9 ? { text: t } : null;
}
const ITA2 = '\0E\nA SIU\rDRJNFCKTZLWHYPQOBG\u000eMXV\u000f';
function fromBaudot(s) {
  const b = bitsOnly(s); if (!/^[01]+$/.test(b) || b.length % 5 || b.length < 20) return null;
  let t = ''; for (let i = 0; i < b.length; i += 5) { const c = ITA2[parseInt(b.substr(i, 5), 2)]; if (/[A-Z ]/.test(c)) t += c; }
  return t.length > 3 ? { text: t } : null;
}
function fromHex(s) {
  const h = s.replace(/0x|[\s,:]/gi, ''); if (!/^[0-9a-f]+$/i.test(h) || h.length % 2 || h.length < 4) return null;
  const t = h.match(/../g).map(x => String.fromCharCode(parseInt(x, 16))).join(''); return printable(t) > .9 ? { text: t } : null;
}
function fromB64(s) {
  const t = s.replace(/\s/g, ''); if (t.length < 8 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(t) || t.length % 4 === 1) return null;
  try { const b = t.replace(/-/g, '+').replace(/_/g, '/'); const raw = (typeof atob === 'function') ? atob(b) : Buffer.from(b, 'base64').toString('binary');
    let u; try { u = decodeURIComponent(escape(raw)); } catch { u = raw; } return printable(u) > .92 ? { text: u } : null; } catch { return null; }
}
function fromB32(s) {
  const t = s.replace(/[\s=]/g, '').toUpperCase(); if (t.length < 8 || !/^[A-Z2-7]+$/.test(t)) return null;
  let bits = ''; for (const c of t) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
  let o = ''; for (let i = 0; i + 8 <= bits.length; i += 8) o += String.fromCharCode(parseInt(bits.substr(i, 8), 2));
  return printable(o) > .95 ? { text: o } : null;
}
function nums(s) { if (!/^[\d\s,;.\-]+$/.test(s.trim())) return null; const n = s.trim().split(/[\s,;]+/).filter(Boolean).map(Number); return n.length && n.every(Number.isFinite) ? n : null; }
function fromA1Z26(s) { const n = nums(s); if (!n || n.length < 3 || !n.every(x => x >= 0 && x <= 26 && Number.isInteger(x))) return null; return { text: n.map(x => x === 0 ? ' ' : A[x - 1]).join('') }; }
function fromDecASCII(s) { const n = nums(s); if (!n || n.length < 3 || !n.every(x => x >= 32 && x < 127)) return null; return { text: n.map(x => String.fromCharCode(x)).join('') }; }
function fromPolybius(s) { const d = s.replace(/[\s,]/g, ''); if (!/^[1-5]+$/.test(d) || d.length % 2 || d.length < 6) return null; const sq = 'ABCDEFGHIKLMNOPQRSTUVWXYZ'; return { text: d.match(/../g).map(p => sq[(p[0] - 1) * 5 + (p[1] - 1)]).join('') }; }
function fromBacon(s) {
  let t = s.toUpperCase().replace(/[^AB01]/g, ''); if (t.length < 15 || t.length % 5) return null; t = t.replace(/0/g, 'A').replace(/1/g, 'B');
  const sq = 'ABCDEFGHIKLMNOPQRSTUWXYZ'; return { text: t.match(/.{5}/g).map(g => sq[parseInt(g.replace(/A/g, '0').replace(/B/g, '1'), 2)] || '?').join('') };
}
function fromKeypad(s) {
  if (!/^[2-9\s]+$/.test(s.trim()) || !/\s/.test(s.trim())) return null; const K = { 2: 'ABC', 3: 'DEF', 4: 'GHI', 5: 'JKL', 6: 'MNO', 7: 'PQRS', 8: 'TUV', 9: 'WXYZ' };
  const g = s.trim().split(/\s+/); if (!g.every(x => /^(\d)\1*$/.test(x) && x.length <= K[x[0]].length)) return null; return { text: g.map(x => K[x[0]][x.length - 1]).join('') };
}
function fromURL(s) { if (!/%[0-9a-f]{2}/i.test(s)) return null; try { return { text: decodeURIComponent(s) }; } catch { return null; } }
const reverse = s => ({ text: [...s].reverse().join('') });

const T = [
  ['Morse', fromMorse], ['Binary 8-bit', s => fromBinary(s, 8)], ['Binary 7-bit', s => fromBinary(s, 7)], ['Baudot 5-bit', fromBaudot],
  ['Hex', fromHex], ['Base64', fromB64], ['Base32', fromB32], ['URL', fromURL], ['A1Z26', fromA1Z26], ['ASCII numbers', fromDecASCII],
  ['Polybius', fromPolybius], ['Bacon', fromBacon], ['Phone keypad', fromKeypad],
  ['Ulta (reverse)', reverse], ['Atbash', s => /[A-Za-z]{3}/.test(s) ? { text: atbash(s) } : null], ['Caesar/ROT', s => /[A-Za-z]{3}/.test(s) ? caesar(s) : null],
  ['Rail fence', s => /^[A-Za-z\s]+$/.test(s) ? railFence(s) : null]];
const HEAVY = [['Vigenère', vigenere], ['Substitution', substitution]];

function humanBranch(input, opts = {}) {
  const seen = new Map(); const out = [];
  const add = (text, path) => { if (!text || seen.has(text)) return null; const sc = surity(text); const node = { text, path, surity: sc }; seen.set(text, node); out.push(node); return node; };
  add(input, []);
  const plain = seen.get(input);
  let frontier = [seen.get(input)];
  for (let depth = 0; depth < (opts.depth || 3); depth++) {
    const next = [];
    for (const node of frontier) {
      for (const [name, fn] of T) {
        const last = node.path.length ? node.path[node.path.length - 1].name : ''; if (/Atbash|Caesar/.test(name) && /Atbash|Caesar|Ulta|Rail/.test(last)) continue; if (last === name && /Ulta|Rail/.test(name)) continue;
        let r; try { r = fn(node.text); } catch { r = null; }
        if (r && r.text && r.text !== node.text) { const n = add(r.text, [...node.path, { name, note: r.note || '' }]); if (n) next.push(n); }
      }
    }
    next.sort((a, b) => b.surity - a.surity); frontier = next.slice(0, 25);
    if (out.some(n => n.surity >= 90)) break;
  }
  // heavy crackers on letter-like nodes that are still unreadable
  const pool = out.filter(n => n.surity < 70 && n.path.length <= 1 && !n.path.some(p => /Rail|Ulta/.test(p.name)) && letters(n.text).length >= 30 && letters(n.text).length / n.text.replace(/\s/g, '').length > .85).sort((a, b) => a.path.length - b.path.length || b.surity - a.surity).slice(0, 3);
  for (const node of pool) for (const [name, fn] of HEAVY) { let r; try { r = fn(node.text); } catch { r = null; } if (r) { const nn = add(r.text, [...node.path, { name, note: r.note || '' }]); if (nn && name === 'Substitution') nn.surity = Math.round(Math.max(0, (nn.surity - 50) / 50) * 100); if (nn && name === 'Vigenère') nn.surity = Math.round(Math.max(0, (nn.surity - 25) / 75) * 100); } }
  out.sort((a, b) => b.surity - a.surity);
  if (plain.surity >= 50) plain.path = [{ name: 'Seedha padha (koi encoding nahi)', note: '' }];
  return out.filter(n => n.path.length && n.surity >= 10).slice(0, 8);
}

// ---------- Alien / maths branch ----------
function isPrime(n) { if (n < 2 || !Number.isInteger(n)) return false; if (n < 4) return true; if (n % 2 === 0) return false; for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false; return true; }
const PRIMES = []; for (let i = 2; PRIMES.length < 300; i++) if (isPrime(i)) PRIMES.push(i);
function seqTests(n) {
  const f = []; const k = n.length; if (k < 4) return f;
  const max = Math.max(...n.map(Math.abs)) || 1;
  const chance = (p) => Math.max(1e-300, Math.pow(p, k));
  const push = (name, p, extra = '') => f.push({ name, detail: extra, chance: chance(p) });
  if (n.every(isPrime)) { const st = PRIMES.indexOf(n[0]); const consec = st >= 0 && n.every((x, i) => x === PRIMES[st + i]); push(consec ? 'Lagatar prime numbers' : 'Sab prime numbers', consec ? 1 / Math.max(3, Math.log(max) * 2) : 1 / Math.max(2, Math.log(max)), n.slice(0, 8).join(', ')); }
  const d = n.slice(1).map((x, i) => x - n[i]);
  if (d.every(x => x === d[0]) && d[0] !== 0) push(d[0] === 1 ? 'Ginti (counting)' : 'Arithmetic sequence (+' + d[0] + ')', 1 / Math.max(4, max / 2));
  const sq = x => Number.isInteger(Math.sqrt(x));
  if (n.every(x => x > 0 && sq(x)) && n.every((x, i) => !i || x > n[i - 1])) push('Square numbers', 1 / Math.max(3, Math.sqrt(max)));
  if (k >= 5 && n.slice(2).every((x, i) => x === n[i] + n[i + 1])) push('Fibonacci', 1 / Math.max(4, max / 2));
  if (n.every(x => x > 0 && (x & (x - 1)) === 0) && n.every((x, i) => !i || x > n[i - 1])) push('2 ki powers', 1 / Math.max(3, Math.log2(max)));
  if (n.every(x => Number.isInteger((Math.sqrt(8 * x + 1) - 1) / 2) && x > 0) && n.every((x, i) => !i || x > n[i - 1])) push('Triangular numbers', 1 / Math.max(3, Math.sqrt(max)));
  return f;
}
function runsOfOnes(b) { const r = b.split(/0+/).filter(Boolean).map(x => x.length); return r; }
function entropy(arr) { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); let h = 0; for (const v of m.values()) { const p = v / arr.length; h -= p * Math.log2(p); } return h; }
function gridScores(b) {
  const L = b.length, out = []; const p = (b.match(/1/g) || []).length / L; const pe = p * p + (1 - p) * (1 - p);
  for (let w = 5; w <= L / 5; w++) {
    if (L % w) continue; const h = L / w; let same = 0, n = 0;
    for (let i = w; i < L; i++) { n++; if (b[i] === b[i - w]) same++; }
    const obs = same / n, z = (obs - pe) / Math.sqrt(pe * (1 - pe) / n);
    out.push({ w, h, semiprime: isPrime(w) && isPrime(h), z: +z.toFixed(1) });
  }
  return out.sort((a, b) => b.z - a.z);
}
function period(b) {
  const L = b.length; if (L < 40) return null; let best = null; const p = (b.match(/1/g) || []).length / L, pe = p * p + (1 - p) * (1 - p);
  for (let lag = 2; lag <= Math.min(400, L / 3); lag++) { let s = 0; for (let i = lag; i < L; i++) if (b[i] === b[i - lag]) s++; const n = L - lag, z = (s / n - pe) / Math.sqrt(pe * (1 - pe) / n); if (!best || z > best.z) best = { lag, z }; }
  return best;
}
function zToChance(z) { // one-sided normal tail, approx
  if (z <= 0) return 1; const t = 1 / (1 + 0.2316419 * z), d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 37 ? 1e-300 : Math.max(p, 1e-300);
}
function chanceToSurity(c) { const l = -Math.log10(c); return Math.round(Math.max(0, Math.min(1, (l - 1.3) / 6)) * 100); } // 1 in 20 → 0, 1 in 20 million → 100

function wowString(s) {
  const t = s.trim().toUpperCase(); if (!/^[0-9A-Z]{4,60}$/.test(t) || !/[0-9]/.test(t) || !/[A-Z]/.test(t) || (!/[G-Z]/.test(t) && t.length > 12)) return null;
  const v = [...t].map(c => /[0-9]/.test(c) ? +c : c.charCodeAt(0) - 55);
  const pk = Math.max(...v), pi = v.indexOf(pk);
  const rise = v.slice(0, pi + 1).every((x, i) => !i || x >= v[i - 1]), fall = v.slice(pi).every((x, i) => !i || x <= v[pi + i - 1]);
  return { values: v, peak: pk, risefall: rise && fall };
}

function spectrum(rows) {
  const pw = rows.map(r => r[r.length - 1]); const fr = rows[0].length > 1 ? rows.map(r => r[0]) : null;
  const srt = [...pw].sort((a, b) => a - b), med = srt[srt.length >> 1];
  const mad = [...pw.map(x => Math.abs(x - med))].sort((a, b) => a - b)[pw.length >> 1] * 1.4826 || 1e-9;
  const peaks = []; let i = 0;
  while (i < pw.length) { if ((pw[i] - med) / mad > 5) { let j = i; let mx = i; while (j < pw.length && (pw[j] - med) / mad > 2) { if (pw[j] > pw[mx]) mx = j; j++; } let a = i; while (a > 0 && (pw[a - 1] - med) / mad > 2) a--; peaks.push({ at: mx, from: a, to: j - 1, sigma: +((pw[mx] - med) / mad).toFixed(1) }); i = j; } else i++; }
  const step = fr ? Math.abs(fr[1] - fr[0]) : null;
  peaks.forEach(p => {
    p.bins = p.to - p.from + 1; p.freq = fr ? fr[p.at] : null;
    const fMHz = p.freq != null ? (p.freq > 1e5 ? p.freq / 1e6 : p.freq) : null; p.fMHz = fMHz;
    p.kind = p.bins <= 2 ? 'narrow' : 'broad';
    if (fMHz && Math.abs(fMHz - 1420.4058) < 1.5 && p.kind === 'broad') { p.kind = 'hydrogen'; p.vel = +(299792.458 * (1420.4058 - fMHz) / 1420.4058).toFixed(1); }
  });
  return { pw, fr, med, mad, peaks, step };
}

function parseTable(s) {
  const lines = s.trim().split(/\r?\n/).filter(l => l.trim() && !/^[#%]/.test(l.trim()));
  if (lines.length < 16) return null;
  const rows = []; for (const l of lines) { const c = l.split(/[,;\t ]+/).filter(Boolean).map(Number); if (c.every(Number.isFinite) && c.length >= 1 && c.length <= 3) rows.push(c); else if (rows.length) return null; }
  return rows.length >= 16 ? rows : null;
}


// ---------- SALSA / labelled hydrogen spectra ----------
function parseSalsa(raw) {
  const lines = raw.split(/\r?\n/); const meta = {}; let cols = null; const rows = [];
  for (const l of lines) {
    const t = l.trim(); if (!t) continue;
    if (t[0] === '#') { const m = t.slice(1).split(':'); if (m.length > 1) meta[m[0].trim().toLowerCase()] = m.slice(1).join(':').trim(); continue; }
    const c = t.split(/[,;\t]/).map(x => x.trim());
    if (!cols && c.some(x => /[a-z]/i.test(x))) { cols = c.map(x => x.toLowerCase()); continue; }
    const n = c.map(Number); if (n.every(Number.isFinite)) rows.push(n);
  }
  if (!cols || rows.length < 64) return null;
  const ia = cols.findIndex(x => /amp|power|temp|intens/.test(x)), iv = cols.findIndex(x => /vlsr|vel/.test(x)), ifr = cols.findIndex(x => /freq/.test(x));
  if (ia < 0 || (iv < 0 && ifr < 0)) return null;
  const amp = rows.map(r => r[ia]);
  let vel = iv >= 0 ? rows.map(r => r[iv]) : rows.map(r => 299792.458 * (1420.405751e6 - r[ifr]) / 1420.405751e6);
  if (Math.max(...vel.map(Math.abs)) > 5000) vel = vel.map(v => v / 1000); // m/s → km/s
  const fr = ifr >= 0 ? rows.map(r => r[ifr]) : null;
  let l = null, b = null; const tg = meta.target && meta.target.match(/(-?[\d.]+)\s*,\s*(-?[\d.]+)/);
  if (tg && /galactic/i.test(meta['coordinate system'] || '')) { l = +tg[1]; b = +tg[2]; }
  return { amp, vel, fr, l, b, date: meta.date || '', tel: meta.telescope || meta.origin || '', tint: meta['integration time'] || '', rfi: meta['rfi filter'] || '' };
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const box = (a, w) => a.map((_, i) => { let s = 0, n = 0; for (let j = i - w; j <= i + w; j++) if (j >= 0 && j < a.length) { s += a[j]; n++; } return s / n; });
function armName(l, v) {
  if (l == null) return '';
  if (l >= 90 && l <= 180) return v > -15 ? 'Local (Orion) arm' : v > -65 ? 'Perseus arm' : 'Outer arm';
  if (l > 180 && l <= 270) return v < 15 ? 'Local (Orion) arm' : v < 65 ? 'Perseus arm' : 'Outer arm';
  return '';
}
function kinDist(l, v) { // flat rotation curve, R0 = 8.2 kpc, V0 = 230 km/s
  if (l == null) return null; const R0 = 8.2, V0 = 230, L = l * Math.PI / 180, s = Math.sin(L), c = Math.cos(L);
  const den = v + V0 * s; if (Math.abs(den) < 1) return null; const R = R0 * V0 * s / den; if (R <= 0) return null;
  const q = R * R - R0 * R0 * s * s; if (q < 0) return { R }; const r = Math.sqrt(q);
  const dNear = R0 * c - r, dFar = R0 * c + r; const d = [dNear, dFar].filter(x => x > 0);
  return { R: +R.toFixed(1), d: d.map(x => +x.toFixed(1)) };
}
function hydrogen(sp) {
  const { amp, vel } = sp; const n = amp.length;
  const out = vel.map(v => Math.abs(v) > 150);
  const xs = [], ys = []; for (let i = 0; i < n; i++) if (out[i]) { xs.push(vel[i]); ys.push(amp[i]); }
  const mx = xs.reduce((a, x) => a + x, 0) / xs.length, my = ys.reduce((a, x) => a + x, 0) / ys.length;
  let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; }); const k = sxx ? sxy / sxx : 0;
  const y = amp.map((a, i) => a - (my + k * (vel[i] - mx)));
  const base = y.filter((_, i) => out[i]); const sig = median(base.map(Math.abs)) * 1.4826 || 1e-6;
  const sm = box(y, 4); const peaks = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(sm[i] >= sm[i - 1] && sm[i] > sm[i + 1]) || sm[i] < 5 * sig) continue;
    let lo = sm[i], j = i; while (j > 0 && sm[j - 1] <= sm[i]) { j--; lo = Math.min(lo, sm[j]); } const pl = j === 0 ? sm[i] - lo : sm[i] - lo;
    let lo2 = sm[i]; j = i; while (j < n - 1 && sm[j + 1] <= sm[i]) { j++; lo2 = Math.min(lo2, sm[j]); }
    const prom = sm[i] - Math.max(j === n - 1 ? -1e9 : lo2, lo === sm[i] ? -1e9 : lo);
    if (prom >= 4 * sig) peaks.push({ i, v: +vel[i].toFixed(1), h: +sm[i].toFixed(1), sigma: +(sm[i] / sig).toFixed(0), arm: armName(sp.l, vel[i]), dist: kinDist(sp.l, vel[i]) });
  }
  peaks.sort((a, b) => b.h - a.h);
  const top = peaks.slice(0, 5).sort((a, b) => b.v - a.v);
  const em = y.map((v, i) => sm[i] > 3 * sig); let vmin = null, vmax = null; em.forEach((e, i) => { if (e) { vmin = vmin == null ? vel[i] : Math.min(vmin, vel[i]); vmax = vmax == null ? vel[i] : Math.max(vmax, vel[i]); } });
  // narrowband (Wow!-style) search: residual after removing smooth shape
  const smooth = y.map((_, i) => median(y.slice(Math.max(0, i - 5), i + 6)));
  const res = y.map((v, i) => v - smooth[i]); const rs = median(res.map(Math.abs)) * 1.4826 || 1e-6;
  const spikes = []; for (let i = 1; i < n - 1; i++) { const z = res[i] / rs; if (z > 6 && y[i] - y[i - 1] > 4 * rs && y[i] - y[i + 1] > 4 * rs) spikes.push({ i, v: +vel[i].toFixed(1), f: sp.fr ? sp.fr[i] : null, z: +z.toFixed(1) }); }
  return { y, sig: +sig.toFixed(2), peaks: top, vmin: vmin && +vmin.toFixed(0), vmax: vmax && +vmax.toFixed(0), spikes, rs };
}

function alienBranch(input) {
  const F = []; const add = (name, chance, detail, kind = 'pattern') => F.push({ name, chance, surity: chanceToSurity(chance), detail, kind });
  const extra = {};
  const raw = input.trim();
  const sal = parseSalsa(raw);
  if (sal) {
    const h = hydrogen(sal); extra.hi = { l: sal.l, b: sal.b, date: sal.date, tel: sal.tel, tint: sal.tint, ...h, y: undefined };
    extra.spectrum = { pw: h.y, fr: sal.vel, unit: 'km/s', med: 0, mad: h.sig, peaks: h.peaks.map(p => ({ at: p.i, sigma: p.sigma, kind: 'hydrogen' })).concat(h.spikes.map(p => ({ at: p.i, sigma: p.z, kind: 'narrow' }))) };
    if (h.peaks.length) add('Hydrogen line (natural, galaxy)', 1, `${sal.l != null ? 'l = ' + sal.l + '°, b = ' + sal.b + '°. ' : ''}Gas ${h.vmin} se ${h.vmax} km/s tak. Peaks: ` + h.peaks.map(p => `${p.v} km/s (${p.sigma}σ${p.arm ? ', ' + p.arm : ''}${p.dist && p.dist.d && p.dist.d.length ? ', ~' + p.dist.d.join('/') + ' kpc' : ''})`).join('; ') + '. Ye kudrati hai, message nahi.', 'natural');
    else add('Hydrogen nahi mila', 1, 'Is disha me 5σ se upar koi hydrogen peak nahi.', 'none');
    if (h.spikes.length) for (const p of h.spikes) add('Narrowband spike (Wow!-jaisa)', Math.min(1, zToChance(p.z) * sal.amp.length), `${p.z}σ, 1 channel @ ${p.v} km/s${p.f ? ' (' + (p.f / 1e6).toFixed(4) + ' MHz)' : ''}. Pehle RFI check karo: kya agle observation me bhi wahi hai?`, 'candidate');
    else add('Narrowband search: kuch nahi', 1, `Har channel ko smooth shape se compare kiya. Koi bhi 1-channel spike 6σ se upar nahi.${/on/i.test(sal.rfi) ? ' (SALSA ka RFI filter on tha.)' : ''}`, 'none');
    return { findings: F, extra };
  }
  const b = bitsOnly(raw);
  const table = parseTable(raw);
  if (table && table[0].length >= 1 && !/^[01\s]+$/.test(raw)) {
    const sp = spectrum(table); extra.spectrum = sp;
    for (const p of sp.peaks) {
      if (p.kind === 'hydrogen') add('Hydrogen line (natural, galaxy)', 1, `${p.sigma}σ, ${p.bins} bins chauda, velocity ≈ ${p.vel} km/s. Ye kudrati hai, message nahi.`, 'natural');
      else if (p.kind === 'narrow') add('Narrowband spike (Wow!-jaisa)', zToChance(p.sigma) * sp.pw.length, `${p.sigma}σ, sirf ${p.bins} bin chauda${p.fMHz ? ' @ ' + p.fMHz.toFixed(4) + ' MHz' : ''}. Pehle RFI (insaani signal) check karo.`, 'candidate');
      else add('Broad peak', zToChance(p.sigma) * sp.pw.length, `${p.sigma}σ, ${p.bins} bins. Shayad kudrati source ya interference.`, 'natural');
    }
    if (!sp.peaks.length) add('Koi peak nahi', 1, 'Spectrum me noise se upar kuch nahi mila (5σ threshold).', 'none');
    return { findings: F, extra };
  }
  const w = wowString(raw);
  if (w) { extra.wow = w; add('Intensity code (6EQUJ5-style)', w.risefall ? 1e-3 : 0.2, `Peak = ${w.peak}× noise. ${w.risefall ? 'Pehle badha, fir gira: aasmaan me tike source jaisa beam pattern.' : 'Seedha rise-fall pattern nahi hai.'} Akele ye ek reading message nahi ho sakti.`, 'candidate'); }
  if (/^[01]+$/.test(b) && b.length >= 30) {
    const ones = (b.match(/1/g) || []).length / b.length;
    const H1 = entropy([...b]); const blk = []; for (let i = 0; i + 8 <= b.length; i += 8) blk.push(b.substr(i, 8)); const H8 = blk.length > 20 ? entropy(blk) / 8 : null;
    extra.bits = b;
    if (H8 != null) { const bias = Math.min(1, blk.length / 256); if (H8 < 0.85 * bias + (1 - bias) * 0.5) add('Data random nahi hai (low entropy)', Math.pow(2, -(1 - H8) * blk.length / 4), `Har 8-bit block me entropy ${(H8 * 8).toFixed(2)}/8 bits. Random data ~8 ke paas hota.`); }
    const gs = gridScores(b); extra.grids = gs.slice(0, 6);
    if (gs.length && gs[0].z > 4) { const g = gs[0]; add(`Picture grid ${g.w}×${g.h}`, zToChance(g.z) * gs.length, `Upar-neeche ki lines milti hain (z = ${g.z}).${g.semiprime ? ' Length do primes ka gunafal hai: Arecibo jaisa sanket.' : ''}`, 'candidate'); }
    else if (gs.some(g => g.semiprime)) { const g = gs.find(x => x.semiprime); add(`Length = ${g.w}×${g.h} (do primes)`, 1 / 20, 'Grid me lagakar dekho, lekin lines ka koi strong pattern nahi mila.'); }
    const per = period(b); if (per && per.z > 5) add(`Repeat pattern har ${per.lag} bits`, zToChance(per.z) * 400, `z = ${per.z.toFixed(1)}`);
    const runs = runsOfOnes(b); if (runs.length >= 4) for (const t of seqTests(runs)) add('1s ke jhund: ' + t.name, t.chance, t.detail || runs.slice(0, 10).join(', '), 'candidate');
    if (!F.length) add('Koi structure nahi', 1, `Bits me ${Math.round(ones * 100)}% ones, entropy ${H1.toFixed(2)}. Random noise jaisa.`, 'none');
  }
  const n = nums(raw);
  if (n && !/^[01\s]+$/.test(raw)) { for (const t of seqTests(n)) add(t.name, t.chance, t.detail || n.slice(0, 10).join(', '), 'candidate'); if (!F.length && n.length >= 4) add('Koi maths pattern nahi', 1, 'Primes, ginti, squares, Fibonacci, powers: kuch match nahi hua.', 'none'); }
  return { findings: F.sort((a, b) => b.surity - a.surity), extra };
}

function analyze(input) {
  const full = String(input || ''); const text = full.slice(0, 20000);
  const human = (/^#\s*Origin|frequency|amplitude/im.test(text) && text.length > 3000) ? [] : humanBranch(text);
  const alien = alienBranch(full.slice(0, 400000));
  const bh = human[0], ok = alien.findings.filter(f => f.kind !== 'natural' && f.kind !== 'none'); const ba = ok.find(f => f.kind === 'candidate' && f.surity >= ok[0].surity - 10) || ok[0];
  let verdict;
  const hs = bh ? bh.surity : 0, as = ba ? ba.surity : 0;
  if (hs >= 60 && hs >= as) verdict = { branch: 'Human-code', surity: hs, title: 'Message mila', text: bh.text, path: bh.path };
  else if (as >= 60) verdict = { branch: 'Alien/maths', surity: as, title: ba.name, text: ba.detail };
  else { const nat = alien.findings.find(f => f.kind === 'natural'); verdict = { branch: '—', surity: Math.max(hs, as), title: 'Koi pakka message nahi', text: nat ? 'Hydrogen (kudrati) mila. Koi narrowband ya maths pattern nahi.' : 'Abhi tak sirf noise ya kamzor pattern.' }; }
  verdict.label = verdict.surity >= 85 ? 'Bahut strong' : verdict.surity >= 60 ? 'Strong' : verdict.surity >= 30 ? 'Kamzor sanket' : 'Noise';
  return { verdict, human, alien };
}

const api = { parseSalsa, hydrogen, kinDist, init, analyze, surity, humanBranch, alienBranch, spectrum, isPrime, quadAvg, letters, gridScores, fromMorse, MORSE };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
