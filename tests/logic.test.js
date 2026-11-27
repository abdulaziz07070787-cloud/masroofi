import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodFor, summary, guessCategory, looksLikeSalary, byCategory } from '../logic.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

test('الفترة قبل يوم الراتب', () => {
  const p = periodFor(27, at(2026, 11, 23));
  assert.equal(p.start.getDate(), 27); assert.equal(p.start.getMonth(), 9);
  assert.equal(p.end.getMonth(), 10);
  assert.equal(p.daysLeft, 4);
});

test('الفترة يوم الراتب نفسه تبدأ من جديد', () => {
  const p = periodFor(27, at(2026, 11, 27));
  assert.equal(p.start.getMonth(), 10);
  assert.equal(p.daysLeft, 30);
});

test('يوم ٣١ في شهر قصير', () => {
  const p = periodFor(31, at(2026, 3, 1));
  assert.equal(p.start.getMonth(), 1); assert.equal(p.start.getDate(), 28);
  assert.equal(p.end.getMonth(), 2); assert.equal(p.end.getDate(), 31);
});

test('الفترة عبر نهاية السنة', () => {
  const p = periodFor(27, at(2027, 1, 5));
  assert.equal(p.start.getFullYear(), 2026); assert.equal(p.start.getMonth(), 11);
});

test('الباقي و«تقدر تصرف اليوم»', () => {
  const now = at(2026, 11, 23, 18);
  const iso = (d, h = 10) => new Date(2026, 10, d, h).toISOString();
  const state = {
    settings: { income: 8000, payday: 27 },
    tx: [
      { kind: 'out', amount: 4490, currency: 'QAR', cat: 'bills', date: new Date(2026, 9, 30).toISOString() },
      { kind: 'out', amount: 120, currency: 'QAR', cat: 'food', date: iso(23) },
      { kind: 'in', amount: 300, currency: 'QAR', cat: 'income', date: iso(20) },
      { kind: 'in', amount: 8000, currency: 'QAR', cat: 'salary', date: new Date(2026, 9, 27, 8).toISOString() },
      { kind: 'out', amount: 50, currency: 'USD', cat: 'fun', date: iso(21) },
      { kind: 'out', amount: 999, currency: 'QAR', cat: 'food', date: new Date(2026, 9, 20).toISOString() }, // الشهر اللي قبل
    ],
    saves: [{ amount: 1050, date: iso(1) }],
  };
  const s = summary(state, now);
  assert.equal(s.spent, 4610);
  assert.equal(s.total, 8300);            // الراتب ما ينحسب مرتين، والتحويل ينضاف
  assert.equal(s.remaining, 8300 - 4610 - 1050);
  assert.equal(s.spentToday, 120);
  assert.equal(s.p.daysLeft, 4);
  assert.equal(Math.round(s.canToday * 100) / 100, (2640 + 120) / 4 - 120);
  assert.equal(s.foreign.length, 1);
  assert.equal(byCategory(s.txs)[0].id, 'bills');
});

test('التصنيف التلقائي والتعلّم', () => {
  assert.equal(guessCategory('TALABAT QATAR'), 'delivery');
  assert.equal(guessCategory('WOQOD STATION 12'), 'fuel');
  assert.equal(guessCategory('LULU HYPERMARKET'), 'shopping');
  assert.equal(guessCategory('Karak House'), 'food');
  assert.equal(guessCategory('XYZ LLC'), 'other');
  assert.equal(guessCategory('XYZ LLC', { 'xyz llc': 'bills' }), 'bills');
  assert.equal(guessCategory('anything', {}, 'atm'), 'cash');
});

test('كشف الراتب', () => {
  const s = { income: 8000, payday: 27 };
  assert.equal(looksLikeSalary(8000, new Date(2026, 10, 27, 9).toISOString(), s), true);
  assert.equal(looksLikeSalary(8000, new Date(2026, 10, 12).toISOString(), s), false);
  assert.equal(looksLikeSalary(300, new Date(2026, 10, 27).toISOString(), s), false);
});
