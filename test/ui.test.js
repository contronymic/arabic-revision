// Drawing (exercises spec §9.2; R5, R9, R17, R36; SR10, SR15). The progress-page and question
// tests are v1's test/ui.test.js, copied, the progress view given the first version's lines;
// v1's two home tests are replaced by the first version's home (§8.8: R2, R48), redrawn for
// the screen changes of 6 December 2026 (CON-52) in v1's layout, and again for the two-level
// home of 7 December 2026 (CON-66): the home's choices and Progress are buttons, and a choice's
// screen is new.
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

const activities = [{ activity: 'patterns', has: true }, { activity: 'builder', has: true }, { activity: 'quiz', has: true }];
const home = { screen: 'home', heading: 'What do you want to work on?',
  choices: [{ id: 'all', label: 'All lessons so far' }, { id: 'lesson-01', label: 'Lesson 1', summary: 'Greetings' }, { id: 'lesson-02', label: 'Lesson 2' }],
  actions: ['progress'], installNote: false, notices: quiet };
const choice = { screen: 'choice', choice: 'lesson-01', name: 'Lesson 1', summary: 'Greetings', activities, actions: ['home'], notices: quiet };
const recorder = (calls) => new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });

test('R48, R9: home has the flag and the heading in v1\'s layout, then all lessons so far, each lesson and Progress, each a button, a lesson\'s named by its title and summary together, and none marked as chosen', () => {
  const calls = [];
  const root = draw(home, recorder(calls));
  assert.equal(findAll(root, (n) => n.className === 'flag')[0].getAttribute('role'), 'img');
  assert.deepEqual(findAll(root, (n) => /^h[1-3]$/.test(n.tagName)).map((n) => n.textContent), ['Palestinian Arabic Revision', 'What do you want to work on?']);
  assert.equal(findAll(root, (n) => n.getAttribute?.('data-focus') != null).length, 1);
  assert.deepEqual(buttons(root), ['All lessons so far', 'Lesson 1Greetings', 'Lesson 2', 'Progress']);
  for (const b of findAll(root, (n) => n.tagName === 'button')) b.listeners.click();
  assert.deepEqual(calls, [['openChoice', 'all'], ['openChoice', 'lesson-01'], ['openChoice', 'lesson-02'], ['showProgress']]);
  // A tap opens a screen and marks nothing: no radio, and no button pressed, checked or current.
  assert.deepEqual(findAll(root, (n) => ['input', 'fieldset', 'legend', 'label'].includes(n.tagName)), []);
  assert.deepEqual(findAll(root, (n) => ['checked', 'aria-pressed', 'aria-checked', 'aria-current', 'disabled'].some((a) => n.getAttribute?.(a) != null)), []);
  assert.equal(findAll(root, (n) => n.className === 'bar').length, 0, 'progress stays off the home');
  for (const gone of ['Notes and patterns', 'Sentence builder', 'Quiz', 'Mixed practice', 'Said differently', 'English → Arabic', 'Arabic → English', 'How it works', 'Build sentences']) assert.ok(!root.textContent.includes(gone), gone);
});

test('R48: with no lesson loaded the home offers no choice, says so, and still offers Progress', () => {
  const root = draw({ ...home, choices: [] });
  assert.deepEqual(buttons(root), ['Progress']);
  assert.ok(texts(root, 'p').includes('No lessons yet. Open the site once with a signal to download them.'));
});

