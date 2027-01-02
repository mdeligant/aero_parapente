// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Computing engine. It never touches the page.
// ===== Aerology engine: pure functions, no DOM =====
// Axes: i points east, j points south (row 0 = north), z is the altitude in metres above sea level.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const Z0 = 0.1; // reference roughness (open countryside), m
// log profile, equal to 1 at 10 m
const logProfile = (h) => Math.log(1 + clamp(h, 0, 300) / Z0) / Math.log(1 + 10 / Z0);

function blur(Z, N, r) {
  // approximate Gaussian blur (3 box passes)
  let a = Float64Array.from(Z);
  let b = new Float64Array(N * N);
  for (let p = 0; p < 3; p++) {
    for (const [d, e] of [
      [1, N],
      [N, 1],
    ]) {
      for (let l = 0; l < N; l++) {
        for (let i = 0; i < N; i++) {
          let s = 0;
          for (let q = -r; q <= r; q++) {
            s += a[l * e + clamp(i + q, 0, N - 1) * d];
          }
          b[l * e + i * d] = s / (2 * r + 1);
        }
      }
      [a, b] = [b, a];
    }
  }
  return a;
}

function verticalLevels(Z, dx = 0) {
  // 10 m layers over the terrain, then stretched
  let lo = 1e9;
  let hi = -1e9;
  for (const z of Z) {
    lo = Math.min(lo, z);
    hi = Math.max(hi, z);
  }
  const f = [Math.floor(lo / 10) * 10 - 10];
  let d = Math.max(10, (hi - lo) / 45, dx / 12);
  while (f[f.length - 1] < hi + 60) {
    f.push(f[f.length - 1] + d);
  }
  const top = hi + Math.max(600, 2 * (hi - lo));
  while (f[f.length - 1] < top) {
    d *= 1.22;
    f.push(f[f.length - 1] + d);
  }
  return Float64Array.from(f);
}

// Mass-consistent flow: u = u0 + grad(phi), div(u) = 0, impermeable ground (cut cells).
// Solved once per axis (unit wind towards the east, then towards the south); any other wind is a combination.
// Nesting: opt.nest = {S, Z} is the solution on a wider grid with the same centre. Only the potential
// phi (the
// equivalent of a pressure) is passed on, at the sides and the top; the fine grid recomputes everything
// inside.
// opt.slope = {u, v, d}: instead of the wind, a slope flow (breeze) of speed u, v and depth d in each cell.
// opt.wind = table of a wind by altitude (profileTable, in weather.js): replaces the log profile in u0,
// hence at the domain boundaries too.
// opt.sig(z): ease of vertical motion, 1 in neutral air, small in stable air (the air goes around
// instead of over).
// Compiled inner loop (WebAssembly, 4 cells at a time), source in tools/sweep.c. The JavaScript version
// takes over if the browser does not support it
// Reads a table of wind by altitude. g: ground altitude (mean of the terrain and the smoothed terrain).
// Result in r: [wind, cosine and sine of the turning angle, height]
// Near the ground, air follows the terrain: the profile is read at the same height above ground. Higher
// up, at the true altitude.
// A ridge that rises more than T.e above the ground of the forecast model gets the air of its own
// altitude, minus e (Sheppard's argument, as in shelterBelowRidges)
const windTableReader = (T) => {
  const r = [0, 1, 0, 10];
  const n = T.V.length;
  return (g, z) => {
    const h = Math.max(z - g, 10);
    const s = Math.min(g - T.ground, T.e);
    const t = clamp(
      (g + h - s * Math.exp(-(h - 10) / Math.max(200, 1.5 * Math.abs(s))) - T.ground - 10) / T.step,
      0,
      n - 1.001,
    );
    const q = t | 0;
    const f = t - q;
    const c = T.A[q] * (1 - f) + T.A[q + 1] * f;
    const b = T.B[q] * (1 - f) + T.B[q + 1] * f;
    const l = Math.hypot(c, b) || 1;
    r[0] = T.V[q] * (1 - f) + T.V[q + 1] * f;
    r[1] = c / l;
    r[2] = b / l;
    r[3] = h;
    return r;
  };
};
let sweepModule;
function loadSweepModule() {
  if (sweepModule === undefined) {
    try {
      sweepModule = new WebAssembly.Module(Uint8Array.from(atob(SWEEP_WASM), (c) => c.charCodeAt(0)));
    } catch {
      sweepModule = null;
    }
  }
  return sweepModule;
}
// Solver arrays, stored in the memory of the compiled module; null if that is not possible
function allocateSweepMemory(n, NN) {
  const m = loadSweepModule();
  if (!m) {
    return null;
  }
  try {
    const a = (v) => Math.ceil(v / 16) * 16;
    const T = a(4 * n) + 64;
    const F = a(4 * (n + 2 * NN)) + 64;
    const o0 = 32768;
    const memory = new WebAssembly.Memory({ initial: Math.ceil((o0 + 8 * T + F) / 65536) + 1 });
    const x = new WebAssembly.Instance(m, { env: { memory } }).exports;
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => o0 + i * T);
    const pf = o0 + 8 * T + a(4 * NN);
    return {
      x,
      p,
      pf,
      v: p.map((q) => new Float32Array(memory.buffer, q, n)),
      f: new Float32Array(memory.buffer, pf, n),
    };
  } catch {
    return null;
  }
}
function solve3D(Z, N, dx, opt = {}) {
  if (!opt.slope && opt.axis == null) {
    const A = solve3D(Z, N, dx, { ...opt, axis: 0 });
    const B = solve3D(Z, N, dx, { ...opt, axis: 1 });
    return { ...A, f: [A.f[0], B.f[0]], info: [...A.info, ...B.info] };
  }
  const zf = opt.levels || verticalLevels(Z, dx);
  const K = zf.length - 1;
  const NN = N * N;
  const n = NN * K;
  const zs = blur(Z, N, Math.max(1, Math.round(170 / dx)));
  const P = opt.uniform
    ? () => 1
    : (z, zg, zb) => logProfile(0.5 * (Math.max(z - zg, 0) + Math.max(z - zb, 0)));
  const VT = opt.wind;
  const lv = VT && windTableReader(VT);
  const X1 = opt.axis; // wind by altitude: it turns, so each axis has two components
  // opt.dir = [east, south]: a single solve, for that wind (with axis 0). TT: the initial wind has two
  // components
  const DR = opt.dir;
  const TT = VT || DR;
  const u0 = (z, zg, zb, y) => {
    const g = 0.5 * (zg + zb);
    const q = lv(g, z);
    const v = (q[0] / VT.v0) * logProfile(Math.min(Math.max(z - g, 0), 10));
    if (DR) {
      return v * (y ? DR[0] * q[2] + DR[1] * q[1] : DR[0] * q[1] - DR[1] * q[2]);
    }
    return v * (X1 ? (y ? q[1] : -q[2]) : y ? q[2] : q[1]);
  };
  const PX = VT ? (z, g, s) => u0(z, g, s, 0) : DR ? (z, g, s) => DR[0] * P(z, g, s) : P;
  const PY = VT ? (z, g, s) => u0(z, g, s, 1) : DR ? (z, g, s) => DR[1] * P(z, g, s) : P;
  const dz = (k) => zf[k + 1] - zf[k];
  const zc = (k) => (zf[k] + zf[k + 1]) / 2;
  const at = (j, i) => Z[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
  const NF = N + 1;
  const ax = new Float32Array(K * N * NF);
  const ay = new Float32Array(K * N * NF);
  const az = new Float32Array((K + 1) * NN);
  const px = new Float32Array(K * N * NF);
  const py = new Float32Array(K * N * NF);
  for (let k = 0; k < K; k++) {
    for (let a = 0; a < N; a++) {
      for (let b = 0; b < NF; b++) {
        const q = (k * N + a) * NF + b;
        let g = (at(a, b - 1) + at(a, b)) / 2;
        let s = (zs[a * N + clamp(b - 1, 0, N - 1)] + zs[a * N + clamp(b, 0, N - 1)]) / 2;
        ax[q] = clamp((zf[k + 1] - g) / dz(k), 0, 1);
        px[q] = PX(Math.max(zc(k), (zf[k + 1] + g) / 2), g, s);
        g = (at(b - 1, a) + at(b, a)) / 2;
        s = (zs[clamp(b - 1, 0, N - 1) * N + a] + zs[clamp(b, 0, N - 1) * N + a]) / 2;
        ay[q] = clamp((zf[k + 1] - g) / dz(k), 0, 1);
        py[q] = PY(Math.max(zc(k), (zf[k + 1] + g) / 2), g, s);
      }
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const z = at(j, i);
      const a = at(j, i - 1);
      const b = at(j, i + 1);
      const c = at(j - 1, i);
      const d = at(j + 1, i);
      const mx = (z + Math.max(z, a, b, c, d)) / 2;
      const mn = (z + Math.min(z, a, b, c, d)) / 2;
      const r = Math.max(mx - mn, 0.5);
      for (let k = 0; k <= K; k++) {
        az[k * NN + j * N + i] = clamp((zf[k] - mn) / r, 0, 1);
      }
    }
  }
  for (let c = 0; c < NN; c++) {
    az[c] = 0;
  }
  const G = opt.slope;
  const pz = G ? new Float32Array((K + 1) * NN) : null;
  const sig = opt.sig || (() => 1);
  if (G) {
    const R = G.base || Z;
    const ix = (j, i) => clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1);
    const sh = (z, g, d) => Math.exp(-((Math.max(z - g, 0) / d) ** 2));
    for (let k = 0; k < K; k++) {
      for (let a = 0; a < N; a++) {
        for (let b = 0; b < NF; b++) {
          const q = (k * N + a) * NF + b;
          let p = ix(a, b - 1);
          let e = ix(a, b);
          px[q] = ((G.u[p] + G.u[e]) / 2) * sh(zc(k), (R[p] + R[e]) / 2, (G.d[p] + G.d[e]) / 2);
          p = ix(b - 1, a);
          e = ix(b, a);
          py[q] = ((G.v[p] + G.v[e]) / 2) * sh(zc(k), (R[p] + R[e]) / 2, (G.d[p] + G.d[e]) / 2);
        }
      }
    }
    if (!G.base) {
      for (let k = 1; k <= K; k++) {
        for (let j = 0, o = 0; j < N; j++) {
          for (let i = 0; i < N; i++, o++) {
            pz[k * NN + o] =
              ((G.u[o] * (at(j, i + 1) - at(j, i - 1)) + G.v[o] * (at(j + 1, i) - at(j - 1, i))) / (2 * dx)) *
              sh(zf[k], Z[o], G.d[o]);
          }
        }
      }
    }
  }
  // coefficients
  const Q8 = opt.slow ? null : allocateSweepMemory(n, NN);
  const [bq, cW, cE, cN, cS, cB, cT, cD] = Q8 ? Q8.v : Array.from({ length: 8 }, () => new Float32Array(n));
  for (let k = 0, c = 0; k < K; k++) {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++, c++) {
        const q = (k * N + j) * NF + i;
        const p = (k * N + i) * NF + j;
        const h = dz(k) / dx;
        cW[c] = ax[q] * h * dx * dx * (i ? 1 : 2);
        cE[c] = ax[q + 1] * h * dx * dx * (i < N - 1 ? 1 : 2);
        cN[c] = ay[p] * h * dx * dx * (j ? 1 : 2);
        cS[c] = ay[p + 1] * h * dx * dx * (j < N - 1 ? 1 : 2);
        cB[c] = k ? ((sig(zf[k]) * az[c] * dx * dx) / (zc(k) - zc(k - 1))) * dx : 0;
        cT[c] = ((sig(zf[k + 1]) * az[c + NN] * dx * dx) / (k < K - 1 ? zc(k + 1) - zc(k) : dz(k) / 2)) * dx;
        const s = cW[c] + cE[c] + cN[c] + cS[c] + cB[c] + cT[c];
        cD[c] = s > 1e-3 * dx * dx ? 1 / s : 0;
      }
    }
  }
  const nestEdge = (axis) => {
    const Q = opt.nest;
    const g = axisSampler(Q.S, Q.S.f.length > 1 ? axis : 0);
    const n0 = Q.S.N;
    const d0 = Q.S.dx;
    const t = [0, 0, 0, 0];
    const X = (i) => ((i - (N - 1) / 2) * dx) / d0 + (n0 - 1) / 2;
    const phi = (i, j, z) => {
      g(X(i), X(j), z, t);
      return t[3];
    };
    const E = {
      W: new Float32Array(K * N),
      E: new Float32Array(K * N),
      N: new Float32Array(K * N),
      S: new Float32Array(K * N),
      T: new Float32Array(NN),
      phi,
    };
    for (let k = 0, q = 0; k < K; k++) {
      for (let a = 0; a < N; a++, q++) {
        const z = zc(k);
        E.W[q] = phi(-0.5, a, z);
        E.E[q] = phi(N - 0.5, a, z);
        E.N[q] = phi(a, -0.5, z);
        E.S[q] = phi(a, N - 0.5, z);
      }
    }
    for (let j = 0, q = 0; j < N; j++) {
      for (let i = 0; i < N; i++, q++) {
        E.T[q] = phi(i, j, zf[K]);
      }
    }
    return E;
  };
  const out = [];
  let info = [];
  for (let axis = 0; axis < 2; axis++) {
    if (G ? axis : opt.axis != null && opt.axis != axis) {
      continue;
    }
    const b = bq;
    const f = Q8 ? Q8.f.fill(0) : new Float32Array(n);
    const B = opt.nest ? nestEdge(axis) : null;
    let bn = 0;
    for (let k = 0, c = 0; k < K; k++) {
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++, c++) {
          const q = axis ? (k * N + i) * NF + j : (k * N + j) * NF + i;
          const A = axis ? ay : ax;
          const p = axis ? py : px;
          b[c] = cD[c] ? (A[q + 1] * p[q + 1] - A[q] * p[q]) * dz(k) * dx * dx : 0;
          if (TT && cD[c]) {
            const e = axis ? (k * N + j) * NF + i : (k * N + i) * NF + j;
            const A = axis ? ax : ay;
            const p = axis ? px : py;
            b[c] += (A[e + 1] * p[e + 1] - A[e] * p[e]) * dz(k) * dx * dx;
          }
          if (G && cD[c]) {
            const e = (k * N + i) * NF + j;
            b[c] +=
              ((ay[e + 1] * py[e + 1] - ay[e] * py[e]) * dz(k) +
                (az[c + NN] * pz[c + NN] - az[c] * pz[c]) * dx) *
              dx *
              dx;
          }
          if (B && cD[c]) {
            if (!i) {
              b[c] += cW[c] * B.W[k * N + j];
            }
            if (i == N - 1) {
              b[c] += cE[c] * B.E[k * N + j];
            }
            if (!j) {
              b[c] += cN[c] * B.N[k * N + i];
            }
            if (j == N - 1) {
              b[c] += cS[c] * B.S[k * N + i];
            }
            if (k == K - 1) {
              b[c] += cT[c] * B.T[j * N + i];
            }
          }
          bn += Math.abs(b[c]);
        }
      }
    }
    // starting point: the potential of the wider grid, which already holds the long waves. Without it,
    // a large fine grid does not converge
    if (B) {
      for (let k = 0, c = 0; k < K; k++) {
        for (let j = 0; j < N; j++) {
          for (let i = 0; i < N; i++, c++) {
            if (cD[c]) {
              f[c] = B.phi(i, j, zc(k));
            }
          }
        }
      }
    }
    const w = 1.87;
    const IT = opt.iter || (B ? 100 : 350);
    let r = 0;
    const un = (c, i, j, k) => {
      if (!cD[c]) {
        return;
      }
      let s = b[c];
      if (i) {
        s += cW[c] * f[c - 1];
      }
      if (i < N - 1) {
        s += cE[c] * f[c + 1];
      }
      if (j) {
        s += cN[c] * f[c - N];
      }
      if (j < N - 1) {
        s += cS[c] * f[c + N];
      }
      if (k) {
        s += cB[c] * f[c - NN];
      }
      if (k < K - 1) {
        s += cT[c] * f[c + NN];
      }
      const d = s * cD[c] - f[c];
      f[c] += w * d;
      r += Math.abs(d) / cD[c];
    };
    if (Q8) {
      // neighbours outside the domain are already in b: their coefficients are set to 0
      for (let k = 0; k < K; k++) {
        for (let a = 0; a < N; a++) {
          const o = k * NN;
          cW[o + a * N] = cE[o + a * N + N - 1] = cN[o + a] = cS[o + NN - N + a] = 0;
        }
      }
      cT.fill(0, n - NN);
      const { x, p, pf } = Q8;
      x.prepare(N, K, w, pf, ...p);
      for (let it = 0; it < IT; it += 8) {
        x.sweep(N, K, Math.min(8, IT - it), w, pf, ...p.slice(0, 7));
        opt.progress?.((axis + it / IT) / 2);
      }
      x.finish(N, K, pf);
    } else {
      for (let it = 0; it < IT; it++) {
        r = 0;
        for (let col = 0; col < 2; col++) {
          for (let k = 0; k < K; k++) {
            for (let j = 0; j < N; j++) {
              const base = k * NN + j * N;
              let i = (k + j + col) & 1;
              if (!j || j == N - 1 || k == K - 1) {
                for (; i < N; i += 2) {
                  un(base + i, i, j, k);
                }
                continue;
              }
              const kb = k ? NN : 0;
              if (!i) {
                un(base, 0, j, k);
                i = 2;
              }
              for (let c = base + i, m = base + N - 1; c < m; c += 2) {
                const e = cD[c];
                if (e !== 0) {
                  const d =
                    (b[c] +
                      cW[c] * f[c - 1] +
                      cE[c] * f[c + 1] +
                      cN[c] * f[c - N] +
                      cS[c] * f[c + N] +
                      cB[c] * f[c - kb] +
                      cT[c] * f[c + NN]) *
                      e -
                    f[c];
                  f[c] += w * d;
                  r += Math.abs(d) / e;
                }
              }
              if ((N - 1 - i) % 2 == 0) {
                un(base + N - 1, N - 1, j, k);
              }
            }
          }
        }
        if (opt.progress && it % 8 == 0) {
          opt.progress((axis + it / IT) / 2);
        }
      }
    }
    const it = IT;
    const res = r / (bn || 1);
    info.push([it, res]);
    // velocities at cell centres, averages weighted by the open part of the faces
    const U = new Float32Array(n);
    const V = new Float32Array(n);
    const W = new Float32Array(n);
    const fx = (k, j, i) => {
      const c = (k * N + j) * N;
      return i == 0
        ? (2 * (f[c] - (B ? B.W[k * N + j] : 0))) / dx
        : i == N
          ? (2 * ((B ? B.E[k * N + j] : 0) - f[c + N - 1])) / dx
          : (f[c + i] - f[c + i - 1]) / dx;
    };
    const fy = (k, i, j) => {
      const c = k * NN + i;
      return j == 0
        ? (2 * (f[c] - (B ? B.N[k * N + i] : 0))) / dx
        : j == N
          ? (2 * ((B ? B.S[k * N + i] : 0) - f[c + (N - 1) * N])) / dx
          : (f[c + j * N] - f[c + (j - 1) * N]) / dx;
    };
    const fz = (k, c) =>
      k == 0
        ? 0
        : k == K
          ? ((B ? B.T[c] : 0) - f[(K - 1) * NN + c]) / (dz(K - 1) / 2)
          : (f[k * NN + c] - f[(k - 1) * NN + c]) / (zc(k) - zc(k - 1));
    for (let k = 0, c = 0; k < K; k++) {
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++, c++) {
          const q = (k * N + j) * NF + i;
          const p = (k * N + i) * NF + j;
          const o = j * N + i;
          let a = ax[q];
          let d = ax[q + 1];
          let s = a + d;
          if (s > 0.02) {
            U[c] =
              (a * (fx(k, j, i) + (axis && !TT ? 0 : px[q])) +
                d * (fx(k, j, i + 1) + (axis && !TT ? 0 : px[q + 1]))) /
              s;
          }
          a = ay[p];
          d = ay[p + 1];
          s = a + d;
          if (s > 0.02) {
            V[c] =
              (a * (fy(k, i, j) + (axis || G || TT ? py[p] : 0)) +
                d * (fy(k, i, j + 1) + (axis || G || TT ? py[p + 1] : 0))) /
              s;
          }
          a = az[c];
          d = az[c + NN];
          s = a + d;
          if (s > 0.02) {
            W[c] =
              (a * (sig(zf[k]) * fz(k, o) + (G ? pz[c] : 0)) +
                d * (sig(zf[k + 1]) * fz(k + 1, o) + (G ? pz[c + NN] : 0))) /
              s;
          }
          if (!cD[c]) {
            W[c] = NaN;
          }
        }
      }
    }
    // below ground: the first air cell is extended downwards (clean interpolation near the ground)
    for (let o = 0; o < NN; o++) {
      let k = 0;
      while (k < K - 1 && (isNaN(W[k * NN + o]) || zc(k) < Z[o])) {
        k++;
      }
      const c = k * NN + o;
      for (let m = 0; m < k; m++) {
        const e = m * NN + o;
        U[e] = U[c];
        V[e] = V[c];
        W[e] = W[c];
      }
      k = 0;
      while (k < K - 1 && !cD[k * NN + o]) {
        k++;
      }
      for (let m = 0; m < k; m++) {
        f[m * NN + o] = f[k * NN + o];
      }
    }
    out.push({ U, V, W, P: Q8 ? f.slice() : f });
  }
  return { N, dx, K, zf, f: out, info };
}

