// The gates (content-model §7.5; SR6): what a built sentence must pass to be shown, at the
// founder's setting or the class's. Every rule fails towards showing less: an unknown setting
// is the class's, a question not in the register counts as open.

import { join } from './sentences.js';
import { isObj } from './shape.js';

export const settingOf = (gate) => (gate === 'founder' ? 'founder' : 'class');

const ALLOWED = new Map([
  ['founder', new Set(['founder-checked', 'teacher-seen'])],
  ['class', new Set(['teacher-seen'])],
]);

// The reserve in force: every entry, but those some phrase declares as made, and nothing
// once the reserve has returned to practice (content-model §6.7).
export function reserveInForce(model, lessons) {
  if (model.reserveReturned !== null) return new Set();
  const made = new Set(lessons.flatMap((l) => l.sets.flatMap((s) => s.forms.map((f) => f.made).filter((m) => typeof m === 'string'))));
  return new Set(model.reserve.map((r) => r.id).filter((id) => !made.has(id)));
}

export function gateContext(model, lessons, gate) {
  return {
    setting: settingOf(gate),
    states: new Map(model.patterns.filter(isObj).map((p) => [p.id, Array.isArray(p.states) && p.states.length ? p.states[p.states.length - 1]?.is : undefined])),
    register: new Map(model.questions.map((q) => [q.n, q.open])),
    reserve: reserveInForce(model, lessons),
    vowels: model.vowels,
  };
}

export const isOpen = (ctx, n) => ctx.register.get(n) !== false;
export const patternShown = (ctx, pid) => ALLOWED.get(ctx.setting).has(ctx.states.get(pid));

// Why a sentence is held back, or null if it may be shown. Gates 6 (the caps) and 7 (a
// withdrawn shape or entry) are kept at expansion, which makes no such sentence.
export function heldBy(s, ctx) {
  if (!s.patterns.every((pid) => patternShown(ctx, pid))) return 'state';
  if (ctx.setting === 'class' && s.undated) return 'dates';
  if ([...s.opens].some((n) => isOpen(ctx, n))) return 'open';
  if (ctx.reserve.has(s.key)) return 'reserved';
  if (s.carries.some((k) => ctx.reserve.has(k))) return 'carrier';
  return null;
}

export const passes = (s, ctx) => heldBy(s, ctx) === null;

export const altShown = (alt, ctx) => alt.withdrawn === undefined
  && (ctx.setting === 'founder' || alt.shown !== null)
  && !alt.opens.some((n) => isOpen(ctx, n));

// Every accepted way of a sentence at a setting, the main one first: each combination of the
// alternatives that pass, nested ones included. Each way is { ar, tokens, groups, units }.
export function waysFor(s, ctx) {
  const options = s.units.map((u) => (u.punct !== undefined ? [u] : [u, ...u.alts.filter((a) => altShown(a, ctx))]));
  const ways = [];
  const pick = (i, chosen) => {
    if (i === options.length) {
      const { ar, tokens, groups } = join(chosen, ctx.vowels);
      ways.push({ ar, tokens, groups, units: chosen.slice() });
      return;
    }
    for (const option of options[i]) { chosen.push(option); pick(i + 1, chosen); chosen.pop(); }
  };
  pick(0, []);
  return ways;
}
