import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { DEVICE_FILTERS } from '../utils/deviceFilters';

export default function DeviceFilters({ filters, options, onChange, onClear, disabled }) {
  const [open, setOpen] = useState(null);
  const [queries, setQueries] = useState({});
  const root = useRef(null);
  const search = useRef(null);
  useEffect(() => {
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(null); };
    const escape = event => {
      if (event.key === 'Escape' && open) {
        root.current?.querySelector(`[data-filter-trigger="${open}"]`)?.focus();
        setOpen(null);
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  useEffect(() => { if (open) search.current?.focus(); }, [open]);
  return (
    <div className="admin-device-filters" id="admin-device-filters" ref={root} aria-label="Bộ lọc thiết bị">
      <div className="admin-filter-grid">
        {DEVICE_FILTERS.map(field => {
          const selected = filters[field.key];
          const list = options[field.key] || [];
          const chosen = list.find(o => o.value === selected[0]);
          return (
            <div className="admin-filter-field" key={field.key}>
              <button type="button" data-filter-trigger={field.key} aria-label={`Lọc ${field.label}`}
                aria-expanded={open === field.key} aria-controls={`admin-filter-${field.key}`}
                className={`admin-filter-trigger ${selected.length ? 'has-filter' : ''}`} disabled={disabled}
                onClick={() => setOpen(open === field.key ? null : field.key)}>
                <span>{field.label}{selected.length ? `: ${selected.length === 1 ? chosen?.label || selected[0] : `${selected.length} giá trị`}` : ''}</span>
                <ChevronDown size={14} />
              </button>
              {open === field.key && (
                <div className="admin-filter-popover" id={`admin-filter-${field.key}`}>
                  <input ref={search} type="search" aria-label={`Tìm trong bộ lọc ${field.label}`}
                    placeholder={`Tìm ${field.label.toLowerCase()}…`} value={queries[field.key] || ''}
                    onChange={event => setQueries({ ...queries, [field.key]: event.target.value })} disabled={disabled} />
                  <div className="admin-filter-options">
                    {list.filter(o => o.label.toLowerCase().includes((queries[field.key] || '').toLowerCase())).map(option => (
                      <label key={option.value} className={option.group ? 'admin-filter-group-option' : ''}>
                        <input type="checkbox" disabled={disabled} checked={selected.includes(option.value)}
                          onChange={event => onChange(field.key, event.target.checked ? [...selected, option.value] : selected.filter(v => v !== option.value))} />
                        <span>{option.label}</span><small>{option.count}</small>
                      </label>
                    ))}
                    {list.length === 0 && <p>Chưa có dữ liệu.</p>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="admin-filter-chips">
        {DEVICE_FILTERS.flatMap(field => filters[field.key].map(value => (
          <button type="button" key={`${field.key}:${value}`} disabled={disabled}
            aria-label={`Bỏ lọc ${field.label}: ${options[field.key]?.find(o => o.value === value)?.label || value}`}
            onClick={() => onChange(field.key, filters[field.key].filter(v => v !== value))}>
            {field.label}: {options[field.key]?.find(o => o.value === value)?.label || value}<X size={11} />
          </button>
        )))}
        <button type="button" className="admin-clear-filters" onClick={onClear} disabled={disabled}>Xóa bộ lọc</button>
      </div>
    </div>
  );
}
