'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { seed, localDate, reviewDue, summarize, saveGoal, saveQuestion } = require('../model.js');

const today = '2026-03-09';
const empty = () => ({ goals: [], questions: [], history: [] });
const goal = (change = {}) => ({
  title: 'Plant a tree', horizon: 'Near', category: 'Want', status: 'Active',
  objective: 'Shade the porch.', action: 'Choose a tree.', review: today, ...change
});

test('the model loads in a classic browser script without CommonJS or a DOM', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../model.js'), 'utf8'), context);
  assert.equal(vm.runInContext('Ledger.seed("2026-03-09").goals.length', context), 7);
});

test('local dates use local calendar fields and preserve leading zeroes', () => {
  assert.equal(localDate(new Date(2024, 1, 29, 23, 59)), '2024-02-29');
  assert.equal(localDate(new Date(2027, 0, 1, 0, 1)), '2027-01-01');
  assert.match(localDate(), /^\d{4}-\d{2}-\d{2}$/);
});

test('sample goals and questions are relative, deterministic, serializable and independent', () => {
  for (const [date, overdue] of [[today, '2026-03-06'], ['2024-03-03', '2024-02-29'], ['2027-01-01', '2026-12-29']]) {
    const state = seed(date);
    const [gate, swap] = state.goals;
    assert.equal(state.goals.length, 7);
    assert.deepEqual([gate.title, gate.review, gate.cost, gate.category, gate.status, gate.horizon],
      ['Repair the garden gate', overdue, null, 'Need', 'Active', 'Near']);
    assert.deepEqual([swap.title, swap.cost, swap.hours, swap.review, swap.category, swap.status],
      ['Host a seed swap', 0, 2, date, 'Want', 'Deferred']);
    assert.equal(state.goals.filter(g => g.status === 'Completed').length, 1);
    assert.equal(state.goals.filter(g => g.review > date).length, 4);
    assert.equal(new Set(state.goals.map(g => g.horizon)).size, 4);
    assert.ok(state.questions.length >= 2 && state.questions.length <= 3);
    assert.ok(state.questions.every(q => state.goals.some(g => g.id === q.goalId)));
    assert.ok(state.history.every((h, i) => !i || state.history[i - 1].date >= h.date));
    assert.equal(new Set(state.history.map(h => h.id)).size, state.history.length);
    assert.deepEqual(state, JSON.parse(JSON.stringify(state)));
    assert.deepEqual(state, seed(date));
    gate.title = 'Changed';
    assert.equal(seed(date).goals[0].title, 'Repair the garden gate');
  }
});

test('due checks include today and overdue deferred goals, never missing dates or closed goals', () => {
  for (const status of ['Active', 'Deferred']) {
    assert.equal(reviewDue(goal({ status }), today), true);
    assert.equal(reviewDue(goal({ status, review: '2026-03-08' }), today), true);
    assert.equal(reviewDue(goal({ status, review: '2026-03-10' }), today), false);
    assert.equal(reviewDue(goal({ status, review: '' }), today), false);
  }
  for (const status of ['Completed', 'Cancelled']) assert.equal(reviewDue(goal({ status }), today), false);
});

test('open totals separate an explicit zero from a missing amount and exclude closed records', () => {
  assert.deepEqual(summarize(empty(), today), { open: 0, due: 0, cost: 0, hours: 0, funded: 0,
    missingCost: 0, missingHours: 0, missingFunded: 0 });
  const state = seed(today);
  assert.deepEqual(summarize(state, today), { open: 6, due: 2, cost: 22135, hours: 33, funded: 6145,
    missingCost: 1, missingHours: 1, missingFunded: 1 });
  const goals = [
    goal({ cost: 0.1, hours: 0, funded: null }),
    goal({ cost: 0.2, hours: null, funded: 0, status: 'Deferred' }),
    goal({ status: 'Cancelled', cost: 900, hours: 900, funded: 900 }),
    goal({ status: 'Completed', cost: null, hours: 900, funded: 900 })
  ];
  assert.deepEqual(summarize({ goals }, today), { open: 2, due: 2, cost: 0.3, hours: 0, funded: 0,
    missingCost: 0, missingHours: 1, missingFunded: 1 });
});

