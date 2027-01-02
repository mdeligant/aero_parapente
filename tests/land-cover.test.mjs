import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
const M = new Function(
  ['engine', 'landcover', 'thermal', 'conditions'].map((f) => read(`js/${f}.js`)).join('\n') +
    ';return {LAND_COVERS, COVER_COUNT, coverSettings, classifyCover, coverCoefficients, computeBreezes, heatFlux, TYPICAL_CONDITIONS, cleanCondition}',
)();
const T = (id) => M.LAND_COVERS.findIndex((t) => t.id == id);
const N = 81;
const la = 47.3;
const lo = 4.9;
const o = { highCloud: 0, low: 0, stab: 'moyen', humid: 'normal', crops: 'vertes', bareTrees: false };
const coverMap = (f) => {
  const A = new Uint8Array(N * N * M.COVER_COUNT);
  for (let c = 0; c < N * N; c++) {
    A[c * M.COVER_COUNT + T(f(c % N, (c / N) | 0))] = 16;
  }
  return A;
};
const flat = new Float32Array(N * N).fill(300);
const compute = (covers, hour = 13, op = o) =>
  M.computeBreezes({ Z: flat, N, dx: 20, rings: [], la, lo, ms: Date.UTC(2026, 6, 10, hour), o: op, covers });
const mean = (A, a, b) => {
  let s = 0;
  let n = 0;
  for (let j = 20; j < 60; j++) {
    for (let i = a; i < b; i++) {
      s += A[j * N + i];
      n++;
    }
  }
  return s / n;
};

test('reading the map: colours recognised, edges and transparency ignored', () => {
  const px = new Uint8ClampedArray(4 * 4 * 4);
  const put = (i, c) => px.set([...c, 255], i * 4);
  for (let i = 0; i < 16; i++) {
    put(i, M.LAND_COVERS[T(i % 4 < 2 ? 'broadleaf' : 'crops')].rgb);
  }
  put(0, [77, 146, 40]);
  put(1, [149, 176, 63]);
  px.fill(0, 15 * 4);
  const A = M.classifyCover(px, 2, 2);
  assert.equal(A[T('broadleaf')], 3);
  assert.equal(A[M.COVER_COUNT + T('crops')], 4);
  assert.equal(A[3 * M.COVER_COUNT + T('crops')], 3);
});
test('short grass everywhere = uniform setting', () => {
  const a = compute(null);
  const b = compute([coverMap(() => 'grass')]);
  assert.ok(Math.abs(a.J.H - b.J.H) < 1 && Math.abs(mean(a.Q, 20, 60) - mean(b.Q, 20, 60)) < 1);
});
test('afternoon: ripe crops, ploughed land and rock heat more than the forest, water hardly at all', (t) => {
  const R = compute([coverMap((i) => (i < 40 ? 'broadleaf' : 'crops'))], 13, { ...o, crops: 'mures' });
  const f = mean(R.Q, 5, 30);
  const c = mean(R.Q, 50, 75);
  t.diagnostic(
    `heat flux: forest ${f.toFixed(0)}, ripe crops ${c.toFixed(0)} W/m²; w* ${mean(R.W, 5, 30).toFixed(2)} and ${mean(R.W, 50, 75).toFixed(2)} m/s`,
  );
  assert.ok(c > 1.5 * f && f > 30);
  const g = M.coverSettings(o);
  const heat = (id) => M.heatFlux(900, { highCloud: 0, low: 0, humid: 'normal' }, g[T(id)][0], g[T(id)][1]);
  assert.ok(
    heat('rock') > heat('grass') &&
      heat('ploughed') > heat('crops') &&
      heat('grass') > heat('broadleaf') &&
      heat('water') < 25,
  );
});
test('evening: the forest still gives heat while the field cools', (t) => {
  const R = compute([coverMap((i) => (i < 40 ? 'broadleaf' : 'crops'))], 19.25);
  const f = mean(R.Q, 5, 30);
  const c = mean(R.Q, 50, 75);
  t.diagnostic(`9:15 pm: forest ${f.toFixed(0)}, field ${c.toFixed(0)} W/m²`);
  assert.ok(f > 0 && c < 0);
});
test('the area sets the ceiling; unknown cell = average', (t) => {
  const dry = compute([coverMap(() => 'crops')], 13, { ...o, crops: 'mures', humid: 'sec' });
  const wood = compute([coverMap(() => 'broadleaf')]);
  t.diagnostic(`ceiling: ripe and dry fields ${dry.J.zi.toFixed(0)} m, forest ${wood.J.zi.toFixed(0)} m`);
  assert.ok(dry.J.zi > 1.15 * wood.J.zi && dry.J.zi < 3000);
  const A = coverMap(() => 'grass');
  A.fill(0, 0, M.COVER_COUNT);
  const C = M.coverCoefficients(A, N, M.coverSettings(o)).C;
  assert.ok(Math.abs(C[1][0] - C[1][5]) < 1e-6);
  assert.equal(M.coverCoefficients(new Uint8Array(N * N * M.COVER_COUNT), N, M.coverSettings(o)), null);
});
test('conditions: typical ones complete and valid, doubtful values left out', () => {
  for (const c of M.TYPICAL_CONDITIONS) {
    const r = M.cleanCondition(c);
    for (const k of ['vm', 'vr', 'jour', 'jh', 'jv', 'jb', 'js', 'jm', 'jc']) {
      assert.equal(r[k], c[k], `${c.id} ${k}`);
    }
  }
  assert.equal(new Set(M.TYPICAL_CONDITIONS.map((c) => c.id)).size, M.TYPICAL_CONDITIONS.length);
  assert.deepEqual(
    M.cleanCondition({
      vm: 900,
      vr: 3,
      js: 'x',
      jm: ['sec'],
      jour: '02-31',
      jh: 14.26,
      deg: 360,
      jv: NaN,
      z: 1,
    }),
    { vm: 50, vr: 50, jour: '02-28', jh: 14.5, deg: 0 },
  );
  assert.deepEqual(M.cleanCondition(null), {});
});
