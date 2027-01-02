import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(`../docs/js/${f}`, import.meta.url), 'utf8');
const terrain = read('app/terrain.js');
// The part of terrain.js about cells and memory, run without a page
const part = terrain.slice(terrain.indexOf('const ZONE_SIZES'), terrain.indexOf('async function loadZone('));
const tools = (memory, phone) =>
  new Function(
    'localStorage',
    'matchMedia',
    'navigator',
    'addEventListener',
    part + ';return {ZONE_SIZES, allowedCells, coarseningFactor, LARGE_GRID}',
  )(
    { getItem: () => null, setItem() {}, removeItem() {} },
    () => ({ matches: phone }),
    { deviceMemory: memory },
    () => {},
  );

test('cells offered: the zone can be divided, reduced grid of 401 points at most', () => {
  const { ZONE_SIZES, coarseningFactor, LARGE_GRID } = tools(8, false);
  for (const [side, L] of Object.entries(ZONE_SIZES)) {
    for (const s of L) {
      const n = side / s + 1;
      assert.ok(Number.isInteger(n) && n <= 641, `${side} / ${s}`);
      const q = coarseningFactor(n);
      assert.equal((n - 1) % q, 0);
      assert.ok((n - 1) / q + 1 <= LARGE_GRID);
      assert.equal(q > 1, n > LARGE_GRID);
    }
  }
});
test('fine cells: offered on a computer, removed if memory is short, default cell always there', () => {
  assert.ok(tools(8, false).allowedCells(3200).includes(5));
  assert.ok(tools(undefined, false).allowedCells(3200).includes(5));
  assert.ok(!tools(4, true).allowedCells(3200).includes(5));
  assert.ok(!tools(undefined, true).allowedCells(1600).includes(2.5));
  for (const m of [0.5, 1, 2, 4, 8]) {
    for (const phone of [true, false]) {
      const o = tools(m, phone);
      for (const c in o.ZONE_SIZES) {
        assert.ok(o.allowedCells(c).includes(o.ZONE_SIZES[c][0]));
      }
    }
  }
});
