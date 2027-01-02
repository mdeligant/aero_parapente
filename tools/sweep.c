// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
//
// Inner loop of the flow solver (red-black over-relaxation), 4 cells at a time.
// Optional: the site works without recompiling this file.
//
// Build:
//   clang --target=wasm32 -O3 -msimd128 -ffast-math -fno-builtin -nostdlib \
//     -Wl,--no-entry -Wl,--import-memory -Wl,--global-base=20480 -Wl,-z,stack-size=1024 \
//     -o sweep.wasm sweep.c
// then paste the file, in base64, into SWEEP_WASM at the end of docs/js/engine.js.
//
// Each row is stored as two halves, even cells then odd cells, so that a half sweep only reads and
// writes neighbouring values in memory. Coefficients that point outside the domain are 0.

#include <wasm_simd128.h>

#define LOAD(p) wasm_v128_load(p)
#define MUL(a, b) wasm_f32x4_mul(a, b)
#define ADD(a, b) wasm_f32x4_add(a, b)

// Work row at the start of the memory: 4096 values at most
static float *const row = (float *)1024;

// Natural order -> even cells, then odd cells
static void split_rows(float *a, int N, int rows) {
  const int H = (N + 1) / 2;
  for (int l = 0; l < rows; l++, a += N) {
    for (int i = 0; i < N; i++) row[(i & 1 ? H : 0) + (i >> 1)] = a[i];
    for (int i = 0; i < N; i++) a[i] = row[i];
  }
}

// Even cells, then odd cells -> natural order
static void merge_rows(float *a, int N, int rows) {
  const int H = (N + 1) / 2;
  for (int l = 0; l < rows; l++, a += N) {
    for (int i = 0; i < N; i++) row[i] = a[(i & 1 ? H : 0) + (i >> 1)];
    for (int i = 0; i < N; i++) a[i] = row[i];
  }
}

// Multiplies the right-hand side b and the coefficients by w / diagonal (cD is the inverse of the
// diagonal), then reorders every array. f: potential. cW, cE, cN, cS, cB, cT: links to the west,
// east, north, south, bottom and top neighbours.
__attribute__((export_name("prepare")))
void prepare(int N, int K, float w, float *f, float *b, float *cW, float *cE, float *cN, float *cS,
             float *cB, float *cT, const float *cD) {
  const int n = N * N * K;
  float *const arrays[7] = {b, cW, cE, cN, cS, cB, cT};
  for (int a = 0; a < 7; a++) {
    float *x = arrays[a];
    for (int c = 0; c < n; c++) x[c] *= w * cD[c];
    split_rows(x, N, N * K);
  }
  split_rows(f, N, N * K);
}

// Puts the potential back in natural order
__attribute__((export_name("finish")))
void finish(int N, int K, float *f) { merge_rows(f, N, N * K); }

// Runs `iterations` red-black sweeps
__attribute__((export_name("sweep")))
void sweep(int N, int K, int iterations, float w, float *restrict f, const float *b, const float *cW,
           const float *cE, const float *cN, const float *cS, const float *cB, const float *cT) {
  const int NN = N * N, H = (N + 1) / 2;
  const float u = 1 - w;
  const v128_t U = wasm_f32x4_splat(u);
  for (int t = 0; t < iterations; t++)
    for (int colour = 0; colour < 2; colour++)
      for (int k = 0; k < K; k++)
        for (int j = 0; j < N; j++) {
          const int odd = (k + j + colour) & 1, start = k * NN + j * N, end = start + (odd ? N : H);
          // offsets to the west and east neighbours, stored in the other half of the row
          const int west = odd ? -H : H - 1, east = odd ? -H + 1 : H;
          int c = start + (odd ? H : 0);
          for (; c + 4 <= end; c += 4)
            wasm_v128_store(
                f + c,
                ADD(ADD(ADD(LOAD(b + c), MUL(U, LOAD(f + c))),
                        ADD(MUL(LOAD(cW + c), LOAD(f + c + west)), MUL(LOAD(cE + c), LOAD(f + c + east)))),
                    ADD(ADD(MUL(LOAD(cN + c), LOAD(f + c - N)), MUL(LOAD(cS + c), LOAD(f + c + N))),
                        ADD(MUL(LOAD(cB + c), LOAD(f + c - NN)), MUL(LOAD(cT + c), LOAD(f + c + NN))))));
          for (; c < end; c++)
            f[c] = b[c] + u * f[c] + cW[c] * f[c + west] + cE[c] * f[c + east] + cN[c] * f[c - N] +
                   cS[c] * f[c + N] + cB[c] * f[c - NN] + cT[c] * f[c + NN];
        }
}
