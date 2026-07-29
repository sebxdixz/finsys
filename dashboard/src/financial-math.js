'use strict';

function shiftMonth(month, delta) {
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error('Mes inválido.');
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}

function shiftDate(date, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('Fecha inválida.');
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + Number(days || 0));
  return value.toISOString().slice(0, 10);
}

function daysBetween(from, to) {
  const start = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  return Math.round((end - start) / 86400000);
}

function thirdToLastBusinessDay(month, holidayDates = []) {
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error('Mes inválido.');
  const holidays = holidayDates instanceof Set ? holidayDates : new Set(holidayDates);
  const [year, number] = month.split('-').map(Number);
  const cursor = new Date(Date.UTC(year, number, 0, 12));
  let businessDays = 0;
  while (businessDays < 3) {
    const isoDate = cursor.toISOString().slice(0, 10);
    const weekDay = cursor.getUTCDay();
    if (weekDay !== 0 && weekDay !== 6 && !holidays.has(isoDate)) businessDays += 1;
    if (businessDays === 3) return isoDate;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  throw new Error('No fue posible calcular el día de pago.');
}

function observedSalaryMap(observedSalaryDates = []) {
  const result = new Map();
  [...observedSalaryDates].sort().forEach((date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return;
    const financialMonth = shiftMonth(date.slice(0, 7), 1);
    if (!result.has(financialMonth)) result.set(financialMonth, date);
  });
  return result;
}

function financialMonthCycle(month, holidayDates = [], observedSalaryDates = []) {
  const observed = observedSalaryDates instanceof Map
    ? observedSalaryDates : observedSalaryMap(observedSalaryDates);
  const previousCalendarMonth = shiftMonth(month, -1);
  const start = observed.get(month)
    || thirdToLastBusinessDay(previousCalendarMonth, holidayDates);
  const nextMonth = shiftMonth(month, 1);
  const nextStart = observed.get(nextMonth)
    || thirdToLastBusinessDay(month, holidayDates);
  return {
    month,
    start,
    end: shiftDate(nextStart, -1),
    nextPayDate: nextStart,
    startSource: observed.has(month) ? 'observed' : 'estimated',
    nextPayDateSource: observed.has(nextMonth) ? 'observed' : 'estimated',
    cycleLengthDays: daysBetween(start, nextStart),
  };
}

function currentFinancialCycle(asOf, holidayDates = [], observedSalaryDates = []) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(asOf))) throw new Error('Fecha inválida.');
  let month = asOf.slice(0, 7);
  let cycle = financialMonthCycle(month, holidayDates, observedSalaryDates);
  if (asOf < cycle.start) {
    month = shiftMonth(month, -1);
    cycle = financialMonthCycle(month, holidayDates, observedSalaryDates);
  } else if (asOf > cycle.end) {
    month = shiftMonth(month, 1);
    cycle = financialMonthCycle(month, holidayDates, observedSalaryDates);
  }
  return {
    ...cycle,
    dayOfCycle: Math.min(Math.max(daysBetween(cycle.start, asOf) + 1, 1), cycle.cycleLengthDays),
  };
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

function cashAvailableToSave(primaryBalance, remainingLivingBudget) {
  const balance = Math.max(Math.round(Number(primaryBalance) || 0), 0);
  const reserve = Math.max(Math.round(Number(remainingLivingBudget) || 0), 0);
  return Math.max(balance - reserve, 0);
}

module.exports = {
  shiftMonth,
  shiftDate,
  daysBetween,
  thirdToLastBusinessDay,
  observedSalaryMap,
  financialMonthCycle,
  currentFinancialCycle,
  planTotals,
  budgetPace,
  cashAvailableToSave,
};
