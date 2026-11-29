// node --test spikes/lib/schedule.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { planClip, beatsBetween } from './schedule.js';

test('終わっているクリップは予約しない', () => {
  assert.equal(planClip({ startSec: 0, durSec: 2 }, 2, 10), null);
  assert.equal(planClip({ startSec: -1, durSec: 0.5 }, 0, 10), null);
});
test('これから始まるクリップ', () => {
  assert.deepEqual(planClip({ startSec: 1, durSec: 2 }, 0.25, 10), { when: 10.75, offset: 0 });
});
test('途中から鳴るクリップ', () => {
  assert.deepEqual(planClip({ startSec: 1, durSec: 2 }, 1.5, 10), { when: 10, offset: 0.5 });
});
test('負の startSec（M-02）', () => {
  assert.deepEqual(planClip({ startSec: -0.3, durSec: 2 }, 0, 10), { when: 10, offset: 0.3 });
});
test('拍の時刻と小節頭（T-05 相当）', () => {
  const b = beatsBetween(120, 4, 0, 4.0);
  assert.deepEqual(b.map((x) => x.sec), [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
  assert.deepEqual(b.filter((x) => x.accent).map((x) => x.sec), [0, 2]);
  assert.deepEqual(beatsBetween(120, 4, 0.5, 1.2).map((x) => x.k), [1, 2]);
});
