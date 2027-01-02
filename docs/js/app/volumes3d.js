// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// 3D view of hazard, lift and turbulence volumes.

// ---- 3D view, computed only when it is open ----
// Three kinds of volumes, with the same computations as the maps, at 16 heights and one cell out of 2 to 4:
// d: danger (turbulence and strong sink, at the gust); w: rising air (at the mean wind); t:
// turbulence alone (at the mean wind)
let viewer3D = null;
let volumes3D = {};
let volumeId = 0;
let groundImageKey = '';
let shownVolumesKey = '';
// Volumes3D: computed volumes and the settings they depend on; withHazard: danger added to the lift; withLift: lift added to the turbulence
const state3D = {
  on: false,
  visible: { d: [0, true, true, true], w: [0, true, true, true], t: [0, true, true, true] },
  withHazard: false,
  withLift: false,
  cutHeight: 1,
};
const VOLUME_POINTS = 126;
const VOLUME_LEVELS = 16;
const LIFT_STEPS = [SINK_RATE, 2, 3];
const volumeColors = (q) => (q == 'w' ? LIFT_COLORS : q == 't' ? TURBULENCE_COLORS : LEVEL_COLORS);
const LIFT_COLORS = [0, [126, 217, 87], [24, 160, 88], [0, 92, 84]];
// The 3D view exists for three layers only
const is3DShown = () => state3D.on && 'dwt'.includes(settings.layer) && !!S;
// Kind of the main volumes
const volumeKind = () => ('wt'.includes(settings.layer) ? settings.layer : 'd');
// What the volumes depend on: if nothing changed, they are kept
const volumeKey = (q) => [
  S,
  breezes?.smp && breezesActive() ? breezes : null,
  shownWind,
  windUnit,
  settings.deg,
  settings.vm,
  siteRoughness,
  ...(q != 'd' ? [] : [settings.vr, settings.va, settings.js]),
];
const sameKeys = (a, b) => !!a && a.length == b.length && a.every((v, i) => v === b[i]);
// Height of the volumes above ground, m
const volumeTop = (q) =>
  q == 'w' ? clamp(reliefSpan * 1.5 + 250, 500, 2300) : clamp(reliefSpan * 1.05 + 150, 400, 2300);
// Kinds to draw, the main one first
const wantedVolumes = () =>
  settings.layer == 'w'
    ? state3D.withHazard
      ? ['w', 'd']
      : ['w']
    : settings.layer == 't'
      ? state3D.withLift
        ? ['t', 'w']
        : ['t']
      : ['d'];
// Lift in steps of LIFT_STEPS: 1, 2 and 3 are the surfaces drawn
const liftRank = (w) =>
  w < SINK_RATE
    ? Math.max(0, w / SINK_RATE)
    : w < LIFT_STEPS[1]
      ? 1 + (w - SINK_RATE) / (LIFT_STEPS[1] - SINK_RATE)
      : w < LIFT_STEPS[2]
        ? 2 + (w - LIFT_STEPS[1]) / (LIFT_STEPS[2] - LIFT_STEPS[1])
        : Math.min(3.99, 3 + (w - LIFT_STEPS[2]) / 3);
