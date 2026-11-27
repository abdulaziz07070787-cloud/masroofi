// اختبارات قارئ رسائل البنك.
// العينات هنا مؤلّفة بأشكال شائعة (مو رسائل QIB حقيقية). لما توصل عينات حقيقية تنضاف تحت «QIB حقيقي».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankSms, hashText, normalizeDigits } from '../parser.js';

const NOW = new Date(2026, 10, 27, 18, 0).getTime();
const p = s => parseBankSms(s, NOW);

test('شراء بالإنجليزي مع رصيد', () => {
  const r = p('Your QIB Card ending 1234 was used for a purchase of QAR 48.50 at TALABAT QATAR on 27/11/2026 20:42. Available balance QAR 2,340.25');
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'out');
  assert.equal(r.sub, 'purchase');
  assert.equal(r.amount, 48.5);
  assert.equal(r.currency, 'QAR');
  assert.equal(r.merchant, 'TALABAT QATAR');
  assert.equal(r.balance, 2340.25);
  const d = new Date(r.date);
  assert.equal(d.getDate(), 27); assert.equal(d.getHours(), 20); assert.equal(d.getMinutes(), 42);
});

test('شراء بالعربي', () => {
  const r = p('تم شراء بمبلغ 71.50 ر.ق لدى WOQOD STATION 12 ببطاقة رقم ****1234 بتاريخ 27/11/26. الرصيد المتاح 2,268.75 ر.ق');
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'out');
  assert.equal(r.amount, 71.5);
  assert.equal(r.merchant, 'WOQOD STATION 12');
  assert.equal(r.balance, 2268.75);
});

test('أرقام هندية ومبلغ بفواصل', () => {
  const r = p('Purchase QAR ١٬٢٥٠٫٠٠ at LULU HYPERMARKET');
  assert.equal(r.ok, true);
  assert.equal(r.amount, 1250);
  assert.equal(r.merchant, 'LULU HYPERMARKET');
});

test('عملة ثانية', () => {
  const r = p('Purchase of USD 12.99 at NETFLIX.COM on 26-Nov-2026');
  assert.equal(r.ok, true);
  assert.equal(r.currency, 'USD');
  assert.equal(r.amount, 12.99);
  assert.equal(new Date(r.date).getDate(), 26);
});

test('تحويل وارد', () => {
  const r = p('Your account xxxx5678 has been credited with QAR 300.00 from AHMED ALI. Avail Bal: QAR 2,640.25');
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'in');
  assert.equal(r.amount, 300);
  assert.equal(r.merchant, 'AHMED ALI');
  assert.equal(r.balance, 2640.25);
});

test('راتب', () => {
  const r = p('Salary of QAR 8,000.00 credited to your account. Balance QAR 9,120.00');
  assert.equal(r.kind, 'in');
  assert.equal(r.sub, 'salary');
  assert.equal(r.amount, 8000);
});

test('سحب صراف', () => {
  const r = p('Cash withdrawal of QAR 200 from ATM DOHA CITY CENTER on 25/11/2026');
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'out');
  assert.equal(r.sub, 'atm');
  assert.equal(r.amount, 200);
});

test('استرداد', () => {
  const r = p('Refund of QAR 35.00 from AMAZON has been credited to your card');
  assert.equal(r.kind, 'in');
  assert.equal(r.sub, 'refund');
});

test('رمز تحقق ينرفض', () => {
  const r = p('Your OTP for purchase of QAR 120.00 at NOON is 482913. Do not share it.');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'otp');
});

test('عملية مرفوضة تنرفض', () => {
  const r = p('Transaction of QAR 90.00 at CARREFOUR was declined due to insufficient balance');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'declined');
});

test('رسالة دعاية بدون نوع عملية تنرفض', () => {
  const r = p('Enjoy 10% off up to QAR 100 with your QIB card this weekend!');
  assert.equal(r.ok, false);
});

test('رسالة بدون مبلغ تنرفض', () => {
  assert.equal(p('Dear customer, your card has been activated').ok, false);
});

test('المحل ما فيه رقم البطاقة', () => {
  const r = p('Purchase of QAR 20.00 at STARBUCKS 4012345678 card ending 1234');
  assert.ok(!/\d{4,}/.test(r.merchant), r.merchant);
});

test('البصمة ثابتة لنفس الرسالة', () => {
  assert.equal(hashText('a  b'), hashText('a b'));
  assert.notEqual(hashText('a b'), hashText('a c'));
  assert.equal(normalizeDigits('٤٥٫٥'), '45.5');
});
