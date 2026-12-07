// The shape check (content-model §7.1; SR2, SR4, SR7). One module for the phone and for Node.
// On the phone (strict: false) it is lenient only where that is safe: a lesson of the wrong
// shape is skipped whole, a word or a pattern at fault is skipped whole with everything that
// rests on it, and the model fails whole if its own frame, the reserve or the met list is
// wrong. In Node (strict: true) any problem at all refuses the model.
// Every lookup by id goes through a Map, so no id can reach an object's prototype (SR4).

import {
  FORMAT, ID, LESSON, LESSON_FILE, DATE, IDENTITY, FORM_KEYS, AGR, PERS, EN_FIELDS, PERSON_FIELDS,
  STATES, PUNCT, BY, TEMPLATES, AS, CAPS,
} from './schema.js';

// The check skips an entry that is not an object; whatever reads the lists after it leaves
// such an entry out by this same test (the security review's F76).
export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= CAPS.stringLength;
const isId = (v) => typeof v === 'string' && ID.test(v);
const isLesson = (v) => typeof v === 'string' && LESSON.test(v);
const isDate = (v) => typeof v === 'string' && DATE.test(v);
const isIdentity = (v) => typeof v === 'string' && v.length <= CAPS.stringLength && IDENTITY.test(v);
const name = (v) => (typeof v === 'string' ? `"${v.slice(0, 60)}"` : 'one with no id');

// Problems with an object's keys: required ones missing, and any not allowed.
function keyProblems(obj, required, optional, where) {
  if (!isObj(obj)) return [`${where} is not in the expected shape.`];
  const allowed = new Set([...required, ...optional]);
  const out = [];
  for (const k of required) if (!Object.hasOwn(obj, k)) out.push(`${where} has no "${k}".`);
  for (const k of Object.keys(obj)) if (!allowed.has(k)) out.push(`${where} has a key the model does not know, "${k.slice(0, 40)}".`);
  return out;
}

function openProblems(open, register, where) {
  if (open === undefined) return [];
  if (!Array.isArray(open) || open.length === 0 || !open.every(Number.isInteger)) return [`${where}: its "open" is not a list of question numbers.`];
  return open.filter((n) => !register.has(n)).map((n) => `${where}: its "open" names question ${n}, which the register does not hold.`);
}

// The common fields of a filler entry, a shape and an alternative (content-model §6.3).
function datedProblems(item, register, where) {
  const out = [];
  if (!isLesson(item.lesson)) out.push(`${where} has no lesson, or one written wrong.`);
  if (!Object.hasOwn(item, 'shown') || !(item.shown === null || isDate(item.shown))) out.push(`${where} has no "shown" date (a date or null).`);
  if (item.withdrawn !== undefined && !isDate(item.withdrawn)) out.push(`${where} has a "withdrawn" that is not a date.`);
  out.push(...openProblems(item.open, register, where));
  return out;
}

// --- the index and lesson files ---------------------------------------------------------

export function checkIndex(index) {
  const problems = [];
  if (!isObj(index) || !Array.isArray(index.lessons)) return { files: [], problems: ['Could not read the list of lessons.'] };
  const files = [];
  for (const entry of index.lessons) {
    const label = isObj(entry) && typeof entry.id === 'string' ? entry.id.slice(0, 40) : 'a lesson';
    if (!isObj(entry) || !isLesson(entry.id) || typeof entry.file !== 'string' || !LESSON_FILE.test(entry.file)) {
      problems.push(`The list of lessons has a bad entry for ${label}; nothing was fetched for it.`);
    } else files.push({ id: entry.id, file: entry.file });
  }
  return { files, problems };
}

const SOURCE_KINDS = [['slide', (v) => Number.isInteger(v) && v > 0], ['classNote', (v) => v === true], ['builder', (v) => v === true]];

function sourceOk(source) {
  if (!isObj(source)) return false;
  const keys = Object.keys(source);
  if (keys.length !== 1) return false;
  const kind = SOURCE_KINDS.find(([k]) => k === keys[0]);
  return Boolean(kind) && kind[1](source[keys[0]]);
}

// The texts named that are over the cap on a string (content-model §8.4), on the phone as at
// publish (the security review's F78).
function tooLong(obj, fields, where) {
  return fields.filter((k) => typeof obj[k] === 'string' && obj[k].length > CAPS.stringLength).map((k) => `${where}: its ${k} is over ${CAPS.stringLength} characters.`);
}

