import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPresets, movePresetGroup } from '../src/utils/presets.js';

const p = (id, name, extra = {}) => ({ id, name, language: 'en', llm_model: 'qwen', source: 'admin', ...extra });

test('groups Vietnamese and English gender suffixes in first-occurrence order', () => {
  const groups = groupPresets([p('1', 'Teacher (Nữ)'), p('2', 'Story'), p('3', 'Teacher (Male)')]);
  assert.deepEqual(groups.map(g => g.baseName), ['Teacher', 'Story']);
  assert.deepEqual(groups[0].variants.map(v => v.gender), ['female', 'male']);
});

test('same name with different source, language or model stays separate', () => {
  const groups = groupPresets([p('1', 'Teacher'), p('2', 'Teacher', { source: 'user' }), p('3', 'Teacher', { language: 'vi' }), p('4', 'Teacher', { llm_model: 'deepseek' })]);
  assert.equal(groups.length, 4);
});

test('moves every variant together and keeps user groups last', () => {
  const rows = [p('1', 'Teacher (Nữ)'), p('2', 'Teacher (Nam)'), p('3', 'Story'), p('4', 'User', { source: 'user' })];
  const moved = movePresetGroup(rows, groupPresets(rows)[0].key, 1);
  assert.deepEqual(moved.map(p => p.id), ['3', '1', '2', '4']);
  assert.deepEqual(rows.map(p => p.id), ['1', '2', '3', '4']);
});

test('rejects out-of-bounds, unknown and user-group movement', () => {
  const rows = [p('1', 'A'), p('2', 'User', { source: 'user' })];
  const groups = groupPresets(rows);
  for (const pos of [-1, 1, 0.5, NaN]) assert.equal(movePresetGroup(rows, groups[0].key, pos), null);
  assert.equal(movePresetGroup(rows, groups[1].key, 0), null);
  assert.equal(movePresetGroup(rows, 'unknown', 0), null);
});

test('handles empty lists, numeric names and prototype-like names', () => {
  assert.deepEqual(groupPresets([]), []);
  const names = ['20', '2', '__proto__', 'constructor'];
  assert.deepEqual(groupPresets(names.map((n, i) => p(String(i), n))).map(g => g.baseName), names);
});

test('preserves all variants including neutral duplicates and exact settings', () => {
  const rows = [p('1', 'A', { character: 'Prompt', tts_pitch: 4 }), p('2', 'A')];
  const groups = groupPresets(rows);
  assert.equal(groups[0].variants.length, 2);
  assert.equal(groups[0].variants[0].character, 'Prompt');
  assert.equal(groups[0].variants[0].tts_pitch, 4);
});
