// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Sun and breezes: background computation of slope, valley and lake breezes, thermals and convergence lines.

// ---- sun and breezes ----
let breezes = null;
let breezeBusy = null;
let breezeTimer = 0;
let breezeKey = '';
const breezeOut = [0, 0, 0];
// French local time -> universal time, in ms
function selectedInstant() {
  const [y, m, d] = settings.jd.split('-').map(Number);
  const u = Date.UTC(y, m - 1, d, 0, 0) + settings.jh * 36e5;
  const off = (t) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Paris',
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      })
        .formatToParts(t)
        .map((q) => [q.type, +q.value]),
    );
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t;
  };
  return u - off(u - off(u));
}
// Local time, 13.5 -> "13:30" or "13 h 30"
const clockText = (h) =>
  `${Math.floor(h)}${IS_ENGLISH ? ':' : ' h '}${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
// Independent computations, each in its own worker: slope breezes (time, sun, ground) and valley
// breeze (direction).
// Each keeps its last result; only what has changed is computed again. breezeTasks: {slope, valley,
// lake} -> {w: worker, k: running key, key and result r}
const breezeTasks = { slope: {}, valley: {}, lake: {} };
// Breezes computed once for a unit strength, then multiplied by the settings
const addedBreezeTasks = () => [breezeTasks.slope, breezeTasks.valley, breezeTasks.lake];
function stopBreezes() {
  clearTimeout(breezeTimer);
  for (const t of Object.values(breezeTasks)) {
    t.w?.terminate();
    t.w = null;
  }
  breezeBusy = null;
  $('bbr').hidden = true;
}
// Starts one computation in a worker, unless its result for this key is already known
function startBreezeTask(name, key, body, data) {
  const t = breezeTasks[name];
  if (t.w && t.k == key) {
    return;
  }
  t.w?.terminate();
  t.k = key;
  t.p = 0;
  const url = URL.createObjectURL(new Blob([ENG + body], { type: 'text/javascript' }));
  const w = (t.w = new Worker(url));
  breezeBusy = true;
  $('bbr').hidden = false;
  const fini = () => {
    w.terminate();
    URL.revokeObjectURL(url);
    t.w = null;
    breezeBusy = addedBreezeTasks().some((q) => q.w) ? true : null;
    $('bbr').hidden = !breezeBusy;
  };
  w.onmessage = (e) => {
    if (w != t.w) {
      return;
    }
    if (e.data.p != null) {
      t.p = e.data.p;
      const a = Object.values(breezeTasks).filter((q) => q.w);
      showProgress('bbr', a.reduce((s, q) => s + q.p, 0) / a.length);
      return;
    }
    fini();
    t.key = key;
    t.r = e.data;
    requestBreezes();
  };
  w.onerror = () => {
    if (w == t.w) {
      fini();
      $('jr').textContent = tr('The breeze computation failed in this browser.');
    }
  };
  w.postMessage(data);
  showProgress('bbr', 0);
}
// Breezes start at the same time as the flow: everything ends sooner, even with 2 cores. Exception:
// beyond 300 points per side,
// both together take 2.2 GB instead of 1.6, so they run one after the other if the device has less
// than 8 GB, or if it is a phone that does not say
const AMPLE_MEMORY = navigator.deviceMemory
  ? navigator.deviceMemory >= 8
  : !matchMedia('(pointer:coarse)').matches;
const breezesWithFlow = () => N <= 300 || (AMPLE_MEMORY && N <= LARGE_GRID);
// Beyond 401 points per side, breezes are computed on a reduced grid: they vary little over 10 m, and
// memory would not be enough
const breezeGrid = () => {
  const q = coarseningFactor(N);
  if (q < 2) {
    return { Z, N, dx, q, covers: site.covers || null };
  }
  if (site.br?.q == q && site.br.owner == site.covers) {
    return site.br;
  }
  const M = (N - 1) / q + 1;
  const B = blur(Z, N, q >> 1);
  const T = new Float32Array(M * M);
  const a = site.covers?.[0];
  const A = a && new Float32Array(M * M * COVER_COUNT);
  for (let j = 0, c = 0; j < M; j++) {
    for (let i = 0; i < M; i++, c++) {
      const e = j * q * N + i * q;
      T[c] = B[e];
      if (a) {
        for (let t = 0; t < COVER_COUNT; t++) {
          A[c * COVER_COUNT + t] = a[e * COVER_COUNT + t];
        }
      }
    }
  }
  return (site.br = {
    Z: T,
    N: M,
    dx: dx * q,
    q,
    owner: site.covers,
    covers: site.covers && [A || null, ...site.covers.slice(1)],
  });
};
// Brings the maps computed on the reduced grid back to the grid of the zone
const enlargeBreezes = (R, z) => {
  if (z.q < 2) {
    return R;
  }
  const f = (A) => {
    const B = new Float32Array(N * N);
    for (let j = 0, c = 0; j < N; j++) {
      for (let i = 0; i < N; i++, c++) {
        B[c] = bilinear(A, z.N, i / z.q, j / z.q);
      }
    }
    return B;
  };
  return { ...R, G: f(R.G), Q: f(R.Q), W: f(R.W) };
};
// Same field, read with the indices of the full grid
const stretchSampler = (s, q) => (q < 2 ? s : (x, y, z, o) => s(x / q, y / q, z, o));
function requestBreezes(settled) {
  // settled: the sliders have stopped, the breezes can be assembled
  if (
    (!S && !breezesWithFlow()) ||
    (!SUN_LAYERS.includes(settings.layer) && !(breezesActive() && 'wvtgdf'.includes(settings.layer)))
  ) {
    return;
  }
  const o = {
    highCloud: settings.jv / 100,
    low: settings.jb / 100,
    stab: settings.js,
    humid: settings.jm,
    crops: settings.jc,
    bareTrees: settings.jd.slice(5) < '04-15' || settings.jd.slice(5) > '11-05',
  };
  const zb = breezeGrid();
  const covers = (settings.jo && zb.covers) || null;
  const ms = selectedInstant();
  const p = { Z: zb.Z, N: zb.N, dx: zb.dx, rings: site.rings, la: site.la, lo: site.lo, ms, o, covers };
  const kp = JSON.stringify([generation, ms, o, !!covers]);
  if (breezeTasks.kp != kp) {
    breezeTasks.kp = kp;
    breezeTasks.freedom = valleyFreedom(p);
  }
  const kv = settings.vb ? JSON.stringify([generation, settings.vd, breezeTasks.freedom]) : '';
  const kl = settings.vl && site.covers ? JSON.stringify([generation, 'lac', breezeTasks.freedom]) : '';
  const key = kp + kv + (settings.vb || '') + kl + (kl && settings.vl);
  const fp = breezeTasks.slope.key != kp;
  const fv = kv && breezeTasks.valley.key != kv;
  const fl = kl && breezeTasks.lake.key != kl;
  clearTimeout(breezeTimer);
  if (!fp && !fv && !fl) {
    if (!S || (key == breezeKey && !SUN_LAYERS.includes(settings.layer))) {
      return;
    }
    if (key != breezeKey && breezes && !settled) {
      breezeTimer = setTimeout(() => requestBreezes(true), 120);
      return;
    }
    if (key != breezeKey) {
      breezeKey = key;
      const R = breezeTasks.slope.r;
      let s = kv ? addBreeze(R.S, breezeTasks.valley.r, settings.vb / 3.6) : R.S;
      if (kl && !breezeTasks.lake.r.noLake) {
        s = addBreeze(s, breezeTasks.lake.r, settings.vl / 3.6);
      }
      breezes = { ...enlargeBreezes(R, zb), S: s, smp: stretchSampler(breezeSampler(s), zb.q) };
      if (breezesActive()) {
        computeFields();
        requestRiskMap();
        groupBreezeSites();
      }
    }
    if (SUN_LAYERS.includes(settings.layer)) {
      computeSunFields();
    }
    drawMap();
    updateTexts();
    return;
  }
  $('jr').textContent = tr('Computing sun and breezes…');
  $('jr').hidden = false;
  breezeTimer = setTimeout(() => {
    for (const [t, f] of [
      [breezeTasks.valley, fv],
      [breezeTasks.lake, fl],
    ]) {
      if (!f && t.w) {
        t.w.terminate();
        t.w = null;
      }
    }
    if (fp) {
      startBreezeTask(
        'slope',
        kp,
        `;onmessage=e=>{const R=computeBreezes(e.data,p=>postMessage({p}));const f=R.S.f[0];delete f.P;postMessage(R,[f.U.buffer,f.V.buffer,f.W.buffer])}`,
        p,
      );
    }
    if (fv) {
      startBreezeTask(
        'valley',
        kv,
        `;onmessage=e=>{const R=unitValleyBreeze(e.data,e.data.deg,e.data.freedom,p=>postMessage({p}));postMessage(R,[R.U.buffer,R.V.buffer,R.W.buffer])}`,
        { Z: zb.Z, N: zb.N, dx: zb.dx, rings: site.rings, deg: settings.vd, freedom: breezeTasks.freedom },
      );
    }
    if (fl) {
      startBreezeTask(
        'lake',
        kl,
        `;onmessage=e=>{const R=unitLakeBreeze(e.data,e.data.freedom,p=>postMessage({p}));postMessage(R,R.noLake?[]:[R.U.buffer,R.V.buffer,R.W.buffer])}`,
        { Z: zb.Z, N: zb.N, dx: zb.dx, rings: site.rings, covers: zb.covers, freedom: breezeTasks.freedom },
      );
    }
  }, 350);
}
const BREEZE_HEIGHT = 15; // slope breezes are read near the ground
// Breeze 15 m above ground plus k times the weather wind, in m/s
function windNearGround(x, y, k, q) {
  const [a, b] = windVector(settings.deg);
  const z = bilinear(Z, N, x, y) + BREEZE_HEIGHT;
  shownWind(x, y, z, a, b, windOut);
  breezes.smp(x, y, z, breezeOut);
  q[0] = windOut[0] * k + breezeOut[0];
  q[1] = windOut[1] * k + breezeOut[1];
  q[2] = breezeOut[2];
  return q;
}
// Maps of the "Sun and breezes" tabs: sunlight, thermals, breeze, convergences
function computeSunFields() {
  if (!breezes || !S) {
    return;
  }
  siteRoughness = +settings.sol;
  windUnit ??= windFactor();
  const k = (windUnit * settings.vm) / 3.6;
  const n = N * N;
  const f = (breezes.F = {
    s: breezes.G,
    h: new Float32Array(n),
    b: new Float32Array(n),
    c: new Float32Array(n),
    U: new Float32Array(n),
    V: new Float32Array(n),
  });
  const q = [0, 0, 0];
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      windNearGround(i, j, settings.jt ? k : 0, q);
      f.U[c] = q[0];
      f.V[c] = q[1];
      f.b[c] = Math.hypot(q[0], q[1]) * 3.6;
      breezes.smp(i, j, Z[c] + 50, breezeOut);
      f.h[c] = breezes.W[c] > 0 ? breezes.W[c] + Math.max(breezeOut[2], 0) : 0;
      const z = altitudeAt(i, j);
      if (z < Z[c] + 5) {
        f.c[c] = NaN;
      } else {
        breezes.smp(i, j, z, breezeOut);
        f.c[c] = breezeOut[2];
      }
    }
  }
  f.L = confluenceField(N, dx, (i, j) => {
    windNearGround(i, j, k, q);
    return [q[0], q[1]];
  });
  // likely release points: local maxima, at least 300 m apart
  const e = Math.max(2, Math.round(300 / dx));
  const sm = Float32Array.from(blur(f.h, N, 1));
  const p = [];
  let mx = 0;
  for (const v of sm) {
    mx = Math.max(mx, v);
  }
  breezes.max = mx;
  for (let j = 3; j < N - 3; j++) {
    for (let i = 3; i < N - 3; i++) {
      const v = sm[j * N + i];
      if (v < Math.max(1.2, 0.8 * mx)) {
        continue;
      }
      let ok = 1;
      for (let b = -e; b <= e && ok; b++) {
        for (let a = -e; a <= e; a++) {
          const x = i + a;
          const y = j + b;
          if (x >= 0 && y >= 0 && x < N && y < N && sm[y * N + x] > v) {
            ok = 0;
            break;
          }
        }
      }
      if (ok) {
        p.push([v, i, j]);
      }
    }
  }
  breezes.P = p.sort((a, b) => b[0] - a[0]).slice(0, 12);
  // in the lee?
  for (const e of breezes.P) {
    e.push(worstRisk(e[1], e[2], bilinear(Z, N, e[1], e[2]) + 50)[0] >= 2);
  }
}
// Marks over these maps: strongest thermals and convergence lines
function drawSunMarks(g, s, D) {
  if (settings.layer == 'c' || settings.layer == 'b') {
    g.fillStyle = '#7a0058';
    const L = breezes.F.L;
    const R = Math.max(1.8 * D, 0.42 * s);
    g.beginPath();
    for (let j = 2; j < N - 2; j++) {
      for (let i = 2; i < N - 2; i++) {
        const v = L[j * N + i];
        // crest of the convergence field, dotted
        if (v < 0.8) {
          continue;
        }
        let a = 0;
        for (const [x, y] of [
          [1, 0],
          [0, 1],
          [1, 1],
          [1, -1],
        ]) {
          if (v >= L[(j + y) * N + i + x] && v >= L[(j - y) * N + i - x]) {
            a++;
          }
        }
        if (a >= 1 && (i + j) % 2 == 0) {
          g.moveTo(i * s + R, j * s);
          g.arc(i * s, j * s, R, 0, 7);
        }
      }
    }
    g.fill();
  }
  if (settings.layer == 'h') {
    for (const [, i, j, bad] of breezes.P) {
      const X = i * s;
      const Y = j * s;
      const r = 9 * D;
      g.beginPath();
      g.moveTo(X, Y - r);
      g.lineTo(X + r, Y + r * 0.8);
      g.lineTo(X - r, Y + r * 0.8);
      g.closePath();
      g.fillStyle = bad ? levelCss(3) : '#15212b';
      g.fill();
      g.lineWidth = 2 * D;
      g.strokeStyle = '#fff';
      g.stroke();
    }
  }
}
// Panel of the breezes set by hand: always visible. The lake is searched once per site in the
// land-cover map
function updateLakeText() {
  const s = site.covers;
  if (s && site.hasLake === undefined) {
    site.hasLake = s[0] ? !!findLakes(s[0], Z, N, dx) : null;
  }
  const ok = s && site.hasLake;
  $('vl').value = settings.vl;
  $('vl').disabled = !ok && !settings.vl;
  $('ovl').value = settings.vl ? settings.vl + ' km/h' : tr('none');
  $('rb').textContent =
    [
      settings.vb ? tr`valley ${settings.vb} ${DIRECTIONS[settings.vd / 22.5]}` : '',
      settings.vl && ok ? tr`lake ${settings.vl}` : '',
    ]
      .filter(Boolean)
      .join(', ') || tr('none');
  $('vln').textContent =
    settings.ref == 'b'
      ? tr(
          'Wind given by a weather station: it already measures the breeze. These settings only affect the “Sun and breezes” tabs.',
        )
      : s === undefined
        ? tr('Looking for a lake on the land-cover map…')
        : !s
          ? tr('No land-cover map: the lake breeze cannot be placed.')
          : ok
            ? tr('The lake breeze blows from the water towards every shore. Strength at the shore.')
            : tr('No lake larger than 0.3 km² in the area: no lake breeze.');
}
// opens only the section useful to the displayed group of tabs; after that, the user decides
let openedGroup = null;
let openedForZone = -1;
// Texts of the "Sun and breezes" tabs
function updateSunTexts() {
  const on = SUN_LAYERS.includes(settings.layer);
  {
    const v = on || breezesActive();
    if (openedGroup !== on) {
      openedGroup = on;
      $('sun').open = on;
      $('dvent').open = !on;
    }
    $('jr').hidden = !v || !$('jr').textContent;
    $('jal').hidden = on || !windGivenAtRidges();
  }
  $('rs').textContent =
    on || breezesActive() ? `${dayAndMonth()}, ${clockText(settings.jh)}` : tr('breezes not included');
  $('jd').value = settings.jd;
  $('jh').value = settings.jh;
  $('oj').value = clockText(settings.jh);
  $('jv').value = settings.jv;
  $('ojv').value = settings.jv + PERCENT;
  $('jb').value = settings.jb;
  $('ojb').value = settings.jb + PERCENT;
  $('js').value = settings.js;
  $('jm').value = settings.jm;
  $('jc').value = settings.jc;
  $('jo').checked = settings.jo;
  $('jo').disabled = !site.covers;
  $('jt').checked = settings.jt;
  $('jtl').hidden = !on || settings.layer == 's' || settings.layer == 'n';
  $('jos').textContent = site.covers
    ? ''
    : site.covers === null
      ? tr('No land-cover map here: the ground is assumed to be the same everywhere.')
      : tr('Loading the land-cover map…');
  updateCoverList();
  {
    const h = reliefRange(Z, site.rings[0]?.Z);
    $('mont').hidden = !(h > HIGH_RELIEF && !settings.vb);
    // folded, except in the mountains or when a breeze is set; after that, the user decides
    if (openedForZone !== generation) {
      openedForZone = generation;
      $('dbr').open = h > HIGH_RELIEF || !!settings.vb || !!settings.vl;
    }
    updateLakeText();
    $('vb').value = settings.vb;
    $('ovb').value = settings.vb ? settings.vb + ' km/h' : tr('none');
    $('vd').value = settings.vd;
    $('vdl').hidden = !settings.vb;
  }
  if (!on && breezesActive() && breezes && !breezeBusy && S) {
    $('jr').textContent =
      tr`Breezes are included, for ${clockText(settings.jh)} on ${dayAndMonth()}. Thermals are not.`;
  }
  if (!on || !breezes?.F || !S) {
    return false;
  }
  const J = breezes.J;
  const h = J.s.h / RAD;
  const x = settings.x;
  const y = settings.y;
  const at = (A) => bilinear(A, N, x, y);
  const q = windNearGround(x, y, 0, []);
  const v = Math.hypot(q[0], q[1]) * 3.6;
  const dir = (Math.atan2(-q[0], q[1]) / RAD + 360) % 360;
  const w = at(breezes.W);
  const us =
    ((0.4 * settings.vm) / 3.6 / Math.log(10 / 0.1)) *
    (shownWind.part
      ? ALOFT_FACTOR * shownWind.part(x, y, bilinear(Z, N, x, y) + 50, ...windVector(settings.deg))
      : 1);
  const Q = J.H / 1150;
  const chopped = J.H > 0 && J.zi / (us ** 3 / (0.4 * BUOYANCY * Math.max(Q, 1e-3))) < 5;
  if (!breezeBusy) {
    $('jr').textContent =
      (h > 0
        ? tr`Sun ${Math.round(h)}° high, ${Math.round(J.G)} W/m² on flat ground. `
        : tr('The sun is down. ')) +
      (J.H > 0 && J.zi > 150
        ? tr`Top of thermals around ${Math.round(breezes.top / 50) * 50} m altitude.${chopped ? tr(' Strong wind for these thermals: expect broken, leaning lift.') : ''}`
        : J.H > 0
          ? tr('The convective layer is still too thin for thermals.')
          : breezes.max > 0.8
            ? tr(
                'The sun is too low to heat flat ground. Only slopes still in the sun and slow-release ground (woods, buildings) give off some heat: strength probably overestimated.',
              )
            : tr('No thermals: the ground cools the air and the breeze flows down the slopes.'));
  }
  if (settings.layer == 'n') {
    const c = coverAt(x, y);
    const m = breezes.Q.reduce((a, b) => a + b, 0) / breezes.Q.length;
    const q = at(breezes.Q);
    $('pt').innerHTML = [
      [
        c ? tr(c[0].name) : tr('unknown'),
        c ? tr`${Math.round(c[1] * 100)}% around the point` : tr('land cover'),
      ],
      [Math.round(q) + ' W/m²', tr('heat given to the air')],
      [Math.round(at(breezes.G)) + ' W/m²', tr('sun reaching the ground')],
      [
        m > 10 ? signedNumber(Math.round((q / m - 1) * 100) || 0, 0) + PERCENT : '–',
        tr('compared with the area average'),
      ],
    ]
      .map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`)
      .join('');
    return true;
  }
  $('pt').innerHTML = [
    [Math.round(at(breezes.G)) + ' W/m²', tr('sun reaching the ground')],
    [w > 0.4 ? `${signedNumber(at(breezes.F.h))} m/s` : tr('weak'), tr('air in a thermal')],
    [
      v < 1 ? tr('calm') : `${Math.round(v)} km/h`,
      v < 1 ? tr('breeze only') : tr`breeze only, from ${DIRECTIONS[Math.round(dir / 22.5) % 16]}`,
    ],
    [signedNumber(at(breezes.F.c) || 0) + ' m/s', tr('vertical air from breezes')],
    [
      w > 0.4 ? Math.round(breezes.top / 50) * 50 + ' m' : tr('no thermals'),
      tr('top of thermals (altitude)'),
    ],
    [at(breezes.F.L) > 0.8 ? tr('yes') : tr('no'), tr('convergence near the ground')],
  ]
    .map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`)
    .join('');
  return true;
}
for (const [i, k, n] of [
  ['jd', 'jd'],
  ['jh', 'jh', 1],
  ['jv', 'jv', 1],
  ['jb', 'jb', 1],
  ['js', 'js'],
  ['jm', 'jm'],
  ['jc', 'jc'],
  ['vb', 'vb', 1],
  ['vd', 'vd', 1],
  ['vl', 'vl', 1],
]) {
  $(i).addEventListener('input', (e) => {
    if (i == 'jd' && !/^\d{4}-\d\d-\d\d$/.test(e.target.value)) {
      return;
    }
    settings[k] = n || k == 'vd' ? +e.target.value : e.target.value;
    if (
      (k == 'js' && windGivenAtRidges()) ||
      (/^v[bl]$/.test(k) && settings[k] && !settings.ab && (settings.ab = true))
    ) {
      scheduleUpdate();
    } else {
      updateTexts();
      requestBreezes();
    }
  });
}
$('ja').onchange = (e) => {
  settings.js = e.target.value;
  scheduleUpdate();
};
for (const i of ['ab', 'ab2', 'ab3']) {
  $(i).onchange = (e) => {
    settings.ab = e.target.checked;
    groupBreezeSites();
    scheduleUpdate();
  };
}
$('alb').onclick = () => {
  settings.ref = 'a';
  settings.jt = true;
  scheduleUpdate();
};
$('vd').append(...DIRECTIONS.map((n, i) => new Option(n, i * 22.5)));
$('jt').onchange = (e) => {
  settings.jt = e.target.checked;
  requestBreezes();
};
$('jo').onchange = (e) => {
  settings.jo = e.target.checked;
  updateTexts();
  requestBreezes();
};
