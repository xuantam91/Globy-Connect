import test from 'node:test';
import assert from 'node:assert/strict';
import { selectedChanges } from '../src/utils/configChanges.js';
import { runBulkConfig } from '../src/utils/bulkConfig.js';

test('only selected fields are emitted, including zero, empty arrays and explicit empty prompt', () => {
  const values = { llm_model: 'qwen', language: 'vi', tts_voice: 'voice', tts_pitch: 0, mcp_endpoints: [], character: '' };
  assert.deepEqual(selectedChanges(values, {}), {});
  assert.deepEqual(selectedChanges(values, { language: true }), { language: 'vi' });
  const result = selectedChanges(values, { tts_pitch: true, mcp_endpoints: true, character: true, unknown: true });
  assert.deepEqual(result, { character: '', tts_pitch: 0, mcp_endpoints: [] });
  result.mcp_endpoints.push('changed');
  assert.deepEqual(values.mcp_endpoints, []);
});

test('partial bulk transport PATCHes only selected fields once per device', async t => {
  const changes = { tts_pitch: 0, mcp_endpoints: [] }, calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/devices/config');
    assert.equal(options.method, 'PATCH');
    calls.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ success: true, updated_count: 1 }) };
  });
  await runBulkConfig({ deviceIds: [1, 2], changes });
  assert.deepEqual(calls, [{ changes, device_ids: [1] }, { changes, device_ids: [2] }]);
});
