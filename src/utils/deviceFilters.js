import { groupPresets } from './presets.js';

export const DEVICE_FILTERS = [
  { key: 'board', label: 'Board' }, { key: 'account', label: 'Acc' },
  { key: 'voice', label: 'Voice' }, { key: 'model', label: 'Model' },
  { key: 'language', label: 'Ngôn ngữ' }, { key: 'preset', label: 'Preset' },
];
const MISSING = '@missing';
export const emptyDeviceFilters = () => Object.fromEntries(DEVICE_FILTERS.map(f => [f.key, []]));

export function normalizeDeviceVoice(id) {
  if (['vi-VN-HoaiMyNeural', 'Vietnamese_kindhearted_girl'].includes(id)) return 'vi_female';
  if (['vi-VN-NamMinhNeural', 'Vietnamese_Serene_Man', 'Vietnamese_gentle_boy'].includes(id)) return 'vi_male';
  return (id || '').toLowerCase();
}

const signature = (language, voice, model, prompt) => JSON.stringify([
  language || 'en', normalizeDeviceVoice(voice), model || 'qwen', (prompt || '').trim().toLowerCase(),
]);

export function prepareDeviceRows(devices, presets) {
  const index = new Map();
  for (const group of groupPresets(presets)) {
    for (const preset of group.variants) {
      const key = signature(preset.language, preset.tts_voice, preset.llm_model, preset.character);
      if (!index.has(key)) index.set(key, {
        key: `preset:${preset.id}`, name: preset.name,
        groupKey: `group:${group.key}`, groupName: group.baseName,
        hasVariants: group.variants.length > 1,
      });
    }
  }
  const backups = [
    { key: 'backup:lily', name: 'Lily (English)', language: 'en', voice: 'zh_female_shuangkuaisisi_moon_bigtts' },
    { key: 'backup:story', name: 'Truyện cổ tích', language: 'vi', voice: 'Vietnamese_kindhearted_girl' },
  ];
  return devices.map(device => {
    let presetInfo = device.presetInfo;
    if (!presetInfo && !device.current_voice && !device.ai_prompt_template) presetInfo = { key: 'default', name: 'Default' };
    else if (!presetInfo) {
      presetInfo = index.get(signature(device.current_language, device.current_voice, device.llm_model, device.ai_prompt_template));
      if (!presetInfo) {
        const backup = backups.find(p => p.language === device.current_language
          && normalizeDeviceVoice(p.voice) === normalizeDeviceVoice(device.current_voice)
          && (device.llm_model || 'qwen') === 'qwen');
        presetInfo = backup || { key: 'custom', name: 'Custom' };
      }
    }
    const account = device.account_id != null ? `id:${device.account_id}`
      : device.account_label && device.account_label !== 'Chưa liên kết' ? `label:${device.account_label}` : MISSING;
    return { ...device, presetInfo, filterValues: {
      board: device.board_name?.trim() || MISSING,
      account, voice: normalizeDeviceVoice(device.current_voice) || MISSING,
      model: device.llm_model || 'qwen', language: device.current_language || 'en',
      preset: [presetInfo.key, ...(presetInfo.hasVariants ? [presetInfo.groupKey] : [])],
    } };
  });
}

export function filterDeviceRows(rows, filters, search = '', skipField) {
  const query = search.trim().toLowerCase();
  return rows.filter(row => {
    if (query && ![row.name, row.mac_address, row.external_id, String(row.id)]
      .some(value => String(value || '').toLowerCase().includes(query))) return false;
    return DEVICE_FILTERS.every(({ key }) => {
      const selected = filters[key] || [];
      if (key === skipField || !selected.length) return true;
      const values = key === 'preset' ? row.filterValues.preset : [row.filterValues[key]];
      return selected.some(value => values.includes(value));
    });
  }).sort((a, b) => Number(b.status === 'online') - Number(a.status === 'online')
    || (a.name || '').localeCompare(b.name || ''));
}

export function deviceFilterOptions(rows, filters, search, { voiceLabel, languageLabel }) {
  const accountKeys = new Map();
  rows.forEach(row => {
    const label = row.account_label || 'Chưa liên kết';
    if (!accountKeys.has(label)) accountKeys.set(label, new Set());
    accountKeys.get(label).add(row.filterValues.account);
  });
  return Object.fromEntries(DEVICE_FILTERS.map(field => {
    const choices = new Map();
    for (const row of rows) {
      const value = row.filterValues[field.key];
      if (field.key === 'preset') {
        const p = row.presetInfo;
        if (p.hasVariants) choices.set(p.groupKey, { value: p.groupKey,
          label: `${p.groupName} · Tất cả giọng (${row.current_language || 'en'}, ${row.llm_model || 'qwen'})`, group: true });
        choices.set(p.key, { value: p.key, label: p.name });
        continue;
      }
      let label = value;
      if (field.key === 'account') {
        label = row.account_label || 'Chưa liên kết';
        if ((accountKeys.get(label)?.size || 0) > 1) label += ` · #${row.account_id ?? value}`;
      } else if (field.key === 'voice') {
        label = value === 'vi_female' ? 'Hoài Mỹ (Nữ)' : value === 'vi_male' ? 'Nam Minh (Nam)' : voiceLabel(row.current_voice);
      } else if (field.key === 'language') label = languageLabel(value);
      else if (field.key === 'model') label = value.toUpperCase();
      if (value === MISSING) label = field.key === 'account' ? 'Chưa liên kết' : field.key === 'voice' ? 'Chưa thiết lập' : 'Chưa xác định';
      if (!choices.has(value)) choices.set(value, { value, label });
    }
    const eligible = filterDeviceRows(rows, filters, search, field.key);
    const counts = new Map();
    eligible.forEach(row => {
      const values = field.key === 'preset' ? row.filterValues.preset : [row.filterValues[field.key]];
      values.forEach(value => counts.set(value, (counts.get(value) || 0) + 1));
    });
    const options = [...choices.values()].map(option => ({ ...option, count: counts.get(option.value) || 0 }));
    const duplicates = new Map();
    options.forEach(o => duplicates.set(o.label, (duplicates.get(o.label) || 0) + 1));
    options.forEach(o => { if (duplicates.get(o.label) > 1) o.label += ` · ${o.value}`; });
    options.sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    return [field.key, options];
  }));
}
