// The app controller (exercises spec §8, §9.2): decides what the screen shows and reacts to
// taps. It never touches the page; ui.js draws whatever view() describes. Widened from v1's
// js/app.js: v1's quiz questions, missed list and recall figure run as v1 has them (§8.8).
// The home lists all lessons so far, each lesson and Progress; a tap on a choice opens that
// choice's screen, with its three activities (R2, R48): Notes and patterns, the sentence
// builder and the quiz at three lengths (R49, R50). The open choice is held here, in the
// page's memory, and never kept: nothing reads or writes a stored choice, so the app made
// anew opens on the home (§7.1, §8.1). There are no cards (R3, R4, retired 6 December 2026).
// Everything shown comes from the I2 result the round started with: the exercises compose no
// Arabic of their own (§2).
import { localDay } from './dates.js';
import { englishAnswer } from './content.js';
import { recordQuizAnswer, isRemembered, isMissed, stats } from './progress.js';
import { buildQuiz, explain } from './quiz.js';
import { pickOne, shuffle } from './random.js';
import { FIGURES, LENGTHS, lastShown, drawSentences } from './rounds.js';
import { openBuild, rowTokens, tapTile, undoTile, checkRow, RESULTS } from './build.js';
import { openUnderstand, hasLetter, plainMeaning, TYPED_MAX } from './understand.js';
import { withFirstCheck } from './answers.js';

// Said for a right answer, one picked at random each time.
// The course's own aywa ("yes") and tamam ("alright"), mixed with English.
export const PRAISE = ['aywa!', 'tamam!', 'Well done!', 'Spot on!', 'Nice one!'];

export const PROGRESS_LINES = ['Your progress is kept in this browser, on this phone only.',
  'This first version keeps its own progress, apart from the site\'s.'];

// navigator.standalone exists only in Safari on iPhone and iPad.
export function shouldShowInstallNote(standalone, dismissed) {
  return standalone === false && !dismissed;
}

// The lessons in the shape v1's stats() reads, rebuilt from I2's cards and sets.
function lessonsForStats(i2) {
  const byId = new Map(i2.cards.map((c) => [c.id, c]));
  return i2.lessons.map((l) => ({ id: l.id, title: l.title,
    sets: [...i2.sets.values()].filter((s) => s.lessonId === l.id)
      .map((s) => ({ id: s.id, forms: s.phraseIds.map((id) => byId.get(id)).filter(Boolean) })) }));
}

const withWho = (s) => (s.who !== undefined ? { en: s.en, who: s.who } : { en: s.en });

export const HEADING = 'What do you want to work on?';
export const ALL = 'all';
const ALL_LABEL = 'All lessons so far';
// A building item's prompt, by its stage and the first tap (§8.3; R12).
export const PROMPTS = { say: 'Can you say this in Arabic?', yes: 'Show me :)', no: 'Can you build the sentence with the tiles below?' };

