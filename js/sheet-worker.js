// Scan, scoresheet: the heavy work runs here, off the page's thread, so the
// screen stays alive while the networks work (several seconds on a phone).
// js/sheet-ui.js starts one worker to cut the photo, then several to read the
// boxes side by side.
//
// { cmd: 'cut', img: ImageData-like }  ->  { tables, boxes: [{ box, quad }] }
//   every move box in ply order (white 1, black 1, ...), 160x56 grey, with
//   the four photo corners it was taken from.
// { cmd: 'read', ids, boxes }  ->  { step }* then { ids, lps }
//   the reader's 40x31 letter scores for each box.
// Any failure: { error }.
import { loadWeights, findRules, readBox } from './sheet-net.js';
import { tablesFromMasks, cutBoxes, shrink, toGrey } from './sheet-cells.js';

self.onmessage = async e => {
  try {
    await loadWeights(new URL('../models/', import.meta.url).href);
    const m = e.data;
    if (m.cmd === 'cut') {
      const { width: iw, height: ih, data } = m.img;
      const grey = toGrey(data, iw * ih);
      const { hor, ver } = findRules(shrink(grey, iw, ih));
      const tables = tablesFromMasks(hor, ver);
      const boxes = tables.length ? cutBoxes(grey, iw, ih, tables) : [];
      self.postMessage({ tables: tables.length, boxes }, boxes.map(b => b.box.buffer));
      return;
    }
    const lps = [];
    for (let k = 0; k < m.boxes.length; k++) {
      lps.push(readBox(m.boxes[k]));
      self.postMessage({ step: 1 });
    }
    self.postMessage({ ids: m.ids, lps });
  } catch (err) {
    self.postMessage({ error: String(err && err.message || err) });
  }
};
