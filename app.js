import { parseBankSms, hashText } from './parser.js';
import { CATS, IN_CATS, catById, guessCategory, normMerchant, summary, byCategory, topMerchant, previousPeriod, looksLikeSalary, mergeData } from './logic.js';

// ---------- الحفظ (في الجوال فقط) ----------
const KEY = 'masroofi.v1';
const blank = () => ({ settings: { income: 0, payday: 27 }, tx: [], goals: [], saves: [], learned: {}, seen: [], lastBalance: null, view: 'home' });
let state = load();

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.settings) return { ...blank(), ...s }; } catch {}
  return blank();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
}

// ---------- أدوات ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => { n = Math.round(n * 100) / 100; return n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dayLabel = iso => {
  const d = new Date(iso), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'اليوم';
  if (d.toDateString() === y.toDateString()) return 'أمس';
  return d.toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
};
const timeLabel = iso => new Date(iso).toLocaleTimeString('ar-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
const curLabel = c => c === 'QAR' ? 'ر.ق' : c;

// ---------- إضافة عملية ----------
function addTx({ kind, sub = 'purchase', amount, currency = 'QAR', merchant = '', date = new Date().toISOString(), src = 'manual', cat }) {
  if (!cat) {
    if (kind === 'in') cat = sub === 'refund' ? 'refund' : (sub === 'salary' || looksLikeSalary(amount, date, state.settings)) ? 'salary' : 'income';
    else cat = guessCategory(merchant, state.learned, sub);
  }
  const t = { id: uid(), kind, sub, amount, currency, merchant, date, src, cat };
  state.tx.push(t);
  state.tx.sort((a, b) => new Date(b.date) - new Date(a.date));
  save();
  return t;
}

function addFromSms(text, src) {
  const h = hashText(text);
  if (state.seen.includes(h)) return { dup: true };
  const r = parseBankSms(text);
  if (!r.ok) return { fail: r.reason };
  if (r.balance != null && !r.isCredit) state.lastBalance = { amount: r.balance, date: r.date };
  const t = addTx({ ...r, src });
  state.seen.push(h);
  if (state.seen.length > 2000) state.seen = state.seen.slice(-1500);
  save();
  return { t };
}

const FAIL_MSG = {
  otp: 'هذي رسالة رمز تحقق، مو عملية صرف.',
  declined: 'هذي عملية مرفوضة، ما انصرف شي.',
  'no-amount': 'ما لقيت مبلغ في الرسالة.',
  unknown: 'ما عرفت إذا هذي عملية صرف أو دخل.',
  empty: 'الرسالة فاضية.',
};

// رسائل الاختصار تجي بعد # في الرابط: #sms=...
function handleHash() {
  const h = location.hash;
  if (!h.startsWith('#sms=')) return;
  let text = '';
  try { text = decodeURIComponent(h.slice(5).replace(/\+/g, ' ')); } catch { text = h.slice(5); }
  history.replaceState(null, '', location.pathname + location.search);
  if (!state.settings.income) { state.pending = text; save(); render(); return; }
  const res = addFromSms(text, 'sms');
  if (res.t) { state.view = 'tx'; render(); toastAdded(res.t); }
  else if (res.dup) { render(); toast('هالرسالة مضافة من قبل 👍'); }
  // رمز تحقق أو عملية مرفوضة: تنبيه صغير بس، بدون ما نزعجه بنافذة
  else if (res.fail === 'otp' || res.fail === 'declined') { render(); toast(FAIL_MSG[res.fail] + ' ما انضاف شي.'); }
  else { render(); pasteSheet(text, FAIL_MSG[res.fail]); }
}

// ---------- تنبيه ----------
let toastTimer;
function toast(html, actions = []) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html + (actions.length ? `<div class="t"><span style="opacity:.75">${actions[0].hint || ''}</span><span>${actions.map((a, i) => `<button data-i="${i}">${a.label}</button>`).join(' ')}</span></div>` : '');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { el.remove(); actions[+b.dataset.i].run(); });
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), actions.length ? 7000 : 3000);
}
function toastAdded(t) {
  const c = catById(t.cat);
  toast(`✅ ${t.src === 'manual' ? 'انضاف' : 'انضاف من رسالة البنك'}<br><b class="num">${esc(t.merchant || c.name)} · <span class="ltr">${money(t.amount)}</span> ${curLabel(t.currency)}</b> ← ${c.ic} ${c.name}`,
    [{ label: 'غيّره', hint: 'صح التصنيف؟', run: () => txSheet(t.id) }]);
}

