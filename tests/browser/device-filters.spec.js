import { test, expect } from '@playwright/test';

const female = 'zh_female_shuangkuaisisi_moon_bigtts';
const male = 'zh_male_jingqiangkanye_moon_bigtts';
const preset = (id, name, extra = {}) => ({ id, name, source: 'admin', language: 'en', llm_model: 'deepseek', tts_voice: female, character: 'Current prompt', gender: 'female', description: 'Description', tts_speech_speed: 'normal', asr_speed: 'slow', tts_pitch: 0, mcp_endpoints: ['2'], ...extra });

async function setup(page, options = {}) {
  const store = {
    presets: [preset('101', 'English Teacher (Nữ)'), preset('102', 'English Teacher (Nam)', { tts_voice: male, gender: 'male' }), preset('300', 'Target Teacher (Nữ)', { llm_model: 'qwen', character: 'Target prompt', tts_pitch: 2, tts_speech_speed: 'fast', mcp_endpoints: ['2', '9'] })],
    devices: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `Loa ${String(i + 1).padStart(2, '0')}`, external_id: `device-${i + 1}`, mac_address: `aa:bb:cc:dd:ee:${String(i + 1).padStart(2, '0')}`, status: 'online', board_name: i < 8 ? 'board-a' : 'board-b', account_id: i < 6 ? 1 : 2, account_label: 'Globy86', current_language: i === 4 ? 'vi' : 'en', current_voice: i === 2 ? male : female, llm_model: i % 2 ? 'qwen' : 'deepseek', ai_prompt_template: 'Current prompt', tts_speech_speed: 'normal', asr_speed: 'slow', tts_pitch: 0, mcp_endpoints: ['2'] })),
    posts: [], methods: [], errors: [], requests: [], failIds: new Set(), active: 0, maxActive: 0, ...options,
  };
  store.devices[9] = { ...store.devices[9], current_voice: 'unknown-voice', ai_prompt_template: 'Custom prompt' };
  store.devices[11] = { ...store.devices[11], current_voice: '', ai_prompt_template: '' };
  page.on('pageerror', error => store.errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('admin_token', 'xiaozhi-admin-session-token'));
  await page.route('**/api/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    store.requests.push(path);
    const reply = data => route.fulfill({ json: data });
    if (path === '/api/devices' && req.method() === 'GET') {
      await store.devicesGate;
      if (store.failDevices) return route.fulfill({ status: 503, json: { success: false, detail: 'Không tải được thiết bị' } });
      const data = store.devices.map(d => {
        const p = store.presets.find(p => p.language === d.current_language && p.llm_model === d.llm_model && p.tts_voice === d.current_voice && p.character === d.ai_prompt_template);
        let presetInfo = !d.current_voice && !d.ai_prompt_template ? { key: 'default', name: 'Default' }
          : p ? { key: `preset:${p.id}`, name: p.name, groupKey: 'group:["admin","English Teacher","en","deepseek"]', groupName: 'English Teacher', hasVariants: ['101', '102'].includes(p.id) }
          : d.llm_model === 'qwen' && d.current_voice === female && d.current_language === 'en' ? { key: 'backup:lily', name: 'Lily (English)' } : { key: 'custom', name: 'Custom' };
        const { ai_prompt_template, mcp_endpoints, tts_pitch, asr_speed, tts_speech_speed, ...summary } = d;
        return { ...summary, presetInfo };
      });
      return reply({ success: true, data });
    }
    if (/^\/api\/devices\/\d+\/detail$/.test(path)) return reply({ success: true, data: store.devices.find(d => d.id === Number(path.split('/')[3])) });
    if (path === '/api/presets') return reply({ success: true, data: new URL(req.url()).searchParams.get('view') === 'summary'
      ? store.presets.map(({ character, mcp_endpoints, tts_pitch, asr_speed, tts_speech_speed, ...summary }) => summary) : store.presets });
    if (/^\/api\/presets\/\d+\/detail$/.test(path)) return reply({ success: true, data: store.presets.find(p => p.id === path.split('/')[3]) });
    if (path === '/api/accounts') return reply({ success: true, data: [{ id: 1, label: 'Globy86' }, { id: 2, label: 'Globy86' }] });
    if (path === '/api/voices') return reply({ success: false });
    if (path === '/api/settings') return reply({ success: true, data: {} });
    if (path === '/api/devices/config') {
      const body = req.postDataJSON();
      store.posts.push(body);
      store.methods.push(req.method());
      store.maxActive = Math.max(store.maxActive, ++store.active);
      await (store.gate || new Promise(resolve => setTimeout(resolve, 20)));
      store.active--;
      const id = body.device_ids[0];
      if (store.failIds.has(id)) return reply({ success: false, message: 'Token expired' });
      const d = store.devices.find(device => device.id === id);
      const mapping = { language: 'current_language', tts_voice: 'current_voice', character: 'ai_prompt_template' };
      Object.entries(body.changes || body).forEach(([key, value]) => { if (key !== 'device_ids') d[mapping[key] || key] = value; });
      return reply({ success: true, updated_count: 1 });
    }
    return reply({ success: true, data: [] });
  });
  await page.goto('/admin');
  if (options.awaitReady !== false) await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (12)' })).toBeVisible();
  return store;
}

