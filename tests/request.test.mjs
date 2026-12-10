import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJson } from '../src/utils/request.js';

test('JSON requests reject application and HTTP errors', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, json: async () => ({ detail: 'Try again' }) }));
  await assert.rejects(requestJson('/test'), /Try again/);
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ success: false, message: 'Unavailable' }) }));
  await assert.rejects(requestJson('/test'), /Unavailable/);
});

test('15-second timeout aborts network request with a retry message', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  const pending = requestJson('/test');
  t.mock.timers.tick(15000);
  await assert.rejects(pending, /Kết nối mất quá nhiều thời gian/);
});

test('unmount cancellation aborts the request without misreporting a timeout', async t => {
  const parent = new AbortController();
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  const pending = requestJson('/test', { signal: parent.signal });
  parent.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('successful JSON requests retain fetch options', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/test');
    assert.equal(options.method, 'POST');
    assert.ok(options.signal instanceof AbortSignal);
    return { ok: true, json: async () => ({ success: true, data: [1] }) };
  });
  assert.deepEqual(await requestJson('/test', { method: 'POST' }), { success: true, data: [1] });
});
