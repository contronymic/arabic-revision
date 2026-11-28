// Drawing (exercises spec §9.2; R5, R9, R17, R36; SR10, SR15). The progress-page and question
// tests are v1's test/ui.test.js, copied, the progress view given the first version's lines;
// v1's two home tests are replaced by the first version's home (§8.8: R2, R48, R49).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, findAll } from './shell-helpers.js';

globalThis.document = fakeDocument();
const { render } = await import('../js/ui.js');
const noActions = new Proxy({}, { get: () => () => {} });
const stats = { lessons: [{ id: 'lesson-01', title: 'Lesson 1', remembered: 3, total: 69, percent: 4 }],
  overall: { remembered: 3, total: 69, percent: 4 } };
const quiet = { saveFailed: false, unreadable: false, setAside: false, full: false, someMissing: false, noBuilt: false };

// Every root drawn in these tests, for R5's check over every screen and stage.
const drawn = [];
function draw(view, act = noActions) {
  const root = document.createElement('main');
  render(root, view, act);
  drawn.push({ root, where: `${view.screen}:${view.stage ?? ''}` });
  return root;
}
const texts = (root, tag) => findAll(root, (n) => n.tagName === tag).map((n) => n.textContent);
const buttons = (root) => texts(root, 'button');
const button = (root, label) => findAll(root, (n) => n.tagName === 'button' && n.textContent === label)[0];

test('progress has its own page: each lesson, the overall line, the note and a way home', () => {
  const two = { lessons: [{ id: 'lesson-01', title: 'Lesson 1', remembered: 3, total: 69, percent: 4 },
    { id: 'lesson-02', title: 'Lesson 2', remembered: 0, total: 10, percent: 0 }], overall: { remembered: 3, total: 79, percent: 4 } };
  let home = 0;
  const root = draw({ screen: 'progress', stats: two, saveFailed: false, lines: ['Your progress is kept in this browser, on this phone only.'], notices: quiet }, { goHome: () => { home += 1; } });
  const headings = findAll(root, (n) => /^h[1-3]$/.test(n.tagName)).map((n) => `${n.tagName} ${n.textContent}`);
  assert.deepEqual(headings, ['h2 Progress', 'h3 Lesson 1: 3 of 69 phrases remembered · 4%',
    'h3 Lesson 2: 0 of 10 phrases remembered · 0%', 'h3 Overall: 3 of 79 phrases remembered · 4%']);
  assert.equal(findAll(root, (n) => n.className === 'bar').length, 3);
  assert.equal(findAll(root, (n) => /progress-note/.test(n.className)).length, 1);
  assert.ok(texts(root, 'p').includes('Your progress is kept in this browser, on this phone only.'));
  const all = findAll(root, (n) => n.tagName === 'button');
  assert.deepEqual(all.map((n) => n.textContent), ['Home']);
  all[0].listeners.click(); assert.equal(home, 1);
});

test('a question reads out its whole wording, the English phrase included', () => {
  const root = draw({ screen: 'question', kind: 'cards', position: 1, total: 10, chosen: null, saveFailed: false,
    question: { type: 'say', dir: 'en-ar', phraseId: 'x', ask: [{ text: 'How do you say ' }, { text: '‘please’', strong: true }, { text: ' to a woman?' }],
      options: ['a', 'b'], answer: 0 } });
  const [card] = findAll(root, (n) => n.className === 'card');
  assert.equal(card.textContent, 'How do you say ‘please’ to a woman?');
});

// ---- The first version's screens ----

const home = { screen: 'home', lessons: [{ id: 'lesson-01', title: 'Lesson 1', summary: 'Greetings' }, { id: 'lesson-02', title: 'Lesson 2' }],
  differently: 2, installNote: false, notices: quiet };