// Problems with one lesson file. Lenient: v1's shape, the added fields well formed where
// present, and no text over the cap. Strict: closed keys at every level, and every form with
// its source.
export function checkLesson(lesson, { strict = true } = {}) {
  const out = [];
  const where = isObj(lesson) && typeof lesson.id === 'string' ? lesson.id.slice(0, 40) : 'A lesson';
  if (!isObj(lesson) || typeof lesson.id !== 'string' || typeof lesson.title !== 'string'
    || !(lesson.summary === undefined || typeof lesson.summary === 'string')
    || !Array.isArray(lesson.sets) || lesson.sets.length === 0) return [`${where} is not in the expected shape.`];
  out.push(...tooLong(lesson, ['id', 'title', 'summary'], where));
  if (strict) {
    out.push(...keyProblems(lesson, ['id', 'title', 'sets'], ['summary'], where));
    if (!isLesson(lesson.id)) out.push(`${where}: the lesson id should look like lesson-01.`);
  }
  for (const set of lesson.sets) {
    if (!isObj(set) || typeof set.id !== 'string' || !Array.isArray(set.forms) || set.forms.length === 0
      || !(set.reply === undefined || typeof set.reply === 'string') || !(set.note === undefined || typeof set.note === 'string')) {
      out.push(`${where}: a set is not in the expected shape.`);
      continue;
    }
    out.push(...tooLong(set, ['id', 'reply', 'note'], `${where}, set ${name(set.id)}`));
    if (strict) out.push(...keyProblems(set, ['id', 'forms'], ['reply', 'note'], `${where}, set ${name(set.id)}`));
    for (const form of set.forms) {
      const at = `${where}, form ${name(form?.id)}`;
      if (!isObj(form) || typeof form.id !== 'string' || typeof form.ar !== 'string' || typeof form.en !== 'string'
        || !(form.hint === undefined || typeof form.hint === 'string')) {
        out.push(`${at} is not in the expected shape.`);
        continue;
      }
      for (const k of ['made', 'notMade']) {
        if (form[k] !== undefined && !(strict ? isIdentity(form[k]) : typeof form[k] === 'string')) out.push(`${at}: its "${k}" is not an identity.`);
      }
      if (form.source !== undefined && !sourceOk(form.source)) out.push(`${at}: its source is not a slide, a class note or the builder's.`);
      out.push(...tooLong(form, ['id', 'ar', 'en', 'hint', 'made', 'notMade'], at));
      if (strict) {
        out.push(...keyProblems(form, ['id', 'ar', 'en', 'source'], ['hint', 'made', 'notMade'], at));
        if (form.made !== undefined && form.notMade !== undefined) out.push(`${at} has both "made" and "notMade".`);
      }
    }
  }
  return out;
}

// --- the model ----------------------------------------------------------------------------

function checkWord(w, register) {
  const where = `Word ${name(w?.id)}`;
  const out = keyProblems(w, ['id', 'lesson', 'forms', 'en'], ['agr', 'pers', 'was', 'open'], where);
  if (!isObj(w)) return out;
  if (!isId(w.id)) out.push(`${where}: the id should use a–z, 0–9 and hyphens only.`);
  if (!isLesson(w.lesson)) out.push(`${where}: its lesson is written wrong.`);
  if (!isObj(w.forms) || Object.keys(w.forms).length === 0) out.push(`${where} has no forms.`);
  else for (const [key, form] of Object.entries(w.forms)) {
    const at = `${where}, form "${key.slice(0, 20)}"`;
    if (!FORM_KEYS.has(key)) { out.push(`${at}: not a form the model knows.`); continue; }
    out.push(...keyProblems(form, ['ar', 'lesson'], ['afterVowel', 'open'], at));
    if (!isObj(form)) continue;
    if (!isText(form.ar)) out.push(`${at}: its Arabic is empty or too long.`);
    if (form.afterVowel !== undefined && !isText(form.afterVowel)) out.push(`${at}: its afterVowel is empty or too long.`);
    if (!isLesson(form.lesson)) out.push(`${at}: its lesson is written wrong.`);
    out.push(...openProblems(form.open, register, at));
  }
  if (!isObj(w.en) || !isText(w.en.base)) out.push(`${where} has no English.`);
  else for (const [field, text] of Object.entries(w.en)) {
    if (!EN_FIELDS.has(field)) out.push(`${where}: its English has a field the model does not know, "${field.slice(0, 20)}".`);
    else if (!isText(text)) out.push(`${where}: its English "${field}" is empty or too long.`);
  }
  if (w.agr !== undefined && !AGR.has(w.agr)) out.push(`${where}: its agr is not m, f or pl.`);
  if (w.pers !== undefined && !PERS.has(w.pers)) out.push(`${where}: its pers is not a person ending.`);
  if (w.was !== undefined) {
    if (!isObj(w.was)) out.push(`${where}: its "was" is not in the expected shape.`);
    else for (const [key, list] of Object.entries(w.was)) {
      if (!FORM_KEYS.has(key) || !Array.isArray(list) || !list.every(isText)) out.push(`${where}: its "was" is not a list of spellings for each form.`);
    }
  }
  out.push(...openProblems(w.open, register, where));
  return out;
}

