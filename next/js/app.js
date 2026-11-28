// The app controller (exercises spec §8, §9.2): decides what the screen shows and reacts to
// taps. It never touches the page; ui.js draws whatever view() describes. Widened from v1's
// js/app.js: v1's cards, quiz, schedule, missed list and recall figure run as v1 has them
// (§8.8); a lesson section and mixed practice replace v1's choice of lessons (R2, R48, R49).
// Everything shown comes from the I2 result the round started with: the exercises compose no
// Arabic of their own (§2).
import { localDay } from './dates.js';
import { englishAnswer } from './content.js';
import { pickCards } from './schedule.js';
import { recordMark, recordQuizAnswer, isRemembered, isMissed, stats } from './progress.js';
import { makeQuestion, buildQuiz, explain } from './quiz.js';
import { pickOne, shuffle } from './random.js';
import { FIGURES, lastShown, drawSentences } from './rounds.js';
import { openBuild, rowTokens, tapTile, undoTile, checkRow } from './build.js';
import { openUnderstand, hasLetter, plainMeaning, TYPED_MAX } from './understand.js';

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

// tapDelayMs: every answer button ignores taps this soon after its stage appears, so a quick
// double tap can't skip a stage or give a mark.
export function createApp({ i2, tiles, wrongMeanings, store, now = () => new Date(), rng = Math.random, standalone, tapDelayMs = 400, noBuilt = false }) {
  let state = store.load();
  store.answers();          // read at start-up too, so the home can say if it is unreadable (§7.4)
  let saveFailed = !store.available;
  let lastSaveOk = true;
  let content = i2;
  let screen = 'home';
  let section = null;       // the lesson id of the open section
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

  // The lessons mixed practice draws from: the choice kept, less any lesson gone from I2.
  const mixedChoice = () => {
    const chosen = state.prefs.mixed;
    const kept = chosen === 'all' ? [] : chosen.filter((id) => lessonIds(content).includes(id));
    return kept.length > 0 ? kept : 'all';
  };

  const notices = () => {
    const st = store.status();
    return { saveFailed, unreadable: store.available && st.unreadable, setAside: st.setAside, full: st.full,
      someMissing: content.problems.length > 0, noBuilt };
  };

  // ---- Rounds ----

  // A round keeps the I2 result it started with: content refreshed in the meantime applies
  // from the next round.
  function start(kind, dir, items, sectionId) {
    if (items.length === 0) return;
    round = { kind, ...(dir ? { dir } : {}), section: sectionId, content, items, index: 0,
      chosen: null, praise: null, results: [], shownAt: now().getTime() };
    screen = 'round';
  }

  // v1's quiz questions over some cards, then sentences for understanding and building that ask
  // about none of their phrases and about no sentence twice (F52).
  function mixedItems(ids, { questions, understand, build, boards }) {
    const pool = cardsOf(content, ids);
    const qs = pool.length === 0 ? [] : buildQuiz(pool, content.sets, questions, rng,
      (id) => isRemembered(state, id), (id) => isMissed(state, id));
    const asked = new Set(qs.map((q) => q.phraseId));
    const last = lastShown(store.answers());
    const sentences = sentencesOf(content, ids);
    const builds = build ? drawSentences(sentences, build, { last, phrasesAsked: asked, usable: boards ? hasTiles : () => true, rng }) : [];
    const exclude = new Set(builds.map((s) => s.key));
    const understands = drawSentences(sentences, understand, { last, exclude, phrasesAsked: asked, usable: hasWrong, rng });
    return shuffle([
      ...qs.map((q) => ({ kind: 'question', quiz: true, q })),
      ...builds.map((s) => openBuild(s, boards ? tiles(s) : null, rng)),
      ...understands.map((s) => openUnderstand(s, wrongMeanings(s), rng)),
    ], rng);
  }

  const item = () => round.items[round.index];
  const results = (r) => round.results.push(r);

  function record(it, fields) {
    return { k: it.s.key, p: it.s.patterns.slice(), s: round.section, t: it.kind, d: today(), ...fields };
  }

  function advance() {
    const it = item();
    if (it.kind === 'understand') it.typed = undefined;   // dropped when the item ends (SR15)
    round.index += 1;
    round.chosen = null;
    round.praise = null;
    staged();
    if (round.index >= round.items.length) screen = 'done';
  }

  // ---- Views ----

  const top = () => ({ kind: round.kind, position: round.index + 1, total: round.items.length, notices: notices() });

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
    if (it.stage === 'say') view.actions = ['said', 'cantRemember'];
    if (it.stage === 'tiles') {
      view.tiles = it.board.map((text, i) => ({ text, spent: it.row.includes(i) }));
      view.row = rowTokens(it);
      view.result = it.result;
      view.final = it.final;
      view.actions = it.final ? ['showAnswer'] : ['undo', 'check', 'showAnswer'];
    }
    if (it.stage === 'answer') {
      view.ar = it.s.ar;
      view.also = it.s.ways.slice(1);
      view.result = it.result;
      view.patterns = patternLinks(it.s);
      view.actions = it.said ? ['right', 'notyet', 'differently'] : ['next'];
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
    return { screen: 'done', kind: round.kind, ...(round.dir ? { dir: round.dir } : {}),
      heading: round.kind === 'build' ? `${right} of ${total} said right` : `${right} of ${total} right`,
      right, total, missed };
  }

  function homeView() {
    return { screen: 'home', lessons: content.lessons.map((l) => ({ ...l })), differently: state.differently.length,
      installNote: shouldShowInstallNote(standalone, state.prefs.installNoteDismissed), notices: notices() };
  }

  function sectionView() {
    const lesson = content.lessons.find((l) => l.id === section);
    const cards = cardsOf(content, [section]).length > 0;
    const sentences = sentencesOf(content, [section]);
    return { screen: 'section', lesson: { ...lesson }, notices: notices(), parts: [
      { part: 'cards', has: cards },
      { part: 'patterns', has: patternsOf(content, section).length > 0 },
      { part: 'build', has: sentences.some(hasTiles) },
      { part: 'quiz', has: cards || sentences.some(hasWrong) },
    ] };
  }

  function patternsView() {
    const brief = (p) => ({ id: p.id, name: p.name, line: p.line });
    const widened = new Set(sentencesOf(content, [section]).filter((s) => s.widens).map((s) => s.patterns[0]));
    return { screen: 'patterns', lesson: { ...content.lessons.find((l) => l.id === section) },
      patterns: patternsOf(content, section).map(brief),
      widened: content.patterns.filter((p) => widened.has(p.id) && p.lesson < section).map(brief) };
  }

  function explainView() {
    const p = explained;
    const pattern = { name: p.name, line: p.line };
    if (p.more !== undefined) pattern.more = p.more;
    if (p.slips.length > 0) pattern.slips = p.slips.slice();
    if (p.apart !== undefined) pattern.apart = p.apart;
    return { screen: 'explain', pattern };
  }

  function mixedView() {
    const chosen = mixedChoice();
    return { screen: 'mixed', notices: notices(), choice: { all: chosen === 'all',
      lessons: content.lessons.map((l) => ({ id: l.id, title: l.title, chosen: chosen !== 'all' && chosen.includes(l.id) })) } };
  }

  function differentlyView() {
    const byKey = new Map(content.sentences.map((s) => [s.key, s]));
    return { screen: 'differently', notices: notices(), entries: state.differently.map(({ k, d }) => {
      const s = byKey.get(k);
      if (!s) return { k, d, gone: true };
      return { k, d, ...withWho(s), ar: s.ar, also: s.ways.slice(1) };
    }) };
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

  const VIEWS = { home: homeView, section: sectionView, patterns: patternsView, explain: explainView,
    mixed: mixedView, differently: differentlyView, progress: progressView, round: roundView, done: doneView };

  // The current item, if it is of this kind and its stage is one of these, and taps are taken.
  const current = (kind, ...stages) => {
    if (screen !== 'round') return null;
    const it = item();
    return it.kind === kind && stages.includes(it.stage) && ready() ? it : null;
  };

  return {
    view() {
      return VIEWS[screen]();
    },

    refresh,

    openSection(id) {
      if (!content.lessons.some((l) => l.id === id)) return;
      section = id;
      round = null;
      screen = 'section';
    },

    // ---- A lesson section's parts (§8.1) ----

    startCards(dir) {
      if (section === null) return;
      refresh();
      const phrases = cardsOf(content, [section]);
      if (phrases.length === 0) return;
      const ids = pickCards(phrases.map((p) => p.id), dir, state.cards, today(), FIGURES.cards, rng);
      const qs = ids.map((id) => makeQuestion(dir, phrases.find((p) => p.id === id), phrases, content.sets, rng)).filter(Boolean);
      start('cards', dir, qs.map((q) => ({ kind: 'question', quiz: false, q })), section);
    },

    startBuild() {
      if (section === null) return;
      refresh();
      const last = lastShown(store.answers());
      const picked = drawSentences(sentencesOf(content, [section]), FIGURES.build, { last, usable: hasTiles, rng });
      start('build', null, picked.map((s) => openBuild(s, tiles(s), rng)), section);
    },

    startQuiz() {
      if (section === null) return;
      refresh();
      start('quiz', null, mixedItems([section], { questions: FIGURES.quiz.questions, understand: FIGURES.quiz.understand }), section);
    },

    showPatterns() {
      if (section === null || patternsOf(content, section).length === 0) return;
      screen = 'patterns';
    },

    showExplain(id) {
      const from = screen === 'round' ? round.content : content;
      const p = from.patterns.find((x) => x.id === id);
      if (!p || !['patterns', 'round'].includes(screen)) return;
      if (screen === 'round' && !roundView().patterns?.some((x) => x.id === id)) return;
      explainFrom = screen;
      explained = p;
      screen = 'explain';
    },

    back() {
      if (screen === 'explain') screen = explainFrom;
      else if (screen === 'patterns') screen = 'section';
    },

    // ---- Mixed practice (§8.1; R49) ----

    openMixed() {
      round = null;
      screen = 'mixed';
    },

    setMixed(id, on) {
      refresh();
      const chosen = mixedChoice();
      if (id === 'all') state.prefs.mixed = 'all';
      else if (lessonIds(content).includes(id)) {
        const list = chosen === 'all' ? [] : chosen.filter((x) => x !== id);
        if (on) list.push(id);
        state.prefs.mixed = list.length > 0 ? lessonIds(content).filter((x) => list.includes(x)) : 'all';
      }
      save();
    },

    startMixed() {
      refresh();
      const chosen = mixedChoice();
      const ids = chosen === 'all' ? lessonIds(content) : chosen;
      start('mixed', null, mixedItems(ids, { questions: FIGURES.mixed.questions, understand: FIGURES.mixed.understand,
        build: FIGURES.mixed.build, boards: false }), 'mixed');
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
      if (item().quiz) recordQuizAnswer(state, { phraseId: q.phraseId, right, today: today() });
      else recordMark(state, { phraseId: q.phraseId, dir: q.dir, right, today: today() });
      save();
      const phrase = round.content.cards.find((p) => p.id === q.phraseId);
      results({ right, missed: { ar: phrase.ar, en: englishAnswer(phrase.en), how: 'missed' } });
    },

    next() {
      if (screen !== 'round') return;
      const it = item();
      if (it.kind === 'question') { if (round.chosen !== null) advance(); return; }
      if (!ready()) return;
      if ((it.kind === 'build' && it.stage === 'answer' && it.said === false) || (it.kind === 'understand' && it.stage === 'result')) advance();
    },

    // ---- Building (§8.3) ----

    said() {
      const it = current('build', 'say');
      if (!it) return;
      it.said = true;
      it.stage = it.board ? 'tiles' : 'answer';
      staged();
    },

    cantRemember() {
      const b = current('build', 'say');
      if (b) {
        b.said = false;
        b.rec = record(b, { m: 'notyet', r: true });
        b.recIndex = keep(b.rec);
        results({ right: false, missed: { ...withWho(b.s), ar: b.s.ar, how: 'notyet' } });
        b.stage = b.board ? 'tiles' : 'answer';
        staged();
        return;
      }
      const u = current('understand', 'ask');
      if (u) { u.path = 'guess'; u.stage = 'guess'; staged(); }
    },

    tile(i) {
      const it = current('build', 'tiles');
      if (it) tapTile(it, i);
    },

    undo() {
      const it = current('build', 'tiles');
      if (it) undoTile(it);
    },

    check() {
      const it = current('build', 'tiles');
      if (!it) return;
      const first = it.result === null;
      const result = checkRow(it);
      if (result === null || !first) return;
      it.f = result === 'right';
      if (it.recIndex !== -1 && store.addFirstCheck(it.recIndex, it.rec, it.f)) it.rec = { ...it.rec, f: it.f };
    },

    showAnswer() {
      const it = current('build', 'tiles');
      if (!it) return;
      it.stage = 'answer';
      staged();
    },

    mark(m) {
      const it = current('build', 'answer');
      if (!it || it.said !== true || !['right', 'notyet', 'differently'].includes(m)) return;
      keep(record(it, { m, r: false, ...(it.f !== undefined ? { f: it.f } : {}) }));
      if (m === 'differently') {
        refresh();
        const entry = state.differently.find((e) => e.k === it.s.key);
        if (entry) entry.d = today(); else state.differently.push({ k: it.s.key, d: today() });
        save();
      }
      results({ right: m === 'right', missed: { ...withWho(it.s), ar: it.s.ar, how: m } });
      advance();
    },

    // ---- Understanding (§8.4) ----

    know() {
      const it = current('understand', 'ask');
      if (!it) return;
      it.path = 'know';
      it.stage = 'type';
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

    goHome() {
      screen = 'home';
      round = null;
      section = null;
    },

    showProgress() {
      refresh();
      screen = 'progress';
      round = null;
    },

    showDifferently() {
      refresh();
      screen = 'differently';
      round = null;
    },

    removeDifferently(k) {
      refresh();
      state.differently = state.differently.filter((e) => e.k !== k);
      save();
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
