import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
const F = new Function(
  read('js/engine.js') +
    read('js/view3d.js') +
    ';return {isoSurface, wakeRows, wakeRows3D, wakeAt, leeSources}',
)();

const volume = (T) => {
  let v = 0;
  for (let i = 0; i < T.length; i += 18) {
    const a = T.subarray(i, i + 3);
    const b = T.subarray(i + 6, i + 9);
    const c = T.subarray(i + 12, i + 15);
    // the triangles are not oriented: the normal tells the outside
    const n = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const s = Math.sign(n[0] * T[i + 3] + n[1] * T[i + 4] + n[2] * T[i + 5]) || 1;
    v += (s * (a[0] * n[0] + a[1] * n[1] + a[2] * n[2])) / 6;
  }
  return v;
};

test('the surface of a ball has the right volume and outward normals', () => {
  const M = 41;
  const K = 41;
  const V = new Float32Array(M * M * K);
  for (let k = 0, c = 0; k < K; k++) {
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++, c++) {
        V[c] = 20 - Math.hypot(i - 20, j - 20, k - 20);
      }
    }
  }
  const T = F.isoSurface(V, M, K, 8, (i, j, k, o) => {
    o[0] = (i - 20) * 10;
    o[1] = (k - 20) * 10;
    o[2] = (j - 20) * 10;
  });
  const expected = (4 / 3) * Math.PI * 120 ** 3; // value: 8 to 12 cells from the centre
  assert.ok(Math.abs(volume(T) / expected - 1) < 0.02, `${volume(T) / expected}`);
  for (let i = 0; i < T.length; i += 6) {
    assert.ok(T[i] * T[i + 3] + T[i + 1] * T[i + 4] + T[i + 2] * T[i + 5] > 0);
  }
});
test('a volume cut by the edge stays closed, a field below the threshold gives nothing', () => {
  const M = 11;
  const K = 6;
  const V = new Float32Array(M * M * K).fill(3);
  const pos = (i, j, k, o) => {
    o[0] = i * 10;
    o[1] = k * 10;
    o[2] = j * 10;
  };
  const T = F.isoSurface(V, M, K, 2, pos);
  let a = [1e9, 1e9, 1e9];
  let b = [-1e9, -1e9, -1e9];
  for (let i = 0; i < T.length; i += 6) {
    for (let t = 0; t < 3; t++) {
      a[t] = Math.min(a[t], T[i + t]);
      b[t] = Math.max(b[t], T[i + t]);
    }
  }
  assert.deepEqual(
    [a, b],
    [
      [0, 0, 0],
      [100, 50, 100],
    ],
  );
  assert.equal(F.isoSurface(V, M, K, 3.5, pos).length, 0);
});
test('eddies in 3D are those of the map at the same height', () => {
  const N = 41;
  const dx = 40;
  const Z = Float32Array.from(
    { length: N * N },
    (_, c) => 300 + 300 * Math.exp(-(((((c % N) - 14) * dx) / 250) ** 2)),
  );
  const smp = (x, y, z, a, b, o) => {
    o[0] = a;
    o[1] = b;
    o[2] = 0;
  };
  const L = F.leeSources(Z, N, dx, smp, 270, null);
  const H = [10, 50, 200];
  const p = 2;
  const M = 21;
  const V = F.wakeRows3D(Z, N, dx, L, H, 3000, p, M, 0, M);
  let mx = 0;
  H.forEach((h, k) => {
    const A = F.wakeRows(Z, N, dx, L, h, 3000, 0, N);
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        const c = j * p * N + i * p;
        assert.equal(V[k * M * M + j * M + i], A[c]);
        assert.equal(V[(3 + k) * M * M + j * M + i], A[5 * N * N + c]);
        mx = Math.max(mx, A[c]);
      }
    }
  });
  assert.ok(mx > 0.05);
});
test('shelter in 3D is the one used by the lift map', () => {
  const N = 41;
  const dx = 40;
  const Z = Float32Array.from(
    { length: N * N },
    (_, c) => 300 + 300 * Math.exp(-(((((c % N) - 14) * dx) / 250) ** 2)),
  );
  const smp = (x, y, z, a, b, o) => {
    o[0] = a;
    o[1] = b;
    o[2] = 0;
  };
  const L = F.leeSources(Z, N, dx, smp, 270, null);
  const H = [10, 100];
  const V = F.wakeRows3D(Z, N, dx, L, H, 3000, 1, N, 0, N, true);
  const r = [0, 0, 0, 0, 0, 0, 0];
  let mx = 0;
  H.forEach((h, k) => {
    for (let c = 0; c < N * N; c++) {
      F.wakeAt(Z, N, dx, L, c % N, (c / N) | 0, Z[c] + h, r, 3000);
      assert.equal(V[k * N * N + c], Math.fround(r[4]));
      mx = Math.max(mx, r[4]);
    }
  });
  assert.ok(mx > 0.3);
});
