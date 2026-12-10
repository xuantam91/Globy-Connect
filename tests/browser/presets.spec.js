import { test, expect } from '@playwright/test';

const preset = (id, name, extra = {}) => ({ id, name, source: 'admin', description: 'Teacher description', llm_model: 'qwen', language: 'en', gender: 'female', tts_voice: 'zh_female_shuangkuaisisi_moon_bigtts', character: 'Keep this original prompt', icon: '👩‍🏫', version: 6, is_default: false, asr_speed: 'slow', tts_speech_speed: 'fast', tts_pitch: 2, mcp_endpoints: ['2', '9'], ...extra });

async function setup(page) {
  const store = { rows: [preset('1', 'Teacher (Nữ)'), preset('2', 'Teacher (Nam)', { gender: 'male', tts_voice: 'zh_male_jingqiangkanye_moon_bigtts' }), preset('3', 'Story'), preset('4', 'Community', { source: 'user' })], writes: [], requests: [], rejectReorder: false, errors: [] };
  page.on('pageerror', error => store.errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('admin_token', 'xiaozhi-admin-session-token'));
  await page.route('**/api/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    store.requests.push({ path, url: req.url(), method: req.method() });
    const body = req.method() === 'GET' ? null : req.postDataJSON();
    const reply = (data, status = 200) => route.fulfill({ status, json: data });
    if (path === '/api/presets' && req.method() === 'GET') {
      await store.catalogGate;
      if (store.failCatalog || store.failCatalogAttempts > 0) {
        store.failCatalogAttempts = Math.max(0, (store.failCatalogAttempts || 0) - 1);
        return reply({ detail: 'Không tải được danh sách cấu hình' }, 503);
      }
      const summary = new URL(req.url()).searchParams.get('view') === 'summary';
      return reply({ success: true, data: summary ? store.rows.map(p => Object.fromEntries(Object.entries(p).filter(([key]) => !['character', 'tts_speech_speed', 'asr_speed', 'tts_pitch', 'mcp_endpoints'].includes(key)))) : store.rows });
    }
    if (path.endsWith('/detail') && req.method() === 'GET') {
      await store.detailGate;
      if (store.failDetail) return reply({ detail: 'Không tải được cấu hình chi tiết' }, 503);
      return reply({ success: true, data: store.rows.find(p => p.id === path.split('/')[3]) });
    }
    if (path === '/api/presets/reorder') {
      store.writes.push({ path, body });
      if (store.rejectReorder) return reply({ detail: 'Danh sách đã thay đổi. Vui lòng tải lại.' }, 409);
      store.rows = [...body.ordered_ids.map(id => store.rows.find(p => p.id === id)), ...store.rows.filter(p => p.source === 'user')];
      return reply({ success: true });
    }
    if (path === '/api/presets' && req.method() === 'POST') {
      store.writes.push({ path, body });
      const copy = { ...body, character: body.character_prompt, id: String(store.rows.length + 1), source: 'admin', version: 1, is_default: false };
      const userIndex = store.rows.findIndex(p => p.source === 'user');
      store.rows.splice(userIndex < 0 ? store.rows.length : userIndex, 0, copy);
      return reply({ success: true, id: copy.id });
    }
    if (path === '/api/qr/apply') {
      store.writes.push({ path, body });
      return reply({ success: true });
    }
    if (path.endsWith('/set-default')) {
      const id = path.split('/')[3];
      store.rows = store.rows.map(p => ({ ...p, is_default: p.id === id }));
      return reply({ success: true });
    }
    if (path.startsWith('/api/presets/') && req.method() === 'DELETE') {
      store.rows = store.rows.filter(p => p.id !== path.split('/')[3]);
      return reply({ success: true });
    }
    if (path.startsWith('/api/devices/by-mac')) {
      await store.deviceGate;
      if (store.failDevice || store.failDeviceAttempts > 0) {
        store.failDeviceAttempts = Math.max(0, (store.failDeviceAttempts || 0) - 1);
        return reply({ detail: 'Không tải được thông tin loa' }, 503);
      }
      return reply({ success: true, data: { name: 'Test speaker', mac_address: 'aa:bb:cc:dd:ee:ff', current_language: 'en', current_voice: store.rows[0].tts_voice, ai_prompt_template: store.rows[0].character, current_preset: store.rows[0] } });
    }
    if (path === '/api/settings') return reply({ success: true, data: {} });
    if (path === '/api/voices') return reply({ success: false }); // Use built-in voice lists.
    return reply({ success: true, data: [] });
  });
  return store;
}

