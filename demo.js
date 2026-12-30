(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const page = $('#page');
  const editor = $('#editor');
  const key = 'the-goals-ledger.sample.v1';
  const sections = { overview: 'Household overview', goals: 'All goals', reviews: 'Reviews', questions: 'Questions', history: 'History' };
  const horizons = ['Near', 'Intermediate', 'Long-term', 'Generational'];
  const statuses = ['Active', 'Deferred', 'Completed', 'Cancelled'];
  const names = {title:'Goal', objective:'Objective', horizon:'Horizon', category:'Category', status:'Status', cost:'Cost', hours:'Hours', funded:'Set aside', target:'Target', review:'Review', action:'Next step', people:'People', consent:'Consent', notes:'Decision'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + shapes[name] + '</svg>';
  const money = value => value == null ? 'Unknown' : value.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
  const date = (day, full = false) => day ? new Date(day + 'T12:00:00').toLocaleDateString('en-US',{month:full?'long':'short',day:'numeric',year:'numeric',...(full?{weekday:'long'}:{})}) : 'No date';
  const open = goal => ['Active','Deferred'].includes(goal.status);
  const byReview = (a,b) => Number(open(b))-Number(open(a)) || a.review.localeCompare(b.review);
  const pick = (array, id) => array.find(x => x.id === id);
  let state, memory = false, tab = 'overview', toastTimer, today = Ledger.localDate();
  document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });

  function persist(next) {
    state = next;
    if (!memory) {
      try { localStorage.setItem(key,JSON.stringify(state)); }
      catch { memory = true; }
    }
    $('#storage').textContent = memory ? 'Session only. Changes disappear on reload.' : 'Changes stay in this browser.';
  }

  function load() {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const data = JSON.parse(saved);
        if (!['goals','history','questions'].every(k => Array.isArray(data[k])) ||
            !data.goals.every(g => g && typeof g.review === 'string' && statuses.includes(g.status)) ||
            !data.questions.every(q => q && typeof q.question === 'string') ||
            !data.history.every(h => h && typeof h.date === 'string')) throw new Error('Invalid sample');
        persist(data);
        return;
      }
    } catch { memory = true; }
    persist(Ledger.seed(today));
  }

  function notify(message) {
    clearTimeout(toastTimer);
    $('#notice').textContent = message;
    toastTimer = setTimeout(() => { $('#notice').textContent = ''; }, 3800);
  }

  function button(action, label, id = '', cls = '', glyph = '') {
    return '<button type="button" class="' + cls + '" data-act="' + action + '" data-id="' + esc(id) + '">' +
      (glyph ? icon(glyph) : '') + esc(label) + '</button>';
  }

  function stats(t) {
    const item = (title, value, detail) => '<div class="stat"><span>' + title + '</span><b>' + value + '</b><small>' + detail + '</small></div>';
    const missing = n => n ? n + ' unknown' : 'All amounts known';
    return '<div class="stats" aria-label="Open goal totals">' +
      item('Open goals', t.open, t.due + ' due for review') +
      item('Known cost', money(t.cost), missing(t.missingCost)) +
      item('Set aside', money(t.funded), missing(t.missingFunded)) +
      item('Known hours', t.hours.toLocaleString('en-US'), t.missingHours ? missing(t.missingHours) : 'All hours known') + '</div>';
  }

  function rows(goals) {
    if (!goals.length) return '<div class="blank"><h3>No matching goals</h3><p>Try a different search or filter.</p>' + button('goals','Clear filters') + '</div>';
    return '<div class="stack">' + goals.map(g => {
      const due = Ledger.reviewDue(g,today);
      const days = due ? Math.round((Date.parse(today)-Date.parse(g.review))/86400000) : 0;
      const stamp = !open(g) ? 'Last change' : days ? days + (days === 1 ? ' day late' : ' days late') : due ? 'Due today' : 'Next review';
      const symbol = !open(g) ? 'circle-check' : { Near:'sprout', Intermediate:'trees', 'Long-term':'mountain', Generational:'book-open' }[g.horizon] || 'flag';
      return '<button class="row" data-act="goal" data-id="' + esc(g.id) + '">' +
        '<span class="emblem">' + icon(symbol) + '</span><span class="copy"><strong>' + esc(g.title) + '</strong>' +
        '<small>' + esc(g.horizon) + ' · ' + esc(g.category) + ' · ' + (g.cost == null ? 'Cost unknown' : money(g.cost)) + ' · ' + (g.hours == null ? 'Hours unknown' : g.hours + ' hr') + '</small>' +
        (tab === 'reviews' || tab === 'overview' ? '<span>' + esc(g.action) + '</span>' : '') + '</span>' +
        '<span class="pill ' + esc(g.status.toLowerCase()) + '">' + esc(g.status) + '</span>' +
        '<span class="when ' + (days ? 'late' : due ? 'now' : '') + '">' + stamp +
        '<small>' + date(open(g) ? g.review : g.updated) + '</small></span>' + icon('chevron-right') + '</button>';
    }).join('') + '</div>';
  }

  function heading(label, action = '', link = '') {
    return '<div class="heading"><h2>' + esc(label) + '</h2>' + (action ? button(action,link) : '') + '</div>';
  }

  function options(items, selected = '') {
    return items.map(item => {
      const [value, label] = Array.isArray(item) ? item : [item,item];
      return '<option value="' + esc(value) + '"' + (selected === value ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
  }

  function filters() {
    const section = tab === 'goals' ? 'goals' : tab === 'questions' ? 'questions' : 'history';
    return '<div class="bar"><label class="search">' + icon('search') +
      '<input id="search" type="search" placeholder="Search ' + section + '" aria-label="Search ' + section + '"></label>' +
      (tab === 'goals' ? '<select id="status" aria-label="Filter by status">' + options([['','All statuses'],'Open',...statuses]) +
      '</select><select id="horizon" aria-label="Filter by horizon">' + options([['','All horizons'],...horizons]) + '</select>' :
      '<select id="linked" aria-label="Filter by goal">' + options([['','All goals'],...state.goals.map(g=>[g.id,g.title])]) + '</select>') +
      '</div><div id="results" aria-live="polite"></div>';
  }

  function questions(items) {
    if (!items.length) return '<div class="blank"><h3>No questions here</h3><p>Record a question or try a different filter.</p>' + button('question','New question') + '</div>';
    return '<div class="stack">' + items.map(q =>
      '<button class="row" data-act="question" data-id="' + esc(q.id) + '"><span class="emblem">' + icon('messages-square') +
      '</span><span class="copy"><small>' + esc(pick(state.goals,q.goalId)?.title) + ' · ' + esc(q.professional) + '</small><strong>' + esc(q.question) +
      '</strong>' + (q.response ? '<span>' + esc(q.response) + '</span>' : '') +
      (q.followUp ? '<small>Follow-up · ' + esc(q.followUp) + '</small>' : '') + '</span>' +
      '<span class="pill ' + (q.response ? '' : 'waiting') + '">' + (q.response ? 'Answered' : 'Waiting') + '</span>' +
      '<span class="when"><small>' + date(q.updated) + '</small></span>' + icon('chevron-right') + '</button>').join('') + '</div>';
  }

  function showValue(k, v) {
    if (['cost','funded'].includes(k)) return money(v);
    if (k === 'hours' && v == null) return 'Unknown';
    if (['target','review'].includes(k)) return date(v);
    return esc(v === 0 ? 0 : v || '—');
  }

  function events(items) {
    if (!items.length) return '<div class="blank">No changes match this search.</div>';
    return '<div class="stack">' + items.map(e => {
      const keys = e.after ? Object.keys(names).filter(k => e.before ? e.before[k] !== e.after[k] : e.after[k] !== '') : [];
      const diff = keys.length ? '<div class="change"><span>Field</span><span>Before</span><span>After</span></div>' +
        keys.map(k => '<div class="change"><span>' + names[k] + '</span><span>' + (e.before ? showValue(k,e.before[k]) : '—') +
        '</span><span>' + showValue(k,e.after[k]) + '</span></div>').join('') : e.after ? '<p>Reviewed without changes.</p>' : '';
      return '<details><summary><time>' + date(e.date) + '</time>' + esc(e.kind) + ' · ' +
        esc(e.after?.title || pick(state.goals,e.goalId)?.title) + '</summary><div class="event"><p>' + esc(e.summary) + '</p>' +
        diff + button('goal','Open goal',e.goalId) + '</div></details>';
    }).join('') + '</div>';
  }

  function filterList() {
    const term = $('#search').value.trim().toLowerCase();
    const match = item => Object.values(item).join(' ').toLowerCase().includes(term);
    if (tab === 'goals') {
      const s = $('#status').value, h = $('#horizon').value;
      $('#results').innerHTML = rows(state.goals.filter(g => (!s || (s === 'Open' ? open(g) : s === g.status)) &&
        (!h || h === g.horizon) && match(g)).sort(byReview));
    } else {
      const id = $('#linked').value;
      const results = state[tab].filter(item => (!id || item.goalId === id) &&
        (match(item) || match(pick(state.goals,item.goalId) || {}) || (item.after && (match(item.after) || match(item.before || {})))));
      $('#results').innerHTML = tab === 'questions' ? questions(results) : events(results);
    }
  }

  function render() {
    today = Ledger.localDate();
    const totals = Ledger.summarize(state,today);
    const goals = state.goals.filter(open).sort(byReview);
    const due = goals.filter(g => Ledger.reviewDue(g,today));
    const upcoming = goals.filter(g => !Ledger.reviewDue(g,today));
    $('#heading').textContent = sections[tab];
    $('#today').textContent = date(today,true);
    $('#due-count').textContent = totals.due;
    $('#create').innerHTML = icon('plus') + (tab === 'questions' ? 'New question' : 'New goal');
    $('#create').dataset.act = tab === 'questions' ? 'question' : 'goal';
    document.querySelectorAll('[data-tab]').forEach(el => {
      if (el.dataset.tab === tab) el.setAttribute('aria-current','page');
      else el.removeAttribute('aria-current');
    });
    if (tab === 'overview') {
      const title = !due.length ? 'You’re up to date.' : due.length === 1 ? '1 goal is due for review.' : due.length + ' goals are due for review.';
      page.innerHTML = '<section class="banner"><div class="cap">Your next review</div><h2>' + title + '</h2>' +
        (due.length ? button('goal','Start review',due[0].id,'primary','calendar-check') : button('reviews','View schedule','','primary','calendar-days')) +
        '</section>' + stats(totals) + heading(due.length ? 'Due for review' : 'Coming up','goals','View all goals →') +
        (goals.length ? rows(due.length ? due : upcoming.slice(0,3)) : '<p>All goals are closed.</p>') +
        heading('Recent activity','history','Full history →') + events(state.history.slice(0,3));
    } else if (tab === 'reviews') {
      page.innerHTML = '<p class="lead">Open a goal to record a decision or set its next review. A late review leaves the current status in place.</p>' +
        heading('Due now · ' + due.length) + (due.length ? rows(due) : '<p>No reviews are due.</p>') +
        heading('Upcoming · ' + upcoming.length) + (upcoming.length ? rows(upcoming) : '<p>No upcoming reviews.</p>');
    } else {
      page.innerHTML = (tab === 'goals' ? stats(totals) + heading('Goal register') :
        '<p class="lead">' + (tab === 'questions' ? 'Keep questions with their goals. Record responses here after a conversation. Nothing is sent.' :
          'Open a dated entry to compare the previous and current details. The newest decisions appear first.') + '</p>') + filters();
      filterList();
    }
  }

  function input(label, key, value, type = 'text', size = '', must = false) {
    const attrs = ' name="' + key + '"' + (must ? ' required' : '');
    const control = Array.isArray(type) ? '<select' + attrs + '>' + options(type,value) + '</select>' :
      type === 'area' ? '<textarea rows="2"' + attrs + '>' + esc(value) + '</textarea>' :
      '<input type="' + type + '"' + attrs + ' value="' + esc(value) + '"' +
      (type === 'number' ? ' inputmode="decimal" step="any" min="0" placeholder="Unknown"' : '') + '>';
    return '<label class="' + size + '"><span>' + esc(label) + (must ? ' *' : '') + '</span>' + control + '</label>';
  }

  function popup(kind, id, heading, content, submit, extra = '') {
    editor.innerHTML = '<form autocomplete="off" data-kind="' + kind + '" data-id="' + esc(id) + '">' +
      '<div class="dialog-head"><h2 id="dialog-title">' + esc(heading) + '</h2>' +
      '<button type="button" aria-label="Close" data-act="close">' + icon('x') + '</button></div>' +
      '<div class="body">' + content + '</div><div class="foot"><div class="error" role="alert"></div>' +
      button('close','Cancel','','secondary') + extra + '<button class="primary" type="submit">' + submit + '</button></div></form>';
    if (!editor.open) editor.showModal();
    editor.scrollTop = 0;
  }

  function syncStatus() {
    const form = editor.querySelector('form');
    const {status,action,review,notes} = form.elements;
    const active = open({status:status.value});
    action.required = review.required = active;
    notes.required = !active;
    action.previousElementSibling.textContent = status.value === 'Deferred' ? 'Condition for reopening *' : active ? 'Next action and owner *' : 'Remaining obligations';
    review.previousElementSibling.textContent = active ? 'Next review *' : 'Review date';
    notes.previousElementSibling.textContent = active ? 'Latest decision and reason' : status.value === 'Completed' ? 'Outcome *' : 'Reason for cancellation *';
  }

  function editGoal(id) {
    const g = pick(state.goals,id) || {horizon:'Near',category:'Need',status:'Active'};
    const field = (label,k,type,size,must) => input(label,k,g[k],type,size,must);
    const linked = state.questions.filter(q => q.goalId === id);
    popup('goal',id,id ? 'Review goal' : 'New goal',
      '<div class="form-grid"><p class="wide sub">' + (id ? 'Last change on ' + date(g.updated) + '. ' : '') +
      'Use fictional details only. Required fields have an asterisk.</p>' +
      field('Goal name','title','text','wide',true) + field('Objective and what counts as done','objective','area','wide',true) +
      field('Horizon','horizon',horizons,'third') + field('Category','category',['Need','Want','Wish'],'third') +
      field('Status','status',statuses,'third') +
      field('Target date','target','date','half') + field('Next review','review','date','half') +
      field('Next action','action','area') + field('Decision and reason','notes','area') +
      '<div class="wide group"><h3>Time and money</h3><p>Leave unknown amounts blank. Zero means none. An estimate does not authorize spending.</p></div>' +
      field('Estimated cost ($)','cost','number','third') + field('Estimated hours','hours','number','third') + field('Set aside ($)','funded','number','third') +
      field('People involved','people','area','half') + field('What each person agreed to','consent','area','half') + '</div>' +
      (id ? heading('Questions · ' + linked.length) + (linked.length ? questions(linked) : '') + button('add-linked','Add a question',id,'secondary','plus') +
        heading('Goal history') + events(state.history.filter(e => e.goalId === id)) : ''),
      id ? 'Save review' : 'Save goal');
    syncStatus();
  }

  function editQuestion(id, goalId) {
    const q = pick(state.questions,id) || {goalId:goalId || ''};
    popup('question',id,id ? 'Review question' : 'New question',
      '<div class="form-grid"><p class="wide sub">Nothing is sent. Use fictional details only. Required fields have an asterisk.</p>' +
      input('Goal','goalId',q.goalId,[['','Choose a goal'],...state.goals.map(g=>[g.id,g.title])],'wide',true) +
      input('Professional or role','professional',q.professional,'text','wide',true) +
      input('Question','question',q.question,'area','wide',true) +
      input('Response in your own words','response',q.response,'area') +
      input('Follow-up','followUp',q.followUp,'area') + '</div>', 'Save question');
  }

  function go(next) {
    tab = next;
    render();
    window.scrollTo(0,0);
    $('#main').focus({preventScroll:true});
  }

  function canLeave() {
    return !editor.dataset.dirty || window.confirm('Discard the changes you haven’t saved?');
  }
  document.addEventListener('click', e => {
    const control = e.target.closest('button[data-act], button[data-tab]');
    if (!control) return;
    const {act, id = '', tab: next} = control.dataset;
    if (editor.open && !canLeave()) return;
    delete editor.dataset.dirty;
    if (next || sections[act]) go(next || act);
    else if (act === 'goal') editGoal(id);
    else if (act === 'question') editQuestion(id);
    else if (act === 'add-linked') editQuestion('',id);
    else if (act === 'close') editor.close();
    else if (act === 'reset') popup('reset','','Restore sample?',
      '<p>This replaces all your edits, questions and history in the sample ledger with the original fictional entries, dated relative to today.</p>','Restore sample');
  });

  page.addEventListener('input',e => { if (e.target.id === 'search') filterList(); });
  page.addEventListener('change',e => { if (e.target.tagName === 'SELECT') filterList(); });
  editor.addEventListener('input',() => { editor.dataset.dirty = 'true'; });
  editor.addEventListener('change',e => { if (e.target.name === 'status') syncStatus(); });
  editor.addEventListener('cancel',e => { if (!canLeave()) e.preventDefault(); });
  editor.addEventListener('close',() => { delete editor.dataset.dirty; });
  editor.addEventListener('submit',e => {
    e.preventDefault();
    const {kind,id} = e.target.dataset;
    const fields = Object.fromEntries(new FormData(e.target));
    if (id) fields.id = id;
    let next;
    try {
      next = kind === 'reset' ? Ledger.seed() : kind === 'goal' ?
        Ledger.saveGoal(state,fields) : Ledger.saveQuestion(state,fields);
    } catch (err) {
      editor.querySelector('.error').textContent = err.message;
      return;
    }
    persist(next);
    editor.close();
    if (kind === 'reset') go('overview');
    else if (kind === 'question') go('questions');
    else if (!id) go('goals');
    else render();
    notify(kind === 'reset' ? 'Sample restored.' : memory ? 'Saved for this session.' : 'Saved in this browser.');
  });
  load();
  render();
})();