// {slot}, {slot.field}, {slot:template}, or {slot|third|other}: the choice by he or she (CON-44).
const PLACEHOLDER = /^([a-z0-9-]+)(?:\.([a-z]+)|:([a-z]+)|\|([a-z' ]+)\|([a-z' ]+))?$/;

// The placeholders of an English template, or null if any is written wrong.
export function placeholders(template) {
  const found = [];
  const re = /\{([^{}]*)\}(\^)?/gu;
  let m;
  let rest = template;
  while ((m = re.exec(template)) !== null) {
    const p = PLACEHOLDER.exec(m[1]);
    if (!p) return null;
    found.push({ text: m[0], slot: p[1], field: p[2], template: p[3], choice: p[4] === undefined ? undefined : [p[4], p[5]], cap: m[2] === '^' });
  }
  rest = template.replace(re, '');
  return /[{}]/.test(rest) ? null : found;
}

// The references of an explanation's text: {word.key} and {phrase:id}, or null if malformed.
export function explainRefs(text) {
  const found = [];
  const re = /\{([^{}]*)\}/gu;
  let m;
  while ((m = re.exec(text)) !== null) {
    const phrase = /^phrase:([a-z0-9-]+)$/.exec(m[1]);
    const form = /^([a-z0-9-]+)\.([a-z0-9]+)$/.exec(m[1]);
    if (phrase) found.push({ text: m[0], phrase: phrase[1] });
    else if (form) found.push({ text: m[0], word: form[1], key: form[2] });
    else return null;
  }
  return /[{}]/.test(text.replace(re, '')) ? null : found;
}

const formExists = (words, ref) => {
  const [id, key, extra] = ref.split('.');
  const w = words.get(id);
  return extra === undefined && Boolean(w) && FORM_KEYS.has(key ?? 'base') && Object.hasOwn(w.forms, key ?? 'base');
};

