// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Map for choosing the zone to study.

// ---- map for choosing the zone ----
let pickerMap = null;
let pickerLive = false;
let tileErrors = 0;
let zoneSize = 3200;
let chosenCell = 0;
let pickerLayers = {};
let loadingZone = false;
const showZoneMessage = (m) => ($('zm').textContent = m);
// Address of the IGN map tiles
const tileUrl = (l, f) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${l}&STYLE=normal&FORMAT=image/${f}&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
// Limits of the embedded region
const regionBounds = () => [fromMercator(0, 2), fromMercator(2, 0)];
// Map used to choose a zone
function initPickerMap() {
  const G = window.L;
  if (!G) {
    $('go').disabled = $('gof').disabled = true;
    return showZoneMessage(tr('The interactive map could not load. Check your internet connection.'));
  }
  pickerMap = G.map('lmap', { zoomSnap: 0.5, minZoom: 5, maxZoom: 17, zoomControl: false });
  G.control
    .zoom({ position: 'topright', zoomInTitle: tr('Zoom in'), zoomOutTitle: tr('Zoom out') })
    .addTo(pickerMap);
  G.control.scale({ imperial: false }).addTo(pickerMap);
  pickerMap.attributionControl.setPrefix('');
  for (const [k, l, f] of [
    ['plan', 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'png'],
    ['ortho', 'ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg'],
  ]) {
    const im = (REGION?.[k] || []).map((u, q) =>
      G.imageOverlay(u, [fromMercator(q & 1, (q >> 1) + 1), fromMercator((q & 1) + 1, q >> 1)], {
        zIndex: 0,
        pane: 'tilePane',
      }),
    );
    const t = G.tileLayer(tileUrl(l, f), {
      maxZoom: 17,
      attribution: tr('© IGN Géoplateforme'),
      zIndex: 2,
      updateWhenZooming: false,
      updateInterval: 300,
      keepBuffer: 1,
    });
    t.on('tileload', () => {
      if (!pickerLive) {
        pickerLive = true;
        pickerMap.setMaxBounds(null);
        pickerMap.setMinZoom(5);
        updatePickerInfo();
      }
    });
    t.on('tileerror', ({ tile: m }) => {
      retryTile(m);
      if (!pickerLive && ++tileErrors == 4) {
        if (!REGION) {
          return updatePickerInfo();
        }
        pickerMap.setMaxBounds(window.L.latLngBounds(regionBounds()).pad(0.7));
        pickerMap.setMinZoom(11);
        updatePickerInfo();
      }
    });
    pickerLayers[k] = G.layerGroup([...im, t]);
  }
  $('lmap').append($('fr'));
  pickerMap.on('move zoom resize', updatePickerInfo);
  setBaseLayer();
}
// IGN limits the number of requests per second: a refused tile is requested again after 1.5, then 3,
// 6 and 12 s
function retryTile(m) {
  const k = (m.attempt = (m.attempt || 0) + 1);
  const u = (m.address ??= m.src);
  if (k < 5) {
    setTimeout(
      () => {
        if (m.isConnected) {
          m.src = `${u}&essai=${k}`;
        }
      },
      750 * 2 ** k * (1 + Math.random() * 0.4),
    );
  }
}
function setBaseLayer() {
  if (pickerMap) {
    for (const k in pickerLayers) {
      if (k == settings.base) {
        pickerLayers[k].addTo(pickerMap);
      } else {
        pickerMap.removeLayer(pickerLayers[k]);
      }
    }
  }
  $('lb')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.b == settings.base));
}
// Size, cell and expected duration of the chosen zone
function updatePickerInfo() {
  if (!pickerMap || !pickerMap._loaded) {
    return;
  }
  const c = pickerMap.getCenter();
  const b = boundingBox(c.lat, c.lng, zoneSize);
  const p = pickerMap.latLngToContainerPoint([b[2], b[1]]);
  const q = pickerMap.latLngToContainerPoint([b[0], b[3]]);
  const w = q.x - p.x;
  const v = pickerMap.getSize();
  $('fr').style.width = w + 'px';
  $('fr').style.height = q.y - p.y + 'px';
  const ok = insideRegion(c.lat, c.lng, zoneSize);
  const big = w > Math.min(v.x, v.y) + 2;
  const tiny = w < 40;
  $('zinfo').textContent =
    tr`Centre ${formatNumber(c.lat, 4)} N, ${formatNumber(c.lng, 4)} E. ${zoneSize >= 1e4 ? zoneSize / 1000 : formatNumber(zoneSize / 1000)} km across.`;
  if ($('mz').dataset.k != zoneSize) {
    $('mz').dataset.k = zoneSize;
    const mini = Math.min(...allowedCells(zoneSize));
    $('mz').replaceChildren(
      ...ZONE_SIZES[zoneSize]
        .slice()
        .sort((a, b) => a - b)
        .map((v) => {
          const e = new Option(
            `${formatNumber(v, v % 1 ? 1 : 0)} m${v == ZONE_SIZES[zoneSize][0] ? tr(' (recommended)') : v < mini ? tr(', too much memory for this device') : v == mini ? tr(', the finest on this device') : v < ZONE_SIZES[zoneSize][0] ? tr(', finer and slower') : tr(', faster')}`,
            v,
          );
          e.disabled = v < mini;
          return e;
        }),
    );
  }
  if (chosenCell && !allowedCells(zoneSize).includes(+chosenCell)) {
    chosenCell = 0;
  }
  const ms = cellSizeFor(zoneSize, chosenCell);
  const n = Math.round(zoneSize / ms) + 1;
  const seul = oneAxisAtATime(n);
  $('mz').value = ms;
  let vit = 4.5e-7;
  try {
    const v = +localStorage.getItem('aero-vitesse-2');
    if (v > 3e-8 && v < 1e-4) {
      vit = v;
    }
  } catch {}
  const du = (R) =>
    Math.max(5, Math.round((solverLoad(n, R) * vit * (seul ? 1.8 : n > LARGE_GRID ? 1.1 : 1)) / 5) * 5);
  $('mzi').textContent =
    tr`${n} × ${n} points. Computation: about ${du([{ N: ringPoints(zoneSize) }])} s on this device, plus download time.${n > 300 ? tr` For a computer only: it needs about ${formatNumber(Math.max(1, memoryNeeded(n, !seul)), 0)} GB of free memory.` : ''}${n > LARGE_GRID ? tr(' Mostly useful near a cliff and near the ground; elsewhere, the result hardly changes.') : ''}`;
  $('gof').disabled = $('go').disabled = loadingZone || tiny || big || (!pickerLive && !ok);
  $('sizes')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', +b.dataset.z == zoneSize));
  $('fr').style.boxShadow = tiny ? 'none' : '';
  if (!loadingZone) {
    showZoneMessage(
      !REGION && !pickerLive && tileErrors >= 4
        ? tr('The IGN map is not responding. Check your internet connection, then move the map to try again.')
        : tiny
          ? tr('Search for a town, or zoom in until the frame sits on the terrain.')
          : big
            ? tr('The frame is larger than the map: zoom out or choose a smaller area.')
            : !REGION && !pickerLive
              ? tr('Loading the IGN map…')
              : pickerLive
                ? ok
                  ? ''
                  : tr('The terrain will be downloaded from IGN when you start.')
                : tileErrors >= 4
                  ? ok
                    ? tr(
                        'IGN cannot be reached from here: the map covers 6.6 km around Baulme-la-Roche. For all of France, open the HTML file in your browser.',
                      )
                    : tr(
                        'The frame is outside the available region. Move it closer to Baulme-la-Roche or choose a smaller area.',
                      )
                  : '',
    );
  }
}
// Centres the map on a zone
const fitPicker = (la, lo) => {
  const b = boundingBox(la, lo, zoneSize * 1.2);
  pickerMap.fitBounds(
    [
      [b[0], b[1]],
      [b[2], b[3]],
    ],
    { animate: false },
  );
  pickerMap.setView([la, lo], pickerMap.getZoom(), { animate: false });
  updatePickerInfo();
};
// last zone studied, kept in this browser only
const lastZone = () => {
  try {
    const z = JSON.parse(localStorage.getItem('aero-zone'));
    return z && [z.la, z.lo].every(Number.isFinite) && Math.abs(z.la) < 85 && ZONE_SIZES[z.size] ? z : null;
  } catch {
    return null;
  }
};
// Goes from the results to the choice of a zone, and back
function showPicker(on) {
  document.body.classList.toggle('sel', on);
  $('open').hidden = on;
  if (on) {
    setSectionRunning(false);
    if (!pickerMap) {
      initPickerMap();
    }
    if (!pickerMap) {
      return;
    }
    pickerMap.invalidateSize();
    setBaseLayer();
    const z = site || lastZone();
    $('back').hidden = !site;
    $('shb').hidden = !site;
    $('open').hidden = true;
    if (z) {
      zoneSize = z.size;
      chosenCell = cellSizeFor(zoneSize, z.s);
      fitPicker(z.la, z.lo);
    } else {
      pickerMap.setView([46.6, 2.6], 6, { animate: false });
      updatePickerInfo();
    }
  } else {
    $('shb').hidden = false;
    drawMap();
    setSectionRunning(true);
  }
  scrollTo({ top: 0 });
}
$('open').onclick = () => {
  zoneSize = site.size;
  showPicker(true);
};
$('back').onclick = () => showPicker(false);
$('sizes').onclick = (e) => {
  if (e.target.dataset.z && pickerMap) {
    const c = pickerMap.getCenter();
    const far = $('fr').offsetWidth < 40;
    zoneSize = +e.target.dataset.z;
    chosenCell = 0;
    if (far) {
      updatePickerInfo();
    } else {
      fitPicker(c.lat, c.lng);
    }
  }
};
$('mz').onchange = (e) => {
  chosenCell = +e.target.value;
  updatePickerInfo();
};
$('lb').onclick = (e) => {
  if (e.target.dataset.b) {
    settings.base = e.target.dataset.b;
    setBaseLayer();
    updateTexts();
  }
};
$('gof').onclick = () => launchZone('f');
$('go').onclick = () => launchZone(settings.layer == 'f' ? 'w' : settings.layer);
// Loads the zone in the frame and shows a layer
async function launchZone(layer) {
  const c = pickerMap.getCenter();
  loadingZone = true;
  $('go').disabled = $('gof').disabled = true;
  const was = settings.layer;
  settings.layer = layer;
  try {
    await loadZone(
      c.lat,
      c.lng,
      zoneSize,
      (p) => showZoneMessage(tr`Downloading and assembling the IGN terrain: ${Math.round(p * 100)}%`),
      null,
      chosenCell,
    );
    loadingZone = false;
    showZoneMessage('');
    showShareMessage('');
    try {
      localStorage.setItem(
        'aero-zone',
        JSON.stringify({ la: c.lat, lo: c.lng, size: zoneSize, s: chosenCell }),
      );
    } catch {}
    showPicker(false);
  } catch (x) {
    loadingZone = false;
    settings.layer = was;
    updatePickerInfo();
    showZoneMessage(
      /hors/.test(x.message)
        ? tr('No complete IGN terrain for this area.')
        : /^IGN/.test(x.message)
          ? tr`IGN refused the request (${x.message}). Try again in a moment.`
          : tr('The IGN terrain could not be downloaded. Check your connection and start again.'),
    );
  }
}
$('zf').onsubmit = async (e) => {
  e.preventDefault();
  const t = $('zi').value.trim();
  let m;
  let la;
  let lo;
  $('sug').replaceChildren();
  if (!t || !pickerMap) {
    return;
  }
  if (/(^|[#?&\s])lat=/.test(t)) {
    openShare(t);
    return;
  }
  if ((m = t.replace(/%2C/gi, ',').match(/[?&]c=(-?[\d.]+),(-?[\d.]+)/))) {
    lo = +m[1];
    la = +m[2];
  } else if ((m = t.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/))) {
    la = +m[1];
    lo = +m[2];
  }
  const go = (a, b) => {
    if (REGION && !pickerLive && !insideRegion(a, b, 100)) {
      return showZoneMessage(
        tr('This place is outside the available region. Open the HTML file in your browser to reach it.'),
      );
    }
    fitPicker(a, b);
  };
  if (m) {
    return Math.abs(la) < 85 && Math.abs(lo) <= 180
      ? go(la, lo)
      : showZoneMessage(tr('Coordinates not recognised. Example: 47.3478, 4.7969'));
  }
  try {
    const j = await (
      await fetch('https://data.geopf.fr/geocodage/search?limit=5&q=' + encodeURIComponent(t))
    ).json();
    const F = j.features;
    if (!F.length) {
      return showZoneMessage(tr('No place found.'));
    }
    const at = (f) => go(f.geometry.coordinates[1], f.geometry.coordinates[0]);
    at(F[0]);
    if (F.length > 1) {
      $('sug').append(
        ...F.map((f) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent =
            f.properties.label +
            (f.properties.context ? ' (' + f.properties.context.split(',')[0] + ')' : '');
          b.onclick = () => at(f);
          return b;
        }),
      );
    }
  } catch {
    showZoneMessage(
      tr('Searching for a place needs access to IGN. Move the map by hand, or enter coordinates.'),
    );
  }
};