test('home has the flag, the heading, each lesson with its summary, then mixed practice, said differently and progress', () => {
  const opened = [];
  const root = draw(home, { ...noActions, openSection: (id) => opened.push(id), openMixed: () => opened.push('mixed'),
    showDifferently: () => opened.push('differently'), showProgress: () => opened.push('progress') });
  assert.equal(findAll(root, (n) => n.className === 'flag')[0].getAttribute('role'), 'img');
  assert.deepEqual(findAll(root, (n) => /^h[1-3]$/.test(n.tagName)).map((n) => n.textContent), ['Palestinian Arabic Revision', 'Lessons', 'Practise']);
  assert.deepEqual(buttons(root), ['Lesson 1Greetings', 'Lesson 2', 'Mixed practice', 'Said differently (2)', 'Progress']);
  for (const b of findAll(root, (n) => n.tagName === 'button')) b.listeners.click();
  assert.deepEqual(opened, ['lesson-01', 'lesson-02', 'mixed', 'differently', 'progress']);
  assert.equal(findAll(root, (n) => n.className === 'bar').length, 0, 'progress stays off the home');
});

test('home draws each notice that is set, and none that is not', () => {
  assert.equal(findAll(draw(home), (n) => /notice/.test(n.className)).length, 0);
  const all = Object.fromEntries(Object.keys(quiet).map((k) => [k, true]));
  assert.equal(findAll(draw({ ...home, notices: all, installNote: true }), (n) => /notice/.test(n.className)).length, 7);
});

test('a section draws its four parts in order; a part with nothing says so and offers no button', () => {
  const view = { screen: 'section', lesson: { id: 'lesson-02', title: 'Lesson 2' }, notices: quiet,
    parts: [{ part: 'cards', has: true }, { part: 'patterns', has: false }, { part: 'build', has: true }, { part: 'quiz', has: true }] };
  const calls = [];
  const root = draw(view, new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) }));
  assert.deepEqual(texts(root, 'h3'), ['1. Revise the phrases', '2. How it works', '3. Build sentences', '4. Quiz']);
  assert.ok(texts(root, 'p').includes('No patterns for this lesson yet.'));
  assert.deepEqual(buttons(root), ['English → Arabic', 'Arabic → English', 'Build sentences', 'Start the quiz', 'Home']);
  for (const b of findAll(root, (n) => n.tagName === 'button')) b.listeners.click();
  assert.deepEqual(calls, [['startCards', 'en-ar'], ['startCards', 'ar-en'], ['startBuild'], ['startQuiz'], ['goHome']]);
});

const buildBase = { screen: 'build', kind: 'build', position: 1, total: 5, key: 'k', english: 'I am tired.', who: 'a man speaking', notices: quiet };

test('building: the say stage shows the English and who it is for, and its two taps', () => {
  const root = draw({ ...buildBase, stage: 'say', actions: ['said', 'cantRemember'] });
  assert.equal(findAll(root, (n) => n.getAttribute?.('data-focus') != null).length, 1);
  assert.deepEqual(buttons(root), ['Home', 'I said it', 'I can\'t remember']);
});

test('building: the tiles are buttons, a spent one disabled, beside the row and the check\'s result in a polite live region', () => {
  const tapped = [];
  const root = draw({ ...buildBase, stage: 'tiles', tiles: [{ text: 'ana', spent: true }, { text: 'taعbān', spent: false }], row: ['ana'],
    result: 'notyet', final: false, actions: ['undo', 'check', 'showAnswer'] }, { ...noActions, tile: (i) => tapped.push(i) });
  const tiles = findAll(root, (n) => n.tagName === 'button' && /\btile\b/.test(n.className));
  assert.deepEqual(tiles.map((t) => [t.textContent, t.getAttribute('disabled') !== null]), [['ana', true], ['taعbān', false]]);
  tiles[1].listeners.click(); assert.deepEqual(tapped, [1]);
  assert.deepEqual(findAll(root, (n) => n.getAttribute?.('aria-label') === 'Your row')[0].textContent, 'ana');
  const live = findAll(root, (n) => n.getAttribute?.('aria-live') === 'polite');
  assert.equal(live.length, 1); assert.equal(live[0].textContent, 'Not an accepted way yet');
  assert.deepEqual(buttons(root).slice(-3), ['Undo', 'Check', 'Show the answer']);
});

