// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Land-cover types (CoSIA map by IGN) and how each of them heats the air. Loaded by the page and by the
// background computation.
//
// alb : share of sunlight reflected by the ground (albedo).
// bow : Bowen ratio, heat given to the air / heat lost in evaporation, for a [dry, normal, moist] ground.
// stored: share of the energy kept by the ground during the day.
// slow: 0 = reacts in less than one hour, 1 = over three hours. This is what keeps lift going in the evening.
// night: cooling of the air at night, compared with grassland.
//
// Albedos and Bowen ratios: summer values of the AERSURFACE tables (EPA), as given in Ontario guideline A-11.
// Adjustments marked (a): conifers and broadleaves raised towards FLUXNET measurements (Wilson et al. 2002);
// ploughed land between fallow and bare ground; ripe crops, vineyards, "slow" and "night": estimates of
// the author, to be calibrated.
const LAND_COVERS = [
  {
    id: 'grass',
    name: 'Short grass, lawn',
    rgb: [140, 215, 106],
    alb: 0.2,
    bow: [2, 0.8, 0.4],
    stored: 0.1,
    slow: 0,
    night: 1,
  },
  {
    id: 'crops',
    name: 'Crops or meadow',
    rgb: [222, 207, 85],
    alb: 0.2,
    bow: [1.5, 0.5, 0.3],
    stored: 0.1,
    slow: 0,
    night: 1,
  },
  {
    id: 'ploughed',
    name: 'Ploughed field',
    rgb: [208, 163, 73],
    alb: 0.18,
    bow: [2.5, 1, 0.6],
    stored: 0.15,
    slow: 0.1,
    night: 0.9,
  }, // (a)
  {
    id: 'vineyard',
    name: 'Vineyard',
    rgb: [176, 130, 144],
    alb: 0.18,
    bow: [2, 0.8, 0.4],
    stored: 0.12,
    slow: 0.1,
    night: 0.9,
  }, // (a)
  {
    id: 'scrub',
    name: 'Scrub',
    rgb: [181, 195, 53],
    alb: 0.18,
    bow: [2.5, 1, 0.8],
    stored: 0.1,
    slow: 0.1,
    night: 0.9,
  },
  {
    id: 'broadleaf',
    name: 'Broadleaf trees',
    rgb: [76, 145, 41],
    alb: 0.16,
    bow: [0.7, 0.4, 0.25],
    stored: 0.12,
    slow: 0.5,
    night: 0.6,
  }, // (a)
  {
    id: 'conifer',
    name: 'Conifers',
    rgb: [18, 100, 33],
    alb: 0.12,
    bow: [1, 0.6, 0.4],
    stored: 0.12,
    slow: 0.5,
    night: 0.6,
  }, // (a)
  {
    id: 'rock',
    name: 'Bare ground, rock',
    rgb: [187, 176, 150],
    alb: 0.2,
    bow: [3, 1.5, 1],
    stored: 0.2,
    slow: 0.3,
    night: 0.6,
  },
  {
    id: 'track',
    name: 'Track, gravel',
    rgb: [152, 119, 82],
    alb: 0.2,
    bow: [3, 1.5, 1],
    stored: 0.2,
    slow: 0.3,
    night: 0.6,
  },
  {
    id: 'road',
    name: 'Road, paved ground',
    rgb: [166, 170, 183],
    alb: 0.18,
    bow: [3, 1.5, 1],
    stored: 0.25,
    slow: 0.5,
    night: 0.3,
  },
  {
    id: 'buildings',
    name: 'Building',
    rgb: [206, 112, 121],
    alb: 0.18,
    bow: [3, 1.5, 1],
    stored: 0.25,
    slow: 0.6,
    night: 0.2,
  },
  {
    id: 'water',
    name: 'Water',
    rgb: [51, 117, 161],
    alb: 0.1,
    bow: [0.1, 0.1, 0.1],
    stored: 0.7,
    slow: 1,
    night: 0.1,
  },
  {
    id: 'snow',
    name: 'Snow, ice',
    rgb: [233, 239, 254],
    alb: 0.6,
    bow: [0.5, 0.5, 0.5],
    stored: 0.6,
    slow: 0.2,
    night: 1,
  },
];
const COVER_COUNT = LAND_COVERS.length;
const MOISTURE_INDEX = { sec: 0, normal: 1, humide: 2 };
// short grass on normal ground keeps the 35 % of the original setting
const CALIBRATION = 0.35 / ((0.9 * 0.8) / 1.8);
const RIPE_CROPS = { alb: 0.22, bow: [4, 2, 1] };
// (a) ripe or harvested crops; broadleaves without leaves (autumn values)
const BARE_TREES = { alb: 0.17, bow: [2, 1, 0.4] };