test('R48, R9: a choice\'s screen is headed with the choice\'s name, a lesson\'s summary under it, then Notes and patterns, Sentence builder and Quiz, then Home, and no progress figure', () => {
  const calls = [];
  const root = draw(choice, recorder(calls));
  const headings = findAll(root, (n) => /^h[1-3]$/.test(n.tagName));
  assert.deepEqual(headings.map((n) => n.textContent), ['Lesson 1']);
  assert.ok(headings[0].getAttribute('data-focus') != null, 'the heading takes the focus, so the screen reader reads the screen whole');
  assert.equal(findAll(root, (n) => n.getAttribute?.('data-focus') != null).length, 1);
  assert.deepEqual(texts(root, 'p'), ['Greetings']);
  assert.deepEqual(buttons(root), ['Notes and patterns', 'Sentence builder', 'Quiz', 'Home']);
  for (const b of findAll(root, (n) => n.tagName === 'button')) b.listeners.click();
  assert.deepEqual(calls, [['openPatterns'], ['startBuilder'], ['openQuiz'], ['goHome']]);
  assert.equal(findAll(root, (n) => n.className === 'bar' || n.tagName === 'progress').length, 0, 'no progress figure');
  assert.ok(!root.textContent.includes('Progress') && !root.textContent.includes('remembered'));
  const all = draw({ ...choice, choice: 'all', name: 'All lessons so far', summary: undefined });
  assert.deepEqual(findAll(all, (n) => /^h[1-3]$/.test(n.tagName)).map((n) => n.textContent), ['All lessons so far']);
  assert.deepEqual(texts(all, 'p'), []);
});

test('R48: an activity with nothing to offer says so, and its button opens nothing', () => {
  const root = draw({ ...choice, activities: [{ activity: 'patterns', has: false }, { activity: 'builder', has: false }, { activity: 'quiz', has: true }] });
  assert.deepEqual(findAll(root, (n) => n.tagName === 'button' && n.getAttribute('disabled') !== null).map((b) => b.textContent), ['Notes and patterns', 'Sentence builder']);
  for (const t of ['No patterns for this choice yet.', 'No sentences to build for this choice yet.']) assert.ok(texts(root, 'p').includes(t), t);
});

test('the home and a choice\'s screen draw each notice that is set, and none that is not; the iPhone note is the home\'s alone', () => {
  assert.equal(findAll(draw(home), (n) => /notice/.test(n.className)).length, 0);
  assert.equal(findAll(draw(choice), (n) => /notice/.test(n.className)).length, 0);
  const all = Object.fromEntries(Object.keys(quiet).map((k) => [k, true]));
  assert.equal(findAll(draw({ ...home, notices: all, installNote: true }), (n) => /notice/.test(n.className)).length, 7);
  const onChoice = draw({ ...choice, notices: all, installNote: true });
  assert.equal(findAll(onChoice, (n) => /notice/.test(n.className)).length, 6);
  assert.ok(!onChoice.textContent.includes('Add to Home Screen'));
});

test('R50: the quiz\'s lengths are three buttons, each with its number of items, and a way back', () => {
  const calls = [];
  const root = draw({ screen: 'lengths', notices: quiet, lengths: [{ length: 'short', items: 10 }, { length: 'medium', items: 20 }, { length: 'long', items: 40 }] },
    new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) }));
  assert.equal(texts(root, 'h2')[0], 'Quiz');
  assert.deepEqual(buttons(root), ['Short10 items', 'Medium20 items', 'Long40 items', 'Back']);
  for (const b of findAll(root, (n) => n.tagName === 'button')) b.listeners.click();
  assert.deepEqual(calls, [['startQuiz', 'short'], ['startQuiz', 'medium'], ['startQuiz', 'long'], ['back']]);
});

const buildBase = { screen: 'build', activity: 'builder', position: 1, total: 5, key: 'k', english: 'I am tired.', who: 'a man speaking', notices: quiet };
const RIGHT = { mark: 'right', words: 'Built right', colour: 'green', face: 'happy' };
const WRONG = { mark: 'notyet', words: 'Not quite right', colour: 'red', face: 'sad' };

test('R12: the say stage asks "Can you say this in Arabic?", shows the English and who it is for, and offers "Yes" and "No"', () => {
  const calls = [];
  const root = draw({ ...buildBase, stage: 'say', prompt: 'Can you say this in Arabic?', actions: ['yes', 'no'] }, new Proxy({}, { get: (_, name) => () => calls.push(name) }));
  assert.equal(findAll(root, (n) => n.getAttribute?.('data-focus') != null).length, 1);
  const [card] = findAll(root, (n) => n.className === 'card');
  assert.equal(card.textContent, 'Can you say this in Arabic?I am tired.a man speaking');
  assert.deepEqual(buttons(root), ['Home', 'Yes', 'No']);
  for (const b of findAll(root, (n) => n.tagName === 'button').slice(1)) b.listeners.click();
  assert.deepEqual(calls, ['yes', 'no']);
});