// Whole computation for one wind axis, run by a worker (see solveFlow in app/terrain.js): the surrounding
// grids from the widest to the closest, then the zone. On a large zone (q > 1) a coarser solution of the
// zone is added in between, as the starting point of the fine one.
// progress(p): share of the work done, 0 to 1. Returns {S: zone, O: surrounding grids}
function solveNested({ Z, N, dx, axis, rings, wind, q, dir }, progress) {
  // work of each grid, for the progress bar; the first one starts from nothing and takes longer
  const weights = [...rings.map((r) => r.N * r.N).reverse(), N * N];
  weights[0] *= 3.5;
  const total = weights.reduce((a, b) => a + b);
  let level = 0;
  let workDone = 0;
  const report = (p) => progress((workDone + weights[level] * (axis ? p * 2 - 1 : p * 2)) / total);
  let nest = null;
  const O = [];
  for (const r of [...rings].reverse()) {
    const S = solve3D(r.Z, r.N, r.dx, { axis, dir, wind, nest, progress: report });
    nest = { S, Z: r.Z };
    O.unshift(S);
    workDone += weights[level++];
  }
  if (q > 1) {
    const M = (N - 1) / q + 1;
    const B = blur(Z, N, q >> 1);
    const T = new Float32Array(M * M);
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        T[j * M + i] = B[j * q * N + i * q];
      }
    }
    nest = { S: solve3D(T, M, dx * q, { axis, dir, wind, nest, iter: nest ? 200 : 350 }), Z: T };
  }
  const S = solve3D(Z, N, dx, { axis, dir, wind, nest, progress: report });
  for (const s of [S, ...O]) {
    delete s.f[0].P;
  }
  return { S, O };
}

