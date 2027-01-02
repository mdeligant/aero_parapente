// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Language, settings, shared variables, colours and map layers.

// Example data (null by default); ENG: source text of the engine, passed to the background workers.
let SITE = null;
let REGION = null;
let WIDE = null;
let ENG = '';
// Language: texts are written in English in the code; index.html (French) loads fr.js, which defines
// TRANSLATION = {English text: French text}.
// tr('text') or tr`text ${value}`; in the dictionary, values are written {0}, {1}... Without a
// translation, the English text is shown
const IS_ENGLISH = document.documentElement.lang == 'en';
const LOCALE = IS_ENGLISH ? 'en-GB' : 'fr-FR';
const PERCENT = IS_ENGLISH ? '%' : ' %';
const DICTIONARY = typeof TRANSLATION == 'object' ? TRANSLATION : {};
const tr = (s, ...v) => {
  const k = typeof s == 'string' ? s : s.reduce((a, b, i) => a + `{${i - 1}}` + b);
  const t = Object.prototype.hasOwnProperty.call(DICTIONARY, k) ? DICTIONARY[k] : k;
  return typeof s == 'string' ? t : t.replace(/\{(\d+)\}/g, (_, i) => v[i]);
};
const $ = (i) => document.getElementById(i);
// Number with d decimals, in the language of the page
const formatNumber = (v, d = 1) =>
  v.toLocaleString(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d });
const signedNumber = (v, d = 1) => (v >= 0.05 ? '+' : '') + formatNumber(Math.abs(v) < 0.05 ? 0 : v, d);
// Settings of the page. The short names and the French values appear in sharing links and in the saved
// conditions: they cannot change.
//   deg            direction the wind comes from, degrees
//   vm, vr         mean wind and gust, km/h, at the place given by ref
//   ref            where the wind is given: 'p' open ground at 10 m, 'b' weather station at height hb (m),
//                  'a' ridges, 'm' forecast by altitude, 'h' profile drawn by hand
//   pf, pm         profile of the forecast, and drawn by hand (see weather.js)
//   fo             shape of the wind with height over open ground, see PROFILE_SHAPES
//   va             risk: also looks 20 degrees on each side of the wind direction
//   sol            roughness length of the ground, m ('.1' grassland, '.5' mixed, '1' forest)
//   mode, h, ngf   height of the map: 's' h metres above ground, 'n' altitude ngf
//   x, y           chosen point, in cells of the zone
//   layer          layer of the map: w lift, v wind, t turbulence, g gusts, d risk, f sites,
//                  n land covers, s sun, h thermals, b breezes, c convergences
//   base, arrows   map or photo; air streaks shown or not
//   gust, sm       section: gusts on or off, quantity shown
//   fd, fp, fr, fs sites: smallest height (m), steepness (degrees) and lift, sorting key
//   jd, jh         date, and local time in hours
//   jv, jb         high clouds and low clouds, %
//   js             air: 'stable', 'moyen' (medium), 'instable' (unstable)
//   jm             ground: 'sec' (dry), 'normal', 'humide' (moist)
//   jc             crops: 'vertes' (green), 'mures' (ripe)
//   jo             land covers taken into account
//   jt             breeze layer: breeze and weather wind together
//   ab             breezes added to the wind
//   vb, vd, vl     valley breeze (km/h) and where it comes from (degrees), lake breeze (km/h)
const settings = {
  deg: 270,
  vm: 15,
  vr: 22,
  h: 50,
  mode: 's',
  ngf: 640,
  ref: 'p',
  pf: null,
  pm: null,
  fo: 'normale',
  layer: 'w',
  base: 'plan',
  arrows: true,
  x: 91,
  y: 66,
  gust: 1,
  sm: 'w',
  fd: 50,
  fp: 15,
  fr: 0.2,
  fs: 'note',
  va: true,
  sol: '.5',
  hb: 5,
  jd: '',
  jh: 14,
  jv: 0,
  jb: 0,
  js: 'moyen',
  jm: 'normal',
  jc: 'vertes',
  jo: true,
  jt: false,
  ab: true,
  vb: 0,
  vd: 180,
  vl: 0,
};
{
  const d = new Date();
  settings.jd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const SUN_LAYERS = 'nshbc'; // "Sun and breezes" tabs
// progress bars laid over the map: id of the bar, progress from 0 to 1
const showProgress = (i, p) => {
  const e = $(i);
  const v = Math.round(clamp(p, 0, 1) * 100);
  const b = e.lastElementChild;
  b.style.transition = v < parseInt(b.style.width || 0) ? 'none' : '';
  b.style.width = v + '%';
  e.dataset.p = v + PERCENT;
  e.setAttribute('aria-valuenow', v);
};
const SINK_RATE = 1.1;
const TRIM_SPEED = 36;
const DIRECTIONS_FR = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSO',
  'SO',
  'OSO',
  'O',
  'ONO',
  'NO',
  'NNO',
];
const DIRECTIONS = IS_ENGLISH ? DIRECTIONS_FR.map((d) => d.replace(/O/g, 'W')) : DIRECTIONS_FR;
// "de N", "d’E" in French
const fromDirection = (d) => (IS_ENGLISH ? d : (/^[EO]/.test(d) ? 'd’' : 'de ') + d);
const dayAndMonth = () =>
  IS_ENGLISH
    ? new Date(settings.jd + 'T12:00Z').toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      })
    : `${+settings.jd.slice(8)}/${+settings.jd.slice(5, 7)}`;
