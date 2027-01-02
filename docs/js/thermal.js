// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Sun, heat, thermals and slope breezes. Adds to engine.js and landcover.js, without access to the page.
const RAD = Math.PI / 180;
const BUOYANCY = 9.81 / 293;
const HEAT_CAPACITY = 1150; // g/temperature, heat capacity of the air (J/m³/K, around 500-1000 m)

// Position of the sun (simplified NOAA algorithm): elevation h and azimuth az from north, in radians
function sunPosition(ms, la, lo) {
  const T = (ms / 864e5 - 10957.5) / 36525;
  const L = (280.46646 + 36000.76983 * T) * RAD;
  const M = (357.52911 + 35999.05029 * T) * RAD;
  const lam = L + ((1.914602 - 0.004817 * T) * Math.sin(M) + 0.019993 * Math.sin(2 * M)) * RAD;
  const eps = (23.439291 - 0.0130042 * T) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const H = (280.46061837 + 360.98564736629 * (ms / 864e5 - 10957.5) + lo) * RAD - ra;
  const f = la * RAD;
  const h = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  return {
    h,
    az: Math.atan2(
      -Math.cos(dec) * Math.sin(H),
      Math.cos(f) * Math.sin(dec) - Math.sin(f) * Math.cos(dec) * Math.cos(H),
    ),
  };
}
// Direct (facing the sun) and diffuse radiation, W/m². highCloud: high clouds 0..1; low: share of the
// sky covered by cumulus or stratus 0..1
function radiation(h, highCloud, low, alt = 500) {
  if (h <= 0) {
    return { dir: 0, dif: h > -0.1 ? 10 * (1 + h / 0.1) : 0 };
  }
  const d = h / RAD;
  const am = Math.exp(-alt / 8000) / (Math.sin(h) + 0.50572 * (d + 6.07995) ** -1.6364);
  const clear = 1361 * 0.7 ** (am ** 0.678);
  const s = Math.sin(h);
  const v = 1 - 0.75 * highCloud;
  const b = 1 - low;
  return { dir: clear * v * b, dif: clear * s * (0.12 + 0.35 * (1 - v) * b + 0.28 * low) };
}
const HEAT_SHARE = { sec: 0.5, normal: 0.35, humide: 0.22 };
// share of the net radiation that heats the air; stability K/m
const LAPSE_RATE = { stable: 0.007, moyen: 0.0045, instable: 0.0025 };
// Heat flux towards the air, W/m² (negative: the ground cools the air)
// alb, part, nuit: land-cover coefficients (landcover.js); by default, the same average ground everywhere
function heatFlux(G, o, alb = 0.2, part = HEAT_SHARE[o.humid], nightFactor = 0.35) {
  const net = (1 - alb) * G - 75 * (1 - 0.5 * o.highCloud) * (1 - 0.85 * o.low);
  return (net > 0 ? part : nightFactor) * net;
}

