// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Chooses the wind field to show: log profile, full solution for one direction, or wind that changes with altitude.

// ---- map ----
const fields = {};
// Breeze at the point: [u, v, w in m/s, shelter included; agitation, size, cause, upwind relief
// height]. Zero if breezes are not taken into account
const BREEZE_GUST = 1.3;
const NO_BREEZE = new Float32Array(8);
const breezeValues = [0, 0, 0, 0, 0, 0, 0, 0];
// BREEZE_GUST: gust factor of the breeze; breezeCache: memory per cell, for the displayed height
let breezeCache = null;
function breezeAt(x, y, z) {
  if (!breezesActive() || !breezes?.smp) {
    return NO_BREEZE;
  }
  const k = settings.mode == 's' ? settings.h : -settings.ngf;
  if (breezeCache?.br !== breezes || breezeCache.k != k) {
    breezeCache = { br: breezes, k, V: new Float32Array(N * N * 8).fill(NaN) };
  }
  breezes.L ??= breezeLeeSources(Z, N, dx, breezes.smp);
  const m = Number.isInteger(x) && Number.isInteger(y) && z === altitudeAt(x, y);
  const c = m ? (y * N + x) * 8 : 0;
  if (m && breezeCache.V[c] == breezeCache.V[c]) {
    return breezeCache.V.subarray(c, c + 8);
  }
  const q = breezeValues;
  const w = breezeWakeAt(Z, N, dx, breezes.L, x, y, z, breezeWake, 4000);
  const f = 1 - SHELTER_LOSS * w[4];
  breezes.smp(x, y, z, q);
  for (let i = 0; i < 3; i++) {
    q[i] *= f;
  }
  q[3] = w[0] * lightWindFactor(w[6] * 3.6);
  q[4] = w[1];
  q[5] = w[2];
  q[6] = w[3];
  q[7] = w[5];
  if (m) {
    breezeCache.V.set(q, c);
  }
  return q;
}
const breezeWake = [0, 0, 0, 0, 0];
const STRONG_ALOFT = 40; // km/h aloft: beyond, caution everywhere
// Chooses the wind field: as it is, or sheltered below the ridges when the wind is given aloft
// baseWind: base field, from which wakes and the section start; previewWind: the same, with a preview
// of the pockets of slow air, for all directions;
// shownWind: the displayed field, recomputed over the filled terrain for the chosen direction as soon
// as that solution is ready
function updateShownWind() {
  updateBaseWind();
  const d = directionKey();
  const c = directionSolves.get(d);
  const k = d + !!c;
  if (!c) {
    requestDirectionSolve();
  } else {
    cancelDirectionSolve();
  }
  if (shownWind && k === shownWindKey) {
    return;
  }
  shownWindKey = k;
  riskFields = null;
  shownWind =
    c && (!hasProfile() || profileSolve?.k == profileKey())
      ? applyShelter(
          blendPockets(
            c,
            unshelteredBase,
            pocketPreview(unshelteredBase, directionPreview),
            directionPreview,
            ...windVector(settings.deg),
          ),
        )
      : previewWind;
}
let shownWindKey = '';
let directionPreview = null;
let unshelteredBase = null;
let applyShelter = null;
let directionJob = null;
const directionSolves = new Map();
// directionSolves: last solutions by direction; unshelteredBase: base field before the shelter of
// high relief
const directionKey = () => `${generation}|${settings.deg}|${hasProfile() ? profileKey() : ''}`;
// Stops the solution in progress for a direction
function cancelDirectionSolve() {
  if (!directionJob) {
    return;
  }
  clearTimeout(directionJob.t);
  directionJob.stop?.();
  if (directionJob.visible) {
    $('nbr').hidden = true;
  }
  directionJob = null;
}
// Asks for the full solution for this direction. If it fails, the preview stays
function requestDirectionSolve() {
  const k = directionKey();
  if (directionJob?.k == k) {
    return;
  }
  cancelDirectionSolve();
  if (!settings.vm || (hasProfile() && profileSolve?.k != profileKey()) || oneAxisAtATime(N)) {
    return;
  }
  const e = (directionJob = { k });
  const T = hasProfile() ? profileWindTable() : null;
  const fini = () => {
    $('nbr').hidden = true;
    e.visible = false;
  };
  e.t = setTimeout(() => {
    $('nbr').firstChild.data = tr('Computing the wind for this direction');
    showProgress('nbr', 0);
    $('nbr').hidden = false;
    e.visible = true;
    e.stop = solveFlow(
      T,
      (p) => {
        if (directionJob == e) {
          showProgress('nbr', p);
        }
      },
      (S1, ext, s) => {
        if (directionJob != e) {
          return;
        }
        fini();
        directionJob = null;
        while (directionSolves.size >= (N > LARGE_GRID ? 1 : 4)) {
          directionSolves.delete(directionSolves.keys().next().value);
        }
        directionSolves.set(k, s);
        scheduleUpdate(settings.ref == 'b');
      },
      () => {
        if (directionJob == e) {
          fini();
        }
      },
      settings.deg,
    );
  }, 500);
}
// Chooses the wind field that matches the settings
function updateBaseWind() {
  const k = windGivenAtRidges()
    ? `${settings.js}|${settings.vm}`
    : hasProfile()
      ? profileKey() + (profileSolve?.k == profileKey())
      : '';
  if (!hasProfile()) {
    cancelProfileSolve();
  }
  if (shownWind && k === baseWindKey) {
    return;
  }
  baseWindKey = k;
  shownWind = null;
  leeCache = {};
  riskFields = null;
  baseSurroundings = surroundings;
  applyShelter = (s) => s;
  if (hasProfile()) {
    const T = profileWindTable();
    const withPreview = (g) =>
      g ? { ...g, smp: previewProfile(g.smp, g, T), ext: withPreview(g.ext) } : null;
    if (profileSolve?.k == profileKey()) {
      baseWind = profileSolve.smp;
      baseSurroundings = profileSolve.ext;
    } else {
      baseSurroundings = withPreview(surroundings);
      baseWind = previewProfile(rawWind, { Z, N, dx }, T);
      requestProfileSolve();
    }
    unshelteredBase = baseWind;
  } else {
    unshelteredBase = baseWind = rawWind;
    if (k) {
      baseWind = shelterBelowRidges(
        rawWind,
        { Z, N, dx, ext: surroundings },
        penetrationDepth(settings.vm / 3.6, settings.js),
      );
      applyShelter = baseWind.forField;
    }
  }
  previewWind = applyShelter(pocketPreview(unshelteredBase, directionPreview));
  if (siteSearch) {
    siteSearch = null;
    scanId++;
    $('busy').hidden = true;
  }
  if (settings.layer == 'f') {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(scanDirections, 700);
  }
}

