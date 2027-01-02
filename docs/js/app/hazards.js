// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Risk zones: map, list of causes, Venturi effect, advice for thermals in the lee.

// ---- risk zones ----
// Venturi: estimated wind (km/h, gust) where a valley narrows, from the wind of the map and the width
// of the valley
const VENTURI_STEPS = [25, 30, TRIM_SPEED];
// Unit vector of the wind shown on the map; false outside the zone or without wind
function flowDirectionAt(x, y, q) {
  if (x < 0 || y < 0 || x > N - 1 || y > N - 1) {
    return false;
  }
  const u = bilinear(fields.U, N, x, y);
  const v = bilinear(fields.V, N, x, y);
  const m = Math.hypot(u, v);
  if (!(m > 0.03)) {
    return false;
  }
  q[0] = u / m;
  q[1] = v / m;
  return true;
}
// Narrowing of a valley at this point, null if there is none
function venturiAt(x, y, z) {
  const q = [0, 0];
  if (!fields.U || !flowDirectionAt(x, y, q)) {
    return null;
  }
  const r = valleyNarrowing(groundAt, dx, x, y, z, q[0], q[1], flowDirectionAt);
  if (!r) {
    return null;
  }
  const g = (a, b) => bilinear(fields.G, N, clamp(a, 0, N - 1), clamp(b, 0, N - 1)) || 0;
  r.v0 = g(r.upstream.x, r.upstream.y);
  r.v = Math.max(g(x, y), r.f * r.v0);
  r.r = levelIndex(r.v, VENTURI_STEPS);
  return r;
}
let riskFields = null;
let riskTimer = 0;
let riskId = 0;
// Colour of a risk level
const levelCss = (l) => `rgb(${LEVEL_COLORS[l]})`;
// Worst risk at each point of the map, then list of the main danger zones
async function computeRiskMap() {
  if (!S) {
    return;
  }
  const token = ++riskId;
  const ok = () => token == riskId && S;
  stopWakes();
  const degs = windDirections();
  let FF = null;
  const bar = setTimeout(() => {
    if (ok() && !FF) {
      showProgress('rbr', 0);
      $('rbr').hidden = false;
    }
  }, 250);
  try {
    FF = await wakesForDirections(degs, (p) => {
      if (ok()) {
        showProgress('rbr', p);
      }
    });
  } catch {}
  clearTimeout(bar);
  if (!ok()) {
    return;
  }
  $('rbr').hidden = true;
  let t = performance.now();
  const A = new Float32Array(N * N);
  const C = new Uint8Array(N * N);
  const H = new Float32Array(N * N);
  const T = new Float32Array(N * N);
  const G = new Float32Array(N * N);
  const W = new Float32Array(N * N);
  const q = [];
  const pv = Math.max(1, Math.round(100 / dx));
  const nv = Math.floor((N - 1) / pv) + 1;
  const VF = new Float32Array(nv * nv);
  const VV = new Float32Array(nv * nv);
  for (let j = 0, c = 0; j < nv; j++) {
    for (let i = 0; i < nv; i++, c++) {
      const x = i * pv;
      const y = j * pv;
      const z = altitudeAt(x, y);
      const bord = 300 / dx;
      const v =
        z < bilinear(Z, N, x, y) + 5 || x < bord || y < bord || x > N - 1 - bord || y > N - 1 - bord
          ? null
          : venturiAt(x, y, z);
      if (v) {
        VF[c] = v.f;
        VV[c] = v.v;
      }
    }
    if (N > 201 && performance.now() - t > 25) {
      if (await yieldToPage(ok)) {
        return;
      }
      t = performance.now();
    }
  }
  const vf = blur(VF, nv, 1);
  const vv = blur(VV, nv, 1);
  const VA = new Float32Array(N * N);
  for (let j = 0, c = 0; j < N; j++) {
    for (let i = 0; i < N; i++, c++) {
      const z = altitudeAt(i, j);
      if (z < Z[c] + 5) {
        A[c] = NaN;
        continue;
      }
      let fa = 0;
      let fv = 0;
      let fr0 = 1;
      for (let e = 0; e < degs.length; e++) {
        riskAt(i, j, z, degs[e], q, FF?.[e], c);
        if (q[8] > fa) {
          fa = q[8];
          fv = q[7];
          fr0 = q[9];
        }
        if (q[0] > A[c]) {
          A[c] = q[0];
          C[c] = q[3];
          H[c] = q[4];
          T[c] = q[1];
          G[c] = q[2];
          W[c] = q[5];
        }
      }
      VA[c] = bilinear(vf, nv, i / pv, j / pv);
      if (VA[c] > 1.1) {
        const v = bilinear(vv, nv, i / pv, j / pv);
        const e = levelIndex(v, VENTURI_STEPS);
        if (e > A[c]) {
          A[c] = e;
          C[c] = 5;
          T[c] = v;
          G[c] = VA[c];
          H[c] = W[c] = 0;
        }
      }
      if (fa > A[c]) {
        A[c] = fa;
        C[c] = 6;
        T[c] = fv;
        G[c] = fr0;
        H[c] = W[c] = 0;
      }
      if (i == N - 1 && N > 201 && performance.now() - t > 25) {
        if (await yieldToPage(ok)) {
          return;
        }
        t = performance.now();
      }
    }
  }
  const valueType = (c) => Math.max(C[c], 4);
  const id = new Int16Array(N * N);
  const out = [];
  const near = [1, -1, N, -N]; // zones in one piece, probable danger and above
  for (let c0 = 0; c0 < N * N; c0++) {
    if (id[c0] || !(A[c0] >= 2)) {
      continue;
    }
    const k = out.length + 1;
    const cs = [c0];
    id[c0] = k;
    for (let h = 0; h < cs.length; h++) {
      const c = cs[h];
      const x = c % N;
      for (const d of near) {
        const e = c + d;
        if (
          e < 0 ||
          e >= N * N ||
          (d == 1 && x == N - 1) ||
          (d == -1 && !x) ||
          id[e] ||
          !(A[e] >= 2) ||
          valueType(e) != valueType(c0)
        ) {
          continue;
        }
        id[e] = k;
        cs.push(e);
      }
    }
    const ha = (cs.length * dx * dx) / 1e4;
    if (ha < (C[c0] == 5 ? 10 : 2)) {
      out.push(null);
      continue;
    }
    const n = [0, 0, 0, 0, 0, 0, 0];
    for (const c of cs) {
      n[C[c]]++;
    }
    const cause = n.indexOf(Math.max(...n));
    const mine = cs.filter((c) => C[c] == cause);
    const P = (F, p, L = cs) => {
      const v = L.map((c) => F[c]).sort((a, b) => a - b);
      return v[Math.min(v.length - 1, Math.floor(p * v.length))];
    };
    let mx = 0;
    let my = 0;
    for (const c of cs) {
      mx += c % N;
      my += (c / N) | 0;
    }
    mx /= cs.length;
    my /= cs.length;
    const at = cs.reduce((b, c) =>
      Math.hypot((c % N) - mx, ((c / N) | 0) - my) < Math.hypot((b % N) - mx, ((b / N) | 0) - my) ? c : b,
    );
    out.push({
      c: at,
      cs,
      ha,
      cause,
      severity: P(A, 0.8) | 0,
      H: P(H, 0.8, mine),
      s: P(T, 0.9, mine),
      L: P(G, cause >= 5 ? 0.9 : 0.6, mine),
      w: P(W, 0.1),
    });
  }
  const z = out
    .filter(Boolean)
    .sort((a, b) => b.severity - a.severity || b.ha - a.ha)
    .slice(0, site.size > 10000 ? 18 : 9);
  z.forEach((x, i) => {
    x.k = i + 1;
    if (x.cause >= 5) {
      return;
    }
    const p = Math.max(1, (x.cs.length / 20) | 0);
    const v = x.cs
      .filter((_, i) => i % p == 0)
      .map((c) => disturbedHeight(c % N, (c / N) | 0))
      .sort((a, b) => a - b);
    x.top = v[Math.floor(0.9 * (v.length - 1))];
  });
  riskFields = { A, z, VA };
}
// Sentence that explains a danger
const causeText = (x) =>
  x.cause == 1
    ? tr`In the lee of ${Math.round(x.H / 10) * 10} m terrain`
    : x.cause == 2
      ? tr('Behind a cliff edge')
      : x.cause == 5
        ? tr('Venturi: the valley narrows')
        : x.cause == 6
          ? x.L >= 1.15
            ? tr('Wind too strong, sped up by the terrain')
            : tr('Wind too strong')
          : x.cause == 4
            ? tr`Breeze rotor, ${Math.round(x.H / 10) * 10} m terrain`
            : tr('Strong sink');
