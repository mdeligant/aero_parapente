// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Vertical section with a live 2D simulation.

// ---- section ----
let section = null;
let sectionRunning = false;
let sectionWanted = false;
let sectionVisible = false;
let sectionTimer = 0;
let liftHistory = [];
let sectionStats = {};
let particles = [];
let sectionLength = 3000;
// Forgets the section: it will be built again when shown
function resetSection() {
  section = null;
  $('sp').hidden = true;
  liftHistory = [];
  sectionStats = {};
  clearTimeout(sectionTimer);
  if (!S) {
    return;
  }
  if (!settings.vm) {
    for (const c of ['sc', 'tr']) {
      $(c).width = $(c).width;
    }
    $('res').textContent = '';
    $('sinfo').textContent = tr(
      'With no synoptic wind, this slice has nothing to show: it does not simulate breezes.',
    );
    return;
  }
  sectionTimer = setTimeout(() => {
    createSection();
    drawSection(true);
  }, 250);
}
// Wind of the 3D solution in the plane of the section, for 1 m/s at 10 m, ridge shelter included;
// outside the zone, taken from the wider grid
function sectionWind(a, b) {
  const q = [0, 0, 0];
  return (s, z, r) => {
    const x = settings.x + (a * (s - sectionLength / 2)) / dx;
    const y = settings.y + (b * (s - sectionLength / 2)) / dx;
    const h = Math.max(z, groundAt(x, y) + 2);
    if (surroundings && (x < 0 || y < 0 || x > N - 1 || y > N - 1)) {
      baseSurroundings.smp(
        ((x - (N - 1) / 2) * dx) / surroundings.dx + (surroundings.N - 1) / 2,
        ((y - (N - 1) / 2) * dx) / surroundings.dx + (surroundings.N - 1) / 2,
        h,
        a,
        b,
        q,
      );
      const k = shownWind.part ? shownWind.part(clamp(x, 0, N - 1), clamp(y, 0, N - 1), h, a, b) : 1;
      for (let i = 0; i < 3; i++) {
        q[i] *= k;
      }
    } else {
      baseWind(x, y, h, a, b, q);
    }
    r[0] = q[0] * a + q[1] * b;
    r[1] = q[2];
  };
}
// Builds the section through the chosen point, along the wind
function createSection() {
  sectionLength = surroundings ? 3000 : Math.min(3000, (N - 1) * dx * 0.95);
  const [a, b] = windVector(settings.deg);
  section = new CrossSection(
    (s) =>
      groundAt(
        settings.x + (a * (s - sectionLength / 2)) / dx,
        settings.y + (b * (s - sectionLength / 2)) / dx,
      ),
    sectionLength,
    (windUnit * settings.vm) / 3.6,
    (windUnit * settings.vr) / 3.6,
    sectionWind(a, b),
    siteRoughness,
  );
  section.ox = settings.x;
  section.oy = settings.y;
  section.gust = !!+settings.gust;
  liftHistory = [];
  // fixed scale during the simulation
  {
    let m = 0;
    const { u, ax, nx, nz, nzv } = section;
    for (let c = 0; c < (nx + 1) * Math.min(nz, nzv); c++) {
      if (ax[c] > 0 && u[c] > m) {
        m = u[c];
      }
    }
    section.speedScale = roundUp(m * 3.6, [5, 10, 15, 20, 30, 40, 60, 80]);
  }
  particles = Array.from({ length: 420 }, () => spawnParticle({}, true));
}
// Puts a streak back into the section, anywhere or at the inlet
function spawnParticle(p, any) {
  p.x = any ? Math.random() * section.nx : 0;
  const g = (section.g[Math.min(p.x | 0, section.nx)] - section.z0) / section.dx;
  p.z = g + Math.random() * Math.max(4, section.nzv - g);
  p.a = 0;
  return p;
}
// The section stays centred on the point where it was started (ox, oy); the measuring point can then
// move along it
// M from the upwind edge
const pointAbscissa = () => {
  const [a, b] = windVector(settings.deg);
  return sectionLength / 2 + ((settings.x - section.ox) * a + (settings.y - section.oy) * b) * dx;
};
// Position of the point in the section, in cells
const probePosition = () => {
  const zg = bilinear(Z, N, settings.x, settings.y);
  return [
    pointAbscissa() / section.dx,
    (Math.max(altitudeAt(settings.x, settings.y), zg + 12) - section.z0) / section.dx,
  ];
};
// Speed-up at the point: horizontal wind (km/h) over the wind entered, taken over open ground at the
// same height, or as it is if given at the ridges
const speedRatio = (v, z) => {
  const r = windGivenAtRidges()
    ? settings.vm
    : 3.6 *
      section.U *
      logProfile(Math.max(z - bilinear(Z, N, settings.x, settings.y), 5)) *
      profileForceAt(settings.x, settings.y, z);
  return r > 2 ? v / r : 0;
};
const sectionCanvas = document.createElement('canvas');
// Contours of equal speed in the section. Vertical (m/s): thick line at +1.1, as on the map; dashes:
// sinking air.
// Horizontal (km/h): thick line at trim speed; dashes at 0, limit of the air that flows back towards
// the relief. section.top: top of the scale
const LIFT_CONTOURS = [SINK_RATE, 2, 3, 4, 5, 6, 8, -1, -2, -3, -4, -6];
let showContours = true;
// First value of the list L above v
const roundUp = (v, L) => L.find((q) => q >= v) || L.at(-1);
const REVERSED_COLORS = [
  [255, 240, 215],
  [240, 140, 50],
  [190, 70, 10],
];
// Values of the speed contours, for the scale in use
const speedContours = () => {
  const p = section.speedScale <= 10 ? 2 : section.speedScale <= 40 ? 5 : 10;
  const L = [TRIM_SPEED, 0];
  for (let v = p; v <= 1.5 * section.speedScale; v += p) {
    if (Math.abs(v - TRIM_SPEED) > 1.5) {
      L.push(v);
    }
  }
  return L;
};
// Contours of speed, lift or turbulence
function drawSectionContours(g, nx, nzv, sx, sz, H, D) {
  const A = new Float32Array(nx * nzv);
  const B = new Float32Array(nx * nzv);
  const { u, w, solid } = section;
  const hz = settings.sm == 'u';
  const dit = (v) => (hz ? String(v) : signedNumber(v));
  for (let c = 0; c < A.length; c++) {
    const x = c + ((c / nx) | 0);
    A[c] = solid[c] ? NaN : hz ? (u[x] + u[x + 1]) * 1.8 : (w[c] + w[c + nx]) / 2;
  }
  // slight smoothing: otherwise the lines shake
  for (let k = 0, c = 0; k < nzv; k++) {
    for (let i = 0; i < nx; i++, c++) {
      let s = 0;
      let n = 0;
      if (A[c] == A[c]) {
        for (let q = -1; q < 2; q++) {
          for (let p = -1; p < 2; p++) {
            const X = i + p;
            const Y = k + q;
            if (X < 0 || Y < 0 || X >= nx || Y >= nzv) {
              continue;
            }
            const v = A[Y * nx + X];
            if (v == v) {
              s += v;
              n++;
            }
          }
        }
      }
      B[c] = n ? s / n : NaN;
    }
  }
  const X = (x) => (x + 0.5) * sx;
  const Y = (y) => H - (y + 0.5) * sz;
  const tag = [];
  g.lineJoin = 'round';
  (hz ? speedContours() : LIFT_CONTOURS).forEach((L, r) => {
    g.beginPath();
    let vu = false;
    let ht = null;
    for (let k = 0; k < nzv - 1; k++) {
      for (let i = 0, c = k * nx; i < nx - 1; i++, c++) {
        const a = B[c];
        const b = B[c + 1];
        const d = B[c + nx];
        const e = B[c + nx + 1];
        if (!(a == a && b == b && d == d && e == e)) {
          continue;
        }
        const m = (a > L) | ((b > L) << 1) | ((e > L) << 2) | ((d > L) << 3);
        if (!m || m == 15) {
          continue;
        }
        vu = true;
        // dashes: every other cell, in groups
        if ((L < 0 || (hz && !L)) && ((i >> 1) + (k >> 1)) & 1) {
          continue;
        }
        const t = (p, q) => (L - p) / (q - p);
        const P = [];
        if (a > L != b > L) {
          P.push([i + t(a, b), k]);
        }
        if (b > L != e > L) {
          P.push([i + 1, k + t(b, e)]);
        }
        if (d > L != e > L) {
          P.push([i + t(d, e), k + 1]);
        }
        if (a > L != d > L) {
          P.push([i, k + t(a, d)]);
        }
        if (P[0] && !(ht && ht[1] >= P[0][1])) {
          ht = P[0];
        }
        for (let q = 0; q + 1 < P.length; q += 2) {
          g.moveTo(X(P[q][0]), Y(P[q][1]));
          g.lineTo(X(P[q + 1][0]), Y(P[q + 1][1]));
        }
      }
    }
    if (!vu) {
      return;
    }
    g.strokeStyle = '#ffffff80';
    g.lineWidth = (r ? 2.6 : 4.2) * D;
    g.stroke();
    g.strokeStyle = '#15212b';
    g.lineWidth = (r ? 1.1 : 2.2) * D;
    g.stroke();
    for (const f of [0.36, 0.5, 0.24, 0.64, 0.78, 0.88, 0.12]) {
      const i = Math.min(nx - 2, ((f + 0.013 * (r % 5)) * nx) | 0);
      let y = -1;
      // value written on the line, in a fixed column so that it does not jump from frame to frame
      for (let k = nzv - 2; k >= 0; k--) {
        const a = B[k * nx + i];
        const b = B[(k + 1) * nx + i];
        if (a == a && b == b && a > L != b > L) {
          y = k + (L - a) / (b - a);
          break;
        }
      }
      if (y >= 0 && pose([X(i), Y(y)])) {
        return;
      }
    }
    // narrow contour, between two columns: value written at its top
    if (ht) {
      pose([X(ht[0]), Y(ht[1])]);
    }
    function pose(p) {
      if (
        p[1] < 30 * D ||
        tag.some((q) => Math.abs(q[0] - p[0]) < 44 * D && Math.abs(q[1] - p[1]) < 15 * D)
      ) {
        return false;
      }
      return tag.push([...p, L]);
    }
  });
  g.font = `700 ${12 * D}px "Hanken Grotesk",sans-serif`;
  g.textAlign = 'center';
  for (const [x, y, L] of tag) {
    g.lineWidth = 4 * D;
    g.strokeStyle = '#ffffffe0';
    g.strokeText(dit(L), x, y + 4 * D);
    g.fillStyle = '#15212b';
    g.fillText(dit(L), x, y + 4 * D);
  }
  g.textAlign = 'left';
}
// Limits of the turbulence zones of the map and the 3D view, drawn on the section
let zoneLimitCache = null;
// Limits of the disturbed air according to the map, drawn over the section
function drawZoneLimits(g, W, H, nzv, D) {
  const [a, b] = windVector(settings.deg);
  const k = [
    shownWind,
    groundSources,
    breezes?.smp && breezesActive() ? breezes : null,
    windUnit,
    settings.vm,
    section,
    nzv,
  ];
  const n = 100;
  const m = 60;
  if (!zoneLimitCache || !sameKeys(zoneLimitCache.k, k)) {
    const A = new Float32Array(n * m);
    const L = leeSourcesFor(settings.deg);
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1) - 0.5) * sectionLength;
      const x = section.ox + (a * s) / dx;
      const y = section.oy + (b * s) / dx;
      const d = x >= 0 && y >= 0 && x <= N - 1 && y <= N - 1;
      const z0 = d ? bilinear(Z, N, x, y) : 0; // outside the zone, the map says nothing
      for (let j = 0; j < m; j++) {
        const z = section.z0 + nzv * section.dx * (1 - j / (m - 1));
        A[j * n + i] =
          d && z > z0 - 15
            ? (wakeAt(Z, N, dx, L, x, y, Math.max(z, z0 + 5), wakeOut, wakeReach()),
              volumeTurbulence(x, y, Math.max(z, z0 + 5), wakeOut[0]))
            : 0;
      }
    }
    zoneLimitCache = { k, A };
  }
  for (const [c, w] of [
    ['#ffffffd0', 4],
    ['#480e78', 2],
  ]) {
    g.strokeStyle = c;
    g.lineWidth = w * D;
    drawContour(g, zoneLimitCache.A, TURBULENCE_STEPS[0], W / (n - 1), n, m, H / (m - 1));
  }
}
// Draws the section. once: outside the animation
function drawSection(once) {
  if (!section) {
    return;
  }
  const D = Math.min(devicePixelRatio || 1, 2);
  const cv = $('sc');
  const W = (cv.width = Math.round(cv.clientWidth * D));
  const nzv = Math.min(section.nz, section.nzv);
  const EXAGGERATION =
    W / D < 600 ? clamp((0.42 * section.nx) / nzv, 1, 2.6) : clamp((0.27 * section.nx) / nzv, 1, 1.7);
  const H = (cv.height = Math.round(((W * nzv) / section.nx) * EXAGGERATION));
  cv.style.height = H / D + 'px';
  const g = cv.getContext('2d');
  const nx = section.nx;
  const sx = W / nx;
  const sz = H / nzv;
  sectionCanvas.width = nx;
  sectionCanvas.height = nzv;
  const hg = sectionCanvas.getContext('2d');
  const im = hg.createImageData(nx, nzv);
  for (let k = 0; k < nzv; k++) {
    for (let i = 0; i < nx; i++) {
      const c = k * nx + i;
      const q = ((nzv - 1 - k) * nx + i) * 4;
      const U = settings.sm == 'u' ? (section.u[c + k] + section.u[c + k + 1]) * 1.8 : 0;
      const K =
        settings.sm == 'u'
          ? U < 0
            ? colorRamp(REVERSED_COLORS, -U / (0.5 * section.speedScale))
            : colorRamp(WIND_COLORS, U / section.speedScale)
          : settings.sm == 'w'
            ? colorRamp(DIVERGING, ((section.w[c] + section.w[c + nx]) / 2 / 4 + 1) / 2)
            : turbulenceColor(Math.sqrt(section.var[c]));
      im.data[q] = K[0];
      im.data[q + 1] = K[1];
      im.data[q + 2] = K[2];
      im.data[q + 3] = 255;
    }
  }
  hg.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(sectionCanvas, 0, 0, W, H);
  g.strokeStyle = '#15212b9c';
  g.lineWidth = 1.1 * D;
  g.beginPath();
  for (const p of particles) {
    const u = section.su(section.u, p.x, p.z);
    const w = section.sw(section.w, p.x, p.z);
    const X = p.x * sx;
    const Y = H - p.z * sz;
    g.moveTo(X, Y);
    g.lineTo(X - ((u * 1.04) / section.dx) * sx, Y + ((w * 1.04) / section.dx) * sz);
  }
  g.stroke();
  if (showContours && settings.sm != 's') {
    drawSectionContours(g, nx, nzv, sx, sz, H, D);
  }
  if (settings.sm == 's') {
    drawZoneLimits(g, W, H, nzv, D);
  }
  g.beginPath();
  g.moveTo(0, H);
  for (let i = 0; i <= nx; i++) {
    g.lineTo(i * sx, H - ((section.g[i] - section.z0) / section.dx) * sz);
  }
  g.lineTo(W, H);
  g.fillStyle = '#4a4038';
  g.fill();
  const [px, pz] = probePosition();
  g.beginPath();
  g.arc(px * sx, H - pz * sz, 7 * D, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 3.5 * D;
  g.strokeStyle = '#b80f6e';
  g.stroke();
  {
    const zp = section.z0 + pz * section.dx;
    const q = clamp(pz | 0, 0, nzv - 1) * nx + clamp(px | 0, 0, nx - 1);
    const meanValue = section.t > section.warm;
    const hz = settings.sm == 'u';
    const w = meanValue ? section.mean[q] : section.sw(section.w, px, pz);
    const uk = 3.6 * (meanValue ? section.meanU[q] : section.su(section.u, px, pz));
    const rf = speedRatio(uk, zp);
    // label of the point
    const L = [
      tr`${Math.round(zp - bilinear(Z, N, settings.x, settings.y))} m AGL, ${Math.round(zp)} m`,
      (hz
        ? meanValue && W / D > 600
          ? tr`${Math.round(uk)} km/h on average`
          : Math.round(uk) + ' km/h'
        : meanValue && W / D > 600
          ? tr`${signedNumber(w)} m/s on average`
          : signedNumber(w) + ' m/s') + (hz && rf ? `, ×${formatNumber(rf)}` : ''),
    ];
    g.font = `600 ${13 * D}px "Hanken Grotesk",sans-serif`;
    const l = Math.max(...L.map((t) => g.measureText(t).width)) + 14 * D;
    const x = Math.max(2 * D, px * sx + (px * sx + l + 20 * D > W ? -l - 16 * D : 16 * D));
    const y = clamp(H - pz * sz - 44 * D, 2 * D, H - 44 * D);
    g.fillStyle = '#ffffffe0';
    g.beginPath();
    g.roundRect?.(x, y, l, 40 * D, 5 * D);
    g.fill();
    g.fillStyle = '#15212b';
    L.forEach((t, i) => g.fillText(t, x + 7 * D, y + (16 + 17 * i) * D));
    const h = $('sp');
    h.hidden = false;
    h.style.left = (px * sx) / D + 'px';
    h.style.top = (H - pz * sz) / D + 'px';
  }
  g.font = `600 ${14 * D}px "Hanken Grotesk",sans-serif`;
  g.fillStyle = '#15212b';
  const d = DIRECTIONS[Math.round(settings.deg / 22.5) % 16];
  g.fillText(tr`${d} wind →`, 10 * D, 20 * D);
  const mm = (m) => ((m - section.z0) / section.dx) * sz;
  g.fillStyle = '#15212b';
  g.textAlign = 'right';
  const da = nzv * section.dx > 900 ? 200 : 100;
  for (let a = Math.ceil(section.z0 / da) * da; a < section.z0 + nzv * section.dx - 20; a += da) {
    if (a > section.g[nx] + 15) {
      g.fillText(a + ' m', W - 8 * D, H - mm(a) + 4 * D);
    }
  }
  g.textAlign = 'left';
  $('sinfo').textContent =
    (settings.sm == 'u'
      ? tr`Wind along the slice, from 0 (light) to ${section.speedScale} km/h (dark). Orange: air flowing backwards, the sign of a rotor.` +
        (showContours ? tr` Contours in km/h; thick line: ${TRIM_SPEED} km/h, roughly hands-up speed.` : '') +
        (windGivenAtRidges()
          ? tr(' ×: compared with the ridge-height wind you entered.')
          : tr(' ×: compared with the wind over open ground, at the same height above ground.')) +
        tr(' In the mountains, the map often gives more wind at the summit than the slice.')
      : settings.sm == 'w'
        ? tr('Red: rising air, blue: sinking air (scale ±4 m/s).') +
          (showContours
            ? tr(
                ' Contours in m/s, at the moment shown; thick line: +1.1 m/s, enough to stay up; dashes: sinking air. Behind terrain, a red area is a rotor, not lift to use.',
              )
            : '')
        : tr(
            'Standard deviation of vertical speed since the start of the measurement, 0 to 2 m/s. Behind an isolated hill, the slice shows far too little of it. Purple line edged in white: edge of the turbulent areas of the map and the 3D view. Rely on them.',
          )) +
    tr` ${formatNumber(sectionLength / 1000)} km slice, heights exaggerated ${formatNumber(EXAGGERATION)} times. ${section.t < section.warm && section.t > 0 ? tr('Settling… ') : ''}Simulated time: ${Math.floor(section.t / 60)} min ${String(Math.floor(section.t % 60)).padStart(2, '0')} s.`;
  drawLiftHistory();
  if (!once && sectionRunning) {
    requestAnimationFrame(sectionTick);
  }
}
// One image of the animation: as many time steps as the device allows
function sectionTick() {
  if (!sectionRunning || !section) {
    return sectionRunning && setTimeout(() => requestAnimationFrame(sectionTick), 100);
  }
  const dt = section.dt;
  section.step(dt);
  const [px, pz] = probePosition();
  const w = section.sw(section.w, px, pz);
  const uh = 3.6 * section.su(section.u, px, pz);
  liftHistory.push([section.t, w, (section.Uin * 3.6) / windUnit, uh]);
  while (liftHistory[0][0] < section.t - 242) {
    liftHistory.shift();
  }
  if (section.t > section.warm) {
    const S2 = (sectionStats[settings.gust] ??= {});
    for (const [k, v] of [
      ['w', w],
      ['u', uh],
    ]) {
      const s = (S2[k] ??= { n: 0, m: 0, q: 0, hi: -999, lo: 999 });
      s.n++;
      const d = v - s.m;
      s.m += d / s.n;
      s.q += d * (v - s.m);
      s.hi = Math.max(s.hi, v);
      s.lo = Math.min(s.lo, v);
    }
  }
  for (const p of particles) {
    p.a += dt;
    p.x += (section.su(section.u, p.x, p.z) * dt) / section.dx;
    p.z += (section.sw(section.w, p.x, p.z) * dt) / section.dx;
    if (
      p.x >= section.nx - 1 ||
      p.x < 0 ||
      p.z > section.nzv ||
      p.z < (section.g[clamp(p.x | 0, 0, section.nx)] - section.z0) / section.dx ||
      p.a > 260
    ) {
      spawnParticle(p, p.a > 260);
    }
  }
  drawSection();
}
// Curve of the vertical air motion at the point, over the last minutes
function drawLiftHistory() {
  const D = Math.min(devicePixelRatio || 1, 2);
  const cv = $('tr');
  const W = (cv.width = Math.round(cv.clientWidth * D));
  const H = (cv.height = 170 * D);
  cv.style.height = '170px';
  const g = cv.getContext('2d');
  const cs = getComputedStyle(document.documentElement);
  const dk = getComputedStyle($('tr')).color;
  const ink = dk;
  const f = 13 * D;
  g.font = `${f}px "Hanken Grotesk",sans-serif`;
  const t1 = Math.max(240, section.t);
  const X = (t) => (1 - (t1 - t) / 240) * (W - 58 * D);
  const P = (y0, y1, lo, hi, i, c, lab, G) => {
    const Y = (v) => y1 - ((clamp(v, lo, hi) - lo) / (hi - lo)) * (y1 - y0 - 22 * D);
    g.fillStyle = ink;
    g.fillText(lab, 4 * D, y0 + f - 2 * D); // G: ticks [value, text]
    g.textAlign = 'right';
    for (const [v, t] of G) {
      g.globalAlpha = v ? 0.18 : 0.4;
      g.strokeStyle = ink;
      g.lineWidth = D;
      g.beginPath();
      g.moveTo(0, Y(v));
      g.lineTo(W - 58 * D, Y(v));
      g.stroke();
      g.globalAlpha = 0.8;
      g.fillText(t, W - 4 * D, Y(v) + 4 * D);
    }
    g.textAlign = 'left';
    g.globalAlpha = 1;
    g.strokeStyle = c;
    g.lineWidth = 2 * D;
    g.beginPath();
    liftHistory.forEach((h, q) => (q ? g.lineTo(X(h[0]), Y(h[i])) : g.moveTo(X(h[0]), Y(h[i]))));
    g.stroke();
  };
  const hz = settings.sm == 'u';
  const m = roundUp(
    1.05 * Math.max(...liftHistory.map((h) => Math.abs(h[1])), 0),
    [1, 2, 3, 4, 5, 6, 8, 10, 15, 20],
  );
  const q = roundUp(Math.max(settings.vr, 5) * 1.3, [10, 20, 30, 40, 60, 80]);
  const h = liftHistory.at(-1);
  if (hz) {
    const V = liftHistory.map((h) => h[3]);
    const a = roundUp(1.05 * Math.max(...V, 5), [10, 20, 30, 40, 60, 80, 100]);
    const b = Math.min(...V, 0) < -0.5 ? -roundUp(-1.05 * Math.min(...V), [5, 10, 20, 30, 40]) : 0;
    P(
      0,
      105 * D,
      b,
      a,
      3,
      '#23869c',
      h
        ? tr`Horizontal wind at the chosen point: ${Math.round(h[3])} km/h`
        : tr('Horizontal wind at the chosen point'),
      [[a, a + ' km/h'], [0, '0'], ...(b ? [[b, b + ' km/h']] : [])],
    );
  } else {
    P(
      0,
      105 * D,
      -m,
      m,
      1,
      '#d9482f',
      h
        ? tr`Vertical air at the chosen point: ${signedNumber(h[1])} m/s`
        : tr('Vertical air at the chosen point'),
      [
        [m, `+${m} m/s`],
        [0, '0'],
        [-m, `-${m} m/s`],
      ],
    );
  }
  g.globalAlpha = 0.7;
  g.fillStyle = ink;
  g.fillText(tr('4 min ago'), 4 * D, 101 * D);
  g.globalAlpha = 1;
  P(
    112 * D,
    164 * D,
    0,
    q,
    2,
    '#2f86c6',
    h ? tr`Wind blown in at the edge: ${Math.round(h[2])} km/h` : tr('Wind blown in at the edge'),
    [
      [q, q + ' km/h'],
      [0, '0'],
    ],
  );
  $('res').innerHTML = [
    ['0', tr('Steady wind')],
    ['1', tr('With gusts')],
  ]
    .map(([k, n]) => {
      const s = sectionStats[k]?.[hz ? 'u' : 'w'];
      if (hz && s?.n > 60) {
        return `<div>${n}<b>${Math.round(s.m)} ± ${formatNumber(Math.sqrt(s.q / s.n))} km/h</b><span class="mut">${tr`at the chosen point, from ${Math.round(s.lo)} to ${Math.round(s.hi)} km/h`}</span></div>`;
      }
      return `<div>${n}<b>${s && s.n > 60 ? `${signedNumber(s.m)} ± ${formatNumber(Math.sqrt(s.q / s.n))} m/s` : tr('to be measured')}</b><span class="mut">${s && s.n > 60 ? tr`at the chosen point, from ${signedNumber(s.lo)} to ${signedNumber(s.hi)} m/s` : tr('mean and standard deviation at the chosen point, after 2 simulated minutes')}</span></div>`;
    })
    .join('');
}
// Moves the point in the section: s, distance from the upwind edge; z, altitude (m). The simulation
// goes on, only the measurements start again
function placeInSection(s, z) {
  if (!section) {
    return;
  }
  const [a, b] = windVector(settings.deg);
  let lo = 0.03 * sectionLength;
  let hi = sectionLength - 22 * section.dx; // the outlet is damped: no measurement there
  for (const [c, v] of [
    [section.ox, a],
    [section.oy, b],
  ]) {
    if (Math.abs(v) > 1e-6) {
      const p = ((1 - c) / v) * dx + sectionLength / 2;
      const q = ((N - 2 - c) / v) * dx + sectionLength / 2;
      lo = Math.max(lo, Math.min(p, q));
      hi = Math.min(hi, Math.max(p, q));
    }
  }
  s = clamp(s, Math.min(lo, sectionLength / 2), Math.max(hi, sectionLength / 2));
  settings.x = clamp(section.ox + (a * (s - sectionLength / 2)) / dx, 0, N - 1);
  settings.y = clamp(section.oy + (b * (s - sectionLength / 2)) / dx, 0, N - 1);
  const g = bilinear(Z, N, settings.x, settings.y);
  const h = Math.min(z, section.z0 + (Math.min(section.nz, section.nzv) - 2) * section.dx) - g;
  // beyond 300 m above ground, only the altitude setting can express it
  if (settings.mode == 's' && h > 302) {
    settings.mode = 'n';
  }
  if (settings.mode == 's') {
    settings.h = clamp(Math.round(h / 5) * 5, 10, 300);
  } else {
    settings.ngf = clamp(
      Math.round((g + h) / 5) * 5,
      Math.ceil((g + 12) / 5) * 5,
      Math.ceil(highestGround / 5) * 5 + 300,
    );
  }
  liftHistory = [];
  sectionStats = {};
  if (!sectionRunning) {
    drawSection(true);
  }
}
{
  const h = $('sp');
  const cv = $('sc');
  const done = () => scheduleUpdate(settings.ref == 'b');
  // a station sets the strength of the wind at the point: the section must then be built again
  let d = null;
  const place = (X, Y) => {
    const r = cv.getBoundingClientRect();
    return [
      ((X - r.left) / r.width) * sectionLength,
      section.z0 + (1 - (Y - r.top) / r.height) * Math.min(section.nz, section.nzv) * section.dx,
    ];
  };
  h.onpointerdown = (e) => {
    if (!section) {
      return;
    }
    const r = h.getBoundingClientRect();
    d = [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
    try {
      h.setPointerCapture(e.pointerId);
    } catch {}
  };
  h.onpointermove = (e) => {
    if (d && section) {
      placeInSection(...place(e.clientX - d[0], e.clientY - d[1]));
    }
  };
  h.onpointerup = h.onpointercancel = () => {
    if (d) {
      d = null;
      done();
    }
  };
  cv.onclick = (e) => {
    if (section) {
      placeInSection(...place(e.clientX, e.clientY));
      done();
    }
  };
  h.onkeydown = (e) => {
    const k = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
    if (!k || !section) {
      return;
    }
    e.preventDefault();
    const f = e.shiftKey ? 5 : 1;
    const [, pz] = probePosition();
    placeInSection(
      pointAbscissa() + k[0] * f,
      section.z0 +
        pz * section.dx +
        k[1] * f +
        (k[0]
          ? bilinear(
              Z,
              N,
              ...[0, 1].map(
                (i) => [settings.x, settings.y][i] + (windVector(settings.deg)[i] * k[0] * f) / dx,
              ),
            ) - bilinear(Z, N, settings.x, settings.y)
          : 0),
    );
    done();
  };
}
$('iso').onchange = (e) => {
  showContours = e.target.checked;
  if (section && !sectionRunning) {
    drawSection(true);
  }
};
// Starts or pauses the animation
function setSectionRunning(v) {
  sectionWanted = v;
  const n = v && sectionVisible;
  $('play').textContent = v ? tr('Pause') : tr('Start');
  if (n && !sectionRunning) {
    sectionRunning = true;
    requestAnimationFrame(sectionTick);
  } else {
    sectionRunning = n;
  }
}
const sectionObserver = new IntersectionObserver(
  (e) => {
    sectionVisible = e[0].isIntersecting;
    if (sectionVisible && !sectionObserver.seen) {
      sectionObserver.seen = 1;
      if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
        sectionWanted = true;
      }
    }
    setSectionRunning(sectionWanted);
  },
  { threshold: 0.15 },
);
sectionObserver.observe($('sc'));