// vertical air motion in m/s at the mean wind, breeze included; ab: share of wind lost in the shelter
// of the relief. Same formula as evaluateAt
function liftAt(x, y, z, ab) {
  const [a, b] = windVector(settings.deg);
  shownWind(x, y, z, a, b, windOut);
  const w = windOut[2];
  const pa = shownWind.part ? shownWind.part(x, y, z, a, b) : 1;
  return (
    (w * Math.min(1, (1 - SHELTER_LOSS * ab) / pa) * windUnit * settings.vm) / 3.6 + breezeAt(x, y, z)[2]
  );
}
// Agitation in m/s, standard deviation at the mean wind, breeze included: same computation as the
// turbulence map, without the slight agitation that the ground creates everywhere.
// w0: eddies in the lee of ridges, already computed for 1 m/s of wind
const turbulenceOut3D = [0, 0, 0, 0];
function volumeTurbulence(x, y, z, w0) {
  turbulenceAt(Z, N, dx, groundSources, x, y, z, turbulenceOut3D);
  const [a, b] = windVector(settings.deg);
  const h = Math.max(z - bilinear(Z, N, x, y), 3);
  const sm = 0.12 * Math.exp(-h / 600);
  const s = Math.sqrt(Math.max(w0 * w0, turbulenceOut3D[0] * turbulenceOut3D[0] - sm * sm, 0));
  return Math.hypot(
    (s * (shownWind.ridgeDamping ? shownWind.ridgeDamping(x, y, z, a, b) : 1) * windUnit * settings.vm) / 3.6,
    breezeAt(x, y, z)[3],
  );
}
// Same horizontal smoothing as the map (smoothFields: two passes of 3 x 3 cells), on the volume
// cells, p times wider
function smoothVolume(A, M, K, p) {
  const u = p == 1 ? 1 / 3 : 0.667 / (p * p);
  const B = new Float32Array(M);
  const n = p == 1 ? 2 : 1;
  for (let q = 0; q < n; q++) {
    for (let k = 0; k < K; k++) {
      for (const [s, t] of [
        [1, M],
        [M, 1],
      ]) {
        for (let l = 0; l < M; l++) {
          const o = k * M * M + l * t;
          for (let i = 0; i < M; i++) {
            B[i] = A[o + i * s];
          }
          for (let i = 0; i < M; i++) {
            A[o + i * s] = B[i] * (1 - 2 * u) + u * (B[Math.max(i - 1, 0)] + B[Math.min(i + 1, M - 1)]);
          }
        }
      }
    }
  }
}
// Agitation in steps of 0.5 m/s: 1, 2 and 3 are the surfaces drawn
const turbulenceRank = (s) =>
  // regular steps of 0.5 m/s
  s < TURBULENCE_STEPS[0]
    ? s / TURBULENCE_STEPS[0]
    : Math.min(3.99, 1 + (s - TURBULENCE_STEPS[0]) / (TURBULENCE_STEPS[1] - TURBULENCE_STEPS[0]));