test('building: the answer shows the main answer, the other ways as "also right", the ways in, and the marks', () => {
  const ways = [];
  const root = draw({ ...buildBase, stage: 'answer', ar: 'ana taعbān', also: ['ana taعbān kthīr'], result: 'right',
    patterns: [{ id: 'p1-1', name: 'Saying how someone is' }], actions: ['right', 'notyet', 'differently'] }, { ...noActions, showExplain: (id) => ways.push(id) });
  assert.ok(texts(root, 'p').includes('ana taعbān'));
  assert.ok(texts(root, 'h3').includes('Also right'));
  assert.ok(texts(root, 'li').includes('ana taعbān kthīr'));
  button(root, 'How it works: Saying how someone is').listeners.click(); assert.deepEqual(ways, ['p1-1']);
  assert.deepEqual(buttons(root).slice(-3), ['I said it right', 'Not yet', 'I said it differently']);
});

const understandBase = { screen: 'understand', kind: 'quiz', position: 2, total: 9, key: 'k', ar: 'ana taعbān', notices: quiet };

test('R17: the type stage has one labelled field, not in a form, kept from the browser, the button directly under it, and nothing fixed', () => {
  const given = [];
  const root = draw({ ...understandBase, stage: 'type', actions: ['showMeanings'] }, { ...noActions, showMeanings: (t) => given.push(t) });
  const inputs = findAll(root, (n) => n.tagName === 'input');
  assert.equal(inputs.length, 1);
  const field = inputs[0];
  assert.deepEqual(['type', 'autocomplete', 'maxlength', 'id'].map((a) => field.getAttribute(a)), ['text', 'off', '200', 'typed']);
  assert.equal(findAll(root, (n) => n.tagName === 'label' && n.getAttribute('for') === 'typed')[0].textContent, 'What does it mean?');
  assert.equal(findAll(root, (n) => n.tagName === 'form').length, 0);
  assert.equal(findAll(root, (n) => /\bactions\b/.test(n.className)).length, 0, 'no sticky bar on this stage');
  const parent = findAll(root, (n) => n.children?.includes(field))[0];
  const after = parent.children[parent.children.indexOf(field) + 1];
  assert.equal(after.tagName, 'button'); assert.equal(after.textContent, 'Show the meanings');
  assert.equal(field.listeners.input, undefined, 'nothing happens on each key');
  field.value = 'tired'; after.listeners.click();
  field.value = 'very tired'; field.listeners.keydown({ key: 'Enter', preventDefault() {} });
  field.listeners.keydown({ key: 'a', preventDefault() {} });
  assert.deepEqual(given, ['tired', 'very tired']);
});

test('R17: the meanings show what was typed, each meaning as a button with its who-note, and "Mine isn\'t here"', () => {
  const picked = [];
  const root = draw({ ...understandBase, stage: 'meanings', typed: 'tired', meanings: [{ en: 'I am tired.', who: 'a man speaking' }, { en: 'He is tired.' }],
    actions: ['pick', 'none'] }, { ...noActions, pick: (i) => picked.push(i) });
  assert.ok(texts(root, 'p').includes('You wrote'));
  assert.ok(texts(root, 'p').includes('tired'));
  assert.deepEqual(buttons(root).slice(1), ['I am tired. (a man speaking)', 'He is tired.', 'Mine isn\'t here']);
  for (const b of findAll(root, (n) => n.tagName === 'button').slice(1)) b.listeners.click();
  assert.deepEqual(picked, [0, 1, 'none']);
});

test('R17: the result says the mark in a polite live region, the right meaning, what was tapped and typed, and the ways in', () => {
  const root = draw({ ...understandBase, stage: 'result', rightMeaning: { en: 'I am tired.', who: 'a man speaking' }, picked: 'none', mark: 'notyet',
    typed: 'sleepy', patterns: [{ id: 'p1-1', name: 'Saying how someone is' }], actions: ['next'] });
  assert.equal(findAll(root, (n) => n.getAttribute?.('aria-live') === 'polite')[0].textContent, 'Not yet');
  const all = texts(root, 'p');
  for (const t of ['It means: I am tired. (a man speaking)', 'You tapped: Mine isn\'t here', 'You wrote: sleepy']) assert.ok(all.includes(t), t);
  assert.deepEqual(buttons(root).slice(-2), ['How it works: Saying how someone is', 'Next']);
});

