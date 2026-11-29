// الحسابات والتصنيف: بدون واجهة، عشان تنختبر.

export const CATS = [
  { id: 'food',      name: 'أكل ومطاعم', ic: '🍽️', color: 'var(--c2)', bg: '#FBE7E1' },
  { id: 'delivery',  name: 'طلبات',      ic: '🛵', color: 'var(--c3)', bg: '#F5ECD9' },
  { id: 'shopping',  name: 'تسوّق',      ic: '🛒', color: 'var(--c5)', bg: '#EFE9FD' },
  { id: 'fuel',      name: 'بنزين',      ic: '⛽', color: 'var(--c4)', bg: '#EEF1F6' },
  { id: 'bills',     name: 'فواتير',     ic: '🧾', color: 'var(--c1)', bg: '#DDF0EC' },
  { id: 'transport', name: 'مواصلات',    ic: '🚕', color: 'var(--c8)', bg: '#E1F1F0' },
  { id: 'health',    name: 'صحة',        ic: '💊', color: 'var(--c7)', bg: '#FBE6EC' },
  { id: 'fun',       name: 'ترفيه',      ic: '🎮', color: 'var(--c9)', bg: '#EFEBE5' },
  { id: 'cash',      name: 'سحب كاش',    ic: '💵', color: '#5B8C5A', bg: '#E5F0E4' },
  { id: 'other',     name: 'غيرها',      ic: '📦', color: 'var(--c6)', bg: '#EEF0EE' },
];
export const IN_CATS = [
  { id: 'income', name: 'دخل',     ic: '💸', color: 'var(--teal)', bg: '#DDF0EC' },
  { id: 'refund', name: 'استرداد', ic: '↩️', color: 'var(--teal)', bg: '#DDF0EC' },
  { id: 'salary', name: 'راتب',    ic: '💼', color: 'var(--teal)', bg: '#DDF0EC' },
];
export const catById = id => CATS.find(c => c.id === id) || IN_CATS.find(c => c.id === id) || CATS.at(-1);

const KEYWORDS = [
  ['delivery', /talabat|snoonu|rafeeq|deliveroo|keeta|careem\s?food|carriage|طلبات|سنونو|رفيق/i],
  ['fuel', /woqod|petrol|fuel|gas station|وقود|محطة/i],
  ['transport', /uber|careem(?!\s?food)|karwa|metro|taxi|bolt|parking|كروة|مترو|مواقف/i],
  ['bills', /ooredoo|vodafone|kahramaa|qnbill|internet|telecom|insurance|rent|اوريدو|فودافون|كهرماء|إيجار|ايجار/i],
  ['health', /pharma|pharmacy|clinic|hospital|medical|dental|صيدلية|مستشفى|عيادة/i],
  ['fun', /netflix|spotify|shahid|osn|playstation|steam|cinema|novo|vox|apple\.com|itunes|google\s?play|سينما/i],
  ['food', /restaurant|cafe|caf[eé]|coffee|starbucks|tim hortons|costa|mcdonald|kfc|burger|pizza|shawarma|bakery|karak|مطعم|كافيه|قهوة|شاورما|كرك/i],
  ['shopping', /lulu|carrefour|monoprix|al ?meera|almeera|spar|grand ?mall|hypermarket|supermarket|regency|exprs|express|grocery|baqala|بقالة|تموينات|amazon|noon|shein|ikea|zara|h&m|centrepoint|mall|لولو|كارفور|الميرة|مول/i],
];

export const normMerchant = m => (m || '').toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, ' ').replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim();

export function guessCategory(merchant, learned = {}, sub = 'purchase') {
  if (sub === 'atm') return 'cash';
  const key = normMerchant(merchant);
  if (key && learned[key]) return learned[key];
  for (const [cat, re] of KEYWORDS) if (re.test(merchant || '')) return cat;
  return 'other';
}

// ---------- الفترة من راتب لراتب ----------
const clampDay = (y, m, d) => Math.min(d, new Date(y, m + 1, 0).getDate());

export function periodFor(payday, nowMs = Date.now()) {
  const now = new Date(nowMs);
  let y = now.getFullYear(), m = now.getMonth();
  let start = new Date(y, m, clampDay(y, m, payday));
  if (now < start) { m -= 1; if (m < 0) { m = 11; y -= 1; } start = new Date(y, m, clampDay(y, m, payday)); }
  let ny = start.getFullYear(), nm = start.getMonth() + 1;
  if (nm > 11) { nm = 0; ny += 1; }
  const end = new Date(ny, nm, clampDay(ny, nm, payday));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.max(1, Math.round((end - today) / 864e5));
  return { start, end, daysLeft };
}

