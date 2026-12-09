// node --test tests/academy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import core from '../academy.js';

test('clampIndex keeps the step inside the walkthrough', () => {
  assert.equal(core.clampIndex(-1, 4), 0);
  assert.equal(core.clampIndex(2, 4), 2);
  assert.equal(core.clampIndex(9, 4), 3);
});

test('hotspotStyle places the ring by physical left/top, in percent (the screenshot is not mirrored in RTL)', () => {
  assert.equal(core.hotspotStyle({ x: 10, y: 80.5, w: 30, h: 6 }), 'left:10%;top:80.5%;width:30%;height:6%');
});

test('stepLabel speaks Arabic digits', () => {
  assert.equal(core.toArabicDigits(12), '١٢');
  assert.equal(core.stepLabel(0, 4), 'الخطوة ١ من ٤');
});
