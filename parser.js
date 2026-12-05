// قارئ رسائل البنك: يطلع المبلغ والمحل والتاريخ والرصيد من رسالة صرف.
// ما يحفظ نص الرسالة ولا أرقام البطاقة؛ يرجّع الحقول بس.
// مبني على أشكال عامة. ينضبط على رسائل QIB الحقيقية لما توصل العينات.

const CUR = String.raw`(QAR|QR|USD|SAR|AED|KWD|BHD|OMR|EUR|GBP|TRY|EGP|ر\.?\s?ق|ريال(?:\s?قطري)?|دولار|درهم|دينار)`;
const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;

const CUR_MAP = { QR: 'QAR', 'ريال': 'QAR', 'ريال قطري': 'QAR', 'ريالقطري': 'QAR', 'دولار': 'USD', 'درهم': 'AED', 'دينار': 'KWD' };

export function normalizeDigits(s) {
  return String(s)
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/٫/g, '.').replace(/٬/g, ',')
    .replace(/\u00A0/g, ' ');
}

function normCur(c) {
  c = c.replace(/\s+/g, ' ').trim();
  if (/^ر\.?\s?ق$/.test(c)) return 'QAR';
  return CUR_MAP[c] || CUR_MAP[c.replace(/\s/g, '')] || c.toUpperCase();
}

const toNum = s => parseFloat(s.replace(/,/g, ''));

const BAL_KEY = /(avail(?:able)?\.?\s*(?:bal(?:ance)?|limit)|\bbal(?:ance)?\b|الرصيد|رصيدك|المتاح|المتبقي)[^\d]{0,25}$/i;
const SKIP = /(\bOTP\b|one[- ]time|verification code|activation code|\bPIN\b|password|رمز التحقق|رمز التفعيل|كلمة المرور|الرمز السري)/i;
const DECLINED = /(declined|rejected|failed|unsuccessful|insufficient|not\s+(?:been\s+)?(?:approved|completed)|مرفوض|رفض|لم تتم|غير ناجح|رصيد غير كاف)/i;
const IN_KEY = /(credited|deposit(?:ed)?|received|incoming|refund(?:ed)?|reversal|reversed|salary|cash\s?back|إيداع|ايداع|وارد|واردة|استلام|استلمت|راتب|استرداد|مسترد|تمت إضافة|تم اضافة|إضافة مبلغ|اضافة مبلغ|دائن)/i;
const ATM_KEY = /(\bATM\b|cash withdrawal|withdrawn|withdrawal|سحب)/i;
const OUT_KEY = /(purchase|debited|debit\b|spent|payment|paid|\bPOS\b|e-?commerce|online|transaction|trx|txn|transfer(?:red)?\b|شراء|مشتريات|خصم|مدين|دفع|سداد|عملية|تحويل صادر|حوالة)/i;

function findAmounts(t) {
  const out = [];
  // المبلغ والعملة لازم يكونون في نفس السطر (رسائل QIB تحط التاريخ في سطر بعد «QAR»)
  const re1 = new RegExp(CUR + String.raw`[ \t]*` + NUM, 'gi');
  const re2 = new RegExp(NUM + String.raw`[ \t]*` + CUR, 'gi');
  let m;
  while ((m = re1.exec(t))) out.push({ i: m.index, end: m.index + m[0].length, amount: toNum(m[2]), currency: normCur(m[1]) });
  while ((m = re2.exec(t))) {
    const s = m.index, e = s + m[0].length;
    if (!out.some(o => s < o.end && e > o.i)) out.push({ i: s, end: e, amount: toNum(m[1]), currency: normCur(m[2]) });
  }
  out.sort((a, b) => a.i - b.i);
  for (const o of out) o.isBalance = BAL_KEY.test(t.slice(Math.max(0, o.i - 40), o.i));
  return out;
}

