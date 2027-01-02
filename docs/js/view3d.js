// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// 3D view of hazard volumes: surfaces of equal value and WebGL 2 display. No text and no aerology here:
// see app/volumes3d.js.

// Surface where the value V crosses the threshold s, by cutting the cells into tetrahedra.
// V: M x M x K values (i, then j, then level k); pos(i, j, k, out) gives the position in metres (east,
// altitude, south).
// The grid is surrounded by zero values placed at the same spot: volumes cut by an edge stay closed,
// except at the ground.
// Returns triangles: 3 vertices of 6 numbers (position, normal)
function isoSurface(V, M, K, s, pos) {
  const m = M + 2;
  const kk = K + 1;
  const n = m * m * kk;
  const A = new Float32Array(n);
  const P = new Float32Array(3 * n);
  const q = [0, 0, 0];
  const c1 = (v, a) => (v < 0 ? 0 : v > a ? a : v);
  for (let k = 0, c = 0; k < kk; k++) {
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++, c++) {
        const a = c1(i - 1, M - 1);
        const b = c1(j - 1, M - 1);
        const e = c1(k, K - 1);
        A[c] = i && j && i <= M && j <= M && k < K ? V[(e * M + b) * M + a] || 0 : 0;
        pos(a, b, e, q);
        P[3 * c] = q[0];
        P[3 * c + 1] = q[1];
        P[3 * c + 2] = q[2];
      }
    }
  }
  // gradient at the nodes, for smooth normals
  const G = new Float32Array(3 * n);
  const d = [1, m, m * m];
  const at = (i, j, k) => (k * m + j) * m + i;
  const grad = (c) => {
    if (G[3 * c] || G[3 * c + 1] || G[3 * c + 2]) {
      return;
    }
    const i = c % m;
    const j = ((c / m) | 0) % m;
    const k = (c / (m * m)) | 0;
    const o = [i, j, k];
    const mx = [m - 1, m - 1, kk - 1];
    const g = [0, 0, 0];
    const h = [0, 0, 0];
    const a = c - (i ? 1 : 0);
    const b = c + (i < mx[0] ? 1 : 0);
    const u = c - (j ? m : 0);
    const v = c + (j < mx[1] ? m : 0);
    const e = c - (k ? m * m : 0);
    const f = c + (k < mx[2] ? m * m : 0);
    const L = (x, y, t) => Math.max(Math.abs(P[3 * y + t] - P[3 * x + t]), 1);
    const gy = (A[f] - A[e]) / L(e, f, 1);
    g[1] = gy;
    g[0] = (A[b] - A[a]) / L(a, b, 0) - (gy * (P[3 * b + 1] - P[3 * a + 1])) / L(a, b, 0);
    g[2] = (A[v] - A[u]) / L(u, v, 2) - (gy * (P[3 * v + 1] - P[3 * u + 1])) / L(u, v, 2);
    const l = Math.hypot(...g) || 1;
    for (let t = 0; t < 3; t++) {
      G[3 * c + t] = -g[t] / l;
    }
    if (!g[0] && !g[1] && !g[2]) {
      G[3 * c + 1] = 1;
    }
  };
  let R = new Float32Array(1 << 16);
  let r = 0;
  const pt = (a, b) => {
    const t = (s - A[a]) / (A[b] - A[a]);
    grad(a);
    grad(b);
    for (const W of [P, G]) {
      for (let e = 0; e < 3; e++) {
        R[r++] = W[3 * a + e] + (W[3 * b + e] - W[3 * a + e]) * t;
      }
    }
  };
  const tri = (a, b, c, d, e, f) => {
    if (r + 18 > R.length) {
      const N = new Float32Array(R.length * 2);
      N.set(R);
      R = N;
    }
    pt(a, b);
    pt(c, d);
    pt(e, f);
  };
  const T = [
    [0, 1, 3, 7],
    [0, 3, 2, 7],
    [0, 2, 6, 7],
    [0, 6, 4, 7],
    [0, 4, 5, 7],
    [0, 5, 1, 7],
  ];
  const C = new Int32Array(8);
  for (let k = 0; k < kk - 1; k++) {
    for (let j = 0; j < m - 1; j++) {
      for (let i = 0; i < m - 1; i++) {
        const c = at(i, j, k);
        let up = 0;
        for (let e = 0; e < 8; e++) {
          C[e] = c + (e & 1 ? d[0] : 0) + (e & 2 ? d[1] : 0) + (e & 4 ? d[2] : 0);
          if (A[C[e]] >= s) {
            up++;
          }
        }
        if (!up || up == 8) {
          continue;
        }
        for (const t of T) {
          const I = [];
          const O = [];
          for (const e of t) {
            (A[C[e]] >= s ? I : O).push(C[e]);
          }
          if (I.length == 1) {
            tri(I[0], O[0], I[0], O[1], I[0], O[2]);
          } else if (I.length == 3) {
            tri(O[0], I[0], O[0], I[1], O[0], I[2]);
          } else if (I.length == 2) {
            tri(I[0], O[0], I[0], O[1], I[1], O[0]);
            tri(I[1], O[0], I[0], O[1], I[1], O[1]);
          }
        }
      }
    }
  }
  return R.slice(0, r);
}