// ---------- الشاشات ----------
function render() {
  const app = $('#app');
  if (!state.settings.income) { app.innerHTML = setupView(); bindSetup(); $('#nav')?.remove(); $('.fab')?.remove(); return; }
  const v = state.view;
  app.innerHTML = v === 'tx' ? txView() : v === 'goals' ? goalsView() : v === 'report' ? reportView() : homeView();
  renderChrome();
  bindView();
}

function renderChrome() {
  let nav = $('#nav');
  if (!nav) { nav = document.createElement('nav'); nav.id = 'nav'; nav.className = 'nav'; document.body.appendChild(nav); }
  const items = [['home', '🏠', 'الرئيسية'], ['tx', '🧾', 'الصرف'], ['goals', '🎯', 'التوفير'], ['report', '📊', 'التقرير']];
  nav.innerHTML = items.map(([id, ic, n]) => `<button data-v="${id}" class="${state.view === id ? 'on' : ''}"><span>${ic}</span>${n}</button>`).join('');
  nav.querySelectorAll('button').forEach(b => b.onclick = () => { state.view = b.dataset.v; save(); render(); scrollTo(0, 0); });
  let fab = $('.fab');
  const showFab = state.view === 'home' || state.view === 'tx';
  if (showFab && !fab) { fab = document.createElement('button'); fab.className = 'fab'; fab.textContent = '+'; fab.setAttribute('aria-label', 'أضف صرف'); fab.onclick = () => addSheet(); document.body.appendChild(fab); }
  if (!showFab && fab) fab.remove();
}

function setupView() {
  return `<div class="welcome"><div class="logo">💰</div><h1>هلا بك في مصروفي</h1><p class="muted">سؤالين بس، وبعدها التطبيق يحسب لك كم باقي وكم تقدر تصرف كل يوم.</p></div>
  <div class="card">
    <label class="f">كم دخلك بالشهر؟ (ر.ق)</label>
    <input id="s-income" class="in amount num" inputmode="decimal" placeholder="8000" value="${state.settings.income || ''}">
    <label class="f">أي يوم ينزل الراتب؟</label>
    <input id="s-payday" class="in num" type="number" min="1" max="31" inputmode="numeric" value="${state.settings.payday || 27}">
    <div id="s-err" class="err"></div>
    <button id="s-go" class="btn" style="margin-top:14px">ابدأ</button>
  </div>
  <p class="muted" style="text-align:center">بياناتك تنحفظ في جوالك بس، وما تطلع لأي مكان.</p>`;
}
function bindSetup() {
  $('#s-go').onclick = () => {
    const income = parseFloat(String($('#s-income').value).replace(/,/g, ''));
    const payday = parseInt($('#s-payday').value, 10);
    if (!(income > 0)) return $('#s-err').textContent = 'اكتب دخلك الشهري.';
    if (!(payday >= 1 && payday <= 31)) return $('#s-err').textContent = 'يوم الراتب بين 1 و 31.';
    state.settings = { ...state.settings, income, payday };
    save();
    const pending = state.pending; delete state.pending; save();
    render();
    if (pending) { const r = addFromSms(pending, 'sms'); if (r.t) { render(); toastAdded(r.t); } }
  };
}

function txRow(t) {
  const c = catById(t.cat);
  const cls = t.kind === 'in' ? 'plus' : '';
  const sign = t.kind === 'in' ? '+' : '-';
  const sms = t.src === 'sms' || t.src === 'paste' ? '<span class="sms">QIB</span>' : '';
  const sub = t.currency !== 'QAR' ? ` · <span class="ltr">${esc(t.currency)}</span> ما ينحسب` : '';
  return `<button class="tx" data-tx="${t.id}"><div class="ic" style="background:${c.bg}">${c.ic}</div><div class="n"><b>${esc(t.merchant || c.name)}</b><span>${c.name} · ${timeLabel(t.date)}${sub}${sms}</span></div><div class="amt ${cls} num">${sign}${money(t.amount)}</div></button>`;
}

