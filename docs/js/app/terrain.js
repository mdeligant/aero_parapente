// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Terrain download from IGN, nested grids, memory limits and start of the flow solver.

// ---- loading and solver ----
// 3D solution of the flow, one worker per wind axis. wind: table of a wind by altitude, or nothing
// (log profile).
// onProgress(share done); done(S, ext): field of the zone and surrounding grids. Returns a way to interrupt it.
// deg: a single solution, for this direction, over the terrain with its pockets of slow air filled
// (see fillPockets)
function solveFlow(wind, onProgress, done, onError, deg) {
  const url = URL.createObjectURL(
    new Blob(
      [
        ENG +
          `;onmessage=({data})=>{const R=solveNested(data,p=>postMessage({p}));postMessage(R,[R.S,...R.O].flatMap(s=>{const {U,V,W}=s.f[0];return [U.buffer,V.buffer,W.buffer]}))}`,
      ],
      { type: 'text/javascript' },
    ),
  );
  const singleDirection = deg != null;
  const got = [];
  const progress = [0, 0];
  const G0 = singleDirection ? { Z, N, dx, ext: surroundings } : null;
  const filledGrids = singleDirection
    ? (g) => (g ? [{ Z: fillPockets(g, deg), N: g.N, dx: g.dx }, ...filledGrids(g.ext)] : [])
    : null;
  const L = singleDirection ? filledGrids(G0) : null;
  const R = singleDirection ? L.slice(1) : site.rings;
  const G = singleDirection ? L[0] : { Z, N, dx };
  const q = coarseningFactor(N);
  const singleAxis = oneAxisAtATime(N);
  const W = [];
  const startAxis = (axis) => {
    const w = new Worker(url);
    W.push(w);
    w.onmessage = (e) => {
      if (!e.data.S) {
        progress[axis] = e.data.p;
        return onProgress(singleDirection ? progress[0] : (progress[0] + progress[1]) / 2);
      }
      got[axis] = e.data;
      if (singleDirection) {
        got[1] = got[0];
      }
      w.terminate();
      if (!got[0] || !got[1]) {
        if (singleAxis) {
          startAxis(1);
        }
        return;
      }
      URL.revokeObjectURL(url);
      const mergeAxes = (a, b) => {
        a.f = [a.f[0], b.f[0]];
        return a;
      };
      const withProfile = (g) => (wind ? (s) => profileSampler(s, g, wind) : (s) => s);
      let ext = null;
      for (let q = R.length - 1; q >= 0; q--) {
        ext = { ...R[q], smp: withProfile(R[q])(sampler(mergeAxes(got[0].O[q], got[1].O[q]), R[q].Z)), ext };
      }
      const S1 = mergeAxes(got[0].S, got[1].S);
      done(S1, ext, withProfile(G)(sampler(S1, G.Z)));
    };
    w.onerror = () => {
      stopAll();
      onError();
    };
    w.postMessage({ Z: G.Z, N, dx, axis, rings: R, wind, q, dir: singleDirection ? windVector(deg) : null });
  };
  const stopAll = () => {
    for (const w of W) {
      w.terminate();
    }
    URL.revokeObjectURL(url);
  };
  startAxis(0);
  if (!singleAxis && !singleDirection) {
    startAxis(1);
  }
  return stopAll;
}
let cancelSolve = () => {};
// Computes the flow over the zone, then everything that depends on it
function solveSite() {
  const id = ++generation;
  const t0 = performance.now();
  cancelSolve();
  cancelProfileSolve();
  cancelDirectionSolve();
  directionSolves.clear();
  directionPreview = null;
  profileSolve = null;
  computeId++;
  S = null;
  siteSearch = null;
  riskFields = null;
  breezes = null;
  breezeKey = '';
  stopBreezes();
  for (const t of addedBreezeTasks()) {
    t.r = t.key = null;
  }
  breezeTasks.kp = '';
  leeCache = {};
  scanId++;
  sectionRunning = false;
  $('busy').hidden = false;
  $('busy').firstChild.data = tr('Computing the flow over the terrain');
  showProgress('busy', 0);
  updateTexts();
  drawMap();
  markLargeSolve(N);
  cancelSolve = solveFlow(
    null,
    (p) => showProgress('busy', p),
    (S1, ext, s) => {
      if (id != generation) {
        return;
      }
      markLargeSolve(0);
      S = S1;
      rawWind = s;
      shownWind = null;
      surroundings = ext;
      directionPreview = leePockets({ Z, N, dx, ext });
      $('busy').hidden = true;
      try {
        localStorage.setItem(
          'aero-vitesse-2',
          (performance.now() - t0) / 1e3 / solverLoad(site.n, site.rings),
        );
      } catch {}
      {
        const g = (site.rings.at(-1) || { Z }).Z;
        const q = Float32Array.from(g).sort();
        site.ridgeAltitude = Math.max(500, Math.round(q[Math.floor(0.9 * q.length)] / 250) * 250);
      }
      updateShownWind();
      if (site.auto) {
        const k = site.auto;
        site.auto = 0;
        if (k.la) {
          [settings.x, settings.y] = toGrid(k.la, k.lo);
        } else {
          findBestPoint();
        }
      }
      scheduleUpdate();
      setSectionRunning(sectionWanted);
      if (settings.layer == 'f') {
        scanDirections();
      }
      if (settings.ref == 'm') {
        refreshProfileForZone();
      }
    },
    () => {
      if (id != generation) {
        return;
      }
      markLargeSolve(0);
      if (N > LARGE_GRID && ZONE_SIZES[site.size]) {
        lowerMemoryLimit(memoryNeeded(N, !oneAxisAtATime(N)));
        const plus = allowedCells(site.size)
          .filter((v) => v >= site.s)
          .sort((a, b) => a - b)[0];
        // both axes together did not fit: one after the other
        if (plus == site.s) {
          return solveSite();
        }
        const [la, lo] = toLatLon(settings.x, settings.y);
        $('busy').firstChild.data =
          tr`Not enough memory: computing again with a ${formatNumber(plus, plus % 1 ? 1 : 0)} m grid.`;
        loadZone(site.la, site.lo, site.size, null, { la, lo }, plus).catch(() => {
          $('busy').firstChild.data = tr(
            'The computation failed, probably for lack of memory. Choose a coarser grid.',
          );
        });
        return;
      }
      $('busy').firstChild.data = tr(
        'The computation failed, probably for lack of memory. Choose a coarser grid.',
      );
    },
  );
  if (breezesWithFlow()) {
    requestBreezes();
  }
}
// Moves the chosen point to where the air rises most
function findBestPoint() {
  const [a, b] = windVector(settings.deg);
  let m = -9;
  for (let j = 12; j < N - 12; j++) {
    for (let i = 12; i < N - 12; i++) {
      shownWind(i, j, Z[j * N + i] + 50, a, b, windOut);
      if (windOut[2] > m) {
        m = windOut[2];
        settings.x = i;
        settings.y = j;
      }
    }
  }
}
// Height between the lowest and the highest point of several grids
const reliefRange = (...A) => {
  let a = 1e9;
  let b = -1e9;
  for (const Q of A) {
    if (Q) {
      for (const z of Q) {
        a = Math.min(a, z);
        b = Math.max(b, z);
      }
    }
  }
  return b - a;
};
// Shows a new zone. keep: the chosen point stays
function setSite(s, keep) {
  site = s;
  mapView.k = 1;
  mapView.x = mapView.y = 0;
  applyMapView();
  N = s.n;
  dx = s.s;
  Z = s.Z;
  lowestGround = 1e9;
  highestGround = -1e9;
  for (const z of Z) {
    lowestGround = Math.min(lowestGround, z);
    highestGround = Math.max(highestGround, z);
  }
  reliefSpan = reliefRange(Z, s.rings[0]?.Z);
  if (!keep) {
    settings.x = settings.y = (N - 1) / 2;
  }
  settings.ngf = clamp(
    settings.ngf,
    Math.ceil(lowestGround / 5) * 5 + 20,
    Math.ceil(highestGround / 5) * 5 + 300,
  );
  solveSite();
  if (s.covers === undefined) {
    loadCovers(s);
  }
}
// Metres per degree of longitude and latitude
const metersPerDegree = (la) => {
  const p = (la * Math.PI) / 180;
  return [
    111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p),
    111132.95 - 559.85 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p),
  ];
};
let hasHoles = false;
// Light smoothing (weights 1 2 1)
const smoothTerrain = (T, n) => {
  const Q = T.slice();
  const k = [1, 2, 1];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let b = -1; b < 2; b++) {
        for (let a = -1; a < 2; a++) {
          v += k[a + 1] * k[b + 1] * T[clamp(j + b, 0, n - 1) * n + clamp(i + a, 0, n - 1)];
        }
      }
      Q[j * n + i] = v / 16;
    }
  }
  return Q;
};
// IGN terrain (RGE ALTI): the grid is cut into tiles of 512 pixels, downloaded four at a time and
// then assembled.
// Each cell gets the mean of m x m pixels; beyond 35 m per pixel IGN no longer serves this layer.
const TILE_SIZE = 512;
// IGN terrain as images of altitudes, in tiles
async function fetchTerrainTiles(la, lo, n, s, say) {
  const m = s <= 10 ? 1 : s <= 25 ? 2 : Math.max(4, Math.ceil(s / 32));
  const W = n * m;
  const A = new Float32Array(W * W);
  const [S0, W0, N0, E0] = boundingBox(la, lo, n * s);
  const L = [];
  let done = 0;
  for (let y = 0; y < W; y += TILE_SIZE) {
    for (let x = 0; x < W; x += TILE_SIZE) {
      L.push([x, y, Math.min(TILE_SIZE, W - x), Math.min(TILE_SIZE, W - y)]);
    }
  }
  const total = L.length;
  const fetchTile = async ([x, y, w, h]) => {
    const b = [
      N0 - ((N0 - S0) * (y + h)) / W,
      W0 + ((E0 - W0) * x) / W,
      N0 - ((N0 - S0) * y) / W,
      W0 + ((E0 - W0) * (x + w)) / W,
    ];
    for (let e = 0; ; e++) {
      try {
        const r = await fetch(
          `https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&FORMAT=image/x-bil;bits=32&CRS=EPSG:4326&BBOX=${b.map((v) => v.toFixed(8))}&WIDTH=${w}&HEIGHT=${h}`,
          { signal: AbortSignal.timeout?.(30000) },
        );
        if (!r.ok) {
          throw new Error('IGN ' + r.status);
        }
        const q = await r.arrayBuffer();
        if (q.byteLength != w * h * 4) {
          throw new Error('IGN : tuile illisible');
        }
        const V = new Float32Array(q);
        for (let j = 0; j < h; j++) {
          A.set(V.subarray(j * w, j * w + w), (y + j) * W + x);
        }
        say(++done / total);
        return;
      } catch (x) {
        if (e) {
          throw x;
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  };
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      while (L.length) {
        await fetchTile(L.shift());
      }
    }),
  );
  const T = new Float32Array(n * n);
  for (let j = 0, c = 0; j < n; j++) {
    for (let i = 0; i < n; i++, c++) {
      let v = 0;
      let k = 0;
      for (let b = 0; b < m; b++) {
        for (let a = 0; a < m; a++) {
          const z = A[(j * m + b) * W + i * m + a];
          if (z > -400 && z < 9000) {
            v += z;
            k++;
          }
        }
      }
      T[c] = k * 2 >= m * m ? v / k : NaN;
    }
  }
  return T;
}
// Cells without data (abroad, sea): extended from the nearest known cell. A plateau at 0 m next to
// high ground is also a hole
function fillHoles(T, n, min) {
  const V = [1, -1, n, -n];
  const neighbour = (c, f) => {
    const x = c % n;
    for (const d of V) {
      const e = c + d;
      if (e < 0 || e >= n * n || (d == 1 && x == n - 1) || (d == -1 && !x)) {
        continue;
      }
      f(e);
    }
  };
  const vu = new Uint8Array(n * n);
  for (let c0 = 0; c0 < n * n; c0++) {
    if (T[c0] !== 0 || vu[c0]) {
      continue;
    }
    const q = [c0];
    const edge = [];
    vu[c0] = 1;
    for (let h = 0; h < q.length; h++) {
      neighbour(q[h], (e) => {
        if (T[e] === 0) {
          if (!vu[e]) {
            vu[e] = 1;
            q.push(e);
          }
        } else if (T[e] == T[e]) {
          edge.push(T[e]);
        }
      });
    }
    edge.sort((a, b) => a - b);
    if (!edge.length || edge[edge.length >> 1] > 30) {
      for (const c of q) {
        T[c] = NaN;
      }
    }
  }
  let q = [];
  for (let c = 0; c < n * n; c++) {
    if (T[c] == T[c]) {
      q.push(c);
    }
  }
  const part = q.length / n / n;
  if (part < min || !q.length) {
    throw new Error('hors couverture');
  }
  for (let h = 0; h < q.length; h++) {
    neighbour(q[h], (e) => {
      if (T[e] != T[e]) {
        T[e] = T[q[h]];
        q.push(e);
      }
    });
  }
  return part;
}
// Terrain from the tiles or, if they fail, point by point
async function fetchTerrain(la, lo, n, s, say, min) {
  let T;
  let part;
  try {
    T = await fetchTerrainTiles(la, lo, n, s, say);
    part = fillHoles(T, n, min);
  } catch {
    return fetchTerrainPoints(la, lo, n, s, say, min);
  }
  pickerLive = true;
  if (part < 0.98) {
    hasHoles = true;
  }
  return smoothTerrain(T, n);
}
// Fallback: IGN elevation service, point by point
async function fetchTerrainPoints(la, lo, n, s, say, min) {
  const step = Math.floor(4900 / n);
  const [mx, my] = metersPerDegree(la);
  const R = ((n - 1) / 2) * s;
  const x0 = lo - R / mx;
  const x1 = lo + R / mx;
  const y1 = la + R / my;
  const dl = s / my;
  const rows = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a += step) {
    const b = Math.min(n, a + step);
    const X = [];
    const Y = [];
    say(a / n);
    for (let j = a; j < b; j++) {
      const l = (y1 - j * dl).toFixed(6);
      X.push((j % 2 ? x1 : x0).toFixed(6), (j % 2 ? x0 : x1).toFixed(6));
      Y.push(l, l);
    }
    // IGN accepts 5 requests per second and per IP address on this service
    if (a) {
      await new Promise((r) => setTimeout(r, 250));
    }
    const q = await fetch(
      `https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevationLine.json?resource=ign_rge_alti_wld&delimiter=|&zonly=false&sampling=${(b - a) * n}&lon=${X.join('|')}&lat=${Y.join('|')}`,
    );
    if (!q.ok) {
      throw new Error('IGN ' + q.status);
    }
    for (const e of (await q.json()).elevations) {
      const j = Math.round((y1 - e.lat) / dl);
      if (rows[j] && e.z > -500) {
        rows[j].push([((e.lon - x0) * mx) / s, e.z]);
      }
    }
  }
  const T = new Float32Array(n * n);
  let got = 0;
  const bad = [];
  rows.forEach((r, j) => {
    r.sort((a, b) => a[0] - b[0]);
    got += r.length;
    if (r.length < 2) {
      bad.push(j);
      return;
    }
    let k = 0;
    for (let i = 0; i < n; i++) {
      while (k < r.length - 2 && r[k + 1][0] < i) {
        k++;
      }
      const [a, b] = [r[k], r[k + 1]];
      const t = clamp((i - a[0]) / (b[0] - a[0] || 1), 0, 1);
      T[j * n + i] = a[1] + (b[1] - a[1]) * t;
    }
  });
  pickerLive = true;
  const part = got / n / n;
  if (part < min || bad.length == n) {
    throw new Error('hors couverture');
  }
  // abroad: terrain extended from the known edge
  for (const j of bad) {
    let d = 1;
    while (bad.includes(j - d) || j - d < 0) {
      if (bad.includes(j + d) || j + d >= n) {
        d++;
      } else {
        break;
      }
    }
    const f = j - d >= 0 && !bad.includes(j - d) ? j - d : j + d;
    T.copyWithin(j * n, f * n, f * n + n);
  }
  if (part < 0.98) {
    hasHoles = true;
  }
  return smoothTerrain(T, n);
}
// ---- embedded region around Baulme-la-Roche (2 x 2 tiles at zoom 13) ----
const toMercator = (la, lo) => [
  ((lo + 180) / 360) * 2 ** REGION.z - REGION.x,
  ((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * 2 ** REGION.z - REGION.y,
];
const fromMercator = (x, y) => [
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + REGION.y)) / 2 ** REGION.z))) * 180) / Math.PI,
  ((x + REGION.x) / 2 ** REGION.z) * 360 - 180,
];
let regionTerrain = null;
// Altitudes of the embedded region
const getRegionTerrain = () =>
  (regionTerrain ??= Float32Array.from(
    new Uint16Array(Uint8Array.from(atob(REGION.dem), (c) => c.charCodeAt(0)).buffer),
    (v) => v / 20 + 200,
  ));
