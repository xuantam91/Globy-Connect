import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyDeviceFilters, prepareDeviceRows, filterDeviceRows, deviceFilterOptions } from '../src/utils/deviceFilters.js';

const presets = [
  { id: '1', name: 'Teacher (Nữ)', source: 'admin', language: 'en', llm_model: 'deepseek', tts_voice: 'female', character: 'Teach me' },
  { id: '2', name: 'Teacher (Nam)', source: 'admin', language: 'en', llm_model: 'deepseek', tts_voice: 'male', character: 'Teach me' },
  { id: '3', name: 'Tiếng Việt', source: 'admin', language: 'vi', llm_model: 'deepseek', tts_voice: 'vi-VN-HoaiMyNeural', character: 'Học tiếng Việt' },
];
const device = (id, extra = {}) => ({ id, name: `Speaker ${id}`, external_id: `id-${id}`, mac_address: `aa:bb:cc:dd:ee:0${id}`, status: 'online', board_name: 'board-a', account_id: 1, account_label: 'Same label', current_language: 'en', current_voice: 'female', llm_model: 'deepseek', ai_prompt_template: 'Teach me', ...extra });
const rows = prepareDeviceRows([
  device(1), device(2, { account_id: 2, current_voice: 'male' }),
  device(3, { board_name: 'board-b', current_voice: 'unknown', ai_prompt_template: 'Custom', llm_model: 'qwen' }),
  device(4, { board_name: null, account_id: null, account_label: 'Chưa liên kết', current_voice: null, ai_prompt_template: null }),
  device(5, { current_language: 'vi', current_voice: 'Vietnamese_kindhearted_girl', ai_prompt_template: '  HỌC TIẾNG VIỆT  ' }),
  device(6, { status: 'offline' }),
], presets);
const ids = result => result.map(d => d.id).sort();
const labels = { voiceLabel: id => id || 'Chưa thiết lập', languageLabel: value => value };

test('empty filters include all devices, including missing attributes', () => {
  assert.equal(filterDeviceRows(rows, emptyDeviceFilters()).length, 6);
  assert.equal(rows[3].presetInfo.name, 'Default');
  assert.equal(rows[2].presetInfo.name, 'Custom');
});

test('multiple values in one field use OR; separate fields use AND', () => {
  const f = { ...emptyDeviceFilters(), board: ['board-a', 'board-b'], account: ['id:2'] };
  assert.deepEqual(ids(filterDeviceRows(rows, f)), [2]);
  assert.deepEqual(ids(filterDeviceRows(rows, { ...f, account: [] })), [1, 2, 3, 5, 6]);
});

test('all six filters combine with search across the full dataset', () => {
  const f = { board: ['board-a'], account: ['id:1'], voice: ['female'], model: ['deepseek'], language: ['en'], preset: ['preset:1'] };
  assert.deepEqual(ids(filterDeviceRows(rows, f)), [1, 6]);
  assert.deepEqual(ids(filterDeviceRows(rows, f, 'id-6')), [6]);
  assert.deepEqual(ids(filterDeviceRows(rows, f, 'ee:01')), [1]);
  assert.equal(filterDeviceRows(rows, f, 'absent').length, 0);
});

test('preset groups include both male and female variants; individual IDs remain selectable', () => {
  const groupKey = rows[0].presetInfo.groupKey;
  assert.deepEqual(ids(filterDeviceRows(rows, { ...emptyDeviceFilters(), preset: [groupKey] })), [1, 2, 6]);
  assert.deepEqual(ids(filterDeviceRows(rows, { ...emptyDeviceFilters(), preset: ['preset:2'] })), [2]);
  assert.deepEqual(ids(filterDeviceRows(rows, { ...emptyDeviceFilters(), preset: ['custom', 'default'] })), [3, 4]);
});

test('Vietnamese voice aliases match the same voice and exact normalized prompt', () => {
  assert.equal(rows[4].presetInfo.key, 'preset:3');
  assert.deepEqual(ids(filterDeviceRows(rows, { ...emptyDeviceFilters(), voice: ['vi_female'] })), [5]);
});

test('duplicate account labels remain distinct by account ID', () => {
  const options = deviceFilterOptions(rows, emptyDeviceFilters(), '', labels);
  assert.equal(options.account.filter(o => o.label.startsWith('Same label')).length, 2);
  assert.ok(options.account.some(o => o.label === 'Same label · #1'));
  assert.ok(options.account.some(o => o.label === 'Same label · #2'));
});

test('facet counts respect other filters while retaining zero-count and unknown values', () => {
  const f = { ...emptyDeviceFilters(), board: ['board-a'], account: ['id:1'] };
  const options = deviceFilterOptions(rows, f, '', labels);
  assert.equal(options.board.find(o => o.value === 'board-b').count, 1);
  assert.equal(options.account.find(o => o.value === 'id:2').count, 1);
  assert.equal(options.voice.find(o => o.value === 'unknown').count, 0);
  assert.ok(options.board.some(o => o.label === 'Chưa xác định'));
});

test('preparing and filtering never mutate original devices or presets', () => {
  const original = [device(9)];
  const before = structuredClone(original);
  prepareDeviceRows(original, presets);
  assert.deepEqual(original, before);
  assert.equal(filterDeviceRows(rows, emptyDeviceFilters()).at(-1).id, 6);
});
