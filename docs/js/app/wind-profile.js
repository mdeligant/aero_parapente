// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Wind by altitude: AROME and ICON forecasts, hand-drawn profile and its curve.

// ---- wind given by altitude: AROME or ICON forecast (Open-Meteo), or table filled in by hand ----
let forecast = { H: [], m: '', place: '', i: 0 };
let forecastId = 0;
let profileCount = 0;
// forecast: hours received, model and place; profileMessage: message shown under the setting
let profileMessage = '';
// Wind of the profile at altitude z, as text
const windTextAt = (z) => {
  const P = activeProfile();
  const [v, d] = profileWind(P, z);
  return `${DIRECTIONS[Math.round((d + settings.deg - P.d0 + 360) / 22.5) % 16]} ${Math.round((v * settings.vm) / P.v0)} km/h`;
};
// Stores a new profile. k: number that tells two profiles apart
const setProfile = (P) => {
  settings[P.src == 'main' ? 'pm' : 'pf'] = { ...P, k: ++profileCount };
};
// The wind setting follows the profile: mean at 10 m, direction above the ridges, where the eddies
// come from
function followProfile(P, raf) {
  settings.vm = clamp(Math.round(P.n[0].v), 3, 50);
  settings.deg = Math.round(profileWind(P, highestGround + 100)[1]) % 360;
  if (raf != null) {
    settings.vr = clamp(Math.round(raf), settings.vm, 50);
  }
  clampGust();
  setProfile({ ...P, v0: settings.vm, d0: settings.deg });
}
// Place of the forecast, rounded: a nearby zone uses the same one
const placeKey = () => `${site.la.toFixed(2)}|${site.lo.toFixed(2)}`;
// Takes the wind of one hour of the forecast
function selectForecastHour(i) {
  forecast.i = clamp(i, 0, forecast.H.length - 1);
  const h = forecast.H[forecast.i];
  if (!h) {
    return;
  }
  followProfile({ ground: h.ground, n: h.n.map((a) => ({ ...a })), src: forecast.m, t: h.t }, h.gust);
  settings.jd = h.t.slice(0, 10);
  settings.jh = clamp(+h.t.slice(11, 13), 5, 23);
  settings.ref = 'm';
  scheduleUpdate();
}
// Downloads the forecast of a weather model
async function loadForecast(m) {
  const id = ++forecastId;
  const l = placeKey();
  profileMessage = tr('Loading the forecast…');
  updateTexts();
  try {
    const c = new AbortController();
    const x = setTimeout(() => c.abort(), 20000);
    let J;
    try {
      const r = await fetch(forecastUrl(m, site.la, site.lo), { signal: c.signal });
      J = await r.json();
      if (!r.ok || J.error) {
        throw Object.assign(new Error(J.reason || r.status), {
          q: r.status == 429 || /limit/i.test(J.reason || ''),
        });
      }
    } finally {
      clearTimeout(x);
    }
    if (id != forecastId || l != placeKey() || settings.ref != 'm') {
      return;
    }
    let s = 0;
    for (const z of Z) {
      s += z;
    }
    const H = parseForecast(m, J, s / Z.length);
    if (!H.length) {
      throw Object.assign(new Error(), { noLake: true });
    }
    const now = new Date(Date.now() + (J.utc_offset_seconds || 0) * 1000).toISOString().slice(0, 16);
    const t = forecast.H[forecast.i]?.t || now;
    forecast = { H, m, place: l, i: 0 };
    profileMessage = '';
    const k = H.findIndex((h) => h.t >= (t < now.slice(0, 10) ? now : t).slice(0, 13));
    selectForecastHour(k < 0 ? H.length - 1 : k);
  } catch (e) {
    if (id != forecastId || settings.ref != 'm') {
      return;
    }
    profileMessage =
      (e.noLake
        ? tr('This model does not cover the area.')
        : e.q
          ? tr('Open-Meteo is refusing requests for now (quota reached). Try again later.')
          : tr('The forecast could not be downloaded.')) +
      ' ' +
      tr('You can draw the profile yourself: “Profile drawn by hand”.');
    forecast.H = [];
    settings.pf = null;
    scheduleUpdate();
  }
}
// Hand drawing: starts from the profile displayed just before
function openHandProfile(before) {
  if (!settings.pm || before.isNew) {
    const P = before.P;
    const ground = P && before.alt ? P.ground : medianGround();
    const k = before.k;
    const h = [10, 50, 150, 300];
    const top = Math.round((highestGround - ground + 150) / 50) * 50;
    if (P && before.alt) {
      h.push(700, 1500);
    } else if (top > 450) {
      h.push(top);
    }
    followProfile(
      handDrawnProfile(
        ground,
        h
          .filter((x) => x == 10 || !P || !before.alt || ground + x < P.n.at(-1).z + 200)
          .map((x) => {
            const [v, d] = P ? profileWind(P, ground + x) : [logProfile(x) * 10, 0];
            return {
              z: ground + x,
              v: Math.round(v * k),
              d: (Math.round(((d + before.t + 360) % 360) / 22.5) % 16) * 22.5,
            };
          }),
      ),
      settings.vr,
    );
  } else {
    followProfile(settings.pm);
  }
  profileMessage = '';
  scheduleUpdate();
}
// Shows the forecast, downloaded only if the place changed
function openForecast() {
  if (forecast.H.length && forecast.place == placeKey()) {
    return selectForecastHour(forecast.i);
  }
  loadForecast(forecast.m || 'arome');
}
// New zone: the forecast is requested again; a table entered by hand or received in a link is kept
function refreshProfileForZone() {
  if (settings.ref == 'h') {
    if (!settings.pm) {
      return openHandProfile({ k: settings.vm / 10, t: settings.deg });
    }
    if (settings.pm.fromLink) {
      delete settings.pm.fromLink;
    } else {
      profileMessage = tr('Profile kept from the previous area: check the ground altitude.');
    }
    return;
  }
  if (!settings.pf) {
    return openForecast();
  }
  if (settings.pf.fromLink) {
    delete settings.pf.fromLink;
    forecast = { H: [], m: '', place: '', i: 0 };
    return;
  }
  if (forecast.place != placeKey()) {
    forecast.H = [];
    loadForecast(settings.pf.src);
  }
}
const dayHourText = (t) =>
  new Date(t + 'Z').toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', timeZone: 'UTC' }) +
  tr(' to ') +
  (IS_ENGLISH ? t.slice(11, 16) : +t.slice(11, 13) + ' h');
