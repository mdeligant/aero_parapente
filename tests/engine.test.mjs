import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../docs/js/engine.js', import.meta.url), 'utf8');
const M = new Function(
  code +
    ';return {solve3D, sampler, bilinear, windVector, leeSources, wakeAt, severity, scanDirection, slopeProperties, findSites, SHELTER_LOSS}',
)();
const V = JSON.parse(readFileSync(new URL('./data/velars.json', import.meta.url)));
const N = 161;
const o = [0, 0, 0];
const terrain = (f) =>
  Float32Array.from({ length: N * N }, (_, c) => f(((c % N) - 80) * 20, (((c / N) | 0) - 80) * 20));
const decode = (g) => {
  const b = Buffer.from(g.z, 'base64');
  return Float32Array.from({ length: g.n * g.n }, (_, i) => b.readUInt16LE(2 * i) * g.step + g.z0);
};
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

test('hemisphere: theoretical solution found again', () => {
  const R = 300;
  const Z = terrain((x, y) => Math.sqrt(Math.max(0, R * R - x * x - y * y)));
  const s = M.sampler(M.solve3D(Z, N, 20, { uniform: 1 }));
  for (const [x, z] of [
    [0, 400],
    [-200, 300],
    [-300, 200],
    [-400, 100],
  ]) {
    const r = Math.hypot(x, z);
    const u = 1 + R ** 3 / (2 * r ** 3) - (1.5 * R ** 3 * x * x) / r ** 5;
    const w = (-1.5 * R ** 3 * x * z) / r ** 5;
    s(80 + x / 20, 80, z, 1, 0, o);
    assert.ok(
      Math.abs(o[0] - u) < 0.04 && Math.abs(o[2] - w) < 0.04,
      `at ${x},${z}: ${o[0].toFixed(3)} ${o[2].toFixed(3)}, expected ${u.toFixed(3)} ${w.toFixed(3)}`,
    );
  }
});

test('ridge: speed-up at 10 m close to the Eurocode limit (1.6)', () => {
  for (const L of [600, 400]) {
    const Z = terrain((x) => (Math.abs(x) < L ? 100 * (1 + Math.cos((Math.PI * x) / L)) : 0));
    const s = M.sampler(M.solve3D(Z, N, 20), Z);
    s(80, 80, 210, 1, 0, o);
    const v = Math.hypot(o[0], o[1]);
    assert.ok(v > 1 && v < 1.8, `factor ${v.toFixed(2)}`);
  }
});

test('slopes: an east-west ridge lifts to the north and to the south', () => {
  const Z = terrain((x, y) => Math.max(0, 200 - 0.5 * Math.hypot(Math.max(0, Math.abs(x) - 600), y)));
  const s = M.sampler(M.solve3D(Z, N, 20), Z);
  const dirs = Array.from({ length: 16 }, (_, q) => M.scanDirection(Z, N, 20, s, q));
  const { sites } = M.findSites(dirs, M.slopeProperties(Z, N, 20), N, 20, { r: 0.2, d: 50, p: 15 });
  assert.deepEqual(
    sites
      .slice(0, 2)
      .map((x) => x.q)
      .sort((a, b) => a - b),
    [0, 8],
  );
});