// أيقونة «تطبيق ويب» في آيفون لها تخزين منفصل عن Safari، ورسائل الاختصار تروح لـ Safari.
const isStandalone = () => window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
function standaloneWarning() {
  if (!isStandalone()) return '';
  return `<div class="warn" style="line-height:1.7">⚠️ فاتح التطبيق كـ«تطبيق ويب»، فرسائل البنك ما توصل هنا.<br>
  امسح هالأيقونة، وافتح الرابط في Safari ← مشاركة ← «إضافة إلى الشاشة الرئيسية»، وطفّ خيار <b>«فتح كتطبيق ويب»</b>.<br>
  إذا عندك صرف هنا بس: الإعدادات ⚙️ ← «خذ نسخة»، وبعدها في Safari «ضيف من نسخة».</div>`;
}

function homeView() {
  const s = summary(state);
  const pct = Math.min(100, Math.max(0, (s.spent + s.saved) / Math.max(1, s.total) * 100));
  const recent = state.tx.slice(0, 5);
  const bal = state.lastBalance ? `<div class="card today"><div><div class="muted">رصيدك بالبنك (من آخر رسالة)</div><div class="num" style="font-weight:700;font-size:18px">${money(state.lastBalance.amount)} ر.ق</div></div><div class="muted">${dayLabel(state.lastBalance.date)}</div></div>` : '';
  return `${standaloneWarning()}<div class="top"><h2>هلا 👋</h2><div class="tools"><span class="chip">باقي ${s.p.daysLeft} ${s.p.daysLeft === 1 ? 'يوم' : s.p.daysLeft <= 10 ? 'أيام' : 'يوم'} على الراتب</span><button class="iconbtn" id="settings" aria-label="الإعدادات">⚙️</button></div></div>
  <div class="card hero ${s.remaining < 0 ? 'neg' : ''}">
    <div class="k">${s.remaining < 0 ? 'تجاوزت ميزانية الشهر بـ' : 'الباقي لهالشهر'}</div>
    <div class="big num"><span class="ltr">${money(Math.abs(s.remaining))}</span> <small>ر.ق</small></div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    <div class="meta"><span>صرفت ${money(s.spent)} من ${money(s.total)}</span><span>وفّرت ${money(s.saved)}</span></div>
  </div>
  <div class="card today">
    <div><div class="muted">تقدر تصرف اليوم</div><div class="v num" style="${s.canToday < 0 ? 'color:var(--coral)' : ''}"><span class="ltr">${money(Math.max(0, s.canToday))}</span> ر.ق</div></div>
    <div class="muted" style="text-align:left">صرفت اليوم<br><b class="num" style="color:var(--ink)">${money(s.spentToday)} ر.ق</b></div>
  </div>
  ${s.canToday < 0 && s.remaining >= 0 ? `<div class="warn">صرفت اليوم أكثر من حصتك بـ ${money(-s.canToday)} ر.ق، فحصة الأيام الجاية بتقل شوي.</div>` : ''}
  ${bal}
  <div class="sec">آخر الصرف ${recent.length ? '<button data-go="tx">الكل</button>' : ''}</div>
  <div class="card" style="padding:4px 14px">${recent.length ? recent.map(txRow).join('') : '<div class="empty">ما فيه صرف للحين.<br>اضغط + أو خل رسائل البنك تضيفه بروحها.</div>'}</div>`;
}

