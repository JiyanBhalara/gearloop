import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderQrSvg } from '../src/qr.js';

test('orderQrSvg returns an SVG for an order link', () => {
  const svg = orderQrSvg('https://gearloop.example/order.html?t=3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b');
  assert.match(svg, /^<svg[\s\S]*<\/svg>$/);
});

test('orderQrSvg draws different codes for different links', () => {
  assert.notEqual(orderQrSvg('https://a.example/x'), orderQrSvg('https://b.example/y'));
});
