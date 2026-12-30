'use strict';
const nav = document.getElementById('nav-toggle');
const links = document.getElementById('links');
function menu(open) {
  nav.setAttribute('aria-expanded', String(open));
  links.classList.toggle('open', open);
}
nav.addEventListener('click', () => menu(nav.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('click', event => {
  if (!nav.contains(event.target)) menu(false);
});
document.addEventListener('focusin', event => {
  if (!event.target.closest('header')) menu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && links.classList.contains('open')) {
    menu(false);
    nav.focus();
  }
});
const tabs = Array.from(document.querySelectorAll('[role=tab]'));
const panel = document.getElementById('example');
const fields = ['chapter','horizon','prompt','context','goal','category','cost','status','note','review'];
const entries = [
  fields.map(key => document.getElementById(key).textContent),
  ['Section II','Intermediate goals','What needs to happen first?',
   'You might have several years before you need a new roof. Finding out what the estimate covers gives you a more useful number to work toward.',
   'Set aside a roof reserve','Need','$14,500','Active','The quote leaves out gutter repairs. Ask the roofer to price those separately.','Next month, with the updated quote'],
  ['Section III','Long-term goals','What might change the plan?',
   'A train trip years from now can start with a map. The route determines how much time you’ll need away from work and who might be able to join you.',
   'Visit two national parks by rail','Wish','$6,800','Active','Compare the routes. Check travel days with everyone before choosing a date.','At our next quarterly review'],
  ['Section IV','Generational goals','Who will carry it forward?',
   'You can scan a family album in an afternoon. Finding someone who remembers the names and stories behind the photographs may be the more urgent part.',
   'Preserve the family photo archive','Want','$85','Active','Start with the oldest album. Ask relatives to identify the people in the photos.','Sunday, after our family call']
];
function selectTab(index) {
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected',String(i === index));
    tab.tabIndex = i === index ? 0 : -1;
  });
  fields.forEach((key, i) => document.getElementById(key).textContent = entries[index][i]);
  panel.setAttribute('aria-labelledby',tabs[index].id);
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => {
    selectTab(i);
    if (panel.getBoundingClientRect().top > window.innerHeight * .61)
      panel.scrollIntoView({block:'start'});
  });
  tab.addEventListener('keydown', event => {
    const keys = {ArrowRight:(i+1)%4,ArrowLeft:(i+3)%4,Home:0,End:3};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    const target = keys[event.key];
    selectTab(target);
    tabs[target].focus();
  });
});