// State of the day: the heat stored since sunrise deepens the convective layer, all the less as the air
// is stable
// ground: average [albedo, share, slowness, night] of the area
function dayState(ms, la, lo, o, alt = 400, ground = []) {
  const [alb, part, , nightFactor] = ground;
  let q = 0;
  for (let t = ms - 18 * 36e5; t < ms; t += 9e5) {
    const s = sunPosition(t + 45e4, la, lo);
    const r = radiation(s.h, o.highCloud, o.low, alt);
    const H = heatFlux(r.dir * Math.max(Math.sin(s.h), 0) + r.dif, o, alb, part, nightFactor);
    q = Math.max(0, q + (H * 900) / HEAT_CAPACITY);
    if (s.h < -0.02) {
      q = 0;
    }
  }
  const s = sunPosition(ms, la, lo);
  const r = radiation(s.h, o.highCloud, o.low, alt);
  const G = r.dir * Math.max(Math.sin(s.h), 0) + r.dif;
  const H = heatFlux(G, o, alb, part, nightFactor);
  return { s, r, G, H, zi: clamp(Math.sqrt((2.6 * q) / LAPSE_RATE[o.stab]), 0, 3500) };
}
// Slope of the terrain at a cell: [east, south]
const gradientAt = (Z, N, dx, i, j) => [
  (Z[j * N + Math.min(i + 1, N - 1)] - Z[j * N + Math.max(i - 1, 0)]) /
    ((Math.min(i + 1, N - 1) - Math.max(i - 1, 0)) * dx),
  (Z[Math.min(j + 1, N - 1) * N + i] - Z[Math.max(j - 1, 0) * N + i]) /
    ((Math.min(j + 1, N - 1) - Math.max(j - 1, 0)) * dx),
];
// Sunshine received by each cell, cast shadows included. high(x, y): altitude outside the grid, in cells
function insolation(Z, N, dx, s, r, high) {
  const G = new Float32Array(N * N);
  const x = Math.sin(s.az);
  const y = -Math.cos(s.az);
  const t = Math.tan(Math.max(s.h, 0));
  const c = Math.cos(s.h);
  const sh = Math.sin(s.h);
  let mx = -1e9;
  for (const z of Z) {
    mx = Math.max(mx, z);
  }
  for (let j = 0, o = 0; j < N; j++) {
    for (let i = 0; i < N; i++, o++) {
      const [a, b] = gradientAt(Z, N, dx, i, j);
      const n = Math.hypot(1, a, b);
      const cs = (-a * x * c - b * y * c + sh) / n;
      let l = s.h > 0 ? Math.max(cs, 0) : 0;
      if (l) {
        let d = 1.5 * dx;
        let p = 1;
        while (d < 12000) {
          const X = i + (x * d) / dx;
          const Y = j + (y * d) / dx;
          const in_ = X >= 0 && Y >= 0 && X <= N - 1 && Y <= N - 1;
          if (!in_ && !high) {
            break;
          }
          const z = in_ ? bilinear(Z, N, X, Y) : high(X, Y);
          if (z == null) {
            break;
          }
          const e = z - Z[o] - d * t;
          if (e > 0) {
            p = 0;
            break;
          }
          if (in_ && Z[o] + d * t > mx && !high) {
            break;
          }
          d += Math.max(dx, d * 0.06);
        }
        l *= p;
      }
      G[o] = r.dir * l + (r.dif * (1 + 1 / n)) / 2;
    }
  }
  return G;
}
function localExtremum(Z, N, r, sg) {
  // local minimum (sg=1) or maximum (sg=-1) in a square of half-side r
  let a = Float32Array.from(Z, (v) => v * sg);
  let b = new Float32Array(N * N);
  for (const [d, e] of [
    [1, N],
    [N, 1],
  ]) {
    for (let l = 0; l < N; l++) {
      for (let i = 0; i < N; i++) {
        let m = 1e9;
        for (let q = Math.max(0, i - r); q <= Math.min(N - 1, i + r); q++) {
          m = Math.min(m, a[l * e + q * d]);
        }
        b[l * e + i * d] = m;
      }
    }
    [a, b] = [b, a];
  }
  return blur(
    a.map((v) => v * sg),
    N,
    Math.max(1, r >> 2),
  );
}
// Slope breeze: balance between buoyancy, friction and entrainment (Mahrt 1982, as used by WindNinja)
// Upslope in the sun, downslope when the ground cools the air. low/high: altitude of the nearby foot and top
function slopeFlow(Z, N, dx, Q, low, high) {
  const zs = blur(Z, N, Math.max(1, Math.round(40 / dx)));
  const q = blur(Q, N, Math.max(1, Math.round(80 / dx)));
  const n = N * N;
  const u = new Float32Array(n);
  const v = new Float32Array(n);
  const d = new Float32Array(n);
  const ep = Math.max(40, (verticalLevels(Z, dx)[1] - verticalLevels(Z, dx)[0]) * 1.5);
  for (let j = 0, o = 0; j < N; j++) {
    for (let i = 0; i < N; i++, o++) {
      const [a, b] = gradientAt(zs, N, dx, i, j);
      const g = Math.hypot(a, b);
      const up = q[o] > 0;
      const D = Math.max(up ? Z[o] - low[o] : high[o] - Z[o], 10);
      d[o] = clamp(0.06 * D, ep, 160);
      if (g < 1e-4) {
        continue;
      }
      const V =
        (Math.min(Math.cbrt((((BUOYANCY * Math.abs(q[o])) / HEAT_CAPACITY) * D) / (up ? 0.4 : 0.08)), 7) *
          smoothstep(0.03, 0.18, g) *
          (up ? 1 : -1)) /
        Math.hypot(1, g);
      u[o] = (V * a) / g;
      v[o] = (V * b) / g;
    }
  }
  return { u, v, d };
}
// What both breezes share: grids, land covers, sunshine of the day
function breezeContext(p) {
  const { Z, N, dx, rings, la, lo, ms, o } = p;
  const all = [{ Z, N, dx }, ...rings];
  const big = all[all.length - 1];
  const alts = Float32Array.from(all[Math.min(1, all.length - 1)].Z).sort();
  const zref = alts[Math.floor(alts.length * 0.3)];
  const coverSet = p.covers ? coverSettings(o) : null;
  const ground = all.map((g, k) => (p.covers?.[k] ? coverCoefficients(p.covers[k], g.N, coverSet) : null));
  // the ceiling depends on the area, not on the site alone
  const wide = ground[Math.min(1, all.length - 1)] ?? ground[0];
  const J = dayState(ms, la, lo, o, zref, wide?.m);
  return { all, big, J, top: zref + J.zi, zref, ground, large: wide };
}
// Valley floor and ridges around each cell, for each grid
function valleyAndRidges(all) {
  const A = all[Math.min(1, all.length - 1)].Z;
  let a0 = 1e9;
  let a1 = -1e9;
  for (const z of A) {
    a0 = Math.min(a0, z);
    a1 = Math.max(a1, z);
  }
  const dn = a1 - a0 > 500 ? 3000 : 1200;
  const BH = [];
  let ref = null;
  for (let k = all.length - 1; k >= 0; k--) {
    const g = all[k];
    if (k || all.length == 1) {
      const R = Math.max(2, Math.round(dn / g.dx));
      BH[k] = [localExtremum(g.Z, g.N, R, 1), localExtremum(g.Z, g.N, R, -1)];
      ref = k;
    } else {
      const h = all[ref];
      BH[k] = BH[ref].map((A) => {
        const B = new Float32Array(g.N * g.N);
        for (let j = 0, c = 0; j < g.N; j++) {
          for (let i = 0; i < g.N; i++, c++) {
            B[c] = bilinear(
              A,
              h.N,
              ((i - (g.N - 1) / 2) * g.dx) / h.dx + (h.N - 1) / 2,
              ((j - (g.N - 1) / 2) * g.dx) / h.dx + (h.N - 1) / 2,
            );
          }
        }
        return B;
      });
    }
  }
  return BH;
}
// Full computation at a given time. rings: surrounding terrains, from the nearest to the widest.
// covers (optional): land-cover types per cell for each grid, see classifyCover(); without them, the
// ground is uniform
function computeBreezes(p, progress) {
  const { all, big, J, top, zref, ground, large: wide } = breezeContext(p);
  const { Z, N, dx, la, lo, ms, o } = p;
  const surroundingAltitude = (k) => {
    const g = all[k];
    return (x, y) => {
      for (let m = k + 1; m < all.length; m++) {
        const h = all[m];
        const X = ((x - (g.N - 1) / 2) * g.dx) / h.dx + (h.N - 1) / 2;
        const Y = ((y - (g.N - 1) / 2) * g.dx) / h.dx + (h.N - 1) / 2;
        if (X >= 0 && Y >= 0 && X <= h.N - 1 && Y <= h.N - 1) {
          return bilinear(h.Z, h.N, X, Y);
        }
      }
      return null;
    };
  };
  const T = [
    [0, 0.4, 0.1],
    [-30, 0.35, 0.15],
    [-60, 0.25, 0.25],
    [-120, 0, 0.25],
    [-180, 0, 0.25],
  ]
    .filter((e) => e[1] || wide)
    .map(([m, w, l]) => {
      const s = sunPosition(ms + m * 6e4, la, lo);
      return [s, radiation(s.h, o.highCloud, o.low, zref), w, l];
    }); // the ground reacts with a delay: one hour, or three for slow land covers
  const flux = (k) => {
    const g = all[k];
    const Q = new Float32Array(g.N * g.N);
    const C = ground[k]?.C;
    const m = wide?.m;
    let G0 = null;
    for (const [s, r, w, l] of T) {
      const G = insolation(g.Z, g.N, g.dx, s, r, k < all.length - 1 ? surroundingAltitude(k) : null);
      G0 ??= G;
      for (let c = 0; c < Q.length; c++) {
        if (C) {
          Q[c] += (w + (l - w) * C[2][c]) * heatFlux(G[c], o, C[0][c], C[1][c], C[3][c]);
        } else if (m) {
          Q[c] += (w + (l - w) * m[2]) * heatFlux(G[c], o, m[0], m[1], m[3]);
        } else {
          Q[c] += w * heatFlux(G[c], o);
        }
      }
    }
    return [G0, Q];
  };
  // above the ceiling, or at night, stable air damps vertical motion
  const sig = (z) => (J.H > 0 ? 0.12 + 0.88 * smoothstep(150, -50, z - top) : 0.12);
  const pas = all.map((g, k) => g.N * g.N * (k == all.length - 1 ? 3.5 : 1));
  const total = pas.reduce((a, b) => a + b);
  let done = 0; // progress weighted by the work of each grid
  const reportProgress = (k) => (q) => progress?.((done + 2 * q * pas[k]) / total);
  let prev = null;
  let res = null;
  const BH = valleyAndRidges(all);
  for (let k = all.length - 1; k >= 0; k--) {
    const g = all[k];
    const [G, Q] = flux(k);
    const S = solve3D(g.Z, g.N, g.dx, {
      slope: slopeFlow(g.Z, g.N, g.dx, Q, ...BH[k]),
      sig,
      nest: prev,
      progress: reportProgress(k),
    });
    done += pas[k];
    prev = { S, Z: g.Z };
    if (!k) {
      res = { S, G, Q };
    }
  }
  // strength of thermals: w* scale (Deardorff) with the local flux and the depth of convective air
  // above the point
  const Qs = blur(res.Q, N, Math.max(1, Math.round(60 / dx)));
  const W = new Float32Array(N * N);
  for (let c = 0; c < N * N; c++) {
    const e = Math.max(top - Z[c], 0.35 * J.zi);
    W[c] = Qs[c] > 5 && J.zi > 150 ? Math.cbrt(((BUOYANCY * Qs[c]) / HEAT_CAPACITY) * e) : 0;
  }
  const S =
    p.valley?.v > 0
      ? addBreeze(res.S, unitValleyBreeze(p, p.valley.deg, valleyFreedom(p)), p.valley.v)
      : res.S;
  return { S, G: res.G, Q: Qs, W, J, top, zref };
}
// Valley breeze set by hand. It fills the bottom of valleys and goes around the terrain rather than over it.
// Computed for 1 m/s on the valley floors, then multiplied by the chosen strength: changing the
// strength needs no new computation.
// freedom: freedom of vertical motion. By day, the breeze also climbs the slopes it hits, more so in
// unstable air
const valleyFreedom = (p) =>
  breezeContext(p).J.H > 0 ? { stable: 0.1, moyen: 0.25, instable: 0.5 }[p.o.stab] : 0.03;
