'use strict';

function shiftMonth(month, delta) {
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error('Mes inválido.');
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}

function planTotals(plan) {
  const money = (value) => Math.max(Math.round(Number(value) || 0), 0);
  const expectedSalary = money(plan.expectedSalary);
  const otherIncome = money(plan.otherIncome);
  const fixedCommitments = money(plan.fixedCommitments);
  const variableBudget = money(plan.variableBudget);
  const cardPayment = money(plan.cardPayment);
  const savingsTarget = money(plan.savingsTarget);
  const plannedPurchases = money(plan.plannedPurchases);
  const income = expectedSalary + otherIncome;
  const outflow = fixedCommitments + variableBudget + cardPayment + savingsTarget + plannedPurchases;
  return { income, outflow, result: income - outflow };
}

function budgetPace(lifestyleBudget, spent, dayOfCycle, cycleLengthDays = 30) {
  const budget = Math.max(Math.round(Number(lifestyleBudget) || 0), 0);
  const expenses = Math.max(Math.round(Number(spent) || 0), 0);
  const day = Math.min(Math.max(Math.round(Number(dayOfCycle) || 1), 1), cycleLengthDays);
  const expectedSpent = Math.round(budget * (day / cycleLengthDays));
  return {
    lifestyleBudget: budget,
    spent: expenses,
    remaining: budget - expenses,
    dayOfCycle: day,
    cycleLengthDays,
    expectedSpent,
    paceDelta: expectedSpent - expenses,
  };
}

module.exports = { shiftMonth, planTotals, budgetPace };
