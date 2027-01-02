import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Orientations given by the FFVL: does the model place the lift for the right winds?
const load = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const M = new Function(
  readFileSync(new URL('../docs/js/engine.js', import.meta.url), 'utf8') +
    ';return {solve3D, sampler, bilinear, windVector, leeSources, wakeAt}',
)();
const T = load('./data/sites-ffvl.json').places;
const V = load('./data/velars.json');
const B = load('../docs/data/baulme.json').site;
const A = load('./data/terrains.json').sites;
const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const o = [0, 0, 0];
const u16 = (s, f) => {
  const b = Buffer.from(s, 'base64');
  return Float32Array.from({ length: b.length / 2 }, (_, i) => f(b.readUInt16LE(2 * i)));
};
const grid = (g) => u16(g.z, (v) => v * g.step + g.z0);
const tenths = (g) => u16(g.z, (v) => v / 10);
// grids from the widest to the zone, as in the tool; no surrounding terrain here for Baulme
const SITES = {
  velars: {
    lat: 47.303,
    lon: 4.917,
    G: [
      [grid(V.wide), V.wide.n, V.wide.dx],
      [grid(V.zone), 161, 20],
    ],
  },
  baulme: { lat: B.lat, lon: B.lon, G: [[u16(B.z, (v) => v / 20 + 300), 161, 20]] },
};
for (const [k, r] of Object.entries(A)) {
  SITES[k] = {
    lat: r.lat,
    lon: r.lon,
    G: [...r.surroundings.map((g) => [tenths(g), g.n, g.s]).reverse(), [tenths(r), r.n, r.s]],
  };
}
for (const s of Object.values(SITES)) {
  let nest;
  let S;
  for (const [Z, N, dx] of s.G) {
    S = M.solve3D(Z, N, dx, nest ? { nest } : {});
    nest = { S, Z };
  }
  [s.Z, s.N, s.dx] = s.G.at(-1);
  s.smp = M.sampler(S, s.Z);
}
const place = (t) => {
  const s = SITES[t.site];
  const p = (s.lat * Math.PI) / 180;
  const m = (s.N - 1) / 2;
  return {
    ...s,
    x: ((t.lon - s.lon) * 111320 * Math.cos(p)) / s.dx + m,
    y: ((s.lat - t.lat) * 111200) / s.dx + m,
  };
};
// strongest lift at 50 m above ground, within 150 m of the take-off, for 1 m/s of wind
const lift = ({ Z, N, dx, smp, x, y }, k) => {
  const [a, b] = M.windVector(k * 45);
  let w = -9;
  for (let j = -150; j <= 150; j += 25) {
    for (let i = -150; i <= 150; i += 25) {
      if (i * i + j * j <= 22500) {
        const X = x + i / dx;
        const Y = y + j / dx;
        smp(X, Y, M.bilinear(Z, N, X, Y) + 50, a, b, o);
        w = Math.max(w, o[2]);
      }
    }
  }
  return w;
};

test('FFVL sites: altitude of the terrain close to that of the sheet', () => {
  for (const t of T) {
    const l = place(t);
    const g = M.bilinear(l.Z, l.N, l.x, l.y);
    assert.ok(Math.abs(g - t.alt) < 1.2 * l.dx, `${t.id}: ${g.toFixed(0)} m, sheet ${t.alt} m`);
  }
});
// Vallouise apart: the model puts the take-off in the lee in westerly and north-westerly winds, which
// the sheet calls favourable; the local club also says it is in the lee in westerly wind
test('FFVL take-offs: favourable winds lift more than all the others', () => {
  for (const t of T) {
    if (t.type == 'take-off' && t.site != 'vallouise') {
      const l = place(t);
      const w = (d) => lift(l, DIRECTIONS.indexOf(d));
      const others = t.unfavourable.length
        ? t.unfavourable
        : DIRECTIONS.filter((d) => !t.favourable.includes(d));
      const f = Math.min(...t.favourable.map(w));
      const m = Math.max(...others.map(w));
      assert.ok(f > m, `${t.name}: favourable at least ${f.toFixed(2)}, others at most ${m.toFixed(2)}`);
    }
  }
});
test('take-offs in the lee: Baulme in north-easterly, Forclaz and Saint-Vincent in south-easterly wind', () => {
  const shelter = (id, d) => {
    const l = place(T.find((t) => t.id == id));
    const g = M.bilinear(l.Z, l.N, l.x, l.y);
    const r = [0, 0, 0, 0, 0, 0, 0];
    M.wakeAt(
      l.Z,
      l.N,
      l.dx,
      M.leeSources(l.Z, l.N, l.dx, l.smp, DIRECTIONS.indexOf(d) * 45, null),
      l.x,
      l.y,
      g + 10,
      r,
      3000,
    );
    return r[4];
  };
  assert.ok(shelter(1987, 'NE') > 0.7);
  assert.ok(shelter(1987, 'SO') < 0.1);
  assert.ok(shelter(1447, 'SE') > 0.5);
  assert.ok(shelter(1447, 'NO') < 0.1);
  assert.ok(shelter(1361, 'SE') > 0.5);
  assert.ok(shelter(1361, 'NO') < 0.1);
});
// Chocard'Airlines club: north and west winds reach the landing field, north-west is stopped by the
// summits, west puts Puy Aillaud in the lee
test('Vallouise: winds that come in from the north and the west', () => {
  const v = (id, d) => {
    const k = DIRECTIONS.indexOf(d) * 45;
    const l = place(T.find((t) => t.id == id));
    const g = M.bilinear(l.Z, l.N, l.x, l.y);
    const r = [0, 0, 0, 0, 0, 0, 0];
    M.wakeAt(l.Z, l.N, l.dx, M.leeSources(l.Z, l.N, l.dx, l.smp, k, null), l.x, l.y, g + 10, r, 3000);
    l.smp(l.x, l.y, g + 10, ...M.windVector(k), o);
    return { shelter: r[4], v: Math.hypot(o[0], o[1]) * (1 - 0.88 * r[4]) };
  };
  assert.ok(v(1124, 'O').shelter > 0.7);
  for (const d of ['N', 'O']) {
    for (const e of ['NO', 'SO']) {
      assert.ok(
        v(1125, d).v > 1.5 * v(1125, e).v,
        `${d} ${v(1125, d).v.toFixed(2)}, ${e} ${v(1125, e).v.toFixed(2)}`,
      );
    }
  }
});
