const Ledger = (() => {
  'use strict';

  const horizons = ['Near', 'Intermediate', 'Long-term', 'Generational'];
  const categories = ['Need', 'Want', 'Wish'];
  const statuses = ['Active', 'Deferred', 'Completed', 'Cancelled'];
  const text = value => String(value ?? '').trim();
  const isOpen = goal => goal.status === 'Active' || goal.status === 'Deferred';
  const two = n => String(n).padStart(2, '0');

  function localDate(date = new Date()) {
    return [String(date.getFullYear()).padStart(4, '0'), two(date.getMonth() + 1), two(date.getDate())].join('-');
  }

  // Calendar days stay strings. UTC is only used as a calendar for arithmetic on those strings.
  function calendarDay(value, label, optional = false) {
    const day = text(value);
    if (!day && optional) return '';
    const date = new Date(day + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000') ||
        !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== day) {
      throw new Error('Enter a valid ' + label + ' in YYYY-MM-DD format.');
    }
    return day;
  }

  function offset(day, days) {
    const date = new Date(day + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function required(value, message) {
    const trimmed = text(value);
    if (!trimmed) throw new Error(message);
    return trimmed;
  }

  function choice(value, options, label) {
    const selected = text(value);
    if (!options.includes(selected)) throw new Error('Choose a valid ' + label + '.');
    return selected;
  }

  function quantity(value, label) {
    if (value == null || (typeof value === 'string' && !value.trim())) return null;
    const raw = typeof value === 'string' ? value.trim() : value;
    const valid = typeof raw === 'number' ||
      (typeof raw === 'string' && /^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw));
    const n = valid ? Number(raw) : NaN;
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(label + ' must be zero or a positive number. Leave it blank if unknown.');
    }
    return n;
  }

  function reviewDue(goal, today = localDate()) {
    return isOpen(goal) && Boolean(goal.review) && goal.review <= today;
  }

  function summarize(state, today = localDate()) {
    const result = { open: 0, due: 0, cost: 0, hours: 0, funded: 0,
      missingCost: 0, missingHours: 0, missingFunded: 0 };
    const measures = [['cost', 'missingCost'], ['hours', 'missingHours'], ['funded', 'missingFunded']];
    for (const goal of state.goals) {
      if (!isOpen(goal)) continue;
      result.open++;
      if (reviewDue(goal, today)) result.due++;
      for (const [field, missing] of measures) {
        if (goal[field] == null) result[missing]++;
        else result[field] += goal[field];
      }
    }
    // Remove floating-point noise such as 0.1 + 0.2 without converting hours to whole numbers.
    for (const [field] of measures) {
      if (!Number.isInteger(result[field])) result[field] = Number(result[field].toPrecision(15));
    }
    return result;
  }

  function nextId(records, prefix) {
    let n = records.length + 1;
    while (records.some(entry => entry.id === prefix + n)) n++;
    return prefix + n;
  }

  function previous(records, id, label) {
    if (!text(id)) return null;
    const found = records.find(record => record.id === text(id));
    if (!found) throw new Error('That ' + label + ' could not be found. Reopen the list and try again.');
    return found;
  }

  function withChange(state, list, before, record, kind, summary) {
    const goal = list === 'goals';
    const event = {
      id: nextId(state.history, 'h'),
      goalId: goal ? record.id : record.goalId,
      date: record.updated, kind, summary,
      before: goal && before ? { ...before } : null,
      after: goal ? { ...record } : null
    };
    const records = before
      ? state[list].map(item => item.id === record.id ? record : item)
      : [record, ...state[list]];
    return { ...state, [list]: records, history: [event, ...state.history] };
  }

  function saveGoal(state, fields, today = localDate()) {
    const day = calendarDay(today, 'save date');
    const before = previous(state.goals, fields.id, 'goal');
    const input = { ...before, ...fields };
    const goal = {
      id: before?.id ?? nextId(state.goals, 'g'),
      title: required(input.title, 'Enter a name for the goal.'),
      horizon: choice(input.horizon, horizons, 'time horizon'),
      category: choice(input.category, categories, 'goal category'),
      status: choice(input.status, statuses, 'goal status'),
      objective: required(input.objective, 'Describe the objective for this goal.'),
      cost: quantity(input.cost, 'Estimated cost'),
      hours: quantity(input.hours, 'Hours'),
      funded: quantity(input.funded, 'Amount funded'),
      target: calendarDay(input.target, 'target date', true),
      review: calendarDay(input.review, 'review date', true),
      action: text(input.action), people: text(input.people),
      consent: text(input.consent), notes: text(input.notes),
      created: before?.created ?? day, updated: day
    };
    if (isOpen(goal)) {
      if (!goal.action) throw new Error(goal.status === 'Deferred'
        ? 'Describe the condition for reopening this goal.'
        : 'Enter the next action for this goal.');
      if (!goal.review) throw new Error('Choose a next review date for this goal.');
    } else if (!goal.notes) {
      throw new Error(goal.status === 'Completed'
        ? 'Record the outcome in the notes before marking this goal complete.'
        : 'Record the reason for cancelling this goal in the notes.');
    }
    const kind = !before ? 'Goal added' : before.status !== goal.status ? 'Status changed' : 'Goal updated';
    const change = before && before.status !== goal.status
      ? before.status + ' → ' + goal.status
      : goal.status;
    const detail = isOpen(goal) ? goal.action : goal.notes;
    const summary = goal.title + ' · ' + change + ' · ' + detail;
    return withChange(state, 'goals', before, goal, kind, summary);
  }

  function saveQuestion(state, fields, today = localDate()) {
    const day = calendarDay(today, 'save date');
    const before = previous(state.questions, fields.id, 'question');
    const input = { ...before, ...fields };
    const goalId = text(input.goalId);
    if (!state.goals.some(goal => goal.id === goalId)) {
      throw new Error('Choose an existing goal for this question.');
    }
    const question = {
      id: before?.id ?? nextId(state.questions, 'q'), goalId,
      professional: required(input.professional, 'Enter the professional you want to ask.'),
      question: required(input.question, 'Enter your question.'),
      response: text(input.response), followUp: text(input.followUp),
      created: before?.created ?? day, updated: day
    };
    const kind = !before ? 'Question added' :
      !before.response && question.response ? 'Response recorded' : 'Question updated';
    return withChange(state, 'questions', before, question, kind, question.professional + ' · ' + question.question);
  }

  function seed(today = localDate()) {
    const start = calendarDay(today, 'start date');
    const day = n => offset(start, n);
    let state = { goals: [], history: [], questions: [] };
    // Insert oldest first. New goals appear at the front, just as they do in an empty ledger.
    function add(daysAgo, fields) {
      state = saveGoal(state, fields, day(-daysAgo));
    }
    add(70, {
      title: 'Update the household contact sheet', horizon: 'Near', category: 'Need',
      status: 'Completed', objective: 'Keep a current copy by the phone and one in the car.',
      cost: 0, hours: 1, funded: 0, target: day(-60),
      notes: 'Both copies are in place. Everyone checked their number.'
    });
    add(60, {
      title: 'Build a reading nook', horizon: 'Intermediate', category: 'Want',
      status: 'Active', objective: 'Give the spare corner a comfortable chair, a lamp and a shelf.',
      cost: 750, hours: 10, funded: 220, target: day(430), review: day(45),
      action: 'Measure the corner before looking for a secondhand chair.',
      people: 'Everyone who uses the room', consent: 'Keep the path to the window clear.'
    });
    add(49, {
      title: 'Take a national parks rail trip', horizon: 'Long-term', category: 'Wish',
      status: 'Active', objective: 'Visit two western parks together in one trip.',
      cost: 6800, hours: null, funded: 1100, target: day(2190), review: day(75),
      action: 'Compare two routes and check how many days each one takes.',
      people: 'Travel companions', consent: 'Agree on dates before booking.'
    });
    add(42, {
      title: 'Set aside a roof reserve', horizon: 'Intermediate', category: 'Need',
      status: 'Active', objective: 'Have funds ready for the next roof replacement.',
      cost: 14500, hours: 4, funded: 4800, target: day(1095), review: day(21),
      action: 'Ask a roofer to update the estimate and list what it covers.',
      notes: 'The last estimate excluded gutter repairs.'
    });
    add(35, {
      title: 'Preserve the family photo archive', horizon: 'Generational', category: 'Want',
      status: 'Active', objective: 'Leave the next generation a labeled copy of the family albums.',
      cost: 85, hours: 14, funded: 25, review: day(7),
      action: 'Scan the oldest album and ask relatives to help identify the people.',
      people: 'Relatives in the photographs', consent: 'Ask before sharing any photographs outside the family.'
    });
    add(28, {
      title: 'Host a seed swap', horizon: 'Near', category: 'Want',
      status: 'Deferred', objective: 'Trade spare vegetable and flower seeds with neighbors.',
      cost: 0, hours: 2, funded: 0, review: day(0), target: day(56),
      action: 'Reopen when a co-host agrees to help with setup and cleanup.',
      people: 'A neighbor who offered to help', consent: 'Waiting for the co-host to confirm.',
      notes: 'Use the garden table and supplies we already have.'
    });
    add(20, {
      title: 'Repair the garden gate', horizon: 'Near', category: 'Need',
      status: 'Active', objective: 'Get the gate to latch securely without lifting it.',
      cost: null, hours: 3, funded: null, target: day(35), review: day(-3),
      action: 'Research local repair options and request a written quote for the hinges and latch.',
      notes: 'Check whether the post can stay before replacing the whole gate.'
    });
    const [gate, , archive, roof] = state.goals;
    state = saveQuestion(state, {
      goalId: roof.id, professional: 'Financial advisor',
      question: 'How should we account for the roof reserve alongside our other household goals?',
      followUp: 'Bring the updated estimate to our next review.'
    }, day(-14));
    state = saveQuestion(state, {
      goalId: archive.id, professional: 'Photo archivist',
      question: 'How should we label digital copies so the names stay with the photographs?',
      response: 'Keep an index alongside the images and use a consistent filename for each scan.',
      followUp: 'Try the naming system on the first album.'
    }, day(-9));
    state = saveQuestion(state, {
      goalId: gate.id, professional: 'Repair contractor',
      question: 'Can the existing post support new hinges, and what would each repair option cost?',
      followUp: 'Send a close-up of the loose hinge with the quote request.'
    }, day(-6));
    return state;
  }

  return { seed, localDate, reviewDue, summarize, saveGoal, saveQuestion };
})();
if (typeof module !== 'undefined') module.exports = Ledger;
