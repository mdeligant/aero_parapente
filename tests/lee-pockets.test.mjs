import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Pockets of slow air in the lee of ridges: filled terrain, solution for one direction, blending with
// the base field
const M = new Function(
  readFileSync(new URL('../docs/js/engine.js', import.meta.url), 'utf8') +
    ';return {solve3D, sampler, bilinear, windVector, leeSources, wakeAt, fillPockets, leePockets, pocketPreview, blendPockets, SHELTER_LOSS}',
)();
const load = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const T = load('./data/sites-ffvl.json').places;
const V = load('./data/velars.json');
const B = load('../docs/data/baulme.json').site;
const N = 101;
const dx = 20;
const C = 50;
const o = [0, 0, 0];
const t = [0, 0, 0];
const u16 = (s, f) => {
  const b = Buffer.from(s, 'base64');
  return Float32Array.from({ length: b.length / 2 }, (_, i) => f(b.readUInt16LE(2 * i)));
};
const grid = (g) => u16(g.z, (v) => v * g.step + g.z0);
const terrain = (f) =>
  Float32Array.from({ length: N * N }, (_, c) => f(((c % N) - C) * dx, (((c / N) | 0) - C) * dx));
const ridge = (x, x0 = 0) => (Math.abs(x - x0) < 400 ? 160 * Math.cos((Math.PI * (x - x0)) / 800) ** 2 : 0);
// Same sequence as in the tool: grids from the widest to the zone
const tool = (g, deg) => {
  const [a, b] = M.windVector(deg);
  const L = [];
  for (let q = g; q; q = q.ext) {
    L.unshift(q);
  }
  let n1;
  let n2;
  let base;
  let filled;
  for (const q of L) {
    const S = M.solve3D(q.Z, q.N, q.dx, n1 ? { nest: n1 } : {});
    n1 = { S, Z: q.Z };
    base = q.smp = M.sampler(S, q.Z);
    const F = M.fillPockets(q, deg);
    const D = M.solve3D(F, q.N, q.dx, { axis: 0, dir: [a, b], nest: n2 });
    D.f = [D.f[0], D.f[0]];
    n2 = { S: D, Z: F };
    filled = M.sampler(D, F);
  }
  const P = M.leePockets(g);
  const preview = M.pocketPreview(base, P);
  return { a, b, P, base, preview, smp: M.blendPockets(filled, base, preview, P, a, b) };
};