function txView() {
  const s = summary(state);
  const groups = [];
  for (const t of s.txs) {
    const k = new Date(t.date).toDateString();
    if (!groups.length || groups.at(-1).k !== k) groups.push({ k, label: dayLabel(t.date), items: [] });
    groups.at(-1).items.push(t);
  }
  const older = state.tx.length - s.txs.length;
  return `<div class="top"><h2>الصرف</h2><span class="chip">من ${s.p.start.toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'short' })}</span></div>
  <button class="paste" id="paste"><b>📋 الصق رسالة البنك</b>لو رسالة ما انضافت بروحها</button>
  ${groups.length ? groups.map(g => `<div class="day">${g.label}</div><div class="card" style="padding:4px 14px">${g.items.map(txRow).join('')}</div>`).join('') : '<div class="card"><div class="empty">ما فيه صرف في هالشهر للحين.</div></div>'}
  ${older > 0 ? `<p class="muted" style="text-align:center">فيه ${older} عملية من الشهور اللي قبل (تبان في التقرير).</p>` : ''}`;
}

const GOAL_COLORS = ['var(--teal)', 'var(--gold)', 'var(--c4)', 'var(--c5)', 'var(--c7)'];
function goalsView() {
  const total = state.goals.reduce((a, g) => a + g.saved, 0);
  return `<div class="top"><h2>التوفير</h2><span class="chip num">المجموع ${money(total)} ر.ق</span></div>
  ${state.goals.length ? state.goals.map((g, i) => {
    const pct = Math.min(100, g.saved / g.target * 100);
    return `<button class="card goal" data-goal="${g.id}" style="width:100%;text-align:start;display:block">
      <div class="gh"><b>${esc(g.emoji)} ${esc(g.name)}</b><span class="muted num">${Math.floor(pct)}٪</span></div>
      <div class="gbar"><i style="width:${Math.max(2, pct)}%;background:${GOAL_COLORS[i % GOAL_COLORS.length]}"></i></div>
      <div class="gm"><span class="num">${money(g.saved)} من ${money(g.target)} ر.ق</span><span>${pct >= 100 ? '🎉 وصلت!' : `باقي ${money(g.target - g.saved)}`}</span></div></button>`;
  }).join('') : '<div class="card"><div class="empty">ما عندك هدف للحين.<br>سوّ هدف (جوال، سفرة، احتياطي) وحط فيه أول مبلغ.</div></div>'}
  ${state.goals.length ? '<button class="btn" id="g-put">+ حط فلوس في هدف</button>' : ''}
  <button class="btn ghost" id="g-new" style="margin-top:8px">هدف جديد</button>
  <p class="muted" style="margin-top:12px;text-align:center">اللي تحطه في هدف ينخصم من «الباقي» لهالشهر.</p>`;
}

function reportView() {
  const s = summary(state);
  const cats = byCategory(s.txs);
  let acc = 0;
  const stops = cats.map(c => { const from = acc; acc += c.v / Math.max(1, s.spent) * 100; return `${catById(c.id).color} ${from}% ${acc}%`; });
  const prevP = previousPeriod(s.p, state.settings.payday);
  const prevSpent = state.tx.filter(t => { const d = new Date(t.date); return d >= prevP.start && d < prevP.end && t.kind === 'out' && t.currency === 'QAR'; }).reduce((a, t) => a + t.amount, 0);
  // نقارن بنفس عدد الأيام من الشهر اللي قبل
  const elapsed = Math.max(1, Math.round((Date.now() - s.p.start) / 864e5));
  const prevSame = state.tx.filter(t => { const d = new Date(t.date); return d >= prevP.start && d < new Date(prevP.start.getTime() + elapsed * 864e5) && t.kind === 'out' && t.currency === 'QAR'; }).reduce((a, t) => a + t.amount, 0);
  let cmp = '';
  if (prevSpent > 0 && prevSame > 0) {
    const diff = (s.spent - prevSame) / prevSame * 100;
    cmp = diff <= 0 ? `<div class="good">👏 صرفت أقل من نفس الوقت بالشهر اللي قبل بـ ${Math.round(-diff)}٪</div>` : `<div class="warn">صرفت أكثر من نفس الوقت بالشهر اللي قبل بـ ${Math.round(diff)}٪</div>`;
  }
  const top = topMerchant(s.txs);
  const foreign = s.foreign.length ? `<p class="muted" style="text-align:center">فيه ${s.foreign.length} عملية بعملة ثانية ما انحسبت. افتحها وحط مبلغها بالريال.</p>` : '';
  return `<div class="top"><h2>التقرير</h2><span class="chip">هالشهر</span></div>
  <div class="card">
    ${cats.length ? `<div class="donut" style="background:conic-gradient(${stops.join(',')})"><div class="mid"><div><b class="num">${money(s.spent)}</b><span class="muted">ر.ق صرفت</span></div></div></div>
    <div class="leg">${cats.map(c => { const k = catById(c.id); return `<div><i style="background:${k.color}"></i>${k.name}<em class="num">${money(c.v)}</em></div>`; }).join('')}</div>` : '<div class="empty">التقرير يبان أول ما تصرف.</div>'}
  </div>
  ${cmp}
  ${top ? `<div class="card"><div class="muted" style="margin-bottom:4px">أكثر محل صرفت فيه</div><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(top.name)}</b><b class="num" style="color:var(--coral);white-space:nowrap">${money(top.v)} ر.ق · ${top.n} ${top.n === 1 ? 'مرة' : 'مرات'}</b></div></div>` : ''}
  ${foreign}`;
}

