// Draws the view that app.js describes (exercises spec §9.2). Copied from v1's js/ui.js and
// widened to the first version's screens. Text always goes in through textContent or a text
// node, never as markup, so nothing from a lesson, from storage or typed can run as code
// (SR10); attribute names and handlers come from this code alone.

const TEXT = {
  installNote: "On iPhone, use this site from your Home Screen so your progress is kept: tap Share, then Add to Home Screen, and open it from there. Progress made in Safari doesn't carry over.",
  saveFailed: "This browser isn't saving progress (private browsing?). Rounds still work, but marks won't be kept.",
  unreadable: "Some saved progress couldn't be read, so it isn't being added to. Rounds still work.",
  setAside: "Some saved marks couldn't be read. They are kept as they were, and not counted.",
  full: "This first version's storage is full, so new marks aren't being kept.",
  someMissing: "Some lessons or patterns couldn't be loaded. They'll appear next time you're online.",
  noBuilt: "Built sentences aren't available, because the lesson data couldn't be read. Cards and the quiz still work.",
  noLessons: 'No lessons yet. Open the site once with a signal to download them.',
  progressNote: 'A phrase counts as remembered once you answer it correctly in the quiz on two different days.',
};
const NOTICES = ['saveFailed', 'unreadable', 'setAside', 'full', 'someMissing', 'noBuilt'];
const EMPTY = { cards: 'No phrases for this lesson yet.', patterns: 'No patterns for this lesson yet.',
  build: 'No sentences to build for this lesson yet.', quiz: 'Nothing to quiz for this lesson yet.' };
const RESULT = { right: 'Built right', notyet: 'Not an accepted way yet' };
const MARKS = { right: 'I said it right', notyet: 'Not yet', differently: 'I said it differently' };
const HOW = { missed: '', notyet: ' · not yet', differently: ' · said differently' };

// Builds an element. props: class, text, on<Event> handlers, or any attribute.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

// `name` marks a button so that, after a redraw within a stage, the focus goes back to it (main.js).
const btn = (label, onClick, cls, name) => el('button', { type: 'button', class: cls, onClick, 'data-act': name }, label);
const meaningText = (m) => (m.who !== undefined ? `${m.en} (${m.who})` : m.en);
const actions = (...children) => el('div', { class: 'actions' }, ...children);

function notices(view) {
  const n = view.notices ?? { saveFailed: view.saveFailed };
  return NOTICES.filter((k) => n[k]).map((k) => el('p', { class: 'notice', text: TEXT[k] }));
}

function statsLine(l) {
  return `${l.title}: ${l.remembered} of ${l.total} phrases remembered · ${l.percent}%`;
}

// One line per lesson, and an overall line once there are two lessons or more.
function statsLines(stats) {
  const lines = [...stats.lessons];
  if (stats.lessons.length >= 2) lines.push({ title: 'Overall', ...stats.overall });
  // The bar only repeats the line, so screen readers skip it.
  return lines.map((l) => [el('h3', { class: 'stat', text: statsLine(l) }),
    el('progress', { class: 'bar', max: l.total || 1, value: l.remembered, 'aria-hidden': 'true' })]).flat();
}

function topbar(position, total, act) {
  return el('div', { class: 'topbar' },
    el('span', { class: 'count', text: `${position} of ${total}` }),
    btn('Home', () => act.goHome()));
}

// The way into each pattern a sentence uses (§8.6), once its answer is shown.
const ways = (view, act) => (view.patterns ?? []).map((p) => btn(`How it works: ${p.name}`, () => act.showExplain(p.id), 'way'));

function home(view, act) {
  const hasLessons = view.lessons.length > 0;
  return [el('div', { class: 'content home' },
    el('div', { class: 'flag', role: 'img', 'aria-label': 'Flag of Palestine' }),
    el('h1', { tabindex: '-1', 'data-focus': true }, 'Palestinian Arabic Revision'),
    view.installNote && el('div', { class: 'notice', role: 'note' },
      el('p', { text: TEXT.installNote }),
      btn('OK', () => act.dismissInstallNote())),
    notices(view),
    !hasLessons && el('p', { text: TEXT.noLessons }),
    hasLessons && el('h2', { text: 'Lessons' }),
    hasLessons && el('div', { class: 'modes' }, view.lessons.map((l) => el('button', { type: 'button', class: 'mode', onClick: () => act.openSection(l.id) },
      l.title, l.summary && el('span', { class: 'sub', text: l.summary })))),
    hasLessons && el('h2', { text: 'Practise' }),
    hasLessons && el('div', { class: 'modes' },
      btn('Mixed practice', () => act.openMixed(), 'mode primary'),
      btn(`Said differently (${view.differently})`, () => act.showDifferently()),
      btn('Progress', () => act.showProgress())))];
}