test('filled terrain: nothing upwind, 10% slope behind the ridge, fading far away', () => {
  const Z = terrain((x) => ridge(x, -500));
  const F = M.fillPockets({ Z, N, dx }, 270);
  const z = (x) => F[C * N + C + x / dx] - Z[C * N + C + x / dx];
  for (let x = -1000; x <= -520; x += 20) {
    assert.ok(z(x) < 1, `upwind, ${x} m: ${z(x).toFixed(1)} m`);
  }
  assert.ok(Math.abs(z(-100) - (160 - 40)) < 12, `${z(-100).toFixed(0)} m, 400 m from the ridge`);
  assert.ok(z(900) < 0.35 * z(-100), 'pocket almost closed at 9 times the height');
  const flat = M.fillPockets({ Z: terrain((x) => 0.1 * x), N, dx }, 90);
  for (let c = 0; c < N * N; c++) {
    assert.ok(flat[c] - 0.1 * ((c % N) - C) * dx < 1e-3, 'gentle slope: no pocket');
  }
});
test('a single solution for one direction: same as combining both axes', () => {
  const Z = terrain((x, y) => 150 * Math.exp(-(x * x + 2 * y * y) / 160000));
  const [a, b] = M.windVector(230);
  const two = M.sampler(M.solve3D(Z, N, dx, { iter: 400 }), Z);
  const S = M.solve3D(Z, N, dx, { axis: 0, dir: [a, b], iter: 400 });
  S.f = [S.f[0], S.f[0]];
  const one = M.sampler(S, Z);
  let e = 0;
  for (let j = 10; j < 90; j += 5) {
    for (let i = 10; i < 90; i += 5) {
      for (const h of [20, 60, 150]) {
        const z = Z[j * N + i] + h;
        two(i, j, z, a, b, o);
        one(i, j, z, 1, 0, t);
        e = Math.max(e, Math.hypot(o[0] - t[0], o[1] - t[1], o[2] - t[2]));
      }
    }
  }
  assert.ok(e < 0.02, `difference ${e.toFixed(3)}`);
});
test('two ridges: less wind at the top, less lift on the second one, first face unchanged', () => {
  const g = { Z: terrain((x) => Math.max(ridge(x, -400), ridge(x, 400))), N, dx };
  const k = tool(g, 270);
  const load = (s, x, h) => {
    const i = C + x / dx;
    s(i, C, g.Z[C * N + i] + h, k.a, k.b, o);
    return o.slice();
  };
  assert.ok(load(k.smp, -400, 50)[0] < 0.95 * load(k.base, -400, 50)[0]);
  const f0 = load(k.base, -580, 50)[2];
  const f1 = load(k.smp, -580, 50)[2];
  const s0 = load(k.base, 220, 50)[2];
  const s1 = load(k.smp, 220, 50)[2];
  assert.ok(Math.abs(f1 / f0 - 1) < 0.12, `${f0.toFixed(2)} then ${f1.toFixed(2)}`);
  assert.ok(s1 < 0.6 * s0, `${s0.toFixed(2)} then ${s1.toFixed(2)}`);
  assert.ok(load(k.preview, 140, 50)[2] < 0.6 * load(k.base, 140, 50)[2]);
  assert.deepEqual(load(k.preview, -580, 50), load(k.base, -580, 50));
  assert.ok(
    Math.abs(load(k.smp, 0, 50)[0] - load(k.base, 0, 50)[0]) < 0.01,
    'in the pocket, base horizontal wind: the shelter of wakeAt() takes care of it',
  );
  const [a, b] = M.windVector(300);
  const p = [0, 0, 0];
  k.smp(60, 50, 200, a, b, o);
  k.preview(60, 50, 200, a, b, p);
  assert.deepEqual(o, p, 'other direction: preview');
});
const velars = () => {
  const L = { Z: grid(V.wide), N: V.wide.n, dx: V.wide.dx, ext: null };
  return { Z: grid(V.zone), N: 161, dx: 20, ext: L };
};
test('Velars and Baulme: the winds that the FFVL sheet calls favourable still lift more than the others', () => {
  const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const G = {
    velars: { g: velars(), lat: 47.303, lon: 4.917 },
    baulme: { g: { Z: u16(B.z, (v) => v / 20 + 300), N: 161, dx: 20, ext: null }, lat: B.lat, lon: B.lon },
  };
  for (const f of T) {
    if (f.type == 'take-off' && G[f.site]) {
      const { g, lat, lon } = G[f.site];
      const x = ((f.lon - lon) * 111320 * Math.cos((lat * Math.PI) / 180)) / 20 + 80;
      const y = ((lat - f.lat) * 111200) / 20 + 80;
      const w = (d) => {
        const k = tool(g, DIRECTIONS.indexOf(d) * 45);
        let m = -9;
        for (let j = -7; j <= 7; j++) {
          for (let i = -7; i <= 7; i++) {
            if (i * i + j * j <= 56) {
              k.smp(x + i, y + j, M.bilinear(g.Z, 161, x + i, y + j) + 50, k.a, k.b, o);
              m = Math.max(m, o[2]);
            }
          }
        }
        return m;
      };
      const p = Math.min(...f.favourable.map(w));
      const q = Math.max(...f.unfavourable.map(w));
      assert.ok(p > q, `${f.name}: ${p.toFixed(2)} against ${q.toFixed(2)}`);
    }
  }
});
test("Velars: one year at the station, field shown by the tool", () => {
  const g = velars();
  const { x, y, height } = V.station;
  const z = M.bilinear(g.Z, 161, x, y) + height;
  const r = [0, 0, 0, 0, 0, 0, 0];
  const f = {};
  const L = readFileSync(new URL('./data/velars-year.csv', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((l) => l.split(','))
    .filter((l) => !l[0].startsWith('2026-06-12'));
  for (const d of [50, 70, 90, 100, 250, 270, 290]) {
    const k = tool(g, d);
    k.smp(x, y, z, k.a, k.b, o);
    M.wakeAt(g.Z, 161, 20, M.leeSources(g.Z, 161, 20, k.base, d, g.ext), x, y, z, r, 3000);
    f[d] = Math.hypot(o[0], o[1]) * (1 - M.SHELTER_LOSS * r[4]);
  }
  const ratio = (a, b) => {
    let m = 0;
    let c = 0;
    for (const [, d, windAt, measured] of L) {
      if (+d >= a && +d <= b && f[+d]) {
        m += +measured;
        c += f[+d] * windAt;
      }
    }
    return m / c;
  };
  const e = ratio(50, 100);
  const w = ratio(240, 300);
  assert.ok(e > 0.85 && e < 1.2, `exposed ${e.toFixed(2)}`);
  assert.ok(w > 0.9 && w < 1.6, `sheltered ${w.toFixed(2)}`);
});