// tapDelayMs: every answer button ignores taps this soon after its stage appears, so a quick
// double tap can't skip a stage or give a mark.
export function createApp({ i2, tiles, wrongMeanings, store, now = () => new Date(), rng = Math.random, standalone, tapDelayMs = 400, noBuilt = false }) {
  let state = store.load();
  store.answers();          // read at start-up too, so the home can say if it is unreadable (§7.4)
  let saveFailed = !store.available;
  let lastSaveOk = true;
  let content = i2;
  let screen = 'home';
  let open = null;          // the open choice (§8.1): ALL or a lesson's id, held in memory alone
  let round = null;
  let explainFrom = null;   // 'patterns' or 'round': where Back goes from an explanation
  let explained = null;

  // A save refused because an entry is unreadable or the store is full is told as that.
  const save = () => {
    lastSaveOk = store.save(state);
    if (!lastSaveOk && !store.status().unreadable && !store.status().full) saveFailed = true;
  };
  // Another copy of the site may have saved since we loaded, so re-read before every change
  // rather than writing an old picture over its work.
  const refresh = () => { if (store.available && lastSaveOk) state = store.load(); };
  const keep = (rec) => {
    const i = store.addAnswer(rec);
    if (i === -1 && !store.status().unreadable && !store.status().full) saveFailed = true;
    return i;
  };
  const today = () => localDay(now());
  const ready = () => now().getTime() - round.shownAt >= tapDelayMs;
  const staged = () => { round.shownAt = now().getTime(); };

  const lessonIds = (c) => c.lessons.map((l) => l.id);
  const cardsOf = (c, ids) => c.cards.filter((p) => ids.includes(p.lessonId));
  const sentencesOf = (c, ids) => c.sentences.filter((s) => ids.includes(s.lesson));
  const patternsOf = (c, id) => c.patterns.filter((p) => p.lesson === id);
  const hasTiles = (s) => tiles(s).length > 0;
  const hasWrong = (s) => wrongMeanings(s).length > 0;

  // The open choice (§8.1): "all", or one lesson I2 holds, set by a tap on the home and closed
  // by "Home". Nothing stored is read for it or written from it (R2).
  const offered = (id) => (id === ALL ? content.lessons.length > 0 : typeof id === 'string' && lessonIds(content).includes(id));
  const chosenIds = () => (open === ALL ? lessonIds(content) : [open]);
  const toHome = () => { screen = 'home'; open = null; round = null; };
  // Whether a choice is open that I2 still offers. One whose lesson has gone from I2 shows the
  // home instead, when a screen or a new round would draw from it (§8.1).
  const stillOpen = () => {
    if (open === null) return false;
    if (offered(open)) return true;
    toHome();
    return false;
  };
  // The screens that draw from the open choice; a round and its finish keep their own I2 result.
  const DRAWS = ['choice', 'patterns', 'lengths'];

  // What each activity has to offer from the open choice (§8.1).
  const has = {
    patterns: () => chosenIds().some((id) => patternsOf(content, id).length > 0),
    builder: () => sentencesOf(content, chosenIds()).some(hasTiles),
    quiz: () => cardsOf(content, chosenIds()).length > 0 || sentencesOf(content, chosenIds()).some((s) => hasTiles(s) || hasWrong(s)),
  };

  const notices = () => {
    const st = store.status();
    return { saveFailed, unreadable: store.available && st.unreadable, setAside: st.setAside, full: st.full,
      someMissing: content.problems.length > 0, noBuilt };
  };

  // ---- Rounds ----

  // A round keeps the I2 result it started with: content refreshed in the meantime applies
  // from the next round. `of` is the number of items the round asks for (§8.2).
  function start(activity, items, of, length) {
    if (items.length === 0) return;
    round = { activity, ...(length ? { length } : {}), content, items, of, index: 0,
      chosen: null, praise: null, results: [], shownAt: now().getTime() };
    screen = 'round';
  }

  // v1's quiz questions over the choice's phrases, then sentences for building and
  // understanding that ask about none of their phrases and about no sentence twice (F52).
  // Each kind gives what the choice has, up to its figure, and none is topped up (§8.2).
  function quizItems(ids, figures) {
    const pool = cardsOf(content, ids);
    const qs = pool.length === 0 ? [] : buildQuiz(pool, content.sets, figures.questions, rng,
      (id) => isRemembered(state, id), (id) => isMissed(state, id));
    const asked = new Set(qs.map((q) => q.phraseId));
    const last = lastShown(store.answers());
    const sentences = sentencesOf(content, ids);
    const builds = drawSentences(sentences, figures.build, { last, phrasesAsked: asked, usable: hasTiles, rng });
    const exclude = new Set(builds.map((s) => s.key));
    const understands = drawSentences(sentences, figures.understand, { last, exclude, phrasesAsked: asked, usable: hasWrong, rng });
    return shuffle([
      ...qs.map((q) => ({ kind: 'question', q })),
      ...builds.map((s) => openBuild(s, tiles(s), rng)),
      ...understands.map((s) => openUnderstand(s, wrongMeanings(s), rng)),
    ], rng);
  }

  const item = () => round.items[round.index];
  const results = (r) => round.results.push(r);

  function record(it, fields) {
    return { k: it.s.key, p: it.s.patterns.slice(), w: round.activity, t: it.kind, d: today(), ...fields };
  }

  function advance() {
    const it = item();
    if (it.kind === 'understand') it.typed = undefined;   // dropped when the item ends (SR15)
    if (it.kind === 'build') results({ right: it.m === 'right', missed: { ...withWho(it.s), ar: it.s.ar, how: 'notyet' } });
    round.index += 1;
    round.chosen = null;
    round.praise = null;
    staged();
    if (round.index >= round.items.length) screen = 'done';
  }

  // A round that holds fewer items than it asks for says so (R50).
  const shortBy = () => (round.items.length < round.of ? { short: { have: round.items.length, of: round.of } } : {});

  // ---- Views ----

  const top = () => ({ activity: round.activity, position: round.index + 1, total: round.items.length,
    ...(round.index === 0 ? shortBy() : {}), notices: notices() });

  function questionView(it) {
    const q = it.q;
    const view = { screen: 'question', ...top(), question: q, chosen: round.chosen, saveFailed };
    if (round.chosen !== null) {
      if (round.praise) view.praise = round.praise;
      const c = round.content;
      view.explain = explain(q, round.chosen, c.cards);
      const phrase = c.cards.find((p) => p.id === q.phraseId);
      if (phrase) {
        const forms = (c.sets.get(phrase.setId)?.phraseIds ?? []).map((id) => c.cards.find((p) => p.id === id)).filter(Boolean);
        view.set = (forms.length > 0 ? forms : [phrase]).map((p) => ({ ar: p.ar, en: englishAnswer(p.en), current: p.id === phrase.id }));
        const note = c.sets.get(phrase.setId)?.note;
        if (note !== undefined) view.note = note;
      }
    }
    return view;
  }

  // The way into each pattern a sentence uses that the round's I2 explains.
  const patternLinks = (s) => s.patterns.map((id) => round.content.patterns.find((p) => p.id === id))
    .filter(Boolean).map((p) => ({ id: p.id, name: p.name }));

  function buildView(it) {
    const view = { screen: 'build', ...top(), stage: it.stage, key: it.s.key, english: it.s.en };
    if (it.s.who !== undefined) view.who = it.s.who;
    view.prompt = it.stage === 'say' ? PROMPTS.say : PROMPTS[it.r ? 'no' : 'yes'];
    if (it.stage === 'say') view.actions = ['yes', 'no'];
    if (it.result !== null) view.result = { ...RESULTS[it.result] };
    if (it.stage === 'tiles') {
      view.tiles = it.board.map((text, i) => ({ text, spent: it.row.includes(i) }));
      view.row = rowTokens(it);
      view.final = it.final;
      view.actions = it.final ? ['showAnswer'] : ['undo', 'check', 'showAnswer'];
    }
    if (it.stage === 'answer') {
      view.ar = it.s.ar;
      view.also = it.s.ways.slice(1);
      view.patterns = patternLinks(it.s);
      view.actions = ['next'];
    }
    return view;
  }

  function understandView(it) {
    const view = { screen: 'understand', ...top(), stage: it.stage, key: it.s.key, ar: it.s.ar };
    const shown = () => it.meanings.map(plainMeaning);
    if (it.stage === 'ask') view.actions = ['know', 'cantRemember'];
    if (it.stage === 'type') view.actions = ['showMeanings'];
    if (it.stage === 'meanings' || it.stage === 'guess') {
      view.meanings = shown();
      if (it.stage === 'meanings') { view.typed = it.typed; view.actions = ['pick', 'none']; } else view.actions = ['pick'];
    }
    if (it.stage === 'result') {
      view.rightMeaning = withWho(it.s);
      view.picked = it.picked === 'none' ? 'none' : plainMeaning(it.meanings[it.picked]);
      view.mark = it.mark;
      if (it.path === 'know' && it.typed !== undefined) view.typed = it.typed;
      view.patterns = patternLinks(it.s);
      view.actions = ['next'];
    }
    return view;
  }

  function doneView() {
    const right = round.results.filter((r) => r.right).length;
    const total = round.results.length;
    const missed = round.results.filter((r) => !r.right).map((r) => r.missed);
    return { screen: 'done', activity: round.activity, heading: `${right} of ${total} right`, right, total, missed, ...shortBy(),
      again: round.activity === 'quiz' ? { activity: 'quiz', length: round.length } : { activity: round.activity } };
  }

  // The home (§8.1; R48): all lessons so far and each lesson I2 holds, none marked as chosen,
  // then Progress. With no lesson loaded it offers no choice.
  function homeView() {
    const lessons = content.lessons.map((l) => ({ id: l.id, label: l.title, ...(l.summary ? { summary: l.summary } : {}) }));
    return { screen: 'home', heading: HEADING,
      choices: lessons.length > 0 ? [{ id: ALL, label: ALL_LABEL }, ...lessons] : [],
      actions: ['progress'],
      installNote: shouldShowInstallNote(standalone, state.prefs.installNoteDismissed), notices: notices() };
  }

  // A choice's screen (§8.1; R48): its name, a lesson's summary, its three activities and the
  // way back. No progress figure, and no iPhone note, which is the home's alone.
  function choiceView() {
    const lesson = content.lessons.find((l) => l.id === open);
    return { screen: 'choice', choice: open, name: lesson ? lesson.title : ALL_LABEL, ...(lesson?.summary ? { summary: lesson.summary } : {}),
      activities: Object.keys(has).map((activity) => ({ activity, has: has[activity]() })),
      actions: ['home'], notices: notices() };
  }

  // Notes and patterns (§8.6): one lesson's patterns and, under them, the earlier patterns of
  // which it has a sentence that widens them; or every lesson's, each under its title.
  function patternsView() {
    const brief = (p) => ({ id: p.id, name: p.name, line: p.line });
    const one = open !== ALL;
    const groups = content.lessons.filter((l) => chosenIds().includes(l.id)).map((l) => {
      const widened = one ? new Set(sentencesOf(content, [l.id]).filter((s) => s.widens).map((s) => s.patterns[0])) : new Set();
      return { lesson: { id: l.id, title: l.title }, patterns: patternsOf(content, l.id).map(brief),
        widened: content.patterns.filter((p) => widened.has(p.id) && p.lesson < l.id).map(brief) };
    });
    return { screen: 'patterns', groups, notices: notices() };
  }

  function explainView() {
    const p = explained;
    const pattern = { name: p.name, line: p.line };
    if (p.more !== undefined) pattern.more = p.more;
    if (p.slips.length > 0) pattern.slips = p.slips.slice();
    if (p.apart !== undefined) pattern.apart = p.apart;
    return { screen: 'explain', pattern };
  }

  function lengthsView() {
    return { screen: 'lengths', lengths: LENGTHS.map((length) => ({ length, items: FIGURES.quiz[length].total })), notices: notices() };
  }

  function progressView() {
    return { screen: 'progress', stats: stats(state, lessonsForStats(content)), lines: PROGRESS_LINES.slice(), saveFailed, notices: notices() };
  }

  function roundView() {
    const it = item();
    if (it.kind === 'question') return questionView(it);
    if (it.kind === 'build') return buildView(it);
    return understandView(it);
  }

  const VIEWS = { home: homeView, choice: choiceView, patterns: patternsView, explain: explainView, lengths: lengthsView,
    progress: progressView, round: roundView, done: doneView };

  // The current item, if it is of this kind and its stage is one of these, and taps are taken.
  const current = (kind, ...stages) => {
    if (screen !== 'round') return null;
    const it = item();
    return it.kind === kind && stages.includes(it.stage) && ready() ? it : null;
  };

  // A building item's first tap (§8.3): kept at once, as not yet, then the tiles.
  function firstTap(it, r) {
    it.r = r;
    it.m = 'notyet';
    it.rec = record(it, { m: 'notyet', r });
    it.recIndex = keep(it.rec);
    it.stage = 'tiles';
    staged();
  }

  return {
    view() {
      if (DRAWS.includes(screen)) stillOpen();
      return VIEWS[screen]();
    },

    refresh,

    // ---- The home, a choice's screen and its activities (§8.1; R2, R48) ----

    // A tap on a choice, on the home: opens its screen, and saves nothing.
    openChoice(id) {
      if (screen !== 'home' || !offered(id)) return;
      open = id;
      screen = 'choice';
    },

    openPatterns() {
      if (screen !== 'choice' || !stillOpen() || !has.patterns()) return;
      screen = 'patterns';
    },

    startBuilder() {
      if (!['choice', 'done'].includes(screen) || !stillOpen() || !has.builder()) return;
      refresh();
      const last = lastShown(store.answers());
      const picked = drawSentences(sentencesOf(content, chosenIds()), FIGURES.builder, { last, usable: hasTiles, rng });
      start('builder', picked.map((s) => openBuild(s, tiles(s), rng)), FIGURES.builder);
    },

    openQuiz() {
      if (screen !== 'choice' || !stillOpen() || !has.quiz()) return;
      screen = 'lengths';
    },

    // The length is asked each time and not kept (§8.5; Q26).
    startQuiz(length) {
      if (!['choice', 'lengths', 'done'].includes(screen) || !LENGTHS.includes(length) || !stillOpen() || !has.quiz()) return;
      refresh();
      start('quiz', quizItems(chosenIds(), FIGURES.quiz[length]), FIGURES.quiz[length].total, length);
    },

    showExplain(id) {
      const from = screen === 'round' ? round.content : content;
      const p = from.patterns.find((x) => x.id === id);
      if (!p || !['patterns', 'round'].includes(screen)) return;
      if (screen === 'patterns' && !patternsView().groups.some((g) => [...g.patterns, ...g.widened].some((x) => x.id === id))) return;
      if (screen === 'round' && !roundView().patterns?.some((x) => x.id === id)) return;
      explainFrom = screen;
      explained = p;
      screen = 'explain';
    },

    // "Back" goes one step (§8.1; Q30): from an explanation to where it was opened; from
    // Notes and patterns, the quiz's lengths and a round's finish to the choice's screen.
    back() {
      if (screen === 'explain') screen = explainFrom;
      else if (['patterns', 'lengths', 'done'].includes(screen)) {
        round = null;
        if (stillOpen()) screen = 'choice';
      }
    },

    // ---- v1's questions (§8.8): saved straight away, so closing mid-round loses nothing ----

    choose(i) {
      if (screen !== 'round' || item().kind !== 'question' || round.chosen !== null || !ready()) return;
      const q = item().q;
      if (!Number.isInteger(i) || i < 0 || i >= q.options.length) return;
      round.chosen = i;
      const right = i === q.answer;
      round.praise = right ? pickOne(PRAISE, rng) : null;
      refresh();
      recordQuizAnswer(state, { phraseId: q.phraseId, right, today: today() });
      save();
      const phrase = round.content.cards.find((p) => p.id === q.phraseId);
      results({ right, missed: { ar: phrase.ar, en: englishAnswer(phrase.en), how: 'missed' } });
    },

    next() {
      if (screen !== 'round') return;
      const it = item();
      if (it.kind === 'question') { if (round.chosen !== null) advance(); return; }
      if (!ready()) return;
      if ((it.kind === 'build' && it.stage === 'answer') || (it.kind === 'understand' && it.stage === 'result')) advance();
    },

    // ---- Building (§8.3) ----

    yes() {
      const it = current('build', 'say');
      if (it) firstTap(it, false);
    },

    no() {
      const it = current('build', 'say');
      if (it) firstTap(it, true);
    },

    tile(i) {
      const it = current('build', 'tiles');
      if (it) tapTile(it, i);
    },

    undo() {
      const it = current('build', 'tiles');
      if (it) undoTile(it);
    },

    // The first Check completes the record kept at the tap; a later one changes nothing kept.
    check() {
      const it = current('build', 'tiles');
      if (!it) return;
      const first = it.result === null;
      const result = checkRow(it);
      if (result === null || !first) return;
      const done = withFirstCheck(it.rec, result === 'right');
      it.m = done.m;
      if (it.recIndex !== -1 && store.addFirstCheck(it.recIndex, it.rec, done.f)) it.rec = done;
    },

    showAnswer() {
      const it = current('build', 'tiles');
      if (!it) return;
      it.stage = 'answer';
      staged();
    },

    // ---- Understanding (§8.4) ----

    know() {
      const it = current('understand', 'ask');
      if (!it) return;
      it.path = 'know';
      it.stage = 'type';
      staged();
    },

    cantRemember() {
      const it = current('understand', 'ask');
      if (!it) return;
      it.path = 'guess';
      it.stage = 'guess';
      staged();
    },

    // The typed meaning, read once from the field, held for this item only (SR15).
    showMeanings(text) {
      const it = current('understand', 'type');
      if (!it || !hasLetter(text)) return;
      it.typed = String(text).slice(0, TYPED_MAX);
      it.stage = 'meanings';
      staged();
    },

    pick(choice) {
      const it = current('understand', 'meanings', 'guess');
      if (!it) return;
      if (choice === 'none' ? it.stage !== 'meanings' : !(Number.isInteger(choice) && choice >= 0 && choice < it.meanings.length)) return;
      const rightPicked = choice !== 'none' && it.meanings[choice].right;
      it.picked = choice;
      it.mark = it.path === 'know' && rightPicked ? 'right' : 'notyet';
      keep(record(it, it.path === 'know' ? { m: it.mark, r: false } : { m: 'notyet', r: true, g: rightPicked }));
      results({ right: it.mark === 'right', missed: { ...withWho(it.s), ar: it.s.ar, how: 'notyet' } });
      it.stage = 'result';
      staged();
    },

    // ---- Elsewhere ----

    // "Home", from wherever it is offered: the home, with no choice open (§8.1).
    goHome() {
      toHome();
    },

    // Progress is the home's (§8.1; R48): every lesson, whichever choice was open before.
    showProgress() {
      if (screen !== 'home') return;
      refresh();
      screen = 'progress';
    },

    dismissInstallNote() {
      refresh();
      state.prefs.installNoteDismissed = true;
      save();
    },

    setContent(newI2, newNoBuilt = noBuilt) {
      content = newI2;
      noBuilt = newNoBuilt;
    },
  };
}