function bindView() {
  document.querySelectorAll('[data-tx]').forEach(b => b.onclick = () => txSheet(b.dataset.tx));
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { state.view = b.dataset.go; save(); render(); });
  document.querySelectorAll('[data-goal]').forEach(b => b.onclick = () => goalSheet(b.dataset.goal));
  $('#paste') && ($('#paste').onclick = () => pasteSheet());
  $('#settings') && ($('#settings').onclick = settingsSheet);
  $('#g-new') && ($('#g-new').onclick = () => goalSheet());
  $('#g-put') && ($('#g-put').onclick = () => putSheet());
}

// ---------- النوافذ ----------
function sheet(title, body, bind) {
  closeSheet();
  const o = document.createElement('div');
  o.className = 'overlay';
  o.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(title)}"><h3>${title}<button aria-label="إغلاق" data-x>×</button></h3>${body}</div>`;
  o.onclick = e => { if (e.target === o || e.target.hasAttribute('data-x')) closeSheet(); };
  document.body.appendChild(o);
  bind?.(o);
}
function closeSheet() { document.querySelector('.overlay')?.remove(); }

function catPicker(kind, selected) {
  const list = kind === 'in' ? IN_CATS : CATS;
  return `<div class="cats" id="cats">${list.map(c => `<button class="cat ${c.id === selected ? 'on' : ''}" data-c="${c.id}">${c.ic} ${c.name}</button>`).join('')}</div>`;
}
function bindCatPicker(o, onPick) {
  o.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { o.querySelectorAll('[data-c]').forEach(x => x.classList.remove('on')); b.classList.add('on'); onPick(b.dataset.c); });
}

function addSheet() {
  let kind = 'out', cat = 'food';
  const body = () => `<div class="seg" id="seg"><button data-k="out" class="${kind === 'out' ? 'on' : ''}">صرف</button><button data-k="in" class="${kind === 'in' ? 'on' : ''}">دخل</button></div>
    <label class="f">المبلغ (ر.ق)</label><input id="a-amt" class="in amount num" inputmode="decimal" placeholder="0">
    <label class="f">${kind === 'out' ? 'وين صرفت؟ (اختياري)' : 'من وين؟ (اختياري)'}</label><input id="a-m" class="in" placeholder="${kind === 'out' ? 'مثلًا: كرك، بقالة' : 'مثلًا: تحويل من أخوي'}">
    <label class="f">التصنيف</label>${catPicker(kind, cat)}
    <div id="a-err" class="err"></div><button class="btn" id="a-ok" style="margin-top:14px">أضف</button>`;
  const bind = o => {
    o.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kind = b.dataset.k; cat = kind === 'in' ? 'income' : 'food'; o.querySelector('.sheet').innerHTML = `<h3>أضف بيدك<button data-x>×</button></h3>` + body(); bind(o); });
    bindCatPicker(o, c => cat = c);
    o.querySelector('#a-m').oninput = e => { if (kind === 'out') { const g = guessCategory(e.target.value, state.learned); if (g !== 'other') { cat = g; o.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x.dataset.c === g)); } } };
    o.querySelector('#a-ok').onclick = () => {
      const amount = parseFloat(String(o.querySelector('#a-amt').value).replace(/,/g, '').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660));
      if (!(amount > 0)) return o.querySelector('#a-err').textContent = 'اكتب المبلغ.';
      const t = addTx({ kind, sub: kind === 'in' ? 'credit' : 'purchase', amount, merchant: o.querySelector('#a-m').value.trim(), cat, src: 'manual' });
      closeSheet(); render(); toastAdded(t);
    };
    setTimeout(() => o.querySelector('#a-amt')?.focus(), 50);
  };
  sheet('أضف بيدك', body(), bind);
}

