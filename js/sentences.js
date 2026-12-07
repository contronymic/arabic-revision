// Building sentences from the model (content-model §6.2, §6.4, §6.6, §7.2): joining spellings,
// writing identities and English, and expanding every pattern into every sentence it makes.
// Deterministic: the same model gives the same sentences in the same order. It picks and
// joins spellings the data holds and never makes one. Nothing here decides what may be
// shown: that is the gates' (gates.js).

import { CAPS, SPEAKER, PERS, PERSON_FIELDS, THIRD, latest, notLater } from './schema.js';
import { placeholders, isObj } from './shape.js';

// Joins a run of spellings and marks into the Arabic and its tokens. A unit is
// { ar, afterVowel? } for a word or { punct } for a mark. A word ending in a hyphen joins the
// next word with no space; a word with afterVowel takes it when the token before it ends in
// one of the vowels; a mark is no token.
export function assemble(units, vowels) {
  const { ar, tokens } = join(units, vowels);
  return { ar, tokens };
}

// As assemble, with `groups`: for each token, the indices of the units it is made of.
export function join(units, vowels) {
  const vowelSet = new Set(vowels);
  let ar = '';
  const tokens = [];
  const groups = [];
  let prev = null; // the last unit: a token's text, or a mark
  units.forEach((unit, i) => {
    if (unit.punct !== undefined) {
      ar += unit.punct === ',' || unit.punct === '?' ? unit.punct : `${ar ? ' ' : ''}${unit.punct}`;
      prev = { mark: true };
      return;
    }
    const after = prev && !prev.mark && unit.afterVowel !== undefined && vowelSet.has([...prev.text].pop());
    const spelt = after ? unit.afterVowel : unit.ar;
    if (prev && !prev.mark && prev.text.endsWith('-')) {
      tokens[tokens.length - 1] += spelt;
      groups[groups.length - 1].push(i);
      ar += spelt;
      prev = { text: tokens[tokens.length - 1] };
    } else {
      ar += `${ar ? ' ' : ''}${spelt}`;
      tokens.push(spelt);
      groups.push([i]);
      prev = { text: spelt };
    }
  });
  return { ar, tokens, groups };
}

const capitalise = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);
const dropStop = (text) => text.replace(/\.$/u, '');
const wordOf = (value) => (value.includes('/') ? value : value.split(/[.:]/)[0]);
const opensOf = (...lists) => lists.flatMap((l) => (Array.isArray(l) ? l : []));

class CapReached extends Error {}

// The value at a path ("q.person") in a set of chosen fillers, or undefined if there is none.
function valueAt(chosen, path) {
  const [first, ...rest] = path.split('.');
  let cand = chosen.get(first);
  if (!cand) return undefined;
  for (const seg of rest) {
    if (!cand.s || !cand.s.slots.has(seg)) return undefined;
    cand = cand.s.slots.get(seg);
  }
  return cand.value;
}

function ruleHolds(rule, kind, chosen, maps) {
  const a = valueAt(chosen, rule.a);
  const b = valueAt(chosen, rule.b);
  if (a === undefined || b === undefined) return false;
  if (kind === 'differ') return wordOf(a) !== wordOf(b);
  if (rule.map === undefined) return a === b;
  return maps.get(rule.map).some((p) => p[0] === b && p[1] === a);
}

