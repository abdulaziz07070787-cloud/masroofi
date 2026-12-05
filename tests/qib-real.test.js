// رسائل بنفس شكل رسائل QIB الحقيقية بالضبط (الأسطر والكلمات والمسافات)،
// لكن المبالغ والرصيد ورقم الحساب واسم المحل كلها مغيّرة، عشان المستودع عام.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankSms } from '../parser.js';
import { guessCategory } from '../logic.js';

const NOW = new Date(2026, 10, 27, 18, 0).getTime();

const SALARY = `إيداع الراتب بمبلغ 9,876.00 QAR
إلى الحساب الجاري 000000***00
الرصيد الجديد: 12,345.67 QAR
26/11/26 04:48`;

const PURCHASE = `تم خصم QAR 30.50
من بطاقة ***0 لدى SAMPLE SUPERMARKET       DOHA من الحساب الجاري 000000***00
الرصيد الجديد: 12,315.17 QAR
في حال الشك في العملية يرجى الاتصال 40000000
27/11/26 12:16`;

test('شكل QIB: تنظيف اسم المحل', () => {
  const a = parseBankSms('تم خصم QAR 99.00\nمن الحساب الجاري 000000***00 لدى Ooredoo عن طريق الجوال المصرفي\n29/11/26 08:52', NOW);
  assert.equal(a.merchant, 'Ooredoo');
  assert.equal(guessCategory(a.merchant), 'bills');
  const b = parseBankSms('تم خصم QAR 12.00\nمن بطاقة ***0 لدى SAMPLE EXPRS UMMAL AMDOHA من الحساب الجاري 000000***00\n29/11/26 22:15', NOW);
  assert.equal(b.merchant, 'SAMPLE EXPRS UMMAL AM');
  assert.equal(guessCategory(b.merchant), 'shopping');
});

test('شكل QIB: إيداع الراتب', () => {
  const r = parseBankSms(SALARY, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'in');
  assert.equal(r.sub, 'salary');
  assert.equal(r.amount, 9876);
  assert.equal(r.currency, 'QAR');
  assert.equal(r.balance, 12345.67);
  const d = new Date(r.date);
  assert.deepEqual([d.getDate(), d.getMonth(), d.getHours(), d.getMinutes()], [26, 10, 4, 48]);
});

test('شكل QIB: خصم من البطاقة', () => {
  const r = parseBankSms(PURCHASE, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'out');
  assert.equal(r.sub, 'purchase');
  assert.equal(r.amount, 30.5);
  assert.equal(r.currency, 'QAR');
  assert.equal(r.merchant, 'SAMPLE SUPERMARKET');
  assert.equal(r.balance, 12315.17);
  const d = new Date(r.date);
  assert.deepEqual([d.getDate(), d.getMonth(), d.getHours(), d.getMinutes()], [27, 10, 12, 16]);
  assert.equal(guessCategory(r.merchant), 'shopping');
});

test('شكل QIB: آخر أرقام البطاقة والحساب', () => {
  const r = parseBankSms(PURCHASE, NOW);
  assert.equal(r.cardHint, '0');
  assert.equal(r.accountHint, '00');
  assert.equal(r.isCredit, false);
  const v = parseBankSms('تم خصم QAR 75.00 من بطاقة الائتمان ***23 لدى SAMPLE CAFE\n02/12/26 10:00', NOW);
  assert.equal(v.cardHint, '23');
  assert.equal(v.isCredit, true);
});

// نفس شكل رسالة الفيزا من QIB (الأرقام وهمية)
const VISA = `خصم QAR 69.99
من البطاقة الائتمانية **1234
لدى APPLE.COM/BILL ITUNES.COM
الرصيد: QAR 4,000.00
للإستفسار 40000000
05/12/26 10:25`;

test('شكل QIB: خصم من البطاقة الائتمانية', () => {
  const r = parseBankSms(VISA, new Date(2026, 11, 5, 12).getTime());
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'out');
  assert.equal(r.amount, 69.99);
  assert.equal(r.merchant, 'APPLE.COM/BILL ITUNES.COM');
  assert.equal(r.balance, 4000);
  assert.equal(r.isCredit, true);
  assert.equal(r.cardHint, '1234');
  assert.equal(guessCategory(r.merchant), 'fun');
  const d = new Date(r.date);
  assert.deepEqual([d.getDate(), d.getMonth(), d.getHours(), d.getMinutes()], [5, 11, 10, 25]);
});