// Height of the map, in words
const heightText = () =>
  settings.mode == 's' ? tr`${settings.h} m above ground` : tr`at ${settings.ngf} m altitude`;
let site;
let N;
let dx;
let Z;
let S;
let rawWind;
let baseWindKey = '';
let shownWind;
let baseWind;
let previewWind;
let groundSources;
let generation = 0;
let windUnit;
let lowestGround;
let highestGround;
const windOut = [0, 0, 0];
const turbulenceOut = [0, 0, 0, 0];
// ---- colours ----
const colorRamp = (c, t) => {
  t = clamp(t, 0, 1) * (c.length - 1);
  const i = Math.min(t | 0, c.length - 2);
  const f = t - i;
  return c[i].map((v, q) => v + (c[i + 1][q] - v) * f);
};
const DIVERGING = [
  [18, 52, 120],
  [52, 120, 190],
  [150, 195, 225],
  [245, 245, 245],
  [250, 190, 130],
  [226, 92, 50],
  [140, 14, 30],
];
const SEQUENTIAL = [
  [255, 250, 215],
  [254, 205, 110],
  [243, 130, 60],
  [200, 40, 90],
  [95, 10, 95],
];
const WIND_COLORS = [
  [235, 247, 240],
  [150, 215, 205],
  [60, 160, 180],
  [35, 90, 150],
  [35, 30, 90],
];
// Local wind: from blue (weak) to red (strong)
const LOCAL_WIND_COLORS = [
  [49, 54, 149],
  [69, 117, 180],
  [145, 191, 219],
  [255, 250, 190],
  [253, 174, 97],
  [222, 60, 40],
  [150, 0, 38],
];
const SUN_COLORS = [
  [38, 44, 84],
  [96, 84, 140],
  [214, 120, 90],
  [250, 196, 90],
  [255, 250, 205],
];
const LEVEL_COLORS = [0, [250, 212, 80], [242, 130, 35], [206, 38, 66]];
const LEVEL_NAMES = [tr('No alert'), tr('Caution'), tr('Likely danger'), tr('High danger')];
// Turbulence: same thresholds and same colours on the map, in 3D and in the section. Below 0.5 m/s,
// nothing on the map (zero alpha) and a pale hue in the section
const TURBULENCE_STEPS = [0.5, 1, 1.5];
const TURBULENCE_COLORS = [0, [190, 150, 235], [134, 72, 196], [72, 14, 120]];
// Colour of the agitation s, m/s
const turbulenceColor = (v) =>
  v < TURBULENCE_STEPS[0]
    ? colorRamp(
        [
          [250, 248, 252],
          [224, 212, 240],
        ],
        v / TURBULENCE_STEPS[0],
      )
    : TURBULENCE_COLORS[v < TURBULENCE_STEPS[1] ? 1 : v < TURBULENCE_STEPS[2] ? 2 : 3];
