// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Physics at one point: lift, wind, turbulence, risk. Eddies for the whole map are computed by several workers.

// ---- physics at a point ----
const altitudeAt = (x, y) => (settings.mode == 's' ? bilinear(Z, N, x, y) + settings.h : settings.ngf);
const windGivenAtRidges = () => settings.ref == 'a';
// wind given at ridge altitude; breezes added to the wind and the lift (a weather station already
// measures them)
const breezesActive = () => settings.ab && settings.ref != 'b';
// Wind profile that replaces the log profile of the engine: forecast by altitude (m), hand-drawn (h),
// or shape chosen for a wind at 10 m or at a station
let shapeCache = {};
// Median altitude of the zone, rounded to 10 m
const medianGround = () => Math.round(Z.slice().sort()[Z.length >> 1] / 10) * 10;
// Wind profile in use, null for the log profile
const activeProfile = () =>
  settings.ref == 'm'
    ? settings.pf
    : settings.ref == 'h'
      ? settings.pm
      : settings.ref != 'a' && settings.fo != 'normale'
        ? shapeCache.k == generation + settings.fo
          ? shapeCache.P
          : (shapeCache = { k: generation + settings.fo, P: shapedProfile(settings.fo, medianGround()) }).P
        : null;
const hasProfile = () => !!activeProfile();
const profileByAltitude = () => (settings.ref == 'm' || settings.ref == 'h') && hasProfile();
// wind expected above the highest points of the zone: the one at the ridges, or the one of the profile
const windAloft = () =>
  windGivenAtRidges()
    ? settings.vm
    : hasProfile()
      ? (profileWind(activeProfile(), highestGround + 100)[0] * settings.vm) / activeProfile().v0
      : 0;
// Ratio between the wind entered and the wind over open ground at 10 m
function windFactor() {
  if (settings.ref != 'a' && settings.ref != 'b') {
    return 1;
  }
  if (windGivenAtRidges()) {
    return ALOFT_FACTOR;
  }
  const [a, b] = windVector(settings.deg);
  shownWind(settings.x, settings.y, bilinear(Z, N, settings.x, settings.y) + +settings.hb, a, b, windOut);
  return 1 / clamp(Math.hypot(windOut[0], windOut[1]), 0.25, 3);
}
let surroundings = null;
let baseSurroundings = null;
let reliefSpan = 0;
const wakeOut = [0, 0, 0, 0, 0];
// Distance over which eddies are followed downwind, m
const wakeReach = () => clamp(8 * reliefSpan, 1400, 9600);
// ground altitude in cell indices, including outside the zone (wide grid)
const groundAt = (x, y) =>
  surroundings && (x < 0 || y < 0 || x > N - 1 || y > N - 1)
    ? bilinear(
        surroundings.Z,
        surroundings.N,
        ((x - (N - 1) / 2) * dx) / surroundings.dx + (surroundings.N - 1) / 2,
        ((y - (N - 1) / 2) * dx) / surroundings.dx + (surroundings.N - 1) / 2,
      )
    : bilinear(Z, N, x, y);