function pasteSheet(prefill = '', err = '') {
  sheet('الصق رسالة البنك', `<p class="muted">انسخ رسالة QIB من الرسائل والصقها هنا. أنا أطلع المبلغ والمحل بروحي.</p>
    <textarea id="p-t" class="in" style="margin-top:10px" placeholder="الصق الرسالة هنا">${esc(prefill)}</textarea>
    <div id="p-err" class="err">${esc(err)}</div>
    <button class="btn" id="p-ok" style="margin-top:12px">أضف</button>
    ${err ? '<button class="btn ghost" id="p-man" style="margin-top:8px">أضيفه بيدي</button>' : ''}`, o => {
    o.querySelector('#p-ok').onclick = () => {
      const res = addFromSms(o.querySelector('#p-t').value, 'paste');
      if (res.t) { closeSheet(); render(); toastAdded(res.t); }
      else if (res.dup) o.querySelector('#p-err').textContent = 'هالرسالة مضافة من قبل.';
      else { o.querySelector('#p-err').textContent = FAIL_MSG[res.fail] || 'ما قدرت أقرأ الرسالة.'; if (!o.querySelector('#p-man')) { const b = document.createElement('button'); b.className = 'btn ghost'; b.id = 'p-man'; b.style.marginTop = '8px'; b.textContent = 'أضيفه بيدي'; b.onclick = addSheet; o.querySelector('.sheet').appendChild(b); } }
    };
    o.querySelector('#p-man') && (o.querySelector('#p-man').onclick = addSheet);
  });
}

function txSheet(id) {
  const t = state.tx.find(x => x.id === id);
  if (!t) return;
  let cat = t.cat;
  const foreign = t.currency !== 'QAR';
  sheet('تفاصيل العملية', `
    <div class="card" style="text-align:center"><div class="muted">${dayLabel(t.date)} · ${timeLabel(t.date)}${t.src !== 'manual' ? ' · من رسالة البنك' : ''}</div>
      <div class="big num" style="color:${t.kind === 'in' ? 'var(--teal)' : 'var(--coral)'}"><span class="ltr">${t.kind === 'in' ? '+' : '-'}${money(t.amount)}</span> <small>${esc(curLabel(t.currency))}</small></div></div>
    ${foreign ? `<div class="warn">هذي العملية بـ ${esc(t.currency)}. اكتب كم انخصم بالريال (من كشف الحساب) عشان تنحسب.</div><label class="f">المبلغ بالريال</label><input id="t-qar" class="in amount num" inputmode="decimal" placeholder="0">` : ''}
    <label class="f">المحل</label><input id="t-m" class="in" value="${esc(t.merchant)}">
    <label class="f">التصنيف</label>${catPicker(t.kind, cat)}
    <p class="muted" id="t-learn" style="margin-top:8px"></p>
    <button class="btn" id="t-ok" style="margin-top:12px">حفظ</button>
    <button class="btn danger" id="t-del" style="margin-top:8px">حذف العملية</button>`, o => {
    bindCatPicker(o, c => { cat = c; if (t.kind === 'out' && o.querySelector('#t-m').value.trim()) o.querySelector('#t-learn').textContent = `بتذكّر: «${o.querySelector('#t-m').value.trim()}» دايمًا ${catById(c).name}.`; });
    o.querySelector('#t-ok').onclick = () => {
      const m = o.querySelector('#t-m').value.trim();
      if (foreign) { const q = parseFloat(String(o.querySelector('#t-qar').value).replace(/,/g, '')); if (q > 0) { t.amount = q; t.currency = 'QAR'; } }
      if (cat !== t.cat && t.kind === 'out' && m) state.learned[normMerchant(m)] = cat;
      t.merchant = m; t.cat = cat;
      save(); closeSheet(); render(); toast('انحفظ ✅');
    };
    o.querySelector('#t-del').onclick = () => {
      if (!confirm('تحذف هالعملية؟')) return;
      state.tx = state.tx.filter(x => x.id !== id); save(); closeSheet(); render(); toast('انحذفت');
    };
  });
}