// Shows or hides the 3D view and refreshes it
function update3D() {
  const on = is3DShown();
  const W = settings.layer == 'w';
  const Tu = settings.layer == 't';
  $('v3b').hidden = !'tdw'.includes(settings.layer) || !S;
  $('v3b').setAttribute('aria-pressed', on);
  $('v3b').textContent = on ? tr('Back to the map') : tr('View in 3D');
  $('v3c').hidden = $('v3p').hidden = !on;
  $('v3s').hidden = $('v3hd').hidden = W || Tu;
  $('v3t').hidden = $('v3ht').hidden = !Tu;
  $('v3w').hidden = $('v3hw').hidden = !W;
  $('map').classList.toggle('en3d', on);
  if (on) {
    $('fine').hidden = true;
  } else {
    $('vbr').hidden = true;
    volumeId++;
    $('zall').hidden = mapView.k == 1;
    return;
  }
  $('zall').hidden = false;
  if (!viewer3D) {
    viewer3D = createView3D($('v3'), $('v3o'), draw3DMarkers);
    if (!viewer3D) {
      state3D.on = false;
      update3D();
      $('v3m').hidden = false;
      $('v3m').textContent = tr('This browser cannot display 3D.');
      return;
    }
    viewer3D.onTap = ([x, y]) => {
      settings.x = x;
      settings.y = y;
      scheduleUpdate();
    };
    viewer3D.onLost = () => {
      state3D.on = false;
      volumes3D = {};
      update3D();
      $('v3m').hidden = false;
      $('v3m').textContent = tr(
        'The 3D display stopped, probably for lack of memory. Reload the page to restart it.',
      );
    };
  }
  if (viewer3D.S !== S) {
    viewer3D.S = S;
    viewer3D.setTerrain(Z, N, dx);
    groundImageKey = '';
    viewer3D.ex = reliefRange(Z) / ((N - 1) * dx) < 0.07 ? 2 : 1;
    // seen from the side of interest: upwind for lift, downwind for danger
    {
      const [a, b] = windVector(settings.deg);
      viewer3D.cam.yaw = Math.atan2(a, b) + 0.6 + (W ? Math.PI : 0);
    }
    viewer3D.resetView();
  }
  const u = site[settings.base];
  // separate address: the image already cached for the map could not be used in 3D
  if (groundImageKey != u) {
    groundImageKey = u;
    viewer3D.image(null);
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (groundImageKey == u) {
        viewer3D.image(im);
      }
    };
    im.src = /^http/.test(u) ? u + '&vue=3d' : u;
  }
  for (const q in volumes3D) {
    if (!sameKeys(volumes3D[q].key, volumeKey(q))) {
      delete volumes3D[q];
    }
  }
  show3DVolumes();
  update3DTexts();
}
// Sends the wanted volumes already computed to the screen, from the innermost to the outermost
function show3DVolumes() {
  const Q = wantedVolumes().filter((q) => volumes3D[q]);
  const k = Q.map((q) => volumes3D[q].n).join();
  const vu = (v) => state3D.visible[v.q][v.s];
  if (k != shownVolumesKey) {
    shownVolumesKey = k;
    viewer3D.setVolumes(Q.flatMap((q) => volumes3D[q].L).sort((a, b) => b.s - a.s || (a.q == 'd' ? -1 : 1)));
  }
  viewer3D.setVisible(vu);
}
let volumeCount = 0;
let volumeTimer = 0;
// Computes the missing volumes, then shows them
async function computeVolumes() {
  clearTimeout(volumeTimer);
  if (!is3DShown() || !viewer3D) {
    return;
  }
  const id = ++volumeId;
  for (const q of wantedVolumes()) {
    if (!volumes3D[q]) {
      stopWakes();
      if (!(await computeVolume(q, () => id == volumeId && is3DShown()))) {
        return;
      }
    }
  }
  if (id == volumeId) {
    $('vbr').hidden = true;
  }
}
// Computes one kind of volume. stillWanted(): false if it is no longer needed
async function computeVolume(sq, stillWanted) {
  const W = sq == 'w';
  const Tu = sq == 't';
  const key = volumeKey(sq);
  const ok = () => stillWanted() && sameKeys(key, volumeKey(sq));
  showProgress('vbr', 0);
  $('vbr').hidden = false;
  const p = Math.max(1, Math.ceil((N - 1) / (VOLUME_POINTS - 1)));
  const M = Math.floor((N - 1) / p) + 1;
  const top = volumeTop(sq);
  const H = Array.from(
    { length: VOLUME_LEVELS },
    (_, k) => 10 + (top - 10) * (k / (VOLUME_LEVELS - 1)) ** 1.8,
  );
  const n = M * M;
  const A = new Float32Array(n * VOLUME_LEVELS);
  const D = W || Tu ? [settings.deg] : windDirections();
  const degs = [...new Set(D.map(leeSourcesFor))];
  const FF = [];
  wakeTeam();
  const m = wakeWorkers.length;
  const B = Math.ceil(M / (m * 3));
  const total = degs.length * Math.ceil(M / B);
  let fait = 0;
  const zz = Z;
  const G = N;
  const X = dx;
  const f = wakeReach();
  try {
    await Promise.all(
      degs.map(async (L, e) => {
        const T = [];
        for (let j0 = 0; j0 < M; j0 += B) {
          const j1 = Math.min(M, j0 + B);
          T.push(
            new Promise((done, onError) =>
              wakeQueue.push({
                L,
                Z: zz,
                N: G,
                dx: X,
                h: H,
                far: f,
                j0,
                j1,
                v: { p, M, shelter: W },
                ko: onError,
                fin: (F) => {
                  fait++;
                  if (ok()) {
                    showProgress('vbr', (0.6 * fait) / total);
                  }
                  done([j0, j1, F]);
                },
              }),
            ),
          );
        }
        for (const w of wakeWorkers) {
          if (!w.t && !w.cancelled) {
            nextWakeJob(w);
          }
        }
        const R = [new Float32Array(n * VOLUME_LEVELS), new Float32Array(n * VOLUME_LEVELS)];
        for (const [j0, j1, F] of await Promise.all(T)) {
          const c = (j1 - j0) * M;
          for (let q = 0; q < 2; q++) {
            for (let k = 0; k < VOLUME_LEVELS; k++) {
              R[q].set(
                F.subarray((q * VOLUME_LEVELS + k) * c, (q * VOLUME_LEVELS + k + 1) * c),
                k * n + j0 * M,
              );
            }
          }
        }
        FF[e] = R;
      }),
    );
  } catch {
    if (ok()) {
      $('vbr').hidden = true;
      $('v3m').hidden = false;
      $('v3m').textContent = tr('The 3D computation failed in this browser.');
    }
    return false;
  }
  if (!ok()) {
    return false;
  }
  const O = new Float32Array(n * VOLUME_LEVELS);
  const q = [];
  let t = performance.now();
  for (let k = 0, c = 0; k < VOLUME_LEVELS; k++) {
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++, c++) {
        const x = i * p;
        const y = j * p;
        const z = Z[y * N + x] + H[k];
        if (W) {
          A[c] = liftRank(liftAt(x, y, z, FF[0][0][c]));
          continue;
        }
        if (Tu) {
          A[c] = 2 * volumeTurbulence(x, y, z, FF[0][0][c]);
          continue;
        }
        for (let e = 0; e < D.length; e++) {
          const R = FF[Math.min(e, FF.length - 1)];
          riskAt(x, y, z, D[e], q, [R[0], O, O, O, O, R[1]], c);
          A[c] = Math.max(A[c], severity(q[1], q[5]));
        }
      }
      if (performance.now() - t > 25) {
        showProgress('vbr', 0.6 + (0.35 * c) / A.length);
        if (await yieldToPage(ok)) {
          return false;
        }
        t = performance.now();
      }
    }
  }
  // 2 x agitation: rank of turbulenceRank
  if (Tu) {
    smoothVolume(A, M, VOLUME_LEVELS, p);
    for (let c = 0; c < A.length; c++) {
      A[c] = Math.min(A[c], 3.99);
    }
  }
  const R = ((N - 1) * dx) / 2;
  const pos = (i, j, k, o) => {
    const x = i * p;
    const y = j * p;
    o[0] = x * dx - R;
    o[2] = y * dx - R;
    o[1] = Z[y * N + x] + (k ? H[k] : 0);
  };
  const L = []; // the first level is laid on the ground
  for (const s of [3, 2, 1]) {
    L.push({
      q: sq,
      s,
      D: isoSurface(A, M, VOLUME_LEVELS, s, pos),
      col: volumeColors(sq)[s].map((v) => v / 255),
      a: (W ? [0, 0.2, 0.32, 0.85] : [0, 0.14, 0.28, 0.85])[s],
    });
    showProgress('vbr', 1 - 0.015 * s);
    if (await yieldToPage(ok)) {
      return false;
    }
  }
  let h = 0;
  let atLimit = false;
  for (let c = 0; c < A.length; c++) {
    if (A[c] >= (W || Tu ? 1 : 2)) {
      const z = Z[(((c % n) / M) | 0) * p * N + (c % M) * p] + H[(c / n) | 0];
      if (z > h) {
        h = z;
        atLimit = c >= n * (VOLUME_LEVELS - 1);
      }
    }
  }
  volumes3D[sq] = { key, L, n: ++volumeCount, height: h, end: atLimit };
  show3DVolumes();
  update3DTexts();
  return true;
}
// Above a point: list of [height above ground, level from 0 to 3, vertical air motion]
let columnCache = {};
// Values of the volume above the chosen point
function columnProfile(q = volumeKind()) {
  const k = [...volumeKey(q), settings.x, settings.y];
  if (columnCache[q] && sameKeys(columnCache[q].k, k)) {
    return columnCache[q].L;
  }
  const g = bilinear(Z, N, settings.x, settings.y);
  const top = volumeTop(q);
  const L = [];
  const W = q == 'w';
  const e = [];
  for (let h = 10; h <= top; h += h < 100 ? 10 : h < 400 ? 20 : 50) {
    if (W) {
      wakeAt(Z, N, dx, leeSourcesFor(settings.deg), settings.x, settings.y, g + h, wakeOut, wakeReach());
      const w = liftAt(settings.x, settings.y, g + h, wakeOut[4]);
      L.push([h, liftRank(w) | 0, w]);
      continue;
    }
    if (q == 't') {
      wakeAt(Z, N, dx, leeSourcesFor(settings.deg), settings.x, settings.y, g + h, wakeOut, wakeReach());
      const s = volumeTurbulence(settings.x, settings.y, g + h, wakeOut[0]);
      const B = breezeAt(settings.x, settings.y, g + h);
      const v = (wakeOut[0] * windUnit * settings.vm) / 3.6;
      L.push([
        h,
        turbulenceRank(s) | 0,
        s,
        B[3] > v ? B[4] : wakeOut[0] >= turbulenceOut3D[0] ? wakeOut[1] : turbulenceOut3D[1],
      ]);
      continue;
    }
    let m = 0;
    for (const d of windDirections()) {
      riskAt(settings.x, settings.y, g + h, d, e);
      m = Math.max(m, severity(e[1], e[5]));
    }
    L.push([h, Math.min(3, m | 0)]);
  }
  columnCache[q] = { k, L };
  return L;
}
// continuous slices of the same level (or of the same group of levels)
const columnSlices = (L, f) => {
  const B = [];
  for (let i = 0; i < L.length; i++) {
    const s = f(L[i][1]);
    const d = B[B.length - 1];
    if (d && d.s == s) {
      d.b = L[i][0];
    } else {
      B.push({ s, a: i ? L[i - 1][0] : 0, b: L[i][0] });
    }
  }
  return B.filter((b) => b.s);
};
// Texts of the 3D view
function update3DTexts() {
  const alt = (v) => Math.round(v / 10) * 10;
  const q = volumeKind();
  const W = q == 'w';
  const lo = lowestGround;
  const hi = highestGround + Math.min(W ? 900 : 400, volumeTop(q));
  const c = $('v3k');
  viewer3D.cut = state3D.cutHeight >= 1 ? 1e9 : lo + (hi - lo) * state3D.cutHeight;
  c.value = state3D.cutHeight * 100;
  $('v3ko').value = state3D.cutHeight >= 1 ? tr('all') : alt(viewer3D.cut) + ' m';
  for (const [i, k] of [
    ['v3s', 'd'],
    ['v3w', 'w'],
    ['v3t', 't'],
  ]) {
    $(i)
      .querySelectorAll('input')
      .forEach(
        (e) =>
          (e.checked =
            e.value == 'd'
              ? state3D.withHazard
              : e.value == 'w'
                ? state3D.withLift
                : state3D.visible[k][+e.value]),
      );
  }
  $('v3x')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', +b.dataset.x == viewer3D.ex));
  const L = columnProfile(q);
  const g = bilinear(Z, N, settings.x, settings.y);
  const X = volumes3D[q];
  const rest = IS_ENGLISH ? '; ' : ' ; ';
  const all = [];
  if (W) {
    const T = columnSlices(L, (s) => +(s > 0)).map(
      (b) => tr`from ${b.a} to ${b.b} m above ground (${alt(g + b.a)} to ${alt(g + b.b)} m altitude)`,
    );
    const m = L.reduce((a, b) => (b[2] > a[2] ? b : a));
    all.push(
      T.length
        ? tr`Above the chosen point, the air rises enough to keep you up ${T.join(rest)}. At best ${signedNumber(m[2])} m/s, ${m[0]} m above ground.`
        : tr('Above the chosen point, the air does not rise enough to keep you up.'),
    );
    const d = columnSlices(columnProfile('d'), (s) => +(s > 1));
    if (T.length && d.length) {
      all.push(
        tr`Warning: danger in the same place, ${d.map((b) => tr`from ${b.a} to ${b.b} m above ground`).join(rest)}.`,
      );
    }
    if (X) {
      all.push(
        X.height
          ? X.end
            ? tr`Over the whole area, you stay up to at least ${alt(X.height)} m altitude, the limit of the computation.`
            : tr`Over the whole area, you stay up to ${alt(X.height)} m altitude.`
          : tr('Nowhere in the area does the air rise enough to keep you up.'),
      );
    }
  } else if (q == 't') {
    const T = columnSlices(L, (s) => +(s > 0)).map(
      (b) => tr`from ${b.a} to ${b.b} m above ground (${alt(g + b.a)} to ${alt(g + b.b)} m altitude)`,
    );
    const m = L.reduce((a, b) => (b[2] > a[2] ? b : a));
    all.push(
      T.length
        ? tr`Above the chosen point, the air is turbulent ${T.join(rest)}. At most ${formatNumber(m[2])} m/s, ${m[0]} m above ground, with eddies of about ${Math.max(10, alt(m[3]))} m.`
        : tr('Above the chosen point, no marked turbulence in the mean wind.'),
    );
    if (X) {
      all.push(
        X.height
          ? tr`Over the whole area, turbulent air reaches ${alt(X.height)} m altitude.`
          : tr('No area of marked turbulence in the mean wind.'),
      );
    }
  } else {
    const T = columnSlices(L, (s) => s).map(
      (b) =>
        tr`${LEVEL_NAMES[b.s].toLowerCase()} from ${b.a} to ${b.b} m above ground (${alt(g + b.a)} to ${alt(g + b.b)} m altitude)`,
    );
    all.push(
      T.length
        ? tr`Above the chosen point: ${T.join(rest)}.`
        : tr('Above the chosen point: nothing detected with these settings.'),
    );
    if (X) {
      all.push(
        X.height
          ? tr`Over the whole area, likely danger reaches ${alt(X.height)} m altitude.`
          : tr('No likely danger detected in the area.'),
      );
    }
  }
  $('v3p').textContent = all.join(' ');
  viewer3D.render();
}
// markers drawn over the 3D view: compass points, wind, column above the selected point
function draw3DMarkers(g, P, D, { R, hi, height: high }) {
  const F = (t, x, y, s = 13, c = '#15212b') => {
    g.font = `700 ${s * D}px "Hanken Grotesk",sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 4 * D;
    g.strokeStyle = '#ffffffd8';
    g.lineJoin = 'round';
    g.strokeText(t, x, y);
    g.fillStyle = c;
    g.fillText(t, x, y);
  };
  for (const [t, x, z] of [
    [DIRECTIONS[0], 0, -1.06],
    [DIRECTIONS[4], 1.06, 0],
    [DIRECTIONS[8], 0, 1.06],
    [DIRECTIONS[12], -1.06, 0],
  ]) {
    const p = P(x * R, high(x * R, z * R), z * R);
    if (p) {
      F(t, p[0], p[1] + 5 * D, 16);
    }
  }
  if (settings.vr) {
    const [a, b] = windVector(settings.deg);
    const y = hi + 0.12 * R;
    const A = P(-a * 1.15 * R, y, -b * 1.15 * R);
    const B = P(-a * 0.75 * R, y, -b * 0.75 * R);
    if (A && B) {
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const u = (B[0] - A[0]) / l;
      const v = (B[1] - A[1]) / l;
      const h = 11 * D;
      for (const [w, c] of [
        [8, '#ffffffd8'],
        [4, '#b80f6e'],
      ]) {
        g.lineWidth = w * D;
        g.strokeStyle = c;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(...A);
        g.lineTo(...B);
        g.moveTo(B[0] - u * h - v * h * 0.7, B[1] - v * h + u * h * 0.7);
        g.lineTo(...B);
        g.lineTo(B[0] - u * h + v * h * 0.7, B[1] - v * h - u * h * 0.7);
        g.stroke();
      }
      F(tr('wind'), A[0], A[1] - 9 * D, 13, '#b80f6e');
    }
  }
  const x = settings.x * dx - R;
  const z = settings.y * dx - R;
  const s = bilinear(Z, N, settings.x, settings.y);
  const L = columnProfile();
  const last = L.reduce((m, [h, v]) => (v ? h : m), 0);
  const top = Math.max(last, altitudeAt(settings.x, settings.y) - s, 30) * 1.08;
  const a = P(x, s, z);
  const b = P(x, s + top, z);
  if (!a || !b) {
    return;
  }
  g.lineCap = 'butt';
  g.lineWidth = 9 * D;
  g.strokeStyle = '#fff';
  g.beginPath();
  g.moveTo(...a);
  g.lineTo(...b);
  g.stroke();
  let q = 0;
  for (const [h, v] of L) {
    if (h > top) {
      break;
    }
    const A = P(x, s + q, z);
    const B = P(x, s + h, z);
    q = h;
    if (!A || !B) {
      continue;
    }
    g.lineWidth = 5 * D;
    g.strokeStyle = v ? `rgb(${volumeColors(volumeKind())[v]})` : '#8fa1ad';
    g.beginPath();
    g.moveTo(...A);
    g.lineTo(...B);
    g.stroke();
  }
  g.beginPath();
  g.arc(...a, 6 * D, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 3.5 * D;
  g.strokeStyle = '#b80f6e';
  g.stroke();
  const w = P(x, Math.max(altitudeAt(settings.x, settings.y), s), z);
  if (w) {
    g.beginPath();
    g.arc(w[0], w[1] + 9 * D, 15 * D, Math.PI * 1.18, Math.PI * 1.82);
    g.lineWidth = 9 * D;
    g.strokeStyle = '#fff';
    g.stroke();
    g.lineWidth = 5 * D;
    g.strokeStyle = '#b80f6e';
    g.stroke();
  }
  if (last) {
    F(`${Math.round((s + last) / 10) * 10} m`, b[0] + 34 * D, b[1] + 4 * D);
  }
}
$('v3b').onclick = () => {
  $('v3m').hidden = true;
  state3D.on = !state3D.on;
  update3D();
  if (is3DShown()) {
    if (settings.layer != 'd' || riskFields) {
      computeVolumes();
    } else {
      requestRiskMap();
    }
  } else {
    applyMapView();
    drawMap();
  }
};
$('v3s').onchange = (e) => {
  state3D.visible.d[+e.target.value] = e.target.checked;
  show3DVolumes();
};
$('v3w').onchange = (e) => {
  if (e.target.value == 'd') {
    state3D.withHazard = e.target.checked;
    show3DVolumes();
    computeVolumes();
  } else {
    state3D.visible.w[+e.target.value] = e.target.checked;
    show3DVolumes();
  }
};
$('v3t').onchange = (e) => {
  if (e.target.value == 'w') {
    state3D.withLift = e.target.checked;
    show3DVolumes();
    computeVolumes();
  } else {
    state3D.visible.t[+e.target.value] = e.target.checked;
    show3DVolumes();
  }
};
$('v3x').onclick = (e) => {
  if (e.target.dataset.x && viewer3D) {
    viewer3D.ex = +e.target.dataset.x;
    update3DTexts();
  }
};
$('v3k').oninput = (e) => {
  state3D.cutHeight = +e.target.value / 100;
  update3DTexts();
};
