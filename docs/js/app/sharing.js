// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Sharing links and the notice shown on the first visit.

// ---- sharing by link: #lat=47.3016&lon=4.9004&cote=3200&dir=68&vent=15&rafale=22&haut=50&vue=risques (words kept in French so that old links still work) ----
// Words of the sharing links, in French: word -> code of the map layer
const VIEW_CODES = {
  terrains: 'n',
  ascendances: 'w',
  vent: 'v',
  turbulence: 't',
  rafales: 'g',
  risques: 'd',
  sites: 'f',
  soleil: 's',
  thermiques: 'h',
  brises: 'b',
  confluences: 'c',
};
const GROUND_CODES = { prairie: '.1', mixte: '.5', foret: '1' };
const EMBEDDED = (() => {
  try {
    return !!window.claude || self !== top;
  } catch {
    return true;
  }
})(); // inside Claude, the address is not ours
const keyOf = (o, v) => Object.keys(o).find((k) => o[k] == v);
// Settings as the text of a link
function shareCode() {
  const [a, b] = toLatLon(settings.x, settings.y);
  const q = [
    ['lat', site.la.toFixed(5)],
    ['lon', site.lo.toFixed(5)],
    ['cote', site.size],
    ['maille', site.s],
    ['plat', a.toFixed(5)],
    ['plon', b.toFixed(5)],
    ['dir', Math.round(settings.deg)],
    ['vent', settings.vm],
    ['rafale', settings.vr],
    settings.mode == 's' ? ['haut', settings.h] : ['alt', settings.ngf],
    ['vue', keyOf(VIEW_CODES, settings.layer)],
    ['sol', keyOf(GROUND_CODES, settings.sol)],
  ];
  if (settings.ref == 'b') {
    q.push(['balise', settings.hb]);
  }
  if (windGivenAtRidges()) {
    q.push(['altitude', 'oui']);
  }
  if (profileByAltitude()) {
    q.push(['profil', encodeProfile(activeProfile())]);
  } else if (hasProfile()) {
    q.push(['forme', settings.fo]);
  }
  if (!settings.ab) {
    q.push(['brises', 'non']);
  }
  if (settings.vb && (breezesActive() || SUN_LAYERS.includes(settings.layer))) {
    q.push(['vallee', settings.vb], ['valdir', settings.vd]);
  }
  if (settings.vl && (breezesActive() || SUN_LAYERS.includes(settings.layer))) {
    q.push(['lac', settings.vl]);
  }
  if (SUN_LAYERS.includes(settings.layer) || breezesActive()) {
    q.push(
      ['date', settings.jd],
      ['heure', settings.jh],
      ['voile', settings.jv],
      ['nuages', settings.jb],
      ['air', settings.js],
      ['humidite', settings.jm],
      ['cultures', settings.jc],
      ...(settings.jo ? [] : [['terrains', 'non']]),
    );
  }
  return q.map((e) => e.join('=')).join('&');
}
// Reads a link, a code or a whole message; only bounded numbers and known words are accepted
const knownShape = (f) => (Object.prototype.hasOwnProperty.call(PROFILE_SHAPES, f) ? f : null);
// Reads a link or its text. Unknown words and impossible values are ignored
function readShare(t) {
  const q = {};
  for (const m of String(t).matchAll(
    /(?:^|[#?&\s])(lat|lon|cote|maille|plat|plon|dir|vent|rafale|haut|alt|vue|sol|balise|date|heure|voile|nuages|air|humidite|cultures|terrains|altitude|profil|forme|brises|vallee|valdir|lac)=([^&\s#]*)/g,
  )) {
    q[m[1]] = m[2];
  }
  const n = (k, a, b) => {
    if (!q[k]) {
      return null;
    }
    const v = Number(q[k].replace(',', '.'));
    return Number.isFinite(v) ? clamp(v, a, b) : null;
  };
  const p = {};
  p.la = n('lat', -85, 85);
  p.lo = n('lon', -180, 180);
  p.size = Object.keys(ZONE_SIZES)
    .map(Number)
    .reduce((a, b) =>
      Math.abs(b - (n('cote', 1600, 20000) ?? 3200)) < Math.abs(a - (n('cote', 1600, 20000) ?? 3200)) ? b : a,
    );
  p.s = ZONE_SIZES[p.size].find((v) => v == q.maille) || null;
  p.pla = n('plat', -85, 85);
  p.plo = n('plon', -180, 180);
  const w = DIRECTIONS_FR.indexOf(
    String(q.dir || '')
      .toUpperCase()
      .replace(/W/g, 'O'),
  );
  p.deg = w >= 0 ? w * 22.5 : n('dir', 0, 360);
  if (p.deg != null) {
    p.deg %= 360;
  }
  p.alti = q.altitude == 'oui';
  p.fo = knownShape(q.forme);
  p.pf = decodeProfile(q.profil);
  p.vm = n('vent', 0, 50);
  p.vr = n('rafale', 0, 50);
  p.ab = q.brises == 'non' ? false : p.la != null ? true : null;
  p.vb = n('vallee', 0, 50);
  if (p.vb != null) {
    p.vb = Math.round(p.vb);
  } else if (p.la != null) {
    p.vb = 0;
  }
  p.vl = n('lac', 0, 50);
  if (p.vl != null) {
    p.vl = Math.round(p.vl);
  } else if (p.la != null) {
    p.vl = 0;
  }
  p.vd = n('valdir', 0, 360);
  if (p.vd != null) {
    p.vd = (Math.round(p.vd / 22.5) % 16) * 22.5;
  }
  p.h = n('haut', 10, 300);
  p.ngf = n('alt', 0, 6000);
  const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  p.layer = own(VIEW_CODES, q.vue);
  p.sol = own(GROUND_CODES, q.sol);
  p.hb = n('balise', 3, 10);
  p.jd = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(q.date || '') ? q.date : null;
  p.jh = n('heure', 5, 23);
  p.jv = n('voile', 0, 100);
  p.jb = n('nuages', 0, 100);
  p.js = ['stable', 'moyen', 'instable'].find((v) => v == q.air);
  p.jm = ['sec', 'normal', 'humide'].find((v) => v == q.humidite);
  p.jc = ['vertes', 'mures'].find((v) => v == q.cultures);
  p.jo = q.terrains == 'non' ? false : p.la != null ? true : null;
  if (p.jh != null) {
    p.jh = Math.round(p.jh * 2) / 2;
  }
  return (p.la != null && p.lo != null) || ['deg', 'vm', 'vr'].some((k) => p[k] != null) ? p : null;
}
// Applies what was read to the settings
function applyShare(p) {
  for (const k of [
    'deg',
    'vm',
    'vr',
    'layer',
    'sol',
    'jd',
    'jh',
    'jv',
    'jb',
    'js',
    'jm',
    'jc',
    'jo',
    'ab',
    'vb',
    'vd',
    'vl',
  ]) {
    if (p[k] != null) {
      settings[k] = p[k];
    }
  }
  settings.vm = Math.round(settings.vm);
  settings.vr = Math.max(Math.round(settings.vr), settings.vm);
  if (p.ngf != null) {
    settings.mode = 'n';
    settings.ngf = Math.round(p.ngf);
  } else if (p.h != null) {
    settings.mode = 's';
    settings.h = Math.round(p.h / 5) * 5;
  }
  if (p.hb != null) {
    settings.ref = 'b';
    settings.hb = [3, 5, 10].reduce((a, b) => (Math.abs(b - p.hb) < Math.abs(a - p.hb) ? b : a));
  } else if (p.alti) {
    settings.ref = 'a';
  } else if (p.pf) {
    const h = p.pf.src == 'main';
    settings.ref = h ? 'h' : 'm';
    setProfile(p.pf);
    settings[h ? 'pm' : 'pf'].fromLink = true;
  } else if (p.la != null) {
    settings.ref = 'p';
  }
  if (p.la != null) {
    settings.fo = p.fo || 'normale';
  }
  clampGust();
}
// True if the link is about the zone already shown
const isCurrentZone = (p) =>
  p.la == null ||
  (site &&
    Math.abs(p.la - site.la) < 2e-5 &&
    Math.abs(p.lo - site.lo) < 2e-5 &&
    p.size == site.size &&
    (!p.s || p.s == site.s));
const showShareMessage = (t) => ($('shm').textContent = t);
// Opens a link pasted by the user
async function openShare(t) {
  const p = readShare(t);
  if (!p) {
    return showShareMessage(
      tr('Shared text not recognised: it must contain at least “lat=” and “lon=”, or a wind.'),
    );
  }
  const old = { ...settings };
  const keep = p.pla != null && p.plo != null ? { la: p.pla, lo: p.plo } : null;
  showShareMessage('');
  $('shp').hidden = true;
  $('shb').setAttribute('aria-expanded', false);
  applyShare(p);
  if (!site && p.la == null) {
    showPicker(true);
    return showShareMessage(tr('Shared wind applied. Now choose an area.'));
  }
  if (isCurrentZone(p)) {
    if (keep) {
      const [x, y] = toGrid(keep.la, keep.lo);
      settings.x = clamp(x, 0, N - 1);
      settings.y = clamp(y, 0, N - 1);
    }
    if (document.body.classList.contains('sel')) {
      showPicker(false);
    }
    if (S) {
      scheduleUpdate();
      if (settings.layer == 'f') {
        scanDirections();
      }
    } else {
      updateTexts();
    }
    return;
  }
  const back = site;
  const b = boundingBox(p.la, p.lo, p.size);
  const ok = keep && keep.la > b[0] && keep.la < b[2] && keep.lo > b[1] && keep.lo < b[3];
  generation++;
  S = null;
  sectionRunning = false;
  const mine = generation;
  $('busy').hidden = false;
  $('busy').firstChild.data = tr('Loading the shared site');
  showProgress('busy', 0);
  if (document.body.classList.contains('sel')) {
    showPicker(false);
  }
  try {
    await loadZone(
      p.la,
      p.lo,
      p.size,
      (v) => {
        showProgress('busy', v);
      },
      ok ? keep : null,
      p.s,
    );
  } catch (x) {
    if (mine != generation) {
      return;
    }
    Object.assign(settings, old);
    if (back) {
      setSite(back, true);
    } else {
      $('busy').hidden = true;
      zoneSize = p.size;
      chosenCell = p.s || 0;
      showPicker(true);
      if (pickerMap) {
        fitPicker(p.la, p.lo);
      }
    }
    showShareMessage(
      /hors/.test(x.message)
        ? tr('The shared site has no complete IGN terrain.')
        : EMBEDDED
          ? tr(
              'This site cannot be loaded inside Claude, where IGN is not reachable. Open the HTML file in your browser and paste the shared text there.',
            )
          : tr(
              'The terrain of the shared site could not be downloaded. Check your connection and try again.',
            ),
    );
  }
}
let urlTimer = 0;
// The address follows the settings
function syncUrl() {
  if (EMBEDDED || !S) {
    return;
  }
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    try {
      history.replaceState(null, '', '#' + shareCode());
    } catch {}
  }, 400);
}
const ON_WEB = /^https?:$/.test(location.protocol) && !EMBEDDED;
// Text and address offered for sharing
function updateShareText() {
  const w = tr`${site.name}, ${DIRECTIONS[Math.round(settings.deg / 22.5) % 16]} wind ${settings.vm} km/h, gusts ${settings.vr} km/h`;
  $('sht').value =
    tr`${w} (tool in development, not validated)\n${ON_WEB ? location.href.split('#')[0] : ''}#${shareCode()}`;
  $('shi').textContent = ON_WEB
    ? tr('Send this text: the link opens the tool on this site, with this wind, point and view.')
    : tr('Send this text to another pilot: they paste it as is into their copy of the tool, under “Share”.');
}
// User feedback: the message contains the address of the displayed view, which the author can open again
$('ecrire').onclick = (e) => {
  const a = e.currentTarget;
  a.href =
    a.href.split('&body=')[0] +
    (site && S
      ? '&body=' +
        encodeURIComponent(
          `\n\n${tr('View on screen:')} ${ON_WEB ? location.href.split('#')[0] : ''}#${shareCode()}`,
        )
      : '');
};
$('shb').onclick = () => {
  const o = $('shp').hidden;
  $('shp').hidden = !o;
  $('shb').setAttribute('aria-expanded', o);
  if (o) {
    updateShareText();
  }
};
$('shx').onclick = () => $('shb').onclick();
$('shc').onclick = async () => {
  updateShareText();
  try {
    await navigator.clipboard.writeText($('sht').value);
    $('shc').textContent = tr('Copied');
  } catch {
    $('sht').focus();
    $('sht').select();
    let k = false;
    try {
      k = document.execCommand('copy');
    } catch {}
    $('shc').textContent = k ? tr('Copied') : tr('Selected: copy with Ctrl+C');
  }
  setTimeout(() => ($('shc').textContent = tr('Copy')), 2500);
};
$('shf').onsubmit = (e) => {
  e.preventDefault();
  const t = $('shin').value;
  $('shin').value = '';
  if (t.trim()) {
    openShare(t);
  }
};
if (!EMBEDDED) {
  addEventListener('hashchange', () => {
    if (readShare(location.hash)) {
      openShare(location.hash);
    }
  });
}
// the other language opens on the same site with the same settings
$('lang').onclick = (e) => {
  e.currentTarget.href = e.currentTarget.href.split(/[?#]/)[0] + (S ? '#' + shareCode() : location.search);
};
// ---- notice ----
const NOTICE_KEY = 'aero-avis-1';
const noticeDialog = $('avis');
noticeDialog.addEventListener('close', () => {
  if (!noticeSeen) {
    showNotice();
  }
}); // Escape does not count as acceptance
const showNotice = () => {
  if (!noticeDialog.open) {
    noticeDialog.showModal();
  }
  noticeDialog.scrollTop = 0;
};
let noticeSeen = false;
try {
  noticeSeen = localStorage.getItem(NOTICE_KEY) == 'ok';
} catch {}
if (!noticeSeen) {
  showNotice();
}
$('okav').onclick = () => {
  noticeSeen = true;
  try {
    localStorage.setItem(NOTICE_KEY, 'ok');
  } catch {}
  noticeDialog.close();
};
$('rav').onclick = showNotice;
$('vlic').onclick = () => {
  const d = $('lic').cloneNode(true);
  d.open = true;
  d.removeAttribute('id');
  d.className = 'lic';
  const o = noticeDialog.querySelector('details');
  if (o) {
    o.remove();
  } else {
    noticeDialog.append(d);
  }
};