function section(view, act) {
  const has = Object.fromEntries(view.parts.map((p) => [p.part, p.has]));
  const part = (key, title, ...open) => [el('h3', { text: title }), has[key] ? el('div', { class: 'modes' }, ...open) : el('p', { class: 'muted', text: EMPTY[key] })];
  const content = el('div', { class: 'content' },
    el('h2', { tabindex: '-1', 'data-focus': true, text: view.lesson.title }),
    view.lesson.summary && el('p', { class: 'muted', text: view.lesson.summary }),
    notices(view),
    part('cards', '1. Revise the phrases', btn('English → Arabic', () => act.startCards('en-ar'), 'mode'), btn('Arabic → English', () => act.startCards('ar-en'), 'mode')),
    part('patterns', '2. How it works', btn('How it works', () => act.showPatterns(), 'mode')),
    part('build', '3. Build sentences', btn('Build sentences', () => act.startBuild(), 'mode')),
    part('quiz', '4. Quiz', btn('Start the quiz', () => act.startQuiz(), 'mode primary')));
  return [content, actions(btn('Home', () => act.goHome()))];
}

function patterns(view, act) {
  const list = (ps) => el('div', { class: 'modes' }, ps.map((p) => el('button', { type: 'button', class: 'mode', onClick: () => act.showExplain(p.id) },
    p.name, el('span', { class: 'sub', text: p.line }))));
  const content = el('div', { class: 'content' },
    el('h2', { tabindex: '-1', 'data-focus': true, text: `How it works: ${view.lesson.title}` }),
    list(view.patterns),
    view.widened.length > 0 && el('h3', { text: 'Also added to in this lesson' }),
    view.widened.length > 0 && list(view.widened));
  return [content, actions(btn('Back', () => act.back(), 'primary'), btn('Home', () => act.goHome()))];
}

function explanation(view, act) {
  const p = view.pattern;
  const content = el('div', { class: 'content' },
    el('h2', { tabindex: '-1', 'data-focus': true, text: p.name }),
    el('p', { text: p.line }),
    p.more !== undefined && el('p', { text: p.more }),
    p.slips && el('h3', { text: 'Slips to watch for' }),
    p.slips && el('ul', { class: 'set' }, p.slips.map((s) => el('li', { text: s }))),
    p.apart && el('h3', { text: 'The phrase taken apart' }),
    p.apart && el('p', { class: 'apart' }, el('span', { class: 'ar', text: p.apart.ar }), ' — ', el('span', { text: p.apart.en })),
    p.apart && el('ul', { class: 'set' }, p.apart.pieces.map((x) => el('li', {}, el('span', { class: 'ar', text: x.ar }), ' — ', el('span', { text: x.en })))));
  return [content, actions(btn('Back', () => act.back(), 'primary'))];
}

function mixed(view, act) {
  const box = (label, checked, onChange) => el('label', {},
    el('input', { type: 'checkbox', checked, onChange }), el('span', { class: 'choice lone' }, label));
  const content = el('div', { class: 'content mixed' },
    el('h2', { tabindex: '-1', 'data-focus': true, text: 'Mixed practice' }),
    notices(view),
    el('fieldset', {},
      el('legend', {}, el('h3', { text: 'Which lessons?' })),
      el('div', { class: 'scope' },
        box('All lessons so far', view.choice.all, (e) => act.setMixed('all', e.target.checked)),
        view.choice.lessons.map((l) => box(l.title, l.chosen, (e) => act.setMixed(l.id, e.target.checked))))));
  return [content, actions(btn('Start', () => act.startMixed(), 'primary'), btn('Home', () => act.goHome()))];
}

