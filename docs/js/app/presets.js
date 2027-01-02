// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Typical conditions and those saved by the pilot in this browser.

// ---- typical conditions, and those of the pilot kept in this browser ----
const CONDITIONS_KEY = 'aero-conditions';
let savedConditions = [];
try {
  const v = JSON.parse(localStorage.getItem(CONDITIONS_KEY));
  if (Array.isArray(v)) {
    // conditions saved before version 50 hold their name in `nom`
    savedConditions = v
      .map((c) => c && { name: c.nom, ...c })
      .filter((c) => c && typeof c.name == 'string' && c.name)
      .slice(0, 40)
      .map((c) => ({ name: c.name.slice(0, 40), ...cleanCondition(c) }));
  }
} catch {}
// Settings of the day, in the form of a condition (see conditions.js)
const currentCondition = () =>
  cleanCondition({
    deg: settings.deg,
    vm: settings.vm,
    vr: settings.vr,
    jour: settings.jd.slice(5),
    jh: settings.jh,
    jv: settings.jv,
    jb: settings.jb,
    js: settings.js,
    jm: settings.jm,
    jc: settings.jc,
    vb: settings.vb,
    vd: settings.vd,
    vl: settings.vl,
    alti: windGivenAtRidges(),
  });
// Single entry point of conditions: list, link, and later live weather
function applyCondition(c) {
  const { jour: day, alti, ...r } = cleanCondition(c);
  Object.assign(settings, r);
  if (alti != null) {
    settings.ref = alti ? 'a' : settings.ref == 'b' ? 'b' : 'p';
  }
  clampGust();
  settings.vr = Math.max(settings.vr, settings.vm);
  if (day) {
    settings.jd = settings.jd.slice(0, 5) + day;
  }
}
// The gust is never below the mean wind
function clampGust() {
  settings.vr = Math.max(settings.vr, settings.vm);
}
// Fills the list and selects the condition in use, if it is one of them
function updateConditionList() {
  const a = currentCondition();
  const eg = (c) => Object.entries(cleanCondition(c)).every(([k, v]) => a[k] === v);
  const m = savedConditions.findIndex(eg);
  const t = TYPICAL_CONDITIONS.findIndex(eg);
  const grp = (n, L, p) => {
    const g = document.createElement('optgroup');
    g.label = n;
    g.append(...L.map((c, i) => new Option(p == 't' ? tr(c.name) : c.name, p + i)));
    return g;
  };
  const k = savedConditions.map((c) => c.name).join('\n');
  if ($('ct').dataset.k !== k) {
    $('ct').dataset.k = k;
    $('ct').replaceChildren(
      new Option(tr('Manual settings'), ''),
      grp(tr('Typical conditions'), TYPICAL_CONDITIONS, 't'),
      ...(savedConditions.length ? [grp(tr('My conditions'), savedConditions, 'm')] : []),
    );
  }
  $('ct').value = m >= 0 ? 'm' + m : t >= 0 ? 't' + t : '';
  $('cx').hidden = m < 0;
}
$('ct').onchange = (e) => {
  const v = e.target.value;
  $('cm').textContent = '';
  if (!v) {
    return updateConditionList();
  }
  applyCondition((v[0] == 'm' ? savedConditions : TYPICAL_CONDITIONS)[+v.slice(1)]);
  scheduleUpdate();
};
// Saves the conditions in this browser
const storeConditions = (t) => {
  try {
    localStorage.setItem(CONDITIONS_KEY, JSON.stringify(savedConditions));
    $('cm').textContent = t;
  } catch {
    $('cm').textContent = tr(
      'This browser refuses to save: the condition will be lost when you close the page.',
    );
  }
  updateConditionList();
};
$('cf').onsubmit = (e) => {
  e.preventDefault();
  const name = $('cn').value.trim().slice(0, 40);
  if (!name) {
    return $('cn').focus();
  }
  if (savedConditions.length >= 40 && !savedConditions.some((c) => c.name == name)) {
    $('cm').textContent = tr('40 conditions at most: delete one first.');
    return;
  }
  savedConditions = [...savedConditions.filter((c) => c.name != name), { name, ...currentCondition() }];
  $('cn').value = '';
  storeConditions(tr`“${name}” is saved in this browser.`);
};
$('cx').onclick = () => {
  const i = +$('ct').value.slice(1);
  const [c] = savedConditions.splice(i, 1);
  storeConditions(tr`“${c.name}” is deleted.`);
};