export function previousPeriod(p, payday) {
  return periodFor(payday, p.start.getTime() - 864e5);
}

const inP = (iso, p) => { const d = new Date(iso); return d >= p.start && d < p.end; };

export function summary(state, nowMs = Date.now()) {
  const s = state.settings;
  const p = periodFor(s.payday, nowMs);
  const txs = state.tx.filter(t => inP(t.date, p));
  const spent = txs.filter(t => t.kind === 'out' && t.currency === 'QAR').reduce((a, t) => a + t.amount, 0);
  // الراتب نفسه محسوب في «الدخل»، فما ننحسبه مرتين
  const extraIn = txs.filter(t => t.kind === 'in' && t.cat !== 'salary' && t.currency === 'QAR').reduce((a, t) => a + t.amount, 0);
  const saved = (state.saves || []).filter(v => inP(v.date, p)).reduce((a, v) => a + v.amount, 0);
  const total = s.income + extraIn;
  const remaining = total - spent - saved;
  const todayStr = new Date(nowMs).toDateString();
  const spentToday = txs.filter(t => t.kind === 'out' && t.currency === 'QAR' && new Date(t.date).toDateString() === todayStr).reduce((a, t) => a + t.amount, 0);
  // «تقدر تصرف اليوم»: الباقي من بداية اليوم ÷ الأيام الباقية، ناقص اللي انصرف اليوم
  const perDay = (remaining + spentToday) / p.daysLeft;
  const canToday = perDay - spentToday;
  const foreign = txs.filter(t => t.kind === 'out' && t.currency !== 'QAR');
  return { p, txs, spent, extraIn, saved, total, remaining, spentToday, perDay, canToday, foreign };
}

export function byCategory(txs) {
  const m = {};
  for (const t of txs) if (t.kind === 'out' && t.currency === 'QAR') m[t.cat] = (m[t.cat] || 0) + t.amount;
  return Object.entries(m).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
}

export function topMerchant(txs) {
  const m = {};
  for (const t of txs) if (t.kind === 'out' && t.merchant && t.currency === 'QAR') {
    const k = normMerchant(t.merchant);
    m[k] = m[k] || { name: t.merchant, v: 0, n: 0 };
    m[k].v += t.amount; m[k].n += 1;
  }
  return Object.values(m).sort((a, b) => b.v - a.v)[0] || null;
}

// دمج نسخة احتياطية مع البيانات الحالية بدون تكرار (نفس المعرّف، أو نفس الوقت والمبلغ والمحل)
export function mergeData(cur, inc) {
  const key = t => `${t.date}|${t.amount}|${normMerchant(t.merchant)}|${t.kind}`;
  const ids = new Set(cur.tx.map(t => t.id)), keys = new Set(cur.tx.map(key));
  const tx = [...cur.tx, ...inc.tx.filter(t => !ids.has(t.id) && !keys.has(key(t)))]
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const goalIds = new Set(cur.goals.map(g => g.id));
  const saveIds = new Set(cur.saves.map(v => v.id));
  const newSaves = inc.saves.filter(v => !saveIds.has(v.id));
  const goals = [...cur.goals.map(g => ({ ...g })), ...inc.goals.filter(g => !goalIds.has(g.id)).map(g => ({ ...g, saved: 0 }))];
  // رصيد الأهداف = مجموع حركاتها، عشان الدمج يبقى صحيح
  const saves = [...cur.saves, ...newSaves];
  for (const g of goals) { const s = saves.filter(v => v.goalId === g.id).reduce((a, v) => a + v.amount, 0); if (saves.some(v => v.goalId === g.id)) g.saved = s; }
  const bal = [cur.lastBalance, inc.lastBalance].filter(Boolean).sort((a, b) => new Date(b.date) - new Date(a.date))[0] || null;
  return {
    ...cur,
    settings: cur.settings.income > 0 ? cur.settings : inc.settings,
    tx, goals, saves,
    learned: { ...inc.learned, ...cur.learned },
    seen: [...new Set([...cur.seen, ...inc.seen])],
    lastBalance: bal,
  };
}

// هل الدخل الوارد هو الراتب؟ (قريب من يوم الراتب ومبلغه قريب من الدخل)
export function looksLikeSalary(amount, dateIso, settings) {
  if (!settings.income) return false;
  const d = new Date(dateIso);
  const p = periodFor(settings.payday, d.getTime());
  const near = Math.abs(d - p.start) <= 3 * 864e5 || Math.abs(p.end - d) <= 3 * 864e5;
  return near && amount >= settings.income * 0.8 && amount <= settings.income * 1.2;
}
