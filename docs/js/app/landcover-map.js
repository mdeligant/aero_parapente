// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Land cover read from the CoSIA map of IGN.

// ---- land cover: CoSIA map by IGN, read pixel by pixel ----
const COVER_PIXELS_ZONE = 4;
const COVER_PIXELS_RING = 6; // pixels per cell, zone then surrounding grids
// Land covers of a square of n x n points: share of each type in each cell
async function fetchCover(url, n, k) {
  const b = await (async () => {
    for (let e = 0; ; e++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout?.(20000) });
        if (!r.ok || !/^image/.test(r.headers.get('content-type') || '')) {
          throw new Error('IGN ' + r.status);
        }
        return await r.blob();
      } catch (x) {
        if (e) {
          throw x;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  })();
  const im = await createImageBitmap(b);
  const c = document.createElement('canvas');
  c.width = c.height = n * k;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(im, 0, 0, n * k, n * k);
  return [c, classifyCover(g.getImageData(0, 0, n * k, n * k).data, n, k)];
}
// In the background: the page stays usable without this map. site.covers: undefined while waiting,
// null if unavailable
async function loadCovers(s) {
  const G = [
    { N: s.n, dx: s.s, k: s.n > LARGE_GRID ? 2 : COVER_PIXELS_ZONE },
    ...s.rings.map((r) => ({ N: r.N, dx: r.dx, k: COVER_PIXELS_RING })),
  ];
  const out = [];
  try {
    for (let i = 0; i < G.length; i++) {
      const g = G[i];
      const [c, A] = await fetchCover(
        s.coverImages?.[i] ||
          wmsUrl('IGNF_COSIA_2021-2023', 'png', boundingBox(s.la, s.lo, g.N * g.dx), g.N * g.k),
        g.N,
        g.k,
      );
      if (site != s) {
        return;
      }
      if (!i) {
        if (!A.some(Boolean)) {
          throw new Error('vide');
        }
        s.coverImage = c;
      }
      out.push(A);
    }
    s.covers = out;
  } catch {
    if (site != s) {
      return;
    }
    s.covers = out.length ? out.concat(Array(G.length - out.length).fill(null)) : null;
  }
  updateTexts();
  if (S) {
    drawMap();
    requestBreezes();
  }
}
// Main type at this point
function coverAt(x, y) {
  const A = site.covers?.[0];
  if (!A) {
    return null;
  }
  const v = new Float32Array(COVER_COUNT);
  let s = 0;
  for (let b = -1; b < 2; b++) {
    for (let a = -1; a < 2; a++) {
      const c = (clamp(Math.round(y) + b, 0, N - 1) * N + clamp(Math.round(x) + a, 0, N - 1)) * COVER_COUNT;
      for (let t = 0; t < COVER_COUNT; t++) {
        v[t] += A[c + t];
        s += A[c + t];
      }
    }
  }
  if (!s) {
    return null;
  }
  const m = v.indexOf(Math.max(...v));
  return [LAND_COVERS[m], v[m] / s];
}
// Legend of the land-cover map
function updateCoverList() {
  // legend: share of the zone and share of sunlight turned into warm air
  const on = settings.layer == 'n';
  $('tl').hidden = !on;
  $('leg').hidden = on;
  if (!on) {
    return;
  }
  const A = site.covers?.[0];
  if (!A) {
    $('tl').replaceChildren();
    return;
  }
  const v = new Float64Array(COVER_COUNT);
  let s = 0;
  A.forEach((a, i) => {
    v[i % COVER_COUNT] += a;
    s += a;
  });
  const R = coverSettings({
    humid: settings.jm,
    crops: settings.jc,
    bareTrees: settings.jd.slice(5) < '04-15' || settings.jd.slice(5) > '11-05',
  });
  $('tl').innerHTML = LAND_COVERS.map((t, i) => [t, v[i] / s, (1 - R[i][0]) * R[i][1], R[i][2]])
    .filter((e) => e[1] > 0.002)
    .sort((a, b) => b[1] - a[1])
    .map(
      ([t, p, q, l]) =>
        `<div><i style="background:rgb(${t.rgb})"></i><b>${tr(t.name)}</b><span>${tr`${p < 0.01 ? '< 1' : Math.round(p * 100)}% of the area`}</span><u><s style="width:${(q * 180).toFixed(0)}%"></s></u><span>${tr`${Math.round(q * 100)}% of the sun heats the air${l >= 0.5 ? tr(', with a delay') : ''}`}</span></div>`,
    )
    .join('');
}