test('R12: the tiles stage shows its prompt; the tiles are buttons, a spent one disabled, beside the row', () => {
  const tapped = [];
  const root = draw({ ...buildBase, stage: 'tiles', prompt: 'Show me :)', tiles: [{ text: 'ana', spent: true }, { text: 'taعbān', spent: false }], row: ['ana'],
    final: false, actions: ['undo', 'check', 'showAnswer'] }, { ...noActions, tile: (i) => tapped.push(i) });
  assert.ok(findAll(root, (n) => n.className === 'card')[0].textContent.startsWith('Show me :)'));
  const tiles = findAll(root, (n) => n.tagName === 'button' && /\btile\b/.test(n.className));
  assert.deepEqual(tiles.map((t) => [t.textContent, t.getAttribute('disabled') !== null]), [['ana', true], ['taعbān', false]]);
  tiles[1].listeners.click(); assert.deepEqual(tapped, [1]);
  assert.deepEqual(findAll(root, (n) => n.getAttribute?.('aria-label') === 'Your row')[0].textContent, 'ana');
  assert.deepEqual(buttons(root).slice(-3), ['Undo', 'Check', 'Show the answer']);
});

test('R12: after Check, the words go in a polite live region beside the row\'s colour and a face hidden from the screen reader', () => {
  for (const [result, cls] of [[RIGHT, 'is-right'], [WRONG, 'is-wrong']]) {
    const root = draw({ ...buildBase, stage: 'tiles', prompt: 'Show me :)', tiles: [{ text: 'ana', spent: true }], row: ['ana'], result, final: result === RIGHT,
      actions: result === RIGHT ? ['showAnswer'] : ['undo', 'check', 'showAnswer'] });
    const live = findAll(root, (n) => n.getAttribute?.('aria-live') === 'polite');
    assert.equal(live.length, 1); assert.equal(live[0].textContent, result.words);
    const row = findAll(root, (n) => n.getAttribute?.('aria-label') === 'Your row')[0];
    assert.match(row.className, new RegExp(`\\b${cls}\\b`));
    const faces = findAll(root, (n) => /\bface\b/.test(n.className));
    assert.equal(faces.length, 1);
    assert.match(faces[0].className, new RegExp(`\\bface-${result.face}\\b`));
    assert.equal(faces[0].getAttribute('aria-hidden'), 'true');
    assert.equal(faces[0].textContent, '', 'the face is drawn by the stylesheet, not by text');
  }
  const words = draw({ ...buildBase, stage: 'tiles', prompt: 'Show me :)', tiles: [], row: [], final: false, actions: ['undo', 'check', 'showAnswer'] });
  assert.equal(findAll(words, (n) => /\bface\b/.test(n.className)).length, 0, 'no face before a Check');
});

test('R12, R18: the answer shows the main answer, the other ways as "also right", the result, the ways in named "Notes and patterns: ", and "Next" alone', () => {
  const calls = [];
  const root = draw({ ...buildBase, stage: 'answer', prompt: 'Show me :)', ar: 'ana taعbān', also: ['ana taعbān kthīr'], result: RIGHT,
    patterns: [{ id: 'p1-1', name: 'Saying how someone is' }], actions: ['next'] }, new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) }));
  assert.ok(texts(root, 'p').includes('ana taعbān'));
  assert.ok(texts(root, 'h3').includes('Also right'));
  assert.ok(texts(root, 'li').includes('ana taعbān kthīr'));
  assert.ok(texts(root, 'p').includes('Your tiles: Built right'));
  assert.equal(findAll(root, (n) => /\bface-happy\b/.test(n.className)).length, 1);
  button(root, 'Notes and patterns: Saying how someone is').listeners.click();
  button(root, 'Next').listeners.click();
  assert.deepEqual(buttons(root).slice(-2), ['Notes and patterns: Saying how someone is', 'Next']);
  assert.deepEqual(calls, [['showExplain', 'p1-1'], ['next']]);
  for (const gone of ['I said it right', 'Not yet', 'I said it differently']) assert.ok(!buttons(root).includes(gone), gone);
});