// Expands every pattern not skipped. Returns { byPattern: Map id → [sentence], problems }.
// A pattern over its cap, or one whose expansion fails, is skipped whole and named; so is
// any pattern nesting it.
export function expandModel(model, { skipPatterns = new Set(), skipWords = new Set() } = {}) {
  const words = new Map(model.words.filter((w) => isObj(w) && !skipWords.has(w.id)).map((w) => [w.id, w]));
  const patterns = new Map(model.patterns.filter((p) => isObj(p) && !skipPatterns.has(p.id)).map((p) => [p.id, p]));
  // A form with a person ending stands for the person holding that ending (CON-44).
  const personByPers = new Map([...words.values()].filter((w) => w.pers !== undefined).map((w) => [w.pers, w]));
  const personOf = (word, key) => (word.pers !== undefined ? word : PERS.has(key) ? personByPers.get(key) : undefined);
  // From format 2 an ending gives its person's who-note; a format-1 model typed it into its
  // English, so it reads as it did.
  const endingWho = (word, key) => (model.format >= 2 && word.pers === undefined ? personOf(word, key)?.en.who : undefined);
  const byPattern = new Map();
  const failed = new Set();
  const problems = [];
  let total = 0;

  const expandPattern = (id) => {
    if (byPattern.has(id)) return byPattern.get(id);
    if (failed.has(id) || !patterns.has(id)) return null;
    const p = patterns.get(id);
    try {
      for (const inner of p.slots.flatMap((s) => s.fill.filter((e) => e.pattern !== undefined).map((e) => e.pattern))) {
        if (expandPattern(inner) === null) throw new Error(`it nests "${inner}", which makes nothing here`);
      }
      const list = expandOne(p);
      if (total + list.length > CAPS.allSentences) throw new CapReached(`all patterns together would pass ${CAPS.allSentences} sentences`);
      total += list.length;
      byPattern.set(id, list);
      return list;
    } catch (err) {
      failed.add(id);
      problems.push(`Pattern "${id}" is skipped: ${err instanceof CapReached || err instanceof Error ? err.message : 'it could not be expanded'}.`);
      return null;
    }
  };

  const expandOne = (p) => {
    const slots = new Map(p.slots.map((s) => [s.id, s]));
    const maps = new Map((p.maps ?? []).map((m) => [m.id, m.pairs]));
    const out = [];
    for (const shape of p.shapes) {
      if (shape.withdrawn !== undefined) continue;
      const slotIds = [...new Set(shape.parts.filter((part) => part.slot !== undefined).map((part) => part.slot))];
      const order = [];
      const place = (sid) => {
        if (order.includes(sid)) return;
        const agree = slots.get(sid).agree;
        if (agree && slotIds.includes(agree.with)) place(agree.with);
        order.push(sid);
      };
      slotIds.forEach(place);
      if (slotIds.some((sid) => slots.get(sid).agree && !slotIds.includes(slots.get(sid).agree.with))) continue;
      const inShape = (path) => slotIds.includes(path.split('.')[0]);
      const rules = [
        ...(p.match ?? []).map((r) => ({ r, kind: 'match' })),
        ...(p.differ ?? []).map((r) => ({ r, kind: 'differ' })),
      ].filter(({ r }) => inShape(r.a) && inShape(r.b));
      const chosen = new Map();
      const step = (i) => {
        if (i === order.length) {
          out.push(build(p, shape, slotIds, chosen));
          if (out.length > CAPS.patternSentences) throw new CapReached(`it makes more than ${CAPS.patternSentences} sentences`);
          return;
        }
        const sid = order[i];
        for (const cand of candidates(slots.get(sid), chosen)) {
          chosen.set(sid, cand);
          const ready = rules.filter(({ r }) => [r.a, r.b].some((x) => x.split('.')[0] === sid)
            && [r.a, r.b].every((x) => chosen.has(x.split('.')[0])));
          if (ready.every(({ r, kind }) => ruleHolds(r, kind, chosen, maps))) step(i + 1);
          chosen.delete(sid);
        }
      };
      step(0);
    }
    return out;
  };

  // The fillers a slot offers, given what is chosen so far: one per value, the earliest
  // entry that admits it (by lesson, then in file order).
  const candidates = (slot, chosen) => {
    const entries = slot.fill
      .map((entry, i) => ({ entry, i }))
      .filter(({ entry }) => entry.withdrawn === undefined)
      .sort((x, y) => (x.entry.lesson < y.entry.lesson ? -1 : x.entry.lesson > y.entry.lesson ? 1 : x.i - y.i))
      .map(({ entry }) => entry);
    const seen = new Set();
    const out = [];
    const add = (cand) => { if (!seen.has(cand.value)) { seen.add(cand.value); out.push(cand); } };
    for (const entry of entries) {
      if (entry.pattern !== undefined) {
        for (const s of byPattern.get(entry.pattern)) {
          const passes = (entry.where ?? []).every((w) => {
            const v = valueAt(new Map([['x', { value: s.key, s }]]), `x.${w.slot}`);
            return v !== undefined && w.in.includes(v);
          });
          if (passes) add({ value: s.key, s, entry });
        }
        continue;
      }
      const [wid, fixedKey] = entry.ref.split('.');
      const word = words.get(wid);
      let key = fixedKey;
      if (key === undefined) {
        if (slot.agree) {
          const target = chosen.get(slot.agree.with);
          if (!target || !target.word) continue;
          key = slot.agree.by === 'agr' ? (target.entry.as ?? target.word.agr) : target.word.pers;
          if (key === undefined) continue;
        } else key = slot.form ?? 'base';
      }
      if (!Object.hasOwn(word.forms, key)) continue;
      const form = word.forms[key];
      if (!notLater(form.lesson, entry.lesson)) continue;
      const value = fixedKey !== undefined ? entry.ref : entry.as !== undefined ? `${wid}:${entry.as}` : wid;
      add({ value, word, key, form, entry });
    }
    return out;
  };

  const wordUnit = (word, key, from) => {
    const form = word.forms[key];
    const unit = { word: word.id, key, ar: form.ar, from, alts: [] };
    if (form.afterVowel !== undefined) unit.afterVowel = form.afterVowel;
    return unit;
  };

  const build = (p, shape, slotIds, chosen) => {
    const units = [];
    const who = [];
    const lessons = [p.lesson, shape.lesson];
    const opens = [shape.open];
    let undated = shape.shown === null;
    // The dated things it rests on, by place: "<pattern>:s:<shape>" and
    // "<pattern>:e:<slot>:<entry index>" (entries are only ever appended, so an index holds).
    const rests = [`${p.id}:s:${shape.id}`];
    const patternsIn = [p.id];
    const carries = [];
    const ctx = new Map();
    const addWho = (text) => { if (text !== undefined && !who.includes(text)) who.push(text); };
    for (const part of shape.parts) {
      if (part.punct !== undefined) { units.push({ punct: part.punct }); continue; }
      if (part.word !== undefined) {
        const word = words.get(part.word);
        const key = part.form ?? 'base';
        const unit = wordUnit(word, key, null);
        unit.alts = (part.alt ?? []).map((alt) => {
          const aw = words.get(alt.word);
          const af = aw.forms[alt.form ?? 'base'];
          const a = { word: aw.id, key: alt.form ?? 'base', ar: af.ar, lesson: latest([alt.lesson, af.lesson]), shown: alt.shown, by: alt.by,
            opens: opensOf(alt.open, aw.open, af.open) };
          if (af.afterVowel !== undefined) a.afterVowel = af.afterVowel;
          if (alt.withdrawn !== undefined) a.withdrawn = alt.withdrawn;
          return a;
        });
        units.push(unit);
        lessons.push(word.lesson, word.forms[key].lesson);
        opens.push(word.open, word.forms[key].open);
        addWho(word.en.who);
        addWho(endingWho(word, key));
        continue;
      }
      const cand = chosen.get(part.slot);
      ctx.set(part.slot, cand);
      if (cand.s) {
        units.push(...cand.s.units);
        cand.s.who.forEach(addWho);
        lessons.push(cand.s.lesson);
        opens.push([...cand.s.opens]);
        undated ||= cand.s.undated;
        for (const pid of cand.s.patterns) if (!patternsIn.includes(pid)) patternsIn.push(pid);
        for (const k of [cand.s.key, ...cand.s.carries]) if (!carries.includes(k)) carries.push(k);
      } else {
        units.push(wordUnit(cand.word, cand.key, { pattern: p.id, slot: part.slot }));
        lessons.push(cand.word.lesson, cand.form.lesson);
        opens.push(cand.word.open, cand.form.open);
        addWho(cand.entry.as !== undefined ? SPEAKER.get(cand.entry.as) : cand.word.en.who);
        addWho(endingWho(cand.word, cand.key));
      }
      lessons.push(cand.entry.lesson);
      opens.push(cand.entry.open);
      rests.push(`${p.id}:e:${part.slot}:${p.slots.find((x) => x.id === part.slot).fill.indexOf(cand.entry)}`);
      if (cand.s) for (const r of cand.s.rests) if (!rests.includes(r)) rests.push(r);
      undated ||= cand.entry.shown === null;
    }
    const key = `${p.id}/${shape.id}(${slotIds.map((sid) => `${sid}=${chosen.get(sid).value}`).join(',')})`;
    const tpl = {};
    for (const [t, text] of Object.entries(shape.en)) tpl[t] = render(text, ctx);
    const { ar, tokens } = assemble(units, model.vowels);
    const lesson = latest(lessons);
    return {
      key, pattern: p.id, shape: shape.id, ar, tokens, units,
      en: capitalise(tpl.say), tpl, who, patterns: patternsIn, carries, lesson, widens: lesson > p.lesson,
      undated, opens: new Set(opensOf(...opens)), rests,
      slots: new Map(slotIds.map((sid) => [sid, { value: chosen.get(sid).value, s: chosen.get(sid).s }])),
      values: new Map(slotIds.map((sid) => [sid, chosen.get(sid).value])),
      nested: new Map(slotIds.filter((sid) => chosen.get(sid).s).map((sid) => [sid, chosen.get(sid).s])),
    };
  };

  const render = (text, ctx) => {
    let out = text;
    for (const m of placeholders(text)) {
      const cand = ctx.get(m.slot);
      let value;
      if (cand.s) value = m.field === undefined && m.choice === undefined && Object.hasOwn(cand.s.tpl, m.template ?? 'say') ? cand.s.tpl[m.template ?? 'say'] : undefined;
      else if (m.choice !== undefined || PERSON_FIELDS.has(m.field)) {
        const person = personOf(cand.word, cand.key);
        if (person && m.choice !== undefined) value = THIRD.has(person.pers) ? m.choice[0] : m.choice[1];
        else if (person) value = Object.hasOwn(person.en, m.field) ? person.en[m.field] : undefined;
      } else value = Object.hasOwn(cand.word.en, m.field ?? 'base') ? cand.word.en[m.field ?? 'base'] : undefined;
      if (typeof value !== 'string') throw new Error(`its English asks ${m.text}, which the data does not hold`);
      if (cand.s) value = dropStop(value);
      out = out.replace(m.text, () => (m.cap ? capitalise(value) : value));
    }
    return out;
  };

  for (const id of patterns.keys()) expandPattern(id);
  // byPattern in the model's order, whatever order nesting expanded them in.
  const ordered = new Map(model.patterns.filter((p) => isObj(p) && byPattern.has(p.id)).map((p) => [p.id, byPattern.get(p.id)]));
  return { byPattern: ordered, problems };
}
