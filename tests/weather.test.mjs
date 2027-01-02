import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
const M = new Function(
  read('js/engine.js') +
    read('js/weather.js') +
    ';return {solve3D, sampler, windVector, logProfile, WEATHER_MODELS, forecastUrl, parseForecast, profileWind, logarithmicProfile, previewProfile, encodeProfile, decodeProfile, profileTable, profileSampler, bilinear, smoothCurve, handDrawnProfile, profileShape, PROFILE_SHAPES, shapedProfile}',
)();
const N = 81;
const dx = 40;
const o = [0, 0, 0];
const q = [0, 0, 0];
const grid = (f) => {
  const Z = Float32Array.from({ length: N * N }, (_, c) => f(((c % N) - 40) * dx, (((c / N) | 0) - 40) * dx));
  return { Z, N, dx, S: M.sampler(M.solve3D(Z, N, dx), Z) };
};
const plain = grid(() => 430);
const v = (o) => Math.hypot(o[0], o[1]);
const dir = (o) => ((Math.atan2(-o[0], o[1]) * 180) / Math.PI + 360) % 360;
// 30 December 2026, 1 pm, Remilly-en-Montagne, read on Météo-Parapente; directions read from the arrows
const P = {
  ground: 430,
  v0: 15,
  d0: 225,
  n: [
    [440, 215, 15],
    [500, 215, 22],
    [560, 215, 23],
    [620, 215, 25],
    [680, 215, 31],
    [740, 220, 35],
    [800, 225, 38],
    [1000, 230, 41],
    [1500, 235, 49],
  ].map(([z, d, v]) => ({ z, d, v })),
};

test('on a plain, the field gives the profile back: speed and direction at each altitude', (t) => {
  const f = M.previewProfile(plain.S, plain, M.profileTable(P, 500));
  const [a, b] = M.windVector(P.d0);
  const L = [];
  for (const z of [440, 500, 560, 680, 800, 1000]) {
    f(40, 40, z, a, b, o);
    const [w, d] = M.profileWind(P, z);
    const u = v(o) * P.v0;
    L.push(`${z} m: ${u.toFixed(0)} for ${w}`);
    assert.ok(Math.abs(u - w) < 0.06 * w + 1, L.at(-1));
    assert.ok(Math.abs(dir(o) - d) < 3);
  }
  t.diagnostic(L.join('; '));
});
test('a log profile changes nothing to the solution, even on a ridge', () => {
  const G = grid((x) => 430 + 150 * Math.exp(-((x / 350) ** 2)));
  const f = M.previewProfile(
    G.S,
    G,
    M.profileTable({ ...M.logarithmicProfile(430, 15, 270), v0: 15, d0: 270 }, 1500),
  );
  const [a, b] = M.windVector(270);
  for (const h of [30, 50, 100]) {
    f(40, 40, 580 + h, a, b, o);
    G.S(40, 40, 580 + h, a, b, q);
    assert.ok(Math.abs(v(o) / v(q) - 1) < 0.06, `${h} m: ${v(o) / v(q)}`);
  }
});
test('high mountains: the ridge gets the wind of its altitude, the valley that of the ground', (t) => {
  const G = grid((x) => 1000 + 1500 * Math.min(1, Math.abs(x) / 1200));
  const pr = {
    ground: 1500,
    v0: 5,
    d0: 270,
    n: [
      { z: 1510, d: 270, v: 5 },
      { z: 2300, d: 270, v: 40 },
      { z: 3000, d: 270, v: 60 },
    ],
  };
  const f = M.previewProfile(G.S, G, M.profileTable(pr, 300));
  const ridge = f.force(75, 40, 2550) * 5 * M.logProfile(50);
  const floor = f.force(40, 40, 1050) * 5 * M.logProfile(50);
  t.diagnostic(`ridge ${ridge.toFixed(0)}, floor ${floor.toFixed(0)} km/h`);
  assert.ok(ridge > 25 && ridge < 60 && floor < 12);
});
test('answer of Open-Meteo: levels sorted, gaps left out, ground of the model or of the zone', () => {
  const hourly = {
    time: ['2026-12-30T13:00', '2026-12-30T14:00'],
    wind_gusts_10m: [24, null],
    wind_speed_10m: [15, null],
    wind_direction_10m: [215, null],
    wind_speed_100m: [24, 1],
    wind_direction_100m: [360, 1],
    wind_speed_950hPa: [30, 1],
    wind_direction_950hPa: [220, 1],
    geopotential_height_950hPa: [540, 1],
    wind_speed_900hPa: [40, 1],
    wind_direction_900hPa: [225, 1],
    geopotential_height_900hPa: [990, 1],
    wind_speed_1000hPa: [9, 1],
    wind_direction_1000hPa: [200, 1],
    geopotential_height_1000hPa: [110, 1],
  };
  const [h, ...rest] = M.parseForecast('arome', { elevation: 430, hourly }, 500);
  assert.equal(rest.length, 0);
  assert.deepEqual(
    h.n.map((a) => a.z),
    [440, 530, 990],
  );
  assert.equal(h.n[1].d, 0);
  assert.equal(h.gust, 24);
  assert.equal(M.parseForecast('arome', { hourly }, 500)[0].ground, 500);
  assert.deepEqual(M.parseForecast('arome', { error: true }, 500), []);
  for (const m in M.WEATHER_MODELS) {
    const u = new URL(M.forecastUrl(m, 47.331, 4.741));
    assert.equal(u.searchParams.get('latitude'), '47.33');
    assert.equal(u.searchParams.get('models'), M.WEATHER_MODELS[m].id);
  }
});
test('direction: shortest way through north; sharing link read back unchanged, absurd values refused', () => {
  const n = [
    { z: 0, d: 350, v: 10 },
    { z: 100, d: 10, v: 20 },
  ];
  assert.deepEqual(M.profileWind({ n }, 50), [15, 0]);
  const s = M.encodeProfile({ ...P, src: 'arome', t: '2026-12-30T13:00' });
  const r = M.decodeProfile(s);
  assert.deepEqual(r.n, P.n);
  assert.equal(r.t, '2026-12-30T13:00');
  assert.equal(r.src, 'arome');
  for (const x of ['', '430,15,225', 'a,b,c_1,2,3', '430,15,225,arome,_440,x,3']) {
    assert.equal(M.decodeProfile(x), null);
  }
  assert.equal(M.decodeProfile('430,15,225,constructor,<b>_440,200,900').src, 'main');
  assert.equal(M.decodeProfile('430,15,225,arome,_440,200,900').n[0].v, 250);
});

