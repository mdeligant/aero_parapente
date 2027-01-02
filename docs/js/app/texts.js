// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Texts around the map, refreshed after each change.

// ---- texts ----
const LAYER_TEXTS = {
  w: () =>
    tr`Vertical air speed${settings.vm ? tr` with a ${settings.vm} km/h wind` : tr(', with no synoptic wind')}${breezesActive() ? (breezes?.smp ? tr(', breezes included') : tr('; breezes will be added once computed')) : ''}. Dark line: +1.1 m/s, roughly the minimum sink rate of a paraglider. Inside it, you stay up.`,
  v: () =>
    tr`Wind speed at this height, terrain included. Hatching: above ${TRIM_SPEED} km/h, roughly hands-up speed. You go backwards there. Colours follow the scale set above: red alone is not a sign of danger, nor blue a sign of calm.`,
  t: () =>
    tr`Colour: intensity (standard deviation of vertical speed). Circles: diameter of the dominant eddies, to map scale, in the coloured areas, the same as in 3D. The background turbulence, about ${formatNumber((0.12 * Math.exp(-(settings.mode == 's' ? settings.h : 50) / 600) * windUnit * settings.vm) / 3.6)} m/s everywhere with this wind, is not coloured.`,
  g: () =>
    tr`Vertical jolt when the wind goes from ${settings.vm} to ${settings.vr} km/h: jump in lift plus turbulence in the gust. Hatching: local gusts exceed ${TRIM_SPEED} km/h.`,
  f: () =>
    tr`Colour: efficiency of the slope in its best wind direction. Arrows: that ideal wind. ${siteSearch && siteSearch.sites ? tr`${siteSearch.sites.length} slopes kept in this area.` + (siteSearch.B ? tr(' In blue: those soarable with the breeze alone.') : '') : tr('Searching…')}`,
  d: () =>
    tr`Risk of turbulence, strong sink or wind too strong${breezesActive() ? (breezes?.smp ? tr(', breeze included,') : tr(' (breeze not included yet)')) : ''} ${heightText()}, for gusts of ${settings.vr} km/h${settings.va ? tr(' and a wind shifting by ±20°') : ''}. Purple dashes: narrowing valley, where the wind speeds up. No colour does not mean safe.`,
  n: () =>
    site.covers
      ? tr(
          'Land cover seen by IGN on aerial photos (CoSIA, 2021-2023). The bar shows how much of the sun each type turns into warm air, with the moisture and crops as set.',
        )
      : site.covers === null
        ? tr('The IGN land-cover map is not available here.')
        : tr('Loading the IGN land-cover map…'),
  s: () => tr('Sunshine reaching the ground at this time, terrain shadows included.'),
  h: () =>
    tr(
      'Average air speed in the core of a well-formed thermal, stronger where breezes converge. Take off about 1.1 m/s for your vario. Triangles: most likely triggers. Red ones: in the lee with the wind as set, so rough and dangerous thermals.',
    ),
  b: () =>
    tr`Speed 15 m above ground, ${settings.jt ? tr('breeze and synoptic wind together') : tr('breeze only')}. Purple dots: convergence with the synoptic wind as set.`,
  c: () =>
    tr`Air lifted (red) or pushed down (blue) by breezes ${heightText()}. Purple dots: lines where breeze and synoptic wind meet near the ground.`,
};
// Point said to be sheltered: less than this share of the weather wind is left
// Layers computed at the height set by the user
const HEIGHT_LAYERS = 'wvtgdc';
const SHELTERED_BELOW = 0.56;
// First block of the panel: whether the map follows the ground or is a horizontal slice, and what that
// means at the chosen point
function updateHeightTexts() {
  const ground = settings.mode == 's';
  const fixed = { f: 50, b: BREEZE_HEIGHT }[settings.layer];
  const used = HEIGHT_LAYERS.includes(settings.layer);
  $('hauteur').classList.toggle('off', !used);
  $('hm').hidden = !S || (!used && !fixed);
  $('hm').textContent = fixed
    ? tr`${fixed} m above ground`
    : ground
      ? tr`${settings.h} m above ground`
      : tr`${settings.ngf} m altitude`;
  if (!Z || !used) {
    $('hx').textContent = fixed
      ? tr`This tab is always computed ${fixed} m above ground.`
      : tr('This tab does not depend on the height.');
    return;
  }
  const zg = bilinear(Z, N, settings.x, settings.y);
  $('hx').textContent = ground
    ? tr`The map follows the terrain, ${settings.h} m above it everywhere. At the point: ${Math.round(zg + settings.h)} m altitude.`
    : tr`The map is a horizontal slice at ${settings.ngf} m. ${settings.ngf > zg + 5 ? tr`At the point: ${Math.round(settings.ngf - zg)} m above ground.` : tr('The point is below ground at this altitude: its values are given 5 m above ground.')} Uncoloured where the terrain is higher.`;
}
// All the texts that depend on the settings
function updateTexts() {
  if (!site) {
    return;
  }
  if (S) {
    syncUrl();
    if (!$('shp').hidden) {
      updateShareText();
    }
  }
  $('ovm').value = settings.vm + ' km/h';
  $('ovr').value = settings.vr + ' km/h';
  $('oh').value = settings.mode == 's' ? settings.h + ' m' : settings.ngf + ' m';
  $('lh').textContent = settings.mode == 's' ? tr('Height') : tr('Altitude');
  const h = $('h');
  if (settings.mode == 's') {
    h.min = 10;
    h.max = 300;
    h.value = settings.h;
  } else if (Z) {
    h.min = Math.ceil(lowestGround / 5) * 5 + 20;
    h.max = Math.ceil(highestGround / 5) * 5 + 300;
    h.value = settings.ngf;
  }
  updateHeightTexts();
  $('vm').value = settings.vm;
  $('vr').value = settings.vr;
  $('lvm').textContent = windGivenAtRidges() ? tr('Aloft') : tr('Mean');
  $('rv').textContent = !settings.vr
    ? tr('with no synoptic wind')
    : tr`${DIRECTIONS[Math.round(settings.deg / 22.5) % 16]} ${settings.vm}, gusts ${settings.vr} km/h`;
  $('alti').hidden = !windGivenAtRidges() && !(profileByAltitude() && windAloft() >= STRONG_ALOFT);
  $('ja').value = settings.js;
  for (const i of ['ab', 'ab2', 'ab3']) {
    $(i).checked = settings.ab;
    $(i).closest('label').hidden = settings.ref == 'b';
  }
  $('alh').textContent =
    tr`Wind forecast around ${(site.ridgeAltitude || 0).toLocaleString(LOCALE)} m, the altitude of the high ridges nearby.`;
  $('alf').hidden = windAloft() < STRONG_ALOFT;
  $('alh').hidden = $('jal').hidden = !windGivenAtRidges();
  $('ref').value = settings.ref;
  updateProfileTexts();
  $('sug2').hidden = !(settings.ref == 'p' && reliefRange(Z, site.rings[0]?.Z) > 1000);
  $('sol').value = settings.sol;
  $('hb').value = settings.hb;
  $('hbl').hidden = settings.ref != 'b';
  for (const [i, k, v] of [
    ['layers', 'l', 'layer'],
    ['mode', 'm', 'mode'],
    ['bases', 'b', 'base'],
    ['gm', 'g', 'gust'],
    ['sm', 's', 'sm'],
  ]) {
    $(i)
      .querySelectorAll(`[data-${k}]`)
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset[k] == String(settings[v])));
  }
  $('fl').setAttribute('aria-pressed', settings.arrows);
  $('base').src = site[settings.base];
  $('nom').textContent = site.name;
  $('sous').textContent = settings.vr
    ? tr`${DIRECTIONS[Math.round(settings.deg / 22.5) % 16]} wind (${Math.round(settings.deg)}°), ${settings.vm} km/h, gusts ${settings.vr} km/h${windGivenAtRidges() ? tr(', aloft') : profileByAltitude() ? tr`, at ground level; ${Math.round(windAloft())} km/h near ${Math.round((highestGround + 100) / 50) * 50} m` : ''}`
    : tr('No synoptic wind');
  $('expl').textContent = LAYER_TEXTS[settings.layer]();
  $('gi').textContent =
    tr`${formatNumber(dx, dx % 1 ? 1 : 0)} m grid. ${site.rings.length ? tr`Terrain taken into account up to ${formatNumber(site.rings.length > 1 ? 12.8 : 3.2)} km around the area (${site.rings.length + 1} nested grids).` : tr('No surrounding terrain: results are less reliable near the edges.')}${site.holes ? tr(' Part of the terrain is abroad, outside IGN data: it is extrapolated, so be wary on that side.') : ''}`;
  $('lt').replaceChildren(
    ...LAYERS[settings.layer].ticks.map((t) => {
      const s = document.createElement('span');
      s.textContent = IS_ENGLISH ? t : t.replace('.', ',');
      return s;
    }),
  );
  const g = $('lg').getContext('2d');
  const l = LAYERS[settings.layer];
  for (let x = 0; x < 600; x++) {
    const c = l.col(l.lo + ((l.hi - l.lo) * x) / 600);
    g.fillStyle = `rgb(${c.slice(0, 3).map(Math.round)})`;
    g.fillRect(x, 0, 1, 14);
  }
  $('ech').hidden = settings.layer != 'v';
  for (const [i, k] of [
    ['emin', 'lo'],
    ['emax', 'hi'],
  ]) {
    $(i).value = LAYERS.v[k];
    $('o' + i).value = LAYERS.v[k] + ' km/h';
  }
  updateSiteList();
  updateRiskList();
  updateConditionList();
  const sunny = updateSunTexts();
  if (!S) {
    return;
  }
  const zg = bilinear(Z, N, settings.x, settings.y);
  const z = Math.max(altitudeAt(settings.x, settings.y), zg + 5);
  const e = evaluateAt(settings.x, settings.y, z);
  for (const [a, b] of [
    ['s', 't'],
    ['L', 'L'],
  ]) {
    const v = fields[b] ? bilinear(fields[b], N, settings.x, settings.y) : NaN;
    if (v == v) {
      e[a] = v;
    }
  }
  $('ptn').textContent =
    tr`At the point: ${tr(coverAt(settings.x, settings.y)?.[0].name || tr('ground')).toLowerCase()} at ${Math.round(zg)} m, wing at ${Math.round(z)} m` +
    (profileByAltitude() ? tr`. Profile wind at this altitude: ${windTextAt(z)}` : '');
  // In the shelter, the speed is too low: 2 to 4 times on average against OpenFOAM at three Alpine sites
  $('abr').hidden = SUN_LAYERS.includes(settings.layer) || !settings.vm || e.remaining > SHELTERED_BELOW;
  $('abr').textContent = tr(
    'Sheltered point: the wind shown is probably too low. At three Alpine sites, a reference computation gives on average 2 to 4 times more wind in such zones. Do not conclude that the air is calm here.',
  );
  if (sunny) {
    return;
  }
  $('pt').innerHTML = [
    [
      signedNumber(e.w) + ' m/s',
      Math.abs(e.wb) >= 0.05
        ? tr`vertical air, ${signedNumber(e.wb)} of it from breezes`
        : tr('vertical air'),
    ],
    [signedNumber(e.w - SINK_RATE) + ' m/s', tr('expected vario')],
    [
      Math.round(e.v) + ' km/h',
      settings.vm && !breezesActive()
        ? tr`local wind, ×${formatNumber(e.v / settings.vm)}`
        : tr('local wind'),
    ],
    [Math.round(e.vg) + ' km/h', tr('in gusts')],
    [formatNumber(e.s) + ' m/s', tr('turbulence: ') + turbulenceName(e.s)],
    [Math.round(e.L) + ' m', e.wake ? tr('terrain rotor') : tr('size, ground friction')],
  ]
    .map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`)
    .join('');
}
// rebuild: a request for a new section is not lost if a lighter update is already waiting. The
// section is cancelled before drawing: its line follows the point
let updateFrame = 0;
let rebuildSection = false;
// Redraws once per image at most. slice: the section must be built again
const scheduleUpdate = (slice = true) => {
  rebuildSection ||= slice;
  if (!updateFrame) {
    updateFrame = requestAnimationFrame(() => {
      updateFrame = 0;
      const n = rebuildSection;
      rebuildSection = false;
      if (n) {
        resetSection();
      }
      computeFields();
      petalValues = computePetals();
      drawDial();
      drawMap();
      updateTexts();
      requestRiskMap();
      requestBreezes();
    });
  }
};