// Texts of the wind-by-altitude panel
let unfoldedFor = 'p';
function updateProfileTexts() {
  const m = settings.ref == 'm';
  const h = settings.ref == 'h';
  const P = activeProfile();
  // the profile is folded, unless it has to be chosen or drawn
  if (unfoldedFor !== settings.ref) {
    unfoldedFor = settings.ref;
    if (m || h) {
      $('dprof').open = true;
    }
  }
  $('rp').textContent = $('ref').selectedOptions[0]?.textContent || '';
  $('met').hidden = !m;
  $('man').hidden = !h;
  $('fol').hidden = settings.ref != 'p' && settings.ref != 'b';
  $('fo').value = settings.fo;
  $('dial').toggleAttribute('hidden', h);
  $('vml').hidden = $('port').hidden = h;
  $('vbl').classList.toggle('seul', h);
  $('lvr').textContent = h ? tr('Gust at 10 m') : tr('Gust');
  if (m) {
    $('mm').value =
      settings.pf && !profileMessage ? settings.pf.src : forecast.m || settings.pf?.src || 'arome';
    $('mhl').hidden = !forecast.H.length;
    $('mh').max = Math.max(0, forecast.H.length - 1);
    $('mh').value = forecast.i;
    if (P?.t) {
      $('omh').value = dayHourText(P.t);
    }
  }
  const moving = m && P && (settings.vm != P.v0 || settings.deg != P.d0);
  $('mi').textContent =
    profileMessage ||
    (!P
      ? ''
      : (profileJob
          ? tr`Preview. Full computation for this wind: ${Math.round(profileJob.p * 100) + PERCENT}. `
          : '') +
        (m
          ? tr`${WEATHER_MODELS[P.src].name} forecast for ${dayHourText(P.t)}, at the centre of the area.`
          : '') +
        (moving
          ? ' ' +
            tr`You have changed it: the whole profile is multiplied by ${formatNumber(settings.vm / P.v0, 2)} and turned by ${Math.round(((settings.deg - P.d0 + 540) % 360) - 180)}°.`
          : ''));
  $('mi').hidden = !$('mi').textContent;
  drawProfileCurve();
  if (!h || !P || ($('mt').contains(document.activeElement) && $('mt').dataset.k == P.k)) {
    return;
  }
  $('mt').dataset.k = P.k;
  if (P.c.some((a) => a.d != P.c[0].d)) {
    $('md').checked = false;
  }
  if (document.activeElement != $('msol')) {
    $('msol').value = P.ground;
  }
  $('mt').innerHTML =
    `<span>${tr('Height, m')}</span><span>${tr('From')}</span><span>km/h</span><span></span>` +
    P.c
      .map((a, i) => ({ a, i }))
      .reverse()
      .map(
        ({ a, i }) =>
          `<input type="number" data-i="${i}" data-k="z" value="${a.z - P.ground}" step="10" aria-label="${tr('Height, m')}"${i ? '' : ' disabled'}><select data-i="${i}" data-k="d" aria-label="${tr('From')}">${DIRECTIONS.map((n, q) => `<option value="${q}"${q == Math.round(a.d / 22.5) % 16 ? ' selected' : ''}>${n}</option>`).join('')}</select><input type="number" data-i="${i}" data-k="v" value="${Math.round(a.v)}" min="0" max="250" aria-label="km/h">${i && P.c.length > 2 ? `<button data-x="${i}" aria-label="${tr('Delete this point')}">×</button>` : '<i></i>'}`,
      )
      .join('');
}
// ---- curve of the wind by height, far from the relief. By hand, the points can be dragged; between them the curve is smooth (smoothCurve(), in weather.js) ----
const CURVE_BOX = { W: 300, H: 210, g: 36, b: 22, d: 30, t: 8 };
let curveDrag = null;
function displayedProfile() {
  // {f(height) -> [km/h, direction], top, ground, pts}
  if (windGivenAtRidges()) {
    return null;
  }
  const P = curveDrag?.P || activeProfile();
  const k = curveDrag ? 1 : settings.ref == 'b' ? windUnit * settings.vm : settings.vm;
  const r = curveDrag ? 0 : settings.deg - (P?.d0 ?? 0);
  if (settings.ref == 'm' && !P) {
    return null;
  }
  const alt = profileByAltitude();
  const ground = P ? P.ground : 0;
  const f = (h) => {
    if (!P) {
      return [logProfile(h) * k, settings.deg];
    }
    const [v, d] = profileWind(P, ground + Math.max(h, 10));
    return [curveDrag ? v : (v * k) / P.v0, (d + r + 360) % 360];
  };
  return {
    f,
    P,
    alt,
    top: alt
      ? clamp(
          Math.max(P.n.at(-1).z - ground + (settings.ref == 'h' ? 100 : 0), highestGround - ground + 150),
          400,
          3500,
        )
      : 500,
    pts: settings.ref == 'h' ? P.c : [],
  };
}
// Height -> vertical position on the curve
const curveY = (h, top) =>
  CURVE_BOX.H - CURVE_BOX.b - (CURVE_BOX.H - CURVE_BOX.b - CURVE_BOX.t) * Math.sqrt(clamp(h, 0, top) / top);