// Full solution: the profile enters the initial wind and the boundaries
const full = (G, P, e) => {
  const T = M.profileTable(P, e);
  const B = M.solve3D(G.Z, N, dx, { wind: T });
  return { B, f: M.profileSampler(M.sampler(B, G.Z), G, T) };
};
test('full solution, plain: the field is the profile, up to the edges of the domain, for a turned direction too', () => {
  const { f } = full(plain, P, 500);
  for (const turn of [0, 90]) {
    const [a, b] = M.windVector(P.d0 + turn);
    for (const x of [1, 40, 79]) {
      for (const z of [500, 620, 800, 1000]) {
        f(x, 40, z, a, b, o);
        const [w, d] = M.profileWind(P, z);
        assert.ok(Math.abs(v(o) * P.v0 - w) < 0.06 * w + 1, `${x} ${z}: ${v(o) * P.v0} for ${w}`);
        assert.ok(Math.abs(((dir(o) - d - turn + 900) % 360) - 180) < 3);
      }
    }
  }
});
test('full solution, ridge: same as the base solution for a log profile; mass conserved for a sheared profile, not in the preview', (t) => {
  const G = grid((x, y) => 430 + 150 * Math.exp(-((x / 350) ** 2) - (y / 900) ** 2));
  const L = { ...M.logarithmicProfile(430, 15, 270), v0: 15, d0: 270 };
  const { f } = full(
    G,
    {
      ...L,
      n: [10, 20, 30, 50, 75, 100, 150, 200, 250, 300].map((h) => ({
        z: 430 + h,
        d: 270,
        v: 15 * M.logProfile(h),
      })),
    },
    1500,
  );
  const [a, b] = M.windVector(270);
  for (const h of [50, 100]) {
    f(40, 40, 580 + h, a, b, o);
    G.S(40, 40, 580 + h, a, b, q);
    assert.ok(Math.abs(v(o) / v(q) - 1) < 0.06, `${h} m: ${v(o) / v(q)}`);
  }
  const c = full(G, P, 500);
  const ap = M.previewProfile(G.S, G, M.profileTable(P, 500));
  const [A, B] = M.windVector(P.d0);
  // air budget of a 1.2 km box, between 640 and 760 m, above the windward slope, in % of the air that
  // crosses it
  const budget = (f) => {
    let s = 0;
    let t = 0;
    const CX = 26;
    const add = (x, y, z, i, sg, da) => {
      f(x, y, z, A, B, o);
      s += sg * o[i] * da;
      t += Math.abs(o[i]) * da;
    };
    for (let p = -14.5; p < 15; p++) {
      for (let z = 645; z < 760; z += 10) {
        for (const sg of [-1, 1]) {
          add(CX + 15 * sg, 40 + p, z, 0, sg, 400);
          add(CX + p, 40 + 15 * sg, z, 1, sg, 400);
        }
      }
      for (let r = -14.5; r < 15; r++) {
        for (const sg of [-1, 1]) {
          add(CX + p, 40 + r, 700 + 60 * sg, 2, sg, 1600);
        }
      }
    }
    return (200 * Math.abs(s)) / t;
  };
  const x = budget(c.f);
  const y = budget(ap);
  const z = budget(G.S);
  t.diagnostic(`mass error: ${x.toFixed(2)}% full, ${y.toFixed(2)}% preview, ${z.toFixed(2)}% base solution`);
  const speeds = (g) =>
    [30, 50, 100, 200].map((h) => {
      g(40, 40, 580 + h, A, B, o);
      return Math.round(v(o) * P.v0);
    });
  t.diagnostic(`ridge, 30 to 200 m: full ${speeds(c.f)}, preview ${speeds(ap)} km/h`);
  assert.ok(x < 1 && y > 2 * x);
});
test('drawn profile: the curve goes through the points without overshoot, and two points give a log profile', () => {
  const c = [
    [10, 20],
    [50, 27],
    [190, 44],
    [300, 35],
    [900, 35],
  ].map(([h, v]) => ({ z: 400 + h, d: 270, v }));
  const P = M.handDrawnProfile(400, c);
  for (const a of c) {
    assert.ok(Math.abs(M.profileWind(P, a.z)[0] - a.v) < 0.3, `${a.z} m: ${M.profileWind(P, a.z)[0]}`);
  }
  for (let i = 1; i < c.length; i++) {
    for (let z = c[i - 1].z; z <= c[i].z; z += 5) {
      const v = M.profileWind(P, z)[0];
      assert.ok(
        v >= Math.min(c[i - 1].v, c[i].v) - 1e-6 && v <= Math.max(c[i - 1].v, c[i].v) + 1e-6,
        `${z} m: ${v}`,
      );
    }
  }
  const L = M.handDrawnProfile(0, [
    { z: 10, d: 0, v: 10 },
    { z: 300, d: 0, v: 10 * M.logProfile(300) },
  ]);
  for (const h of [30, 50, 100, 200]) {
    assert.ok(Math.abs(M.profileWind(L, h)[0] / 10 / M.logProfile(h) - 1) < 0.02, `${h} m`);
  }
  const r = M.decodeProfile(M.encodeProfile({ ...P, v0: 20, d0: 270 }));
  assert.deepEqual(
    r.c.map((a) => a.z),
    c.map((a) => a.z),
  );
  assert.deepEqual(r.n, P.n);
});
test('shapes of a wind at 10 m: same speed at 10 m, in order, never more than 2.4 times this wind', () => {
  for (const f in M.PROFILE_SHAPES) {
    assert.ok(Math.abs(M.profileShape(f, 10) - 1) < 1e-9);
    assert.ok(M.profileShape(f, 1000) < 2.4);
  }
  for (const h of [50, 100, 300]) {
    assert.ok(
      M.profileShape('faible', h) < M.profileShape('normale', h) &&
        M.profileShape('normale', h) < M.profileShape('forte', h),
    );
  }
});
