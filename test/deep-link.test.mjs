import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAtlasQuery, parseAtlasState } from '../src/atlas-state.mjs';

test('parseAtlasState parses deep links for rules, occupation presets, and demo mode', () => {
  const s1 = parseAtlasState('?view=rule&id=r001&occupation=developer');
  assert.equal(s1.view, 'rule');
  assert.equal(s1.id, 'r001');
  assert.equal(s1.occupation, 'developer');

  const s2 = parseAtlasState('?view=rule&id=invalid');
  assert.equal(s2.view, 'explorer');
  assert.equal(s2.id, null);

  const s3 = parseAtlasState('?demo=1');
  assert.equal(s3.demo, true);
});

test('buildAtlasQuery round-trips clean query strings', () => {
  const qs = buildAtlasQuery({ view: 'rule', id: 'r019', occupation: 'creator', q: 'meals' });
  assert.equal(qs, '?view=rule&id=r019&occupation=creator&q=meals');
  const parsed = parseAtlasState(qs);
  assert.equal(parsed.view, 'rule');
  assert.equal(parsed.id, 'r019');
  assert.equal(parsed.occupation, 'creator');
  assert.equal(parsed.q, 'meals');
});
