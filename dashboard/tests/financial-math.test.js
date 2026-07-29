'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  shiftMonth,
  thirdToLastBusinessDay,
  financialMonthCycle,
  currentFinancialCycle,
  planTotals,
  budgetPace,
  cashAvailableToSave,
} = require('../src/financial-math');

test('shiftMonth cruza años sin perder el formato', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('planTotals separa ingreso, salidas y exceso final', () => {
  assert.deepEqual(planTotals({
    expectedSalary: 1_800_000,
    otherIncome: 100_000,
    fixedCommitments: 250_000,
    variableBudget: 450_000,
    cardPayment: 300_000,
    savingsTarget: 500_000,
    plannedPurchases: 50_000,
  }), { income: 1_900_000, outflow: 1_550_000, result: 350_000 });
});

test('budgetPace compara únicamente el ciclo vigente', () => {
  assert.deepEqual(budgetPace(426_000, 200_000, 15), {
    lifestyleBudget: 426_000,
    spent: 200_000,
    remaining: 226_000,
    dayOfCycle: 15,
    cycleLengthDays: 30,
    expectedSpent: 213_000,
    paceDelta: 13_000,
  });
});

test('ahorro disponible reserva primero el presupuesto para vivir', () => {
  assert.equal(cashAvailableToSave(520_129, 426_098), 94_031);
  assert.equal(cashAvailableToSave(300_000, 426_098), 0);
});

test('antepenúltimo día hábil excluye fines de semana y feriados chilenos', () => {
  assert.equal(thirdToLastBusinessDay('2026-06'), '2026-06-26');
  assert.equal(thirdToLastBusinessDay('2026-06', ['2026-06-29']), '2026-06-25');
  assert.equal(thirdToLastBusinessDay('2026-07', ['2026-07-16']), '2026-07-29');
});

test('mes financiero usa sueldo observado y predice el pago siguiente', () => {
  const cycle = financialMonthCycle('2026-07', ['2026-06-29', '2026-07-16'], [
    '2026-06-24',
  ]);
  assert.deepEqual(cycle, {
    month: '2026-07',
    start: '2026-06-24',
    end: '2026-07-28',
    nextPayDate: '2026-07-29',
    startSource: 'observed',
    nextPayDateSource: 'estimated',
    cycleLengthDays: 35,
  });
});

test('el antepenúltimo día hábil abre el mes financiero siguiente', () => {
  assert.equal(currentFinancialCycle('2026-07-28', ['2026-07-16']).month, '2026-07');
  const august = currentFinancialCycle('2026-07-29', ['2026-07-16']);
  assert.equal(august.month, '2026-08');
  assert.equal(august.start, '2026-07-29');
  assert.equal(august.dayOfCycle, 1);
});