async function openAdmin(page) {
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Quản lý Presets' }).click();
  await expect(page.locator('[data-preset-group]')).toHaveCount(3);
}

const groupOrder = page => page.locator('[data-preset-group]').evaluateAll(nodes => nodes.map(n => JSON.parse(n.dataset.presetGroup)[1]));

test('admin groups variants and moving a group persists on reload and QR mobile', async ({ page }, testInfo) => {
  const store = await setup(page);
  await openAdmin(page);
  await expect(page.locator('[data-preset-group]').first().locator('[data-preset-id]')).toHaveCount(2);
  await page.getByLabel('Vị trí nhóm Story').selectOption('0');
  await expect.poll(() => store.writes.length).toBe(1);
  await expect.poll(() => groupOrder(page)).toEqual(['Story', 'Teacher', 'Community']);
  expect(store.writes[0].body.ordered_ids).toEqual(['3', '1', '2']);
  await page.screenshot({ path: testInfo.outputPath('admin-groups.png'), fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: 'Quản lý Presets' }).click();
  await expect.poll(() => groupOrder(page)).toEqual(['Story', 'Teacher', 'Community']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/qr/aa:bb:cc:dd:ee:ff');
  await expect.poll(() => groupOrder(page)).toEqual(['Story', 'Teacher', 'Community']);
  await page.screenshot({ path: testInfo.outputPath('qr-mobile.png'), fullPage: true });
  expect(store.errors).toEqual([]);
});

test('copy opens a draft; save preserves exact settings and keeps original', async ({ page }) => {
  const store = await setup(page);
  const original = structuredClone(store.rows[0]);
  await openAdmin(page);
  await page.locator('[data-preset-id="1"]').getByRole('button', { name: 'Nhân bản', exact: true }).click();
  await expect(page.getByPlaceholder('Ví dụ: Kể chuyện cổ tích...')).toHaveValue('Teacher (Bản sao) (Nữ)');
  expect(store.writes).toHaveLength(0);
  await page.getByRole('button', { name: 'Lưu bản sao', exact: true }).click();
  await expect.poll(() => store.writes.length).toBe(1);
  const payload = store.writes[0].body;
  for (const key of ['description', 'llm_model', 'language', 'gender', 'tts_voice', 'asr_speed', 'tts_speech_speed', 'tts_pitch', 'mcp_endpoints', 'icon']) expect(payload[key]).toEqual(original[key]);
  expect(payload.character_prompt).toBe(original.character);
  expect(store.rows.find(p => p.id === '1')).toEqual(original);
  await expect(page.locator('[data-preset-group]')).toHaveCount(4);
  expect(store.errors).toEqual([]);
});

test('cancel copy writes nothing and duplicate names receive a new suffix', async ({ page }) => {
  const store = await setup(page);
  store.rows.splice(3, 0, preset('5', 'Teacher (Bản sao) (Nữ)'));
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Quản lý Presets' }).click();
  await page.locator('[data-preset-id="1"]').getByRole('button', { name: 'Nhân bản', exact: true }).click();
  await expect(page.getByPlaceholder('Ví dụ: Kể chuyện cổ tích...')).toHaveValue('Teacher (Bản sao 2) (Nữ)');
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(page.getByPlaceholder('Ví dụ: Kể chuyện cổ tích...')).toHaveValue('');
  expect(store.writes).toHaveLength(0);
});

test('failed reorder reloads saved order and reports the server error', async ({ page }) => {
  const store = await setup(page);
  store.rejectReorder = true;
  await openAdmin(page);
  await page.getByLabel('Vị trí nhóm Story').selectOption('0');
  await expect(page.getByText('Danh sách đã thay đổi. Vui lòng tải lại.', { exact: true })).toBeVisible();
  await expect.poll(() => groupOrder(page)).toEqual(['Teacher', 'Story', 'Community']);
  await expect(page.getByLabel('Vị trí nhóm Story')).toBeEnabled();
  expect(store.errors).toEqual([]);
});

test('QR can select and apply the male variant on a mobile viewport', async ({ page }) => {
  const store = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/qr/aa:bb:cc:dd:ee:ff');
  await page.getByText('👨 Giọng Nam', { exact: true }).click();
  await page.getByRole('button', { name: /Áp dụng cấu hình/ }).click();
  await expect.poll(() => store.writes.length).toBe(1);
  expect(store.writes[0].body.template_id).toBe('2');
  expect(store.errors).toEqual([]);
});

test('default, details, edit and delete operate on each variant independently', async ({ page }) => {
  const store = await setup(page);
  await openAdmin(page);
  const female = page.locator('[data-preset-id="1"]');
  await female.getByRole('button', { name: 'Xem', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Teacher (Nữ)', exact: true })).toBeVisible();
  await expect(page.locator('textarea[readonly]')).toHaveValue('Keep this original prompt');
  await page.getByRole('button', { name: 'Đóng lại', exact: true }).click();
  await female.getByTitle('Đặt làm mặc định').click();
  await expect(female).toContainText('Mặc định');
  await female.getByRole('button', { name: 'Sửa', exact: true }).click();
  await expect(page.getByPlaceholder('Ví dụ: Kể chuyện cổ tích...')).toHaveValue('Teacher (Nữ)');
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await female.getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(page.locator('[data-preset-id="1"]')).toHaveCount(0);
  await expect(page.locator('[data-preset-id="2"]')).toHaveCount(1);
  expect(store.rows.find(p => p.id === '2').version).toBe(6);
  expect(store.errors).toEqual([]);
});

test('copy preserves a legacy voice when switching to another language', async ({ page }) => {
  const store = await setup(page);
  store.rows[0] = { ...store.rows[0], language: 'zh', tts_voice: 'legacy_custom_voice' };
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Quản lý Presets' }).click();
  await page.locator('[data-preset-id="1"]').getByRole('button', { name: 'Nhân bản', exact: true }).click();
  await expect(page.locator('select').filter({ has: page.locator('option[value="legacy_custom_voice"]') })).toHaveValue('legacy_custom_voice');
  await page.getByRole('button', { name: 'Lưu bản sao', exact: true }).click();
  await expect.poll(() => store.writes.length).toBe(1);
  expect(store.writes[0].body.language).toBe('zh');
  expect(store.writes[0].body.tts_voice).toBe('legacy_custom_voice');
});

test('QR shows the original connection screen until both APIs finish, without skeletons', async ({ page }, testInfo) => {
  const store = await setup(page);
  let releaseDevice, releaseCatalog;
  store.deviceGate = new Promise(resolve => { releaseDevice = resolve; });
  store.catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
  const assets = [];
  page.on('request', request => assets.push(request.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/role?mac=aabbccddeeff');
  const connecting = page.getByRole('status', { name: 'Đang kết nối đến loa', exact: true });
  await expect(connecting).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Đang Tìm Kiếm Thiết Bị...' })).toBeVisible();
  await expect(page.locator('[class*="qr-skeleton"]')).toHaveCount(0);
  const apply = page.getByRole('button', { name: /Áp dụng cấu hình/ });
  await expect(apply).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('qr-connecting-mobile.png'), fullPage: true });
  releaseCatalog();
  await expect(connecting).toBeVisible();
  await expect(page.locator('[data-preset-group]')).toHaveCount(0);
  await expect(apply).toHaveCount(0);
  releaseDevice();
  await expect(connecting).toHaveCount(0);
  await expect(page.locator('[data-preset-group]')).toHaveCount(3);
  await expect(page.getByText('Test speaker', { exact: true })).toBeVisible();
  await expect(apply).toBeEnabled();
  expect(store.requests.some(r => r.path === '/api/voices' || r.path.endsWith('/detail'))).toBe(false);
  expect(assets.some(url => /pages\/(AdminDashboard|Home)\.jsx|html5-qrcode/.test(url))).toBe(false);
  expect(store.errors).toEqual([]);
});

test('device finishing first keeps the connection screen until catalog is ready', async ({ page }) => {
  const store = await setup(page);
  let releaseCatalog;
  store.catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
  await page.goto('/role?mac=aabbccddeeff');
  await expect(page.getByRole('status', { name: 'Đang kết nối đến loa', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toHaveCount(0);
  releaseCatalog();
  await expect(page.getByText('Test speaker', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeEnabled();
});

test('QR requests full settings and voices only when advanced opens; applies exact full settings', async ({ page }) => {
  const store = await setup(page);
  let releaseDetail;
  store.detailGate = new Promise(resolve => { releaseDetail = resolve; });
  await page.goto('/role?mac=aabbccddeeff');
  await expect(page.locator('[data-preset-group]')).toHaveCount(3);
  await page.getByText('👨 Giọng Nam', { exact: true }).click();
  expect(store.requests.some(r => r.path === '/api/voices' || r.path.endsWith('/detail'))).toBe(false);
  await page.getByRole('button', { name: 'Tùy chỉnh nâng cao', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Đang tải cấu hình chi tiết', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeDisabled();
  releaseDetail();
  await expect(page.locator('textarea')).toHaveValue(store.rows[1].character);
  await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeEnabled();
  await page.getByRole('button', { name: /Áp dụng cấu hình/ }).click();
  await expect.poll(() => store.writes.length).toBe(1);
  const payload = store.writes[0].body;
  expect(payload.template_id).toBe('custom');
  for (const key of ['tts_voice', 'asr_speed', 'tts_speech_speed', 'tts_pitch', 'llm_model', 'language', 'mcp_endpoints']) expect(payload[key]).toEqual(store.rows[1][key]);
  expect(payload.character).toBe(store.rows[1].character);
  expect(store.requests.some(r => r.path === '/api/voices')).toBe(true);
  expect(store.errors).toEqual([]);
});

for (const section of ['catalog', 'device', 'detail']) {
  test(`QR ${section} failure can be retried and never permits incomplete Apply`, async ({ page }) => {
    const store = await setup(page);
    const key = section === 'catalog' ? 'failCatalog' : section === 'device' ? 'failDevice' : 'failDetail';
    store[key] = true;
    await page.goto('/role?mac=aabbccddeeff');
    if (section === 'detail') {
      await expect(page.locator('[data-preset-group]')).toHaveCount(3);
      await page.getByRole('button', { name: 'Tùy chỉnh nâng cao', exact: true }).click();
    }
    const message = section === 'catalog' ? 'Không tải được danh sách cấu hình' : section === 'device' ? 'Không tải được thông tin loa' : 'Không tải được cấu hình chi tiết';
    const error = page.getByRole('alert').filter({ hasText: message });
    await expect(error).toBeVisible();
    await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeDisabled();
    store[key] = false;
    await error.getByRole('button', { name: 'Thử lại' }).click();
    await expect(error).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeEnabled();
    expect(store.writes).toHaveLength(0);
    expect(store.errors).toEqual([]);
  });
}

test('QR connection animation respects reduced motion and a missing MAC cannot be applied', async ({ page }) => {
  const store = await setup(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let releaseCatalog;
  store.catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
  await page.goto('/role');
  await expect(page.getByRole('status', { name: 'Đang kết nối đến loa', exact: true })).toBeVisible();
  await expect(page.locator('.qr-connecting [style*="sonarWave"]').first()).toHaveCSS('animation-name', 'none');
  await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toHaveCount(0);
  releaseCatalog();
  await expect(page.getByRole('alert')).toContainText('Thiếu mã thiết bị');
  await expect(page.locator('[data-preset-group]')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeDisabled();
});

test('first-time QR connection can exceed 15 seconds without showing Try again', async ({ page }) => {
  const store = await setup(page);
  let releaseDevice;
  store.deviceGate = new Promise(resolve => { releaseDevice = resolve; });
  await page.clock.install();
  await page.goto('/role?mac=aabbccddeeff');
  await expect(page.getByRole('status', { name: 'Đang kết nối đến loa', exact: true })).toBeVisible();
  await page.clock.runFor(100);
  const initialDeviceRequests = store.requests.filter(r => r.path === '/api/devices/by-mac').length;
  await page.clock.runFor(16000);
  await expect(page.getByText('Kết nối lần đầu có thể mất thêm thời gian. Vui lòng giữ trang mở.', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(store.requests.filter(r => r.path === '/api/devices/by-mac')).toHaveLength(initialDeviceRequests);
  releaseDevice();
  await expect(page.locator('[data-preset-group]')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeEnabled();
  expect(store.writes).toHaveLength(0);
  expect(store.errors).toEqual([]);
});

for (const section of ['catalog', 'device']) {
  test(`QR automatically recovers from one temporary ${section} failure`, async ({ page }) => {
    const store = await setup(page);
    store[section === 'catalog' ? 'failCatalogAttempts' : 'failDeviceAttempts'] = 1;
    await page.goto('/role?mac=aabbccddeeff');
    await expect(page.locator('[data-preset-group]')).toHaveCount(3);
    await expect(page.getByRole('button', { name: /Áp dụng cấu hình/ })).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
    const path = section === 'catalog' ? '/api/presets' : '/api/devices/by-mac';
    expect(store.requests.filter(r => r.path === path)).toHaveLength(2);
    expect(store.writes).toHaveLength(0);
    expect(store.errors).toEqual([]);
  });
}
