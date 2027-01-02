// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Result map: computes the fields in the background of the page, then draws them.

let settleTimer = 0;
const FIELD_KEYS = [...'wvtgLUVG'];
let computeId = 0;
let computeTimer = 0;
// Fields of the map at one cell: w lift, v wind, t agitation, g gusts, L size of the eddies, U and V
// direction of the wind, G gust speed. NaN below the ground
function computeCell(F, c, i, j) {
  const z = altitudeAt(i, j);
  if (z < Z[c] + 5) {
    for (const k of FIELD_KEYS) {
      F[k][c] = NaN;
    }
    return;
  }
  const e = evaluateAt(i, j, z);
  F.w[c] = e.w;
  F.v[c] = e.v;
  F.t[c] = e.sr;
  F.g[c] = Math.abs(e.dw) + e.sg;
  F.L[c] = e.L;
  F.U[c] = e.u;
  F.V[c] = e.vv;
  F.G[c] = e.vg;
}
const newFields = () => Object.fromEntries(FIELD_KEYS.map((k) => [k, new Float32Array(N * N)]));
// Smooths agitation, gusts and size: two passes of 3 x 3 cells
function smoothFields(F) {
  for (const k of ['t', 'L', 'g']) {
    const A = F[k];
    const B = A.slice();
    for (let p = 0; p < 2; p++) {
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          let s = 0;
          let n = 0;
          for (let b = -1; b < 2; b++) {
            for (let a = -1; a < 2; a++) {
              const v = A[clamp(j + b, 0, N - 1) * N + clamp(i + a, 0, N - 1)];
              if (v == v) {
                s += v;
                n++;
              }
            }
          }
          B[j * N + i] = A[j * N + i] == A[j * N + i] ? s / n : NaN;
        }
      }
      A.set(B);
    }
  }
}
// gives control back to the page every 25 ms; true if the computation is no longer needed
const yieldToPage = (ok) => new Promise((r) => setTimeout(() => r(!ok())));
// Large grids: instant preview on one cell out of 2 or 3, then the full computation once the settings
// stop moving
function computeFields() {
  if (!S) {
    return;
  }
  siteRoughness = +settings.sol;
  updateShownWind();
  groundSources = turbulenceSources(Z, N, dx, baseWind, settings.deg);
  windUnit = windFactor();
  const id = ++computeId;
  const q = Math.ceil(N / 200);
  clearTimeout(computeTimer);
  Object.assign(fields, newFields());
  if (q == 1) {
    for (let j = 0, c = 0; j < N; j++) {
      for (let i = 0; i < N; i++, c++) {
        computeCell(fields, c, i, j);
      }
    }
    return smoothFields(fields);
  }
  const g = (v) => Math.min(v, N - 1);
  for (let j = 0; ; j = g(j + q)) {
    for (let i = 0; ; i = g(i + q)) {
      computeCell(fields, j * N + i, i, j);
      if (i == N - 1) {
        break;
      }
    }
    if (j == N - 1) {
      break;
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const y = j - (j % q);
      const x = i - (i % q);
      const Y = g(y + q);
      const X = g(x + q);
      if ((i == x && j == y) || (i == X && j == y) || (i == x && j == Y) || (i == X && j == Y)) {
        continue;
      }
      const u = (i - x) / (X - x || 1);
      const v = (j - y) / (Y - y || 1);
      for (const k of FIELD_KEYS) {
        const A = fields[k];
        A[j * N + i] =
          (A[y * N + x] * (1 - u) + A[y * N + X] * u) * (1 - v) +
          (A[Y * N + x] * (1 - u) + A[Y * N + X] * u) * v;
      }
    }
  }
  smoothFields(fields);
  computeTimer = setTimeout(async () => {
    const H = newFields();
    let t = performance.now();
    for (let j = 0, c = 0; j < N; j++) {
      for (let i = 0; i < N; i++, c++) {
        computeCell(H, c, i, j);
      }
      if (performance.now() - t > 25) {
        if (await yieldToPage(() => id == computeId && S)) {
          return;
        }
        t = performance.now();
      }
    }
    smoothFields(H);
    Object.assign(fields, H);
    drawMap();
    updateTexts();
  }, 400);
}
const hatchPattern = document.createElement('canvas');
hatchPattern.width = hatchPattern.height = 10;
{
  const g = hatchPattern.getContext('2d');
  g.strokeStyle = '#1c1147a0';
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(-2, 12);
  g.lineTo(12, -2);
  g.moveTo(-2, 2);
  g.lineTo(2, -2);
  g.moveTo(8, 12);
  g.lineTo(12, 8);
  g.stroke();
}
// Hatching where A exceeds lev
function hatchAbove(g, A, lev, s) {
  g.fillStyle = g.createPattern(hatchPattern, 'repeat');
  const q = 2;
  const p = s / q;
  g.beginPath();
  for (let y = 0; y < (N - 1) * q; y++) {
    let a = -1;
    for (let x = 0; x <= (N - 1) * q; x++) {
      const v = x < (N - 1) * q && bilinear(A, N, (x + 0.5) / q, (y + 0.5) / q) > lev;
      if (v && a < 0) {
        a = x;
      }
      if (!v && a >= 0) {
        g.rect(a * p, y * p, (x - a) * p, p + 0.4);
        a = -1;
      }
    }
  }
  g.fill();
}
// Contour of A at level lev, by squares of four points
function drawContour(g, A, lev, s, n = N, m = N, sy = s) {
  g.beginPath();
  for (let j = 0; j < m - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = A[j * n + i] - lev;
      const b = A[j * n + i + 1] - lev;
      const c = A[(j + 1) * n + i + 1] - lev;
      const d = A[(j + 1) * n + i] - lev;
      const p = [];
      if (isNaN(a + b + c + d)) {
        continue;
      }
      if (a * b < 0) {
        p.push([i + a / (a - b), j]);
      }
      if (b * c < 0) {
        p.push([i + 1, j + b / (b - c)]);
      }
      if (c * d < 0) {
        p.push([i + d / (d - c), j + 1]);
      }
      if (d * a < 0) {
        p.push([i, j + a / (a - d)]);
      }
      for (let q = 0; q + 1 < p.length; q += 2) {
        g.moveTo(p[q][0] * s, p[q][1] * sy);
        g.lineTo(p[q + 1][0] * s, p[q + 1][1] * sy);
      }
    }
  }
  g.stroke();
}
const heatCanvas = document.createElement('canvas');
const mapView = { k: 1, x: 0, y: 0 };
let eddyCircles = [];
// Draws the map. full: fields are computed again
function drawMap(full = true) {
  const cv = $('cv');
  const D = Math.min(devicePixelRatio || 1, 2);
  const W = (cv.width = cv.height = Math.round($('map').clientWidth * D));
  const g = cv.getContext('2d');
  if (!S) {
    return;
  }
  const s = (W * mapView.k) / (N - 1);
  const A = SUN_LAYERS.includes(settings.layer)
    ? breezes?.F?.[settings.layer] || new Float32Array(N * N)
    : settings.layer == 'f'
      ? siteSearch?.A || new Float32Array(N * N)
      : settings.layer == 'd'
        ? riskFields?.A || new Float32Array(N * N)
        : fields[settings.layer];
  const q = N > 201 ? 2 : 4;
  const H = (N - 1) * q;
  const hg = heatCanvas.getContext('2d');
  if (full) {
    heatCanvas.width = heatCanvas.height = H;
  }
  const im = full ? hg.createImageData(H, H) : null;
  const col = LAYERS[settings.layer].col;
  if (full) {
    for (let y = 0, c = 0; y < H; y++) {
      for (let x = 0; x < H; x++, c += 4) {
        const v = bilinear(A, N, (x + 0.5) / q, (y + 0.5) / q);
        if (isNaN(v)) {
          im.data[c + 3] = settings.mode == 'n' && settings.layer != 'f' ? 110 : 0;
          im.data[c] = im.data[c + 1] = im.data[c + 2] = 90;
          continue;
        }
        const k = col(v);
        im.data[c] = k[0];
        im.data[c + 1] = k[1];
        im.data[c + 2] = k[2];
        im.data[c + 3] = k[3];
      }
    }
  }
  if (full) {
    hg.putImageData(im, 0, 0);
  }
  g.setTransform(1, 0, 0, 1, -mapView.x * W * mapView.k, -mapView.y * W * mapView.k);
  g.drawImage(heatCanvas, 0, 0, W * mapView.k, W * mapView.k);
  if (settings.layer == 'n' && site.coverImage) {
    g.globalAlpha = settings.base == 'ortho' ? 0.6 : 0.75;
    g.imageSmoothingEnabled = false;
    g.drawImage(site.coverImage, -0.5 * s, -0.5 * s, N * s, N * s);
    g.imageSmoothingEnabled = true;
    g.globalAlpha = 1;
  }
  if (breezes?.F && SUN_LAYERS.includes(settings.layer)) {
    drawSunMarks(g, s, D);
  }
  if (settings.layer == 'f' && siteSearch?.sites) {
    drawSiteMarks(g, s, D);
  }
  if (settings.layer == 'd' && riskFields) {
    drawRiskMarks(g, s, D);
  }
  if (settings.layer == 'w') {
    g.lineWidth = 2 * D;
    g.strokeStyle = '#5a0713';
    drawContour(g, fields.w, SINK_RATE, s);
  }
  if (settings.layer == 'v' || settings.layer == 'g') {
    g.lineWidth = 2 * D;
    g.strokeStyle = '#1c1147';
    drawContour(g, settings.layer == 'v' ? fields.v : fields.G, TRIM_SPEED, s);
    hatchAbove(g, settings.layer == 'v' ? fields.v : fields.G, TRIM_SPEED, s);
  }
  if (settings.layer == 't') {
    // circles to scale: diameter = eddy size
    if (full) {
      const k = [];
      for (let j = 2; j < N - 2; j += 2) {
        for (let i = 2; i < N - 2; i += 2) {
          const c = j * N + i;
          if (fields.t[c] > TURBULENCE_STEPS[0]) {
            k.push([fields.t[c] * (1 + fields.L[c] / 400), i, j, fields.L[c], fields.t[c]]);
          }
        }
      }
      k.sort((a, b) => b[0] - a[0]);
      const p = [];
      for (const e of k) {
        if (p.length > 260) {
          break;
        }
        const R = e[3] / dx / 2;
        if (p.every((f) => Math.hypot(f[1] - e[1], f[2] - e[2]) > (R + f[3] / dx / 2) * 1.05 + 0.6)) {
          p.push(e);
        }
      }
      eddyCircles = p;
    }
    for (const e of eddyCircles) {
      g.beginPath();
      g.arc(e[1] * s, e[2] * s, (e[3] / dx / 2) * s, 0, 7);
      g.lineWidth = 1.6 * D;
      g.strokeStyle = '#3a0638';
      g.stroke();
    }
  }
  if (settings.arrows && settings.layer != 'f' && settings.layer != 's' && settings.layer != 'n') {
    g.lineWidth = 1.3 * D;
    g.strokeStyle = g.fillStyle = settings.base == 'ortho' ? '#ffffffd0' : '#15212bb0';
    const e = Math.max(2, Math.round((9 * N) / 161 / mapView.k));
    const x0 = mapView.x * (N - 1);
    const y0 = mapView.y * (N - 1);
    const sp = (N - 1) / mapView.k;
    for (let j = e >> 1; j < N; j += e) {
      for (let i = e >> 1; i < N; i += e) {
        if (i < x0 || j < y0 || i > x0 + sp || j > y0 + sp) {
          continue;
        }
        const c = j * N + i;
        const br = breezes?.F && 'bhc'.includes(settings.layer);
        const u = (br ? breezes.F.U : fields.U)[c];
        const v = (br ? breezes.F.V : fields.V)[c];
        const m = Math.hypot(u, v);
        if (!(m > 0.05)) {
          continue;
        }
        const l = (clamp(m * (br ? 3.2 : 2.6), 1, 6) * s * e) / 9;
        const X = i * s;
        const Y = j * s;
        const a = u / m;
        const b = v / m;
        g.beginPath();
        g.moveTo(X - (a * l) / 2, Y - (b * l) / 2);
        g.lineTo(X + (a * l) / 2, Y + (b * l) / 2);
        g.stroke();
        const h = 3.6 * D;
        const x = X + (a * l) / 2;
        const y = Y + (b * l) / 2;
        g.beginPath();
        g.moveTo(x + a * h, y + b * h);
        g.lineTo(x - b * h * 0.7, y + a * h * 0.7);
        g.lineTo(x + b * h * 0.7, y - a * h * 0.7);
        g.fill();
      }
    }
  }
  // line of the section and point
  const [a, b] = windVector(settings.deg);
  const X = settings.x * s;
  const Y = settings.y * s;
  const l = (sectionLength / 2 / dx) * s;
  const Xo = (section?.ox ?? settings.x) * s;
  const Yo = (section?.oy ?? settings.y) * s;
  g.setLineDash([7 * D, 6 * D]);
  g.lineWidth = 2 * D;
  g.strokeStyle = '#b80f6e';
  g.beginPath();
  g.moveTo(Xo - a * l, Yo - b * l);
  g.lineTo(Xo + a * l, Yo + b * l);
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.arc(X, Y, (settings.layer == 'f' ? 17 : 8) * D, 0, 7);
  if (settings.layer != 'f') {
    g.fillStyle = '#fff';
    g.fill();
  }
  g.lineWidth = 4 * D;
  g.stroke();
  // scale
  g.setTransform(1, 0, 0, 1, 0, 0);
  const sb = [50, 100, 200, 500, 1000, 2000].find((v) => (v / dx) * s > 70 * D) || 2000;
  const m = (sb / dx) * s;
  const y = W - 16 * D;
  g.fillStyle = '#ffffffd8';
  g.fillRect(10 * D, y - 24 * D, m + 16 * D, 34 * D);
  g.fillStyle = '#15212b';
  g.fillRect(18 * D, y, m, 3 * D);
  g.font = `600 ${13 * D}px "Hanken Grotesk",sans-serif`;
  g.fillText(sb + ' m', 18 * D, y - 7 * D);
}