test('R50: a round shorter than its length says so, with both numbers, above its first item', () => {
  const root = draw({ ...buildBase, activity: 'quiz', total: 31, short: { have: 31, of: 40 }, stage: 'say', prompt: 'Can you say this in Arabic?', actions: ['yes', 'no'] });
  assert.ok(texts(root, 'p').includes('A shorter quiz: 31 of 40. This choice has no more.'));
  const builder = draw({ ...buildBase, total: 3, short: { have: 3, of: 5 }, stage: 'say', prompt: 'Can you say this in Arabic?', actions: ['yes', 'no'] });
  assert.ok(texts(builder, 'p').includes('A shorter round: 3 of 5. This choice has no more.'));
});

const understandBase = { screen: 'understand', activity: 'quiz', position: 2, total: 9, key: 'k', ar: 'ana taعbān', notices: quiet };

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
  assert.deepEqual(buttons(root).slice(-2), ['Notes and patterns: Saying how someone is', 'Next']);
});

test('R18: an explanation draws its parts, and nothing it is not given', () => {
  const full = draw({ screen: 'explain', pattern: { name: 'N', line: 'L', more: 'M', slips: ['S'], apart: { phraseId: 'x', ar: 'lo kotār', en: 'he is sleepy', pieces: [{ ar: 'lo', en: 'he' }] } } });
  assert.deepEqual(texts(full, 'h3'), ['Slips to watch for', 'The phrase taken apart']);
  assert.ok(texts(full, 'li').includes('lo — he'));
  const bare = draw({ screen: 'explain', pattern: { name: 'N', line: 'L' } });
  assert.deepEqual(texts(bare, 'h3'), []);
  assert.deepEqual(texts(bare, 'p'), ['L']);
});

test('R18: Notes and patterns is headed so, lists each lesson\'s patterns under its title, then the earlier ones it adds to, each opening its explanation', () => {
  const calls = [];
  const act = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  const list = draw({ screen: 'patterns', notices: quiet, groups: [{ lesson: { id: 'lesson-02', title: 'Lesson 2' }, patterns: [{ id: 'p2-1', name: 'N', line: 'L' }],
    widened: [{ id: 'p1-1', name: 'W', line: 'X' }] }] }, act);
  assert.equal(texts(list, 'h2')[0], 'Notes and patterns');
  assert.deepEqual(texts(list, 'h3'), ['Lesson 2', 'Also added to in this lesson']);
  button(list, 'NL').listeners.click();
  button(list, 'WX').listeners.click();
  button(list, 'Back').listeners.click();
  assert.deepEqual(calls, [['showExplain', 'p2-1'], ['showExplain', 'p1-1'], ['back']]);
  const all = draw({ screen: 'patterns', notices: quiet, groups: [{ lesson: { id: 'lesson-01', title: 'Lesson 1' }, patterns: [{ id: 'p1-1', name: 'N', line: 'L' }], widened: [] },
    { lesson: { id: 'lesson-02', title: 'Lesson 2' }, patterns: [{ id: 'p2-1', name: 'M', line: 'K' }], widened: [] }] });
  assert.deepEqual(texts(all, 'h3'), ['Lesson 1', 'Lesson 2']);
});

