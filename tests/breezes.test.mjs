import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
const M = new Function(
  read('js/engine.js') +
    read('js/landcover.js') +
    read('js/thermal.js') +
    ';return {sunPosition, radiation, dayState, insolation, computeBreezes, breezeSampler, bilinear, RAD}',
)();
const N = 161;
const la = 47.3;
const lo = 4.9;
const o = [0, 0, 0];
const clearSky = { highCloud: 0, low: 0, stab: 'moyen', humid: 'normal' };
const terrain = (f) =>
  Float32Array.from({ length: N * N }, (_, c) => f(((c % N) - 80) * 20, (((c / N) | 0) - 80) * 20));
// north-south ridge of 200 m
const ridge = terrain((x) => 300 + (Math.abs(x) < 600 ? 100 * (1 + Math.cos((Math.PI * x) / 600)) : 0));
const compute = (Z, ms, op = clearSky) => M.computeBreezes({ Z, N, dx: 20, rings: [], la, lo, ms, o: op });
const noon = Date.UTC(2026, 5, 21, 11, 42);
const morning = Date.UTC(2026, 5, 21, 7, 0);

test('sun: height at the solstices and azimuth at noon', () => {
  const e = M.sunPosition(noon, la, lo);
  const h = M.sunPosition(Date.UTC(2026, 11, 21, 11, 38), la, lo);
  assert.ok(Math.abs(e.h / M.RAD - (90 - la + 23.44)) < 0.2, `summer ${e.h / M.RAD}`);
  assert.ok(Math.abs(h.h / M.RAD - (90 - la - 23.44)) < 0.2, `winter ${h.h / M.RAD}`);
  assert.ok(Math.abs(Math.abs(e.az / M.RAD) - 180) < 3);
  assert.ok(
    M.sunPosition(morning, la, lo).az / M.RAD > 70 && M.sunPosition(morning, la, lo).az / M.RAD < 110,
  );
});
test('radiation and ceiling: orders of magnitude, effect of clouds and stability', (t) => {
  const ms = Date.UTC(2026, 5, 21, 13);
  const J = M.dayState(ms, la, lo, clearSky);
  t.diagnostic(
    `21 June, 3 pm: ${J.G.toFixed(0)} W/m², heat flux ${J.H.toFixed(0)} W/m², ceiling ${J.zi.toFixed(0)} m`,
  );
  assert.ok(J.G > 780 && J.G < 1000 && J.zi > 1000 && J.zi < 2500);
  const hazy = M.dayState(ms, la, lo, { ...clearSky, highCloud: 0.8 });
  const st = M.dayState(ms, la, lo, { ...clearSky, stab: 'stable' });
  const winter = M.dayState(Date.UTC(2026, 11, 21, 13), la, lo, clearSky);
  t.diagnostic(
    `high clouds 80%: ${hazy.G.toFixed(0)} W/m², ${hazy.zi.toFixed(0)} m; stable ${st.zi.toFixed(0)} m; December ${winter.G.toFixed(0)} W/m², ${winter.zi.toFixed(0)} m`,
  );
  assert.ok(hazy.G < 0.75 * J.G && hazy.zi < J.zi && st.zi < J.zi && winter.zi < 0.6 * J.zi);
});
test('flat ground: no breeze', () => {
  const s = M.breezeSampler(
    compute(
      terrain(() => 300),
      noon,
    ).S,
  );
  s(80, 80, 320, o);
  assert.ok(Math.hypot(...o) < 1e-3);
});
test('ridge at noon: upslope breezes on both sides, convergence at the top', (t) => {
  const terrain = compute(ridge, noon);
  const s = M.breezeSampler(terrain.S);
  s(65, 80, M.bilinear(ridge, N, 65, 80) + 15, o);
  const west = o[0];
  s(95, 80, M.bilinear(ridge, N, 95, 80) + 15, o);
  const east = o[0];
  s(80, 80, 540, o);
  t.diagnostic(
    `west ${west.toFixed(2)}, east ${east.toFixed(2)} m/s; lift above the top ${o[2].toFixed(2)} m/s; w* ${terrain.W[80 * N + 95].toFixed(2)}`,
  );
  assert.ok(west > 0.4 && east < -0.4 && Math.abs(west + east) < 0.35 && o[2] > 0.2 && o[2] < 3);
});
test('morning: the east slope heats and blows more; night: the breeze flows down', (t) => {
  const terrain = compute(ridge, morning);
  const s = M.breezeSampler(terrain.S);
  s(95, 80, M.bilinear(ridge, N, 95, 80) + 15, o);
  const east = -o[0];
  s(65, 80, M.bilinear(ridge, N, 65, 80) + 15, o);
  const west = o[0];
  assert.ok(terrain.G[80 * N + 95] > 1.5 * terrain.G[80 * N + 65]);
  const n = M.breezeSampler(compute(ridge, Date.UTC(2026, 5, 21, 0)).S);
  n(65, 80, M.bilinear(ridge, N, 65, 80) + 15, o);
  t.diagnostic(`9 am: east ${east.toFixed(2)}, west ${west.toFixed(2)}; 2 am: west ${o[0].toFixed(2)} m/s`);
  assert.ok(east > west && o[0] < -0.2);
});
const L = new Function(
  read('js/engine.js') +
    read('js/landcover.js') +
    read('js/thermal.js') +
    ';return {findLakes, unitLakeBreeze, breezeSampler, solve3D, COVER_COUNT, LAND_COVERS}',
)();
const water = L.LAND_COVERS.findIndex((t) => t.id == 'water');
const ref = (Z) => L.solve3D(Z, N, 20, { axis: 0, iter: 8 });
const coverMap = (f) => {
  const A = new Float32Array(N * N * L.COVER_COUNT);
  for (let c = 0; c < N * N; c++) {
    A[c * L.COVER_COUNT + (f(((c % N) - 80) * 20, (((c / N) | 0) - 80) * 20) ? water : 0)] = 1;
  }
  return A;
};
test('lake breeze: blows towards all shores, 1 m/s at the edge, then weakens', () => {
  const Z = terrain(() => 450);
  const covers = [coverMap((x, y) => Math.hypot(x, y) < 600)];
  const S = L.unitLakeBreeze({ Z, N, dx: 20, rings: [], covers }, 0.25);
  const s = L.breezeSampler({ ...ref(Z), f: [S] });
  const v = (x, y) => {
    s(80 + x / 20, 80 + y / 20, 500, o);
    return [...o];
  };
  for (const [a, b] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const r = v(a * 700, b * 700);
    const p = r[0] * a + r[1] * b;
    assert.ok(p > 0.7 && p < 1.4, `shore ${a},${b}: ${p.toFixed(2)}`);
  }
  assert.ok(Math.hypot(...v(0, 0).slice(0, 2)) < 0.15, 'calm in the middle');
  assert.ok(v(0, 0)[2] < 0, 'sinking air over the lake');
  assert.ok(v(1400, 0)[0] < v(700, 0)[0]);
});
test('lake breeze: neither river nor pond', () => {
  const Z = terrain(() => 450);
  assert.equal(
    L.findLakes(
      coverMap((x, y) => Math.abs(y) < 90),
      Z,
      N,
      20,
    ),
    null,
  );
  assert.equal(
    L.findLakes(
      coverMap((x, y) => Math.hypot(x, y) < 200),
      Z,
      N,
      20,
    ),
    null,
  );
  assert.ok(L.unitLakeBreeze({ Z, N, dx: 20, rings: [], covers: [coverMap(() => false)] }, 0.25).noLake);
});
