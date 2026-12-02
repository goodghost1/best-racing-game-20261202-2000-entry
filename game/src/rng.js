// Seeded randomness for Sunset Coast GP: every roll in the game comes from one
// mulberry32 stream per system, so a fixed seed replays the exact same race.
// Nothing here reads Math.random, Date.now or any other unseeded source.
export function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return {
    // Next float in [0, 1).
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    // Integer in [0, n).
    below(n) {
      return Math.floor(this.next() * n);
    },
    // Float in [min, max).
    range(min, max) {
      return min + this.next() * (max - min);
    },
    // One item from an array.
    pick(items) {
      return items[this.below(items.length)];
    },
  };
}

// A child stream derived from a parent roll, so adding a roll to one system never
// reshuffles another system's sequence.
export function childRng(parent, salt) {
  return makeRng((Math.floor(parent.next() * 0xffffffff) ^ (salt * 0x9e3779b9)) >>> 0);
}