function cleanMerchant(s) {
  if (!s) return '';
  s = s.replace(/\b(?:card|ending|xx+|\*+)\S*/gi, ' ')
       .replace(/\d{4,}/g, ' ')
       .replace(/[*#]+/g, ' ')
       .replace(/\s{2,}/g, ' ')
       .replace(/^[\s:\-–]+|[\s:\-–.,،]+$/g, '')
       .replace(/\s*عن\s+طريق.*$/, '')                     // «عن طريق الجوال المصرفي»
       .replace(/\s+(?:DOHA|DOHA QA|QA|QAT|الدوحة)$/i, '')  // QIB تكتب المدينة بعد اسم المحل
       .replace(/^(.{8,}\S)DOHA$/i, '$1')                   // أحيانًا المدينة لاصقة: «UMMAL AMDOHA»
       .trim();
  if (!s || /^\d/.test(s) || s.length < 2) return '';
  return s.slice(0, 40);
}

function findMerchant(t, kind) {
  const stopEn = String.raw`(?=\s+(?:on|for|using|with|via|dated?|at\s+\d|ref|from\s+card|by)\b|[,;|\n]|\.(?=\s|$)|\s+\d{1,2}[\/\-.]\d|\s+(?:avail|bal)|$)`;
  const stopAr = String.raw`(?=\s+(?:بتاريخ|بمبلغ|الرصيد|رصيدك|المتاح|في\s+\d|يوم|الساعة|باستخدام|ببطاقة|بطاقة|عن\s+طريق|من\s+(?:ال)?حساب|من\s+(?:ال)?بطاقة)|[,،;|\n]|\.(?=\s|$)|$)`;
  const pats = [
    new RegExp(String.raw`(?:merchant|merchant name|store)\s*[:\-]\s*(.+?)` + stopEn, 'i'),
    new RegExp(String.raw`(?:التاجر|المتجر|اسم التاجر|الجهة)\s*[:\-]?\s*(.+?)` + stopAr, 'i'),
    new RegExp(String.raw`\bat\s+(?!\d)(.+?)` + stopEn, 'i'),
    new RegExp(String.raw`(?:لدى|عند|في متجر|من متجر)\s+(.+?)` + stopAr, 'i'),
  ];
  if (kind === 'in') {
    pats.push(new RegExp(String.raw`\bfrom\s+(?!card|a\/c|acc)(.+?)` + stopEn, 'i'));
    pats.push(new RegExp(String.raw`(?:من|المرسل)\s*:?\s+(?!بطاقة|حساب)(.+?)` + stopAr, 'i'));
  } else {
    pats.push(new RegExp(String.raw`\bto\s+(?!your|card|a\/c|acc)(.+?)` + stopEn, 'i'));
    pats.push(new RegExp(String.raw`(?:إلى|الى|للمستفيد)\s*:?\s+(?!حساب|بطاقة)(.+?)` + stopAr, 'i'));
  }
  for (const p of pats) {
    const m = t.match(p);
    const c = m && cleanMerchant(m[1]);
    if (c) return c;
  }
  return '';
}

const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function findDate(t, now) {
  let d = null, m;
  if ((m = t.match(/(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/))) d = new Date(+m[1], +m[2] - 1, +m[3]);
  else if ((m = t.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))) {
    let y = +m[3]; if (y < 100) y += 2000;
    d = new Date(y, +m[2] - 1, +m[1]);
  } else if ((m = t.match(/(\d{1,2})[\s\-]([A-Za-z]{3})[A-Za-z]*[\s\-,]*(\d{2,4})/)) && MON[m[2].toLowerCase()] !== undefined) {
    let y = +m[3]; if (y < 100) y += 2000;
    d = new Date(y, MON[m[2].toLowerCase()], +m[1]);
  }
  if (!d || isNaN(d)) return new Date(now);
  const tm = t.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM|ص|م)?/i);
  if (tm) {
    let h = +tm[1];
    const ap = (tm[3] || '').toUpperCase();
    if ((ap === 'PM' || ap === 'م') && h < 12) h += 12;
    if ((ap === 'AM' || ap === 'ص') && h === 12) h = 0;
    d.setHours(h, +tm[2]);
  } else if (d.toDateString() === new Date(now).toDateString()) {
    const n = new Date(now); d.setHours(n.getHours(), n.getMinutes());
  } else d.setHours(12, 0);
  // تاريخ بعيد عن اليوم بأكثر من ٦٠ يوم = غالبًا قراءة غلط
  if (Math.abs(d - now) > 60 * 864e5) return new Date(now);
  return d;
}

export function hashText(s) {
  s = normalizeDigits(s).replace(/\s+/g, ' ').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/**
 * يرجّع:
 *  { ok:true, kind:'out'|'in', sub, amount, currency, merchant, balance, date }
 *  أو { ok:false, reason:'otp'|'declined'|'no-amount'|'unknown' }
 */
export function parseBankSms(raw, now = Date.now()) {
  const t = normalizeDigits(raw || '').trim();
  if (!t) return { ok: false, reason: 'empty' };
  if (SKIP.test(t)) return { ok: false, reason: 'otp' };
  if (DECLINED.test(t)) return { ok: false, reason: 'declined' };

  const amounts = findAmounts(t);
  let main = amounts.find(a => !a.isBalance);
  if (!main) {
    const m = t.match(new RegExp(String.raw`(?:amount|amt|بمبلغ|مبلغ|المبلغ)\s*[:\-]?\s*` + NUM, 'i'));
    if (m) main = { amount: toNum(m[1]), currency: 'QAR' };
  }
  if (!main || !(main.amount > 0)) return { ok: false, reason: 'no-amount' };
  const balObj = amounts.find(a => a.isBalance);

  let kind, sub;
  if (ATM_KEY.test(t)) { kind = 'out'; sub = 'atm'; }
  else if (IN_KEY.test(t)) { kind = 'in'; sub = /refund|reversal|reversed|استرداد|مسترد|cash\s?back/i.test(t) ? 'refund' : (/salary|راتب/i.test(t) ? 'salary' : 'credit'); }
  else if (OUT_KEY.test(t)) { kind = 'out'; sub = /transfer|تحويل|حوالة/i.test(t) && !/purchase|شراء/i.test(t) ? 'transfer' : 'purchase'; }
  else return { ok: false, reason: 'unknown' };

  // آخر أرقام البطاقة/الحساب (عشان نعرف أي بطاقة)، ونوع البطاقة
  const cardM = t.match(/(?:بطاقة|البطاقة|card)[^\d*\n]{0,25}[*xX•]+\s*(\d{1,4})/i) || t.match(/(?:بطاقة|البطاقة|card)[^\d*\n]{0,25}(\d{1,4})[*xX•]+/i);
  const accM = t.match(/(?:حساب|الحساب|account|a\/c|acct)[^\d*\n]{0,25}\d*[*xX•]+\s*(\d{1,4})/i);
  const isCredit = /ائتمان|ائتمانية|credit\s*card/i.test(t);
  if (/سداد|repayment|payment\s+to\s+(?:your\s+)?(?:credit\s+)?card/i.test(t) && /بطاقة|card/i.test(t) && kind === 'out' && !/شراء|purchase/i.test(t)) sub = 'cardpay';

  return {
    ok: true,
    kind, sub,
    cardHint: cardM ? cardM[1] : null,
    accountHint: accM ? accM[1] : null,
    isCredit,
    amount: Math.round(main.amount * 100) / 100,
    currency: main.currency,
    merchant: sub === 'atm' ? 'سحب صراف' : findMerchant(t, kind),
    balance: balObj ? balObj.amount : null,
    date: findDate(t, now).toISOString(),
  };
}