// Potential for a single wind axis (weather wind of 1 m/s), interpolated
function axisSampler(S, a) {
  const { N, K, zf } = S;
  const NN = N * N;
  const zc = Float64Array.from({ length: K }, (_, k) => (zf[k] + zf[k + 1]) / 2);
  const F = S.f[a];
  return (x, y, z, o) => {
    x = clamp(x, 0, N - 1.001);
    y = clamp(y, 0, N - 1.001);
    z = clamp(z, zc[0], zc[K - 1] - 1e-6);
    let lo = 0;
    let hi = K - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (zc[m] <= z) {
        lo = m;
      } else {
        hi = m;
      }
    }
    const i = x | 0;
    const j = y | 0;
    const fx = x - i;
    const fy = y - j;
    const fz = (z - zc[lo]) / (zc[lo + 1] - zc[lo]);
    let p = 0;
    for (let q = 0; q < 8; q++) {
      const g = (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz);
      if (g) {
        p += g * F.P[(lo + (q >> 2)) * NN + (j + ((q >> 1) & 1)) * N + i + (q & 1)];
      }
    }
    o[3] = p;
    return o;
  };
}
// Trilinear sampler: wind (u east, v south, w up) for a weather wind of components (a, b)
// Below 50 m, ground friction: the speed follows the log profile, matched to the computed flow at 50 m.
// Without this, the mass-consistent model overestimates the wind just above ridges.
const FRICTION_LAYER = 50;
let siteRoughness = 0.5; // roughness around the point, m: 0.1 grassland, 0.5 woods and meadows, 1 forest
// Speed at height h compared with the speed at the top of the friction layer
const frictionFactor = (h) => Math.log(1 + h / siteRoughness) / Math.log(1 + FRICTION_LAYER / siteRoughness);
function sampler(S, Z) {
  const raw = rawSampler(S);
  const N = S.N;
  const t = [0, 0, 0];
  if (!Z) {
    return raw;
  }
  return (x, y, z, a, b, o) => {
    raw(x, y, z, a, b, o);
    const zg = bilinear(Z, N, x, y);
    const h = Math.max(z - zg, 2);
    if (h >= FRICTION_LAYER) {
      return o;
    }
    raw(x, y, zg + FRICTION_LAYER, a, b, t);
    const v = Math.hypot(o[0], o[1], o[2]);
    const k = Math.min(1, (Math.hypot(t[0], t[1], t[2]) * frictionFactor(h)) / (v || 1));
    o[0] *= k;
    o[1] *= k;
    o[2] *= k;
    return o;
  };
}
function rawSampler(S) {
  const { N, dx, K, zf } = S;
  const NN = N * N;
  const zc = Float64Array.from({ length: K }, (_, k) => (zf[k] + zf[k + 1]) / 2);
  const [A, B] = S.f;
  return (x, y, z, a, b, o) => {
    // x, y in cell indices
    x = clamp(x, 0, N - 1.001);
    y = clamp(y, 0, N - 1.001);
    z = clamp(z, zc[0], zc[K - 1] - 1e-6);
    let lo = 0;
    let hi = K - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (zc[m] <= z) {
        lo = m;
      } else {
        hi = m;
      }
    }
    const i = x | 0;
    const j = y | 0;
    const fx = x - i;
    const fy = y - j;
    const fz = (z - zc[lo]) / (zc[lo + 1] - zc[lo]);
    let u = 0;
    let v = 0;
    let w = 0;
    for (let q = 0; q < 8; q++) {
      const g = (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz);
      if (!g) {
        continue;
      }
      const c = (lo + (q >> 2)) * NN + (j + ((q >> 1) & 1)) * N + i + (q & 1);
      u += g * (a * A.U[c] + b * B.U[c]);
      v += g * (a * A.V[c] + b * B.V[c]);
      w += g * (a * A.W[c] + b * B.W[c]);
    }
    o[0] = u;
    o[1] = v;
    o[2] = w;
    return o;
  };
}
// Weather direction (where the wind comes from, degrees) -> unit vector towards where it goes (east, south)
const windVector = (deg) => [-Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
// Value of the grid Z at (x, y), in cells
function bilinear(Z, N, x, y) {
  x = clamp(x, 0, N - 1.001);
  y = clamp(y, 0, N - 1.001);
  const i = x | 0;
  const j = y | 0;
  const a = x - i;
  const b = y - j;
  const c = j * N + i;
  return (Z[c] * (1 - a) + Z[c + 1] * a) * (1 - b) + (Z[c + N] * (1 - a) + Z[c + N + 1] * a) * b;
}

// Separation sources for a given direction
function turbulenceSources(Z, N, dx, smp, deg) {
  const [a, b] = windVector(deg);
  const r = 60 / dx;
  const n = N * N;
  const lee = new Float32Array(n);
  const edge = new Float32Array(n);
  const Hs = new Float32Array(n);
  const Uq = new Float32Array(n);
  const o = [0, 0, 0];
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      const z = Z[c];
      const up = (z - bilinear(Z, N, i - a * r, j - b * r)) / 60;
      const dn = (bilinear(Z, N, i + a * r, j + b * r) - z) / 60;
      const dl = (bilinear(Z, N, i + a * 1.7 * r, j + b * 1.7 * r) - z) / 102;
      smp(i, j, z + FRICTION_LAYER, a, b, o);
      Uq[c] = Math.hypot(o[0], o[1]);
      // break towards a lee slope steeper than about 11-27°
      lee[c] = smoothstep(0.2, 0.5, -dl) * smoothstep(0.04, 0.25, up - dl);
      edge[c] =
        // windward edge (cliff -> plateau)
        smoothstep(0.45, 1, up) *
        smoothstep(0.4, 0.9, up - Math.max(dn, 0)) *
        smoothstep(0.6, 0.15, -dn > 0 ? 0 : dn);
      if (edge[c] > 0.02) {
        let p = z;
        for (let s = 1; s < 12; s++) {
          const q = bilinear(Z, N, i - (a * s * 20) / dx, j - (b * s * 20) / dx);
          if (p - q < 5) {
            break;
          }
          p = q;
        }
        Hs[c] = z - p;
      }
    }
  }
  const br = 1;
  return {
    lee: Float32Array.from(blur(lee, N, br)),
    edge: Float32Array.from(blur(edge, N, br)),
    Hs: Float32Array.from(blur(Hs, N, br)),
    Uq,
    a,
    b,
  };
}
// Turbulence at point (x, y, z) for a weather wind of 1 m/s: vertical standard deviation and eddy size
function turbulenceAt(Z, N, dx, src, x, y, z, r) {
  const zg = bilinear(Z, N, x, y);
  const h = Math.max(z - zg, 3);
  const { a, b } = src;
  const st = 20 / dx;
  let sm = 0.12 * Math.exp(-h / 600);
  let Lm = clamp(0.8 * h, 5, 120); // mechanical turbulence from the ground
  let sr = 0;
  let Lr = 0;
  let mask = 0;
  for (let m = 0; m < 70; m++) {
    const X = x - a * m * st;
    const Y = y - b * m * st;
    if (X < 0 || Y < 0 || X > N - 1 || Y > N - 1) {
      break;
    }
    const c = Math.round(Y) * N + Math.round(X);
    const d = m * 20;
    const s = bilinear(src.lee, N, X, Y);
    const e = bilinear(src.edge, N, X, Y);
    if (s <= 0.03 && e <= 0.03) {
      continue;
    }
    const zq = bilinear(Z, N, X, Y);
    if (s > 0.03) {
      const H = zq - zg;
      const zs = zq - 0.14 * d;
      const w = 12 + 0.1 * d;
      if (H > 8 || d < 60) {
        let g = z > zs ? Math.exp(-(((z - zs) / w) ** 2)) : 0.7 + 0.3 * Math.exp(-(((z - zs) / w) ** 2));
        const D = zs - zg;
        if (D < 0) {
          g *= Math.exp(D / (0.35 * Math.max(H, 15)));
        }
        const v = 0.15 * s * src.Uq[c] * g;
        if (v > sr) {
          sr = v;
          Lr = clamp(Math.max(D, 0.4 * H), 12, 400);
        }
        if (D > 0 && z < zs + w) {
          mask = Math.max(mask, s * (z < zs ? 1 : 1 - (z - zs) / w));
        }
      }
    }
    if (e > 0.03) {
      const Hq = Math.max(src.Hs[c], 15);
      const len = 1.6 * Hq;
      const t = d / len;
      if (t < 3) {
        const zs = zq + 0.12 * Hq * (t < 1 ? 4 * t * (1 - t) : 0);
        const w = 5 + 0.05 * Hq + 0.05 * d;
        const v =
          0.15 *
          e *
          src.Uq[c] *
          Math.exp(-(((Math.max(z, zs) - zs) / w) ** 2)) *
          (t < 1 ? 1 : Math.exp(1 - t));
        if (v > sr) {
          sr = v;
          Lr = clamp(0.2 * Hq, 8, 60);
        }
        if (t < 1 && z < zs) {
          mask = Math.max(mask, e);
        }
      }
    }
  }
  const e1 = sm * sm;
  const e2 = sr * sr;
  r[0] = Math.sqrt(e1 + e2);
  r[1] = (e1 * Lm + e2 * Lr) / (e1 + e2 || 1);
  r[2] = mask;
  r[3] = sr > sm ? 1 : 0;
  return r;
}