const table = page => page.getByTestId('admin-devices-table');
const rowIds = page => table(page).locator('[data-device-id]').evaluateAll(nodes => nodes.map(n => Number(n.dataset.deviceId)));
async function choose(page, field, label) {
  const trigger = page.getByRole('button', { name: `Lọc ${field}`, exact: true });
  await trigger.click();
  await page.getByRole('checkbox', { name: label }).check();
  await trigger.click();
}
async function target(page) {
  await page.locator('select').filter({ has: page.locator('option[value="300"]') }).selectOption('300');
  await page.getByRole('button', { name: 'Chọn tất cả thông số', exact: true }).click();
}

test('filters start hidden inside search icon and closing preserves active criteria', async ({ page }, testInfo) => {
  const store = await setup(page);
  const toggle = page.getByRole('button', { name: 'Bộ lọc thiết bị', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.admin-device-filters')).toHaveCount(0);
  await expect(page.getByText('Hãy chọn một hoặc nhiều thiết bị ở danh sách bên trái để bắt đầu cấu hình.')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('admin-collapsed.png'), fullPage: true });
  await toggle.click();
  await expect(page.locator('.admin-filter-trigger')).toHaveCount(6);
  await choose(page, 'Board', /board-a/);
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (8)' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('admin-filters-open.png'), fullPage: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toContainText('1');
  await expect(page.locator('.admin-device-filters')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (8)' })).toBeVisible();
  expect(store.errors).toEqual([]);
});

test('six filters combine, search works, and empty results are valid', async ({ page }) => {
  const store = await setup(page);
  await page.getByRole('button', { name: 'Bộ lọc thiết bị', exact: true }).click();
  await choose(page, 'Board', /board-a/);
  await choose(page, 'Acc', /Globy86 · #1/);
  await choose(page, 'Model', /DEEPSEEK/);
  await choose(page, 'Ngôn ngữ', /Tiếng Anh/);
  await choose(page, 'Voice', /Skye/);
  await choose(page, 'Preset', /English Teacher \(Nữ\)/);
  await expect.poll(() => rowIds(page)).toEqual([1]);
  await page.getByPlaceholder('Tìm kiếm bằng Tên thiết bị, MAC address hoặc ID...').fill('absent');
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (0)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chọn toàn bộ 0 kết quả' })).toBeDisabled();
  expect(store.errors).toEqual([]);
});

test('multiple values use OR and preset group includes both gender variants', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Bộ lọc thiết bị', exact: true }).click();
  await choose(page, 'Board', /board-a/);
  await choose(page, 'Board', /board-b/);
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (12)' })).toBeVisible();
  await choose(page, 'Preset', /English Teacher · Tất cả giọng/);
  await expect.poll(() => rowIds(page)).toEqual([1, 3, 7, 9]);
});

test('page selection and select-all filtered results work across pages; collapsing never clears choices', async ({ page }) => {
  await setup(page);
  const toggle = page.getByRole('button', { name: 'Bộ lọc thiết bị', exact: true });
  await toggle.click();
  await choose(page, 'Board', /board-a/);
  await page.getByRole('checkbox', { name: 'Chọn thiết bị trên trang này', exact: true }).check();
  await expect(page.getByText('Đang thiết lập cho 4 thiết bị đã chọn.')).toBeVisible();
  await page.getByRole('button', { name: 'Sau', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Chọn thiết bị trên trang này', exact: true })).not.toBeChecked();
  await page.getByRole('button', { name: 'Chọn toàn bộ 8 kết quả' }).click();
  await expect(page.getByText('Đang thiết lập cho 8 thiết bị đã chọn.')).toBeVisible();
  await toggle.click();
  await expect(page.getByText('Đang thiết lập cho 8 thiết bị đã chọn.')).toBeVisible();
  await toggle.click();
  await choose(page, 'Acc', /Globy86 · #1/);
  await expect(page.getByText('Hãy chọn một hoặc nhiều thiết bị ở danh sách bên trái để bắt đầu cấu hình.')).toBeVisible();
  await expect.poll(() => rowIds(page)).toEqual([1, 2, 3, 4]);
});

test('searching from a later page resets pagination and clears hidden selections', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Sau', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Chọn thiết bị Loa 05', exact: true }).check();
  await page.getByPlaceholder('Tìm kiếm bằng Tên thiết bị, MAC address hoặc ID...').fill('device-1');
  await expect.poll(() => rowIds(page)).toEqual([1, 10, 11, 12]);
  await expect(page.getByRole('checkbox', { name: 'Chọn thiết bị trên trang này', exact: true })).not.toBeChecked();
  await expect(page.getByText('Hãy chọn một hoặc nhiều thiết bị ở danh sách bên trái để bắt đầu cấu hình.')).toBeVisible();
});

test('select-all includes every matching device in an 885-device dataset', async ({ page }) => {
  const store = await setup(page);
  const base = store.devices[0];
  store.devices = Array.from({ length: 885 }, (_, i) => ({ ...base, id: i + 1, external_id: `fleet-${i + 1}`, name: `Loa ${String(i + 1).padStart(4, '0')}` }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (885)' })).toBeVisible();
  await page.getByRole('button', { name: 'Bộ lọc thiết bị', exact: true }).click();
  await choose(page, 'Board', /board-a/);
  await page.getByRole('button', { name: 'Chọn toàn bộ 885 kết quả' }).click();
  await expect(page.getByText('Đang thiết lập cho 885 thiết bị đã chọn.')).toBeVisible();
  await expect(table(page).locator('[data-device-id]')).toHaveCount(4);
  expect(store.posts).toHaveLength(0);
  expect(store.errors).toEqual([]);
});

test('filter search and Escape work without clearing the chosen values', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Bộ lọc thiết bị', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Lọc Board', exact: true });
  await trigger.click();
  const search = page.getByRole('searchbox', { name: 'Tìm trong bộ lọc Board', exact: true });
  await search.fill('board-b');
  await expect(page.getByRole('checkbox', { name: /board-a/ })).toHaveCount(0);
  await page.getByRole('checkbox', { name: /board-b/ }).check();
  await search.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (4)' })).toBeVisible();
});

test('bulk sends only the entire filtered selection, freezes controls, and reports partial failures accurately', async ({ page }, testInfo) => {
  const store = await setup(page);
  store.failIds.add(3);
  await page.getByRole('button', { name: 'Bộ lọc thiết bị', exact: true }).click();
  await choose(page, 'Board', /board-a/);
  await choose(page, 'Acc', /Globy86 · #1/);
  await page.getByRole('button', { name: 'Chọn toàn bộ 6 kết quả' }).click();
  await target(page);
  let release;
  store.gate = new Promise(resolve => { release = resolve; });
  await page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true }).click();
  await expect.poll(() => store.posts.length).toBe(2);
  await expect(page.getByRole('button', { name: 'Lọc Board', exact: true })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Chọn thiết bị trên trang này', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true })).toBeDisabled();
  release();
  await expect(page.locator('.admin-bulk-status')).toContainText('Thành công: 5 · Lỗi / chưa xác nhận: 1');
  expect(store.posts.map(body => body.device_ids[0]).sort()).toEqual([1, 2, 3, 4, 5, 6]);
  expect(store.posts.every(body => body.device_ids.length === 1 && body.changes.character === 'Target prompt' && body.changes.tts_pitch === 2)).toBe(true);
  expect(store.methods.every(method => method === 'PATCH')).toBe(true);
  expect(store.maxActive).toBe(2);
  await expect(page.getByText('Đang thiết lập cho 1 thiết bị đã chọn.')).toBeVisible();
  await page.locator('.admin-bulk-status summary').click();
  await expect(page.locator('.admin-bulk-status')).toContainText('Loa 03: Token expired');
  await page.screenshot({ path: testInfo.outputPath('admin-bulk-results.png'), fullPage: true });
  // Retrying the failed selection preserves the destination configuration.
  store.failIds.clear();
  await page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true }).click();
  await expect(page.locator('.admin-bulk-status')).toContainText('Thành công: 1 · Lỗi / chưa xác nhận: 0');
  expect(store.posts.at(-1).device_ids).toEqual([3]);
  expect(store.posts.at(-1).changes.character).toBe('Target prompt');
  expect(store.errors).toEqual([]);
});

