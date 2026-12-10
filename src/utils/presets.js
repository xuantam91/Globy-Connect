// Both screens use this grouping contract; the API supplies the group order.
export function groupPresets(presets) {
  const groups = new Map();
  for (const p of presets) {
    const baseName = p.name.replace(/\s*\((Nam|Nữ|Male|Female)\)\s*$/i, '').replace(/\s+/g, ' ').trim();
    const source = p.source || 'admin';
    const key = JSON.stringify([source, baseName, p.language, p.llm_model]);
    if (!groups.has(key)) {
      groups.set(key, { key, baseName, source, icon: p.icon || '✨', description: p.description || '', language: p.language, model: p.llm_model, variants: [] });
    }
    let gender = p.gender;
    if (!gender || gender === 'neutral') {
      gender = /\((nam|male)\)\s*$/i.test(p.name) ? 'male'
        : /\((nữ|female)\)\s*$/i.test(p.name) ? 'female' : 'neutral';
    }
    groups.get(key).variants.push({ ...p, gender });
  }
  return [...groups.values()];
}

export function movePresetGroup(presets, groupKey, targetPosition) {
  const groups = groupPresets(presets);
  const adminGroups = groups.filter(g => g.source === 'admin');
  const index = adminGroups.findIndex(g => g.key === groupKey);
  if (index < 0 || !Number.isInteger(targetPosition) || targetPosition < 0 || targetPosition >= adminGroups.length) return null;
  const [group] = adminGroups.splice(index, 1);
  adminGroups.splice(targetPosition, 0, group);
  return [...adminGroups, ...groups.filter(g => g.source === 'user')].flatMap(g => g.variants);
}