// ===== Unsteady vertical section (2D Navier-Stokes, large eddies) =====
// field(s, z, o), optional: wind of the 3D solution for 1 m/s at 10 m, o = [along the section,
// vertical]. It gives the inlet wind and, cell by cell,
// the air that leaves the section (or enters it) through the sides and the top. Without it, all the air
// must go over the terrain: speeds are far too high.
// z0: ground roughness, m
// mixing length far from the ground, m: 2D eddies do not break up as in 3D, so the eddy viscosity wears
// them out
const MIXING_LENGTH = 15;
// 2D section: incompressible Navier-Stokes, staggered cells, solid cells below the ground
class CrossSection {
  constructor(ground, len, U, G, field = null, z0 = Z0) {
    // ground(s): altitude at abscissa s
    let l = 1e9;
    let h = -1e9;
    for (let s = 0; s <= len; s += 10) {
      const z = ground(s);
      l = Math.min(l, z);
      h = Math.max(h, z);
    }
    // cell size according to the relief
    const dx = Math.max(8, Math.sqrt((len * (h - l + Math.max(420, 1.8 * (h - l)))) / 32000));
    this.dt = dx / 16;
    this.nzv = Math.ceil((h - l + Math.max(240, 0.35 * (h - l))) / dx) + 1;
    this.roughness = z0;
    this.dx = dx;
    const nx = (this.nx = Math.round(len / dx));
    const g = (this.g = new Float64Array(nx + 1));
    let lo = 1e9;
    let hi = -1e9;
    for (let i = 0; i <= nx; i++) {
      g[i] = ground(i * dx);
      lo = Math.min(lo, g[i]);
      hi = Math.max(hi, g[i]);
    }
    // inlet and outlet ramp: avoids sudden slopes at the edges
    this.z0 = lo - dx;
    const nz = (this.nz = Math.ceil((hi - lo + Math.max(420, 1.8 * (hi - lo))) / dx));
    const m = nx + 1;
    const A = (this.ax = new Float32Array(m * nz));
    const B = (this.az = new Float32Array(nx * (nz + 1)));
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i <= nx; i++) {
        A[k * m + i] = clamp((this.z0 + (k + 1) * dx - g[i]) / dx, 0, 1);
      }
    }
    for (let k = 1; k < nz; k++) {
      for (let i = 0; i < nx; i++) {
        const a = Math.min(g[i], g[i + 1]);
        const r = Math.max(Math.abs(g[i] - g[i + 1]), 0.5);
        B[k * nx + i] = clamp((this.z0 + k * dx - a) / r, 0, 1);
      }
    }
    const n = nx * nz;
    this.p = new Float32Array(n);
    this.D = new Float32Array(n);
    this.solid = new Uint8Array(n);
    for (let k = 0, c = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++, c++) {
        const s =
          A[k * m + i] +
          A[k * m + i + 1] +
          B[k * nx + i] +
          B[(k + 1) * nx + i] +
          (i == nx - 1 ? A[k * m + nx] : 0);
        this.D[c] = s > 0.05 ? 1 / s : 0;
        this.solid[c] = s <= 0.05;
      }
    }
    this.u = new Float32Array(m * nz);
    this.w = new Float32Array(nx * (nz + 1));
    this.u1 = this.u.slice();
    this.w1 = this.w.slice();
    this.u2 = this.u.slice();
    this.w2 = this.w.slice();
    this.t = 0;
    this.U = U;
    this.G = G;
    this.gust = true;
    this.seed = 1;
    this.mean = new Float32Array(n);
    this.var = new Float32Array(n);
    this.meanU = new Float32Array(n);
    this.ns = 0;
    // vertical shape of the gust: strong below 200 m, compensated above (no net flow rate)
    const f = (this.shape = new Float32Array(nz));
    const hc = (k) => this.z0 + (k + 0.5) * dx - g[0];
    const top = hc(nz - 1);
    let s = 0;
    let q = 0;
    this.src = null;
    const V = (this.inletWind = new Float32Array(nz));
    for (let k = 0; k < nz; k++) {
      V[k] = logProfile(hc(k));
    }
    if (field) {
      this.leaks(field);
    }
    const f1 = (h, k) => V[k] * smoothstep(380, 150, h);
    const f2 = (h) => smoothstep(250, 0.75 * top, h);
    for (let k = 0; k < nz; k++) {
      const h = hc(k);
      if (h > 0) {
        s += f1(h, k) * A[k * m];
        q += A[k * m] * f2(h);
      }
    }
    for (let k = 0; k < nz; k++) {
      const h = hc(k);
      if (h > 0) {
        f[k] = f1(h, k) - (s / q) * f2(h);
      }
    }
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i <= nx; i++) {
        this.u[k * m + i] = A[k * m + i] > 0 ? U * logProfile(this.z0 + (k + 0.5) * dx - g[i]) : 0;
      }
    }
    this.inflow();
    if (field) {
      for (let c = 0; c < m * nz; c++) {
        this.u[c] = U * this.u3[c];
      }
      for (let c = 0; c < nx * (nz + 1); c++) {
        this.w[c] = U * this.w3[c];
      }
    } else {
      for (let i = 0; i <= nx; i++) {
        let q = 0;
        let t = 0;
        for (let k = 0; k < nz; k++) {
          q += this.u[k * m + i] * A[k * m + i];
          t += this.u[k * m] * A[k * m];
        }
        for (let k = 0; k < nz; k++) {
          this.u[k * m + i] *= t / q;
        }
      }
    }
    this.project(500);
  }
  // Budget of each cell in the 3D field: what does not enter or leave in the plane of the section goes
  // through the sides
  leaks(field) {
    const { nx, nz, ax, az, dx, z0, g, D } = this;
    const m = nx + 1;
    const o = [0, 0];
    const u = (this.u3 = new Float32Array(m * nz));
    const w = (this.w3 = new Float32Array(nx * (nz + 1)));
    const q = (this.src = new Float32Array(nx * nz));
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i <= nx; i++) {
        if (ax[k * m + i] > 0) {
          const b = z0 + k * dx;
          field(i * dx, (Math.max(b, g[i]) + b + dx) / 2, o);
          u[k * m + i] = o[0];
        }
      }
    }
    for (let k = 1; k <= nz; k++) {
      for (let i = 0; i < nx; i++) {
        if (k == nz || az[k * nx + i] > 0) {
          field((i + 0.5) * dx, z0 + k * dx, o);
          w[k * nx + i] = o[1];
        }
      }
    }
    // the top is closed in the section: the air that crosses it is counted here
    for (let k = 0, c = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++, c++) {
        if (D[c]) {
          const x = k * m + i;
          q[c] = ax[x + 1] * u[x + 1] - ax[x] * u[x] + az[c + nx] * w[c + nx] - az[c] * w[c];
        }
      }
    }
    for (let i = 0; i < nx; i++) {
      w[nz * nx + i] = 0;
    }
    for (let k = 0; k < nz; k++) {
      this.inletWind[k] = u[k * m];
    }
  }
  // The gust moves with the wind and stays below 380 m above ground: the leaks grow where it passes
  fluxes() {
    const { nx, nz, src, dx, g, z0 } = this;
    const q = (this.q ??= new Float32Array(nx * nz));
    const R = this.gust && this.U > 0 ? this.G / this.U - 1 : 0;
    const v = 1.3 * Math.max(this.U, 1);
    for (let i = 0; i < nx; i++) {
      const b = R ? R * this.gustAt(this.t - ((i + 0.5) * dx) / v) : 0;
      for (let k = 0; k < nz; k++) {
        const c = k * nx + i;
        q[c] = src[c] * this.U * (b ? 1 + b * smoothstep(380, 150, z0 + (k + 0.5) * dx - g[i]) : 1);
      }
    }
  }
  gustAt(t) {
    // 0..1: irregular "1-cos" gusts, about 40 s apart
    let g = 0;
    for (let q = Math.floor(t / 40) - 1; q <= Math.floor(t / 40); q++) {
      const r = (x) => {
        const s = Math.sin(q * 127.1 + x * 311.7) * 43758.5;
        return s - Math.floor(s);
      };
      const T = 12 + 10 * r(1);
      const d = t - (q * 40 + 14 * r(2));
      if (d > 0 && d < T) {
        g = Math.max(g, ((0.55 + 0.45 * r(3)) * (1 - Math.cos((2 * Math.PI * d) / T))) / 2);
      }
    }
    return g;
  }
  inflow() {
    const m = this.nx + 1;
    const g = this.gust ? this.gustAt(this.t) : 0;
    this.Uin = this.U + (this.G - this.U) * g;
    for (let k = 0; k < this.nz; k++) {
      this.u[k * m] =
        this.ax[k * m] > 0 ? this.U * this.inletWind[k] + (this.G - this.U) * g * this.shape[k] : 0;
    }
  }
  su(F, x, z) {
    const m = this.nx + 1;
    x = clamp(x, 0, this.nx - 0.001);
    z = clamp(z - 0.5, 0, this.nz - 1.001);
    const i = x | 0;
    const k = z | 0;
    const a = x - i;
    const b = z - k;
    const c = k * m + i;
    return (F[c] * (1 - a) + F[c + 1] * a) * (1 - b) + (F[c + m] * (1 - a) + F[c + m + 1] * a) * b;
  }
  sw(F, x, z) {
    const m = this.nx;
    x = clamp(x - 0.5, 0, m - 1.001);
    z = clamp(z, 0, this.nz - 0.001);
    const i = x | 0;
    const k = z | 0;
    const a = x - i;
    const b = z - k;
    const c = k * m + i;
    return (F[c] * (1 - a) + F[c + 1] * a) * (1 - b) + (F[c + m] * (1 - a) + F[c + m + 1] * a) * b;
  }
  advect(dt) {
    // bounded MacCormack scheme
    const { nx, nz, u, w, u1, w1, u2, w2 } = this;
    const m = nx + 1;
    const s = dt / this.dx;
    const run = (F, T, S, sg, W) => {
      const mx = W ? nx : m;
      const mz = W ? nz + 1 : nz;
      const ox = W ? 0.5 : 0;
      const oz = W ? 0 : 0.5;
      for (let k = 0, c = 0; k < mz; k++) {
        for (let i = 0; i < mx; i++, c++) {
          const x = i + ox;
          const z = k + oz;
          const a = this.su(u, x, z);
          const b = this.sw(w, x, z);
          T[c] = S.call(this, F, x - sg * s * a, z - sg * s * b);
        }
      }
    };
    run(u, u1, this.su, 1, 0);
    run(w, w1, this.sw, 1, 1);
    run(u1, u2, this.su, -1, 0);
    run(w1, w2, this.sw, -1, 1);
    const limit = (F, T, B, W) => {
      const mx = W ? nx : m;
      const mz = W ? nz + 1 : nz;
      const ox = W ? 0.5 : 0;
      const oz = W ? 0 : 0.5;
      for (let k = 0, c = 0; k < mz; k++) {
        for (let i = 0; i < mx; i++, c++) {
          const x = i + ox;
          const z = k + oz;
          const a = this.su(u, x, z);
          const b = this.sw(w, x, z);
          const X = clamp((x - s * a - ox) | 0, 0, mx - 2);
          const Y = clamp((z - s * b - oz) | 0, 0, mz - 2);
          const q = Y * mx + X;
          const lo = Math.min(F[q], F[q + 1], F[q + mx], F[q + mx + 1]);
          const hi = Math.max(F[q], F[q + 1], F[q + mx], F[q + mx + 1]);
          B[c] = clamp(T[c] + 0.5 * (F[c] - B[c]), lo, hi);
        }
      }
    };
    limit(u, u1, u2, 0);
    limit(w, w1, w2, 1);
    [this.u, this.u2] = [u2, u];
    [this.w, this.w2] = [w2, w];
  }
  // Eddy viscosity: mixing length limited near the ground. It only damps the departure from the 3D wind
  // (eddies, gusts), which already includes mean friction
  diffuse(dt) {
    const { nx, nz, ax, az, dx, g, z0, U, u3, w3 } = this;
    const u = this.u;
    const w = this.w;
    const m = nx + 1;
    if (u3) {
      for (let c = 0; c < u.length; c++) {
        u[c] -= U * u3[c];
      }
      for (let c = 0; c < w.length; c++) {
        w[c] -= U * w3[c];
      }
    }
    const N = (this.nu ??= new Float32Array(nx * nz));
    const M = (0.2 * dx * dx) / dt;
    const L = (this.lm ??= Float32Array.from({ length: nx * nz }, (_, c) => {
      const h = 0.4 * Math.max(z0 + (((c / nx) | 0) + 0.5) * dx - (g[c % nx] + g[(c % nx) + 1]) / 2, 1);
      return (h / (1 + h / MIXING_LENGTH) / dx) ** 2;
    })); // (l/dx)²
    for (let k = 0, c = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++, c++) {
        if (this.solid[c]) {
          N[c] = 0;
          continue;
        }
        const x = k * m + i;
        const a = k < nz - 1 ? m : 0;
        const b = k && ax[x - m] > 0 && ax[x - m + 1] > 0 ? m : 0;
        const e = i < nx - 1 ? 1 : 0;
        const f = i ? 1 : 0;
        const s =
          (u[x + a] + u[x + a + 1] - u[x - b] - u[x - b + 1]) / (2 * ((a > 0) + (b > 0) || 1)) +
          (w[c + e] + w[c + nx + e] - w[c - f] - w[c + nx - f]) / (2 * (e + f || 1));
        const d = u[x + 1] - u[x];
        N[c] = Math.min(M, L[c] * dx * Math.sqrt(s * s + 4 * d * d));
      }
    }
    const r = dt / (dx * dx);
    const { u1, w1 } = this;
    for (let k = 0; k < nz; k++) {
      for (let i = 1; i < nx; i++) {
        const x = k * m + i;
        if (ax[x] <= 0) {
          u1[x] = 0;
          continue;
        }
        const c = k * nx + i;
        const v = (N[c] + N[c - 1]) / 2;
        let s = u[x - 1] + u[x + 1] - 2 * u[x];
        if (k && ax[x - m] > 0) {
          s += u[x - m] - u[x];
        }
        if (k < nz - 1) {
          s += u[x + m] - u[x];
        }
        u1[x] = u[x] + r * v * s;
      }
    }
    for (let k = 1; k < nz; k++) {
      for (let i = 0; i < nx; i++) {
        const c = k * nx + i;
        if (az[c] <= 0) {
          w1[c] = 0;
          continue;
        }
        const v = (N[c] + N[c - nx]) / 2;
        let s = w[c - nx] + w[c + nx] - 2 * w[c];
        if (i && az[c - 1] > 0) {
          s += w[c - 1] - w[c];
        }
        if (i < nx - 1 && az[c + 1] > 0) {
          s += w[c + 1] - w[c];
        }
        w1[c] = w[c] + r * v * s;
      }
    }
    for (let k = 0; k < nz; k++) {
      u1[k * m] = u[k * m];
      u1[k * m + nx] = u[k * m + nx];
    }
    for (let i = 0; i < nx; i++) {
      w1[i] = w[i];
      w1[nz * nx + i] = w[nz * nx + i];
    }
    if (u3) {
      for (let c = 0; c < u.length; c++) {
        u1[c] += U * u3[c];
      }
      for (let c = 0; c < w.length; c++) {
        w1[c] += U * w3[c];
      }
    }
    [this.u, this.u1] = [u1, u];
    [this.w, this.w1] = [w1, w];
  }
  walls(dt) {
    // ground friction + solid faces
    const { nx, nz, u, w, ax, az, dx } = this;
    const m = nx + 1;
    const R = this.u3;
    const U = this.U;
    const Cd = (0.4 / Math.log((0.5 * dx) / this.roughness + 1)) ** 2;
    // the 3D wind already includes friction: only what exceeds it, or flows against it, is slowed further
    for (let k = 0; k < nz; k++) {
      for (let i = 1; i <= nx; i++) {
        const c = k * m + i;
        if (ax[c] <= 0) {
          u[c] = 0;
          continue;
        }
        const under = k ? ax[c - m] : 0;
        if (ax[c] < 1 || under <= 0) {
          const f = clamp(ax[c], 0.3, 1);
          const v = Math.abs(u[c]);
          const r = R ? U * R[c] : 0;
          const k = u[c] * r > 0 ? Math.max(0, 1 - (r / (v || 1)) ** 2) : 1;
          u[c] /= 1 + (3 * Cd * k * v * dt) / (dx * f);
        }
      }
    }
    // damped outlet
    for (let k = 0; k <= nz; k++) {
      for (let i = 0; i < nx; i++) {
        const c = k * nx + i;
        if (az[c] <= 0) {
          w[c] = 0;
        } else if (i > nx - 20 && !this.u3) {
          w[c] *= 1 - 0.02 * (i - nx + 20);
        }
      }
    }
    // outlet relaxed towards the 3D wind: otherwise, on sloping ground, air is drawn in backwards and
    // the computation blows up
    if (this.u3) {
      for (let i = nx - 20; i <= nx; i++) {
        const a = 0.3 * ((i - nx + 20) / 20) ** 2;
        const U = this.U;
        for (let k = 0; k < nz; k++) {
          const x = k * m + i;
          if (ax[x] > 0) {
            u[x] += a * (U * this.u3[x] - u[x]);
          }
          if (i < nx && az[k * nx + i] > 0) {
            const c = k * nx + i;
            w[c] += a * (U * this.w3[c] - w[c]);
          }
        }
      }
    }
  }
  project(it) {
    const { nx, nz, u, w, ax, az, p, D } = this;
    const m = nx + 1;
    const om = 1.88;
    if (this.src) {
      this.fluxes();
    }
    const Q = this.src ? this.q : null;
    for (let q = 0; q < it; q++) {
      for (let col = 0; col < 2; col++) {
        for (let k = 0; k < nz; k++) {
          for (let i = (k + col) & 1; i < nx; i += 2) {
            const c = k * nx + i;
            if (!D[c]) {
              continue;
            }
            const x = k * m + i;
            let s = -(ax[x + 1] * u[x + 1] - ax[x] * u[x] + az[c + nx] * w[c + nx] - az[c] * w[c]);
            if (Q) {
              s += Q[c];
            }
            if (i) {
              s += ax[x] * p[c - 1];
            }
            if (i < nx - 1) {
              s += ax[x + 1] * p[c + 1];
            }
            if (k) {
              s += az[c] * p[c - nx];
            }
            if (k < nz - 1) {
              s += az[c + nx] * p[c + nx];
            }
            const d = D[c] + 0;
            s *= d; // upwind edge: zero gradient (imposed flux)
            p[c] += om * (s * (i ? 1 : 1 / (1 - ax[x] * d)) - p[c]);
          }
        }
      }
    }
    for (let k = 0; k < nz; k++) {
      for (let i = 1; i <= nx; i++) {
        const x = k * m + i;
        if (ax[x] > 0) {
          u[x] -= i < nx ? p[k * nx + i] - p[k * nx + i - 1] : -2 * p[k * nx + i - 1];
        }
      }
    }
    for (let k = 1; k < nz; k++) {
      for (let i = 0; i < nx; i++) {
        const c = k * nx + i;
        if (az[c] > 0) {
          w[c] -= p[c] - p[c - nx];
        }
      }
    }
  }
  // The time step is split in 2 to 4 when air would cross more than one cell at once: without this, the
  // computation blows up in the mountains
  step(dt = this.dt, it = 24) {
    let v = 0;
    for (const F of [this.u, this.w]) {
      for (let c = 0; c < F.length; c++) {
        const a = Math.abs(F[c]);
        if (a > v) {
          v = a;
        }
      }
    }
    const n = clamp(Math.ceil((v * dt) / this.dx), 1, 4);
    for (let i = 0; i < n; i++) {
      this.substep(dt / n, it);
    }
  }
  substep(dt, it) {
    this.t += dt;
    this.advect(dt);
    this.inflow();
    this.diffuse(dt);
    this.walls(dt);
    this.project(it);
    if (this.t > this.warm) {
      const { nx, nz, u, w, mean, meanU } = this;
      const V = this.var;
      const n = ++this.ns;
      const a = 1 / Math.min(n, 1200);
      for (let c = 0; c < nx * nz; c++) {
        const v = (w[c] + w[c + nx]) / 2;
        const d = v - mean[c];
        mean[c] += a * d;
        V[c] += a * (d * (v - mean[c]) - V[c]);
        const x = c + ((c / nx) | 0);
        meanU[c] += a * ((u[x] + u[x + 1]) / 2 - meanU[c]);
      }
    }
  }
}
CrossSection.prototype.warm = 120;