// Speed -> horizontal position on the curve
const curveX = (v, mx) => CURVE_BOX.g + ((CURVE_BOX.W - CURVE_BOX.g - CURVE_BOX.d) * v) / mx;
// Draws the wind profile
function drawProfileCurve() {
  const V = displayedProfile();
  $('cbv').hidden = !V;
  if (!V) {
    return;
  }
  const { f, top, pts } = V;
  const c = [];
  for (let i = 0; i <= 60; i++) {
    c.push(10 + (top - 10) * (i / 60) ** 2);
  }
  const vs = c.map((h) => f(h)[0]);
  const mx = curveDrag
    ? curveDrag.mx
    : Math.max(
        30,
        Math.ceil((Math.max(...vs, ...pts.map((a) => a.v)) * (settings.ref == 'h' ? 1.35 : 1.1)) / 10) * 10,
      );
  const pas = mx > 120 ? 50 : mx > 50 ? 20 : 10;
  const L = [];
  const y = (h) => curveY(h, top).toFixed(1);
  const x = (v) => curveX(Math.min(v, mx), mx).toFixed(1);
  for (let v = 0; v <= mx; v += pas) {
    L.push(
      `<path class="gr" d="M${x(v)} ${CURVE_BOX.t}V${CURVE_BOX.H - CURVE_BOX.b}"/><text x="${x(v)}" y="${CURVE_BOX.H - 7}" text-anchor="middle">${v}</text>`,
    );
  }
  let ly = 1e9;
  for (const h of [10, 50, 100, 200, 300, 500, 1000, 1500, 2000, 3000]) {
    if (h <= top && ly - y(h) >= 13) {
      ly = +y(h);
      L.push(
        `<path class="gr" d="M${CURVE_BOX.g} ${y(h)}H${CURVE_BOX.W - CURVE_BOX.d}"/><text x="${CURVE_BOX.g - 5}" y="${ly + 4}" text-anchor="end">${h}</text>`,
      );
    }
  }
  if (V.alt) {
    const h = highestGround - V.P.ground;
    if (h > 40 && h < top) {
      L.push(
        `<path class="cr" d="M${CURVE_BOX.g} ${y(h)}H${CURVE_BOX.W - CURVE_BOX.d}"/><text class="cr" x="${CURVE_BOX.W - CURVE_BOX.d - 3}" y="${y(h) - 4}" text-anchor="end">${tr('highest terrain')}</text>`,
      );
    }
  }
  L.push(`<path class="co" d="M${c.map((h, i) => x(vs[i]) + ' ' + y(h)).join('L')}"/>`);
  const fl = (h, d) =>
    L.push(
      `<path class="fl" transform="translate(${CURVE_BOX.W - CURVE_BOX.d / 2 + 2} ${y(h)}) rotate(${d})" d="M0 -8V7M-4 2L0 8L4 2"/>`,
    );
  if (pts.length) {
    pts.forEach((a, i) => {
      const h = a.z - V.P.ground;
      fl(h, a.d);
      L.push(
        `<g class="po" data-i="${i}"><circle r="17" cx="${x(a.v)}" cy="${y(h)}"/><circle class="r" r="7" cx="${x(a.v)}" cy="${y(h)}"/></g>`,
      );
    });
  } else {
    for (const h of V.alt ? [10, 100, 300, 700, 1500, 2500] : [50, 300]) {
      if (h < top) {
        fl(h, f(h)[1]);
      }
    }
  }
  if (curveDrag) {
    const a = pts[curveDrag.i];
    const h = a.z - V.P.ground;
    const g = a.v > mx / 2;
    L.push(
      `<text class="va" x="${+x(a.v) + (g ? -13 : 13)}" y="${y(h) - 9}" text-anchor="${g ? 'end' : 'start'}">${Math.round(a.v)} km/h, ${Math.round(h)} m</text>`,
    );
  }
  $('cb').innerHTML = L.join('');
  $('cb').classList.toggle('ma', settings.ref == 'h');
  const q = (h) => Math.round(f(h)[0]);
  $('cb').setAttribute(
    'aria-label',
    tr`Wind by height, away from the terrain: ${q(10)} km/h at 10 m, ${q(100)} at 100 m, ${q(300)} at 300 m`,
  );
  $('cbt').textContent =
    settings.ref == 'h'
      ? tr(
          'Drag the points: right for more wind, up for higher. Heights in metres above the reference ground, speeds in km/h.',
        )
      : settings.ref == 'm'
        ? tr('Forecast wind by height above the model ground, in km/h.')
        : tr`Away from the terrain: ${q(10)} km/h at 10 m, ${q(50)} at 50 m, ${q(100)} at 100 m, ${q(300)} above 300 m. ${settings.ref == 'b' ? tr('The shape is assumed: the station only sets the strength.') : tr('The terrain then adds its own speed-up and shelter.')}`;
}
// Height and speed under the pointer
const readCurvePointer = (e) => {
  const b = $('cb').getBoundingClientRect();
  const X = ((e.clientX - b.left) / b.width) * CURVE_BOX.W;
  const Y = ((e.clientY - b.top) / b.height) * CURVE_BOX.H;
  const q = clamp((CURVE_BOX.H - CURVE_BOX.b - Y) / (CURVE_BOX.H - CURVE_BOX.b - CURVE_BOX.t), 0, 1);
  return [
    clamp((X - CURVE_BOX.g) / (CURVE_BOX.W - CURVE_BOX.g - CURVE_BOX.d), 0, 1) * curveDrag.mx,
    q * q * curveDrag.top,
  ];
};
$('cb').onpointerdown = (e) => {
  const g = e.target.closest('.po');
  if (!g || settings.ref != 'h') {
    return;
  }
  e.preventDefault();
  const V = displayedProfile();
  const vs = V.pts.map((a) => a.v);
  curveDrag = {
    i: +g.dataset.i,
    top: V.top,
    mx: Math.max(30, Math.ceil((Math.max(...vs) * 1.35) / 10) * 10),
    P: { ...settings.pm, c: settings.pm.c.map((a) => ({ ...a })) },
  };
  $('cb').setPointerCapture(e.pointerId);
  drawProfileCurve();
};
$('cb').onpointermove = (e) => {
  if (!curveDrag) {
    return;
  }
  const [v, h] = readCurvePointer(e);
  const { i, P } = curveDrag;
  const c = P.c;
  const a = c[i];
  const p = h > 500 ? 50 : h > 100 ? 10 : 5;
  a.v = Math.round(v);
  if (i) {
    a.z =
      P.ground +
      clamp(
        Math.round(h / p) * p,
        c[i - 1].z - P.ground + 5,
        (c[i + 1] ? c[i + 1].z - P.ground : curveDrag.top + 5) - 5,
      );
  }
  P.n = smoothCurve(P.ground, c);
  drawProfileCurve();
};
$('cb').onpointerup = () => {
  if (!curveDrag) {
    return;
  }
  const c = curveDrag.P.c;
  curveDrag = null;
  editProfile((P) => {
    P.c = c;
  });
};
$('cb').onpointercancel = () => {
  curveDrag = null;
  drawProfileCurve();
};
// The wind setting and the gusts follow any change of the curve
function editProfile(f) {
  const P = { ...settings.pm, c: settings.pm.c.map((a) => ({ ...a })) };
  const r = settings.vr - settings.vm;
  f(P);
  P.c[0].z = P.ground + 10;
  P.c = [
    P.c[0],
    ...P.c
      .slice(1)
      .filter((a) => a.z > P.ground + 10)
      .sort((a, b) => a.z - b.z),
  ];
  if (P.c.length < 2) {
    P.c.push({ ...P.c[0], z: P.ground + 300 });
  }
  profileMessage = '';
  followProfile(handDrawnProfile(P.ground, P.c), Math.max(P.c[0].v, 3) + r);
  scheduleUpdate();
}
$('mt').onchange = (e) => {
  const { i, k } = e.target.dataset;
  const v = +e.target.value;
  if (i == null || e.target.value === '' || !Number.isFinite(v)) {
    return;
  }
  e.target.blur();
  editProfile((P) => {
    if (k == 'd' && $('md').checked) {
      for (const a of P.c) {
        a.d = v * 22.5;
      }
    } else {
      P.c[i][k] =
        k == 'd' ? v * 22.5 : k == 'v' ? clamp(v, 0, 250) : P.ground + clamp(Math.round(v), 11, 3500);
    }
  });
};
$('mt').onclick = (e) => {
  const i = e.target.dataset.x;
  if (i) {
    editProfile((P) => P.c.splice(i, 1));
  }
};
$('msol').onchange = (e) => {
  const v = +e.target.value;
  if (e.target.value === '' || !Number.isFinite(v) || !settings.pm) {
    return;
  }
  e.target.blur();
  editProfile((P) => {
    const a = P.ground;
    P.ground = clamp(Math.round(v), 0, 4000);
    for (const x of P.c) {
      x.z += P.ground - a;
    }
  });
};
$('ma').onclick = () => {
  if (settings.pm.c.length < 12) {
    editProfile((P) => {
      let g = 0;
      let k = 1;
      const s = (a) => Math.sqrt(a.z - P.ground);
      P.c.forEach((a, i) => {
        if (i && s(a) - s(P.c[i - 1]) > g) {
          g = s(a) - s(P.c[i - 1]);
          k = i;
        }
      });
      const a = P.c[k - 1];
      const b = P.c[k];
      const h = Math.round(((s(a) + s(b)) / 2) ** 2 / 10) * 10;
      const [v, d] = profileWind(P, P.ground + h);
      P.c.splice(k, 0, { z: P.ground + h, v: Math.round(v), d: (Math.round(d / 22.5) % 16) * 22.5 });
    });
  }
};
$('msi').onclick = () => {
  $('md').checked = true;
  openHandProfile({ isNew: true, k: settings.vm / 10, t: settings.deg });
};
$('md').onchange = (e) => {
  if (e.target.checked) {
    editProfile((P) => {
      const d = P.c.at(-1).d;
      for (const a of P.c) {
        a.d = d;
      }
    });
  }
};
$('mm').onchange = (e) => {
  const m = e.target.value;
  if (m == forecast.m && forecast.H.length && forecast.place == placeKey()) {
    selectForecastHour(forecast.i);
  } else {
    loadForecast(m);
  }
};
$('mh').oninput = (e) => selectForecastHour(+e.target.value);
