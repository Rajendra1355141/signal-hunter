// Runs the Human-code + Alien/maths decoder engine on payloads extracted from signals.
// stdin: JSON [{id, payloads: [text, ...]}]  ->  stdout: JSON [{id, best: {...}}]
const path = require('path');
const E = require(path.join(__dirname, '..', 'docs', 'decoder', 'engine.js'));
E.init(require(path.join(__dirname, '..', 'docs', 'decoder', 'ngrams.json')));
let input = '';
process.stdin.on('data', d => input += d);
process.stdin.on('end', () => {
  const items = JSON.parse(input || '[]'); const out = [];
  for (const it of items) {
    let best = null;
    for (const p of it.payloads || []) {
      if (!p || p.length < 4) continue;
      let r; try { r = E.analyze(p); } catch (e) { continue; }
      const v = r.verdict;
      const cand = { payload: p.slice(0, 200), surity: v.surity, label: v.label, branch: v.branch, title: v.title, text: (v.text || '').slice(0, 300),
                     path: (v.path || []).map(x => x.name + (x.note ? ' (' + x.note + ')' : '')) };
      if (!best || cand.surity > best.surity) best = cand;
    }
    out.push({ id: it.id, best });
  }
  process.stdout.write(JSON.stringify(out));
});