const LAYERS = {
  w: {
    max: () => 5,
    col: (v) => [...colorRamp(DIVERGING, (v / 3 + 1) / 2), clamp(Math.abs(v) * 220, 0, 205)],
    ticks: ['−3 m/s', '−1.5', '0', '+1.5', '+3 m/s'],
    lo: -3,
    hi: 3,
  },
  v: {
    col: (v) => [...colorRamp(LOCAL_WIND_COLORS, (v - LAYERS.v.lo) / (LAYERS.v.hi - LAYERS.v.lo)), 190],
    get ticks() {
      const { lo, hi } = LAYERS.v;
      const p = (hi - lo) / 4;
      return [0, 1, 2, 3, 4].map(
        (i) =>
          (i == 0 && lo ? '≤ ' : i == 4 ? '≥ ' : '') +
          formatNumber(lo + i * p, Number.isInteger(lo + i * p) ? 0 : 1) +
          (i % 4 ? '' : ' km/h'),
      );
    },
    lo: 0,
    hi: 60,
  },
  t: {
    col: (v) => [...turbulenceColor(v), v < TURBULENCE_STEPS[0] ? 0 : 195],
    ticks: ['0 m/s', '0.5', '1', '1.5', '2 m/s'],
    lo: 0,
    hi: 2,
  },
  g: {
    col: (v) => [...colorRamp(SEQUENTIAL, v / 3), clamp((v - 0.7) * 260, 0, 205)],
    ticks: ['0 m/s', '0.75', '1.5', '2.25', '3 m/s'],
    lo: 0,
    hi: 3,
  },
  f: {
    col: (v) => [...colorRamp(SEQUENTIAL, v / 0.6), v > 0.02 ? 205 : 0],
    ticks: ['0', '0.15', '0.3', '0.45', tr('0.6 m/s per m/s')],
    lo: 0,
    hi: 0.6,
  },
  d: {
    col: (v) => (v < 1 ? [255, 255, 255, 0] : [...LEVEL_COLORS[Math.min(v | 0, 3)], 200]),
    ticks: [tr('Caution'), tr('Likely danger'), tr('High danger')],
    lo: 1,
    hi: 4,
  },
  n: { col: () => [255, 255, 255, 0], ticks: [], lo: 0, hi: 1 },
  s: {
    col: (v) => [...colorRamp(SUN_COLORS, v / 1000), 195],
    ticks: ['0 W/m²', '250', '500', '750', '1000 W/m²'],
    lo: 0,
    hi: 1000,
  },
  h: {
    col: (v) => [...colorRamp(SEQUENTIAL, v / 4), clamp((v - 0.4) * 260, 0, 205)],
    ticks: ['0 m/s', '1', '2', '3', '4 m/s'],
    lo: 0,
    hi: 4,
  },
  b: {
    col: (v) => [...colorRamp(WIND_COLORS, v / 16), 190],
    ticks: ['0 km/h', '4', '8', '12', '16 km/h'],
    lo: 0,
    hi: 16,
  },
  c: {
    col: (v) => [...colorRamp(DIVERGING, (v / 1.5 + 1) / 2), clamp(Math.abs(v) * 600, 0, 205)],
    ticks: ['−1.5 m/s', '−0.75', '0', '+0.75', '+1.5 m/s'],
    lo: -1.5,
    hi: 1.5,
  },
};
// The same in words
const turbulenceName = (s) =>
  s < 0.5
    ? tr('calm')
    : s < 1
      ? tr('light')
      : s < 1.5
        ? tr('moderate')
        : s < 2.4
          ? tr('strong')
          : tr('very strong');