let leeCache = {};
let leeCacheSize = 0;
// Places where the air separates, for one wind direction (kept in memory)
const leeSourcesFor = (d) => {
  d = ((d % 360) + 360) % 360;
  let v = leeCache[d];
  if (!v) {
    if (leeCacheSize > 40 || !Object.keys(leeCache).length) {
      leeCache = {};
      leeCacheSize = 0;
    }
    leeCacheSize++;
    v = leeCache[d] = leeSources(Z, N, dx, baseWind, d, baseSurroundings);
  }
  return v;
};
// ---- eddies computed on several cores; kept with their direction as long as the height and the shelter do not change ----
const wakeWorkers = [];
let wakeQueue = [];
let wakeJobId = 0;
// If a worker fails, computeRiskMap does the computation in the page
function createWakeWorker() {
  const url = URL.createObjectURL(
    new Blob(
      [
        ENG +
          `;const M={};onmessage=e=>{const {id,g,L,h,far,j0,j1,v}=e.data;if(g)M.g=g;if(L)M.L=L;const {Z,N,dx}=M.g,F=v?wakeRows3D(Z,N,dx,M.L,h,far,v.p,v.M,j0,j1,v.shelter):wakeRows(Z,N,dx,M.L,h,far,j0,j1);postMessage({id,F},[F.buffer])}`,
      ],
      { type: 'text/javascript' },
    ),
  );
  const w = new Worker(url);
  w.onmessage = (e) => {
    const t = w.t;
    w.t = null;
    t.fin(e.data.F);
    nextWakeJob(w);
  };
  w.onerror = () => {
    w.cancelled = true;
    const L = [w.t, ...wakeQueue];
    w.t = null;
    wakeQueue = [];
    for (const t of L) {
      t?.ko();
    }
  };
  return w;
}
// Gives the next strip of the map to a free worker
function nextWakeJob(w) {
  const t = wakeQueue.shift();
  if (!t) {
    return;
  }
  w.t = t;
  const m = { id: ++wakeJobId, h: t.h, far: t.far, j0: t.j0, j1: t.j1, v: t.v };
  if (w.Z !== t.Z) {
    w.Z = t.Z;
    m.g = { Z: t.Z, N: t.N, dx: t.dx };
  }
  if (w.L !== t.L) {
    w.L = t.L;
    const { wakes: _wakes, ...L } = t.L;
    m.L = L;
  }
  w.postMessage(m);
}
const wakeTeam = () => {
  if (!wakeWorkers.length) {
    for (let i = 0, m = clamp((navigator.hardwareConcurrency || 2) - 1, 2, 6); i < m; i++) {
      wakeWorkers.push(createWakeWorker());
    }
  }
};
const stopWakes = () => {
  wakeQueue = [];
};
// Returns {F, n} for each direction; step(p) follows the progress
async function wakesForDirections(degs, pas) {
  const h = settings.mode == 's' ? settings.h : -settings.ngf;
  const D = degs.map(leeSourcesFor);
  const A = D.filter((L, i) => D.indexOf(L) == i && L.wakes?.h !== h);
  if (!A.length) {
    return D.map((L) => L.wakes.F);
  }
  wakeTeam();
  const m = wakeWorkers.length;
  const B = Math.ceil(N / (m * 2));
  const total = A.length * Math.ceil(N / B);
  let fait = 0;
  const G = N;
  const X = dx;
  const zz = Z;
  const f = wakeReach();
  await Promise.all(
    A.map(async (L) => {
      const T = [];
      for (let j0 = 0; j0 < G; j0 += B) {
        T.push(
          new Promise((done, onError) =>
            wakeQueue.push({
              L,
              Z: zz,
              N: G,
              dx: X,
              h,
              far: f,
              j0,
              j1: Math.min(G, j0 + B),
              fin: (F) => {
                fait++;
                pas(fait / total);
                done([j0, F]);
              },
              ko: onError,
            }),
          ),
        );
      }
      for (const w of wakeWorkers) {
        if (!w.t && !w.cancelled) {
          nextWakeJob(w);
        }
      }
      const F = Array.from({ length: 6 }, () => new Float32Array(G * G));
      for (const [j0, P] of await Promise.all(T)) {
        const n = P.length / 6;
        for (let q = 0; q < 6; q++) {
          F[q].set(P.subarray(q * n, q * n + n), j0 * G);
        }
      }
      L.wakes = { h, F };
    }),
  );
  return D.map((L) => L.wakes.F);
}
// sink: the stronger of the two estimates, with and without pockets, so that nothing is removed from
// the risk zones
const baseOut = [0, 0, 0];
// risk at a point for one direction: [level, standard deviation, size, cause, upwind relief, vertical
// velocity]
// F, c: eddies already computed for cell c (see wakesForDirections)
// Too much wind, as a gust in km/h, breeze included: R[7] speed, R[8] danger, R[9] ratio to the wind
// over open ground (or to the ridge wind entered).
// Caution from 30 only where the terrain speeds the wind up, otherwise the whole plain would be
// yellow; from 36, the wing no longer moves forward hands up: flagged everywhere
// The mean wind grows with height, the difference between gust and mean does not: gustAtHeight(h) is
// the gust at height h, expressed on the profile of the mean wind (km/h at 10 m)
const STRONG_WIND_STEPS = [30, TRIM_SPEED, 45];
const gustAtHeight = (h, k = 1) =>
  windUnit *
  (settings.vm +
    (settings.vr - settings.vm) / (windGivenAtRidges() ? 1 : Math.max(1, k * logProfile(Math.max(h, 5)))));