// ===== Search for favourable slopes, all wind directions =====
const EVAL_HEIGHT = 50; // evaluation height above ground, m
// Yield by direction: vertical velocity (wakes deducted) for 1 m/s of weather wind
// base: field without the lee-pocket correction, from which wakes are computed
function scanDirection(Z, N, dx, smp, q, ext, base = smp) {
  const R = new Float32Array(N * N);
  const src = leeSources(Z, N, dx, base, q * 22.5, ext);
  const o = [0, 0, 0];
  const r = [0, 0, 0, 0, 0];
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      smp(i, j, Z[c] + EVAL_HEIGHT, src.a, src.b, o);
      let w = o[2];
      if (w > 0.08) {
        wakeAt(Z, N, dx, src, i, j, Z[c] + EVAL_HEIGHT, r, 2000);
        w *= 1 - SHELTER_LOSS * r[4];
      }
      R[c] = w;
    }
  }
  return R;
}
// Height and steepness of the slope: steepest line followed down and up as long as it exceeds 12°
function slopeProperties(Z, N, dx) {
  const S = Float32Array.from(blur(Z, N, 1));
  const D = new Float32Array(N * N);
  const P = new Float32Array(N * N);
  const T = Math.tan((12 * Math.PI) / 180);
  const gr = (x, y) => [
    (bilinear(S, N, x + 1, y) - bilinear(S, N, x - 1, y)) / (2 * dx),
    (bilinear(S, N, x, y + 1) - bilinear(S, N, x, y - 1)) / (2 * dx),
  ];
  const go = (x, y, sg) => {
    let len = 0;
    let flat = 0;
    let z = bilinear(S, N, x, y);
    let best = [z, 0];
    for (let n = 0; n < 4000 / dx; n++) {
      const [a, b] = gr(x, y);
      const g = Math.hypot(a, b);
      if (g < 1e-4) {
        break;
      }
      const X = x + (sg * a) / g;
      const Y = y + (sg * b) / g;
      if (X < 1 || Y < 1 || X > N - 2 || Y > N - 2) {
        break;
      }
      const q = bilinear(S, N, X, Y);
      len += dx;
      if (((q - z) * sg) / dx < T) {
        if (++flat * dx >= 60) {
          break;
        }
      } else {
        flat = 0;
        best = [q, len];
      }
      x = X;
      y = Y;
      z = q;
    }
    return best;
  };
  for (let j = 2; j < N - 2; j++) {
    for (let i = 2; i < N - 2; i++) {
      const c = j * N + i;
      const [a, b] = gr(i, j);
      if (Math.hypot(a, b) < T) {
        continue;
      }
      const d = go(i, j, -1);
      const u = go(i, j, 1);
      D[c] = u[0] - d[0];
      P[c] = (Math.atan2(D[c], Math.max(d[1] + u[1], dx)) * 180) / Math.PI;
    }
  }
  return { D, P };
}
// Number of sectors (out of 16) between two directions
const sectorDistance = (a, b) => {
  const d = Math.abs(a - b) % 16;
  return Math.min(d, 16 - d);
};
// Mark out of 100: lift R, height difference D, steepness P
const siteScore = (R, D, P) =>
  50 * clamp(R / 0.5, 0, 1) + 30 * clamp(D / 300, 0, 1) + 20 * clamp((P - 10) / 20, 0, 1);
