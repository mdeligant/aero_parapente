// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Interactions (sliders, buttons, pointer) and start of the page.

// ---- interactions ----
$('layers').onclick = (e) => {
  const l = e.target.dataset.l;
  if (l) {
    settings.layer = l;
    drawMap();
    updateTexts();
    if (l == 'f') {
      scanDirections();
    }
    requestRiskMap();
    requestBreezes();
  }
};
$('mode').onclick = (e) => {
  const m = e.target.dataset.m;
  if (m) {
    settings.mode = m;
    scheduleUpdate(false);
  }
};
// colour scale of the local wind, set by the pilot and kept in this browser: a range of at least 5
// km/h. The hatching at TRIM_SPEED does not depend on it
const WIND_SCALE_KEY = 'aero-echelle-vent';
// Range of the local wind colours, km/h. keepSide: the end that stays in place
function setWindScale(lo, hi, keepSide = 'lo') {
  lo = clamp(Math.round(lo), 0, 95);
  hi = clamp(Math.round(hi), 5, 100);
  if (hi - lo < 5) {
    if (keepSide == 'lo') {
      hi = lo + 5;
    } else {
      lo = hi - 5;
    }
  }
  LAYERS.v.lo = lo;
  LAYERS.v.hi = hi;
}
try {
  const e = JSON.parse(localStorage.getItem(WIND_SCALE_KEY));
  if (Array.isArray(e) && e.every(Number.isFinite) && e.length == 2) {
    setWindScale(...e);
  }
} catch {}
const saveWindScale = (...a) => {
  setWindScale(...a);
  try {
    localStorage.setItem(WIND_SCALE_KEY, JSON.stringify([LAYERS.v.lo, LAYERS.v.hi]));
  } catch {}
  drawMap();
  updateTexts();
};
$('emin').oninput = (e) => saveWindScale(+e.target.value, LAYERS.v.hi);
$('emax').oninput = (e) => saveWindScale(LAYERS.v.lo, +e.target.value, 'hi');
$('ech0').onclick = () => saveWindScale(0, 60);
// 1 % of the cells left out on each side
$('echa').onclick = () => {
  const V = Float32Array.from(fields.v || [])
    .filter((v) => v == v)
    .sort();
  if (V.length) {
    saveWindScale(Math.floor(V[(V.length * 0.01) | 0]), Math.ceil(V[(V.length * 0.99) | 0]));
  }
};
$('bases').onclick = (e) => {
  if (e.target.id == 'fl') {
    settings.arrows = !settings.arrows;
  } else if (e.target.dataset.b) {
    settings.base = e.target.dataset.b;
  }
  drawMap();
  updateTexts();
};
$('vm').oninput = (e) => {
  settings.vm = +e.target.value;
  settings.vr = Math.max(settings.vr, settings.vm);
  scheduleUpdate();
};
$('vr').oninput = (e) => {
  settings.vr = Math.max(+e.target.value, settings.vm);
  scheduleUpdate();
};
$('h').oninput = (e) => {
  if (settings.mode == 's') {
    settings.h = +e.target.value;
  } else {
    settings.ngf = +e.target.value;
  }
  sectionStats = {};
  scheduleUpdate(false);
};
$('sol').onchange = (e) => {
  settings.sol = e.target.value;
  scheduleUpdate();
};
$('hb').onchange = (e) => {
  settings.hb = +e.target.value;
  scheduleUpdate();
};
$('fo').onchange = (e) => {
  settings.fo = e.target.value;
  scheduleUpdate();
};
$('ref').onchange = (e) => {
  const P = activeProfile();
  const avant = {
    P,
    isNew: settings.ref == 'm' && !!P,
    alt: profileByAltitude(),
    k: P
      ? (settings.vm * (profileByAltitude() ? 1 : windUnit)) / P.v0
      : ((settings.vm * (windGivenAtRidges() ? 1 : windUnit)) / 10) *
        (windGivenAtRidges() ? ALOFT_FACTOR : 1),
    t: P ? settings.deg - P.d0 : settings.deg,
  };
  forecastId++;
  profileMessage = '';
  settings.ref = e.target.value;
  if (settings.ref == 'm') {
    openForecast();
    return;
  }
  if (settings.ref == 'h') {
    openHandProfile(avant);
    return;
  }
  if (windGivenAtRidges()) {
    settings.jt = true;
  }
  clampGust();
  scheduleUpdate();
};
// zoom and pan of the result map
let detailTimer = 0;
// Applies zoom and pan to the map image
function applyMapView() {
  const k = mapView.k;
  mapView.x = clamp(mapView.x, 0, 1 - 1 / k);
  mapView.y = clamp(mapView.y, 0, 1 - 1 / k);
  $('base').style.transform = `scale(${k}) translate(${-mapView.x * 100}%,${-mapView.y * 100}%)`;
  $('map').style.touchAction = k > 1 ? 'none' : 'pan-y';
  $('zall').hidden = k == 1;
  $('map').style.cursor = k > 1 ? 'grab' : 'crosshair';
  $('hi').style.opacity = 0;
  clearTimeout(detailTimer);
  if (k > 1.2 && pickerLive) {
    detailTimer = setTimeout(loadDetailedImage, 350);
  }
  const to = finerZone();
  $('fine').hidden = !to;
  if (to) {
    $('fine').textContent = tr`Recompute this view, ${ZONE_SIZES[to][0]} m grid`;
  }
}
// Sharper background image for the part in view
function loadDetailedImage() {
  const [s, w, n, e] = boundingBox(site.la, site.lo, site.size);
  const k = mapView.k;
  const h = $('hi');
  const H = n - s;
  const V = e - w;
  const b = [n - H * (mapView.y + 1 / k), w + V * mapView.x, n - H * mapView.y, w + V * (mapView.x + 1 / k)];
  const key = mapView.k + mapView.x + mapView.y + settings.base;
  h.onload = () => {
    if (key == mapView.k + mapView.x + mapView.y + settings.base) {
      h.style.opacity = 1;
    }
  };
  h.src =
    settings.base == 'plan'
      ? wmsUrl('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'png', b)
      : wmsUrl('HR.ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg', b);
}
// Size of a smaller zone that would show this view with finer cells, 0 if there is none
const finerZone = () =>
  S && mapView.k >= 1.8
    ? [1600, 3200, 4800, 6400, 10000, 15000].find(
        (v) => v >= (site.size / mapView.k) * 0.95 && v < site.size && ZONE_SIZES[v][0] < site.s,
      ) || 0
    : 0;
let viewFrame = 0;
const onViewMoved = () => {
  applyMapView();
  if (!viewFrame) {
    viewFrame = requestAnimationFrame(() => {
      viewFrame = 0;
      drawMap(false);
    });
  }
};
// Zooms by a factor f around a point (0 to 1 across the map)
function zoomMapAt(f, px, py) {
  const k = clamp(mapView.k * f, 1, 10);
  mapView.x += px / mapView.k - px / k;
  mapView.y += py / mapView.k - py / k;
  mapView.k = k;
  onViewMoved();
}
const mapElement = $('map');
const pointers = new Map();
let pinchDistance = 0;
let dragDistance = 0;
// Position of the pointer in the map, 0 to 1
const relativePosition = (e) => {
  const b = mapElement.getBoundingClientRect();
  return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
};
mapElement.onpointerdown = (e) => {
  if (e.target.closest('button')) {
    return;
  }
  pointers.set(e.pointerId, relativePosition(e));
  dragDistance = pointers.size > 1 ? 1 : 0;
  if (pointers.size == 2) {
    const [a, b] = [...pointers.values()];
    pinchDistance = Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  try {
    mapElement.setPointerCapture(e.pointerId);
  } catch {}
};
mapElement.onpointermove = (e) => {
  const o0 = pointers.get(e.pointerId);
  if (!o0) {
    return;
  }
  const p = relativePosition(e);
  if (pointers.size == 2) {
    pointers.set(e.pointerId, p);
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinchDistance) {
      zoomMapAt(d / pinchDistance, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    }
    pinchDistance = d;
    return;
  }
  if (dragDistance < 1) {
    dragDistance += Math.hypot(p[0] - o0[0], p[1] - o0[1]) * 60;
  }
  pointers.set(e.pointerId, p);
  if (mapView.k > 1 && dragDistance >= 0.4) {
    mapView.x -= (p[0] - o0[0]) / mapView.k;
    mapView.y -= (p[1] - o0[1]) / mapView.k;
    onViewMoved();
  }
};
mapElement.onpointerup = (e) => {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  pinchDistance = 0;
  if (p && dragDistance < 0.4 && S) {
    settings.x = clamp(mapView.x + p[0] / mapView.k, 0, 1) * (N - 1);
    settings.y = clamp(mapView.y + p[1] / mapView.k, 0, 1) * (N - 1);
    scheduleUpdate();
  }
};
mapElement.onpointercancel = (e) => {
  pointers.delete(e.pointerId);
  pinchDistance = 0;
};
mapElement.addEventListener(
  'wheel',
  (e) => {
    if (e.deltaY > 0 && mapView.k == 1) {
      return;
    }
    e.preventDefault();
    const p = relativePosition(e);
    zoomMapAt(Math.exp(-clamp(e.deltaY, -200, 200) * 0.0022), p[0], p[1]);
  },
  { passive: false },
);
$('zin').onclick = () => {
  if (is3DShown()) {
    viewer3D.moveTowards((settings.x / (N - 1)) * 2 - 1, (settings.y / (N - 1)) * 2 - 1, 0.5);
    return viewer3D.zoom(1.35);
  }
  const p = mapView.k == 1 ? [settings.x / (N - 1), settings.y / (N - 1)] : [0.5, 0.5];
  zoomMapAt(1.6, p[0], p[1]);
};
$('zout').onclick = () => (is3DShown() ? viewer3D.zoom(1 / 1.35) : zoomMapAt(1 / 1.6, 0.5, 0.5));
$('zall').onclick = () => (is3DShown() ? viewer3D.resetView() : zoomMapAt(0.01, 0.5, 0.5));
$('fine').onclick = async () => {
  const to = finerZone();
  if (!to) {
    return;
  }
  const c = toLatLon((mapView.x + 0.5 / mapView.k) * (N - 1), (mapView.y + 0.5 / mapView.k) * (N - 1));
  const p = toLatLon(settings.x, settings.y);
  const b = boundingBox(c[0], c[1], to * 0.9);
  const keep = p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3] ? { la: p[0], lo: p[1] } : null;
  $('fine').hidden = true;
  $('busy').hidden = false;
  try {
    await loadZone(
      c[0],
      c[1],
      to,
      (v) => {
        $('busy').firstChild.data = tr('Downloading the IGN terrain');
        showProgress('busy', v);
      },
      keep,
    );
  } catch {
    $('busy').hidden = true;
    $('expl').textContent = tr('The detailed terrain could not be downloaded. Try again in a moment.');
  }
};
const dialElement = $('dial');
// Wind direction read from the pointer on the dial
const turnWind = (e) => {
  const b = dialElement.getBoundingClientRect();
  const a =
    (Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)) * 180) / Math.PI;
  settings.deg = (Math.round(a / 5) * 5 + 360) % 360;
  scheduleUpdate();
};
dialElement.onpointerdown = (e) => {
  dialElement.setPointerCapture(e.pointerId);
  turnWind(e);
};
dialElement.onpointermove = (e) => {
  if (e.buttons) {
    turnWind(e);
  }
};
dialElement.onkeydown = (e) => {
  const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
  if (d) {
    e.preventDefault();
    settings.deg = (settings.deg + d + 360) % 360;
    scheduleUpdate();
  }
};
$('play').onclick = () => setSectionRunning(!sectionWanted);
$('gm').onclick = (e) => {
  if (e.target.dataset.g) {
    settings.gust = +e.target.dataset.g;
    if (section) {
      const k = sectionStats;
      createSection();
      sectionStats = k;
      delete sectionStats[settings.gust];
      drawSection(true);
    }
    updateTexts();
  }
};
$('sm').onclick = (e) => {
  if (e.target.dataset.s) {
    settings.sm = e.target.dataset.s;
    $('isol').hidden = settings.sm == 's';
    updateTexts();
    if (!sectionRunning) {
      drawSection(true);
    }
  }
};
const resizeObserver = new ResizeObserver(() => {
  drawMap();
  if (is3DShown()) {
    viewer3D?.render();
  }
  if (section && !sectionRunning) {
    drawSection(true);
  }
});
resizeObserver.observe($('map'));
// Starts from the settings of the link or of the last visit
const startWith = (d) => {
  if (d?.st) {
    Object.assign(settings, d.st);
  }
  if (!SITE) {
    const q = EMBEDDED ? '' : location.hash.length > 1 ? location.hash : location.search;
    if (q && readShare(q)) {
      openShare(q);
      return;
    }
    if (d?.zone) {
      loadZone(...d.zone)
        .then(() => showPicker(false))
        .catch(() => showPicker(true));
      return;
    }
    return showPicker(true);
  }
  const b = Uint8Array.from(atob(SITE.z), (c) => c.charCodeAt(0));
  const q = new Uint16Array(b.buffer);
  const def = {
    ...SITE,
    la: SITE.lat,
    lo: SITE.lon,
    size: 3200,
    Z: Float32Array.from(q, (v) => v / 20 + 300),
    rings: [{ Z: embeddedRing(SITE.lat, SITE.lon, 3200), N: ringPoints(3200), dx: ringCell(3200) }],
  };
  setSite(def, true);
  const from = EMBEDDED ? '' : location.hash.length > 1 ? location.hash : location.search;
  if (from && readShare(from)) {
    openShare(from);
    return;
  }
  if (d?.zone) {
    const p = [settings.x, settings.y];
    loadZone(...d.zone)
      .then(() => {
        site.auto = 0;
        [settings.x, settings.y] = p;
      })
      .catch(() => {});
  }
};
const hotReload = window.claude?.hot;
hotReload?.snapshot?.(() => ({
  st: settings,
  zone: !site || (SITE && site.plan == SITE.plan) ? null : [site.la, site.lo, site.size, null, null, site.s],
})); // Start. The Baulme-la-Roche example is loaded with "?exemple" in the address, or when the page is embedded elsewhere
// (IGN is often blocked there); otherwise the tool opens on the choice of a zone.
async function startPage() {
  try {
    ENG = (await Promise.all(['eng', 'eng3', 'eng2'].map(async (i) => (await fetch($(i).src)).text()))).join(
      '\n',
    );
  } catch {
    return showShareMessage(
      location.protocol == 'file:'
        ? tr(
            'This page must be served by a website or a local server; double-clicking the file does not work: see the README.',
          )
        : tr('The computation engine could not load. Reload the page.'),
    );
  }
  if (EMBEDDED || new URLSearchParams(location.search).has('exemple')) {
    try {
      ({ site: SITE, region: REGION, wide: WIDE } = await (await fetch('data/baulme.json')).json());
      document.body.classList.remove('sel');
    } catch {}
  }
  if (hotReload?.ready) {
    hotReload.ready(startWith);
  } else {
    startWith(hotReload?.data);
  }
}
startPage();