test('initial loading is explicit, never shows false zero/empty, and only fetches needed APIs', async ({ page }, testInfo) => {
  let release;
  const devicesGate = new Promise(resolve => { release = resolve; });
  const store = await setup(page, { devicesGate, awaitReady: false });
  await expect(page.getByText('Đang tải danh sách thiết bị…', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (0)' })).toHaveCount(0);
  await expect(page.getByText(/Không tìm thấy thiết bị nào/)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('admin-loading.png'), fullPage: true });
  expect(store.requests.every(path => ['/api/devices', '/api/presets'].includes(path))).toBe(true);
  release();
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (12)' })).toBeVisible();
  expect(store.errors).toEqual([]);
});

test('loading failure has a working retry and never pretends the fleet is empty', async ({ page }) => {
  const store = await setup(page, { failDevices: true, awaitReady: false });
  await expect(page.getByRole('button', { name: 'Thử lại tải danh sách' })).toBeVisible();
  await expect(page.getByText(/Không tìm thấy thiết bị nào/)).toHaveCount(0);
  store.failDevices = false;
  await page.getByRole('button', { name: 'Thử lại tải danh sách' }).click();
  await expect(page.getByRole('heading', { name: 'Danh sách thiết bị (12)' })).toBeVisible();
});

test('preset fills values without selecting fields; model-only keeps each device other settings', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  const store = await setup(page);
  await page.getByRole('checkbox', { name: 'Chọn thiết bị trên trang này', exact: true }).check();
  const original = structuredClone(store.devices.slice(0, 4));
  const apply = page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true });
  await expect(apply).toBeDisabled();
  await page.getByRole('combobox', { name: 'Chọn preset làm nguồn giá trị' }).selectOption('300');
  await expect(page.getByRole('combobox', { name: 'Giá trị Mô hình AI' })).toHaveValue('qwen');
  await expect(apply).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Thay đổi Ngôn ngữ', exact: true })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Thay đổi Mô hình AI', exact: true }).check();
  await expect(apply).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('admin-selective-model.png'), fullPage: true });
  await apply.click();
  await expect(page.locator('.admin-bulk-status')).toContainText('Thành công: 4 · Lỗi / chưa xác nhận: 0');
  expect(store.posts).toHaveLength(4);
  expect(store.posts.every(body => JSON.stringify(body.changes) === '{"llm_model":"qwen"}')).toBe(true);
  expect(store.devices.slice(0, 4)).toEqual(original.map(d => ({ ...d, llm_model: 'qwen' })));
  expect(store.errors).toEqual([]);
});