const EMOJIS = ['📱', '✈️', '🛟', '🚗', '🎁', '🏠', '💍', '🎓', '💻', '⌚'];
function goalSheet(id) {
  const g = id ? state.goals.find(x => x.id === id) : null;
  let emoji = g?.emoji || '📱';
  sheet(g ? 'الهدف' : 'هدف جديد', `
    ${g ? `<div class="card"><div class="muted">وفّرت فيه</div><div class="big num" style="color:var(--teal)">${money(g.saved)} <small>ر.ق</small></div></div>` : ''}
    <label class="f">اسم الهدف</label><input id="g-n" class="in" value="${esc(g?.name || '')}" placeholder="مثلًا: آيفون جديد">
    <label class="f">كم تبي توفّر؟ (ر.ق)</label><input id="g-t" class="in amount num" inputmode="decimal" value="${g?.target || ''}" placeholder="4000">
    <label class="f">أيقونة</label><div class="cats">${EMOJIS.map(e => `<button class="cat ${e === emoji ? 'on' : ''}" data-e="${e}" style="font-size:20px">${e}</button>`).join('')}</div>
    <div id="g-err" class="err"></div>
    <button class="btn" id="g-ok" style="margin-top:14px">${g ? 'حفظ' : 'سوّ الهدف'}</button>
    ${g ? `<button class="btn ghost" id="g-put1" style="margin-top:8px">+ حط فيه فلوس</button><button class="btn ghost" id="g-take" style="margin-top:8px">سحبت منه</button><button class="btn danger" id="g-del" style="margin-top:8px">حذف الهدف</button>` : ''}`, o => {
    o.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { emoji = b.dataset.e; o.querySelectorAll('[data-e]').forEach(x => x.classList.toggle('on', x === b)); });
    o.querySelector('#g-ok').onclick = () => {
      const name = o.querySelector('#g-n').value.trim(), target = parseFloat(String(o.querySelector('#g-t').value).replace(/,/g, ''));
      if (!name) return o.querySelector('#g-err').textContent = 'اكتب اسم الهدف.';
      if (!(target > 0)) return o.querySelector('#g-err').textContent = 'اكتب المبلغ.';
      if (g) Object.assign(g, { name, target, emoji }); else state.goals.push({ id: uid(), name, target, emoji, saved: 0 });
      save(); closeSheet(); render();
    };
    if (g) {
      o.querySelector('#g-put1').onclick = () => putSheet(g.id);
      o.querySelector('#g-take').onclick = () => putSheet(g.id, true);
      o.querySelector('#g-del').onclick = () => { if (!confirm('تحذف الهدف؟ المبلغ اللي فيه يرجع للباقي.')) return; state.saves = state.saves.filter(v => v.goalId !== g.id); state.goals = state.goals.filter(x => x.id !== g.id); save(); closeSheet(); render(); };
    }
  });
}