test('R18: an explanation draws its parts, and nothing it is not given', () => {
  const full = draw({ screen: 'explain', pattern: { name: 'N', line: 'L', more: 'M', slips: ['S'], apart: { phraseId: 'x', ar: 'lo kotār', en: 'he is sleepy', pieces: [{ ar: 'lo', en: 'he' }] } } });
  assert.deepEqual(texts(full, 'h3'), ['Slips to watch for', 'The phrase taken apart']);
  assert.ok(texts(full, 'li').includes('lo — he'));
  const bare = draw({ screen: 'explain', pattern: { name: 'N', line: 'L' } });
  assert.deepEqual(texts(bare, 'h3'), []);
  assert.deepEqual(texts(bare, 'p'), ['L']);
});

test('the patterns list opens each explanation; mixed practice offers real checkboxes; said differently offers Remove', () => {
  const calls = [];
  const act = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  const list = draw({ screen: 'patterns', lesson: { id: 'lesson-01', title: 'Lesson 1' }, patterns: [{ id: 'p1-1', name: 'N', line: 'L' }], widened: [] }, act);
  button(list, 'NL').listeners.click();
  const mixed = draw({ screen: 'mixed', notices: quiet, choice: { all: false, lessons: [{ id: 'lesson-01', title: 'Lesson 1', chosen: true }] } }, act);
  const boxes = findAll(mixed, (n) => n.tagName === 'input');
  assert.deepEqual(boxes.map((b) => [b.getAttribute('type'), b.getAttribute('checked') !== null]), [['checkbox', false], ['checkbox', true]]);
  boxes[1].listeners.change({ target: { checked: false } });
  const diff = draw({ screen: 'differently', notices: quiet, entries: [{ k: 'a', d: '2026-11-28', en: 'E', ar: 'A', also: [] }, { k: 'b', d: '2026-11-20', gone: true }] }, act);
  assert.ok(texts(diff, 'p').includes('A sentence no longer offered'));
  for (const b of findAll(diff, (n) => n.tagName === 'button' && n.textContent === 'Remove')) b.listeners.click();
  assert.deepEqual(calls, [['showExplain', 'p1-1'], ['setMixed', 'lesson-01', false], ['removeDifferently', 'a'], ['removeDifferently', 'b']]);
});

test('the finish says how it went and lists each item to look at again', () => {
  const root = draw({ screen: 'done', kind: 'build', heading: '3 of 5 said right', right: 3, total: 5,
    missed: [{ en: 'I am tired.', who: 'a man speaking', ar: 'ana taعbān', how: 'differently' }] });
  assert.equal(texts(root, 'h2')[0], '3 of 5 said right');
  assert.equal(texts(root, 'li')[0], 'ana taعbān — I am tired. (a man speaking) · said differently');
});

// R36, SR10: markup and script in every string the page draws are drawn as the same text.
test('R36: markup and script in the data are drawn as text, and no element is made from them', () => {
  const evil = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  const roots = [
    draw({ ...home, lessons: [{ id: 'lesson-01', title: evil, summary: evil }] }),
    draw({ ...buildBase, english: evil, who: evil, stage: 'answer', ar: evil, also: [evil], result: null, patterns: [{ id: 'p', name: evil }], actions: ['next'] }),
    draw({ ...understandBase, ar: evil, stage: 'result', rightMeaning: { en: evil, who: evil }, picked: { en: evil }, mark: 'right', typed: evil, patterns: [], actions: ['next'] }),
    draw({ screen: 'explain', pattern: { name: evil, line: evil, more: evil, slips: [evil], apart: { phraseId: 'x', ar: evil, en: evil, pieces: [{ ar: evil, en: evil }] } } }),
    draw({ screen: 'differently', notices: quiet, entries: [{ k: 'a', d: '2026-11-28', en: evil, who: evil, ar: evil, also: [evil] }] }),
  ];
  for (const root of roots) {
    assert.equal(findAll(root, (n) => ['img', 'script'].includes(n.tagName)).length, 0);
    assert.ok(root.textContent.includes(evil));
  }
});

// R5: over every screen and stage drawn above, the only text field is understanding's type stage.
test('R5: the only text field on any screen drawn is the understanding item\'s type stage', () => {
  assert.ok(drawn.length >= 15);
  const withField = drawn.filter(({ root }) => findAll(root, (n) => n.tagName === 'input' && n.getAttribute('type') === 'text' || n.tagName === 'textarea').length > 0);
  assert.deepEqual([...new Set(withField.map((d) => d.where))], ['understand:type']);
});
