// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// Feedback page (retours.html in French, feedback.html in English). It writes an email from the answers;
// the user checks it and sends it. Nothing is sent or stored by the site. All texts are in the pages.
const $ = (i) => document.getElementById(i);
const form = $('form');
const SAY = JSON.parse(form.dataset.say);
const ADDRESS = 'contact@aero-parapente.fr';
// some mail programs cut addresses beyond about 2000 characters
const LONGEST_LINK = 1900;
let edited = false;

// The tool opens this page with the code of its view after the # sign (see app/sharing.js)
const view = location.hash.slice(1);
if (/^lat=[-\d.]+&lon=/.test(view)) {
  const tool = new URL($('back').getAttribute('href'), location.href);
  tool.hash = view;
  $('site').value = tool.href;
  $('back').href = tool.href;
  $('lang').href += '#' + view;
}

function answerOf(block) {
  const field = block.querySelector('textarea, input[type=text]');
  return (field ? field.value : block.querySelector('input:checked')?.value || '').trim();
}
function writeMessage() {
  const lines = [];
  for (const b of form.querySelectorAll('[data-q]')) {
    const a = answerOf(b);
    if (a) {
      lines.push(a.length > 40 || a.includes('\n') ? `${b.dataset.q}\n${a}\n` : `${b.dataset.q} : ${a}`);
    }
  }
  if (!lines.length) {
    return SAY.empty;
  }
  lines.push('', `${SAY.cite} : ${$('quote').checked ? SAY.yes : SAY.no}`);
  if ($('tech').checked) {
    lines.push(`${SAY.tech} : ${navigator.userAgent}, ${SAY.screen} ${innerWidth} x ${innerHeight}`);
  }
  return `${SAY.hello}\n\n${lines.join('\n')}`;
}
function refresh() {
  if (!edited) {
    $('msg').value = writeMessage();
  }
  $('redo').hidden = !edited;
}
async function copyMessage() {
  try {
    await navigator.clipboard.writeText($('msg').value);
    return true;
  } catch {
    $('msg').select();
    return document.execCommand('copy');
  }
}
form.addEventListener('input', (e) => {
  if (e.target == $('msg')) {
    edited = true;
  }
  $('state').textContent = '';
  refresh();
});
$('redo').onclick = () => {
  edited = false;
  refresh();
};
$('copy').onclick = async () => {
  $('state').textContent = (await copyMessage()) ? SAY.copied : SAY.fail;
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const link = (body) =>
    `mailto:${ADDRESS}?subject=${encodeURIComponent(form.dataset.subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
  let to = link($('msg').value);
  if (to.length > LONGEST_LINK) {
    const ok = await copyMessage();
    $('state').textContent = ok ? SAY.long : SAY.fail;
    to = link(SAY.longbody);
  }
  location.href = to;
};
refresh();