// Groups neighbouring cells of the same aspect into slopes, from the best score to the worst
function findSites(dirs, sl, N, dx, f) {
  const n = N * N;
  const R = new Float32Array(n);
  const Q = new Int8Array(n);
  const id = new Int16Array(n);
  const m = Math.ceil(60 / dx);
  const candidates = [];
  const nb = [];
  const g = Math.max(1, Math.round(50 / dx));
  // skips gaps of about 50 m
  for (let a = -g; a <= g; a++) {
    for (let b = -g; b <= g; b++) {
      if (a || b) {
        nb.push(a * N + b);
      }
    }
  }
  for (let c = 0; c < n; c++) {
    let b = 0;
    for (let q = 0; q < 16; q++) {
      if (dirs[q][c] > dirs[b][c]) {
        b = q;
      }
    }
    Q[c] = b;
    R[c] = dirs[b][c];
  }
  const ok = (c) => {
    const i = c % N;
    const j = (c / N) | 0;
    return i >= m && j >= m && i < N - m && j < N - m && R[c] >= f.r && sl.D[c] >= f.d && sl.P[c] >= f.p;
  };
  for (let c = 0; c < n; c++) {
    if (ok(c)) {
      candidates.push([siteScore(R[c], sl.D[c], sl.P[c]), c]);
    }
  }
  candidates.sort((a, b) => b[0] - a[0]);
  const out = [];
  for (const [, c0] of candidates) {
    if (id[c0]) {
      continue;
    }
    if (out.length >= (f.max || 15)) {
      break;
    }
    const k = out.length + 1;
    const cells = [c0];
    id[c0] = k;
    for (let h = 0; h < cells.length; h++) {
      const c = cells[h];
      for (const d of nb) {
        const e = c + d;
        if (id[e] > 0 || !ok(e) || sectorDistance(Q[e], Q[c0]) > 2) {
          continue;
        }
        id[e] = k;
        cells.push(e);
      }
    }
    const area = (cells.length * dx * dx) / 1e4;
    if (area < 1.5) {
      for (const c of cells) {
        id[c] = -1;
      }
      continue;
    }
    const pc = (A, p) => {
      const v = cells.map((c) => A[c]).sort((a, b) => a - b);
      return v[Math.min(v.length - 1, Math.floor(p * v.length))];
    };
    const top = cells
      .slice()
      .sort((a, b) => R[b] - R[a])
      .slice(0, Math.max(3, Math.ceil(cells.length / 4)));
    const eff = dirs.map((A) => top.reduce((s, c) => s + A[c], 0) / top.length);
    const q = eff.indexOf(Math.max(...eff));
    const [a, b] = windVector(q * 22.5);
    let lo = 1e9;
    let hi = -1e9;
    for (const c of cells) {
      const t = -b * (c % N) + a * ((c / N) | 0);
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    const D = pc(sl.D, 0.75);
    const P = pc(sl.P, 0.5);
    out.push({
      k,
      c: top[0],
      q,
      eff,
      R: eff[q],
      D,
      P,
      area,
      W: (hi - lo + 1) * dx,
      note: siteScore(eff[q], D, P),
    });
  }
  out.sort((a, b) => b.note - a.note);
  const nk = [0];
  out.forEach((x, i) => {
    nk[x.k] = i + 1;
    x.k = i + 1;
  }); // numbered in the order of the scores
  for (let c = 0; c < n; c++) {
    id[c] = id[c] > 0 ? nk[id[c]] : 0;
  }
  return { sites: out, id, R, Q };
}

// ===== Dangerous lee zones (deliberately cautious criteria) =====
// Wake sources: any break towards a lee slope from about 5°, full probability near 12°
// share of the mean wind lost in full shelter (Velars station, 12 June 2026, partly sheltered by trees;
// consistent with the wind tunnel)
const SHELTER_LOSS = 0.88;
const LEE_SLOPES = [0.08, 0.22]; // lee slopes, tuned on the unsteady section
function leeSources(Z, N, dx, smp, deg, ext) {
  // ext: surrounding terrain {Z, N, dx, smp, ext}, from one grid to the next
  const [a, b] = windVector(deg);
  const n = N * N;
  const s = new Float32Array(n);
  const sm = new Float32Array(n);
  const U = new Float32Array(n);
  const o = [0, 0, 0];
  const r = Math.max(60, 1.5 * dx) / dx;
  const m = r * dx;
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      const z = Z[c];
      const up = (z - bilinear(Z, N, i - a * r, j - b * r)) / m;
      const dn = (bilinear(Z, N, i + a * r, j + b * r) - z) / m;
      const dl = (bilinear(Z, N, i + a * 1.7 * r, j + b * 1.7 * r) - z) / (1.7 * m);
      smp(i, j, z + FRICTION_LAYER, a, b, o);
      U[c] = Math.hypot(o[0], o[1]);
      sm[c] = smoothstep(0.15, 0.4, -dl);
      s[c] = smoothstep(LEE_SLOPES[0], LEE_SLOPES[1], -dl); // rounded ridges included
      const e = smoothstep(0.45, 1, up) * smoothstep(0.4, 0.9, up - Math.max(dn, 0));
      // negative: windward cliff edge
      if (e > s[c] * 1.2) {
        s[c] = -e;
      }
    }
  }
  // upwind edge: terrain already going down at the entrance of the zone, its ridge is out of view
  if (!ext) {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = i - a * r;
        const y = j - b * r;
        if (x < 0 || y < 0 || x > N - 1 || y > N - 1) {
          const c = j * N + i;
          const dl = (bilinear(Z, N, i + a * 1.7 * r, j + b * 1.7 * r) - Z[c]) / (1.7 * m);
          s[c] = Math.max(s[c], smoothstep(LEE_SLOPES[0], LEE_SLOPES[1], -dl));
        }
      }
    }
  }
  const out = ext
    ? { ...leeSources(ext.Z, ext.N, ext.dx, ext.smp, deg, ext.ext), Z: ext.Z, N: ext.N, dx: ext.dx }
    : null;
  let mx = out ? out.mx : 0;
  for (const v of U) {
    if (v > mx) {
      mx = v;
    }
  }
  return { s, sm, U, a, b, mx, out }; // sm: clear separation, which also cuts the mean wind
}
// r = [vertical standard deviation for 1 m/s of weather wind, size m, cause (1 lee, 2 edge), height of
// the upwind relief, shelter 0..1]
// Just behind a ridge (no drop yet), a layer of about fifteen metres is already separated if the ground
// goes down.
// An eddy keeps its strength up to 3 times the relief height downwind of the break, then fades: half at
// 6 times, a fifth at 10 times.
// Beyond 500 m of relief the scale stops growing: the layer of air disturbed by a high ridge is a few
// hundred metres deep.
// Usual order of magnitude for hill wakes, not measured here. r[5]: distance from the break, m; r[6]:
// wind at that place
const wakeFade = (d, H) => {
  const q = d / clamp(H, 15, 500);
  return q < 3 ? 1 : 1 / (1 + Math.pow((q - 3) / 3, 1.5));
};
// m: beyond, breaks are read on the next, wider grid, where eddies have already faded
const FAR_LIMIT = 1500;
// fast: stops searching when nothing upwind can exceed what was found (r[4], the shelter, is then incomplete)
function wakeAt(Z, N, dx, L, x, y, z, r, far, fast) {
  const zg = bilinear(Z, N, x, y);
  const { a, b } = L;
  const sd = Math.max(20, dx);
  const st = sd / dx;
  r[0] = r[1] = r[2] = r[3] = r[4] = r[5] = r[6] = 0;
  const loc = (bilinear(Z, N, x + a * st, y + b * st) - bilinear(Z, N, x - a * st, y - b * st)) / (2 * sd);
  const past = smoothstep(0.02, 0.15, -loc);
  let G = L;
  let step = sd;
  let inn = true;
  for (let d = 0; d <= far; d += step) {
    if (fast && r[0] && 0.17 * L.mx * wakeFade(d, 500) <= r[0]) {
      break;
    }
    const X = x - (a * d) / dx;
    const Y = y - (b * d) / dx;
    let c;
    let s;
    let zq;
    if (inn && (X < 0 || Y < 0 || X > N - 1 || Y > N - 1 || (d > FAR_LIMIT && L.out))) {
      inn = false;
      G = L.out;
      if (G) {
        step = Math.max(sd, G.dx);
      }
    }
    if (inn) {
      c = Math.round(Y) * N + Math.round(X);
      s = L.s[c];
      if (s < 0.05 && s > -0.05) {
        continue;
      }
      zq = bilinear(Z, N, X, Y);
    } else {
      // outside the zone: the search goes on over wider and wider grids
      let p;
      let q;
      while (G) {
        p = ((X - (N - 1) / 2) * dx) / G.dx + (G.N - 1) / 2;
        q = ((Y - (N - 1) / 2) * dx) / G.dx + (G.N - 1) / 2;
        if (p >= 0 && q >= 0 && p <= G.N - 1 && q <= G.N - 1) {
          break;
        }
        G = G.out;
        if (G) {
          step = Math.max(sd, G.dx);
        }
      }
      if (!G) {
        break;
      }
      c = Math.round(q) * G.N + Math.round(p);
      s = G.s[c];
      if (s < 0.05) {
        continue;
      }
      zq = bilinear(G.Z, G.N, p, q);
    }
    let v;
    let l;
    let k;
    let H;
    const uc = inn ? L.U[c] : G.U[c];
    if (s > 0) {
      H = zq - zg;
      if (H < 8 && d > 60) {
        continue;
      }
      const zs = zq - 0.1 * d;
      const w = 15 + 0.12 * d;
      const D = zs - zg;
      let g = z > zs ? Math.exp(-(((z - zs) / w) ** 2)) : 0.8 + 0.2 * Math.exp(-(((z - zs) / w) ** 2));
      if (D < 0) {
        g *= Math.exp(D / (0.6 * Math.max(H, 15)));
      }
      const F = Math.max(smoothstep(15, 50, H), d <= 60 ? past : 0) * wakeFade(d, H);
      v = 0.17 * s * G.U[c] * g * F;
      r[4] = Math.max(
        r[4],
        G.sm[c] *
          F *
          Math.exp(-((Math.max(z - zs, 0) / w) ** 2)) *
          (D < 0 ? Math.exp(D / (0.6 * Math.max(H, 15))) : 1),
      );
      l = clamp(Math.max(D, 0.4 * H), 12, 600);
      k = 1;
    } else {
      H = 20;
      for (let q = 1; q < 12; q++) {
        const p = zq - bilinear(Z, N, X - a * q * st, Y - b * q * st);
        if (p - H < 5 && q > 3) {
          break;
        }
        H = Math.max(H, p);
      }
      const t = d / (1.6 * H);
      if (t > 3) {
        continue;
      }
      const zs = zq + 0.12 * H * (t < 1 ? 4 * t * (1 - t) : 0);
      const w = 6 + 0.06 * H + 0.06 * d;
      v = -0.15 * s * L.U[c] * Math.exp(-((Math.max(z - zs, 0) / w) ** 2)) * (t < 1 ? 1 : Math.exp(1 - t));
      l = clamp(0.2 * H, 8, 80);
      k = 2;
    }
    if (v > r[0]) {
      r[0] = v;
      r[1] = l;
      r[2] = k;
      r[3] = H;
      r[5] = d;
      r[6] = uc;
    }
  }
  return r;
}
// Below about ten km/h on the ridge, eddies are mostly harmless; from 20 they count fully
// (guide values from Marc Boyer, Parapente Mag 162). v: wind on the ridge in km/h. The floor of 0.4 is
// a cautious choice of the author
const lightWindFactor = (v) => 0.4 + 0.6 * smoothstep(12, 20, v);
// ===== Pockets of slow air in the lee of ridges =====
// A mass-consistent flow goes down to the bottom of every hollow. In reality air separates at the ridge
// and passes over a pocket of slow air:
// the next slope lifts less, and the ridge speeds the air up less. The flow is therefore computed over
// a terrain where these pockets are filled.
// Edge of the pocket: it starts from ridges with clear separation (same criterion as the shelter of
// leeSources()) and goes down by 10 %, like the wake of wakeAt().
// The pocket fades with distance by the same law as the eddies: full up to 3 times the relief height,
// half at 6, a fifth at 10.
// No tuning of its own. Checked against the wind tunnel (four cases) and OpenFOAM at Velars.
const POCKET_SLOPE = 0.1;
function fillPockets(G, deg) {
  // terrain filled for one direction. G: {Z, N, dx, ext}, from one grid to the next
  const { Z, N, dx } = G;
  const [a, b] = windVector(deg);
  const r = Math.max(60, 1.5 * dx) / dx;
  const m = 1.7 * r * dx;
  const o = G.ext && { ...G.ext, F: fillPockets(G.ext, deg) };
  const st = 1 / Math.max(Math.abs(a), Math.abs(b));
  const n = N * N;
  const F = Float32Array.from(Z);
  const V = new Float32Array(n);
  const D = new Float32Array(n);
  // V: altitude of the pocket edge above each cell; at the ridge, the lower the less certain the
  // separation. D: distance from that ridge, m
  let de = 0;
  const outside = (x, y) => {
    de = 0;
    if (!o) {
      return -1e4;
    }
    const X = ((x - (N - 1) / 2) * dx) / o.dx + (o.N - 1) / 2;
    const Y = ((y - (N - 1) / 2) * dx) / o.dx + (o.N - 1) / 2;
    if (X < 0 || Y < 0 || X > o.N - 1 || Y > o.N - 1) {
      return -1e4;
    }
    if (bilinear(o.F, o.N, X, Y) < bilinear(o.Z, o.N, X, Y) + 2) {
      return -1e4;
    }
    de = bilinear(o.F.D, o.N, X, Y);
    return bilinear(o.F.V, o.N, X, Y);
  };
  const xd = Math.abs(a) >= Math.abs(b);
  const ia = a > 0;
  const jb = b > 0;
  for (let p = 0; p < N; p++) {
    for (let q = 0; q < N; q++) {
      const u = xd ? p : q;
      const v = xd ? q : p;
      const i = ia ? u : N - 1 - u;
      const j = jb ? v : N - 1 - v;
      const c = j * N + i;
      const x = i - a * st;
      const y = j - b * st;
      let e;
      if (x < 0 || y < 0 || x > N - 1 || y > N - 1) {
        e = outside(x, y);
      } else {
        const i0 = Math.min(x | 0, N - 2);
        const j0 = Math.min(y | 0, N - 2);
        const f = x - i0;
        const g = y - j0;
        const k = j0 * N + i0;
        e = de = 0;
        for (const [p, w] of [
          [k, (1 - f) * (1 - g)],
          [k + 1, f * (1 - g)],
          [k + N, (1 - f) * g],
          [k + N + 1, f * g],
        ]) {
          if (w > 1e-6) {
            e += w * V[p];
            de += w * D[p];
          }
        }
      }
      e -= POCKET_SLOPE * st * dx;
      de += st * dx;
      if (e > Z[c]) {
        F[c] = Z[c] + (e - Z[c]) * wakeFade(de, e + POCKET_SLOPE * de - Z[c]);
      }
      const w = smoothstep(0.15, 0.4, -(bilinear(Z, N, i + a * 1.7 * r, j + b * 1.7 * r) - Z[c]) / m);
      const t = w > 0.05 ? Z[c] - 30 * (1 - w) : Z[c] - 1000;
      if (e > t) {
        V[c] = e;
        D[c] = de;
      } else {
        V[c] = t;
      }
    }
  }
  F.V = V;
  F.D = D;
  return F;
}
// Filled terrains kept by direction, to the nearest degree. background(x, y, a, b): depth of the pocket
// at the point, m; kept(...): share of the vertical air motion kept by the preview
function leePockets(G) {
  const C = new Map();
  const deg = (a, b) => Math.round(((Math.atan2(-a, b) * 180) / Math.PI + 360) % 360) % 360;
  const F = (a, b) => {
    const d = deg(a, b);
    let f = C.get(d);
    if (!f) {
      if (C.size >= 24) {
        C.clear();
      }
      C.set(d, (f = fillPockets(G, d)));
    }
    return f;
  };
  let la = 9;
  let lb = 9;
  let lf = null;
  const speed = (a, b) => {
    if (a !== la || b !== lb) {
      lf = F(a, b);
      la = a;
      lb = b;
    }
    return lf;
  };
  return {
    F: speed,
    background: (x, y, a, b) => Math.max(0, bilinear(speed(a, b), G.N, x, y) - bilinear(G.Z, G.N, x, y)),
    kept: (x, y, a, b) => {
      const f = speed(a, b);
      const z = bilinear(G.Z, G.N, x, y);
      const d = bilinear(f, G.N, x, y) - z;
      return d > 0
        ? Math.exp(
            -d /
              (30 +
                0.1 * Math.max(0, bilinear(f.V, G.N, x, y) + POCKET_SLOPE * bilinear(f.D, G.N, x, y) - z)),
          )
        : 1;
    },
  };
}
// Gives to F the extra functions of the field s (force, part, ridgeDamping)
const withExtras = (F, s) => {
  for (const k of ['force', 'part', 'ridgeDamping']) {
    if (s[k]) {
      F[k] = s[k];
    }
  }
  return F;
};
// Instant preview, for all directions: air rises and sinks less above a thick pocket.
// Scale of 30 m plus a tenth of the upwind relief height: fitted to the full solution at five sites,
// not to measurements
const pocketPreview = (smp, P) =>
  withExtras((x, y, z, a, b, o) => {
    smp(x, y, z, a, b, o);
    o[2] *= P.kept(x, y, a, b);
    return o;
  }, smp);