test('saving a goal normalizes forms and records independent snapshots without altering the input', () => {
  const initial = empty();
  const fields = Object.freeze(goal({ id: '', cost: ' 12.50 ', hours: '0', funded: ' ', title: ' Plant a tree ',
    created: '1900-01-01', target: '2028-02-29' }));
  const next = saveGoal(initial, fields, today);
  assert.deepEqual(initial, empty());
  const original = structuredClone(next);
  const first = next.goals[0];
  assert.deepEqual([first.title, first.cost, first.hours, first.funded], ['Plant a tree', 12.5, 0, null]);
  assert.equal(first.created, today);
  assert.equal(next.history[0].before, null);
  assert.deepEqual(next.history[0].after, first);
  assert.notEqual(next.history[0].after, first);
  const edited = saveGoal(next, { id: first.id, hours: '.75', cost: null, funded: '0', review: '2026-03-01' }, '2026-03-10');
  assert.deepEqual(next, original);
  assert.equal(edited.goals.length, 1);
  const updated = edited.goals[0];
  assert.deepEqual([updated.hours, updated.funded, updated.cost, updated.status], [0.75, 0, null, 'Active']);
  assert.equal(updated.created, today);
  assert.equal(updated.updated, '2026-03-10');
  assert.equal(updated.target, '2028-02-29');
  assert.deepEqual(edited.history[0].before, first);
  assert.notEqual(edited.history[0].before, first);
  assert.deepEqual(edited.history[0].after, updated);
  assert.equal(edited.history[1].date, today);
});

test('open goal validation and explicit status transitions preserve user choices', () => {
  for (const [change, message] of [
    [{ title: '  ' }, /name/i], [{ objective: '' }, /objective/i], [{ horizon: 'Soon' }, /horizon/i],
    [{ status: 'Paused' }, /status/i], [{ category: 'Other' }, /category/i],
    [{ action: '' }, /next action/i], [{ review: ' ' }, /review/i],
    [{ status: 'Deferred', action: '' }, /reopen/i], [{ status: 'Deferred', review: '' }, /review/i],
    [{ status: 'Completed', notes: '  ' }, /outcome/i], [{ status: 'Cancelled' }, /reason/i],
    [{ id: 'unrecognized' }, /found/i]
  ]) assert.throws(() => saveGoal(empty(), goal(change), today), message);

  const state = saveGoal(empty(), goal({ status: 'Deferred', action: 'Wait for approval.', funded: 80, cost: 80 }), today);
  const id = state.goals[0].id;
  assert.equal(state.goals[0].status, 'Deferred');
  for (const status of ['Completed', 'Cancelled']) {
    const closed = saveGoal(state, { id, status, notes: 'Decision recorded.', action: '', review: '' }, today);
    assert.equal(summarize(closed, today).open, 0);
    assert.equal(closed.history[0].before.status, 'Deferred');
    assert.equal(closed.history[0].after.status, status);
    assert.throws(() => saveGoal(closed, { id, status: 'Active' }, today), /action/i);
    const reopened = saveGoal(closed, { id, status: 'Active', review: today, action: 'Confirm dates.' }, today);
    assert.equal(summarize(reopened, today).due, 1);
    assert.equal(reopened.history.length, 3);
  }
});

test('invalid dates and invalid numeric input cannot enter the ledger', () => {
  for (const bad of ['2025-02-29', '2024-04-31', '2026-13-01', '2026-1-2', '2026-03-09T05:00Z', '0000-03-01']) {
    for (const key of ['review', 'target']) {
      assert.throws(() => saveGoal(empty(), goal({ [key]: bad }), today), /date/i);
    }
    assert.throws(() => seed(bad), /date/i);
    assert.throws(() => saveGoal(empty(), goal(), bad), /date/i);
  }
  for (const field of ['cost', 'hours', 'funded']) {
    for (const bad of [-1, ' -1 ', NaN, Infinity, '1e500', 'two', '0x10', false, {}]) {
      assert.throws(() => saveGoal(empty(), goal({ [field]: bad }), today), /number/i);
    }
  }
});

test('questions support only linked and explicit edits, preserve history and never change goals', () => {
  const state = saveGoal(empty(), goal(), today);
  const input = { goalId: state.goals[0].id, question: ' What is the estimate? ', professional: ' Arborist ' };
  for (const [change, error] of [[{ id: 'unknown' }, /found/i], [{ goalId: 'absent' }, /goal/i],
    [{ professional: '' }, /professional/i], [{ question: ' ' }, /question/i]]) {
    assert.throws(() => saveQuestion(state, { ...input, ...change }, today), error);
  }
  const next = saveQuestion(state, input, today);
  assert.equal(state.questions.length, 0);
  assert.deepEqual(next.goals, state.goals);
  const added = next.questions[0];
  assert.equal(added.question, 'What is the estimate?');
  assert.equal(added.response, '');
  assert.equal(added.professional, 'Arborist');
  const edited = saveQuestion(next, { id: added.id, response: '  $50  ', followUp: 'Confirm delivery.' }, '2026-03-10');
  assert.equal(next.questions[0].response, '');
  assert.equal(edited.questions.length, 1);
  assert.deepEqual(edited.questions[0], { ...added, response: '$50', followUp: 'Confirm delivery.', updated: '2026-03-10' });
  assert.equal(edited.history[0].goalId, input.goalId);
  assert.equal(edited.history[0].before, null);
  assert.equal(edited.history[0].after, null);
  assert.equal(edited.history.length, 3);
  assert.deepEqual(edited.goals, state.goals);
  assert.throws(() => saveQuestion(next, input, 'not a date'), /date/i);
});
