// The answers (exercises spec §7.1, §7.4): the shape each stored mark must have to be used
// (SR13), in either format, and the one change the exercises make to a record kept (§8.3).
// Nothing typed is ever part of a record or an entry (R17, R22; SR15).

export const ID = /^[a-z0-9-]+$/;
const IDENTITY = /^[a-z0-9\-./(),=:]+$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const KINDS = new Set(['build', 'understand']);
const MARKS_1 = new Set(['right', 'notyet', 'differently']);
const MARKS_2 = new Set(['right', 'notyet']);
const ACTIVITIES = new Set(['builder', 'quiz']);
const FIELDS_1 = new Set(['k', 'p', 's', 't', 'd', 'm', 'r', 'f', 'g']);
const FIELDS_2 = new Set(['k', 'p', 'w', 't', 'd', 'm', 'r', 'f', 'g']);

export const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const isId = (v) => typeof v === 'string' && ID.test(v);

// A real day of the calendar, written YYYY-MM-DD.
export function isDay(v) {
  const m = typeof v === 'string' ? DATE.exec(v) : null;
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

// A sentence's identity, as the engine writes it (content-model §6.6).
export const isIdentity = (v) => typeof v === 'string' && v.length <= 1000 && IDENTITY.test(v);

// One building or understanding answer, with every field §7.1 names for its case and no
// more, its fields agreeing with each other by the rule of the format it was made in: a
// record holding `w` was made in format 2, one holding `s` in format 1, never both.
export function isRecord(r) {
  if (!isPlainObject(r)) return false;
  const two = Object.hasOwn(r, 'w');
  if (Object.keys(r).some((k) => !(two ? FIELDS_2 : FIELDS_1).has(k))) return false;
  if (!isIdentity(r.k) || !Array.isArray(r.p) || r.p.length === 0 || !r.p.every(isId)) return false;
  if (!KINDS.has(r.t) || !isDay(r.d) || typeof r.r !== 'boolean') return false;
  if (r.r && r.m !== 'notyet') return false;
  if ((r.t === 'understand' && r.r) !== Object.hasOwn(r, 'g')) return false;
  if (Object.hasOwn(r, 'g') && typeof r.g !== 'boolean') return false;
  if (Object.hasOwn(r, 'f') && (typeof r.f !== 'boolean' || r.t !== 'build')) return false;
  if (two) {
    if (!ACTIVITIES.has(r.w) || !MARKS_2.has(r.m)) return false;
    if (r.t === 'understand' && r.w !== 'quiz') return false;
    if (r.t === 'build' && (r.m === 'right') !== (r.r === false && r.f === true)) return false;
    return true;
  }
  if (!isId(r.s) || !MARKS_1.has(r.m)) return false;
  if (r.m === 'differently' && r.t !== 'build') return false;
  if (Object.hasOwn(r, 'f') && r.s === 'mixed') return false;
  return true;
}

// A building record kept at "Yes" or "No", completed by the first Check (§8.3; R12): `f` is
// its result, and after "Yes" a right first Check makes the mark right.
export function withFirstCheck(rec, f) {
  return { ...rec, ...(rec.r === false && f ? { m: 'right' } : {}), f };
}