function unitValleyBreeze(p, deg, freedom, progress) {
  // returns {U, V, W}, without using the time or the sun
  const all = [{ Z: p.Z, N: p.N, dx: p.dx }, ...p.rings];
  const BH = valleyAndRidges(all);
  const [a, b] = windVector(deg);
  const pas = all.map((g, k) => g.N * g.N * (k == all.length - 1 ? 3.5 : 1));
  const total = pas.reduce((a, b) => a + b);
  let prev = null;
  let R = null;
  let done = 0;
  for (let k = all.length - 1; k >= 0; k--) {
    const g = all[k];
    const n = g.N * g.N;
    const [low, high] = BH[k];
    const d = Float32Array.from(low, (z, c) => clamp(0.45 * (high[c] - z), 200, 900));
    R = solve3D(g.Z, g.N, g.dx, {
      slope: { u: new Float32Array(n).fill(a), v: new Float32Array(n).fill(b), d, base: low },
      sig: () => freedom,
      nest: prev,
      progress: (q) => progress?.((done + 2 * q * pas[k]) / total),
    });
    done += pas[k];
    prev = { S: R, Z: g.Z };
  }
  const { Z, N } = p;
  const [low, high] = BH[0];
  const s = breezeSampler(R);
  const o = [0, 0, 0];
  const M = [];
  for (let j = 2; j < N - 2; j += 2) {
    for (let i = 2; i < N - 2; i += 2) {
      const c = j * N + i;
      if (Z[c] - low[c] < 40 + 0.1 * (high[c] - low[c])) {
        s(i, j, Z[c] + 50, o);
        M.push(Math.hypot(o[0], o[1]));
      }
    }
  }
  M.sort((x, y) => x - y);
  const f = 1 / clamp(M.length ? M[M.length >> 1] : 1, 0.3, 3);
  const { U, V, W } = R.f[0];
  for (let c = 0; c < U.length; c++) {
    U[c] *= f;
    V[c] *= f;
    W[c] = W[c] == W[c] ? W[c] * f : 0;
  }
  return { U, V, W };
}
// Complete breeze field: slope breezes S + v times the unit valley breeze B. S is not modified
// Lake breeze set by hand: it blows from open water towards all shores. Computed for 1 m/s at the
// shore, then multiplied by the chosen strength.
// A lake: water of the land-cover map, more than 0.3 km² in one piece once arms narrower than about 300
// m are removed (rivers, ponds)
function findLakes(covers, Z, N, dx) {
  // returns {water, d: distance to the shore (negative on water), alt: altitude of the nearest lake,
  // depth}, or null
  const n = N * N;
  const T = LAND_COVERS.findIndex((t) => t.id == 'water');
  const E = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    E[c] = covers[c * COVER_COUNT + T] > 0.5 ? 1 : 0;
  }
  const F = blur(E, N, Math.max(1, Math.round(130 / dx)));
  const L = new Int32Array(n);
  const alt = [0];
  const km = [0];
  let k = 0;
  for (let c = 0; c < n; c++) {
    if (L[c] || !E[c] || F[c] < 0.93) {
      continue;
    }
    k++;
    const q = [c];
    const z = [];
    L[c] = k;
    let a = 0;
    while (q.length) {
      const e = q.pop();
      const i = e % N;
      const j = (e / N) | 0;
      z.push(Z[e]);
      // the core of the lake extends to its shores, without going up the rivers
      if (F[e] >= 0.93) {
        a++;
      }
      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const X = i + x;
        const Y = j + y;
        const f = Y * N + X;
        if (X >= 0 && Y >= 0 && X < N && Y < N && E[f] && !L[f] && F[f] >= 0.45) {
          L[f] = k;
          q.push(f);
        }
      }
    }
    z.sort((x, y) => x - y);
    alt.push(z[z.length >> 1]);
    km.push((a * dx * dx) / 1e6);
  }
  if (!km.some((v) => v >= 0.3)) {
    return null;
  }
  const water = Float32Array.from(L, (v) => (v && km[v] >= 0.3 ? 1 : 0));
  // distance to the shore and nearest lake, step by step
  const dist = (ok) => {
    const D = new Float32Array(n).fill(1e9);
    const W = new Int32Array(n);
    for (let c = 0; c < n; c++) {
      if (ok(c)) {
        D[c] = 0;
        W[c] = L[c];
      }
    }
    for (let p = 0; p < 2; p++) {
      for (let r = 0; r < n; r++) {
        const c = p ? n - 1 - r : r;
        const i = c % N;
        const j = (c / N) | 0;
        const s = p ? -1 : 1;
        for (const [x, y, w] of [
          [-s, 0, 1],
          [0, -s, 1],
          [-s, -s, 1.414],
          [s, -s, 1.414],
        ]) {
          const X = i + x;
          const Y = j + y;
          if (X < 0 || Y < 0 || X >= N || Y >= N) {
            continue;
          }
          const f = Y * N + X;
          if (D[f] + w * dx < D[c]) {
            D[c] = D[f] + w * dx;
            W[c] = W[f];
          }
        }
      }
    }
    return [D, W];
  };
  const [A, W] = dist((c) => water[c] > 0);
  const [B] = dist((c) => !water[c]);
  const d = new Float32Array(n);
  const H = new Float32Array(n);
  const depth = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    d[c] = water[c] ? -Math.min(B[c], 1e5) : A[c];
    H[c] = alt[W[c]];
    depth[c] = clamp(170 * Math.sqrt(Math.sqrt(Math.max(km[W[c]], 0.3))), 120, 350);
  }
  return { water, d, alt: H, depth };
}
// freedom: as for the valley breeze. covers: land-cover types for each grid. Returns {U, V, W}, or
// {noLake: true}
function unitLakeBreeze(p, freedom, progress) {
  const all = [{ Z: p.Z, N: p.N, dx: p.dx }, ...p.rings];
  const Q = all.map((g, k) => (p.covers?.[k] ? findLakes(p.covers[k], g.Z, g.N, g.dx) : null));
  if (!Q[0]) {
    return { noLake: true };
  }
  const pas = all.map((g, k) => g.N * g.N * (k == all.length - 1 ? 3.5 : 1));
  const total = pas.reduce((a, b) => a + b);
  let prev = null;
  let R = null;
  let done = 0;
  for (let k = all.length - 1; k >= 0; k--) {
    const g = all[k];
    const { N, dx } = g;
    const n = N * N;
    // lake not visible on this grid: no breeze here
    const q = Q[k] || { d: new Float32Array(n).fill(1e5), alt: g.Z, depth: new Float32Array(n).fill(200) };
    const s = blur(q.d, N, Math.max(1, Math.round(150 / dx)));
    const u = new Float32Array(n);
    const v = new Float32Array(n);
    // starts over the water near the shore, weakens within a few kilometres inland
    for (let j = 0, c = 0; j < N; j++) {
      for (let i = 0; i < N; i++, c++) {
        const a = Math.max(i - 1, 0);
        const b = Math.min(i + 1, N - 1);
        const e = Math.max(j - 1, 0);
        const f = Math.min(j + 1, N - 1);
        const x = (s[j * N + b] - s[j * N + a]) / ((b - a) * dx);
        const y = (s[f * N + i] - s[e * N + i]) / ((f - e) * dx);
        const l = Math.max(Math.hypot(x, y), 0.5);
        const m = s[c] > 0 ? Math.exp(-s[c] / 3000) : Math.exp(s[c] / 400);
        u[c] = (x / l) * m;
        v[c] = (y / l) * m;
      }
    }
    R = solve3D(g.Z, N, dx, {
      slope: { u, v, d: q.depth, base: q.alt },
      sig: () => freedom,
      nest: prev,
      progress: (t) => progress?.((done + 2 * t * pas[k]) / total),
    });
    done += pas[k];
    prev = { S: R, Z: g.Z };
  }
  const { Z, N } = p;
  const q = Q[0];
  const s = breezeSampler(R);
  const o = [0, 0, 0];
  const M = [];
  for (let j = 2; j < N - 2; j++) {
    for (let i = 2; i < N - 2; i++) {
      const c = j * N + i;
      if (q.d[c] > 0 && q.d[c] <= 250 && Z[c] < q.alt[c] + 60) {
        s(i, j, Z[c] + 50, o);
        M.push(Math.hypot(o[0], o[1]));
      }
    }
  }
  M.sort((x, y) => x - y);
  const f = 1 / clamp(M.length ? M[M.length >> 1] : 1, 0.3, 3);
  const { U, V, W } = R.f[0];
  for (let c = 0; c < U.length; c++) {
    U[c] *= f;
    V[c] *= f;
    W[c] = W[c] == W[c] ? W[c] * f : 0;
  }
  return { U, V, W };
}
// Adds v times the breeze B to the field S
function addBreeze(S, B, v) {
  const g = (A, B) => {
    const C = new Float32Array(A.length);
    for (let c = 0; c < C.length; c++) {
      C[c] = A[c] + v * B[c];
    }
    return C;
  };
  const f = S.f[0];
  return { ...S, f: [{ U: g(f.U, B.U), V: g(f.V, B.V), W: g(f.W, B.W) }] };
}
// Reads a breeze field: a single field for both wind axes
const breezeSampler = (S) => {
  const f = rawSampler({ ...S, f: [S.f[0], S.f[0]] });
  return (x, y, z, o) => f(x, y, z, 1, 0, o);
};
// Convergence lines: the winds near the ground face each other on both sides of the point. wind(i, j)
// -> [u, v]
function confluenceField(N, dx, wind) {
  const n = N * N;
  const U = new Float32Array(n);
  const V = new Float32Array(n);
  const C = new Float32Array(n);
  const e = Math.max(1, Math.round(70 / dx));
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      [U[c], V[c]] = wind(i, j);
    }
  }
  for (let j = e; j < N - e; j++) {
    for (let i = e; i < N - e; i++) {
      let m = 0;
      for (const [a, b] of [
        [1, 0],
        [0, 1],
        [0.707, 0.707],
        [0.707, -0.707],
      ]) {
        const p = Math.round(j + b * e) * N + Math.round(i + a * e);
        const q = Math.round(j - b * e) * N + Math.round(i - a * e);
        const x = U[p] * a + V[p] * b;
        const y = U[q] * a + V[q] * b;
        if (x < -0.25 && y > 0.25) {
          m = Math.max(m, y - x);
        }
      }
      C[j * N + i] = m;
    }
  }
  return C;
}
