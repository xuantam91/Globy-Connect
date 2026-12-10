import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJson, QR_LOAD_OPTIONS } from '../src/utils/request.js';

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

const flush = () => new Promise(resolve => setImmediate(resolve));

test('QR loading remains active beyond 15 seconds and accepts a slow first response', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let finish, requestSignal;
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    requestSignal = signal;
    return new Promise(resolve => { finish = resolve; });
  });
  const pending = requestJson('/device', QR_LOAD_OPTIONS);
  t.mock.timers.tick(20000);
  assert.equal(requestSignal.aborted, false);
  finish({ ok: true, json: async () => ({ success: true, data: 'slow device' }) });
  assert.equal((await pending).data, 'slow device');
});

test('QR retries a 45-second timeout once within the 60-second overall budget', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const signals = [];
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    signals.push(signal);
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
  });
  const pending = requestJson('/device', QR_LOAD_OPTIONS);
  const rejected = assert.rejects(pending, /Kết nối mất quá nhiều thời gian/);
  t.mock.timers.tick(45000);
  await flush();
  assert.equal(signals.length, 1);
  assert.equal(signals[0].aborted, true);
  t.mock.timers.tick(500);
  await flush();
  assert.equal(signals.length, 2);
  t.mock.timers.tick(14499);
  assert.equal(signals[1].aborted, false);
  t.mock.timers.tick(1);
  await rejected;
  assert.equal(signals[1].aborted, true);
});

test('QR retries temporary gateway errors including an HTML error page', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++attempts === 1) return { ok: false, status: 503, json: async () => { throw new SyntaxError('HTML gateway response'); } };
    return { ok: true, json: async () => ({ success: true, data: [] }) };
  });
  const pending = requestJson('/catalog', QR_LOAD_OPTIONS);
  await flush();
  t.mock.timers.tick(500);
  await pending;
  assert.equal(attempts, 2);
});

test('invalid devices and write requests are never automatically retried', async t => {
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    attempts++;
    return { ok: false, status: 404, json: async () => ({ success: false, detail: 'Device not found' }) };
  });
  await assert.rejects(requestJson('/device', QR_LOAD_OPTIONS), /Device not found/);
  assert.equal(attempts, 1);
  t.mock.method(globalThis, 'fetch', async () => {
    attempts++;
    return { ok: false, status: 503, json: async () => ({ detail: 'Unavailable' }) };
  });
  await assert.rejects(requestJson('/apply', { ...QR_LOAD_OPTIONS, method: 'POST' }), /Unavailable/);
  assert.equal(attempts, 2);
});

test('leaving the page cancels a queued automatic retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const parent = new AbortController();
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    attempts++;
    return { ok: false, status: 502, json: async () => ({ detail: 'Gateway' }) };
  });
  const pending = requestJson('/device', { ...QR_LOAD_OPTIONS, signal: parent.signal });
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await flush();
  parent.abort();
  t.mock.timers.tick(1000);
  await rejected;
  assert.equal(attempts, 1);
});