// Thermal settings of each type for one day: o.humid, o.crops ('vertes' green or 'mures' ripe), o.bareTrees
// (trees without leaves)
function coverSettings(o) {
  return LAND_COVERS.map((t) => {
    const v =
      t.id == 'crops' && o.crops == 'mures'
        ? { ...t, ...RIPE_CROPS }
        : t.id == 'broadleaf' && o.bareTrees
          ? { ...t, ...BARE_TREES }
          : t;
    const b = v.bow[MOISTURE_INDEX[o.humid]];
    return [v.alb, (CALIBRATION * (1 - v.stored) * b) / (1 + b), v.slow, 0.35 * v.night];
  });
}
// Counts the land-cover types in each cell of a CoSIA image (n x n cells, k x k pixels per cell)
function classifyCover(px, n, k) {
  const A = new Uint8Array(n * n * COVER_COUNT);
  const W = n * k;
  const vu = new Map();
  for (let y = 0, p = 0; y < W; y++) {
    for (let x = 0; x < W; x++, p += 4) {
      if (px[p + 3] < 128) {
        continue;
      }
      const h = (px[p] << 16) | (px[p + 1] << 8) | px[p + 2];
      let t = vu.get(h);
      // colour of a boundary between two types: ignored
      if (t === undefined) {
        let m = 700;
        t = -1;
        for (let q = 0; q < COVER_COUNT; q++) {
          const c = LAND_COVERS[q].rgb;
          const d = (px[p] - c[0]) ** 2 + (px[p + 1] - c[1]) ** 2 + (px[p + 2] - c[2]) ** 2;
          if (d < m) {
            m = d;
            t = q;
          }
        }
        vu.set(h, t);
      }
      if (t >= 0) {
        A[(((y / k) | 0) * n + ((x / k) | 0)) * COVER_COUNT + t]++;
      }
    }
  }
  return A;
}
// Coefficients per cell: [albedo, heat share, slowness, night]. Unknown cell or outside France: mean of
// the known cells
function coverCoefficients(A, n, R) {
  const C = [0, 1, 2, 3].map(() => new Float32Array(n * n));
  const m = [0, 0, 0, 0];
  const gap = [];
  let seenCovers = 0;
  for (let c = 0; c < n * n; c++) {
    let s = 0;
    const v = [0, 0, 0, 0];
    for (let t = 0; t < COVER_COUNT; t++) {
      const a = A[c * COVER_COUNT + t];
      if (a) {
        s += a;
        for (let q = 0; q < 4; q++) {
          v[q] += a * R[t][q];
        }
      }
    }
    if (!s) {
      gap.push(c);
      continue;
    }
    seenCovers++;
    for (let q = 0; q < 4; q++) {
      C[q][c] = v[q] / s;
      m[q] += v[q] / s;
    }
  }
  for (let q = 0; q < 4; q++) {
    m[q] = seenCovers ? m[q] / seenCovers : 0;
  }
  for (const c of gap) {
    for (let q = 0; q < 4; q++) {
      C[q][c] = m[q];
    }
  }
  return seenCovers ? { C, m } : null;
}