// Gust over open ground at height h, km/h
const openGust = (h, k) =>
  windGivenAtRidges() ? settings.vr : gustAtHeight(h, k) * logProfile(Math.max(h, 5)) * k;
// wind given by altitude: multiplier of the profile at the point
const profileForceAt = (x, y, z) => (shownWind.force ? shownWind.force(x, y, z) : 1);
// Danger of too strong a wind: fills R[7], R[8], R[9]
function rateStrongWind(v, meanValue, h, R, k) {
  const l = openGust(h, k);
  const e = levelIndex(v, STRONG_WIND_STEPS);
  R[7] = v;
  R[9] = l > 3 ? v / l : 1;
  R[8] = meanValue >= TRIM_SPEED ? Math.max(3, e) : e >= 2 || R[9] >= 1.1 ? e : 0;
}
// Risk at a point, at the gust. R: [level 0 to 3, agitation (m/s), size of the eddies (m), cause,
// height of the relief upwind, vertical air motion (m/s), distance, then see rateStrongWind].
// F, c: eddies already computed for the map, and index of the cell
function riskAt(x, y, z, deg, R, F, c) {
  const L = leeSourcesFor(deg);
  const k = (windUnit * settings.vr) / 3.6;
  if (F) {
    wakeOut[0] = F[0][c];
    wakeOut[1] = F[1][c];
    wakeOut[2] = F[2][c];
    wakeOut[3] = F[3][c];
    wakeOut[5] = F[4][c];
    wakeOut[6] = F[5][c];
  } else {
    wakeAt(Z, N, dx, L, x, y, z, wakeOut, wakeReach(), true);
  }
  shownWind(x, y, z, L.a, L.b, windOut);
  if (shownWind !== baseWind) {
    baseWind(x, y, z, L.a, L.b, baseOut);
    if (baseOut[2] < windOut[2]) {
      windOut[2] = baseOut[2];
    }
  }
  const B = breezeAt(x, y, z);
  const sv =
    wakeOut[0] *
    k *
    (settings.js == 'stable' ? 1.2 : 1) *
    lightWindFactor(wakeOut[6] * windUnit * Math.max(settings.vm, settings.vr / 1.4)) *
    (shownWind.ridgeDamping ? shownWind.ridgeDamping(x, y, z, L.a, L.b) : 1);
  const sb = B[3] * BREEZE_GUST;
  const s = Math.hypot(sv, sb);
  const w = windOut[2] * k + B[2] * BREEZE_GUST;
  const a = levelIndex(s, RISK_LEVELS);
  const b = levelIndex(Math.max(-w, 0), SINK_LEVELS);
  R[0] = Math.max(a, b, windAloft() >= STRONG_ALOFT ? 1 : 0);
  R[1] = s;
  R[2] = sb > sv ? B[4] : wakeOut[1];
  R[3] = b > a ? 3 : sb > sv ? 4 : wakeOut[2];
  R[4] = sb > sv ? B[6] : wakeOut[3];
  R[5] = w;
  R[6] = sb > sv ? B[7] : wakeOut[5];
  const h = z - bilinear(Z, N, x, y);
  const kf = profileForceAt(x, y, z);
  const kr = gustAtHeight(h, kf) / 3.6;
  const km = (windUnit * settings.vm) / 3.6;
  rateStrongWind(
    Math.hypot(windOut[0] * kr + B[0] * BREEZE_GUST, windOut[1] * kr + B[1] * BREEZE_GUST) * 3.6,
    Math.hypot(windOut[0] * km + B[0], windOut[1] * km + B[1]) * 3.6,
    h,
    R,
    kf,
  );
  return R;
}
// danger due to the breeze alone, without weather wind
const breezeOnlyRisk = (x, y, z) => {
  const B = breezeAt(x, y, z);
  return Math.max(
    levelIndex(B[3] * BREEZE_GUST, RISK_LEVELS),
    levelIndex(Math.max(-B[2] * BREEZE_GUST, 0), SINK_LEVELS),
  );
};
// Directions looked at for the risk
const windDirections = () =>
  settings.va ? [settings.deg, settings.deg - 20, settings.deg + 20] : [settings.deg];