// Full solution for the direction [a0, b0]: c, field computed over the filled terrain. Inside the
// pocket, the horizontal speed stays that of the base field,
// which the shelter of wakeAt() then reduces; elsewhere, and for vertical motion, it is c. Any other
// direction: preview
function blendPockets(c, base, preview, P, a0, b0) {
  const t = [0, 0, 0];
  return withExtras((x, y, z, a, b, o) => {
    if (a * a0 + b * b0 < 0.99995) {
      return preview(x, y, z, a, b, o);
    }
    c(x, y, z, 1, 0, o);
    const D = P.background(x, y, a, b);
    if (D > 0) {
      const k = smoothstep(0, 40, D);
      base(x, y, z, a, b, t);
      o[0] += k * (t[0] - o[0]);
      o[1] += k * (t[1] - o[1]);
    }
    return o;
  }, base);
}
// Eddies for every cell of rows j0 to j1, for one direction L: [strength, size, cause, relief height,
// distance, wind on the ridge] x number of cells
// h: height above ground, or -altitude. Independent of the wind strength. Run in several workers
function wakeRows(Z, N, dx, L, h, far, j0, j1) {
  const n = (j1 - j0) * N;
  const F = new Float32Array(6 * n);
  const r = [0, 0, 0, 0, 0, 0, 0];
  for (let j = j0, c = 0; j < j1; j++) {
    for (let i = 0; i < N; i++, c++) {
      const z0 = Z[j * N + i];
      const z = h > 0 ? z0 + h : -h;
      if (z < z0 + 5) {
        continue;
      }
      wakeAt(Z, N, dx, L, i, j, z, r, far, true);
      F[c] = r[0];
      F[n + c] = r[1];
      F[2 * n + c] = r[2];
      F[3 * n + c] = r[3];
      F[4 * n + c] = r[5];
      F[5 * n + c] = r[6];
    }
  }
  return F;
}
// Same computation in a volume, for the 3D view: one cell in p, at the heights above ground H. Returns
// [2 x heights x rows x M]:
// strength and wind on the ridge, or share of wind lost in shelter (then zeros) if `shelter` is true
function wakeRows3D(Z, N, dx, L, H, far, p, M, j0, j1, shelter) {
  const K = H.length;
  const n = (j1 - j0) * M;
  const F = new Float32Array(2 * K * n);
  const r = [0, 0, 0, 0, 0, 0, 0];
  for (let j = j0, c = 0; j < j1; j++) {
    for (let i = 0; i < M; i++, c++) {
      const x = i * p;
      const y = j * p;
      const g = Z[y * N + x];
      for (let k = 0; k < K; k++) {
        wakeAt(Z, N, dx, L, x, y, g + H[k], r, far, !shelter);
        F[k * n + c] = shelter ? r[4] : r[0];
        if (!shelter) {
          F[(K + k) * n + c] = r[6];
        }
      }
    }
  }
  return F;
}
const RISK_LEVELS = [0.6, 1.1, 1.8];
const SINK_LEVELS = [2, 3.5, 5]; // thresholds in m/s: standard deviation of the eddies, sinking air
// Number of thresholds of T reached by v
const levelIndex = (v, T) =>
  v < T[0]
    ? v / T[0]
    : v < T[1]
      ? 1 + (v - T[0]) / (T[1] - T[0])
      : v < T[2]
        ? 2 + (v - T[1]) / (T[2] - T[1])
        : Math.min(3.99, 3 + (v - T[2]) / T[2]);
// 1 caution, 2 probable danger, 3 strong danger
const severity = (s, w) => Math.max(levelIndex(s, RISK_LEVELS), levelIndex(Math.max(-w, 0), SINK_LEVELS));

// ---- wind aloft: how much of it reaches the valleys ----
// Air below the ridges is sheltered (relief upwind) or blocked (barrier downwind). The wind aloft only
// gets in
// by friction and mixing, over a depth of the order of U/N (Sheppard's argument: energy of the wind
// against stability of the air).
const STABILITY = { stable: 0.0153, moyen: 0.0123, instable: 0.0091 }; // N, in 1/s, for the three air masses
const penetrationDepth = (v, air) => clamp(v / STABILITY[air], 150, 2500); // v in m/s
// the computed flow is logProfile(300) far from the ground for 1 m/s at 10 m
const ALOFT_FACTOR = 1 / logProfile(300);
// Altitude up to which the air is sheltered, for one wind direction. G: {Z, N, dx, ext}, from one grid
// to the next
function shelterCeiling(G, deg) {
  const { Z, N, dx } = G;
  const n = Math.min(N, Math.max(21, Math.round(((N - 1) * dx) / 100) + 1));
  const q = (N - 1) / (n - 1);
  const T = new Float32Array(n * n);
  const alt = (x, y) => {
    for (let g = G; g; g = g.ext) {
      const X = ((x - (N - 1) / 2) * dx) / g.dx + (g.N - 1) / 2;
      const Y = ((y - (N - 1) / 2) * dx) / g.dx + (g.N - 1) / 2;
      if (X >= 0 && Y >= 0 && X <= g.N - 1 && Y <= g.N - 1) {
        return bilinear(g.Z, g.N, X, Y);
      }
    }
    return null;
  };
  const rays = [-15, 0, 15].map((d) => windVector(deg + d));
  for (let j = 0, c = 0; j < n; j++) {
    for (let i = 0; i < n; i++, c++) {
      const x = i * q;
      const y = j * q;
      const z0 = bilinear(Z, N, x, y);
      let s = 0;
      for (const [a, b] of rays) {
        let m = z0;
        // upwind: the shelter goes down by 100 m per km
        for (let d = 100; d < 14000; d += Math.max(100, d * 0.07)) {
          const z = alt(x - (a * d) / dx, y - (b * d) / dx);
          if (z == null) {
            break;
          }
          m = Math.max(m, z - 0.1 * d);
        }
        // downwind: air blocked at the foot of the barrier
        for (let d = 100; d < 6000; d += Math.max(100, d * 0.07)) {
          const z = alt(x + (a * d) / dx, y + (b * d) / dx);
          if (z == null) {
            break;
          }
          m = Math.max(m, z - 0.25 * d);
        }
        s += m / 3;
      }
      T[c] = s;
    }
  }
  return { T, n, q };
}
// Wraps a wind field. e: penetration depth, m. f.part(x, y, z, a, b): share of the wind aloft that
// reaches the point
function shelterBelowRidges(smp, G, e) {
  const C = new Map();
  const ceiling = (a, b) => {
    const d = (Math.round(((Math.atan2(-a, b) * 180) / Math.PI + 360) * 2) / 2) % 360;
    let t = C.get(d);
    if (!t) {
      if (C.size > 40) {
        C.clear();
      }
      C.set(d, (t = shelterCeiling(G, d)));
    }
    return t;
  };
  const depthBehind = (x, y, z, a, b) => {
    const t = ceiling(a, b);
    return Math.max(0, bilinear(t.T, t.n, x / t.q, y / t.q) - z);
  };
  const pour = (s) => {
    const f = (x, y, z, a, b, o) => {
      s(x, y, z, a, b, o);
      const k = Math.exp(-depthBehind(x, y, z, a, b) / e);
      o[0] *= k;
      o[1] *= k;
      o[2] *= k;
      return o;
    };
    f.part = (x, y, z, a, b) => Math.exp(-depthBehind(x, y, z, a, b) / e);
    f.forField = pour; // same shelter, another wind field
    // eddies at full strength just below the ridges, then damped: tuned on a single observation, Puy
    // Aillaud being flyable in moderate westerly wind
    f.ridgeDamping = (x, y, z, a, b) => Math.exp(-Math.max(0, depthBehind(x, y, z, a, b) - e / 2) / (e / 2));
    return f;
  };
  return pour(smp);
}

// ---- eddies of the breeze ----
// Same method as leeSources() and wakeAt(), but the breeze changes direction from place to place: its
// path is traced back instead
// of a straight line. field(x, y, z, o) gives the breeze in m/s. Nothing is known upwind of the edge of
// the zone.
function breezeLeeSources(Z, N, dx, field) {
  const n = N * N;
  const [A, B, U, s, sm] = [0, 1, 2, 3, 4].map(() => new Float32Array(n));
  const o = [0, 0, 0];
  const r = Math.max(60, 1.5 * dx) / dx;
  const m = r * dx;
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      const z = Z[c];
      field(i, j, z + FRICTION_LAYER, o);
      const v = Math.hypot(o[0], o[1]);
      if (!(v > 0.5)) {
        continue;
      }
      const a = (A[c] = o[0] / v);
      const b = (B[c] = o[1] / v);
      U[c] = v;
      const up = (z - bilinear(Z, N, i - a * r, j - b * r)) / m;
      const dn = (bilinear(Z, N, i + a * r, j + b * r) - z) / m;
      const dl = (bilinear(Z, N, i + a * 1.7 * r, j + b * 1.7 * r) - z) / (1.7 * m);
      sm[c] = smoothstep(0.15, 0.4, -dl);
      s[c] = smoothstep(LEE_SLOPES[0], LEE_SLOPES[1], -dl);
      const e = smoothstep(0.45, 1, up) * smoothstep(0.4, 0.9, up - Math.max(dn, 0));
      if (e > s[c] * 1.2) {
        s[c] = -e;
      }
    }
  }
  return { A, B, U, s, sm };
}
// r = [vertical standard deviation in m/s, size m, cause, height of the upwind relief, shelter 0..1]
function breezeWakeAt(Z, N, dx, L, x, y, z, r, far) {
  r[0] = r[1] = r[2] = r[3] = r[4] = r[5] = r[6] = 0;
  const c0 = clamp(Math.round(y), 0, N - 1) * N + clamp(Math.round(x), 0, N - 1);
  if (!L.U[c0]) {
    return r;
  }
  const zg = bilinear(Z, N, x, y);
  const sd = Math.max(20, dx);
  const st = sd / dx;
  const a0 = L.A[c0];
  const b0 = L.B[c0];
  const past = smoothstep(
    0.02,
    0.15,
    -(bilinear(Z, N, x + a0 * st, y + b0 * st) - bilinear(Z, N, x - a0 * st, y - b0 * st)) / (2 * sd),
  );
  let X = x;
  let Y = y;
  for (let d = 0; d <= far; d += sd) {
    if (X < 0 || Y < 0 || X > N - 1 || Y > N - 1) {
      break;
    }
    const c = Math.round(Y) * N + Math.round(X);
    const u = L.U[c];
    if (!u) {
      break;
    }
    const a = L.A[c];
    const b = L.B[c];
    const s = L.s[c];
    const px = X;
    const py = Y;
    X -= a * st;
    Y -= b * st;
    if (s < 0.05 && s > -0.05) {
      continue;
    }
    const zq = bilinear(Z, N, px, py);
    let v;
    let l;
    let k;
    let H;
    if (s > 0) {
      H = zq - zg;
      if (H < 8 && d > 60) {
        continue;
      }
      const zs = zq - 0.1 * d;
      const w = 15 + 0.12 * d;
      const D = zs - zg;
      const low = D < 0 ? Math.exp(D / (0.6 * Math.max(H, 15))) : 1;
      const e = Math.exp(-(((z - zs) / w) ** 2));
      const F = Math.max(smoothstep(15, 50, H), d <= 60 ? past : 0) * wakeFade(d, H);
      v = 0.17 * s * u * (z > zs ? e : 0.8 + 0.2 * e) * low * F;
      r[4] = Math.max(r[4], L.sm[c] * F * Math.exp(-((Math.max(z - zs, 0) / w) ** 2)) * low);
      l = clamp(Math.max(D, 0.4 * H), 12, 600);
      k = 1;
    } else {
      H = 20;
      for (let q = 1; q < 12; q++) {
        const p = zq - bilinear(Z, N, px - a * q * st, py - b * q * st);
        if (p - H < 5 && q > 3) {
          break;
        }
        H = Math.max(H, p);
      }
      const t = d / (1.6 * H);
      if (t > 3) {
        continue;
      }
      const zs = zq + 0.12 * H * (t < 1 ? 4 * t * (1 - t) : 0);
      const w = 6 + 0.06 * H + 0.06 * d;
      v = -0.15 * s * u * Math.exp(-((Math.max(z - zs, 0) / w) ** 2)) * (t < 1 ? 1 : Math.exp(1 - t));
      l = clamp(0.2 * H, 8, 80);
      k = 2;
    }
    if (v > r[0]) {
      r[0] = v;
      r[1] = l;
      r[2] = k;
      r[3] = H;
      r[5] = d;
      r[6] = u;
    }
  }
  return r;
}

