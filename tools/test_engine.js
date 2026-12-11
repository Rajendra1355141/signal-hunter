// Quick self-test of the decoder engine (runs in CI after ngrams are built).
const E = require('../docs/decoder/engine.js'); E.init(require('../docs/decoder/ngrams.json'));
const shift = (t, k) => t.replace(/[A-Z]/g, c => String.fromCharCode((c.charCodeAt(0) - 65 + k) % 26 + 65));
const msg = 'WE ARE NOT ALONE IN THIS UNIVERSE AND THE SIGNAL CAME FROM THE STARS NEAR SAGITTARIUS';
const rnd = n => Array.from({ length: n }, () => String.fromCharCode(65 + Math.random() * 26 | 0)).join('');
const cases = { caesar: shift(msg, 7), base64rot: Buffer.from(shift(msg, 3)).toString('base64'), morse: '... --- ... / .-- . / ... . . / -.-- --- ..-', primes: '2 3 5 7 11 13 17 19 23', noise: rnd(150) };
let fail = 0;
for (const [k, v] of Object.entries(cases)) { const r = E.analyze(v); console.log(k.padEnd(10), String(r.verdict.surity).padStart(3) + '%', r.verdict.branch, '|', (r.verdict.text || '').slice(0, 60));
  if (k === 'noise' ? r.verdict.surity > 30 : r.verdict.surity < 60) fail++; }
if (fail) { console.log('FAILED', fail); process.exit(1); } else console.log('ALL OK');
