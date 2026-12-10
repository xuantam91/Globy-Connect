import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { Globe, Mic, CheckCircle, RefreshCw, Cpu, Volume2, Sliders, Sun, Moon, ArrowLeft, Heart, Home, Sparkles, AlertTriangle } from 'lucide-react';

import { groupPresets } from '../utils/presets';
import { requestJson, QR_LOAD_OPTIONS } from '../utils/request';
import { QrLoadingNotice, QrLoadError } from '../components/QrLoading';

export default function QrLanding() {
  const navigate = useNavigate();
  const { mac: macParam } = useParams();
  const [searchParams] = useSearchParams();
  const mac = macParam || searchParams.get('mac') || '';

  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [deviceInfo, setDeviceInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionSlow, setConnectionSlow] = useState(false);
  const [applying, setApplying] = useState(false);
  const [success, setSuccess] = useState(false);

  const [presets, setPresets] = useState([]);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [presetsError, setPresetsError] = useState('');
  const [deviceError, setDeviceError] = useState('');
  const [customBaseId, setCustomBaseId] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailRetry, setDetailRetry] = useState(0);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [voicesLoading, setVoicesLoading] = useState(false);
  const [voicesError, setVoicesError] = useState('');
  const [voicesRetry, setVoicesRetry] = useState(0);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Advanced customization state
  const [llmModel, setLlmModel] = useState('qwen');
  const [language, setLanguage] = useState('en');
  const [ttsVoice, setTtsVoice] = useState('zh_female_shuangkuaisisi_moon_bigtts');
  const [ttsSpeechSpeed, setTtsSpeechSpeed] = useState('normal');
  const [asrSpeed, setAsrSpeed] = useState('slow');
  const [ttsPitch, setTtsPitch] = useState(0);
  const [extensions, setExtensions] = useState(['2', '104']);
  const [characterPrompt, setCharacterPrompt] = useState('');
  const [contribute, setContribute] = useState(true);
  const [contributedPresetName, setContributedPresetName] = useState('');
  const [contributorName, setContributorName] = useState('');
  const [showDetailSettings, setShowDetailSettings] = useState(false);

  const [languages, setLanguages] = useState([
    { code: 'vi', name: 'Tiếng Việt' }, { code: 'en', name: 'Tiếng Anh' },
    { code: 'zh', name: 'Tiếng Trung' }, { code: 'ja', name: 'Tiếng Nhật' }
  ]);
  const [voices, setVoices] = useState({
    vi: [{ id: 'vi-VN-HoaiMyNeural', name: 'Hoài Mỹ (Nữ)' }, { id: 'vi-VN-NamMinhNeural', name: 'Nam Minh (Nam)' }],
    en: [
      { id: 'zh_female_shuangkuaisisi_moon_bigtts', name: 'Skye (Nữ)' },
      { id: 'zh_male_jingqiangkanye_moon_bigtts', name: 'Harmony (Nam)' },
      { id: 'zh_female_mengyatou_mars_bigtts', name: 'Cutey (Trẻ em)' },
      { id: 'zh_male_shaonianzixin_moon_bigtts', name: 'Brayan (Thiếu niên)' },
      { id: 'zh_male_wennuanahu_moon_bigtts', name: 'Alvin (Nam)' }
    ],
    zh: [{ id: 'zh_female_wanwanxiaohe_moon_bigtts', name: '湾湾小何 (Nữ)' }, { id: 'zh_female_linjianvhai_moon_bigtts', name: '邻家女孩 (Nữ)' }],
    ja: [{ id: 'ja_female_1_v1', name: 'Sakura (Nữ)' }, { id: 'ja_male_1_v1', name: 'Kenji (Nam)' }]
  });

  const isConnecting = loading || presetsLoading;

  useEffect(() => {
    setConnectionSlow(false);
    if (!isConnecting) return;
    const timer = setTimeout(() => setConnectionSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [isConnecting]);

  useEffect(() => {
    if (selectedTemplate !== 'custom' || voicesLoaded) return;
    const controller = new AbortController();
    setVoicesLoading(true);
    setVoicesError('');
    requestJson('/api/voices', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      if (data.languages) setLanguages(data.languages);
      if (data.voices) setVoices(data.voices);
      setVoicesLoading(false);
      setVoicesLoaded(true);
    }).catch(() => {
      if (!controller.signal.aborted) setVoicesError('Chưa tải được danh sách giọng. Đang dùng danh sách có sẵn.');
    }).finally(() => {
      if (!controller.signal.aborted) setVoicesLoading(false);
    });
    return () => controller.abort();
  }, [selectedTemplate, voicesLoaded, voicesRetry]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Sync with system theme live changes if no user override is saved
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = (e) => {
      if (!localStorage.getItem('theme')) {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleSystemThemeChange);
    } else {
      mediaQuery.addListener(handleSystemThemeChange);
    }
    return () => {
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener('change', handleSystemThemeChange);
      } else {
        mediaQuery.removeListener(handleSystemThemeChange);
      }
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setDeviceInfo(null);
    setSelectedTemplate('');
    setCustomBaseId('');
    fetchDeviceStatus(controller.signal);
    fetchPresets(controller.signal);
    return () => controller.abort();
  }, [mac]);

  useEffect(() => {
    if (selectedTemplate !== 'custom' || !customBaseId) return;
    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError('');
    requestJson(`/api/presets/${encodeURIComponent(customBaseId)}/detail`, { signal: controller.signal }).then(({ data: preset }) => {
      if (controller.signal.aborted) return;
      setLlmModel(preset.llm_model || 'qwen');
      setLanguage(preset.language || 'en');
      setTtsVoice(preset.tts_voice || '');
      setTtsSpeechSpeed(preset.tts_speech_speed || 'normal');
      setAsrSpeed(preset.asr_speed || 'slow');
      setTtsPitch(preset.tts_pitch ?? 0);
      setExtensions(preset.mcp_endpoints || ['2', '104']);
      setCharacterPrompt(preset.character || '');
    }).catch(error => {
      if (!controller.signal.aborted) setDetailError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setDetailLoading(false);
    });
    return () => controller.abort();
  }, [selectedTemplate, customBaseId, detailRetry]);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('theme', nextTheme);
  };

  const fetchDeviceStatus = async (signal) => {
    setLoading(true);
    setDeviceError('');
    try {
      if (!mac) throw new Error('Thiếu mã thiết bị trong đường dẫn QR.');
      const data = await requestJson(`/api/devices/by-mac?mac=${encodeURIComponent(mac)}&include_preset=true`, { ...QR_LOAD_OPTIONS, signal });
      if (!signal?.aborted) setDeviceInfo(data.data);
    } catch (error) {
      if (!signal?.aborted) setDeviceError(error.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  const fetchPresets = async (signal) => {
    setPresetsLoading(true);
    setPresetsError('');
    try {
      const data = await requestJson('/api/presets?view=summary', { ...QR_LOAD_OPTIONS, signal });
      if (signal?.aborted) return;
      setPresets(data.data);
      setSelectedTemplate(selected => selected === 'custom' || data.data.some(p => String(p.id) === String(selected))
        ? selected : data.data[0]?.id || '');
    } catch (error) {
      if (!signal?.aborted) setPresetsError(error.message);
    } finally {
      if (!signal?.aborted) setPresetsLoading(false);
    }
  };

  const canApply = !applying && !loading && !!deviceInfo && !deviceError &&
    (selectedTemplate === 'custom'
      ? !detailLoading && !detailError && !!characterPrompt.trim() && !!ttsVoice && !!language && !!llmModel
      : !presetsLoading && !presetsError && presets.some(p => String(p.id) === String(selectedTemplate)));

  const handleApply = async () => {
    if (!canApply) return;
    setApplying(true);
    let payload = { mac_address: mac, template_id: selectedTemplate };
    if (selectedTemplate === 'custom') {
      payload = {
        ...payload,
        llm_model: llmModel, language, tts_voice: ttsVoice,
        tts_speech_speed: ttsSpeechSpeed, asr_speed: asrSpeed,
        tts_pitch: ttsPitch, mcp_endpoints: extensions,
        character: characterPrompt, contribute,
        preset_name: contributedPresetName,
        contributor: contributorName
      };
    }
    try {
      const res = await fetch('/api/qr/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        await fetchDeviceStatus();
        setSuccess(true);
      } else {
        alert(data.message || 'Không áp dụng được cấu hình.');
      }
    } catch {
      alert('Đã xảy ra lỗi khi gửi yêu cầu.');
    } finally {
      setApplying(false);
    }
  };

  const handleExtensionToggle = (id) => {
    setExtensions(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const models = [
    { id: 'xz-lite', name: 'Xiaozhi Lite' },
    { id: 'qwen', name: 'Qwen' },
    { id: 'deepseek', name: 'DeepSeek V4' },
    { id: 'doubao', name: 'DouBao Seed 2.0' },
    { id: 'gpt-5', name: 'GPT-5' }
  ];

  const speedOptions = ['slow', 'normal', 'fast'];
  const pitchOptions = [-2, 0, 2];

  // --- STYLES (mobile-first) ---
  const s = {
    page: {
      padding: '0', margin: '0 auto', maxWidth: '480px', height: '100vh',
      display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)',
      fontFamily: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
      overflow: 'hidden',
    },
    header: {
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      padding: '12px 16px', position: 'sticky', top: 0, zIndex: 10,
      background: 'var(--bg-primary)', borderBottom: '1px solid var(--border-color)',
    },
    backBtn: {
      background: 'transparent', border: 'none', color: 'var(--text-primary)',
      display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem',
      cursor: 'pointer', padding: '8px 4px',
    },
    themeBtn: {
      background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
      color: 'var(--text-primary)', padding: '8px', borderRadius: '50%', cursor: 'pointer',
    },
    deviceBar: {
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '12px 16px', margin: '0 16px 4px', borderRadius: '12px',
      background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
      marginTop: '12px',
    },
    deviceName: { fontSize: '0.95rem', fontWeight: 700, color: 'var(--primary)' },
    macLabel: {
      fontSize: '0.65rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.05)',
      padding: '3px 8px', borderRadius: '20px', border: '1px solid var(--border-color)',
      fontFamily: 'monospace',
    },
    sectionTitle: {
      fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600,
      padding: '12px 16px 8px', textTransform: 'uppercase', letterSpacing: '0.03em',
    },
    scrollArea: {
      flex: 1, overflowY: 'auto', padding: '0 12px 12px',
      WebkitOverflowScrolling: 'touch',
    },
    // Group card
    groupCard: (isSelected) => ({
      border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border-color)',
      background: isSelected ? 'rgba(99,102,241,0.08)' : 'var(--bg-secondary)',
      borderRadius: '14px', padding: '12px', marginBottom: '10px',
      transition: 'all 0.15s ease',
      boxShadow: isSelected ? '0 2px 12px rgba(99,102,241,0.15)' : 'none',
    }),
    groupHeader: {
      display: 'flex', alignItems: 'center', gap: '10px',
    },
    groupIcon: {
      fontSize: '1.6rem', width: '42px', height: '42px', display: 'flex',
      alignItems: 'center', justifyContent: 'center', borderRadius: '12px',
      background: 'rgba(99,102,241,0.1)', flexShrink: 0,
    },
    groupInfo: { flex: 1, minWidth: 0 },
    groupName: {
      fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)',
      lineHeight: 1.3, marginBottom: '2px',
    },
    groupDesc: {
      fontSize: '0.72rem', color: 'var(--text-secondary)', lineHeight: 1.4,
      display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
      overflow: 'hidden',
    },
    groupMeta: {
      display: 'flex', gap: '10px', fontSize: '0.65rem', color: 'var(--text-muted)',
      marginTop: '4px',
    },
    metaItem: { display: 'flex', alignItems: 'center', gap: '3px' },
    // Gender toggle pills
    genderRow: {
      display: 'flex', gap: '6px', marginTop: '10px',
    },
    genderPill: (active) => ({
      flex: 1, padding: '8px 0', borderRadius: '10px', textAlign: 'center',
      fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s ease',
      border: active ? '2px solid var(--primary)' : '1px solid var(--border-color)',
      background: active ? 'rgba(99,102,241,0.15)' : 'transparent',
      color: active ? 'var(--primary)' : 'var(--text-secondary)',
    }),
    // Single preset (no male/female variants)
    singleCard: (isSelected) => ({
      display: 'flex', alignItems: 'center', gap: '10px',
      border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border-color)',
      background: isSelected ? 'rgba(99,102,241,0.08)' : 'var(--bg-secondary)',
      borderRadius: '14px', padding: '12px', marginBottom: '10px',
      cursor: 'pointer', transition: 'all 0.15s ease',
      boxShadow: isSelected ? '0 2px 12px rgba(99,102,241,0.15)' : 'none',
    }),
    // Bottom action
    bottomBar: {
      padding: '12px 16px', borderTop: '1px solid var(--border-color)',
      background: 'var(--bg-primary)', position: 'sticky', bottom: 0, zIndex: 10,
    },
    applyBtn: (disabled) => ({
      width: '100%', background: 'linear-gradient(135deg, #6366f1, #10b981)',
      color: 'white', padding: '14px', borderRadius: '14px', fontWeight: 700,
      fontSize: '0.95rem', display: 'flex', justifyContent: 'center',
      alignItems: 'center', gap: '8px', border: 'none', cursor: 'pointer',
      boxShadow: '0 4px 20px rgba(99,102,241,0.3)',
      opacity: disabled ? 0.6 : 1, transition: 'opacity 0.2s',
    }),
    advancedLink: {
      background: 'transparent', border: 'none', color: 'var(--primary)',
      fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', padding: '8px',
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px',
      width: '100%', textDecoration: 'none',
    },
    footer: {
      textAlign: 'center', fontSize: '0.65rem', color: 'var(--text-muted)',
      padding: '8px 16px 16px',
    },
  };

  // --- RENDER ---
  if (!applying && !success && isConnecting) {
    return (
      <div className="qr-connecting" role="status" aria-label="Đang kết nối đến loa" style={{ ...s.page, justifyContent: 'center', alignItems: 'center', padding: '32px', textAlign: 'center' }}>
        <style>{`
          @keyframes sonarWave {
            0% { transform: scale(0.8); opacity: 0.8; }
            100% { transform: scale(2.2); opacity: 0; }
          }
          @keyframes iconPulse {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.15); }
          }
        `}</style>

        <div style={{ position: 'relative', width: '100px', height: '100px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '28px', margin: '0 auto 28px' }}>
          {/* Sonar waves pulsing outward */}
          <div style={{
            position: 'absolute', width: '100%', height: '100%',
            border: '2px solid var(--primary)',
            borderRadius: '50%',
            animation: 'sonarWave 2.4s infinite cubic-bezier(0.215, 0.610, 0.355, 1)'
          }}></div>
          <div style={{
            position: 'absolute', width: '100%', height: '100%',
            border: '2px solid #10b981',
            borderRadius: '50%',
            animation: 'sonarWave 2.4s infinite cubic-bezier(0.215, 0.610, 0.355, 1)',
            animationDelay: '1.2s'
          }}></div>

          {/* Center glowing speaker core */}
          <div style={{
            width: '56px', height: '56px',
            background: 'linear-gradient(135deg, var(--primary), #10b981)',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
            boxShadow: '0 4px 20px rgba(99,102,241,0.4)',
            animation: 'iconPulse 1.8s infinite ease-in-out'
          }}>
            <Volume2 size={24} style={{ color: 'white' }} />
          </div>
        </div>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: '8px' }}>Đang Tìm Kiếm Thiết Bị...</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
          {connectionSlow ? 'Kết nối lần đầu có thể mất thêm thời gian. Vui lòng giữ trang mở.' : 'Đang thiết lập kênh truyền kết nối đến loa.'}
        </p>
      </div>
    );
  }

  if (applying) {
    return (
      <div className="animated-fade-in" style={{ ...s.page, justifyContent: 'center', alignItems: 'center', padding: '32px', textAlign: 'center' }}>
        <style>{`
          @keyframes corePulse {
            0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(99, 102, 241, 0.6); }
            50% { transform: scale(1.1); box-shadow: 0 0 0 20px rgba(99, 102, 241, 0); }
            100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(99, 102, 241, 0); }
          }
          @keyframes orbitRotate {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}</style>
        
        <div style={{ position: 'relative', width: '120px', height: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '28px', margin: '0 auto 28px' }}>
          {/* Orbit rings */}
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            border: '2px dashed rgba(99, 102, 241, 0.3)',
            borderRadius: '50%',
            animation: 'orbitRotate 8s linear infinite'
          }}></div>
          <div style={{
            position: 'absolute', top: '10px', left: '10px', right: '10px', bottom: '10px',
            border: '2px dotted rgba(16, 185, 129, 0.4)',
            borderRadius: '50%',
            animation: 'orbitRotate 4s linear infinite reverse'
          }}></div>
          
          {/* Glowing AI Core */}
          <div style={{
            width: '64px', height: '64px',
            background: 'linear-gradient(135deg, #6366f1, #10b981)',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
            animation: 'corePulse 2s infinite ease-in-out',
            position: 'absolute', top: '28px', left: '28px'
          }}>
            <Cpu size={28} style={{ color: 'white' }} />
          </div>
        </div>

        <h3 style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '12px', background: 'linear-gradient(to right, #818cf8, #34d399)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          AI Đang Thiết Lập Cấu Hình... 🚀
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.6', maxWidth: '300px', margin: '0 auto' }}>
          Đang truyền dữ liệu đám mây và tối ưu hóa cấu hình giọng nói AI trên Loa. Vui lòng giữ kết nối.
        </p>
      </div>
    );
  }

  if (success) {
    return (
      <div className="animated-fade-in" style={{ ...s.page, justifyContent: 'center', alignItems: 'center', padding: '32px', textAlign: 'center' }}>
        <div style={{ background: 'rgba(16,185,129,0.1)', border: '2px solid #10b981', padding: '20px', borderRadius: '50%', marginBottom: '20px' }}>
          <CheckCircle size={56} style={{ stroke: '#10b981' }} />
        </div>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '8px' }}>Thành công! 🎉</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '28px', fontSize: '0.9rem', lineHeight: 1.6 }}>
          Loa <strong>{deviceInfo?.name || 'Xiaozhi'}</strong> đã sẵn sàng với cấu hình mới.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', alignItems: 'center' }}>
          <button
            onClick={() => { setSuccess(false); fetchPresets(); }}
            style={{ ...s.applyBtn(false), maxWidth: '300px', width: '100%' }}
          >
            Thay đổi cấu hình khác
          </button>
          <button
            onClick={() => {
              if (window.opener || window.history.length === 1) {
                window.close();
              } else {
                navigate('/');
              }
            }}
            style={{
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              padding: '12px 24px',
              borderRadius: '10px',
              fontWeight: 600,
              fontSize: '0.88rem',
              cursor: 'pointer',
              width: '100%',
              maxWidth: '300px',
              transition: 'all 0.3s ease'
            }}
            type="button"
          >
            Hoàn tất (Đóng lại) ✖
          </button>
        </div>
      </div>
    );
  }

  const groups = groupPresets(presets);
  const isCustom = selectedTemplate === 'custom';

  const langLabel = (code) => {
    const map = { vi: 'Việt', en: 'Anh', zh: 'Trung', ja: 'Nhật', ko: 'Hàn' };
    return map[code] || code;
  };

  const maskMacInText = (text) => {
    if (!text) return '';
    return text
      .replace(/([0-9a-fA-F]{2}[:-\s]?){5}[0-9a-fA-F]{2}/g, (m) => {
        const clean = m.replace(/[:-\s]/g, '');
        return `...${clean.slice(-4)}`;
      })
      .replace(/([0-9a-fA-F]{12})/g, (m) => `...${m.slice(-4)}`);
  };

  const getDevicePresetInfo = () => {
    if (!deviceInfo) return { name: 'Chưa thiết lập', lang: '', gender: '', genderDisplay: '' };

    const matched = deviceInfo.current_preset;

    let cleanMac = (mac || '').replace(/[:-\s]/g, '');
    let macSuffix = cleanMac.length >= 4 ? cleanMac.slice(-4) : cleanMac;

    let name = `User Config (${macSuffix})`;
    let lang = langLabel(deviceInfo.current_language);
    let rawGender = 'neutral';

    if (matched) {
      name = matched.name.replace(/\s*\((Nam|Nữ|Male|Female)\)\s*$/i, '').replace(/\s+/g, ' ').trim();
      rawGender = matched.gender || 'neutral';
    }

    // Comprehensive fallback gender detection
    if (!rawGender || rawGender === 'neutral') {
      const v = (deviceInfo.current_voice || (matched ? matched.tts_voice : '') || '').toLowerCase();
      const n = (matched ? matched.name : '').toLowerCase();
      if (
        n.includes('nữ') || n.includes('female') || n.includes('minh châu') ||
        v.includes('female') || v.includes('girl') || v.includes('lady') ||
        v.includes('hoaimy') || v.includes('wanwan') || v.includes('linjian') ||
        v.includes('shuangkuai') || v.includes('mengya')
      ) {
        rawGender = 'female';
      } else if (
        n.includes('nam') || n.includes('male') ||
        (v.includes('male') && !v.includes('female')) || v.includes('man') || v.includes('boy') ||
        v.includes('namminh') || v.includes('jingqiang') || v.includes('shaonian') || v.includes('wennuan')
      ) {
        rawGender = 'male';
      }
    }

    let gender = rawGender === 'male' ? 'Giọng Nam' : rawGender === 'female' ? 'Giọng Nữ' : 'Chung';
    let genderDisplay = rawGender === 'male' ? '👨' : rawGender === 'female' ? '👩' : '';

    return { name, lang, gender, genderDisplay };
  };

  const currentInfo = getDevicePresetInfo();

  return (
    <div style={s.page}>
      {/* Sticky header */}
      <div style={{
        ...s.header,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '10px 16px'
      }}>
        {/* Left: Home Button */}
        <button 
          onClick={() => navigate('/')} 
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            padding: '6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '50%'
          }}
          title="Về trang chủ"
        >
          <Home size={20} />
        </button>

        {/* Center: Title with AI Sparkles effect */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontWeight: 800,
          fontSize: '1.05rem',
          letterSpacing: '-0.3px',
          background: 'linear-gradient(135deg, #818cf8, #34d399)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
        }}>
          <Sparkles size={16} style={{ stroke: '#818cf8', fill: '#818cf8' }} />
          <span>Thiết lập cấu hình AI</span>
        </div>

        {/* Right: Theme Toggle */}
        <button onClick={toggleTheme} style={s.themeBtn}>
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>

      {/* Device info bar */}
      <div style={s.deviceBar}>
        <div>
          <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600, marginBottom: '2px' }}>Tên thiết bị</div>
          <div style={s.deviceName}>{deviceInfo?.name || 'Chưa có thông tin loa'}</div>
        </div>
        <span style={s.macLabel} title={`Full MAC: ${mac}`}>
          {mac ? (mac.length > 6 ? `...${mac.replace(/[:-\s]/g, '').slice(-4).toLowerCase()}` : mac) : ''}
        </span>
      </div>

      {deviceError && <QrLoadError message={deviceError} onRetry={() => fetchDeviceStatus()} />}

      {/* Current Configuration Card */}
      {deviceInfo && (
        <div style={{
          background: 'rgba(99, 102, 241, 0.06)',
          border: '1px solid var(--border-color)',
          borderRadius: '10px',
          padding: '10px 14px',
          margin: '0 16px 10px',
          fontSize: '0.78rem',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          color: 'var(--text-secondary)',
          flexShrink: 0
        }}>
          <Volume2 size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <span style={{ fontSize: '0.75rem', fontWeight: 500 }}>Đang dùng:</span>
          <strong style={{ color: 'var(--text-primary)' }}>{currentInfo.name}</strong>
          <span style={{ color: 'var(--text-muted)' }}>•</span>
          <strong style={{ color: 'var(--text-primary)' }}>{currentInfo.lang}</strong>
          {currentInfo.genderDisplay && (
            <>
              <span style={{ color: 'var(--text-muted)' }}>•</span>
              <span style={{ fontSize: '0.9rem', lineHeight: 1 }} title={currentInfo.gender}>
                {currentInfo.genderDisplay}
              </span>
            </>
          )}
        </div>
      )}

      {/* Presets list or custom form */}
      {!isCustom ? (
        <>
          <div style={s.sectionTitle}>Chọn chế độ:</div>
          <div style={s.scrollArea} aria-busy={presetsLoading}>
            {presetsError && <QrLoadError message={presetsError} onRetry={() => fetchPresets()} />}
            {!presetsLoading && !presetsError && groups.length === 0 && <p role="status">Chưa có cấu hình mẫu.</p>}
            {!presetsLoading && !presetsError && groups.map((group) => {
              const hasGenderVariants = group.variants.length > 1;
              const isGroupSelected = group.variants.some(v => String(v.id) === String(selectedTemplate));

              if (hasGenderVariants) {
                // Grouped card with gender toggle
                return (
                  <div key={group.key} data-preset-group={group.key} style={s.groupCard(isGroupSelected)}>
                    <div style={s.groupHeader}>
                      <div style={s.groupIcon}>{group.icon}</div>
                      <div style={s.groupInfo}>
                        <div style={s.groupName}>{group.baseName}</div>
                        <div style={s.groupDesc}>{maskMacInText(group.description)}</div>
                        <div style={s.groupMeta}>
                          <span style={s.metaItem}><Globe size={10} /> {langLabel(group.language)}</span>
                          <span style={s.metaItem}><Cpu size={10} /> {(group.model || '').toUpperCase()}</span>
                        </div>
                      </div>
                    </div>
                    <div style={s.genderRow}>
                      {group.variants.map(v => {
                        const isActive = String(v.id) === String(selectedTemplate);
                        const label = v.gender === 'male' ? '👨 Giọng Nam'
                          : v.gender === 'female' ? '👩 Giọng Nữ'
                          : v.name;
                        return (
                          <div
                            key={v.id}
                            onClick={() => setSelectedTemplate(v.id)}
                            style={s.genderPill(isActive)}
                          >
                            {label}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              } else {
                // Single variant card
                const variant = group.variants[0];
                const isActive = String(variant.id) === String(selectedTemplate);
                return (
                  <div
                    key={variant.id}
                    data-preset-group={group.key}
                    onClick={() => setSelectedTemplate(variant.id)}
                    style={s.singleCard(isActive)}
                  >
                    <div style={s.groupIcon}>{group.icon}</div>
                    <div style={s.groupInfo}>
                      <div style={s.groupName}>{group.baseName}</div>
                      <div style={s.groupDesc}>{maskMacInText(group.description)}</div>
                      <div style={s.groupMeta}>
                        <span style={s.metaItem}><Globe size={10} /> {langLabel(group.language)}</span>
                        <span style={s.metaItem}><Cpu size={10} /> {(group.model || '').toUpperCase()}</span>
                      </div>
                    </div>
                  </div>
                );
              }
            })}
          </div>
        </>
      ) : (
        /* ADVANCED CUSTOM FORM */
        <div style={{ ...s.scrollArea, padding: '12px 16px' }} aria-busy={detailLoading}>
          {detailLoading && <QrLoadingNotice label="Đang tải cấu hình chi tiết" />}
          {detailError && <QrLoadError message={detailError} onRetry={() => setDetailRetry(value => value + 1)} />}
          {voicesLoading && <p role="status" style={{ fontSize: '0.75rem' }}>Đang cập nhật danh sách giọng…</p>}
          {voicesError && <QrLoadError message={voicesError} onRetry={() => setVoicesRetry(value => value + 1)} />}
          <fieldset disabled={detailLoading || !!detailError} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: detailLoading || detailError ? 'none' : 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={s.sectionTitle}>Tùy chỉnh cấu hình AI:</div>

          {/* Row 1: Language & Voice side-by-side */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Ngôn ngữ</label>
              <select value={language} onChange={e => {
                setLanguage(e.target.value);
                const vl = voices[e.target.value] || [];
                if (vl.length > 0) setTtsVoice(vl[0].id);
              }} style={{ padding: '10px', fontSize: '0.85rem', borderRadius: '10px' }}>
                {!languages.some(l => l.code === language) && <option value={language}>{language.toUpperCase()}</option>}
                {languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Giọng nói</label>
              <select value={ttsVoice} onChange={e => setTtsVoice(e.target.value)} style={{ padding: '10px', fontSize: '0.85rem', borderRadius: '10px' }}>
                {ttsVoice && !(voices[language] || []).some(v => v.id === ttsVoice) && <option value={ttsVoice}>Giọng hiện tại</option>}
                {(voices[language] || []).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
          </div>

          {/* Row 2: Character Prompt (Large text area) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Prompt nhân vật (Mô tả tính cách & vai trò)</label>
            <textarea 
              rows="7" 
              value={characterPrompt} 
              onChange={e => setCharacterPrompt(e.target.value)}
              placeholder="Ví dụ: Bạn là một gia sư tiếng Anh vui vẻ, luôn đặt câu hỏi ngắn gọn..."
              style={{ 
                fontSize: '0.82rem', 
                lineHeight: '1.5',
                resize: 'vertical', 
                borderRadius: '10px', 
                padding: '12px',
                minHeight: '150px'
              }}
            />
          </div>

          {/* Row 3: Collapsible settings header */}
          <div 
            onClick={() => setShowDetailSettings(!showDetailSettings)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--primary)',
              marginTop: '4px',
              userSelect: 'none',
              transition: 'all 0.2s ease'
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sliders size={14} /> Điều chỉnh âm thanh & mô hình AI khác
            </span>
            <span>{showDetailSettings ? 'Ẩn cài đặt nâng cao ▴' : 'Hiện cài đặt nâng cao ▾'}</span>
          </div>

          {/* Collapsible Content */}
          {showDetailSettings && (
            <div className="animated-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '4px 0' }}>
              
              {/* AI Model selection */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Mô hình AI trí tuệ nhân tạo</label>
                <select value={llmModel} onChange={e => setLlmModel(e.target.value)} style={{ padding: '10px', fontSize: '0.85rem', borderRadius: '10px' }}>
                  {models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>

              {/* Speed/Pitch sliders */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', border: '1px solid var(--border-color)', padding: '12px', borderRadius: '12px', background: 'rgba(0,0,0,0.1)' }}>
                {[
                  { label: 'Nhận diện', icon: <Mic size={12} style={{ color: '#818cf8' }} />, value: speedOptions.indexOf(asrSpeed), setter: v => setAsrSpeed(speedOptions[v]), labels: ['Chậm', 'Thường', 'Nhanh'] },
                  { label: 'Tốc độ nói', icon: <Volume2 size={12} style={{ color: '#38bdf8' }} />, value: speedOptions.indexOf(ttsSpeechSpeed), setter: v => setTtsSpeechSpeed(speedOptions[v]), labels: ['Chậm', 'Thường', 'Nhanh'] },
                  { label: 'Cao độ', icon: <Sliders size={12} style={{ color: '#f43f5e' }} />, value: pitchOptions.indexOf(ttsPitch), setter: v => setTtsPitch(pitchOptions[v]), labels: ['Thấp', 'Thường', 'Cao'] },
                ].map((s, i) => (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.68rem', fontWeight: 600 }}>
                      {s.icon} <span>{s.label}</span>
                    </div>
                    <input type="range" min="0" max="2" step="1" value={s.value}
                      onChange={e => s.setter(parseInt(e.target.value))}
                      style={{ width: '100%', height: '4px', accentColor: 'var(--primary)' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.55rem', color: 'var(--text-muted)' }}>
                      {s.labels.map((l, j) => <span key={j}>{l}</span>)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Extensions */}
              <div style={{ border: '1px solid var(--border-color)', padding: '10px 12px', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '8px', background: 'rgba(0,0,0,0.1)' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Tiện ích mở rộng</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                  {[{ id: '2', label: '🌦️ Thời tiết' }, { id: '9', label: '🎶 Âm nhạc' }, { id: '104', label: '📚 Tri thức' }].map(ext => (
                    <label key={ext.id} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.78rem', cursor: 'pointer' }}>
                      <input type="checkbox" checked={extensions.includes(ext.id)} onChange={() => handleExtensionToggle(ext.id)} />
                      {ext.label}
                    </label>
                  ))}
                </div>
              </div>

            </div>
          )}

          {/* Row 4: Contribute */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
              <input type="checkbox" id="contributeCheck" checked={contribute}
                onChange={e => setContribute(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <label htmlFor="contributeCheck" style={{ fontSize: '0.78rem', color: 'var(--text-primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                <Heart size={12} style={{ fill: contribute ? '#ef4444' : 'none', stroke: '#ef4444' }} />
                Đóng góp cấu hình này cho cộng đồng
              </label>
            </div>

            {contribute && (
              <div className="animated-fade-in" style={{ 
                display: 'grid', 
                gridTemplateColumns: '1fr 1fr', 
                gap: '10px', 
                background: 'rgba(99,102,241,0.06)', 
                padding: '12px', 
                borderRadius: '12px', 
                border: '1px dashed rgba(99,102,241,0.25)' 
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Tên cấu hình mẫu</label>
                  <input 
                    type="text" 
                    placeholder="Ví dụ: Luyện nói IELTS..." 
                    value={contributedPresetName} 
                    onChange={e => setContributedPresetName(e.target.value)} 
                    style={{ 
                      padding: '8px 10px', 
                      fontSize: '0.8rem', 
                      borderRadius: '8px', 
                      border: '1px solid var(--border-color)', 
                      background: 'rgba(0,0,0,0.2)', 
                      color: 'var(--text-primary)' 
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Tên người đóng góp</label>
                  <input 
                    type="text" 
                    placeholder="Tên của bạn..." 
                    value={contributorName} 
                    onChange={e => setContributorName(e.target.value)} 
                    style={{ 
                      padding: '8px 10px', 
                      fontSize: '0.8rem', 
                      borderRadius: '8px', 
                      border: '1px solid var(--border-color)', 
                      background: 'rgba(0,0,0,0.2)', 
                      color: 'var(--text-primary)' 
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          </fieldset>
        </div>
      )}

      {/* Bottom action bar */}
      <div style={s.bottomBar}>
        <button
          onClick={() => {
            if (!isCustom) {
              setCustomBaseId(selectedTemplate);
              setDetailError('');
              setDetailLoading(!!selectedTemplate);
              setSelectedTemplate('custom');
            }
            else setSelectedTemplate(presets.length > 0 ? presets[0].id : '');
          }}
          style={s.advancedLink}
        >
          <Sliders size={13} />
          {isCustom ? '← Quay lại cấu hình mẫu' : 'Tùy chỉnh nâng cao'}
        </button>
        <button onClick={handleApply} disabled={!canApply} style={s.applyBtn(!canApply)}>
          {applying ? (
            <><RefreshCw size={18} style={{ animation: 'spin 1s linear infinite' }} /> Đang áp dụng...</>
          ) : (
            '✨ Áp dụng cấu hình'
          )}
        </button>
      </div>

      <div style={{
        ...s.footer,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px'
      }}>
        <span>&copy; {new Date().getFullYear()} Globy AI Connect</span>
        <span style={{
          background: 'rgba(99, 102, 241, 0.1)',
          color: '#6366f1',
          padding: '2px 8px',
          borderRadius: '12px',
          fontSize: '0.7rem',
          fontWeight: 600,
          border: '1px solid rgba(99, 102, 241, 0.2)'
        }}>
          v1.1.1
        </span>
      </div>
    </div>
  );
}