test('Velars: weather station compared over five afternoons', async (t) => {
  const Z = decode(V.zone);
  const Zo = decode(V.wide);
  const { x, y, height } = V.station;
  const O = M.solve3D(Zo, V.wide.n, V.wide.dx);
  const ext = { Z: Zo, N: V.wide.n, dx: V.wide.dx, smp: M.sampler(O, Zo) };
  const s = M.sampler(M.solve3D(Z, N, 20, { nest: { S: O, Z: Zo } }), Z);
  const g = M.bilinear(Z, N, x, y);
  const r = [0, 0, 0, 0, 0];
  for (const day of V.days) {
    await t.test(`${day.date}, ${day.sector}`, (d) => {
      const model = [];
      const risk = [];
      for (const [, dir, windAt] of day.measurements) {
        const [a, b] = M.windVector(dir);
        const L = M.leeSources(Z, N, 20, s, dir, ext);
        s(x, y, g + height, a, b, o);
        M.wakeAt(Z, N, 20, L, x, y, g + height, r, 3000);
        model.push(Math.hypot(o[0], o[1]) * (1 - M.SHELTER_LOSS * r[4]) * windAt);
        M.wakeAt(Z, N, 20, L, x, y, g + 10, r, 3000);
        risk.push(M.severity((r[0] * windAt * 1.5) / 3.6, 0));
      }
      const p = mean(model);
      const b = mean(day.measurements.map((q) => q[3]));
      const k = mean(risk);
      d.diagnostic(
        `model ${p.toFixed(1)} km/h, station ${b.toFixed(1)} km/h, risk level ${k.toFixed(1)}`,
      );
      if (day.sector === 'east') {
        assert.ok(Math.abs(p / b - 1) < 0.15);
        assert.ok(k < 1);
      } else {
        assert.ok(p < 0.45 * mean(day.measurements.map((q) => q[2])));
        assert.ok(k >= 1.8);
      } // sheltered station: wind collapsed, alert raised
    });
  }
});
test('Velars: one year, exposed side and side sheltered (partly by the forest)', () => {
  const Z = decode(V.zone);
  const Zo = decode(V.wide);
  const { x, y, height } = V.station;
  const O = M.solve3D(Zo, V.wide.n, V.wide.dx);
  const ext = { Z: Zo, N: V.wide.n, dx: V.wide.dx, smp: M.sampler(O, Zo) };
  const s = M.sampler(M.solve3D(Z, N, 20, { nest: { S: O, Z: Zo } }), Z);
  const g = M.bilinear(Z, N, x, y);
  const r = [0, 0, 0, 0, 0];
  const f = {};
  const L = readFileSync(new URL('./data/velars-year.csv', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((l) => l.split(','))
    .filter((l) => !l[0].startsWith('2026-06-12')); // tuning day left out
  const ratio = (a, b) => {
    let m = 0;
    let c = 0;
    for (const [, dir, windAt, measured] of L) {
      const d = +dir;
      if (d < a || d > b) {
        continue;
      }
      if (!(d in f)) {
        const [p, q] = M.windVector(d);
        const l = M.leeSources(Z, N, 20, s, d, ext);
        s(x, y, g + height, p, q, o);
        M.wakeAt(Z, N, 20, l, x, y, g + height, r, 3000);
        f[d] = Math.hypot(o[0], o[1]) * (1 - M.SHELTER_LOSS * r[4]);
      }
      m += +measured;
      c += f[d] * windAt;
    }
    return m / c;
  };
  const e = ratio(10, 100);
  const w = ratio(240, 300);
  assert.ok(e > 0.85 && e < 1.15, `exposed ${e.toFixed(2)}`);
  assert.ok(w > 0.8 && w < 1.3, `sheltered ${w.toFixed(2)}`);
});
test('compiled version and JavaScript version: same flow', () => {
  const src = readFileSync(new URL('../docs/js/engine.js', import.meta.url), 'utf8');
  const E = new Function(src + ';return {solve3D, loadSweepModule}')();
  const n = 41;
  const Z = Float32Array.from(
    { length: n * n },
    (_, c) => 300 + 150 * Math.exp(-((((c % n) - 20) ** 2 + (((c / n) | 0) - 18) ** 2) / 40)),
  );
  assert.ok(E.loadSweepModule(), 'WebAssembly not available');
  const a = E.solve3D(Z, n, 40, { axis: 0 });
  const b = E.solve3D(Z, n, 40, { axis: 0, slow: true });
  let m = 0;
  for (const k of 'UVW') {
    a.f[0][k].forEach((v, c) => {
      const d = Math.abs(v - b.f[0][k][c]);
      if (d > m) {
        m = d;
      }
    });
  }
  assert.ok(m < 1e-3, `difference ${m}`);
});