// Highest risk among these directions
function worstRisk(x, y, z) {
  let B = null;
  for (const d of windDirections()) {
    const q = riskAt(x, y, z, d, []);
    if (!B || q[0] > B[0]) {
      B = q;
    }
  }
  return B;
}
// Strongest wind among these directions
const strongestWindAt = (x, y, z) =>
  windDirections()
    .map((d) => riskAt(x, y, z, d, []))
    .reduce((a, b) => (b[8] > a[8] ? b : a));
// Height above ground of the disturbed air, m
function disturbedHeight(x, y) {
  const g = bilinear(Z, N, x, y);
  let t = 0;
  for (let h = 10; h <= 800; h += h < 200 ? 10 : 25) {
    if (worstRisk(x, y, g + h)[0] >= 1) {
      t = h;
    }
  }
  return t;
}
// Everything the map and the texts show at a point
function evaluateAt(x, y, z) {
  const [a, b] = windVector(settings.deg);
  shownWind(x, y, z, a, b, windOut);
  turbulenceAt(Z, N, dx, groundSources, x, y, z, turbulenceOut);
  wakeAt(Z, N, dx, leeSourcesFor(settings.deg), x, y, z, wakeOut, wakeReach());
  const pa = shownWind.part ? shownWind.part(x, y, z, a, b) : 1;
  const m = Math.min(1, (1 - SHELTER_LOSS * wakeOut[4]) / pa);
  const sm = 0.12 * Math.exp(-Math.max(z - bilinear(Z, N, x, y), 3) / 600);
  if (wakeOut[0] * wakeOut[0] > turbulenceOut[0] * turbulenceOut[0] - sm * sm) {
    const h = Math.max(z - bilinear(Z, N, x, y), 3);
    const a = sm * sm;
    const b = wakeOut[0] * wakeOut[0];
    turbulenceOut[0] = Math.sqrt(a + b);
    turbulenceOut[1] = (a * clamp(0.8 * h, 5, 120) + b * wakeOut[1]) / (a + b);
    turbulenceOut[3] = wakeOut[0] > sm ? 1 : 0;
  }
  if (shownWind.ridgeDamping) {
    turbulenceOut[0] *= shownWind.ridgeDamping(x, y, z, a, b);
  }
  const k = (windUnit * settings.vm) / 3.6;
  const k2 = (windUnit * settings.vr) / 3.6;
  const kr = gustAtHeight(z - bilinear(Z, N, x, y), profileForceAt(x, y, z)) / 3.6;
  const b3 = breezeAt(x, y, z);
  const background = sm * (shownWind.ridgeDamping ? shownWind.ridgeDamping(x, y, z, a, b) : 1);
  const sr = Math.hypot(
    Math.sqrt(Math.max(turbulenceOut[0] * turbulenceOut[0] - background * background, 0)) * k,
    b3[3],
  );
  const s1 = turbulenceOut[0] * k;
  const L1 = (s1 * s1 * turbulenceOut[1] + b3[3] * b3[3] * b3[4]) / (s1 * s1 + b3[3] * b3[3] || 1);
  const u0 = windOut[0] * m;
  const v0 = windOut[1] * m;
  const k0 = Math.max(settings.vm / 3.6, 3);
  return {
    w: windOut[2] * m * k + b3[2],
    wb: b3[2],
    v: Math.hypot(u0 * k + b3[0], v0 * k + b3[1]) * 3.6,
    vg: Math.hypot(u0 * kr + b3[0] * BREEZE_GUST, v0 * kr + b3[1] * BREEZE_GUST) * 3.6,
    s: Math.hypot(s1, b3[3]),
    sr,
    sg: Math.hypot(turbulenceOut[0] * k2, b3[3] * BREEZE_GUST),
    L: L1 || turbulenceOut[1],
    dw: windOut[2] * m * (k2 - k),
    u: (u0 * k + b3[0]) / k0,
    vv: (v0 * k + b3[1]) / k0,
    wake: b3[3] > s1 ? 1 : turbulenceOut[3],
    // share of the weather wind left by the shelter of the relief, 0 to 1
    remaining: Math.min(pa, 1 - SHELTER_LOSS * wakeOut[4]),
  };
}