test('language change never silently changes voice; advanced selection submits zero and empty extensions', async ({ page }) => {
  const store = await setup(page);
  await page.getByRole('checkbox', { name: 'Chọn thiết bị trên trang này', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Thay đổi Ngôn ngữ', exact: true }).check();
  const voice = page.getByRole('combobox', { name: 'Giá trị Giọng nói', exact: true });
  const beforeVoice = await voice.inputValue();
  await page.getByRole('combobox', { name: 'Giá trị Ngôn ngữ', exact: true }).selectOption('zh');
  await expect(voice).toHaveValue(beforeVoice);
  await page.getByRole('button', { name: /Hiện cấu hình nâng cao/ }).click();
  await page.getByRole('checkbox', { name: 'Thay đổi Cao độ', exact: true }).check();
  await page.getByRole('spinbutton', { name: 'Giá trị Cao độ' }).fill('0');
  await page.getByRole('checkbox', { name: 'Thay đổi Extensions', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Thời tiết', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'Cơ sở tri thức', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true }).click();
  await expect(page.locator('.admin-bulk-status')).toContainText('Thành công: 4 · Lỗi / chưa xác nhận: 0');
  expect(store.posts.every(body => JSON.stringify(body.changes) === '{"language":"zh","tts_pitch":0,"mcp_endpoints":[]}')).toBe(true);
  expect(store.devices[0].current_voice).toBe(female);
  expect(store.devices[2].current_voice).toBe(male);
});

test('single-device details are lazy and every field still defaults to keep unchanged', async ({ page }) => {
  const store = await setup(page);
  expect(store.requests.some(path => /\/detail$/.test(path))).toBe(false);
  await page.getByRole('checkbox', { name: 'Chọn thiết bị Loa 01', exact: true }).check();
  await expect(page.getByRole('combobox', { name: 'Giá trị Mô hình AI' })).toHaveValue('deepseek');
  expect(store.requests).toContain('/api/devices/1/detail');
  await expect(page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Chọn tất cả thông số', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Bỏ chọn tất cả thông số', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đổ cấu hình xuống Loa', exact: true })).toBeDisabled();
  expect(store.posts).toHaveLength(0);
});