// South, west, north, east of a square of `size` metres
const boundingBox = (la, lo, size) => {
  const [mx, my] = metersPerDegree(la);
  const R = size / 2;
  return [la - R / my, lo - R / mx, la + R / my, lo + R / mx];
};
// True if the square fits in the embedded region
const insideRegion = (la, lo, size) => {
  if (!REGION) {
    return false;
  }
  const [s, w, n, e] = boundingBox(la, lo, size);
  const [a, b] = toMercator(n, w);
  const [c, d] = toMercator(s, e);
  return a >= 0 && b >= 0 && c <= 2 && d <= 2;
};
// embedded wide terrain (cells of about 78 m) around the Baulme region
let wideTerrain = null;
// Same for the wide embedded terrain: corners in this terrain, or null
const insideWide = (la, lo, size) => {
  if (!WIDE) {
    return null;
  }
  const [s, w, n, e] = boundingBox(la, lo, size);
  const f = (a, o) => {
    const p = toMercator(a, o);
    const k = 2 ** (WIDE.z - REGION.z);
    return [((p[0] + REGION.x) * k - WIDE.x) / WIDE.span, ((p[1] + REGION.y) * k - WIDE.y) / WIDE.span];
  };
  const a = f(n, w);
  const b = f(s, e);
  return a[0] >= 0 && a[1] >= 0 && b[0] <= 1 && b[1] <= 1 ? [a, b] : null;
};
const RING_MARGIN = 3200;
// Cell of the surrounding terrain, always wider than the default cell of the zone
const ringCell = (size) => (size > 15000 ? 160 : size > 10000 ? 100 : 80);
// cell of the surrounding terrain, always wider than the recommended cell
const ringPoints = (size) => (size + 2 * RING_MARGIN) / ringCell(size) + 1;
const RING3_MARGIN = 12800;
const RING3_CELL = 320;
const HIGH_RELIEF = 500;
// third level: only if the relief exceeds 500 m
const ring3Points = (size) => Math.round((size + 2 * RING3_MARGIN) / RING3_CELL) + 1;
// Surrounding terrain taken from the embedded data
function embeddedRing(la, lo, size) {
  const r = insideWide(la, lo, size + 2 * RING_MARGIN);
  if (!r) {
    return null;
  }
  wideTerrain ??= Float32Array.from(
    new Uint16Array(Uint8Array.from(atob(WIDE.dem), (c) => c.charCodeAt(0)).buffer),
    (v) => v / 20 + 100,
  );
  const n = ringPoints(size);
  const T = new Float32Array(n * n);
  const [a, b] = r;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      T[j * n + i] = bilinear(
        wideTerrain,
        WIDE.n,
        (a[0] + ((b[0] - a[0]) * i) / (n - 1)) * WIDE.n - 0.5,
        (a[1] + ((b[1] - a[1]) * j) / (n - 1)) * WIDE.n - 0.5,
      );
    }
  }
  return T;
}
// Latitude, longitude -> cells of the zone
const toGrid = (la, lo) => {
  const [s, w, n, e] = boundingBox(site.la, site.lo, site.size);
  return [((lo - w) / (e - w)) * (N - 1), ((n - la) / (n - s)) * (N - 1)];
};
// Cells of the zone -> latitude, longitude
const toLatLon = (x, y) => {
  const [s, w, n, e] = boundingBox(site.la, site.lo, site.size);
  return [n - ((n - s) * y) / (N - 1), w + ((e - w) * x) / (N - 1)];
};
// Terrain of the zone taken from the embedded data
function embeddedTerrain(la, lo, size, n) {
  const [S0, W0, N0, E0] = boundingBox(la, lo, size);
  const T = new Float32Array(n * n);
  const A = getRegionTerrain();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [x, y] = toMercator(N0 + ((S0 - N0) * j) / (n - 1), W0 + ((E0 - W0) * i) / (n - 1));
      T[j * n + i] = bilinear(A, 512, x * 256 - 0.5, y * 256 - 0.5);
    }
  }
  return T;
}
// Map or photo taken from the embedded data
async function embeddedImage(k, la, lo, size) {
  const [s, w, n, e] = boundingBox(la, lo, size);
  const [a, b] = toMercator(n, w);
  const [c, d] = toMercator(s, e);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1200;
  const g = cv.getContext('2d');
  const f = 1200 / (c - a);
  const h = 1200 / (d - b);
  await Promise.all(
    REGION[k].map(async (u, q) => {
      const im = new Image();
      im.src = u;
      await im.decode();
      g.drawImage(im, ((q & 1) - a) * f, ((q >> 1) - b) * h, f + 0.6, h + 0.6);
    }),
  );
  return cv.toDataURL('image/jpeg', 0.85);
}
// Address of an IGN image
const wmsUrl = (l, f, b, px = 1200) =>
  `https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${l}&STYLES=&FORMAT=image/${f}&CRS=EPSG:4326&BBOX=${b.map((v) => v.toFixed(6))}&WIDTH=${px}&HEIGHT=${px}`;
