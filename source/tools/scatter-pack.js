/**
 * Pure scatter packing shared by the build (home-layout) and the browser.
 * Coordinates are relative to the inner board (padX is applied by the caller).
 *
 * Photos share exact horizontal baselines (shelf tops). Width, X lean, and tilt
 * stay irregular so the collage still feels scattered — only the rows lock.
 */

function unitRand(seed) {
  let t = (seed >>> 0) + 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function itemSeed(key, index) {
  const text = String(key || index);
  let h = 2166136261 ^ (index * 2654435761);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * @param {Array<{ key: string, ratio: number }>} items
 * @param {{ boardW: number, homeMobile?: boolean }} options
 * @returns {{ height: number, boxes: Array<{ left: number, top: number, width: number, height: number, rotate: number, key: string }> }}
 */
function packScatter(items, options) {
  const boardW = Math.max(160, options.boardW || 1000);
  const homeMobile = !!options.homeMobile;
  const gutter = homeMobile ? 8 : 7;
  const fracs = homeMobile
    ? [0.48, 0.38, 0.42, 0.32, 0.5, 0.36, 0.44, 0.3, 0.46, 0.4, 0.34, 0.28]
    : [0.36, 0.26, 0.3, 0.22, 0.4, 0.28, 0.32, 0.24, 0.42, 0.28, 0.3, 0.22];
  const placed = [];
  const BAND = 128;
  const bands = Object.create(null);
  let maxBottom = 0;
  const step = Math.max(homeMobile ? 5 : 6, gutter - (homeMobile ? 2 : 0));
  const boxes = [];
  const shelves = [];
  let sizeDeck = [];
  let sizeDeckPos = 0;

  function shuffleSizeDeck(round) {
    const deck = fracs.slice();
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(unitRand((0x2f1bbcdc ^ (round * 0x9e3779b9) ^ (i * 0x85ebca6b)) >>> 0) * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck;
  }

  function bandOf(y) {
    return (y / BAND) | 0;
  }

  function addPlaced(box) {
    placed.push(box);
    const a = bandOf(box.top);
    const b = bandOf(box.bottom);
    for (let i = a; i <= b; i++) {
      if (!bands[i]) bands[i] = [];
      bands[i].push(box);
    }
  }

  function collides(left, top, w, h) {
    const right = left + w;
    const bottom = top + h;
    const a = bandOf(Math.max(0, top - gutter));
    const b = bandOf(bottom + gutter);
    for (let i = a; i <= b; i++) {
      const list = bands[i];
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        const p = list[j];
        if (
          left < p.right + gutter &&
          right + gutter > p.left &&
          top < p.bottom + gutter &&
          bottom + gutter > p.top
        ) {
          return true;
        }
      }
    }
    return false;
  }

  items.forEach((item, index) => {
    const seed = itemSeed(item.key, index);
    const r0 = unitRand(seed);
    const r1 = unitRand(seed ^ 0x9e3779b9);
    const r2 = unitRand(seed ^ 0x85ebca6b);
    const r3 = unitRand(seed ^ 0xc2b2ae35);

    // Same big/mid/small palette, but deal from a shuffled deck each round of 12.
    if (!homeMobile && sizeDeckPos >= sizeDeck.length) {
      sizeDeck = shuffleSizeDeck((index / fracs.length) | 0);
      sizeDeckPos = 0;
    }
    let frac = homeMobile ? 0.36 + r0 * 0.28 : sizeDeck[sizeDeckPos++];
    if (!homeMobile) {
      frac *= 0.92 + r0 * 0.16; // about ±8% around the palette value
      if (r3 > 0.85) {
        frac = fracs[Math.floor(r1 * fracs.length) % fracs.length] * (0.94 + r2 * 0.12);
      }
    }
    let itemW = Math.round(boardW * frac);
    itemW = Math.max(homeMobile ? 132 : 140, Math.min(boardW, itemW));
    const ratio = item.ratio > 0 ? item.ratio : 2 / 3;
    const itemH = Math.max(1, Math.round(ratio * itemW));
    const lean = homeMobile ? 0.02 + r1 * 0.9 : index % 2 === 0 ? 0.06 : 0.58;
    const prefer = Math.round(lean * Math.max(1, boardW - itemW));

    const lefts = [];
    const seenLeft = Object.create(null);
    function pushLeft(x) {
      const left = Math.max(0, Math.min(boardW - itemW, Math.round(x)));
      if (seenLeft[left]) return;
      seenLeft[left] = 1;
      lefts.push(left);
    }
    pushLeft(prefer);
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      pushLeft(p.right + gutter);
      pushLeft(p.left - gutter - itemW);
    }
    for (let x = 0; x <= boardW - itemW; x += step) pushLeft(x);
    if (homeMobile && r3 > 0.45 && lefts.length > 1) {
      const head = lefts[0];
      const rest = lefts.slice(1).reverse();
      lefts.length = 0;
      lefts.push(head);
      for (let i = 0; i < rest.length; i++) lefts.push(rest[i]);
    }

    function fitOnTop(top) {
      for (let o = 0; o < lefts.length; o++) {
        const left = lefts[o];
        if (!collides(left, top, itemW, itemH)) return { left, top };
      }
      return null;
    }

    // Prefer existing shelves so neighbors share the exact same top.
    let best = null;
    for (let s = shelves.length - 1; s >= 0 && !best; s -= 1) {
      best = fitOnTop(shelves[s]);
    }
    if (!best) {
      const top = shelves.length ? maxBottom + gutter : 0;
      shelves.push(top);
      best = fitOnTop(top) || { left: prefer, top };
    }

    const rotate = homeMobile
      ? r0 * 7.2 - 3.6 + (r3 * 1.4 - 0.7)
      : ((index % 7) - 3) * 1.15;
    const right = best.left + itemW;
    const bottom = best.top + itemH;
    addPlaced({ left: best.left, top: best.top, right, bottom });
    if (bottom > maxBottom) maxBottom = bottom;
    boxes.push({
      key: item.key,
      left: best.left,
      top: best.top,
      width: itemW,
      height: itemH,
      rotate: Math.round(rotate * 100) / 100,
    });
  });

  return {
    height: Math.max(0, maxBottom + gutter + 16),
    boxes,
  };
}

module.exports = { packScatter };