// ---- valley narrowings (Venturi effect) ----
// Section across the wind (a, b) at point (x, y): valley floor and width at 150 and 350 m above it.
// alt(x, y): altitude, in cell indices
function valleySection(alt, dx, x, y, a, b, z) {
  const st = 100 / dx;
  const M = 30;
  const P = new Float32Array(2 * M + 1);
  let m = M;
  for (let t = 0; t <= 2 * M; t++) {
    P[t] = alt(x - b * (t - M) * st, y + a * (t - M) * st);
    if (Math.abs(t - M) <= 10 && P[t] < P[m]) {
      m = t;
    }
  }
  const L = (h) => {
    let l = m;
    let r = m;
    while (l >= 0 && P[l] < h) {
      l--;
    }
    while (r <= 2 * M && P[r] < h) {
      r++;
    }
    return [(r - l - 1) * 100, l >= 0 && r <= 2 * M];
  };
  const zf = P[m];
  const [w1] = L(zf + 150);
  const [w2, c2] = L(zf + 350);
  const [, cz] = z == null ? [0, true] : L(Math.max(z, zf + 10));
  return { zf, w: Math.max(w1, 100), S: Math.max(w1, 100) + Math.max(w2, 100), closed: c2 && cz };
}
// Expected speed-up compared with upwind, over 4 km. As the air is partly free to rise, the square root
// of the ratio
// of the sections is used, capped at 2: order of magnitude, not verified. direction(x, y, o): local
// wind direction. Returns null where the valley does not narrow
function valleyNarrowing(alt, dx, x, y, z, a, b, direction) {
  const here = valleySection(alt, dx, x, y, a, b, z);
  if (!here.closed || z - here.zf > 600) {
    return null;
  }
  let X = x;
  let Y = y;
  let A = a;
  let B = b;
  let S = here.S;
  let mx = null;
  const o = [0, 0];
  const p = 500 / dx;
  for (let k = 1; k <= 8; k++) {
    X -= A * p;
    Y -= B * p;
    if (direction(X, Y, o)) {
      A = o[0];
      B = o[1];
    }
    const c = valleySection(alt, dx, X, Y, A, B);
    if (c.zf - here.zf > 300) {
      break;
    }
    if (c.S > S * 1.02) {
      S = c.S;
      mx = { x: X, y: Y, zf: c.zf, w: c.w };
    }
  }
  const q = S / here.S;
  return mx && q >= 1.5 ? { f: Math.min(2, Math.sqrt(q)), w: here.w, zf: here.zf, upstream: mx } : null;
}
// Compiled form of tools/sweep.c (WebAssembly, base64). Generated content: do not edit by hand
const SWEEP_WASM =
  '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BCAmQQJ0aiEtICggJWoiKEECdCEVIBkhLiAWIS8gGyEwIBghMSAEITIgBSEzIAYhNCAHITUgCCE2IAkhNyAKITggCyE5A0AgMiAVaiI6IDr9AAAAIBD95gEgMyAVav0AAAD95AEgFyAVav0AAAAgNCAVav0AAAD95gH95AEgLSAVav0AAAAgNSAVav0AAAD95gH95AEgLiAVav0AAAAgNiAVav0AAAD95gH95AEgLyAVav0AAAAgNyAVav0AAAD95gH95AEgMCAVav0AAAAgOCAVav0AAAD95gH95AEgMSAVav0AAAAgOSAVav0AAAD95gH95AH9CwAAIBdBEGohFyAtQRBqIS0gLkEQaiEuIC9BEGohLyAwQRBqITAgMUEQaiExIDJBEGohMiAzQRBqITMgNEEQaiE0IDVBEGohNSA2QRBqITYgN0EQaiE3IDhBEGohOCA5QRBqITkgKEEIaiE6IChBBGoiKiEoIDogLEwNAAsLAkAgKiAsTg0AAkACQCAsICprIjtBCE8NACAqITkMAQsCQCAEICpBAnQiFWoiFyATICsgIyApamoiKCAnakECdGpJIAQgJyAqakECdGogEyAoQQJ0Ii5qIi1JcUUNACAqITkMAQsCQCAXIBMgKCAmakECdGpJIAQgJiAqakECdGogLUlxRQ0AICohOQwBCwJAIBcgGiAuakkgGSAVaiAtSXFFDQAgKiE5DAELAkAgFyATICsgIiApampBAnRqSSAWIBVqIC1JcUUNACAqITkMAQsCQCAXIBwgLmpJIBsgFWogLUlxRQ0AICohOQwBCwJAIBcgEyArICEgKWpqQQJ0akkgGCAVaiAtSXFFDQAgKiE5DAELIAQgJ0ECdGohFyAEICZBAnRqIS0gKiA7QXxxIilqITkgKyAlaiAqa0F8cSE6IAshKCAbIS4gCiEvIAkhMCAZITEgCCEyIAchMyAGITQgFiE1IBghNiAEITcgBSE4A0AgNyAVaiIqICr9AAIAIBD95gEgOCAVav0AAgD95AEgFyAVav0AAgAgNCAVav0AAgD95gH95AEgLSAVav0AAgAgMyAVav0AAgD95gH95AEgMSAVav0AAgAgMiAVav0AAgD95gH95AEgNSAVav0AAgAgMCAVav0AAgD95gH95AEgLiAVav0AAgAgLyAVav0AAgD95gH95AEgNiAVav0AAgAgKCAVav0AAgD95gH95AH9CwIAIChBEGohKCAuQRBqIS4gL0EQaiEvIDBBEGohMCAxQRBqITEgMkEQaiEyIDNBEGohMyA0QRBqITQgF0EQaiEXIC1BEGohLSA1QRBqITUgNkEQaiE2IDdBEGohNyA4QRBqITggOkF8aiI6DQALIDsgKUYNAQsgOUECdCEVIAQgJ0ECdGohLSAEICZBAnRqISggBSEXIBYhLiAYIS8gBCEwIAYhMSAHITIgCCEzIBkhNCAJITUgCiE2IBshNyALITgDQCAwIBVqIjogOioCACADlCAXIBVqKgIAkiAtIBVqKgIAIDEgFWoqAgCUkiAoIBVqKgIAIDIgFWoqAgCUkiA0IBVqKgIAIDMgFWoqAgCUkiAuIBVqKgIAIDUgFWoqAgCUkiA3IBVqKgIAIDYgFWoqAgCUkiAvIBVqKgIAIDggFWoqAgCUkjgCACAXQQRqIRcgLUEEaiEtIChBBGohKCAuQQRqIS4gL0EEaiEvIDBBBGohMCAxQQRqITEgMkEEaiEyIDNBBGohMyA0QQRqITQgNUEEaiE1IDZBBGohNiA3QQRqITcgOEEEaiE4IDlBAWoiOSAsSA0ACwsgJSAAaiElICRBAWoiJCAARw0ACyAeIBFqIR4gH0EBaiIfIAFHDQALQQAhHkEAIR8DQCAfIBFsISAgH0EBaiEfIBIgIGohISAUICBqISIgIEF/aiEjIB4hJUEAISQDQCANIAwgHyAkakEBcSIVGyEmIA8gDiAVGyEnAkBBACAVayAMcSIoICQgAGwiKSAgaiIXaiIqQQRqIAAgDCAVGyIrIBdqIixKDQAgBCAnQQJ0aiEXIAQgJkECdGohLSAoICVqIihBAnQhFSAZIS4gFiEvIBshMCAYITEgBCEyIAUhMyAGITQgByE1IAghNiAJITcgCiE4IAshOQNAIDIgFWoiOiA6/QAAACAQ/eYBIDMgFWr9AAAA/eQBIBcgFWr9AAAAIDQgFWr9AAAA/eYB/eQBIC0gFWr9AAAAIDUgFWr9AAAA/eYB/eQBIC4gFWr9AAAAIDYgFWr9AAAA/eYB/eQBIC8gFWr9AAAAIDcgFWr9AAAA/eYB/eQBIDAgFWr9AAAAIDggFWr9AAAA/eYB/eQBIDEgFWr9AAAAIDkgFWr9AAAA/eYB/eQB/QsAACAXQRBqIRcgLUEQaiEtIC5BEGohLiAvQRBqIS8gMEEQaiEwIDFBEGohMSAyQRBqITIgM0EQaiEzIDRBEGohNCA1QRBqITUgNkEQaiE2IDdBEGohNyA4QRBqITggOUEQaiE5IChBCGohOiAoQQRqIiohKCA6ICxMDQALCwJAICogLE4NAAJAAkAgLCAqayI7QQhPDQAgKiE5DAELAkAgBCAqQQJ0IhVqIhcgEyArICMgKWpqIiggJ2pBAnRqSSAEICcgKmpBAnRqIBMgKEECdCIuaiItSXFFDQAgKiE5DAELAkAgFyATICggJmpBAnRqSSAEICYgKmpBAnRqIC1JcUUNACAqITkMAQsCQCAXIBogLmpJIBkgFWogLUlxRQ0AICohOQwBCwJAIBcgEyArICIgKWpqQQJ0akkgFiAVaiAtSXFFDQAgKiE5DAELAkAgFyAcIC5qSSAbIBVqIC1JcUUNACAqITkMAQsCQCAXIBMgKyAhIClqakECdGpJIBggFWogLUlxRQ0AICohOQwBCyAEICdBAnRqIRcgBCAmQQJ0aiEtICogO0F8cSIpaiE5ICsgJWogKmtBfHEhOiALISggGyEuIAohLyAJITAgGSExIAghMiAHITMgBiE0IBYhNSAYITYgBCE3IAUhOANAIDcgFWoiKiAq/QACACAQ/eYBIDggFWr9AAIA/eQBIBcgFWr9AAIAIDQgFWr9AAIA/eYB/eQBIC0gFWr9AAIAIDMgFWr9AAIA/eYB/eQBIDEgFWr9AAIAIDIgFWr9AAIA/eYB/eQBIDUgFWr9AAIAIDAgFWr9AAIA/eYB/eQBIC4gFWr9AAIAIC8gFWr9AAIA/eYB/eQBIDYgFWr9AAIAICggFWr9AAIA/eYB/eQB/QsCACAoQRBqISggLkEQaiEuIC9BEGohLyAwQRBqITAgMUEQaiExIDJBEGohMiAzQRBqITMgNEEQaiE0IBdBEGohFyAtQRBqIS0gNUEQaiE1IDZBEGohNiA3QRBqITcgOEEQaiE4IDpBfGoiOg0ACyA7IClGDQELIDlBAnQhFSAEICdBAnRqIRcgBCAmQQJ0aiEtIAUhKCAWIS4gGCEvIAQhMCAGITEgByEyIAghMyAZITQgCSE1IAohNiAbITcgCyE4A0AgMCAVaiI6IDoqAgAgA5QgKCAVaioCAJIgFyAVaioCACAxIBVqKgIAlJIgLSAVaioCACAyIBVqKgIAlJIgNCAVaioCACAzIBVqKgIAlJIgLiAVaioCACA1IBVqKgIAlJIgNyAVaioCACA2IBVqKgIAlJIgLyAVaioCACA4IBVqKgIAlJI4AgAgKEEEaiEoIBdBBGohFyAtQQRqIS0gLkEEaiEuIC9BBGohLyAwQQRqITAgMUEEaiExIDJBBGohMiAzQQRqITMgNEEEaiE0IDVBBGohNSA2QQRqITYgN0EEaiE3IDhBBGohOCA5QQFqIjkgLEgNAAsLICUgAGohJSAkQQFqIiQgAEcNAAsgHiARaiEeIB8gAUcNAAsgHUEBaiIdIAJHDQALCwsAQQRuYW1lAAsKc3dlZXAud2FzbQEZAwAHcHJlcGFyZQEGZmluaXNoAgVzd2VlcAcSAQAPX19zdGFja19wb2ludGVyADgJcHJvZHVjZXJzAQxwcm9jZXNzZWQtYnkBDFVidW50dSBjbGFuZxExOC4xLjMgKDF1YnVudHUxKQA1D3RhcmdldF9mZWF0dXJlcwMrD211dGFibGUtZ2xvYmFscysIc2lnbi1leHQrB3NpbWQxMjg=';