function checkPattern(p, words, register) {
  const where = `Pattern ${name(p?.id)}`;
  const out = keyProblems(p, ['id', 'lesson', 'name', 'states', 'slots', 'shapes', 'examples', 'explain'], ['maps', 'match', 'differ'], where);
  if (!isObj(p)) return out;
  if (!isId(p.id)) out.push(`${where}: the id should use a–z, 0–9 and hyphens only.`);
  if (!isLesson(p.lesson)) out.push(`${where}: its lesson is written wrong.`);
  if (!isText(p.name)) out.push(`${where}: its name is empty or too long.`);
  if (!Array.isArray(p.states) || p.states.length === 0) out.push(`${where} has no states.`);
  else for (const st of p.states) {
    out.push(...keyProblems(st, ['is', 'on'], [], `${where}, a state`));
    if (isObj(st) && (!STATES.has(st.is) || !isDate(st.on))) out.push(`${where}: a state is not one of the four, or its date is written wrong.`);
  }

  const slots = new Map();
  if (!Array.isArray(p.slots) || p.slots.length === 0) out.push(`${where} has no slots.`);
  else for (const slot of p.slots) {
    if (isObj(slot) && isId(slot.id)) {
      if (slots.has(slot.id)) out.push(`${where}: the slot id "${slot.id}" is used twice.`);
      slots.set(slot.id, slot);
    }
  }
  for (const slot of Array.isArray(p.slots) ? p.slots : []) {
    const at = `${where}, slot ${name(slot?.id)}`;
    out.push(...keyProblems(slot, ['id', 'fill'], ['agree', 'form'], at));
    if (!isObj(slot)) continue;
    if (!isId(slot.id)) out.push(`${at}: the id should use a–z, 0–9 and hyphens only.`);
    if (slot.form !== undefined && !FORM_KEYS.has(slot.form)) out.push(`${at}: its form is not one the model knows.`);
    if (slot.agree !== undefined) {
      out.push(...keyProblems(slot.agree, ['with', 'by'], [], `${at}, its agree`));
      if (isObj(slot.agree) && (!slots.has(slot.agree.with) || slot.agree.with === slot.id || !(slot.agree.by === 'agr' || slot.agree.by === 'pers'))) out.push(`${at}: its agree names no other slot, or not agr or pers.`);
    }
    if (!Array.isArray(slot.fill) || slot.fill.length === 0) { out.push(`${at} has nothing to fill it.`); continue; }
    const kinds = new Set();
    for (const [i, entry] of slot.fill.entries()) {
      const eat = `${at}, entry ${i + 1}`;
      if (isObj(entry) && Object.hasOwn(entry, 'pattern')) {
        kinds.add('pattern');
        out.push(...keyProblems(entry, ['pattern', 'lesson', 'shown'], ['where', 'open', 'withdrawn'], eat));
        if (!isId(entry.pattern)) out.push(`${eat}: its pattern id is written wrong.`);
        if (entry.where !== undefined) {
          if (!Array.isArray(entry.where) || entry.where.length === 0) out.push(`${eat}: its "where" is not a list.`);
          else for (const w of entry.where) {
            out.push(...keyProblems(w, ['slot', 'in'], [], `${eat}, its where`));
            if (isObj(w) && (typeof w.slot !== 'string' || !w.slot.split('.').every(isId) || !Array.isArray(w.in) || w.in.length === 0 || !w.in.every(isIdentity))) out.push(`${eat}: its "where" names a slot or a value written wrong.`);
          }
        }
      } else {
        kinds.add('ref');
        out.push(...keyProblems(entry, ['ref', 'lesson', 'shown'], ['as', 'open', 'withdrawn'], eat));
        if (!isObj(entry)) continue;
        // A bare word takes its form from the slot: by agreement (any form may be asked, and
        // a missing one makes no sentence), from the slot's form key, or else its base.
        const bare = typeof entry.ref === 'string' && !entry.ref.includes('.');
        const needed = !bare ? entry.ref : slot.agree !== undefined ? null : `${entry.ref}.${slot.form ?? 'base'}`;
        if (typeof entry.ref !== 'string' || (bare && !words.has(entry.ref)) || (needed !== null && !formExists(words, needed))) out.push(`${eat}: its ref ${name(entry.ref)} names no word or form the model holds${needed && bare ? ` (it needs ${needed})` : ''}.`);
        if (entry.as !== undefined && (!AS.has(entry.as) || typeof entry.ref !== 'string' || entry.ref.includes('.'))) out.push(`${eat}: its "as" is not m or f, or is on a form.`);
      }
      if (isObj(entry)) out.push(...datedProblems(entry, register, eat));
    }
    if (kinds.size > 1) out.push(`${at} mixes words and patterns.`);
    if (kinds.has('pattern') && (slot.agree !== undefined || slot.form !== undefined)) out.push(`${at}: a slot of patterns takes no agree or form.`);
  }

  // Agreement: "as" only where a slot agrees with this one by agr; there, every word needs its
  // agr or an "as"; and no slot agrees with a slot of patterns. Each would otherwise make a
  // sentence twice or none at all, silently.
  const agreedByAgr = new Set([...slots.values()].filter((s) => isObj(s.agree) && s.agree.by === 'agr').map((s) => s.agree.with));
  for (const slot of slots.values()) {
    for (const e of Array.isArray(slot.fill) ? slot.fill : []) {
      if (!isObj(e) || typeof e.ref !== 'string') continue;
      if (e.as !== undefined && !agreedByAgr.has(slot.id)) out.push(`${where}, slot "${slot.id}": "as" on ${e.ref}, but no slot agrees with this one by agr.`);
      const w = words.get(e.ref.split('.')[0]);
      if (agreedByAgr.has(slot.id) && e.as === undefined && w && w.agr === undefined) out.push(`${where}, slot "${slot.id}": ${e.ref} has no agr and no "as", but a slot agrees with this one by agr.`);
    }
    const target = isObj(slot.agree) ? slots.get(slot.agree.with) : undefined;
    if (target && Array.isArray(target.fill) && target.fill.some((e) => isObj(e) && Object.hasOwn(e, 'pattern'))) out.push(`${where}, slot "${slot.id}": it agrees with a slot of patterns.`);
  }

  if (!Array.isArray(p.shapes) || p.shapes.length === 0) out.push(`${where} has no shapes.`);
  const shapeIds = new Set();
  for (const shape of Array.isArray(p.shapes) ? p.shapes : []) {
    const at = `${where}, shape ${name(shape?.id)}`;
    out.push(...keyProblems(shape, ['id', 'lesson', 'shown', 'parts', 'en'], ['open', 'withdrawn'], at));
    if (!isObj(shape)) continue;
    if (!isId(shape.id)) out.push(`${at}: the id should use a–z, 0–9 and hyphens only.`);
    else if (shapeIds.has(shape.id)) out.push(`${where}: the shape id "${shape.id}" is used twice.`);
    shapeIds.add(shape.id);
    out.push(...datedProblems(shape, register, at));
    const used = new Set();
    if (!Array.isArray(shape.parts) || shape.parts.length === 0) out.push(`${at} has no parts.`);
    else for (const part of shape.parts) {
      if (isObj(part) && Object.hasOwn(part, 'slot')) {
        out.push(...keyProblems(part, ['slot'], [], `${at}, a part`));
        if (!slots.has(part.slot)) out.push(`${at}: a part names no slot of the pattern.`);
        used.add(part.slot);
      } else if (isObj(part) && Object.hasOwn(part, 'punct')) {
        out.push(...keyProblems(part, ['punct'], [], `${at}, a part`));
        if (!PUNCT.has(part.punct)) out.push(`${at}: a mark is not one of , ? → …`);
      } else {
        out.push(...keyProblems(part, ['word'], ['form', 'alt'], `${at}, a part`));
        if (!isObj(part)) continue;
        if (typeof part.word !== 'string' || !formExists(words, part.form === undefined ? part.word : `${part.word}.${part.form}`)) out.push(`${at}: a part names no word or form the model holds, ${name(part.word)}.`);
        if (part.alt !== undefined) {
          if (!Array.isArray(part.alt) || part.alt.length === 0) out.push(`${at}: an "alt" is not a list.`);
          else for (const alt of part.alt) {
            const aat = `${at}, an alternative`;
            out.push(...keyProblems(alt, ['word', 'lesson', 'shown', 'by'], ['form', 'open', 'withdrawn'], aat));
            if (!isObj(alt)) continue;
            if (typeof alt.word !== 'string' || !formExists(words, alt.form === undefined ? alt.word : `${alt.word}.${alt.form}`)) out.push(`${aat} names no word or form the model holds.`);
            if (!BY.has(alt.by)) out.push(`${aat}: its "by" is not teacher or founder.`);
            out.push(...datedProblems(alt, register, aat));
          }
        }
      }
    }
    for (const sid of used) {
      const ag = slots.get(sid)?.agree;
      if (isObj(ag) && !used.has(ag.with)) out.push(`${at}: slot "${sid}" agrees with "${ag.with}", which this shape does not hold.`);
    }
    const en = shape.en;
    if (!isObj(en) || !isText(en.say)) out.push(`${at} has no "say" template.`);
    else for (const [t, text] of Object.entries(en)) {
      if (!TEMPLATES.has(t)) { out.push(`${at}: a template the model does not know, "${t.slice(0, 20)}".`); continue; }
      const marks = isText(text) ? placeholders(text) : null;
      if (marks === null) { out.push(`${at}: its "${t}" template is written wrong.`); continue; }
      for (const m of marks) {
        const slot = slots.get(m.slot);
        if (!slot || !used.has(m.slot)) out.push(`${at}: its "${t}" template names ${m.text}, which is no slot of this shape.`);
        else if (m.field !== undefined && !EN_FIELDS.has(m.field)) out.push(`${at}: its "${t}" template names a field the model does not know, ${m.text}.`);
        else if (m.template !== undefined && !TEMPLATES.has(m.template)) out.push(`${at}: its "${t}" template names a template the model does not know, ${m.text}.`);
      }
    }
  }

  const maps = new Set();
  if (p.maps !== undefined) {
    if (!Array.isArray(p.maps)) out.push(`${where}: its maps are not a list.`);
    else for (const map of p.maps) {
      out.push(...keyProblems(map, ['id', 'pairs'], [], `${where}, a map`));
      if (!isObj(map)) continue;
      if (!isId(map.id) || maps.has(map.id)) out.push(`${where}: a map id is written wrong or used twice.`);
      maps.add(map.id);
      if (!Array.isArray(map.pairs) || map.pairs.length === 0 || !map.pairs.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(isIdentity))) out.push(`${where}: map ${name(map.id)} is not a list of pairs.`);
    }
  }
  const pathOk = (path) => typeof path === 'string' && path.split('.').every(isId) && slots.has(path.split('.')[0]);
  for (const [key, optional] of [['match', ['map']], ['differ', []]]) {
    if (p[key] === undefined) continue;
    if (!Array.isArray(p[key])) { out.push(`${where}: its ${key} is not a list.`); continue; }
    for (const rule of p[key]) {
      out.push(...keyProblems(rule, ['a', 'b'], optional, `${where}, a ${key} rule`));
      if (isObj(rule) && (!pathOk(rule.a) || !pathOk(rule.b) || (rule.map !== undefined && !maps.has(rule.map)))) out.push(`${where}: a ${key} rule names a slot or a map the pattern does not hold.`);
    }
  }

  if (!Array.isArray(p.examples)) out.push(`${where}: its examples are not a list.`);
  else for (const ex of p.examples) {
    out.push(...keyProblems(ex, ['phrase', 'slide'], [], `${where}, an example`));
    if (isObj(ex) && (!isId(ex.phrase) || !Number.isInteger(ex.slide) || ex.slide < 1)) out.push(`${where}: an example's phrase or slide is written wrong.`);
  }

  const ex = p.explain;
  out.push(...keyProblems(ex, ['line'], ['more', 'slips', 'apart'], `${where}, its explanation`));
  if (isObj(ex)) {
    const texts = [];
    if (!isText(ex.line)) out.push(`${where}: its explanation has no line.`); else texts.push(ex.line);
    if (ex.more !== undefined) { if (!isText(ex.more)) out.push(`${where}: its explanation's "more" is empty.`); else texts.push(ex.more); }
    if (ex.slips !== undefined) { if (!Array.isArray(ex.slips) || !ex.slips.every(isText)) out.push(`${where}: its slips are not a list of lines.`); else texts.push(...ex.slips); }
    for (const text of texts) {
      const refs = explainRefs(text);
      if (refs === null) out.push(`${where}: its explanation holds a reference written wrong.`);
      else for (const r of refs) if (r.word !== undefined && !formExists(words, `${r.word}.${r.key}`)) out.push(`${where}: its explanation names ${r.text}, which the model does not hold.`);
    }
    if (ex.apart !== undefined) {
      out.push(...keyProblems(ex.apart, ['phrase', 'pieces'], [], `${where}, its taken-apart phrase`));
      if (isObj(ex.apart)) {
        if (!isId(ex.apart.phrase)) out.push(`${where}: its taken-apart phrase id is written wrong.`);
        if (!Array.isArray(ex.apart.pieces) || ex.apart.pieces.length === 0) out.push(`${where}: its taken-apart phrase has no pieces.`);
        else for (const piece of ex.apart.pieces) {
          out.push(...keyProblems(piece, ['ref', 'en'], [], `${where}, a piece`));
          if (isObj(piece) && (typeof piece.ref !== 'string' || !piece.ref.includes('.') || !formExists(words, piece.ref) || !isText(piece.en))) out.push(`${where}: a piece names no form the model holds, or has no English.`);
        }
      }
    }
  }
  return out;
}