// ---- full solution for a wind by altitude: the profile of the chosen time enters the initial wind and the boundaries of the domain.
// Until it is ready, the preview of weather.js is shown. "Mean wind" and the direction scale and turn
// the whole profile: as the computation is linear, they need no new solution
let profileSolve = null;
// profileSolve: last full solution {k, smp, ext}; profileJob: solution waiting or running
let profileJob = null;
// What the solution with a profile depends on
const profileKey = () =>
  `${generation}|${settings.js}|${encodeProfile({ ...activeProfile(), src: '', t: '' })}`;
// Profile as a table for the solver
const profileWindTable = () =>
  profileTable(
    activeProfile(),
    profileByAltitude()
      ? penetrationDepth(profileWind(activeProfile(), highestGround + 100)[0] / 3.6, settings.js)
      : 1e4,
  );
function cancelProfileSolve() {
  if (!profileJob) {
    return;
  }
  clearTimeout(profileJob.t);
  profileJob.stop?.();
  profileJob = null;
  $('nbr').hidden = true;
}
// Asks for the full solution with the profile in use
function requestProfileSolve() {
  const k = profileKey();
  if (profileJob?.k == k) {
    return;
  }
  cancelProfileSolve();
  const e = (profileJob = { k, p: 0 });
  const T = profileWindTable();
  e.t = setTimeout(() => {
    $('nbr').firstChild.data = tr('Computing the wind for this profile');
    showProgress('nbr', 0);
    $('nbr').hidden = false;
    e.stop = solveFlow(
      T,
      (p) => {
        if (profileJob == e) {
          e.p = p;
          showProgress('nbr', p);
          updateProfileTexts();
        }
      },
      (S1, ext, s) => {
        if (profileJob != e) {
          return;
        }
        profileJob = null;
        $('nbr').hidden = true;
        profileSolve = { k, smp: s, ext };
        if (hasProfile() && profileKey() == k) {
          scheduleUpdate();
        }
      },
      () => {
        if (profileJob != e) {
          return;
        }
        cancelProfileSolve();
        profileMessage = tr('The full computation failed: the preview stays on screen.');
        updateTexts();
      },
    );
  }, 500);
}
