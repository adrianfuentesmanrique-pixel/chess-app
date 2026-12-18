// Scan, real board: the reading runs here, off the page's thread, so the
// gold scanning line keeps moving while the network works (several seconds
// on a phone). In: { img: ImageData-like, corners }. Out: the reading, or
// { error }.
import { loadBoardWeights, readBoard } from './board-photo.js';

self.onmessage = async e => {
  try {
    await loadBoardWeights(new URL('../models/board-net', import.meta.url).href);
    self.postMessage(readBoard(e.data.img, e.data.corners));
  } catch (err) {
    self.postMessage({ error: String(err && err.message || err) });
  }
};
