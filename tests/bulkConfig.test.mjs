import test from 'node:test';
import assert from 'node:assert/strict';
import { runBulkConfig } from '../src/utils/bulkConfig.js';

test('bulk sends each unique device once, with at most two requests in flight', async () => {
  let active = 0, maximum = 0;
  const calls = [], progress = [];
  const results = await runBulkConfig({ deviceIds: [1, 2, 3, 4, 5, 1], config: {},
    onProgress: value => progress.push(value), send: async id => {
      calls.push(id); maximum = Math.max(maximum, ++active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active--;
      return { success: true, updated_count: 1 };
    } });
  assert.equal(maximum, 2);
  assert.deepEqual(calls.sort(), [1, 2, 3, 4, 5]);
  assert.equal(results.filter(result => result.success).length, 5);
  assert.deepEqual(progress.at(-1), { completed: 5, succeeded: 5, failed: 0, total: 5 });
});

test('partial failures and unknown network outcomes are reported without automatic re-sending', async () => {
  const calls = [];
  const results = await runBulkConfig({ deviceIds: [1, 2, 3], config: {}, send: async id => {
    calls.push(id);
    if (id === 2) throw new TypeError('Network lost');
    return { success: true, updated_count: id === 3 ? 0 : 1 };
  } });
  assert.equal(results.filter(r => r.success).length, 1);
  assert.equal(results.filter(r => !r.success).length, 2);
  assert.equal(results.find(r => r.id === 2).message, 'Network lost');
  assert.equal(calls.length, 3);
});

test('leaving the page stops dispatching unstarted devices', async () => {
  const controller = new AbortController();
  const calls = [];
  await runBulkConfig({ deviceIds: [1, 2, 3, 4], config: {}, signal: controller.signal, send: async id => {
    calls.push(id); controller.abort();
    return { success: true, updated_count: 1 };
  } });
  assert.ok(calls.length <= 2);
  assert.ok(!calls.includes(3) && !calls.includes(4));
});

test('default transport posts one selected ID and the exact config, with no write retries', async t => {
  const calls = [];
  const config = { character: 'Exact prompt', tts_pitch: 2, mcp_endpoints: ['2', '9'] };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/devices/config'); assert.equal(options.method, 'POST');
    calls.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ success: true, updated_count: 1 }) };
  });
  await runBulkConfig({ deviceIds: [2, 4], config });
  assert.deepEqual(calls, [{ ...config, device_ids: [2] }, { ...config, device_ids: [4] }]);
});
