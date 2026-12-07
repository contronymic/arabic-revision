// Checks the real, published lesson files against the content rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLessons } from './lesson-rules.js';
import { flatten } from '../js/lessons.js';
import { readJson } from './helpers.js';

const index = readJson('lessons/index.json');
const lessons = index.lessons.map(l => readJson('lessons/' + l.file));

test('every published lesson passes every check', () => assert.deepEqual(validateLessons(lessons), []));
test('the index ids match the files', () => assert.deepEqual(lessons.map(l => l.id), index.lessons.map(l => l.id)));
test('lesson 1 has its 76 checked phrases', () => assert.equal(flatten([lessons[0]]).phrases.length, 76));
test('lesson 2 has its 205 checked phrases', () => assert.equal(flatten([lessons[1]]).phrases.length, 205));
test('lesson 3 has its 41 checked phrases', () => assert.equal(flatten([lessons[2]]).phrases.length, 41));
test('lesson 4 has its 58 checked phrases', () => assert.equal(flatten([lessons[3]]).phrases.length, 58));
