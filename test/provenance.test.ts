import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertFrPoints,
  assertPolarPoints,
  parseProvenance,
  sourceDescription,
  sourceShortLabel,
} from '../src/lib/provenance.ts';

const traced = {
  data_origin: 'official-published-curve',
  digitization_method: 'seeded-pixel-trace',
  reproduction_status: 'legacy-overlay-verified',
  verification_relation: 'current-csv-directly-verified',
  formal_point_count: 3,
  formal_frequency_span_hz: [50, 15000],
};
const points = [{ freq: 50, db: -3 }, { freq: 1000, db: 0 }, { freq: 15000, db: -2 }];
const range = [50, 15000];

test('accepts the four approved provenance combinations', () => {
  for (const [data_origin, digitization_method, reproduction_status] of [
    ['manufacturer-numeric', 'manufacturer-values', 'manufacturer-issued'],
    ['official-published-curve', 'vector-path-extraction', 'vector-source-recorded'],
    ['official-published-curve', 'seeded-pixel-trace', 'command-recorded'],
    ['official-published-curve', 'seeded-pixel-trace', 'legacy-overlay-verified'],
  ]) {
    const p = parseProvenance('x', { ...traced, data_origin, digitization_method, reproduction_status });
    assert.equal(p.method, digitization_method);
  }
});

test('fails closed on missing, unknown or mismatched provenance', () => {
  assert.throws(() => parseProvenance('x', {}), /not allowed/);
  assert.throws(() => parseProvenance('x', { ...traced, data_origin: undefined }), /not allowed/);
  assert.throws(() => parseProvenance('x', { ...traced, digitization_method: 'manual-estimate' }), /not allowed/);
  assert.throws(() => parseProvenance('x', { ...traced, data_origin: 'manufacturer-numeric' }), /not allowed/);
  assert.throws(() => parseProvenance('x', { ...traced, verification_relation: undefined }), /verification_relation/);
  assert.throws(() => parseProvenance('x', { ...traced, verification_relation: 'trust-me' }), /verification_relation/);
});

test('frequency-response points must match the declaration and the manufacturer range', () => {
  assertFrPoints('x', points, traced, range);
  assert.throws(() => assertFrPoints('x', points, { ...traced, formal_point_count: 4 }, range), /formal_point_count/);
  assert.throws(() => assertFrPoints('x', points, { ...traced, formal_point_count: undefined }, range), /formal_point_count/);
  assert.throws(() => assertFrPoints('x', points, { ...traced, formal_frequency_span_hz: [40, 15000] }, range), /declared span/);
  assert.throws(() => assertFrPoints('x', points, { ...traced, formal_frequency_span_hz: undefined }, range), /declared span/);
  assert.throws(() => assertFrPoints('x', points, traced, [80, 15000]), /outside manufacturer range/);
  assert.throws(() => assertFrPoints('x', points, traced, undefined), /frequency_range_hz/);
  assert.throws(() => assertFrPoints('x', [points[1], points[0], points[2]], traced, range), /increasing/);
  assert.throws(() => assertFrPoints('x', [{ freq: 50, db: NaN }, ...points.slice(1)], traced, range), /level_db/);
});

test('polar points are held to the same declaration check', () => {
  const polar: [number, number][] = [[0, 0], [90, -6], [180, -20]];
  assertPolarPoints('x', polar, { formal_point_count: 3, formal_angle_span_deg: [0, 180] });
  assert.throws(() => assertPolarPoints('x', polar, { formal_point_count: 3 }), /declared span/);
});

test('labels never present digitized charts as manufacturer values', () => {
  const p = parseProvenance('x', { ...traced, verification_relation: 'retained-unmodified-subset-of-verified-trace' });
  assert.doesNotMatch(sourceShortLabel(p) + sourceDescription(p), /原廠數值|原廠發布的數值/);
  assert.match(sourceDescription(p), /只保留原廠標示範圍內/);
  assert.match(sourceDescription(p), /未保存完整重跑指令/);
});
