// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Weather conditions. A "condition" is a plain object: live weather will also come in this way, later.
//
// deg: direction the wind comes from (degrees, optional)   vm, vr: mean wind and gust at 10 m (km/h)
// jour: 'MM-DD' (the displayed year is kept)               jh: local time, in half hours
// jv, jb: high cloud and low cloud (%)                     js: air mass 'stable' | 'moyen' (average) |
// 'instable' (unstable)
// alti: true if vm and vr are given at ridge altitude
// vb, vd: valley breeze, strength (km/h) and direction it comes from (degrees)
// vl: lake breeze at the shore (km/h)
// jm: ground 'sec' (dry) | 'normal' | 'humide' (moist)      jc: crops 'vertes' (green) | 'mures' (ripe)
//
// These codes stay in French: they are stored in sharing links and in the browsers of users. Indicative
// values, to be adapted to your region.
const TYPICAL_CONDITIONS = [
  {
    id: 'printemps',
    name: 'Spring, unstable air',
    jour: '04-20',
    jh: 14,
    vm: 10,
    vr: 20,
    jv: 0,
    jb: 30,
    js: 'instable',
    jm: 'normal',
    jc: 'vertes',
  },
  {
    id: 'traine',
    name: 'Behind a cold front',
    jour: '05-10',
    jh: 15,
    vm: 20,
    vr: 38,
    jv: 0,
    jb: 50,
    js: 'instable',
    jm: 'humide',
    jc: 'vertes',
  },
  {
    id: 'ete',
    name: 'Summer, settled weather',
    jour: '07-15',
    jh: 15,
    vm: 8,
    vr: 15,
    jv: 0,
    jb: 20,
    js: 'moyen',
    jm: 'normal',
    jc: 'mures',
  },
  {
    id: 'canicule',
    name: 'Summer, hot and stable',
    jour: '07-30',
    jh: 16,
    vm: 6,
    vr: 12,
    jv: 0,
    jb: 0,
    js: 'stable',
    jm: 'sec',
    jc: 'mures',
  },
  {
    id: 'brises',
    name: 'No wind, breezes only',
    jour: '06-20',
    jh: 15,
    vm: 0,
    vr: 0,
    jv: 0,
    jb: 10,
    js: 'moyen',
    jm: 'normal',
    jc: 'vertes',
  },
  {
    id: 'voile',
    name: 'High cloud ahead of a front',
    jour: '06-10',
    jh: 15,
    vm: 15,
    vr: 25,
    jv: 70,
    jb: 10,
    js: 'stable',
    jm: 'normal',
    jc: 'vertes',
  },
  {
    id: 'soir',
    name: 'Calm summer evening',
    jour: '07-10',
    jh: 20.5,
    vm: 5,
    vr: 8,
    jv: 0,
    jb: 0,
    js: 'moyen',
    jm: 'sec',
    jc: 'mures',
  },
  {
    id: 'automne',
    name: 'Autumn high pressure',
    jour: '10-10',
    jh: 15,
    vm: 8,
    vr: 12,
    jv: 20,
    jb: 0,
    js: 'stable',
    jm: 'humide',
    jc: 'vertes',
  },
  {
    id: 'hiver',
    name: 'Winter, ridge-soaring wind',
    jour: '01-20',
    jh: 14,
    vm: 22,
    vr: 32,
    jv: 20,
    jb: 30,
    js: 'stable',
    jm: 'humide',
    jc: 'vertes',
  },
];

// Checks a condition that comes from elsewhere (link, browser storage, future weather service): bounded
// numbers, known words. The rest is ignored
function cleanCondition(c) {
  const r = {};
  if (!c || typeof c != 'object') {
    return r;
  }
  for (const [k, a, b, p] of [
    ['deg', 0, 360, 1],
    ['vm', 0, 50, 1],
    ['vr', 0, 50, 1],
    ['vb', 0, 50, 1],
    ['vl', 0, 50, 1],
    ['vd', 0, 360, 22.5],
    ['jh', 5, 23, 0.5],
    ['jv', 0, 100, 10],
    ['jb', 0, 100, 10],
  ]) {
    if (typeof c[k] == 'number' && Number.isFinite(c[k])) {
      r[k] = Math.round(Math.min(b, Math.max(a, c[k])) / p) * p;
    }
  }
  if (r.deg != null) {
    r.deg %= 360;
  }
  if (r.vd != null) {
    r.vd %= 360;
  }
  if (typeof c.alti == 'boolean') {
    r.alti = c.alti;
  }
  if (r.vm != null && r.vr != null) {
    r.vr = Math.max(r.vr, r.vm);
  }
  for (const [k, v] of [
    ['js', ['stable', 'moyen', 'instable']],
    ['jm', ['sec', 'normal', 'humide']],
    ['jc', ['vertes', 'mures']],
  ]) {
    if (v.includes(c[k])) {
      r[k] = c[k];
    }
  }
  const j = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(c.jour || '');
  if (j) {
    r.jour =
      j[1] +
      '-' +
      String(Math.min(+j[2], [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][j[1] - 1])).padStart(2, '0');
  }
  return r;
}
