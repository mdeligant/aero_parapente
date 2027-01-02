// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Wind given by altitude: reading of AROME and ICON forecasts from Open-Meteo, and wind field computed
// for this profile.
// A profile: {ground: ground altitude of the model (m), n: [{z: altitude (m), d: direction the wind
// comes from (°), v: km/h}], v0, d0}.
// v0 and d0: wind at 10 m and reference direction when the profile is set. The "mean wind" and
// "direction" settings scale and turn it as a whole.
const WEATHER_MODELS = {
  arome: {
    name: 'AROME',
    id: 'meteofrance_arome_france',
    h: [20, 50, 100, 150, 200],
    p: [1000, 950, 925, 900, 850, 800, 750, 700],
  },
  icond2: { name: 'ICON-D2', id: 'icon_d2', h: [80, 120, 180], p: [1000, 975, 950, 850, 700] },
  iconeu: { name: 'ICON-EU', id: 'icon_eu', h: [80, 120, 180], p: [1000, 950, 925, 900, 850, 800, 700] },
};
const PROFILE_TOP = 3500; // m: above this, the wind is no longer used by the computation
// Zone rounded to 0.01°; elevation=nan: the answer gives the ground altitude in the model
function forecastUrl(m, la, lo) {
  const M = WEATHER_MODELS[m];
  const v = ['wind_gusts_10m'];
  for (const h of [10, ...M.h]) {
    v.push(`wind_speed_${h}m`, `wind_direction_${h}m`);
  }
  for (const p of M.p) {
    v.push(`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `geopotential_height_${p}hPa`);
  }
  return `https://api.open-meteo.com/v1/forecast?latitude=${la.toFixed(2)}&longitude=${lo.toFixed(2)}&elevation=nan&models=${M.id}&hourly=${v.join(',')}&wind_speed_unit=kmh&timezone=auto&forecast_days=3`;
}
// Open-Meteo answer -> [{t: '2026-12-30T13:00', gust, ground, n}], incomplete hours removed.
// zoneGround: mean altitude of the zone, if the model does not give its own
function parseForecast(m, J, zoneGround) {
  const M = WEATHER_MODELS[m];
  const H = J?.hourly;
  const ok = Number.isFinite;
  const L = [];
  if (!Array.isArray(H?.time)) {
    return L;
  }
  const ground = ok(J.elevation) ? J.elevation : zoneGround;
  H.time.forEach((t, i) => {
    const at = (k) => {
      const v = H[k]?.[i];
      return ok(v) ? v : null;
    };
    const n = [];
    const pose = (z, s) => {
      const v = at('wind_speed_' + s);
      const d = at('wind_direction_' + s);
      if (v != null && d != null && z != null) {
        n.push({ z: Math.round(z), d: Math.round(d) % 360, v: Math.round(v * 10) / 10 });
      }
    };
    pose(ground + 10, '10m');
    if (!n.length) {
      return;
    }
    for (const h of M.h) {
      pose(ground + h, h + 'm');
    }
    const high = n.at(-1).z;
    for (const p of M.p) {
      const z = at(`geopotential_height_${p}hPa`);
      if (z != null && z > high + 40 && z < PROFILE_TOP) {
        pose(z, p + 'hPa');
      }
    }
    n.sort((a, b) => a.z - b.z);
    const g = at('wind_gusts_10m');
    L.push({ t: String(t).slice(0, 16), gust: Math.max(g ?? n[0].v, n[0].v), ground: Math.round(ground), n });
  });
  return L;
}
// Wind of the profile at an altitude: [km/h, direction]. Straight lines between levels, direction by
// the shortest way; constant beyond the ends
function profileWind(P, z) {
  const n = P.n;
  if (z <= n[0].z) {
    return [n[0].v, n[0].d];
  }
  for (let i = 1; i < n.length; i++) {
    if (z <= n[i].z) {
      const a = n[i - 1];
      const b = n[i];
      const f = (z - a.z) / (b.z - a.z || 1);
      const d = ((b.d - a.d + 540) % 360) - 180;
      return [a.v + (b.v - a.v) * f, (a.d + d * f + 360) % 360];
    }
  }
  const e = n.at(-1);
  return [e.v, e.d];
}
// Hand-drawn profile: c = chosen points, joined by a smooth curve (monotone cubic Hermite of Fritsch
// and Carlson, in the logarithm of height).
// It goes through the points and never invents a maximum between them; two points are enough to give a
// log profile. Constant wind above the last one
function smoothCurve(ground, c) {
  const P = c
    .map((a) => ({ ...a, s: Math.log(Math.max(a.z - ground, 10)) }))
    .sort((a, b) => a.s - b.s)
    .filter((a, i, L) => !i || a.s - L[i - 1].s > 1e-3);
  const m = P.length;
  if (m < 2) {
    return P.map(({ z, d, v }) => ({ z, d, v }));
  }
  const p = [];
  for (let i = 0; i < m - 1; i++) {
    p.push((P[i + 1].v - P[i].v) / (P[i + 1].s - P[i].s));
  }
  const t = P.map((_, i) =>
    i == 0
      ? p[0]
      : i == m - 1
        ? p[m - 2]
        : p[i - 1] * p[i] <= 0
          ? 0
          : (2 * p[i - 1] * p[i]) / (p[i - 1] + p[i]),
  );
  const H = new Set(P.map((a) => Math.round((a.z - ground) * 10) / 10));
  const top = P[m - 1].z - ground;
  for (const h of [15, 20, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500, 700, 1000, 1500, 2000, 3000]) {
    if (h < top) {
      H.add(h);
    }
  }
  return [...H]
    .sort((a, b) => a - b)
    .map((h) => {
      const s = Math.log(Math.max(h, 10));
      let i = 0;
      while (i < m - 2 && s > P[i + 1].s) {
        i++;
      }
      const w = P[i + 1].s - P[i].s;
      const x = clamp((s - P[i].s) / w, 0, 1);
      const y = x * x;
      const q = y * x;
      return {
        z: ground + h,
        d: profileWind({ n: P }, ground + h)[1],
        v: Math.max(
          0,
          (2 * q - 3 * y + 1) * P[i].v +
            (q - 2 * y + x) * w * t[i] +
            (3 * y - 2 * q) * P[i + 1].v +
            (q - y) * w * t[i + 1],
        ),
      };
    });
}
const handDrawnProfile = (ground, c) => ({ ground, c, n: smoothCurve(ground, c), src: 'main', t: '' });
// Shapes of the wind over open ground, for a given wind at 10 m: ratio to the wind at 10 m = (h/10)^a
// up to 300 m, constant above.
// "normale" is the log profile of the engine (logProfile): 1.35 at 50 m, 1.5 at 100 m, 1.73 at 300 m
const PROFILE_SHAPES = { faible: 0.08, normale: 0, forte: 0.25 };
// Ratio to the wind at 10 m, at height h
const profileShape = (f, h) =>
  PROFILE_SHAPES[f] ? (clamp(h, 1, 300) / 10) ** PROFILE_SHAPES[f] : logProfile(h);
// Profile with one of these shapes, for 10 km/h at 10 m
const shapedProfile = (f, ground) => ({
  ground,
  v0: 10,
  d0: 0,
  src: 'main',
  t: '',
  n: [10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 250, 300].map((h) => ({
    z: ground + h,
    d: 0,
    v: 10 * profileShape(f, h),
  })),
});
// Log profile of a wind at 10 m
const logarithmicProfile = (ground, v, d) => ({
  ground,
  n: [10, 50, 100, 200, 300].map((h) => ({ z: ground + h, d, v: Math.round(v * logProfile(h)) })),
});
// Table of the profile, every 10 m, for the solver (opt.wind) and the preview. e: ridge height that air
// from below can climb over
function profileTable(P, e) {
  const pas = 10;
  const z0 = P.ground + 10;
  const n = Math.max(2, Math.ceil((P.n.at(-1).z - z0) / pas) + 2);
  const T = {
    ground: P.ground,
    v0: P.v0,
    e,
    step: pas,
    V: new Float32Array(n),
    A: new Float32Array(n),
    B: new Float32Array(n),
  };
  for (let i = 0; i < n; i++) {
    const [v, d] = profileWind(P, z0 + i * pas);
    const r = ((d - P.d0) * Math.PI) / 180;
    T.V[i] = v;
    T.A[i] = Math.cos(r);
    T.B[i] = Math.sin(r);
  }
  return T;
}
// Multiplier of the profile at the point, relative to the log profile: (x, y, z) -> strength, direction
// left in f.r
function profileMultiplier({ Z, N, dx }, T) {
  const zs = blur(Z, N, Math.max(1, Math.round(170 / dx)));
  const lv = windTableReader(T);
  const f = (x, y, z) => {
    const r = (f.r = lv(0.5 * (bilinear(Z, N, x, y) + bilinear(zs, N, x, y)), z));
    return clamp(r[0] / (T.v0 * logProfile(r[3])), 0, 8);
  };
  return f;
}
// Instant preview: the field computed for a log profile is brought, at each altitude, to the strength
// and direction of the profile.
// Mass is no longer conserved: it is replaced as soon as the full computation with this profile is
// ready. F.force: see profileMultiplier
function previewProfile(smp, G, T) {
  const force = profileMultiplier(G, T);
  const F = (x, y, z, a, b, o) => {
    const k = force(x, y, z);
    const [, c, s] = force.r;
    smp(x, y, z, a * c - b * s, a * s + b * c, o);
    o[0] *= k;
    o[1] *= k;
    o[2] *= k;
    return o;
  };
  F.force = force;
  return F;
}
// Field computed with this profile from the start (opt.wind)
function profileSampler(smp, G, T) {
  const F = (x, y, z, a, b, o) => smp(x, y, z, a, b, o);
  F.force = profileMultiplier(G, T);
  return F;
}
// Profile in a sharing link: "ground,v0,d0,model,time_altitude,direction,speed_...". Values are bounded
// when read
const encodeProfile = (P) =>
  [
    [P.ground, P.v0, P.d0, P.src || 'main', P.t || ''].join(','),
    ...(P.c || P.n).map((a) => [a.z, a.d, a.v].join(',')),
  ].join('_');
// Reads a profile written by encodeProfile, null if it is not valid
function decodeProfile(s) {
  const [e, ...L] = String(s || '')
    .split('_')
    .map((a) => a.split(','));
  const nb = (v, a, b) => (v != null && v !== '' && Number.isFinite(+v) ? clamp(+v, a, b) : null);
  if (!L.length || L.length > 30) {
    return null;
  }
  const n = L.map((a) => ({
    z: nb(a[0], -100, PROFILE_TOP + 500),
    d: nb(a[1], 0, 360),
    v: nb(a[2], 0, 250),
  }));
  const P = {
    ground: nb(e[0], -100, 4800),
    v0: nb(e[1], 1, 50),
    d0: nb(e[2], 0, 360),
    src: Object.prototype.hasOwnProperty.call(WEATHER_MODELS, e[3]) ? e[3] : 'main',
    t: /^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(e[4] || '') ? e[4] : '',
    n,
  };
  if ([P.ground, P.v0, P.d0, ...n.flatMap((a) => [a.z, a.d, a.v])].includes(null)) {
    return null;
  }
  n.sort((a, b) => a.z - b.z);
  for (const a of n) {
    a.d %= 360;
  }
  return P.src == 'main' ? { ...P, ...handDrawnProfile(P.ground, n) } : P;
}
