'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { shiftMonth, planTotals, budgetPace } = require('../src/financial-math');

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
