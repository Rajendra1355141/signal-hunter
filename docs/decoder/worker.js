importScripts('engine.js');
let ready = fetch('ngrams.json').then(r => r.json()).then(ng => self.Engine.init(ng));
self.onmessage = async e => {
  try { await ready; const r = self.Engine.analyze(e.data.text); self.postMessage({ id: e.data.id, result: r }); }
  catch (err) { self.postMessage({ id: e.data.id, error: String(err && err.message || err) }); }
};
