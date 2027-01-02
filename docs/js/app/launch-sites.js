// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Search for slopes that lift, and wind dial.

// ---- favourable sites ----
let siteSearch = null;
let scanId = 0;
// Lift of the whole zone for 16 wind directions
async function scanDirections() {
  // 16 directions, one per frame to keep the page smooth
  if (!S || siteSearch) {
    return;
  }
  const id = ++scanId;
  const my = (siteSearch = { dirs: [] });
  const T = previewWind;
  const B = baseWind;
  $('busy').firstChild.data = tr('Scanning 16 wind directions');
  $('busy').hidden = false;
  for (let q = 0; q < 16; q++) {
    my.dirs.push(scanDirection(Z, N, dx, T, q, surroundings, B));
    showProgress('busy', (q + 1) / 16);
    await new Promise((r) => setTimeout(r));
    if (id != scanId || siteSearch != my) {
      return;
    }
  }
  my.sl = slopeProperties(Z, N, dx);
  $('busy').hidden = true;
  groupSites();
}
// Groups the points that lift into sites, with the filters of the page
function groupSites() {
  if (!siteSearch?.sl) {
    return;
  }
  const r = findSites(siteSearch.dirs, siteSearch.sl, N, dx, {
    d: settings.fd,
    p: settings.fp,
    r: settings.fr,
    max: site.size > 10000 ? 30 : 15,
  });
  siteSearch.sites = r.sites;
  siteSearch.id = r.id;
  siteSearch.A = r.R.map((v, c) => (r.id[c] ? v : 0));
  siteSearch.M = Float32Array.from(r.id, (v) => (v ? 1 : 0));
  groupBreezeSites();
  drawMap();
  updateTexts();
}
// Slopes that lift with the breeze alone: more than 0.7 m/s at 50 m above ground, with the same
// filters on height and steepness
const BREEZE_LIFT = 0.7;
function groupBreezeSites() {
  if (!siteSearch?.sl) {
    return;
  }
  siteSearch.B = null;
  if (!breezesActive() || !breezes?.smp) {
    return;
  }
  breezes.L ??= breezeLeeSources(Z, N, dx, breezes.smp);
  const W = new Float32Array(N * N);
  const V = new Float32Array(N * N);
  const q = [0, 0, 0];
  const w = [0, 0, 0, 0, 0];
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      breezes.smp(i, j, Z[c] + EVAL_HEIGHT, q);
      if (q[2] < BREEZE_LIFT * 0.8) {
        continue;
      }
      breezeWakeAt(Z, N, dx, breezes.L, i, j, Z[c] + EVAL_HEIGHT, w, 4000);
      const f = 1 - SHELTER_LOSS * w[4];
      W[c] = q[2] * f;
      V[c] = Math.hypot(q[0], q[1]) * f * 3.6;
    }
  }
  const empty = new Float32Array(N * N);
  const r = findSites(
    Array.from({ length: 16 }, (_, k) => (k ? empty : W)),
    siteSearch.sl,
    N,
    dx,
    { d: settings.fd, p: settings.fp, r: BREEZE_LIFT },
  );
  siteSearch.B = {
    M: Float32Array.from(r.id, (v) => (v ? 1 : 0)),
    sites: r.sites
      .sort((a, b) => b.R - a.R)
      .slice(0, 8)
      .map((x, k) => {
        const i = x.c % N;
        const j = (x.c / N) | 0;
        breezes.smp(i, j, Z[x.c] + EVAL_HEIGHT, q);
        return {
          ...x,
          name: 'ABCDEFGH'[k],
          v: V[x.c],
          from: DIRECTIONS[Math.round(((Math.atan2(-q[0], q[1]) / RAD + 360) % 360) / 22.5) % 16],
          up: worstRisk(i, j, Z[x.c] + EVAL_HEIGHT)[0],
        };
      }),
  };
}
// Lift of a site for the wind as set, m/s
function currentLift(x) {
  const c = settings.deg / 22.5;
  const a = Math.floor(c) % 16;
  const f = c - Math.floor(c);
  return (((x.eff[a] * (1 - f) + x.eff[(a + 1) % 16] * f) * settings.vm) / 3.6) * (windUnit || 1);
}
const directionName = (q) => DIRECTIONS[q % 16];
// Directions that give at least 60% of the best lift, as text
function favourableSector(x) {
  const ok = (q) => x.eff[(q + 16) % 16] >= 0.6 * x.R;
  let a = x.q;
  let b = x.q;
  while (b - a < 15 && ok(a - 1)) {
    a--;
  }
  while (b - a < 15 && ok(b + 1)) {
    b++;
  }
  return a == b ? directionName(x.q) : directionName((a + 16) % 16) + tr(' to ') + directionName(b % 16);
}
// Numbers of the sites on the map
function drawSiteMarks(g, s, D) {
  if (siteSearch.B) {
    g.lineWidth = 3 * D;
    g.strokeStyle = '#0b6fb8';
    g.setLineDash([7 * D, 4 * D]);
    drawContour(g, siteSearch.B.M, 0.5, s);
    g.setLineDash([]);
  }
  g.lineWidth = 2 * D;
  g.strokeStyle = '#3a0638';
  drawContour(g, siteSearch.M, 0.5, s);
  g.textAlign = 'center';
  for (const x of siteSearch.B?.sites || []) {
    const X = (x.c % N) * s;
    const Y = ((x.c / N) | 0) * s;
    const R = 12 * D;
    g.fillStyle = '#0b6fb8';
    g.fillRect(X - R, Y - R, 2 * R, 2 * R);
    g.lineWidth = 2 * D;
    g.strokeStyle = '#fff';
    g.strokeRect(X - R, Y - R, 2 * R, 2 * R);
    g.fillStyle = '#fff';
    g.font = `700 ${14 * D}px "Hanken Grotesk",sans-serif`;
    g.fillText(x.name, X, Y + 5 * D);
  }
  for (const x of siteSearch.sites) {
    const X = (x.c % N) * s;
    const Y = ((x.c / N) | 0) * s;
    const [a, b] = windVector(x.q * 22.5);
    const R = 13 * D;
    const l = 30 * D;
    for (const [w, c] of [
      [7 * D, '#fff'],
      [3.5 * D, '#15212b'],
    ]) {
      g.strokeStyle = g.fillStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(X - a * (R + l), Y - b * (R + l));
      g.lineTo(X - a * (R + 7 * D), Y - b * (R + 7 * D));
      g.stroke();
      const h = c == '#fff' ? 11 * D : 8 * D;
      const px = X - a * (R + 1 * D);
      const py = Y - b * (R + 1 * D);
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px - a * h - b * h * 0.6, py - b * h + a * h * 0.6);
      g.lineTo(px - a * h + b * h * 0.6, py - b * h - a * h * 0.6);
      g.fill();
    }
    g.beginPath();
    g.arc(X, Y, R, 0, 7);
    g.fillStyle = '#15212b';
    g.fill();
    g.lineWidth = 2 * D;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `700 ${14 * D}px "Hanken Grotesk",sans-serif`;
    g.fillText(x.k, X, Y + 5 * D);
  }
  g.textAlign = 'left';
}
// Small wind rose of a site
function sectorRose(x) {
  const p = (a, R) =>
    [Math.sin((a * Math.PI) / 180) * R, -Math.cos((a * Math.PI) / 180) * R].map((v) => v.toFixed(1));
  let h = '<circle r="28" fill="none" stroke="var(--line)"/>';
  x.eff.forEach((v, q) => {
    const R = clamp(v / x.R, 0, 1) * 28;
    if (R > 3) {
      h += `<path d="M0 0L${p(q * 22.5 - 10, R)}A${R.toFixed(1)} ${R.toFixed(1)} 0 0 1 ${p(q * 22.5 + 10, R)}Z" fill="#d9482f" opacity="${(0.35 + (0.6 * v) / x.R).toFixed(2)}"/>`;
    }
  });
  return `<svg viewBox="-30 -30 60 60" aria-hidden="true">${h}<path d="M0-30V-25" stroke="var(--ink)" stroke-width="2"/></svg>`;
}
// Text of the "Sites" tab
function updateSiteList() {
  const on = settings.layer == 'f';
  $('sites').hidden = !on;
  if (!on) {
    return;
  }
  const act = breezesActive();
  $('sbh').hidden = $('sbl').hidden = !act;
  if (act) {
    const B = siteSearch?.B;
    $('sbl').innerHTML = !B
      ? `<p>${breezeBusy || !breezes ? tr('Computing the breeze…') : tr('Searching…')}</p>`
      : B.sites.length
        ? B.sites
            .map(
              (x, k) =>
                `<button class="sr sb" data-k="${k}"><i>${x.name}</i><div><b>${tr`${fromDirection(x.from)} breeze`}</b><span>${x.up >= 1 ? tr`${LEVEL_NAMES[x.up | 0].toLowerCase()} with the wind as set` : tr('50 m above ground')}</span></div><div><b>${signedNumber(x.R)} m/s</b><span>${x.R >= SINK_RATE ? tr('vertical air, keeps you up') : tr('vertical air, helps but not enough')}</span></div><div><b>${Math.round(x.v)} km/h</b><span>${tr('breeze at the point')}</span></div><div><b>${Math.round(x.D / 5) * 5} m</b><span>${tr('height difference')}</span></div><div><b>${Math.round(x.P)}°</b><span>${tr('average slope')}</span></div></button>`,
            )
            .join('')
        : '<p>' +
          tr('No slope is soarable with the breeze alone at this time. Set the valley wind if you know it.') +
          '</p>';
  }
  $('fd').value = settings.fd;
  $('fp').value = settings.fp;
  $('fr2').value = settings.fr;
  $('fs').value = settings.fs;
  $('ofd').value = settings.fd + ' m';
  $('ofp').value = settings.fp + '°';
  $('ofr').value = formatNumber(settings.fr, 2);
  if (!siteSearch?.sites) {
    $('sl').textContent = '';
    return;
  }
  const here = siteSearch.id[Math.round(settings.y) * N + Math.round(settings.x)];
  const L = siteSearch.sites
    .map((x) => ({
      ...x,
      now: currentLift(x) + breezeAt(x.c % N, (x.c / N) | 0, Z[x.c] + EVAL_HEIGHT)[2],
      up: riskAt(x.c % N, (x.c / N) | 0, Z[x.c] + EVAL_HEIGHT, x.q * 22.5, [])[0],
    }))
    .sort((a, b) => b[settings.fs] - a[settings.fs]);
  $('sl').innerHTML = L.length
    ? L.map(
        (x) =>
          `<button class="sr" data-k="${x.k}" aria-pressed="${x.k == here}"><i>${x.k}</i>${sectorRose(x)}<div><b>${tr`${directionName(x.q)} wind`}</b><span>${tr`works from ${favourableSector(x)}`}${x.up >= 1 ? tr`, ${LEVEL_NAMES[x.up | 0].toLowerCase()}: wake of terrain upwind` : ''}</span></div><div><b>${Math.round(x.D / 5) * 5} m</b><span>${tr('height difference')}</span></div><div><b>${Math.round(x.P)}°</b><span>${tr('average slope, foot to ridge')}</span></div><div><b>${formatNumber(x.R, 2)}</b><span>${tr`efficiency, minimum wind ${Math.ceil((1.5 / x.R) * 3.6)} km/h`}</span></div><div><b>${signedNumber(x.now)} m/s</b><span>${tr`${breezesActive() && breezes?.smp ? tr('wind as set plus breeze') : tr('with the wind as set')}, ${Math.round(x.W / 50) * 50} m wide face`}</span></div><div><b>${Math.round(x.note)}</b><span>${tr('score out of 100')}</span></div></button>`,
      ).join('')
    : '<p>' +
      tr(
        'No slope passes these filters. Lower the minimum height difference, slope or efficiency, or choose another area.',
      ) +
      '</p>';
}
$('sbl').onclick = (e) => {
  const b = e.target.closest('.sr');
  if (!b) {
    return;
  }
  const x = siteSearch.B.sites[b.dataset.k];
  settings.x = x.c % N;
  settings.y = (x.c / N) | 0;
  scheduleUpdate();
};
$('sl').onclick = (e) => {
  const b = e.target.closest('.sr');
  if (!b) {
    return;
  }
  const x = siteSearch.sites[b.dataset.k - 1];
  settings.x = x.c % N;
  settings.y = (x.c / N) | 0;
  settings.deg = x.q * 22.5;
  scheduleUpdate();
};
for (const [i, k] of [
  ['fd', 'fd'],
  ['fp', 'fp'],
  ['fr2', 'fr'],
]) {
  $(i).oninput = (e) => {
    settings[k] = +e.target.value;
    groupSites();
  };
}
$('fs').onchange = (e) => {
  settings.fs = e.target.value;
  updateSiteList();
};
// ---- dial ----
function computePetals() {
  const v = [];
  if (!S) {
    return v;
  }
  const z = altitudeAt(settings.x, settings.y);
  for (let q = 0; q < 16; q++) {
    const [a, b] = windVector(q * 22.5);
    shownWind(settings.x, settings.y, z, a, b, windOut);
    let w = windOut[2];
    if (w < 0) {
      w = 0;
    }
    v.push(w);
  }
  return v;
}
let petalValues = [];
// Wind dial, with the directions that suit the chosen point
function drawDial() {
  const p = (a, R) =>
    [Math.sin((a * Math.PI) / 180) * R, -Math.cos((a * Math.PI) / 180) * R].map((v) => v.toFixed(1));
  const mx = Math.max(0.3, ...petalValues);
  let h = '<circle r="92" fill="var(--soft)" stroke="var(--line)"/>';
  petalValues.forEach((v, q) => {
    const R = (v / mx) * 88;
    if (R > 4) {
      h += `<path d="M0 0L${p(q * 22.5 - 10, R)}A${R} ${R} 0 0 1 ${p(q * 22.5 + 10, R)}Z" fill="#d9482f" opacity="${(0.3 + (0.65 * v) / mx).toFixed(2)}"/>`;
    }
  });
  [
    [DIRECTIONS[0], 0],
    [DIRECTIONS[4], 90],
    [DIRECTIONS[8], 180],
    [DIRECTIONS[12], 270],
  ].forEach(([t, a]) => {
    const [x, y] = p(a, 107);
    h += `<text x="${x}" y="${+y + 5}" text-anchor="middle" font-size="16" font-weight="700" fill="var(--ink)">${t}</text>`;
  });
  h += `<g transform="rotate(${settings.deg})"><path d="M0-76V-30" stroke="var(--ink)" stroke-width="5"/><path d="M0-14L-11-36H11Z" fill="var(--ink)"/><circle cy="-78" r="11" fill="var(--acc)"/></g>`;
  $('dial').innerHTML = h;
  $('dial').setAttribute('aria-valuenow', settings.deg);
  $('dial').setAttribute(
    'aria-valuetext',
    tr`${DIRECTIONS[Math.round(settings.deg / 22.5) % 16]} ${settings.deg} degrees`,
  );
}