test('the finish says how it went, whether it ran short, and lists each item to look at again; then "Another round", at the same length, "Back" and "Home"', () => {
  const calls = [];
  const act = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  const root = draw({ screen: 'done', activity: 'quiz', heading: '3 of 31 right', right: 3, total: 31, short: { have: 31, of: 40 }, again: { activity: 'quiz', length: 'long' },
    missed: [{ en: 'I am tired.', who: 'a man speaking', ar: 'ana taعbān', how: 'notyet' }] }, act);
  assert.equal(texts(root, 'h2')[0], '3 of 31 right');
  assert.ok(texts(root, 'p').includes('A shorter quiz: 31 of 40. This choice has no more.'));
  assert.equal(texts(root, 'li')[0], 'ana taعbān — I am tired. (a man speaking) · not yet');
  assert.deepEqual(buttons(root), ['Another round', 'Back', 'Home']);
  for (const b of findAll(root, (n) => n.tagName === 'button')) b.listeners.click();
  const builder = draw({ screen: 'done', activity: 'builder', heading: '5 of 5 right', right: 5, total: 5, again: { activity: 'builder' }, missed: [] }, act);
  for (const b of findAll(builder, (n) => n.tagName === 'button')) b.listeners.click();
  assert.deepEqual(calls, [['startQuiz', 'long'], ['back'], ['goHome'], ['startBuilder'], ['back'], ['goHome']]);
});

// R36, SR10: markup and script in every string the page draws are drawn as the same text.
test('R36: markup and script in the data are drawn as text, and no element is made from them', () => {
  // (Eight screens: the home, a choice's screen, building's tiles and answer, understanding's
  // result, an explanation, Notes and patterns and the finish.)
  const evil = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  const roots = [
    draw({ ...home, choices: [{ id: 'all', label: 'All lessons so far' }, { id: 'lesson-01', label: evil, summary: evil }] }),
    draw({ ...choice, name: evil, summary: evil }),
    draw({ ...buildBase, english: evil, who: evil, stage: 'tiles', prompt: 'Show me :)', tiles: [{ text: evil, spent: false }], row: [evil], result: WRONG, final: false, actions: ['undo', 'check', 'showAnswer'] }),
    draw({ ...buildBase, english: evil, who: evil, stage: 'answer', prompt: 'Show me :)', ar: evil, also: [evil], patterns: [{ id: 'p', name: evil }], actions: ['next'] }),
    draw({ ...understandBase, ar: evil, stage: 'result', rightMeaning: { en: evil, who: evil }, picked: { en: evil }, mark: 'right', typed: evil, patterns: [], actions: ['next'] }),
    draw({ screen: 'explain', pattern: { name: evil, line: evil, more: evil, slips: [evil], apart: { phraseId: 'x', ar: evil, en: evil, pieces: [{ ar: evil, en: evil }] } } }),
    draw({ screen: 'patterns', notices: quiet, groups: [{ lesson: { id: 'lesson-01', title: evil }, patterns: [{ id: 'p', name: evil, line: evil }], widened: [] }] }),
    draw({ screen: 'done', activity: 'builder', heading: '0 of 1 right', right: 0, total: 1, again: { activity: 'builder' }, missed: [{ en: evil, who: evil, ar: evil, how: 'notyet' }] }),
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

// Start-up wires each tap ui.js draws to the app (main.js, METHODS): every action the drawing
// calls is wired, and every name wired is the app's.
test('every tap the screens offer reaches the app through main.js, and main.js wires no tap the app lacks', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../js/app.js');
  const ui = readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const called = new Set([...ui.matchAll(/act\.(\w+)\(/g)].map((m) => m[1]));
  for (const m of ui.match(/const OPEN = \{[^}]*\}/)[0].matchAll(/: '(\w+)'/g)) called.add(m[1]);   // the activities' table
  const wired = new Set(JSON.parse(main.match(/const METHODS = (\[[^\]]*\]);/)[1].replace(/'/g, '"')));
  const app = createApp({ i2: { lessons: [], cards: [], sets: new Map(), patterns: [], sentences: [], problems: [] }, tiles: () => [], wrongMeanings: () => [],
    store: { load: () => ({ v: 2, rightDays: Object.create(null), quizMissed: [], prefs: { installNoteDismissed: false } }), answers: () => [], available: true, status: () => ({}) } });
  assert.deepEqual([...called].filter((n) => !wired.has(n)), [], 'drawn but not wired');
  assert.deepEqual([...wired].filter((n) => typeof app[n] !== 'function'), [], 'wired but not the app\'s');
});
