export const CONFIG_FIELDS = [
  { key: 'llm_model', label: 'Mô hình AI' }, { key: 'language', label: 'Ngôn ngữ' },
  { key: 'tts_voice', label: 'Giọng nói' }, { key: 'character', label: 'Prompt / mô tả nhân vật' },
  { key: 'asr_speed', label: 'Tốc độ nhận giọng' }, { key: 'tts_speech_speed', label: 'Tốc độ nói' },
  { key: 'tts_pitch', label: 'Cao độ' }, { key: 'mcp_endpoints', label: 'Extensions' },
];

export function selectedChanges(values, enabled) {
  return Object.fromEntries(CONFIG_FIELDS.filter(field => enabled[field.key]).map(({ key }) => [
    key, Array.isArray(values[key]) ? [...values[key]] : values[key],
  ]));
}
