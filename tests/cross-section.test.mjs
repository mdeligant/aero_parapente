import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const M = new Function(
  readFileSync(new URL('../docs/js/engine.js', import.meta.url), 'utf8') +
    ';return {solve3D, sampler, bilinear, CrossSection}',
)();
const N = 121;
const dx = 25;
const U = 20 / 3.6;
const LEN = 2850;
const C = 60;
const o = [0, 0, 0];
const build = (f) => {
  const Z = Float32Array.from({ length: N * N }, (_, c) => f(((c % N) - C) * dx, (((c / N) | 0) - C) * dx));
  const A = M.solve3D(Z, N, dx, { axis: 0 });
  const B = M.solve3D(Z, N, dx, { axis: 1 });
  A.f = [A.f[0], B.f[0]];
  return { Z, smp: M.sampler(A, Z) };
};
// section from west to east through point x (in cells); westerly wind
function runSection({ Z, smp }, x, G, z0, duration, free) {
  const X = (s) => x + (s - LEN / 2) / dx;
  const ground = (s) => M.bilinear(Z, N, X(s), C);
  const S = new M.CrossSection(
    ground,
    LEN,
    U,
    G,
    free
      ? null
      : (s, z, r) => {
          smp(X(s), C, Math.max(z, ground(s) + 2), 1, 0, o);
          r[0] = o[0];
          r[1] = o[2];
        },
    z0,
  );
  S.gust = G > U;
  const px = LEN / 2 / S.dx;
  const pz = (ground(LEN / 2) + 50 - S.z0) / S.dx;
  const read = () => S.sw(S.w, px, pz);
  const w0 = read();
  let n = 0;
  let m = 0;
  let mx = 0;
  while (S.t < duration) {
    S.step();
    if (S.t > duration / 2) {
      m += read();
      n++;
    }
    for (const v of S.u) {
      mx = Math.max(mx, Math.abs(v));
    }
  }
  smp(x, C, ground(LEN / 2) + 50, 1, 0, o);
  return { w0, w: m / n, w3: o[2] * U, mx };
}
const roundHill = build((x, y) => {
  const r = Math.hypot(x, y);
  return r < 500 ? 125 * (1 + Math.cos((Math.PI * r) / 500)) : 0;
});

test('section: starts from the 3D wind, then does not exceed it on the windward side of a round hill', () => {
  const r = runSection(roundHill, C - 10, U, 0.5, 160);
  const raw = runSection(roundHill, C - 10, U, 0.1, 60, true);
  assert.ok(Math.abs(r.w0 - r.w3) < 0.1, `at the start ${r.w0.toFixed(2)} against ${r.w3.toFixed(2)}`);
  assert.ok(r.w > 0.65 * r.w3 && r.w < 1.05 * r.w3, `mean ${r.w.toFixed(2)} against ${r.w3.toFixed(2)}`);
  assert.ok(raw.w > 1.2 * r.w3, 'without the sideways leak, the section overestimates');
});
test('section: air does not rise behind a round hill', () => {
  const r = runSection(roundHill, C + 12, U, 0.5, 160);
  assert.ok(r.w < 0.2, `${r.w.toFixed(2)} m/s`);
});
test('section: stays stable with gusts when the outlet is on a slope', () => {
  const slope = build((x) => (x < 0 ? 200 : 200 + 500 * Math.min(1, x / 1500)));
  const r = runSection(slope, C, 40 / 3.6, 1, 350);
  assert.ok(r.mx < 40, `largest speed ${r.mx.toFixed(0)} m/s`);
});
test('map: largest agitation behind a round hill close to the wind tunnel (Ishihara 1999: 0.21 times the wind)', () => {
  const E = new Function(
    readFileSync(new URL('../docs/js/engine.js', import.meta.url), 'utf8') + ';return {leeSources, wakeAt}',
  )();
  const h = 200;
  const { Z, smp } = build((x, y) => {
    const r = Math.hypot(x, y);
    return r < 2.5 * h ? h * Math.cos((Math.PI * r) / (5 * h)) ** 2 : 0;
  });
  const L = E.leeSources(Z, N, dx, smp, 270, null);
  const upstream = Math.log(h / 0.1 + 1) / Math.log(10 / 0.1 + 1);
  const r = [0, 0, 0, 0, 0, 0, 0];
  let m = 0;
  for (let i = C; i < N - 2; i++) {
    for (let z = 10; z < 500; z += 10) {
      E.wakeAt(Z, N, dx, L, i, C, Z[C * N + i] + z, r, 3000);
      m = Math.max(m, r[0] / upstream);
    }
  }
  assert.ok(m > 0.17 && m < 0.26, m.toFixed(3));
});
test('section: on top of a round hill, the horizontal wind stays close to the 3D solution', () => {
  const { Z, smp } = roundHill;
  const X = (s) => C + (s - LEN / 2) / dx;
  const ground = (s) => M.bilinear(Z, N, X(s), C);
  const S = new M.CrossSection(
    ground,
    LEN,
    U,
    U,
    (s, z, r) => {
      smp(X(s), C, Math.max(z, ground(s) + 2), 1, 0, o);
      r[0] = o[0];
      r[1] = o[2];
    },
    0.5,
  );
  S.gust = false;
  while (S.t < 200) {
    S.step();
  }
  const i = Math.round(LEN / 2 / S.dx);
  const k = Math.floor((ground(LEN / 2) + 50 - S.z0) / S.dx);
  smp(C, C, S.z0 + (k + 0.5) * S.dx, 1, 0, o);
  const q = S.meanU[k * S.nx + i] / (o[0] * U);
  assert.ok(q > 0.82 && q < 1.08, q.toFixed(2));
});
