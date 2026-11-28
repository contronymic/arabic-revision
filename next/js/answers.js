// The answers and the said-differently list (exercises spec §7.1 to §7.3): the shape each
// stored mark must have to be used (SR13), and the small changes the exercises make to them.
// Nothing typed is ever part of a record or an entry (R17, R22; SR15).

export const ID = /^[a-z0-9-]+$/;
const IDENTITY = /^[a-z0-9\-./(),=:]+$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const KINDS = new Set(['build', 'understand']);
const MARKS = new Set(['right', 'notyet', 'differently']);
const RECORD_FIELDS = new Set(['k', 'p', 's', 't', 'd', 'm', 'r', 'f', 'g']);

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
// more, its fields agreeing with each other.
export function isRecord(r) {
  if (!isPlainObject(r) || Object.keys(r).some((k) => !RECORD_FIELDS.has(k))) return false;
  if (!isIdentity(r.k) || !Array.isArray(r.p) || r.p.length === 0 || !r.p.every(isId)) return false;
  if (!isId(r.s) || !KINDS.has(r.t) || !isDay(r.d) || !MARKS.has(r.m) || typeof r.r !== 'boolean') return false;
  if (r.m === 'differently' && r.t !== 'build') return false;
  if (r.r && r.m !== 'notyet') return false;
  if ((r.t === 'understand' && r.r) !== Object.hasOwn(r, 'g')) return false;
  if (Object.hasOwn(r, 'g') && typeof r.g !== 'boolean') return false;
  if (Object.hasOwn(r, 'f') && (typeof r.f !== 'boolean' || r.t !== 'build' || r.s === 'mixed')) return false;
  return true;
}

// One said-differently entry: an identity and the day it was last so marked (R20).
export function isDifferently(e) {
  return isPlainObject(e) && Object.keys(e).length === 2 && isIdentity(e.k) && isDay(e.d);
}