// Numbers of the danger zones and hatching of the narrow valleys
function drawRiskMarks(g, s, D) {
  g.lineWidth = 2 * D;
  g.strokeStyle = '#5a0713';
  drawContour(g, riskFields.A, 2, s);
  g.lineWidth = 2.5 * D;
  g.strokeStyle = '#5b1fa8';
  g.setLineDash([8 * D, 5 * D]);
  drawContour(g, riskFields.VA, 1.1, s);
  g.setLineDash([]);
  g.textAlign = 'center';
  for (const x of riskFields.z) {
    const X = (x.c % N) * s;
    const Y = ((x.c / N) | 0) * s;
    g.beginPath();
    g.arc(X, Y, 13 * D, 0, 7);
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
// Computes the risk map again once the settings stop moving
function requestRiskMap() {
  clearTimeout(riskTimer);
  riskId++;
  if (settings.layer == 'd' && S) {
    if (N > 201 && riskFields) {
      riskFields = null;
      drawMap();
      updateTexts();
    }
    riskTimer = setTimeout(async () => {
      await computeRiskMap();
      if (riskFields) {
        drawMap();
        updateTexts();
        computeVolumes();
      }
    }, 60);
  } else {
    $('rbr').hidden = true;
  }
  update3D();
  clearTimeout(volumeTimer);
  if ('wt'.includes(settings.layer) && is3DShown()) {
    volumeTimer = setTimeout(computeVolumes, 150);
  }
}
// List of directions (16 flags) as text
function directionArcs(v) {
  // continuous sectors of directions, e.g. "NE to SE"
  if (v.every(Boolean)) {
    return tr('all directions');
  }
  if (!v.some(Boolean)) {
    return '';
  }
  const out = [];
  const a0 = v.findIndex((x, i) => x && !v[(i + 15) % 16]);
  for (let n = 0, i = a0; n < 16; n++, i = (i + 1) % 16) {
    if (v[i] && !v[(i + 15) % 16]) {
      let e = i;
      while (v[(e + 1) % 16]) {
        e = (e + 1) % 16;
      }
      out.push(e == i ? DIRECTIONS[i] : DIRECTIONS[i] + tr(' to ') + DIRECTIONS[e]);
    }
  }
  return out.join(', ');
}
// Risk at the chosen point, at least 5 m above ground
function pointRisk() {
  const zg = bilinear(Z, N, settings.x, settings.y);
  const z = Math.max(altitudeAt(settings.x, settings.y), zg + 5);
  return worstRisk(settings.x, settings.y, z);
}
// Conditions for looking for a thermal in the lee, from the article by Marc Boyer (Parapente Mag
// 162). null if the point is not in the lee
function leeThermalAdvice(x, y, z) {
  if (!settings.vm) {
    return null;
  }
  const [a, b] = windVector(settings.deg);
  wakeAt(Z, N, dx, leeSourcesFor(settings.deg), x, y, z, wakeOut, wakeReach());
  const pa = shownWind.part ? shownWind.part(x, y, z, a, b) : 1;
  const shelter = Math.min(pa, 1 - SHELTER_LOSS * wakeOut[4]);
  if (!(wakeOut[2] == 1 && wakeOut[0] > 0.04) && shelter > 0.6) {
    return null;
  }
  const zg = bilinear(Z, N, x, y);
  const h = z - zg;
  const H = wakeOut[2] == 1 ? wakeOut[3] : 0;
  const vc = wakeOut[6] * windUnit * settings.vm;
  const reg = windGivenAtRidges() || hasProfile() ? windAloft() : settings.vm / ALOFT_FACTOR;
  const W = breezes?.W && breezesActive() ? bilinear(breezes.W, N, x, y) : null;
  const q = [];
  q.push([
    H || pa < 0.6 ? H >= 200 || pa < 0.4 : false,
    tr('Sheltering terrain'),
    H ? tr`${Math.round(H / 10) * 10} m high upwind` : tr('massif upwind'),
  ]);
  if (vc) {
    q.push([vc <= 20, tr('Wind on the nearby ridge: 20 km/h at most'), tr`about ${Math.round(vc)} km/h`, 1]);
  }
  q.push([reg <= 50, tr('Wind over the massif: 50 km/h at most'), tr`about ${Math.round(reg)} km/h aloft`]);
  q.push([
    settings.js == 'instable' ? true : settings.js == 'moyen' ? null : false,
    tr('Unstable air'),
    { stable: tr('set to stable'), moyen: tr('set to medium'), instable: tr('set to unstable') }[settings.js],
  ]);
  q.push([
    W == null ? null : W >= 1.2,
    tr('Well-established convection'),
    W == null ? tr('tick breezes to compute it') : tr`${formatNumber(W)} m/s thermals`,
    1,
  ]);
  q.push([h >= 80, tr('At least 80 m above ground'), tr`${Math.round(h)} m above the ground`]);
  q.push([
    shelter <= 0.35,
    tr('Low layer cut off from the synoptic wind'),
    tr`about ${Math.round(shelter * 100)}% of it remains`,
  ]);
  return q;
}
// Text of the "Risk" tab
function updateRiskList() {
  const on = settings.layer == 'd';
  $('risks').hidden = !on;
  $('va').checked = settings.va;
  const al = $('al');
  if (!S) {
    al.hidden = true;
    return;
  }
  const zp = Math.max(altitudeAt(settings.x, settings.y), bilinear(Z, N, settings.x, settings.y) + 5);
  const vt = venturiAt(settings.x, settings.y, zp);
  const advance =
    vt &&
    (vt.v >= TRIM_SPEED
      ? tr('Facing the wind, you go backwards at hands-up speed.')
      : tr`Facing the wind, you have about ${Math.round(TRIM_SPEED - vt.v)} km/h left at hands-up speed.`);
  const p = pointRisk();
  const pv = vt && vt.r > p[0];
  const f = strongestWindAt(settings.x, settings.y, zp);
  const l0 = pv ? vt.r : p[0];
  const pf = f[8] > l0;
  const l = Math.max(l0, f[8]) | 0;
  const dit = tr`wind estimated at ${Math.round(f[7])} km/h in gusts, ${'×' + formatNumber(f[9])} ${windGivenAtRidges() ? tr('compared with the ridge-height wind') : tr('compared with open ground')}. ${f[7] >= TRIM_SPEED ? tr('Facing the wind, you go backwards at hands-up speed.') : tr`Facing the wind, you have about ${Math.round(TRIM_SPEED - f[7])} km/h left at hands-up speed.`}`;
  al.hidden = l < 1;
  if (l) {
    al.style.background = levelCss(l);
    al.style.color = l > 2 ? '#fff' : '#1a1005';
    al.textContent = pf
      ? tr`${LEVEL_NAMES[l]} at the chosen point: ${dit}`
      : (pv
          ? tr`${LEVEL_NAMES[l]} at the chosen point: venturi, gusts estimated at ${Math.round(vt.v)} km/h in the narrows, against ${Math.round(vt.v0)} at the entrance. ${advance}`
          : tr`${LEVEL_NAMES[l]} at the chosen point: ${p[3] == 3 ? tr`air sinking at ${signedNumber(p[5])} m/s in gusts.` : tr`${p[3] == 2 ? tr('behind a cliff edge') : p[3] == 4 ? tr('breeze rotor') : tr('in the lee')}${p[3] == 2 ? '' : tr` of ${Math.round(p[4] / 10) * 10} m terrain, ${p[6] < 950 ? Math.round(p[6] / 50) * 50 + ' m' : formatNumber(p[6] / 1e3) + ' km'} downwind`}, ${formatNumber(p[1])} m/s turbulence in gusts.`}`) +
        (!pv && f[8] >= 2 ? ' ' + tr`Also, ${dit}` : '');
  }
  if (!on) {
    return;
  }
  const zg = bilinear(Z, N, settings.x, settings.y);
  const z = Math.max(altitudeAt(settings.x, settings.y), zg + 5);
  const v = DIRECTIONS.map((_, q) => {
    const r = riskAt(settings.x, settings.y, z, q * 22.5, []);
    return Math.max(r[0], r[8]);
  });
  const P = (a, R) =>
    [Math.sin((a * Math.PI) / 180) * R, -Math.cos((a * Math.PI) / 180) * R].map((v) => v.toFixed(1));
  let h = '<circle r="40" fill="var(--bg)" stroke="var(--line)"/>';
  v.forEach((s, q) => {
    const R = clamp(s / 3.5, 0, 1) * 40;
    if (s >= 1) {
      h += `<path d="M0 0L${P(q * 22.5 - 10, R)}A${R.toFixed(1)} ${R.toFixed(1)} 0 0 1 ${P(q * 22.5 + 10, R)}Z" fill="${levelCss(s | 0)}" stroke="#15212b" stroke-width=".6"/>`;
    }
  });
  $('prr').innerHTML =
    `<svg viewBox="-54 -54 108 108" role="img" aria-label="${tr('Risky wind directions at the chosen point')}">${h}${[
      [DIRECTIONS[0], 0],
      [DIRECTIONS[4], 90],
      [DIRECTIONS[8], 180],
      [DIRECTIONS[12], 270],
    ]
      .map(([t, a]) => {
        const [x, y] = P(a, 47);
        return `<text x="${x}" y="${+y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${t}</text>`;
      })
      .join('')}</svg>`;
  const bad = directionArcs(v.map((s) => s >= 2));
  const mid = directionArcs(v.map((s) => s >= 1 && s < 2));
  const top = disturbedHeight(settings.x, settings.y);
  $('prt').innerHTML =
    `<b>${tr`At the chosen point, ${settings.vr ? tr`with gusts of ${settings.vr} km/h` : tr('with no synoptic wind')}${breezes?.smp && breezesActive() ? tr(' and the breeze as set') : ''}`}</b><div>${breezeOnlyRisk(settings.x, settings.y, z) >= 1 ? tr`${LEVEL_NAMES[breezeOnlyRisk(settings.x, settings.y, z) | 0]} from the breeze alone, whatever the wind. ` : ''}${vt ? tr`Valley narrows: about ${Math.round(vt.w / 50) * 50} m wide near the floor, wind estimated ${formatNumber(vt.f)} times stronger than at the entrance. ${advance} ` : ''}${bad ? tr`Winds to avoid: ${bad}. ` : tr('No direction with likely danger. ')}${mid ? tr`Caution: ${mid}.` : ''}</div><div class="mut">${top ? tr`With these settings, the air is disturbed up to ${top >= 800 ? tr('more than 800') : tr`about ${top}`} m above the ground.` : tr('With these settings, no disturbance found above this point.')}</div>`;
  const c7 = leeThermalAdvice(settings.x, settings.y, z);
  $('slv').hidden = !c7;
  if (c7) {
    const non = c7.filter((q) => q[0] === false);
    const key = non.some((q) => q[3]);
    $('slt').textContent =
      l >= 2
        ? tr`${LEVEL_NAMES[l]} reported here: rule it out, whatever the conditions below.`
        : key
          ? tr('At least one essential condition is missing.')
          : non.length
            ? non.length > 1
              ? tr`${non.length} conditions are missing.`
              : tr('One condition is missing.')
            : c7.some((q) => q[0] === null)
              ? tr('Nothing rules it out, but some points still need checking.')
              : tr('Nothing rules it out with these settings.');
    $('sll').innerHTML = c7
      .map(
        ([ok, t, d, k]) =>
          `<li class="${ok === null ? 'mi' : ok ? 'ok' : 'no'}"><i>${ok === null ? '?' : ok ? '✓' : '✗'}</i><span><b>${t}</b>${k ? tr(' (essential)') : ''}<br>${d}</span></li>`,
      )
      .join('');
  }
  $('rl').innerHTML = !riskFields
    ? '<p>' + tr('Computing…') + '</p>'
    : riskFields.z.length
      ? riskFields.z
          .map(
            (x) =>
              `<button class="sr" data-c="${x.c}"><i>${x.k}</i><div><b>${causeText(x)}</b><em style="background:${levelCss(x.severity)};color:${x.severity > 2 ? '#fff' : '#1a1005'}">${LEVEL_NAMES[x.severity]}</em></div>${x.cause >= 5 ? `<div><b>${Math.round(x.s)} km/h</b><span>${tr('strongest estimated gust')}</span></div><div><b>×${formatNumber(x.L)}</b><span>${x.cause == 5 ? tr('compared with the entrance') : windGivenAtRidges() ? tr('compared with the ridge-height wind') : tr('compared with open ground')}</span></div><div><b>${x.s >= TRIM_SPEED ? tr('going backwards') : Math.round(TRIM_SPEED - x.s) + ' km/h'}</b><span>${x.s >= TRIM_SPEED ? tr('into wind, hands up') : tr('left into wind, hands up')}</span></div>` : `<div><b>${x.top >= 800 ? '> 800' : x.top} m</b><span>${tr('disturbed height above ground')}</span></div><div><b>${formatNumber(x.s)} m/s</b><span>${tr('turbulence in gusts')}</span></div><div><b>${x.cause == 3 ? signedNumber(x.w) + ' m/s' : Math.round(x.L / 10) * 10 + ' m'}</b><span>${x.cause == 3 ? tr('sinking air') : tr('rotor size')}</span></div>`}<div><b>${Math.round(x.ha)} ha</b><span>${tr('extent')}</span></div></button>`,
          )
          .join('')
      : '<p>' +
        tr(
          'No zone of likely danger at this height with these settings. Watch any yellow areas all the same.',
        ) +
        '</p>';
}
$('rl').onclick = (e) => {
  const b = e.target.closest('.sr');
  if (b) {
    settings.x = b.dataset.c % N;
    settings.y = (b.dataset.c / N) | 0;
    scheduleUpdate();
  }
};
$('va').onchange = (e) => {
  settings.va = e.target.checked;
  requestRiskMap();
  updateTexts();
};