// Possible zone sizes and cells offered for each; the first value is the default cell
const ZONE_SIZES = {
  1600: [10, 2.5, 5, 20],
  3200: [20, 5, 10, 40],
  4800: [30, 7.5, 10, 15, 20, 40],
  6400: [40, 10, 20],
  10000: [40, 20, 25, 50],
  15000: [60, 25, 50, 75],
  20000: [80, 40, 50, 100],
};
// Cell asked for, or the default one
const cellSizeFor = (size, s) => (ZONE_SIZES[size].includes(+s) ? +s : ZONE_SIZES[size][0]);
// Work of the solver, in cells x iterations; used to estimate the duration from the last computation
// on this device
const solverLoad = (n, R) =>
  n * n * (R.length ? 100 : 350) + R.reduce((s, r, i) => s + r.N * r.N * (i < R.length - 1 ? 100 : 350), 0);
// Memory of the computation, in GB: 75 bytes per cell and per wind axis, plus 12 for the result; 66
// levels at most.
// Both axes together are faster, one after the other takes almost half the memory.
// The browser does not always tell the memory of the device, and never what is still free: only half
// of it is counted, a quarter on a phone.
// A computation stopped for lack of memory lowers the limit from then on ('aero-plafond')
const memoryNeeded = (n, ensemble) => (n * n * 66 * (ensemble ? 150 : 87)) / 1e9;
const LARGE_GRID = 401;
const memoryLimit = () => {
  const isPhone = matchMedia('(pointer:coarse)').matches;
  const m = navigator.deviceMemory;
  let p = 9;
  try {
    p = +localStorage.getItem('aero-plafond') || 9;
  } catch {}
  return Math.min(m ? m * (isPhone ? 0.25 : 0.55) : isPhone ? 1 : 4.4, p);
};
// True if the computation fits, one wind axis after the other if needed
const fitsInMemory = (n) => n <= LARGE_GRID || memoryNeeded(n, false) <= memoryLimit();
// Cells offered on this device
const allowedCells = (size) => ZONE_SIZES[size].filter((v) => fitsInMemory(Math.round(size / v) + 1));
// True if both wind axes do not fit together
const oneAxisAtATime = (n) => n > LARGE_GRID && memoryNeeded(n, true) > memoryLimit();
const lowerMemoryLimit = (go) => {
  try {
    localStorage.setItem('aero-plafond', (go * 0.95).toFixed(2));
  } catch {}
};
try {
  const go = +localStorage.getItem('aero-essai');
  if (go) {
    lowerMemoryLimit(go);
  }
  localStorage.removeItem('aero-essai');
} catch {} // the page stopped abruptly during a large computation
// Notes that a large computation is running, to know later if the page stopped during it
const markLargeSolve = (n) => {
  try {
    if (n > LARGE_GRID) {
      localStorage.setItem('aero-essai', memoryNeeded(n, !oneAxisAtATime(n)).toFixed(2));
    } else {
      localStorage.removeItem('aero-essai');
    }
  } catch {}
};
addEventListener('pagehide', () => markLargeSolve(0));
// Step of the intermediate grid of large computations, and of the breezes: divisor that brings the
// zone down to 401 points per side at most
const coarseningFactor = (n) => {
  let q = 1;
  while ((n - 1) / q > LARGE_GRID - 1 || (n - 1) % q) {
    q++;
  }
  return q;
};
// Loads terrain, surroundings and images of a zone, then computes it
async function loadZone(la, lo, size, say, keep = null, s0 = 0) {
  const s = cellSizeFor(
    size,
    !s0 || fitsInMemory(Math.round(size / s0) + 1) ? s0 : Math.min(...allowedCells(size)),
  );
  const n = Math.round(size / s) + 1;
  say = say || (() => {});
  const loc = insideRegion(la, lo, size);
  const b = boundingBox(la, lo, size);
  const nom = tr`Area ${formatNumber(la, 3)} N, ${formatNumber(lo, 3)} E`;
  const name =
    pickerLive || !loc
      ? fetch(`https://data.geopf.fr/geocodage/reverse?lon=${lo.toFixed(5)}&lat=${la.toFixed(5)}&limit=1`, {
          signal: AbortSignal.timeout?.(5000),
        })
          .then((r) => r.json())
          .then((j) => j.features[0]?.properties.city || nom)
          .catch(() => nom)
      : nom;
  hasHoles = false;
  const Zn = loc
    ? embeddedTerrain(la, lo, size, n)
    : await fetchTerrain(la, lo, n, s, (p) => say(p * 0.55), 0.9);
  const rings = [];
  const Z2 =
    embeddedRing(la, lo, size) ||
    (await fetchTerrain(la, lo, ringPoints(size), ringCell(size), (p) => say(0.55 + p * 0.3), 0.4).catch(
      () => null,
    ));
  if (Z2) {
    rings.push({ Z: Z2, N: ringPoints(size), dx: ringCell(size) });
    if (reliefRange(Zn, Z2) > HIGH_RELIEF) {
      const Z3 = await fetchTerrain(
        la,
        lo,
        ring3Points(size),
        RING3_CELL,
        (p) => say(0.85 + p * 0.15),
        0.35,
      ).catch(() => null);
      if (Z3) {
        rings.push({ Z: Z3, N: ring3Points(size), dx: RING3_CELL });
      }
    }
  }
  const [plan, ortho] =
    pickerLive || !loc
      ? [
          wmsUrl('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'png', b),
          wmsUrl('HR.ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg', b),
        ]
      : await Promise.all(['plan', 'ortho'].map((k) => embeddedImage(k, la, lo, size)));
  setSite({
    name: await name,
    n,
    s,
    Z: Zn,
    plan,
    ortho,
    la,
    lo,
    size,
    rings,
    holes: hasHoles,
    auto: keep || 1,
    coverImages:
      SITE && Math.abs(la - SITE.lat) < 2e-5 && Math.abs(lo - SITE.lon) < 2e-5 && size == 3200 && s == 20
        ? SITE.coverImages
        : null,
  });
}
