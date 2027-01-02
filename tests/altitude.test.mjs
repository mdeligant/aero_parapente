import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
const M = new Function(
  read('js/engine.js') +
    read('js/landcover.js') +
    read('js/thermal.js') +
    ';return {solve3D, sampler, shelterBelowRidges, penetrationDepth, ALOFT_FACTOR, windVector, computeBreezes, breezeSampler, bilinear}',
)();
const N = 121;
const dx = 60;
const o = [0, 0, 0];
// north-south valley, floor at 1000 m, ridges at 2500 m, 4 km apart
const Z = Float32Array.from({ length: N * N }, (_, c) => {
  const x = Math.abs(((c % N) - 60) * dx);
  return 1000 + 1500 * Math.min(1, Math.max(0, (x - 300) / 1700));
});
const S = M.sampler(M.solve3D(Z, N, dx), Z);
const G = { Z, N, dx };
const windAt = (e, d, x, z) => {
  const [a, b] = M.windVector(d);
  M.shelterBelowRidges(S, G, e)(x, 60, z, a, b, o);
  return Math.hypot(o[0], o[1]) * M.ALOFT_FACTOR;
};

test('penetration depth: grows with the wind, shrinks with stability', () => {
  assert.ok(
    M.penetrationDepth(10, 'stable') < M.penetrationDepth(10, 'moyen') &&
      M.penetrationDepth(10, 'moyen') < M.penetrationDepth(10, 'instable'),
  );
  assert.ok(M.penetrationDepth(5, 'moyen') < M.penetrationDepth(10, 'moyen'));
});
test('cross wind: sheltered valley floor, exposed ridge; wind along the axis: the valley stays windy', (t) => {
  const e = M.penetrationDepth(30 / 3.6, 'moyen');
  const floor = windAt(e, 270, 60, 1100);
  const ridge = windAt(e, 270, 95, 2700);
  const along = windAt(e, 180, 60, 1100);
  t.diagnostic(
    `for 1 m/s aloft: floor ${floor.toFixed(2)}, ridge ${ridge.toFixed(2)}, floor with wind along the axis ${along.toFixed(2)}`,
  );
  assert.ok(floor < 0.2 && ridge > 0.7 && along > 3 * floor);
  assert.ok(windAt(M.penetrationDepth(70 / 3.6, 'moyen'), 270, 60, 1100) > 1.5 * floor);
});
test('valley breeze: strength as asked on the floor, almost nothing above the ridges', (t) => {
  const p = {
    Z,
    N,
    dx,
    rings: [],
    la: 45,
    lo: 6,
    ms: Date.UTC(2026, 6, 10, 0),
    o: { highCloud: 0, low: 0, stab: 'moyen', humid: 'normal' },
  };
  const v = (q, z) => {
    M.breezeSampler(q.S)(60, 60, z, o);
    return [...o];
  };
  const without = M.computeBreezes(p);
  const withBreeze = M.computeBreezes({ ...p, valley: { v: 5, deg: 180 } });
  const low = v(withBreeze, 1050)[1] - v(without, 1050)[1];
  const high = v(withBreeze, 3000)[1] - v(without, 3000)[1];
  t.diagnostic(`northwards: ${(-low).toFixed(1)} m/s on the floor, ${(-high).toFixed(1)} m/s at 3000 m`);
  assert.ok(Math.abs(-low - 5) < 1 && Math.abs(high) < 1);
});
test('no weather wind: the valley breeze climbs the slope it hits, more so in unstable air', (t) => {
  // valley closed to the north by a slope
  const M2 = (x, y) => 1000 + 1200 * Math.min(1, Math.max(0, (-y - 500) / 2500));
  const Z = Float32Array.from({ length: N * N }, (_, c) => M2(0, (((c / N) | 0) - 60) * dx));
  const w = (stab) => {
    const p = {
      Z,
      N,
      dx,
      rings: [],
      la: 45,
      lo: 6,
      ms: Date.UTC(2026, 6, 10, 13),
      o: { highCloud: 0, low: 0, stab, humid: 'normal' },
      valley: { v: 5, deg: 180 },
    };
    M.breezeSampler(M.computeBreezes(p).S)(60, 40, M.bilinear(Z, N, 60, 40) + 50, o);
    return o[2];
  };
  const s = w('stable');
  const i = w('instable');
  t.diagnostic(`stable air ${s.toFixed(2)}, unstable ${i.toFixed(2)} m/s`);
  assert.ok(s > 0.2 && i > s && i < 3);
});
test('breeze rotors: found behind the relief, along the breeze, as for the wind', (t) => {
  const F = new Function(
    read('js/engine.js') +
      ';return {breezeLeeSources, breezeWakeAt, leeSources, wakeAt, solve3D, sampler, bilinear}',
  )();
  const n = 121;
  const d = 20;
  const r = [0, 0, 0, 0, 0];
  const r2 = [0, 0, 0, 0, 0];
  const C = Float32Array.from({ length: n * n }, (_, c) => {
    const x = Math.abs(((c % n) - 60) * d);
    return 300 + (x < 400 ? 75 * (1 + Math.cos((Math.PI * x) / 400)) : 0);
  }); // north-south ridge of 150 m
  const s = F.sampler(F.solve3D(C, n, d), C);
  const field = (x, y, z, q) => {
    s(x, y, z, 5, 0, q);
    return q;
  };
  const L = F.breezeLeeSources(C, n, d, field); // westerly breeze of 5 m/s
  const east = F.breezeWakeAt(C, n, d, L, 75, 60, F.bilinear(C, n, 75, 60) + 50, r, 4000)[0];
  const west = F.breezeWakeAt(C, n, d, L, 45, 60, F.bilinear(C, n, 45, 60) + 50, r, 4000)[0];
  const ref =
    5 * F.wakeAt(C, n, d, F.leeSources(C, n, d, s, 270), 75, 60, F.bilinear(C, n, 75, 60) + 50, r2, 4000)[0];
  t.diagnostic(
    `to the east ${east.toFixed(2)} m/s (same wind ${ref.toFixed(2)}), to the west ${west.toFixed(2)}`,
  );
  assert.ok(east > 0.5 && Math.abs(east / ref - 1) < 0.1 && west < 0.1);
});
test('Venturi: found in the narrows, not in the wide valley nor on the plain', (t) => {
  const F = new Function(read('js/engine.js') + ';return {valleyNarrowing}')();
  // east-west valley, 3 km wide then 600 m
  const halfWidth = (x) => (x < 0 ? 1500 : x > 2000 ? 300 : 1500 - (1200 * x) / 2000);
  const alt = (i, j) => 800 + Math.min(1200, Math.max(0, Math.abs(j * 50) - halfWidth(i * 50)) * 1);
  const direction = (x, y, o) => {
    o[0] = 1;
    o[1] = 0;
    return true;
  };
  const g = F.valleyNarrowing(alt, 50, 50, 0, 900, 1, 0, direction);
  const wide = F.valleyNarrowing(alt, 50, -40, 0, 900, 1, 0, direction);
  const back = F.valleyNarrowing(alt, 50, 50, 0, 900, -1, 0, (x, y, o) => {
    o[0] = -1;
    o[1] = 0;
    return true;
  });
  t.diagnostic(`narrows x${g.f.toFixed(2)}, ${g.w} m wide`);
  assert.ok(g.f > 1.5 && g.f <= 2 && g.w < 1100 && wide === null && back === null);
  assert.equal(
    F.valleyNarrowing(() => 300, 50, 0, 0, 400, 1, 0, direction),
    null,
  );
});
test('in the lee: full danger near the relief, then fading with distance', (t) => {
  const F = new Function(
    read('js/engine.js') + ';return {leeSources, wakeAt, solve3D, sampler, bilinear, severity}',
  )();
  const n = 161;
  const d = 20;
  const r = [0, 0, 0, 0, 0, 0];
  const H = 150;
  const C = Float32Array.from({ length: n * n }, (_, c) => {
    const x = Math.abs(((c % n) - 30) * d);
    return 300 + (x < 400 ? (H / 2) * (1 + Math.cos((Math.PI * x) / 400)) : 0);
  });
  const s = F.sampler(F.solve3D(C, n, d), C);
  const L = F.leeSources(C, n, d, s, 270);
  const a = (k) => F.wakeAt(C, n, d, L, 30 + (k * H) / d, 80, 350, r, 4000)[0];
  const v = [3, 6, 10, 16].map(a);
  t.diagnostic(
    `agitation for 1 m/s at 3, 6, 10 and 16 times the height: ${v.map((x) => x.toFixed(2)).join(', ')}`,
  );
  assert.ok(v[0] > 0.15 && v[1] < 0.75 * v[0] && v[2] < 0.4 * v[0] && v[3] < 0.2 * v[0]);
});