// ---- programs of the graphics card (GLSL) ----
// Terrain and volumes. p: position (east, altitude, south, in m), n: normal, ex: vertical exaggeration,
// R: half width of the zone
const SOLID_VERTEX = `
in vec3 p;
in vec3 n;
uniform mat4 m;
uniform float ex, R;
out vec3 P, Nn;
out vec2 t;
void main() {
  P = p;
  Nn = vec3(n.x, n.y / ex, n.z);
  t = p.xz / (2. * R) + .5;
  gl_Position = m * vec4(p.x, p.y * ex, p.z, 1.);
}`;
// Terrain: map or photo T, weighted by img; the sides (vertical normal component of zero) are brown
const GROUND_FRAGMENT = `
in vec3 P, Nn;
in vec2 t;
uniform sampler2D T;
uniform float img;
out vec4 c;
void main() {
  vec3 n = normalize(Nn);
  float l = .62 + .45 * max(dot(n, normalize(vec3(-.5, .8, -.45))), 0.);
  if (Nn.y == 0.) {
    c = vec4(vec3(.42, .38, .34) * l, 1.);
    return;
  }
  c = vec4(mix(vec3(.72, .74, .68), texture(T, t).rgb, img) * l, 1.);
}`;
// Volumes: colour col, opacity a, more opaque where the surface is seen edge-on; cut: altitude of the cut
const VOLUME_FRAGMENT = `
in vec3 P, Nn;
in vec2 t;
uniform vec3 col, eye;
uniform float a, cut, ex;
out vec4 c;
void main() {
  if (P.y > cut) discard;
  vec3 n = normalize(Nn), v = normalize(eye - vec3(P.x, P.y * ex, P.z));
  float l = .72 + .33 * abs(dot(n, normalize(vec3(-.5, .8, -.45)))), f = 1. - abs(dot(n, v));
  c = vec4(col * l, min(1., a + .4 * f * f));
}`;
// Air streaks. p, n: both ends, e: colour value and opacity, l: width, E: size of the canvas in pixels
const STREAK_VERTEX = `
in vec3 p, n;
in vec2 e;
uniform mat4 m;
uniform float ex, l;
uniform vec2 E;
out vec2 v;
void main() {
  vec4 A = m * vec4(p.x, p.y * ex, p.z, 1.), B = m * vec4(n.x, n.y * ex, n.z, 1.);
  v = e;
  if (A.w <= 0. || B.w <= 0.) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  vec2 d = (B.xy / B.w - A.xy / A.w) * E;
  d /= max(length(d), 1e-3);
  vec4 q = gl_VertexID < 2 ? A : B;
  q.xy += vec2(-d.y, d.x) * l / E * (gl_VertexID % 2 == 0 ? 1. : -1.) * q.w;
  q.z -= 2e-4 * q.w;
  gl_Position = q;
}`;
// Streaks: red for rising air, blue for sinking air
const STREAK_FRAGMENT = `
in vec2 v;
uniform vec3 neutral;
out vec4 c;
void main() {
  c = vec4(mix(neutral, v.x > 0. ? vec3(.84, .12, .08) : vec3(.08, .30, .80),
      min(abs(v.x), 1.)), v.y);
}`;