// What nests what, once every pattern has passed its own check.
function nestedIds(p) {
  return p.slots.flatMap((s) => s.fill.filter((e) => Object.hasOwn(e, 'pattern')).map((e) => e.pattern));
}

export function checkModel(model, { strict = true } = {}) {
  const problems = [];
  const skipWords = new Set();
  const skipPatterns = new Set();
  let frameOk = true;
  const fail = (msg) => { frameOk = false; problems.push(msg); };
  const result = () => ({ ok: strict ? problems.length === 0 : frameOk, problems, skipWords, skipPatterns });

  if (!isObj(model)) { fail('The patterns file is not in the expected shape.'); return result(); }
  for (const p of keyProblems(model, ['format', 'vowels', 'questions', 'words', 'patterns', 'reserve', 'reserveReturned', 'met'], [], 'The patterns file')) fail(p);
  if (!Number.isInteger(model.format) || model.format < 1) fail('The patterns file has no format number.');
  else if (model.format > FORMAT) fail(`The patterns file is in a newer format (${model.format}) than this version knows (${FORMAT}).`);
  if (!Array.isArray(model.vowels) || model.vowels.length === 0 || !model.vowels.every((v) => typeof v === 'string' && [...v].length === 1)) fail('The vowels are not a list of single letters.');

  const register = new Map();
  if (!Array.isArray(model.questions)) fail('The questions are not a list.');
  else for (const q of model.questions) {
    const qp = keyProblems(q, ['n', 'open'], ['text'], 'A question');
    if (qp.length || !Number.isInteger(q.n) || q.n < 1 || typeof q.open !== 'boolean' || (q.text !== undefined && !isText(q.text)) || register.has(q.n)) fail(`A question is not in the expected shape${isObj(q) && Number.isInteger(q.n) ? ` (${q.n})` : ''}.`);
    else register.set(q.n, q.open);
  }
  if (!Array.isArray(model.reserve)) fail('The reserve cannot be read.');
  else for (const r of model.reserve) {
    if (keyProblems(r, ['id', 'lesson', 'on'], [], 'A reserve entry').length || !isIdentity(r.id) || !isLesson(r.lesson) || !isDate(r.on)) fail('The reserve cannot be read: an entry is not in the expected shape.');
  }
  if (!(model.reserveReturned === null || isDate(model.reserveReturned))) fail('The reserve cannot be read: its return date is written wrong.');
  if (!Array.isArray(model.met)) fail('The met list is not a list.');
  else for (const m of model.met) {
    if (keyProblems(m, ['id', 'where'], [], 'A met entry').length || !isIdentity(m.id) || !isText(m.where)) fail('The met list has an entry not in the expected shape.');
  }
  if (!Array.isArray(model.words) || !Array.isArray(model.patterns)) { fail('The words or the patterns are not a list.'); return result(); }

  const words = new Map();
  const seenWords = new Set();
  for (const w of model.words) {
    const wp = checkWord(w, register);
    const id = isObj(w) && typeof w.id === 'string' ? w.id : undefined;
    if (id !== undefined && seenWords.has(id)) fail(`Two words have the id "${id.slice(0, 40)}".`);
    if (id !== undefined) seenWords.add(id);
    if (wp.length) { problems.push(...wp); skipWords.add(id ?? `(word ${seenWords.size})`); } else words.set(id, w);
  }
  for (const id of skipWords) words.delete(id);
  // Each person ending is held by one person at most, so a form in it stands for one person (CON-44).
  const personByPers = new Map();
  for (const [id, w] of words) {
    if (w.pers === undefined) continue;
    if (personByPers.has(w.pers)) {
      problems.push(`Word "${id}": its pers "${w.pers}" is held by word "${personByPers.get(w.pers).id}" already.`);
      skipWords.add(id);
      words.delete(id);
    } else personByPers.set(w.pers, w);
  }

  const patterns = new Map();
  const seenPatterns = new Set();
  for (const p of model.patterns) {
    const pp = checkPattern(p, words, register);
    const id = isObj(p) && typeof p.id === 'string' ? p.id : `(pattern ${seenPatterns.size + 1})`;
    if (seenPatterns.has(id)) fail(`Two patterns have the id "${id.slice(0, 40)}".`);
    seenPatterns.add(id);
    if (pp.length) { problems.push(...pp); skipPatterns.add(id); } else patterns.set(id, p);
  }

  // Nesting: a dangling or skipped pattern skips what nests it; a loop skips every pattern in it.
  const state = new Map();
  const depth = new Map();
  const visit = (id, trail) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'open') {
      for (const t of trail.slice(trail.indexOf(id))) if (!skipPatterns.has(t)) { skipPatterns.add(t); problems.push(`Pattern "${t}" is in a nesting loop.`); }
      return;
    }
    state.set(id, 'open');
    const p = patterns.get(id);
    let d = 0;
    for (const inner of nestedIds(p)) {
      if (!patterns.has(inner)) { if (!skipPatterns.has(id)) problems.push(`Pattern "${id}" nests "${inner.slice(0, 40)}", which is missing or skipped.`); skipPatterns.add(id); continue; }
      visit(inner, [...trail, id]);
      d = Math.max(d, 1 + (depth.get(inner) ?? 0));
    }
    depth.set(id, d);
    state.set(id, 'done');
  };
  for (const id of patterns.keys()) visit(id, []);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, p] of patterns) {
      if (skipPatterns.has(id)) continue;
      const bad = nestedIds(p).find((inner) => skipPatterns.has(inner));
      if (bad) { skipPatterns.add(id); problems.push(`Pattern "${id}" nests "${bad}", which is skipped.`); changed = true; }
      else if ((depth.get(id) ?? 0) > CAPS.depth) { skipPatterns.add(id); problems.push(`Pattern "${id}" nests deeper than ${CAPS.depth}.`); changed = true; }
    }
  }

  // Templates against what fills each slot: every word a {slot.field} reaches has that field.
  // Whether a nested sentence has the template a {slot:template} asks depends on which of its
  // sentences the where and the rules let in, so expansion checks that, sentence by sentence.
  for (const [id, p] of patterns) {
    if (skipPatterns.has(id)) continue;
    const slotById = new Map(p.slots.map((s) => [s.id, s]));
    const before = problems.length;
    for (const shape of p.shapes) for (const [t, text] of Object.entries(shape.en)) for (const m of placeholders(text)) {
      const slot = slotById.get(m.slot);
      const nested = slot.fill.some((e) => Object.hasOwn(e, 'pattern'));
      if (nested && (m.field !== undefined || m.choice !== undefined)) problems.push(`Pattern "${id}", shape "${shape.id}": ${m.text} asks a field of a nested sentence.`);
      if (!nested && m.template !== undefined) problems.push(`Pattern "${id}", shape "${shape.id}": ${m.text} asks a template of a word.`);
      if (!nested) for (const e of slot.fill) {
        const [wid, fixedKey] = e.ref.split('.');
        const w = words.get(wid);
        if (m.choice !== undefined || PERSON_FIELDS.has(m.field)) {
          // It asks for a person: the word itself, or the person its form's ending stands for.
          // A form taken by agreement with a person's ending is that person's, and expansion
          // checks it, sentence by sentence.
          if (w.pers === undefined && fixedKey === undefined && slot.agree?.by === 'pers') continue;
          const key = fixedKey ?? slot.form ?? 'base';
          const person = w.pers !== undefined ? w : (PERS.has(key) ? personByPers.get(key) : undefined);
          if (!person) problems.push(`Pattern "${id}", shape "${shape.id}", template "${t}": word "${w.id}" in form "${key}" stands for no person, which ${m.text} asks.`);
          else if (m.field !== undefined && !Object.hasOwn(person.en, m.field)) problems.push(`Pattern "${id}", shape "${shape.id}", template "${t}": person "${person.id}" has no English "${m.field}".`);
        } else if (!Object.hasOwn(w.en, m.field ?? 'base')) problems.push(`Pattern "${id}", shape "${shape.id}", template "${t}": word "${w.id}" has no English "${m.field}".`);
      }
    }
    if (problems.length > before) skipPatterns.add(id);
  }
  changed = true;
  while (changed) {
    changed = false;
    for (const [id, p] of patterns) {
      if (skipPatterns.has(id)) continue;
      const bad = nestedIds(p).find((inner) => skipPatterns.has(inner));
      if (bad) { skipPatterns.add(id); problems.push(`Pattern "${id}" nests "${bad}", which is skipped.`); changed = true; }
    }
  }
  return result();
}
