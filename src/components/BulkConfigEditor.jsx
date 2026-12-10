import React, { useEffect, useRef, useState } from 'react';
import { FileText, RefreshCw, Sliders } from 'lucide-react';
import { CONFIG_FIELDS, selectedChanges } from '../utils/configChanges';
import { requestJson } from '../utils/request';

const initialValues = () => ({ llm_model: 'qwen', language: 'en', tts_voice: 'zh_female_shuangkuaisisi_moon_bigtts', character: '',
  asr_speed: 'slow', tts_speech_speed: 'normal', tts_pitch: 0, mcp_endpoints: ['2', '104'] });

export default function BulkConfigEditor({ selectedDevices, models, languages, voices, presets, busy, onSubmit,
  onRequestVoices, presetsLoading = false, presetsError = '', onRetryPresets }) {
  const [values, setValues] = useState(initialValues);
  const [enabled, setEnabled] = useState({});
  const [preset, setPreset] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [sourceBusy, setSourceBusy] = useState(false);
  const [presetBusy, setPresetBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const presetRequest = useRef(null);
  const singleId = selectedDevices.length === 1 ? selectedDevices[0].id : null;
  const loading = sourceBusy || presetBusy;
  const changes = selectedChanges(values, enabled);
  const count = Object.keys(changes).length;
  const valid = count > 0 && !['llm_model', 'language', 'tts_voice'].some(key => enabled[key] && !String(values[key] || '').trim())
    && (!enabled.tts_pitch || Number.isInteger(values.tts_pitch) && values.tts_pitch >= -20 && values.tts_pitch <= 20);
  const allVoices = [...new Map(Object.entries(voices).flatMap(([language, list]) => list.map(voice => [voice.id, { ...voice, language }]))).values()];

  useEffect(() => () => presetRequest.current?.abort(), []);
  useEffect(() => { if (enabled.tts_voice) onRequestVoices?.(); }, [enabled.tts_voice]);
  useEffect(() => {
    if (!singleId || preset || Object.values(enabled).some(Boolean)) { setSourceBusy(false); return; }
    const controller = new AbortController();
    setSourceBusy(true);
    setError('');
    requestJson(`/api/devices/${singleId}/detail`, { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setValues({ llm_model: data.llm_model ?? 'qwen', language: data.current_language ?? 'en', tts_voice: data.current_voice ?? '',
        character: data.ai_prompt_template ?? '', asr_speed: data.asr_speed ?? 'slow',
        tts_speech_speed: data.tts_speech_speed ?? 'normal', tts_pitch: data.tts_pitch ?? 0, mcp_endpoints: data.mcp_endpoints ?? [] });
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setSourceBusy(false); });
    return () => controller.abort();
  }, [singleId, retry]);

  const choosePreset = async id => {
    presetRequest.current?.abort();
    setPreset(id);
    setError('');
    if (!id) { setPresetBusy(false); return; }
    const controller = new AbortController();
    presetRequest.current = controller;
    setPresetBusy(true);
    try {
      const known = presets.find(p => String(p.id) === String(id));
      const data = known && 'character' in known ? known : (await requestJson(`/api/presets/${encodeURIComponent(id)}/detail`, { signal: controller.signal })).data;
      if (!controller.signal.aborted) setValues({ llm_model: data.llm_model ?? 'qwen', language: data.language ?? 'en',
        tts_voice: data.tts_voice ?? '', character: data.character ?? '', asr_speed: data.asr_speed ?? 'slow',
        tts_speech_speed: data.tts_speech_speed ?? 'normal', tts_pitch: data.tts_pitch ?? 0, mcp_endpoints: data.mcp_endpoints ?? [] });
    } catch (error) { if (!controller.signal.aborted) setError(error.message); }
    finally { if (!controller.signal.aborted) setPresetBusy(false); }
  };

  const setValue = (key, value) => setValues(values => ({ ...values, [key]: value }));
  const label = key => CONFIG_FIELDS.find(field => field.key === key).label;
  const field = (key, control) => <div className="admin-change-field" key={key}>
    <label className="admin-change-label"><input type="checkbox" aria-label={`Thay đổi ${label(key)}`} checked={!!enabled[key]}
      onChange={event => setEnabled({ ...enabled, [key]: event.target.checked })} />{label(key)}
      {!enabled[key] && <small>Giữ nguyên</small>}</label>
    <fieldset disabled={!enabled[key]} className={!enabled[key] ? 'admin-change-control unchanged' : 'admin-change-control'}>{control}</fieldset>
  </div>;
  return <form onSubmit={event => { event.preventDefault(); if (!busy && !loading && !error && valid) onSubmit(event, changes); }} className="admin-bulk-editor">
    <fieldset disabled={busy || loading} className="admin-bulk-editor-fieldset">
      <div className="admin-bulk-editor-scroll custom-scroll">
        <div className="admin-bulk-target">Đang thiết lập cho <strong>{selectedDevices.length}</strong> thiết bị đã chọn.</div>
        {loading && <p role="status" className="admin-editor-loading"><RefreshCw size={14} /> Đang tải giá trị cấu hình…</p>}
        {error && <div role="alert" className="admin-editor-error">{error}<button type="button" onClick={() => preset ? choosePreset(preset) : setRetry(value => value + 1)}>Thử lại</button></div>}
        <label className="admin-change-field">Chọn nhanh cấu hình mẫu (Presets)
          <select aria-label="Chọn preset làm nguồn giá trị" disabled={presetsLoading} value={preset} onChange={event => choosePreset(event.target.value)}>
            <option value="">-- Tùy chỉnh (Custom) --</option>
            {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select><small>Preset điền sẵn giá trị. Chỉ mục được đánh dấu mới cập nhật.</small>
        </label>
        {presetsError && <div className="admin-editor-error" role="alert">{presetsError}<button type="button" onClick={onRetryPresets}>Thử lại tải preset</button></div>}
        <div className="admin-change-actions"><button type="button" onClick={() => setEnabled(Object.fromEntries(CONFIG_FIELDS.map(f => [f.key, true])))}>Chọn tất cả thông số</button>
          <button type="button" onClick={() => setEnabled({})}>Bỏ chọn tất cả thông số</button></div>
        <div className="admin-change-grid">
          {field('llm_model', <select aria-label="Giá trị Mô hình AI" value={values.llm_model} onChange={event => setValue('llm_model', event.target.value)}>
            {!models.some(m => m.id === values.llm_model) && <option value={values.llm_model}>{values.llm_model}</option>}
            {models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
          </select>)}
          {field('language', <select aria-label="Giá trị Ngôn ngữ" value={values.language} onChange={event => setValue('language', event.target.value)}>
            {!languages.some(l => l.code === values.language) && <option value={values.language}>{values.language}</option>}
            {languages.map(language => <option key={language.code} value={language.code}>{language.name}</option>)}
          </select>)}
        </div>
        {field('tts_voice', <select aria-label="Giá trị Giọng nói" value={values.tts_voice} onChange={event => setValue('tts_voice', event.target.value)}>
          {!allVoices.some(v => v.id === values.tts_voice) && <option value={values.tts_voice}>{values.tts_voice || 'Chọn giọng nói'}</option>}
          {allVoices.map(voice => <option key={voice.id} value={voice.id}>{voice.name} · {voice.language.toUpperCase()}</option>)}
        </select>)}
        <button type="button" className="admin-advanced-toggle" onClick={() => setAdvanced(value => !value)}><Sliders size={14} />{advanced ? 'Ẩn cấu hình nâng cao' : 'Hiện cấu hình nâng cao (Prompt, Voice, Extensions)'}</button>
        {advanced && <>
          {field('character', <textarea aria-label="Giá trị Prompt / mô tả nhân vật" rows={4} value={values.character} placeholder="Nhập prompt mới…" onChange={event => setValue('character', event.target.value)} />)}
          <div className="admin-change-grid">
            {['asr_speed', 'tts_speech_speed'].map(key => field(key, <select aria-label={`Giá trị ${label(key)}`} value={values[key]} onChange={event => setValue(key, event.target.value)}>
              <option value="slow">Chậm</option><option value="normal">Bình thường</option><option value="fast">Nhanh</option>
            </select>))}
          </div>
          {field('tts_pitch', <input type="number" min={-20} max={20} step={1} aria-label="Giá trị Cao độ" value={values.tts_pitch} onChange={event => setValue('tts_pitch', event.target.value === '' ? '' : Number(event.target.value))} />)}
          {field('mcp_endpoints', <div className="admin-extension-options">{[...new Set(['2', '9', '104', ...values.mcp_endpoints])].map(id => <label key={id}>
            <input type="checkbox" checked={values.mcp_endpoints.includes(id)} onChange={event => setValue('mcp_endpoints', event.target.checked ? [...values.mcp_endpoints, id] : values.mcp_endpoints.filter(value => value !== id))} />
            {{ '2': 'Thời tiết', '9': 'Âm nhạc', '104': 'Cơ sở tri thức' }[id] || `Tiện ích ${id}`}
          </label>)}</div>)}
        </>}
      </div>
      <div className="admin-change-summary" aria-live="polite">{count ? `Thay đổi: ${CONFIG_FIELDS.filter(f => enabled[f.key]).map(f => f.label).join(', ')}. Các mục khác giữ nguyên theo từng loa.` : 'Đánh dấu ít nhất một thông số muốn thay đổi.'}</div>
      <button type="submit" disabled={!valid || !!error} className="admin-apply-config"><FileText size={18} />Đổ cấu hình xuống Loa</button>
    </fieldset>
  </form>;
}