// Display. cv: WebGL canvas; ov: 2D canvas laid over it for the point, the wind and the markers;
// drawOverlay(g, project, D) draws there
function createView3D(cv, ov, drawOverlay) {
  const gl = cv.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) {
    return null;
  }
  const prog = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const h = gl.createShader(t);
      gl.shaderSource(h, '#version 300 es\nprecision highp float;' + s);
      gl.compileShader(h);
      gl.attachShader(p, h);
    }
    gl.bindAttribLocation(p, 0, 'p');
    gl.bindAttribLocation(p, 1, 'n');
    gl.linkProgram(p);
    const u = {};
    return { p, u: (k) => (u[k] ??= gl.getUniformLocation(p, k)) };
  };
  const ground = prog(SOLID_VERTEX, GROUND_FRAGMENT);
  const vol = prog(SOLID_VERTEX, VOLUME_FRAGMENT);
  // air streaks: segments of constant width on screen, coloured by vertical velocity
  let streakProgram = null;
  let nf = 0;
  const trace = () => {
    if (streakProgram) {
      return streakProgram;
    }
    const P = prog(STREAK_VERTEX, STREAK_FRAGMENT);
    const va = gl.createVertexArray();
    const b = gl.createBuffer();
    gl.bindVertexArray(va);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    for (const [k, t, o] of [
      [0, 3, 0],
      [1, 3, 12],
      [gl.getAttribLocation(P.p, 'e'), 2, 24],
    ]) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, t, gl.FLOAT, false, 32, o);
      gl.vertexAttribDivisor(k, 1);
    }
    gl.bindVertexArray(null);
    return (streakProgram = { P, va, b });
  };
  const createBuffer = (D, I) => {
    const va = gl.createVertexArray();
    const b = gl.createBuffer();
    const e = I && gl.createBuffer();
    gl.bindVertexArray(va);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW);
    for (const k of [0, 1]) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 24, 12 * k);
    }
    if (e) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return { va, b, e, n: I ? I.length : D.length / 6 };
  };
  const release = (t) => {
    if (t) {
      gl.deleteVertexArray(t.va);
      gl.deleteBuffer(t.b);
      if (t.e) {
        gl.deleteBuffer(t.e);
      }
    }
  };
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([200, 200, 200, 255]),
  );
  let ground3D = null;
  let Zt;
  let Nt;
  let dt;
  let R = 1;
  let vols = [];
  let img = 0;
  let raf = 0;
  let mat = null;
  let eye = [0, 0, 0];
  let lo = 0;
  let hi = 1;
  const cam = { yaw: 0.5, pitch: 0.6, d: 3, x: 0, z: 0 };
  const V = { cam, ex: 1, cut: 1e9 };
  const high = (x, z) => {
    const i = Math.min(Math.max((x + R) / dt, 0), Nt - 1.001);
    const j = Math.min(Math.max((z + R) / dt, 0), Nt - 1.001);
    const a = i | 0;
    const b = j | 0;
    const u = i - a;
    const v = j - b;
    const c = b * Nt + a;
    return (Zt[c] * (1 - u) + Zt[c + 1] * u) * (1 - v) + (Zt[c + Nt] * (1 - u) + Zt[c + Nt + 1] * u) * v;
  };
  V.resetView = () => {
    cam.pitch = 0.62;
    cam.d = 3.1;
    cam.x = cam.z = 0;
    V.render();
  };
  V.setTerrain = (Z, N, dx) => {
    // ground surface and sides of the block
    Zt = Z;
    Nt = N;
    dt = dx;
    R = ((N - 1) * dx) / 2;
    lo = 1e9;
    hi = -1e9;
    for (const z of Z) {
      if (z < lo) {
        lo = z;
      }
      if (z > hi) {
        hi = z;
      }
    }
    const D = new Float32Array((N * N + 8 * N) * 6);
    const I = new Uint32Array((N - 1) * (N - 1) * 6 + 4 * (N - 1) * 6);
    const low = lo - 0.04 * R;
    let c = 0;
    let e = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = Math.max(i - 1, 0);
        const b = Math.min(i + 1, N - 1);
        const u = Math.max(j - 1, 0);
        const v = Math.min(j + 1, N - 1);
        D.set(
          [
            i * dx - R,
            Z[j * N + i],
            j * dx - R,
            -(Z[j * N + b] - Z[j * N + a]) / ((b - a) * dx),
            1,
            -(Z[v * N + i] - Z[u * N + i]) / ((v - u) * dx),
          ],
          c,
        );
        c += 6;
      }
    }
    for (let j = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i;
        I.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], e);
        e += 6;
      }
    }
    for (const [f, x, z] of [
      [(i) => [i, 0], 0, -1],
      [(i) => [i, N - 1], 0, 1],
      [(i) => [0, i], -1, 0],
      [(i) => [N - 1, i], 1, 0],
    ]) {
      const s = c / 6;
      for (let q = 0; q < N; q++) {
        const [i, j] = f(q);
        for (const y of [Z[j * N + i], low]) {
          D.set([i * dx - R, y, j * dx - R, x, 0, z], c);
          c += 6;
        }
      }
      for (let q = 0; q < N - 1; q++) {
        const a = s + 2 * q;
        I.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], e);
        e += 6;
      }
    }
    release(ground3D);
    ground3D = createBuffer(D, I);
  };
  V.image = (im) => {
    img = 0;
    if (im) {
      const k = document.createElement('canvas');
      k.width = k.height = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      k.getContext('2d').drawImage(im, 0, 0, k.width, k.height);
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, k);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
          gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
        }
        const x = gl.getExtension('EXT_texture_filter_anisotropic');
        if (x) {
          gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        }
        img = 1;
      } catch {}
    }
    V.render();
  };
  // from the most dangerous (inside) to the least dangerous
  V.setVolumes = (L) => {
    for (const v of vols) {
      release(v.t);
    }
    vols = L.map((v) => ({ ...v, t: createBuffer(v.D) }));
    V.render();
  };
  V.emptyVolumes = () => !vols.length;
  V.setVisible = (f) => {
    for (const v of vols) {
      v.visible = f(v);
    }
    V.render();
  };
  // S: 8 numbers per segment (start, end, hue from -1 to 1, opacity), n segments
  V.setStreaks = (S, n) => {
    nf = n;
    if (n) {
      const f = trace();
      gl.bindBuffer(gl.ARRAY_BUFFER, f.b);
      gl.bufferData(gl.ARRAY_BUFFER, S, gl.DYNAMIC_DRAW);
    }
    V.render();
  };
  V.neutralColor = [0.1, 0.14, 0.2];
  const center = () => [
    cam.x * R,
    V.ex * (Zt ? high(cam.x * R, cam.z * R) * 0.5 + (lo + hi) * 0.25 : 0),
    cam.z * R,
  ];
  const base = () => {
    const s = Math.sin(cam.yaw);
    const c = Math.cos(cam.yaw);
    const p = Math.sin(cam.pitch);
    const q = Math.cos(cam.pitch);
    return { b: [s * q, p, c * q], r: [c, 0, -s], u: [-s * p, q, -c * p] };
  };
  const F = 1 / Math.tan(0.33);
  const matrix = () => {
    const C = center();
    const { b, r, u } = base();
    const d = cam.d * R;
    eye = [0, 1, 2].map((i) => C[i] + b[i] * d);
    const n = Math.max(0.02 * d, 5);
    const f = d + 6 * R;
    const dot = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    const A = (f + n) / (n - f);
    const B = (2 * f * n) / (n - f);
    const as = cv.width / cv.height;
    mat = new Float32Array(16);
    for (let i = 0; i < 3; i++) {
      mat[4 * i] = (F / as) * r[i];
      mat[4 * i + 1] = F * u[i];
      mat[4 * i + 2] = A * b[i];
      mat[4 * i + 3] = -b[i];
    }
    mat[12] = (F / as) * dot(r);
    mat[13] = F * dot(u);
    mat[14] = A * dot(b) + B;
    mat[15] = -dot(b);
  };
  // point (east, altitude, south, in m from the centre) to pixels; null behind the eye
  V.project = (x, y, z) => {
    y *= V.ex;
    const h = (i) => mat[i] * x + mat[4 + i] * y + mat[8 + i] * z + mat[12 + i];
    const w = h(3);
    return w > 0 ? [((h(0) / w + 1) / 2) * ov.width, ((1 - h(1) / w) / 2) * ov.height] : null;
  };
  // ground position under a point of the screen (0 to 1): [column, row] or null
  V.pick = (px, py) => {
    if (!mat || !Zt) {
      return null;
    }
    const { b, r, u } = base();
    const a = (((2 * px - 1) / F) * cv.width) / cv.height;
    const h = (1 - 2 * py) / F;
    const d = [0, 1, 2].map((i) => r[i] * a + u[i] * h - b[i]);
    const l = Math.hypot(...d);
    const s = (dt * 0.5) / l;
    const O = eye;
    for (let t = 0, n = 0; n < 60000; n++, t += s) {
      const x = O[0] + d[0] * t;
      const z = O[2] + d[2] * t;
      const y = (O[1] + d[1] * t) / V.ex;
      if (y < lo - R) {
        return null;
      }
      if (Math.abs(x) > R || Math.abs(z) > R) {
        if (t * l > (cam.d + 4) * R) {
          return null;
        }
        continue;
      }
      if (y <= high(x, z)) {
        return [(x + R) / dt, (z + R) / dt];
      }
    }
    return null;
  };
  const releaseDrag = () => {
    raf = 0;
    const D = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(cv.clientWidth * D);
    const h = Math.round(cv.clientHeight * D);
    if (!w || !ground3D) {
      return;
    }
    for (const c of [cv, ov]) {
      if (c.width != w || c.height != h) {
        c.width = w;
        c.height = h;
      }
    }
    matrix();
    gl.viewport(0, 0, w, h);
    const f =
      (matchMedia('(prefers-color-scheme:dark)').matches &&
        document.documentElement.dataset.theme != 'light') ||
      document.documentElement.dataset.theme == 'dark';
    gl.clearColor(...(f ? [0.1, 0.14, 0.18] : [0.86, 0.91, 0.95]), 1);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    const pose = (P) => {
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u('m'), false, mat);
      gl.uniform1f(P.u('ex'), V.ex);
      gl.uniform1f(P.u('R'), R);
    };
    pose(ground);
    gl.uniform1f(ground.u('img'), img);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindVertexArray(ground3D.va);
    gl.drawElements(gl.TRIANGLES, ground3D.n, gl.UNSIGNED_INT, 0);
    if (nf) {
      pose(streakProgram.P);
      gl.uniform2f(streakProgram.P.u('E'), w, h);
      gl.uniform1f(streakProgram.P.u('l'), 1.5 * D);
      gl.uniform3fv(streakProgram.P.u('neutral'), V.neutralColor);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(streakProgram.va);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nf);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    pose(vol);
    gl.uniform3fv(vol.u('eye'), eye);
    gl.uniform1f(vol.u('cut'), V.cut);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    let rank = 0;
    for (const v of vols) {
      rank++;
      if (!v.visible || !v.t.n) {
        continue;
      }
      gl.polygonOffset(rank, 4 * rank);
      gl.bindVertexArray(v.t.va);
      gl.uniform3fv(vol.u('col'), v.col);
      // depth first, colour next: a single visible layer per volume
      gl.uniform1f(vol.u('a'), v.a);
      gl.disable(gl.BLEND);
      gl.colorMask(false, false, false, false);
      gl.drawArrays(gl.TRIANGLES, 0, v.t.n);
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, v.t.n);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
    const g = ov.getContext('2d');
    g.clearRect(0, 0, w, h);
    drawOverlay(g, V.project, D, { R, lo, hi, haut: high });
  };
  V.render = () => {
    raf ||= requestAnimationFrame(releaseDrag);
  };
  V.zoom = (f) => {
    cam.d = Math.min(6, Math.max(0.25, cam.d / f));
    V.render();
  };
  // moves the centre of the view towards the point (x, z), from -1 to 1
  V.moveTowards = (x, z, q) => {
    cam.x += (x - cam.x) * q;
    cam.z += (z - cam.z) * q;
  };
  V.rotate = (a, b) => {
    cam.yaw += a;
    cam.pitch = Math.min(1.55, Math.max(0.06, cam.pitch + b));
    V.render();
  };
  V.pan = (a, b) => {
    const k = cam.d * 0.66;
    const s = Math.sin(cam.yaw);
    const c = Math.cos(cam.yaw);
    const B = b / Math.max(Math.sin(cam.pitch), 0.35);
    const q = (v) => Math.min(1, Math.max(-1, v));
    cam.x = q(cam.x - (a * c + B * s) * k);
    cam.z = q(cam.z - (-a * s + B * c) * k);
    V.render();
  };
  // gestures: one finger or left button rotates, two fingers or right button pan and zoom, a short tap
  // selects the point
  const pts = new Map();
  const rel = (e) => {
    const b = ov.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
  };
  let mv = 0;
  let d0 = 0;
  V.onTap = null;
  ov.oncontextmenu = (e) => e.preventDefault();
  ov.onpointerdown = (e) => {
    e.stopPropagation();
    pts.set(e.pointerId, rel(e));
    mv = pts.size > 1 || e.button ? 1 : 0;
    d0 = 0;
    try {
      ov.setPointerCapture(e.pointerId);
    } catch {}
  };
  ov.onpointermove = (e) => {
    e.stopPropagation();
    const o = pts.get(e.pointerId);
    if (!o) {
      return;
    }
    const p = rel(e);
    const a = p[0] - o[0];
    const b = p[1] - o[1];
    if (mv < 0.012) {
      mv += Math.hypot(a, b);
      if (mv < 0.012) {
        pts.set(e.pointerId, p);
        return;
      }
    }
    pts.set(e.pointerId, p);
    if (pts.size > 1) {
      const [u, v] = [...pts.values()];
      const d = Math.hypot(u[0] - v[0], u[1] - v[1]);
      if (d0) {
        V.zoom(d / d0);
      }
      d0 = d;
      V.pan(a / 2, b / 2);
    } else if (e.buttons & 2 || e.shiftKey) {
      V.pan(a, b);
    } else {
      V.rotate(-a * 3.2, b * 2.4);
    }
  };
  ov.onpointerup = (e) => {
    e.stopPropagation();
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    d0 = 0;
    if (p && mv < 0.012) {
      const q = V.pick(...p);
      if (q) {
        V.onTap?.(q);
      }
    }
  };
  ov.onpointercancel = (e) => {
    e.stopPropagation();
    pts.delete(e.pointerId);
    d0 = 0;
  };
  ov.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      V.zoom(Math.exp(-Math.min(200, Math.max(-200, e.deltaY)) * 0.0016));
    },
    { passive: false },
  );
  ov.onkeydown = (e) => {
    const k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[
      e.key
    ];
    if (k) {
      e.preventDefault();
      V.rotate(...k);
    } else if ('+-='.includes(e.key)) {
      V.zoom(e.key == '-' ? 1 / 1.25 : 1.25);
    }
  };
  cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    V.onLost?.();
  });
  return V;
}