function question(view, act) {
  const q = view.question;
  const answered = view.chosen !== null;
  const options = q.options.map((text, i) => {
    let cls;
    if (answered && i === q.answer) cls = 'is-answer';
    else if (answered && i === view.chosen) cls = 'is-wrong';
    return el('button', { type: 'button', class: cls, disabled: answered, onClick: () => act.choose(i) }, text);
  });
  const right = answered && view.chosen === q.answer;
  let feedback = '';
  if (answered) feedback = right ? (view.praise ?? 'Right!') : `The answer is ${q.options[q.answer]}`;

  const content = el('div', { class: 'content' },
    topbar(view.position, view.total, act),
    el('div', { class: 'card', tabindex: '-1', 'data-focus': true },
      el('p', { class: 'ask' }, q.ask.map((part) => (part.strong ? el('strong', { text: part.text }) : part.text))),
      q.prompt && el('p', { class: 'big', text: q.prompt }),
      q.hint && el('p', { class: 'hint', text: q.hint })),
    el('div', { class: 'options' }, options),
    el('div', { 'aria-live': 'polite' },
      el('p', { class: right ? 'feedback praise' : 'feedback', text: feedback }),
      answered && (view.explain ?? []).map((line) => el('p', { class: 'explain', text: line }))),
    answered && view.set?.length > 1 && el('ul', { class: 'set', 'aria-label': 'The whole set' },
      view.set.map((f) => el('li', { class: f.current ? 'current' : undefined },
        el('span', { class: 'ar', text: f.ar }), ' — ', el('span', { text: f.en })))),
    answered && view.note && el('p', { class: 'note', text: view.note }),
    notices(view));

  const bar = actions(answered && btn('Next', () => act.next(), 'primary'));
  return [content, bar];
}

// A building item (§8.3): the English always; the tiles in a lesson section; the answer last.
function build(view, act) {
  const card = el('div', { class: 'card', tabindex: '-1', 'data-focus': true },
    el('p', { class: 'ask', text: 'Say it in Arabic:' }),
    el('p', { class: 'big', text: view.english }),
    view.who !== undefined && el('p', { class: 'hint', text: view.who }));
  const parts = [topbar(view.position, view.total, act), card];
  let bar;
  if (view.stage === 'say') {
    bar = actions(btn('I said it', () => act.said(), 'primary'), btn('I can\'t remember', () => act.cantRemember()));
  } else if (view.stage === 'tiles') {
    parts.push(
      el('div', { class: 'row', 'aria-label': 'Your row' }, view.row.map((t) => el('span', { class: 'tile placed ar', text: t }))),
      el('div', { class: 'tiles' }, view.tiles.map((t, i) => el('button', { type: 'button', class: 'tile ar', disabled: t.spent || view.final, onClick: () => act.tile(i), 'data-act': `tile-${i}` }, t.text))),
      el('div', { 'aria-live': 'polite' }, el('p', { class: view.result === 'right' ? 'feedback praise' : 'feedback', text: view.result ? RESULT[view.result] : '' })));
    bar = actions(!view.final && btn('Undo', () => act.undo(), undefined, 'undo'), !view.final && btn('Check', () => act.check(), undefined, 'check'), btn('Show the answer', () => act.showAnswer(), 'primary', 'showAnswer'));
  } else {
    parts.push(
      el('p', { class: 'big ar answer', text: view.ar }),
      view.also.length > 0 && el('h3', { text: 'Also right' }),
      view.also.length > 0 && el('ul', { class: 'set' }, view.also.map((w) => el('li', { class: 'ar', text: w }))),
      el('div', { 'aria-live': 'polite' }, el('p', { class: 'feedback', text: view.result ? `Your tiles: ${RESULT[view.result]}` : '' })),
      ...ways(view, act));
    bar = view.actions.includes('next')
      ? actions(btn('Next', () => act.next(), 'primary'))
      : actions(...['right', 'notyet', 'differently'].map((m) => btn(MARKS[m], () => act.mark(m), m === 'right' ? 'primary' : undefined)));
  }
  parts.push(...notices(view));
  return [el('div', { class: 'content' }, ...parts), bar];
}

