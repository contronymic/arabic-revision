// R6 and R21 (exercises spec §10): the date tests, and the answer begun at 23:59 and made at
// 00:01, run again under two time zones far from UTC, one east and one west. In the east one a
// day counted in UTC would be wrong for that answer, which this test shows first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const ZONES = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'];   // UTC+14 and UTC-11

// The child runs as a test run of its own: the runner's NODE_TEST_CONTEXT is left out.
const run = (tz, args) => {
  const env = { ...process.env, TZ: tz };
  delete env.NODE_TEST_CONTEXT;
  return execFileSync(process.execPath, args, { env, encoding: 'utf8' });
};

test('R6: in the eastern zone, a day counted in UTC would differ from the phone\'s for an answer at 00:01', () => {
  const utcDay = run(ZONES[0], ['-e', 'process.stdout.write(new Date(2026, 10, 29, 0, 1).toISOString().slice(0, 10))']);
  assert.equal(utcDay, '2026-11-28');
});

for (const tz of ZONES) {
  test(`R6, R21: the date tests and the 23:59 answer pass under ${tz}`, () => {
    const out = run(tz, ['--test', '--test-reporter=tap', '--test-name-pattern=localDay|addDays|R6', here('./dates.test.js'), here('./app.test.js')]);
    assert.match(out, /# fail 0/);
    assert.match(out, /# pass 3/);
  });
}
