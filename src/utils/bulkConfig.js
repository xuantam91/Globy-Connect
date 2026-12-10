import { requestJson } from './request.js';

export async function runBulkConfig({ deviceIds, config, changes, signal, onProgress = () => {}, send }) {
  const ids = [...new Set(deviceIds)];
  const results = new Array(ids.length);
  let cursor = 0, completed = 0, succeeded = 0;
  const post = send || ((id) => requestJson('/api/devices/config', {
    method: changes === undefined ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes === undefined ? { ...config, device_ids: [id] } : { changes, device_ids: [id] }), signal, timeoutMs: 60000,
  }));
  onProgress({ completed, succeeded, failed: 0, total: ids.length });
  async function worker() {
    while (cursor < ids.length && !signal?.aborted) {
      const index = cursor++, id = ids[index];
      try {
        const response = await post(id);
        if (!response.success || response.updated_count !== 1) throw new Error(response.message || 'Chưa xác nhận cập nhật thành công.');
        results[index] = { id, success: true };
        succeeded++;
      } catch (error) {
        results[index] = { id, success: false, message: error.message || 'Không nhận được kết quả cập nhật.' };
      }
      completed++;
      onProgress({ completed, succeeded, failed: completed - succeeded, total: ids.length });
    }
  }
  // Separate HTTP requests isolate DB sessions and keep each serverless call small.
  await Promise.all(Array.from({ length: Math.min(2, ids.length) }, () => worker()));
  return results.filter(Boolean);
}