function putSheet(goalId, take = false) {
  let gid = goalId || state.goals[0]?.id;
  sheet(take ? 'سحبت من الهدف' : 'حط فلوس في هدف', `
    ${goalId ? '' : `<label class="f">أي هدف؟</label><div class="cats">${state.goals.map(g => `<button class="cat ${g.id === gid ? 'on' : ''}" data-g="${g.id}">${esc(g.emoji)} ${esc(g.name)}</button>`).join('')}</div>`}
    <label class="f">المبلغ (ر.ق)</label><input id="v-a" class="in amount num" inputmode="decimal" placeholder="0">
    <div id="v-err" class="err"></div>
    <button class="btn" id="v-ok" style="margin-top:14px">${take ? 'سجّل السحب' : 'حطها'}</button>`, o => {
    o.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { gid = b.dataset.g; o.querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', x === b)); });
    o.querySelector('#v-ok').onclick = () => {
      const a = parseFloat(String(o.querySelector('#v-a').value).replace(/,/g, ''));
      const g = state.goals.find(x => x.id === gid);
      if (!(a > 0) || !g) return o.querySelector('#v-err').textContent = 'اكتب المبلغ.';
      if (take && a > g.saved) return o.querySelector('#v-err').textContent = `اللي في الهدف ${money(g.saved)} بس.`;
      const amt = take ? -a : a;
      g.saved += amt;
      state.saves.push({ id: uid(), goalId: g.id, amount: amt, date: new Date().toISOString() });
      save(); closeSheet(); render();
      toast(take ? `سجّلت سحب ${money(a)} من «${esc(g.name)}»` : `👏 حطيت ${money(a)} ر.ق في «${esc(g.name)}»`);
    };
  });
}

function settingsSheet() {
  sheet('الإعدادات', `
    <label class="f">الدخل الشهري (ر.ق)</label><input id="x-i" class="in num" inputmode="decimal" value="${state.settings.income}">
    <label class="f">يوم الراتب</label><input id="x-p" class="in num" type="number" min="1" max="31" value="${state.settings.payday}">
    <button class="btn" id="x-ok" style="margin-top:12px">حفظ</button>
    <div class="sec" style="margin-top:18px">نسخة احتياطية</div>
    <p class="muted">بياناتك في هالجوال بس. خذ نسخة كل فترة واحفظها في «الملفات».</p>
    <div class="row2"><button class="btn ghost" id="x-exp">خذ نسخة</button><button class="btn ghost" id="x-imp">ضيف من نسخة</button></div>
    <p class="muted" style="margin-top:6px">«ضيف من نسخة» يضيف اللي في النسخة على اللي عندك، وما يكرر نفس العملية.</p>
    <input type="file" id="x-file" accept="application/json,.json" hidden>
    <div class="sec" style="margin-top:18px">بداية جديدة</div>
    <button class="btn danger" id="x-wipe">امسح كل شي</button>`, o => {
    o.querySelector('#x-ok').onclick = () => {
      const i = parseFloat(o.querySelector('#x-i').value), p = parseInt(o.querySelector('#x-p').value, 10);
      if (i > 0) state.settings.income = i;
      if (p >= 1 && p <= 31) state.settings.payday = p;
      save(); closeSheet(); render(); toast('انحفظ ✅');
    };
    o.querySelector('#x-exp').onclick = () => {
      const { view, ...data } = state;
      const blob = new Blob([JSON.stringify({ app: 'masroofi', v: 1, at: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `masroofi-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    o.querySelector('#x-imp').onclick = () => o.querySelector('#x-file').click();
    o.querySelector('#x-file').onchange = async e => {
      try {
        const j = JSON.parse(await e.target.files[0].text());
        if (j.app !== 'masroofi' || !j.data?.settings) throw 0;
        const before = state.tx.length;
        state = { ...mergeData({ ...blank(), ...state }, { ...blank(), ...j.data }), view: 'home' };
        save(); closeSheet(); render(); toast(`انضاف ${state.tx.length - before} عملية من النسخة ✅`);
      } catch { toast('هذا الملف مو نسخة من مصروفي.'); }
    };
    o.querySelector('#x-wipe').onclick = () => {
      if (!confirm('تمسح كل الصرف والأهداف والإعدادات؟ ما تقدر ترجعها إلا من نسخة احتياطية.')) return;
      state = blank(); save(); closeSheet(); render();
    };
  });
}

// ---------- تشغيل ----------
window.addEventListener('hashchange', handleHash);
render();
handleHash();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