// An understanding item (§8.4). On the type stage nothing is fixed or sticky: the Arabic sits
// directly above the field and the button directly under it, so both stay in view with the
// keyboard up; nothing happens on each key, so the screen is not redrawn while typing.
function understand(view, act) {
  const arabic = el('p', { class: 'big ar', text: view.ar });
  const card = el('div', { class: 'card', tabindex: '-1', 'data-focus': true },
    el('p', { class: 'ask', text: 'What does this mean?' }), arabic);
  const parts = [topbar(view.position, view.total, act), card];
  let bar = null;
  const meaningButtons = () => el('div', { class: 'options' }, view.meanings.map((m, i) => btn(meaningText(m), () => act.pick(i))),
    view.stage === 'meanings' && btn('Mine isn\'t here', () => act.pick('none')));
  if (view.stage === 'ask') {
    bar = actions(btn('I know it', () => act.know(), 'primary'), btn('I can\'t remember', () => act.cantRemember()));
  } else if (view.stage === 'type') {
    const field = el('input', { type: 'text', id: 'typed', class: 'typed', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: '200',
      onFocus: () => arabic.scrollIntoView?.({ block: 'start' }),
      onKeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); act.showMeanings(field.value); } } });
    parts.push(el('div', { class: 'type' },
      el('label', { for: 'typed', text: 'What does it mean?' }),
      field,
      btn('Show the meanings', () => act.showMeanings(field.value), 'primary')));
  } else if (view.stage === 'meanings') {
    parts.push(el('p', { class: 'muted', text: 'You wrote' }), el('p', { class: 'typed-shown', text: view.typed }), meaningButtons());
  } else if (view.stage === 'guess') {
    parts.push(el('p', { text: 'What do you think it means?' }), meaningButtons());
  } else {
    parts.push(
      el('div', { 'aria-live': 'polite' }, el('p', { class: view.mark === 'right' ? 'feedback praise' : 'feedback', text: view.mark === 'right' ? 'Right' : 'Not yet' })),
      el('p', { text: `It means: ${meaningText(view.rightMeaning)}` }),
      el('p', { text: `You tapped: ${view.picked === 'none' ? 'Mine isn\'t here' : meaningText(view.picked)}` }),
      view.typed !== undefined && el('p', { text: `You wrote: ${view.typed}` }),
      ...ways(view, act));
    bar = actions(btn('Next', () => act.next(), 'primary'));
  }
  parts.push(...notices(view));
  return [el('div', { class: 'content' }, ...parts), bar];
}

function done(view, act) {
  const again = { cards: () => act.startCards(view.dir), build: () => act.startBuild(), quiz: () => act.startQuiz(), mixed: () => act.startMixed() }[view.kind];
  const content = el('div', { class: 'content' },
    el('h2', { class: 'score', tabindex: '-1', 'data-focus': true, text: view.heading }),
    view.missed.length > 0 && el('h3', { text: 'Look at these again' }),
    view.missed.length > 0 && el('ul', { class: 'missed' },
      view.missed.map((m) => el('li', {}, el('span', { class: 'ar', text: m.ar }), ' — ', el('span', { text: meaningText(m) }), HOW[m.how] ?? ''))));
  return [content, actions(btn('Another round', again, 'primary'), btn('Home', () => act.goHome()))];
}

// Progress on its own page: each lesson's figures, the overall line, what "remembered" means,
// and where progress is kept (§8.8).
function progress(view, act) {
  const hasLessons = view.stats.lessons.length > 0;
  const content = el('div', { class: 'content' },
    el('h2', { tabindex: '-1', 'data-focus': true, text: 'Progress' }),
    hasLessons ? statsLines(view.stats) : el('p', { text: TEXT.noLessons }),
    hasLessons && el('p', { class: 'muted progress-note', text: TEXT.progressNote }),
    (view.lines ?? []).map((line) => el('p', { class: 'muted', text: line })),
    notices(view));
  return [content, actions(btn('Home', () => act.goHome(), 'primary'))];
}

// The said-differently list (§7.3): from I2 by identity, never from storage's text.
function differently(view, act) {
  const entry = (e) => el('li', {},
    e.gone ? el('p', { text: 'A sentence no longer offered' }) : [
      el('p', { text: meaningText(e) }),
      el('p', { class: 'ar', text: e.ar }),
      e.also.length > 0 && el('p', { class: 'muted' }, 'Also right: ', e.also.flatMap((w, i) => [i ? '; ' : '', el('span', { class: 'ar', text: w })]))],
    el('p', { class: 'muted', text: e.d }),
    btn('Remove', () => act.removeDifferently(e.k)));
  const content = el('div', { class: 'content' },
    el('h2', { tabindex: '-1', 'data-focus': true, text: 'Said differently' }),
    notices(view),
    view.entries.length === 0 ? el('p', { text: 'Nothing marked yet.' }) : el('ul', { class: 'missed' }, view.entries.map(entry)));
  return [content, actions(btn('Home', () => act.goHome(), 'primary'))];
}

const SCREENS = { home, section, patterns, explain: explanation, mixed, question, build, understand, done, progress, differently };

export function render(root, view, act) {
  root.replaceChildren(...SCREENS[view.screen](view, act).filter(Boolean));
}
