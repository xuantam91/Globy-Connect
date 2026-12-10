import React, { useState, useEffect, useRef, useMemo } from 'react';
import { groupPresets, movePresetGroup } from '../utils/presets';
import DeviceFilters from '../components/DeviceFilters';
import { emptyDeviceFilters, prepareDeviceRows, filterDeviceRows, deviceFilterOptions } from '../utils/deviceFilters';
import { runBulkConfig } from '../utils/bulkConfig';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Search, Filter, Sliders, Cpu, Globe, Volume2, QrCode, CheckCircle, FileText, Trash2, ChevronDown, ChevronUp, Music as MusicIcon, Cloud, BookOpen, AlertCircle, Mic, Sun, Moon, Upload, Plus, Layers, ArrowLeft, Code, ShieldCheck, Edit2, Check, X } from 'lucide-react';

const presetActionStyle = { background: 'rgba(99,102,241,0.12)', color: 'var(--text-primary)', padding: '5px 8px', borderRadius: '5px', fontSize: '0.72rem', border: 'none', cursor: 'pointer' };

export default function AdminDashboard() {
  const navigate = useNavigate();
  
  useEffect(() => {
    const token = localStorage.getItem('admin_token');
    if (token !== 'xiaozhi-admin-session-token') {
      alert('Vui lòng đăng nhập bằng mật khẩu quản trị trước!');
      navigate('/');
    }
  }, [navigate]);

  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [devices, setDevices] = useState([]);
  const [search, setSearch] = useState('');
  const [deviceFilters, setDeviceFilters] = useState(emptyDeviceFilters);
  const [showDeviceFilters, setShowDeviceFilters] = useState(false);
  const [isApplyingConfig, setIsApplyingConfig] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(null);
  const [bulkResult, setBulkResult] = useState(null);
  const bulkController = useRef(null);
  const selectPageRef = useRef(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState('config'); // config | presets | accounts
  
  // Accounts state
  const [accounts, setAccounts] = useState([]);
  const [newAccountLabel, setNewAccountLabel] = useState('');
  const [newAccountToken, setNewAccountToken] = useState('');
  const [checkingAccounts, setCheckingAccounts] = useState({});
  const [tokenStatuses, setTokenStatuses] = useState({});
  const [editingAccount, setEditingAccount] = useState(null);
  const [updatingAccount, setUpdatingAccount] = useState(false);

  // Presets Database State
  const [presets, setPresets] = useState([]);
  const [savingPresetOrder, setSavingPresetOrder] = useState(false);
  const presetNameRef = useRef(null);
  const presetGroups = groupPresets(presets);
  const adminPresetGroups = presetGroups.filter(g => g.source === 'admin');
  const [selectedPreset, setSelectedPreset] = useState('');

  // Supabase Configuration State
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseKey, setSupabaseKey] = useState('');
  const [hasSupabaseKey, setHasSupabaseKey] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [showSqlScript, setShowSqlScript] = useState(false);

  // Admin Change Password State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Pagination & Layout States
  const [currentPage, setCurrentPage] = useState(1);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  // Admin Preset Creator Form State
  const [presetFormMode, setPresetFormMode] = useState('create'); // 'create' | 'edit'
  const [editingPresetId, setEditingPresetId] = useState(null);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetDesc, setNewPresetDesc] = useState('');
  const [presetIcon, setPresetIcon] = useState('✨');
  const [presetLlmModel, setPresetLlmModel] = useState('qwen');
  const [presetLanguage, setPresetLanguage] = useState('en');
  const [presetTtsVoice, setPresetTtsVoice] = useState('zh_female_shuangkuaisisi_moon_bigtts');
  const [presetTtsSpeechSpeed, setPresetTtsSpeechSpeed] = useState('normal');
  const [presetAsrSpeed, setPresetAsrSpeed] = useState('slow');
  const [presetTtsPitch, setPresetTtsPitch] = useState(0);
  const [presetExtensions, setPresetExtensions] = useState(['2', '104']);
  const [presetCharacterPrompt, setPresetCharacterPrompt] = useState('You are Lily, a friendly teacher...');
  const [presetGender, setPresetGender] = useState('neutral');
  const [showPresetAdvancedOptions, setShowPresetAdvancedOptions] = useState(false);
  const [showPresetVoiceSettings, setShowPresetVoiceSettings] = useState(true);
  const [viewingPreset, setViewingPreset] = useState(null);

  // AI Configuration Form State
  const [llmModel, setLlmModel] = useState('qwen');
  const [language, setLanguage] = useState('en');
  const [ttsVoice, setTtsVoice] = useState('zh_female_shuangkuaisisi_moon_bigtts');
  const [ttsSpeechSpeed, setTtsSpeechSpeed] = useState('normal'); // slow | normal | fast
  
  // Voice Settings (Sliders)
  const [asrSpeed, setAsrSpeed] = useState('slow'); // slow | normal | fast
  const [ttsPitch, setTtsPitch] = useState(0); // -2 (Low), 0 (Standard), 2 (High)
  const [showVoiceSettings, setShowVoiceSettings] = useState(true);

  // Extensions (Weather: 2, Music: 9, Knowledge base: 104)
  const [extensions, setExtensions] = useState(['2', '104']); // Default: music (9) is unchecked

  const [characterPrompt, setCharacterPrompt] = useState(
    `Your name is Lily. You are a friendly, patient, and native English teacher.\nSpeak in short, clear, and simple sentences.\nAlways keep the conversation going with a follow-up question.`
  );

  // Status message
  const [notification, setNotification] = useState(null);
  const [selectedQrCode, setSelectedQrCode] = useState(null);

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

  const deviceRows = useMemo(() => prepareDeviceRows(devices, presets), [devices, presets]);
  const filteredDevices = useMemo(() => filterDeviceRows(deviceRows, deviceFilters, search), [deviceRows, deviceFilters, search]);
  const devicesPerPage = 4;
  const totalPages = Math.max(1, Math.ceil(filteredDevices.length / devicesPerPage));
  const visiblePage = Math.min(currentPage, totalPages);
  const currentDevices = filteredDevices.slice((visiblePage - 1) * devicesPerPage, visiblePage * devicesPerPage);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const activeFilterCount = Object.values(deviceFilters).filter(values => values.length > 0).length;
  const pageSelectedCount = currentDevices.filter(device => selectedSet.has(device.id)).length;

  useEffect(() => () => bulkController.current?.abort(), []);
  useEffect(() => { setCurrentPage(page => Math.min(page, totalPages)); }, [totalPages]);
  useEffect(() => {
    if (selectPageRef.current) selectPageRef.current.indeterminate = pageSelectedCount > 0 && pageSelectedCount < currentDevices.length;
  }, [pageSelectedCount, currentDevices.length, activeTab]);
  useEffect(() => {
    if (isApplyingConfig) return;
    const allowed = new Set(filteredDevices.map(device => device.id));
    setSelectedIds(ids => {
      const kept = ids.filter(id => allowed.has(id));
      return kept.length === ids.length ? ids : kept;
    });
  }, [filteredDevices, isApplyingConfig]);

  useEffect(() => {
    const fetchVoices = async () => {
      try {
        const res = await fetch('/api/voices');
        const data = await res.json();
        if (data.success) {
          if (data.languages) setLanguages(data.languages);
          if (data.voices) setVoices(data.voices);
        }
      } catch (err) {
        console.error('Failed to fetch voices:', err);
      }
    };
    fetchVoices();
  }, []);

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
    fetchDevices();
    fetchAccounts();
    fetchPresets();
    fetchSettings();
  }, []);

  // Autofill form if exactly one device is selected
  useEffect(() => {
    if (isApplyingConfig || bulkResult) return;
    if (selectedIds.length === 1) {
      const d = devices.find(x => x.id === selectedIds[0]);
      if (d) {
        setLlmModel(d.llm_model || 'qwen');
        setLanguage(d.current_language || 'en');
        setTtsVoice(d.current_voice || '');
        setTtsSpeechSpeed(d.tts_speech_speed || 'normal');
        setAsrSpeed(d.asr_speed || 'slow');
        setTtsPitch(d.tts_pitch !== undefined ? d.tts_pitch : 0);
        
        let mcpList = ['2', '104'];
        try {
          if (d.mcp_endpoints_json) {
            mcpList = JSON.parse(d.mcp_endpoints_json);
          } else if (d.mcp_endpoints) {
            mcpList = d.mcp_endpoints;
          }
        } catch(e) {}
        setExtensions(mcpList);
        setCharacterPrompt(d.ai_prompt_template || '');
        
        // Find matching preset based on character prompt, voice and language
        const dPrompt = (d.ai_prompt_template || '').trim().toLowerCase();
        let matched = presets.find(p => {
          const pPrompt = (p.character || '').trim().toLowerCase();
          return p.tts_voice === d.current_voice && p.language === d.current_language && pPrompt && dPrompt && pPrompt === dPrompt;
        });
        if (!matched) {
          matched = presets.find(p => p.tts_voice === d.current_voice && p.language === d.current_language);
        }
        setSelectedPreset(matched ? matched.id : ''); 
      }
    }
  }, [selectedIds, devices, presets, isApplyingConfig, bulkResult]);

  const getAccountRole = (token) => {
    if (!token) return 'user';
    if (token.startsWith('mock')) return 'user';
    try {
      const parts = token.replace('Bearer ', '').trim().split('.');
      if (parts.length < 2) return 'user';
      const base64Url = parts[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
          return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      const parsed = JSON.parse(jsonPayload);
      return parsed.role || 'user';
    } catch (e) {
      return 'user';
    }
  };

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('theme', nextTheme);
  };

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  };

  const fetchDevices = async () => {
    try {
      const res = await fetch('/api/devices');
      const data = await res.json();
      if (data.success) {
        setDevices(data.data);
      }
    } catch (err) {
      console.error('Failed to fetch devices:', err);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      if (data.success) {
        setSupabaseUrl(data.data.supabase_url || '');
        setHasSupabaseKey(data.data.has_key);
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supabase_url: supabaseUrl,
          supabase_key: supabaseKey || undefined
        })
      });
      const data = await res.json();
      if (data.success) {
        showNotification(data.message || 'Đã lưu cấu hình Supabase!');
        setSupabaseKey('');
        fetchSettings();
      } else {
        alert(data.detail || 'Lỗi lưu cấu hình.');
      }
    } catch (err) {
      alert('Không thể kết nối đến máy chủ.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) return;
    if (newPassword !== confirmPassword) {
      alert('Mật khẩu mới và xác nhận mật khẩu không trùng khớp!');
      return;
    }
    
    setChangingPassword(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword
        })
      });
      const data = await res.json();
      if (data.success) {
        showNotification(data.message || 'Đã đổi mật khẩu thành công!');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        alert(data.message || 'Lỗi đổi mật khẩu.');
      }
    } catch (err) {
      alert('Không thể kết nối đến máy chủ.');
    } finally {
      setChangingPassword(false);
    }
  };

  const fetchAccounts = async () => {
    try {
      const res = await fetch('/api/accounts');
      const data = await res.json();
      if (data.success) {
        setAccounts(data.data);
      }
    } catch (err) {
      console.error('Failed to fetch accounts:', err);
    }
  };

  const fetchPresets = async () => {
    try {
      const res = await fetch('/api/presets');
      const data = await res.json();
      if (data.success) {
        setPresets(data.data);
      }
    } catch (err) {
      console.error('Failed to fetch presets:', err);
    }
  };

  const handleSync = async () => {
    if (isApplyingConfig) return;
    setIsSyncing(true);
    showNotification('Đang đồng bộ dữ liệu từ Xiaozhi...', 'info');
    try {
      const res = await fetch('/api/devices/sync', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showNotification(`Đồng bộ thành công! Đã cập nhật ${data.records_fetched || 0} thiết bị.`);
        fetchDevices();
      } else {
        showNotification(data.message || 'Đồng bộ thất bại.', 'error');
      }
    } catch (err) {
      showNotification('Lỗi kết nối khi đồng bộ.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const resetDeviceSelection = () => {
    if (selectedIds.length) showNotification('Đã bỏ lựa chọn cũ khi thay đổi điều kiện lọc.', 'info');
    setSelectedIds([]);
    setBulkResult(null);
    setBulkProgress(null);
    setCurrentPage(1);
  };

  const handleDeviceFilter = (key, values) => {
    if (isApplyingConfig) return;
    setDeviceFilters(filters => ({ ...filters, [key]: values }));
    resetDeviceSelection();
  };

  const handleDeviceSearch = (value) => {
    if (isApplyingConfig) return;
    setSearch(value);
    resetDeviceSelection();
  };

  const handleSelectAll = (event) => {
    if (isApplyingConfig) return;
    const pageIds = currentDevices.map(device => device.id);
    setSelectedIds(ids => event.target.checked ? [...new Set([...ids, ...pageIds])] : ids.filter(id => !pageIds.includes(id)));
    setBulkResult(null);
  };

  const handleSelectDevice = (id) => {
    if (isApplyingConfig) return;
    setSelectedIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
    setBulkResult(null);
  };

  const handlePresetChange = (presetId) => {
    setSelectedPreset(presetId);
    if (presetId) {
      const p = presets.find(x => x.id === presetId);
      if (p) {
        setLlmModel(p.llm_model);
        setLanguage(p.language);
        setTtsVoice(p.tts_voice);
        setTtsSpeechSpeed(p.tts_speech_speed);
        setAsrSpeed(p.asr_speed);
        setTtsPitch(p.tts_pitch);
        setExtensions(p.mcp_endpoints);
        setCharacterPrompt(p.character);
      }
    }
  };

  const handleExtensionToggle = (id) => {
    if (extensions.includes(id)) {
      setExtensions(extensions.filter(x => x !== id));
    } else {
      setExtensions([...extensions, id]);
    }
  };

  const handleAddAccount = async (e) => {
    e.preventDefault();
    if (!newAccountLabel || !newAccountToken) return;
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: newAccountLabel, bearer_token: newAccountToken })
      });
      const data = await res.json();
      if (data.success) {
        showNotification('Thêm tài khoản thành công!');
        setNewAccountLabel('');
        setNewAccountToken('');
        fetchAccounts();
      } else {
        showNotification(data.message || 'Thêm thất bại', 'error');
      }
    } catch (err) {
      showNotification('Lỗi thêm tài khoản', 'error');
    }
  };

  const handleDeleteAccount = async (id) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa tài khoản này?')) return;
    try {
      const res = await fetch(`/api/accounts/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        showNotification('Đã xóa tài khoản!');
        fetchAccounts();
        fetchDevices();
      }
    } catch (err) {
      showNotification('Lỗi xóa tài khoản', 'error');
    }
  };

  const handleCheckAccountToken = async (id) => {
    setCheckingAccounts(prev => ({ ...prev, [id]: true }));
    try {
      const res = await fetch(`/api/accounts/${id}/check`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setTokenStatuses(prev => ({
          ...prev,
          [id]: {
            valid: data.valid,
            status: data.status,
            message: data.message,
            expires_at: data.expires_at
          }
        }));
        showNotification(data.message, data.valid ? 'success' : 'error');
      } else {
        showNotification(data.detail || 'Không thể kiểm tra token', 'error');
      }
    } catch (err) {
      showNotification('Lỗi kết nối khi kiểm tra token', 'error');
    } finally {
      setCheckingAccounts(prev => ({ ...prev, [id]: false }));
    }
  };

  const handleStartEditAccount = (acc) => {
    setEditingAccount({
      id: acc.id,
      label: acc.label,
      bearer_token: acc.bearer_token
    });
  };

  const handleUpdateAccount = async (e) => {
    if (e) e.preventDefault();
    if (!editingAccount) return;
    const label = editingAccount.label.trim();
    const bearer_token = editingAccount.bearer_token.trim();
    if (!label || !bearer_token) {
      showNotification('Tên gợi nhớ và Bearer Token không được để trống', 'error');
      return;
    }

    setUpdatingAccount(true);
    const targetId = editingAccount.id;
    try {
      const res = await fetch(`/api/accounts/${targetId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, bearer_token })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification('Đã cập nhật token tài khoản!');
        setEditingAccount(null);
        await fetchAccounts();
        await handleCheckAccountToken(targetId);
      } else {
        showNotification(data.detail || data.message || 'Cập nhật thất bại', 'error');
      }
    } catch (err) {
      showNotification('Lỗi cập nhật tài khoản', 'error');
    } finally {
      setUpdatingAccount(false);
    }
  };

  const handleCreatePreset = async (e) => {
    e.preventDefault();
    if (!newPresetName) return;

    const payload = {
      name: newPresetName,
      description: newPresetDesc,
      llm_model: presetLlmModel,
      language: presetLanguage,
      tts_voice: presetTtsVoice,
      tts_speech_speed: presetTtsSpeechSpeed,
      asr_speed: presetAsrSpeed,
      tts_pitch: presetTtsPitch,
      mcp_endpoints: presetExtensions,
      character_prompt: presetCharacterPrompt,
      icon: presetIcon,
      gender: presetGender
    };

    const isEdit = presetFormMode === 'edit';
    const url = isEdit ? `/api/presets/${editingPresetId}` : '/api/presets';
    const method = isEdit ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        showNotification(isEdit ? 'Đã cập nhật Preset thành công (tự động tăng version)!' : 'Đã tạo Preset mẫu thành công!');
        setPresetFormMode('create');
        setEditingPresetId(null);
        setNewPresetName('');
        setNewPresetDesc('');
        setPresetIcon('✨');
        setPresetLlmModel('qwen');
        setPresetLanguage('en');
        setPresetTtsVoice('zh_female_shuangkuaisisi_moon_bigtts');
        setPresetAsrSpeed('normal');
        setPresetTtsSpeechSpeed('normal');
        setPresetTtsPitch(0);
        setPresetGender('neutral');
        setPresetExtensions(['2', '104']);
        setPresetCharacterPrompt('You are Lily, a friendly teacher...');
        fetchPresets();
      } else {
        showNotification(data.message || data.detail || 'Lỗi lưu cấu hình mẫu', 'error');
      }
    } catch (err) {
      showNotification('Lỗi lưu cấu hình mẫu', 'error');
    }
  };

  const handleEditPreset = (p) => {
    setPresetFormMode('edit');
    setEditingPresetId(p.id);
    setNewPresetName(p.name);
    setNewPresetDesc(p.description || '');
    setPresetIcon(p.icon || '✨');
    setPresetLlmModel(p.llm_model || 'qwen');
    setPresetLanguage(p.language || 'en');
    // We set voice list matching
    const voiceList = voices[p.language] || [];
    setPresetTtsVoice(p.tts_voice || (voiceList.length > 0 ? voiceList[0].id : ''));
    setPresetAsrSpeed(p.asr_speed || 'slow');
    setPresetTtsSpeechSpeed(p.tts_speech_speed || 'normal');
    setPresetTtsPitch(p.tts_pitch ?? 0);
    setPresetGender(p.gender || 'neutral');
    setPresetExtensions(p.mcp_endpoints || ['2', '104']);
    setPresetCharacterPrompt(p.character || '');
  };

  const handleDeletePreset = async (id) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa Preset này?')) return;
    try {
      const res = await fetch(`/api/presets/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        showNotification('Đã xóa preset mẫu!');
        fetchPresets();
      }
    } catch (err) {
      showNotification('Lỗi xóa preset mẫu', 'error');
    }
  };

  const handleDeleteDevice = async (id) => {
    if (isApplyingConfig) return;
    if (!window.confirm('Bạn có chắc chắn muốn xóa thiết bị này khỏi hệ thống Globy? (Nhấn đồng bộ lại sẽ tải lại nếu thiết bị vẫn tồn tại trên Xiaozhi)')) return;
    try {
      const res = await fetch(`/api/devices/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        showNotification('Đã xóa thiết bị thành công!');
        fetchDevices();
        setSelectedIds(prev => prev.filter(x => x !== id));
      } else {
        showNotification(data.message || 'Lỗi khi xóa thiết bị', 'error');
      }
    } catch (err) {
      showNotification('Lỗi kết nối khi xóa thiết bị', 'error');
    }
  };

  const handleMovePreset = async (groupKey, targetPosition) => {
    if (savingPresetOrder) return;
    const newList = movePresetGroup(presets, groupKey, targetPosition);
    if (!newList) return;
    setSavingPresetOrder(true);
    setPresets(newList);
    try {
      const res = await fetch('/api/presets/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ordered_ids: newList.filter(p => p.source === 'admin').map(p => p.id) })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || 'Lỗi sắp xếp');
    } catch (err) {
      setPresets(presets);
      showNotification(err.message || 'Lỗi sắp xếp', 'error');
    } finally {
      await fetchPresets();
      setSavingPresetOrder(false);
    }
  };

  const handleCopyPreset = (p) => {
    handleEditPreset(p);
    const suffix = p.name.match(/\s*\((Nam|Nữ|Male|Female)\)\s*$/i)?.[0] || '';
    const base = suffix ? p.name.slice(0, -suffix.length) : p.name;
    let copyName = `${base} (Bản sao)${suffix}`;
    let number = 2;
    while (presets.some(preset => preset.name === copyName)) {
      copyName = `${base} (Bản sao ${number++})${suffix}`;
    }
    setPresetFormMode('copy');
    setEditingPresetId(null);
    setNewPresetName(copyName);
    presetNameRef.current?.focus();
    presetNameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showNotification('Đã điền bản sao vào form. Chỉnh sửa rồi bấm Lưu bản sao.');
  };

  const handlePromotePreset = async (id) => {
    try {
      const res = await fetch(`/api/presets/${id}/promote`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || 'Không thể chuyển cấu hình');
      await fetchPresets();
      showNotification('Đã chuyển thành cấu hình Admin');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleSetDefault = async (id) => {
    try {
      const res = await fetch(`/api/presets/${id}/set-default`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showNotification('Đã đặt làm cấu hình mặc định! ⭐');
        fetchPresets();
      }
    } catch (err) {
      showNotification('Lỗi đặt mặc định', 'error');
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    showNotification('Đang nhập dữ liệu tệp...', 'info');
    try {
      const res = await fetch('/api/presets/import', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        showNotification(`Đã nhập thành công ${data.imported_count} cấu hình mẫu!`);
        fetchPresets();
      } else {
        showNotification(data.detail || 'Nhập tệp thất bại.', 'error');
      }
    } catch (err) {
      showNotification('Lỗi kết nối khi tải tệp lên.', 'error');
    }
    // Reset file input
    e.target.value = null;
  };

  const handleApplyConfig = async (event) => {
    event.preventDefault();
    if (isApplyingConfig || bulkController.current) return;
    const allowed = new Set(filteredDevices.map(device => device.id));
    const targetIds = [...new Set(selectedIds)].filter(id => allowed.has(id));
    if (!targetIds.length) {
      showNotification('Vui lòng chọn ít nhất một thiết bị phù hợp bộ lọc.', 'error');
      return;
    }
    const config = {
      llm_model: llmModel, language, tts_voice: ttsVoice, tts_speech_speed: ttsSpeechSpeed,
      asr_speed: asrSpeed, tts_pitch: ttsPitch, mcp_endpoints: [...extensions], character: characterPrompt,
    };
    const controller = new AbortController();
    bulkController.current = controller;
    setIsApplyingConfig(true);
    setBulkResult(null);
    try {
      const results = await runBulkConfig({ deviceIds: targetIds, config, signal: controller.signal,
        onProgress: progress => { if (!controller.signal.aborted) setBulkProgress(progress); } });
      if (controller.signal.aborted) return;
      const succeeded = results.filter(result => result.success);
      const failed = results.filter(result => !result.success);
      setBulkResult({ succeeded: succeeded.length, failed });
      setSelectedIds(failed.map(result => result.id));
      showNotification(`Đã cập nhật ${succeeded.length}/${targetIds.length} thiết bị.${failed.length ? ` ${failed.length} thiết bị lỗi hoặc chưa xác nhận.` : ''}`, failed.length ? 'error' : 'success');
      await fetchDevices();
    } finally {
      if (!controller.signal.aborted) setIsApplyingConfig(false);
      if (bulkController.current === controller) bulkController.current = null;
    }
  };

  // Lists
  const models = [
    { id: 'xz-lite', name: 'Xiaozhi Lite' },
    { id: 'qwen', name: 'Qwen' },
    { id: 'deepseek', name: 'DeepSeek V4' },
    { id: 'doubao', name: 'DouBao Seed 2.0' },
    { id: 'gpt-5', name: 'GPT-5 (Testing)' }
  ];



  const getVoiceDisplayName = (voiceId) => {
    if (!voiceId) return 'Chưa thiết lập';
    for (const langKey in voices) {
      const match = voices[langKey].find(v => v.id === voiceId);
      if (match) return match.name;
    }
    const specialMappings = {
      'zh_female_shuangkuaisisi_moon_bigtts': 'Skye (en-US)',
      'zh_male_jingqiangkanye_moon_bigtts': 'Harmony (en-US)',
      'zh_female_mengyatou_mars_bigtts': 'Cutey (en-US)',
      'zh_male_shaonianzixin_moon_bigtts': 'Brayan (en-US)',
      'zh_male_wennuanahu_moon_bigtts': 'Alvin (en-US)',
      'zh_female_wanwanxiaohe_moon_bigtts': 'Harmony (zh-CN)',
      'zh_female_linjianvhai_moon_bigtts': 'Girl (zh-CN)',
      'zh_male_yuanboxiaoshu_moon_bigtts': 'Uncle (zh-CN)',
      'Vietnamese_kindhearted_girl': 'Hoài Mỹ (Nữ - vi)',
      'Vietnamese_Serene_Man': 'Nam Minh (Nam - vi)'
    };
    if (specialMappings[voiceId]) return specialMappings[voiceId];
    
    let name = voiceId;
    if (voiceId.startsWith('zh_female_') || voiceId.startsWith('zh_male_')) {
      const parts = voiceId.split('_');
      if (parts.length >= 3) {
        name = parts[2];
        name = name.charAt(0).toUpperCase() + name.slice(1);
      }
    }
    return name;
  };

  const getPresetGenderIcon = (p) => {
    let gender = p.gender || 'neutral';
    if (!gender || gender === 'neutral') {
      const n = (p.name || '').toLowerCase();
      const v = (p.tts_voice || '').toLowerCase();
      if (
        n.includes('nữ') || n.includes('female') || n.includes('minh châu') ||
        v.includes('female') || v.includes('girl') || v.includes('lady') ||
        v.includes('hoaimy') || v.includes('wanwan') || v.includes('linjian') ||
        v.includes('shuangkuai') || v.includes('mengya')
      ) {
        gender = 'female';
      } else if (
        n.includes('nam') || n.includes('male') ||
        (v.includes('male') && !v.includes('female')) || v.includes('man') || v.includes('boy') ||
        v.includes('namminh') || v.includes('jingqiang') || v.includes('shaonian') || v.includes('wennuan')
      ) {
        gender = 'male';
      }
    }
    return gender === 'male' ? '👨' : gender === 'female' ? '👩' : '';
  };

  const getLangDisplayName = (code) => {
    if (!code) return 'Chưa chọn';
    const match = languages.find(l => l.code === code);
    return match ? match.name.split(' ')[0] : code;
  };

  const getDevicePresetName = device => device.presetInfo?.name || 'Custom';
  const filterOptions = useMemo(() => deviceFilterOptions(deviceRows, deviceFilters, search, {
    voiceLabel: getVoiceDisplayName,
    languageLabel: code => languages.find(lang => lang.code === code)?.name || code.toUpperCase(),
  }), [deviceRows, deviceFilters, search, voices, languages]);

  const getQRLink = (mac) => {
    const cleanMac = (mac || '').replace(/[:-\s]/g, '').toLowerCase();
    return `${window.location.origin}/role?mac=${cleanMac}`;
  };

  const speedOptions = ['slow', 'normal', 'fast'];
  const pitchOptions = [-2, 0, 2];

  return (
    <div className="animated-fade-in" style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', transition: 'all 0.3s ease' }}>
      
      {/* Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <div>
          <h1 style={{ fontSize: '2.2rem', fontWeight: 800, background: 'linear-gradient(to right, #6366f1, #10b981)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Cpu size={34} style={{ stroke: '#6366f1' }} /> Globy Admin Console
          </h1>
          <p style={{ color: 'var(--text-secondary)', marginTop: '4px', fontSize: '0.9rem' }}>Quản trị hệ thống loa AI cho trẻ em và đồng bộ hóa dynamic presets</p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button 
            onClick={() => navigate('/')} 
            className="glass-panel" 
            style={{ padding: '10px 16px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}
          >
            <ArrowLeft size={16} /> Trang Chủ
          </button>
          <button 
            onClick={() => setActiveTab('config')} 
            className="glass-panel" 
            style={{ padding: '10px 16px', color: 'var(--text-primary)', background: activeTab === 'config' ? 'var(--primary-glow)' : 'transparent', borderColor: activeTab === 'config' ? 'var(--primary)' : 'rgba(255,255,255,0.1)', fontSize: '0.85rem' }}
          >
            Cấu hình loa
          </button>
          <button 
            onClick={() => setActiveTab('presets')} 
            className="glass-panel" 
            style={{ padding: '10px 16px', color: 'var(--text-primary)', background: activeTab === 'presets' ? 'var(--primary-glow)' : 'transparent', borderColor: activeTab === 'presets' ? 'var(--primary)' : 'rgba(255,255,255,0.1)', fontSize: '0.85rem' }}
          >
            Quản lý Presets
          </button>
          <button 
            onClick={() => setActiveTab('accounts')} 
            className="glass-panel" 
            style={{ padding: '10px 16px', color: 'var(--text-primary)', background: activeTab === 'accounts' ? 'var(--primary-glow)' : 'transparent', borderColor: activeTab === 'accounts' ? 'var(--primary)' : 'rgba(255,255,255,0.1)', fontSize: '0.85rem' }}
          >
            Tài Khoản
          </button>
          <button 
            onClick={() => setActiveTab('settings')} 
            className="glass-panel" 
            style={{ padding: '10px 16px', color: 'var(--text-primary)', background: activeTab === 'settings' ? 'var(--primary-glow)' : 'transparent', borderColor: activeTab === 'settings' ? 'var(--primary)' : 'rgba(255,255,255,0.1)', fontSize: '0.85rem' }}
          >
            Cài đặt
          </button>
          
          {/* Theme toggler */}
          <button 
            onClick={toggleTheme} 
            className="glass-panel" 
            style={{ padding: '10px', borderRadius: '50%', color: 'var(--text-primary)' }}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          {/* Logout Button */}
          <button 
            onClick={() => {
              localStorage.removeItem('admin_token');
              showNotification('Đã đăng xuất tài khoản quản trị!');
              navigate('/');
            }} 
            className="glass-panel" 
            style={{ padding: '10px 16px', color: '#f43f5e', borderColor: 'rgba(244, 63, 94, 0.2)', fontSize: '0.85rem', fontWeight: 600 }}
            title="Đăng xuất"
          >
            Đăng xuất
          </button>
          
          <button 
            onClick={handleSync} 
            disabled={isSyncing || isApplyingConfig}
            style={{ background: 'linear-gradient(to right, #6366f1, #4f46e5)', color: 'white', padding: '10px 20px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.85rem' }}
          >
            <RefreshCw size={16} className={isSyncing ? 'spin' : ''} style={{ animation: isSyncing ? 'spin 1s linear infinite' : 'none' }} />
            {isSyncing ? 'Đồng bộ...' : 'Đồng bộ loa'}
          </button>
        </div>
      </header>

      {/* Notification Toast */}
      {notification && (
        <div style={{
          position: 'fixed',
          top: '24px',
          right: '24px',
          zIndex: 1000,
          background: notification.type === 'error' ? 'var(--accent)' : notification.type === 'info' ? 'var(--primary)' : 'var(--secondary)',
          color: 'white',
          padding: '16px 24px',
          borderRadius: '12px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          animation: 'fadeIn 0.3s ease'
        }}>
          <CheckCircle size={20} />
          <span style={{ fontWeight: 500 }}>{notification.message}</span>
        </div>
      )}

      {/* Tab Panels */}
      {activeTab === 'accounts' ? (
        /* ACCOUNTS MANAGER TAB */
        <div className="glass-panel animated-fade-in" style={{ padding: '32px' }}>
          <h2 style={{ fontSize: '1.4rem', marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700 }}>
            Quản lý tài khoản Xiaozhi (Bearer Tokens)
          </h2>
          
          <form onSubmit={handleAddAccount} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr auto', gap: '16px', marginBottom: '32px', alignItems: 'end' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Tên gợi nhớ (Label)</label>
              <input 
                type="text" 
                placeholder="Ví dụ: Tài khoản Chính, Account 2..." 
                value={newAccountLabel}
                onChange={e => setNewAccountLabel(e.target.value)}
                required
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Bearer Token từ xiaozhi.me</label>
              <input 
                type="text" 
                placeholder="Bearer eyJhbGciOiJFUzI1Ni..." 
                value={newAccountToken}
                onChange={e => setNewAccountToken(e.target.value)}
                required
              />
            </div>
            <button type="submit" style={{ background: 'var(--secondary)', color: 'white', padding: '12px 24px', borderRadius: '8px', fontWeight: 600 }}>
              Thêm tài khoản
            </button>
          </form>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                  <th style={{ padding: '16px' }}>Tên gợi nhớ</th>
                  <th style={{ padding: '16px' }}>Bearer Token (Rút gọn)</th>
                  <th style={{ padding: '16px' }}>Trạng thái</th>
                  <th style={{ padding: '16px', textAlign: 'center' }}>Hành động</th>
                </tr>
              </thead>
              <tbody>
                {accounts.length === 0 ? (
                  <tr>
                    <td colSpan="4" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      Chưa có tài khoản nào được kết nối. Hãy thêm tài khoản để bắt đầu đồng bộ.
                    </td>
                  </tr>
                ) : (
                  accounts.map(acc => {
                    const isEditing = editingAccount && editingAccount.id === acc.id;
                    const isChecking = !!checkingAccounts[acc.id];
                    const tokenStatus = tokenStatuses[acc.id];

                    return (
                      <tr key={acc.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <td style={{ padding: '16px', fontWeight: 600, color: '#6366f1' }}>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editingAccount.label}
                              onChange={e => setEditingAccount(prev => ({ ...prev, label: e.target.value }))}
                              placeholder="Tên gợi nhớ..."
                              style={{ width: '100%', minWidth: '150px', padding: '8px 10px' }}
                            />
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span>{acc.label}</span>
                              {getAccountRole(acc.bearer_token) === 'developer' && (
                                <span style={{ 
                                  background: 'linear-gradient(to right, #6366f1, #3b82f6)', 
                                  color: 'white', 
                                  fontSize: '0.65rem', 
                                  padding: '2px 8px', 
                                  borderRadius: '20px', 
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px'
                                }}>
                                  <Code size={10} /> DEV
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '16px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editingAccount.bearer_token}
                              onChange={e => setEditingAccount(prev => ({ ...prev, bearer_token: e.target.value }))}
                              placeholder="Dán Bearer Token mới..."
                              style={{ width: '100%', minWidth: '260px', padding: '8px 10px', fontFamily: 'monospace' }}
                            />
                          ) : (
                            <span>{acc.bearer_token.substring(0, 40)}...</span>
                          )}
                        </td>
                        <td style={{ padding: '16px' }}>
                          {tokenStatus ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  width: 'fit-content',
                                  padding: '4px 10px',
                                  borderRadius: '20px',
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  background: tokenStatus.valid ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                  color: tokenStatus.valid ? '#10b981' : '#ef4444'
                                }}
                                title={tokenStatus.message}
                              >
                                {tokenStatus.valid ? <CheckCircle size={13} /> : <AlertCircle size={13} />}
                                {tokenStatus.valid ? 'Còn hiệu lực' : (tokenStatus.status === 'expired' ? 'Hết hạn' : 'Lỗi')}
                              </span>
                              {tokenStatus.expires_at && (
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                  Hết hạn: {new Date(tokenStatus.expires_at).toLocaleString('vi-VN')}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Chưa kiểm tra</span>
                          )}
                        </td>
                        <td style={{ padding: '16px', textAlign: 'center' }}>
                          {isEditing ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                              <button
                                type="button"
                                onClick={handleUpdateAccount}
                                disabled={updatingAccount}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: 'var(--secondary)',
                                  color: 'white',
                                  padding: '6px 12px',
                                  borderRadius: '6px',
                                  border: 'none',
                                  cursor: updatingAccount ? 'wait' : 'pointer',
                                  fontSize: '0.8rem',
                                  fontWeight: 600
                                }}
                                title="Lưu token mới"
                              >
                                <Check size={15} /> {updatingAccount ? 'Đang lưu...' : 'Lưu'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAccount(null)}
                                disabled={updatingAccount}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: 'rgba(255,255,255,0.08)',
                                  color: 'var(--text-secondary)',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid var(--border-color)',
                                  cursor: 'pointer',
                                  fontSize: '0.8rem'
                                }}
                                title="Hủy"
                              >
                                <X size={15} /> Hủy
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                              <button
                                type="button"
                                onClick={() => handleCheckAccountToken(acc.id)}
                                disabled={isChecking}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  background: 'rgba(16, 185, 129, 0.12)',
                                  color: '#10b981',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid rgba(16, 185, 129, 0.3)',
                                  cursor: isChecking ? 'wait' : 'pointer',
                                  fontSize: '0.78rem',
                                  fontWeight: 600
                                }}
                                title="Kiểm tra token còn hiệu lực không"
                              >
                                <RefreshCw size={14} className={isChecking ? 'spin' : ''} />
                                {isChecking ? 'Đang check...' : 'Check'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditAccount(acc)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  background: 'rgba(99, 102, 241, 0.12)',
                                  color: '#818cf8',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid rgba(99, 102, 241, 0.3)',
                                  cursor: 'pointer',
                                  fontSize: '0.78rem',
                                  fontWeight: 600
                                }}
                                title="Cập nhật token mới"
                              >
                                <Edit2 size={14} /> Update
                              </button>
                              <button 
                                onClick={() => handleDeleteAccount(acc.id)} 
                                style={{ background: 'transparent', color: 'var(--accent)', padding: '6px', border: 'none', cursor: 'pointer' }}
                                title="Xóa tài khoản"
                              >
                                <Trash2 size={18} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'presets' ? (
        /* PRESETS DATABASE TAB */
        <div className="glass-panel animated-fade-in" style={{ padding: '32px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '32px', minHeight: '680px' }}>
          
          {/* Left Column: Preset Management Lists */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: '620px', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Layers size={22} style={{ color: 'var(--primary)' }} /> Danh sách Preset ({presets.length})
              </h2>
              
              <div style={{ display: 'flex', gap: '8px' }}>
                {/* Tải Excel Mẫu */}
                <button
                  onClick={() => window.open('/api/presets/template')}
                  style={{
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid var(--secondary)',
                    color: 'var(--text-primary)',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 600
                  }}
                  type="button"
                >
                  <FileText size={13} style={{ color: 'var(--secondary)' }} /> Tải mẫu
                </button>

                {/* Nhập Excel / JSON */}
                <label style={{
                  background: 'rgba(99, 102, 241, 0.1)',
                  border: '1px dashed var(--primary)',
                  color: 'var(--text-primary)',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.78rem',
                  fontWeight: 600
                }}>
                  <Upload size={13} /> Nhập tệp
                  <input 
                    type="file" 
                    accept=".json,.csv,.xlsx" 
                    onChange={handleImportFile} 
                    style={{ display: 'none' }} 
                  />
                </label>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '4px', maxHeight: '520px' }}>
              {presets.length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center', border: '1px dashed var(--border-color)', borderRadius: '12px', color: 'var(--text-muted)' }}>
                  <Layers size={32} style={{ margin: '0 auto 12px', strokeWidth: 1.5 }} />
                  <p>Chưa có Preset nào. Hãy tạo mới bên phải hoặc nhập từ Excel/JSON.</p>
                </div>
              ) : (
                presetGroups.map((group, idx) => {
                  const adminIndex = adminPresetGroups.findIndex(g => g.key === group.key);
                  const isAdmin = group.source === 'admin';
                  const hasDefault = group.variants.some(p => p.is_default);
                  return (
                    <React.Fragment key={group.key}>
                      {(idx === 0 || presetGroups[idx - 1].source !== group.source) && (
                        <h4 style={{ margin: '8px 0', color: 'var(--text-secondary)' }}>
                          {isAdmin ? 'Cấu hình Admin' : 'Người dùng đóng góp'} ({presetGroups.filter(g => g.source === group.source).length} nhóm)
                        </h4>
                      )}
                      <div data-preset-group={group.key} style={{ background: hasDefault ? 'rgba(16,185,129,0.06)' : 'rgba(255,255,255,0.02)', border: hasDefault ? '1.5px solid #10b981' : '1px solid var(--border-color)', padding: '12px', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.9rem' }}>{group.icon} {group.baseName}</strong>
                          {isAdmin && (
                            <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                              <button type="button" style={presetActionStyle} title="Đưa nhóm lên đầu" disabled={savingPresetOrder || adminIndex === 0} onClick={() => handleMovePreset(group.key, 0)}>⇈</button>
                              <button type="button" style={presetActionStyle} title="Di chuyển nhóm lên" disabled={savingPresetOrder || adminIndex === 0} onClick={() => handleMovePreset(group.key, adminIndex - 1)}>↑</button>
                              <button type="button" style={presetActionStyle} title="Di chuyển nhóm xuống" disabled={savingPresetOrder || adminIndex === adminPresetGroups.length - 1} onClick={() => handleMovePreset(group.key, adminIndex + 1)}>↓</button>
                              <select aria-label={`Vị trí nhóm ${group.baseName}`} disabled={savingPresetOrder} value={adminIndex} onChange={e => handleMovePreset(group.key, Number(e.target.value))} style={{ padding: '3px', width: '75px', fontSize: '0.72rem' }}>
                                {adminPresetGroups.map((g, i) => <option key={g.key} value={i}>Vị trí {i + 1}</option>)}
                              </select>
                            </div>
                          )}
                        </div>
                        {group.description && <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{group.description}</p>}
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{group.model} · {group.language?.toUpperCase()}</div>
                        {group.variants.map(p => (
                          <div key={p.id} data-preset-id={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '8px' }}>
                            <span style={{ fontSize: '0.75rem' }}>
                              {getPresetGenderIcon(p)} {p.gender === 'male' ? 'Giọng Nam' : p.gender === 'female' ? 'Giọng Nữ' : p.name} · v{p.version || 1} {p.is_default && <span style={{ color: '#10b981' }}>⭐ Mặc định</span>}
                            </span>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              <button type="button" style={presetActionStyle} title="Đặt làm mặc định" onClick={() => handleSetDefault(p.id)}>⭐</button>
                              <button type="button" style={presetActionStyle} onClick={() => setViewingPreset(p)}>Xem</button>
                              <button type="button" style={presetActionStyle} onClick={() => handleEditPreset(p)}>Sửa</button>
                              <button type="button" style={presetActionStyle} onClick={() => handleCopyPreset(p)}>Nhân bản</button>
                              {!isAdmin && <button type="button" style={presetActionStyle} disabled={savingPresetOrder} onClick={() => handlePromotePreset(p.id)}>Chuyển thành Admin</button>}
                              <button type="button" style={{ ...presetActionStyle, color: '#f43f5e', background: 'rgba(244,63,94,0.1)' }} onClick={() => handleDeletePreset(p.id)}>Xóa</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Preset Creator Form */}
          <div style={{ borderLeft: '1px solid var(--border-color)', paddingLeft: '32px', display: 'flex', flexDirection: 'column', height: '620px', justifyContent: 'space-between', overflow: 'hidden' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Plus size={20} style={{ color: presetFormMode === 'edit' ? 'var(--primary)' : 'var(--secondary)' }} />
              {presetFormMode === 'edit' ? 'Cập nhật Preset mẫu' : presetFormMode === 'copy' ? 'Nhân bản cấu hình' : 'Lưu thiết lập thành Preset Mẫu'}
            </h3>
            
            <form onSubmit={handleCreatePreset} style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between', overflow: 'hidden' }}>
              <div className="custom-scroll" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingRight: '4px', marginBottom: '16px' }}>
                
                {/* Row 1: Name and Icon */}
                <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr', gap: '12px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Tên Preset mẫu</label>
                    <input 
                      type="text" 
                      placeholder="Ví dụ: Kể chuyện cổ tích..." 
                      ref={presetNameRef}
                      value={newPresetName}
                      onChange={e => setNewPresetName(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Icon</label>
                    <input 
                      type="text" 
                      placeholder="📚" 
                      value={presetIcon}
                      onChange={e => setPresetIcon(e.target.value)}
                      style={{ textAlign: 'center' }}
                    />
                  </div>
                </div>

                {/* Quick select icons */}
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', background: 'rgba(255,255,255,0.01)', padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Chọn nhanh:</span>
                  {['✨', '📚', '👩‍🏫', '🤖', '🧠', '🎶', '🌦️', '🗣️', '🧸', '🎮'].map(emoji => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setPresetIcon(emoji)}
                      style={{
                        background: presetIcon === emoji ? 'var(--primary-glow)' : 'rgba(255,255,255,0.03)',
                        border: presetIcon === emoji ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '0.85rem',
                        padding: '2px 6px',
                        lineHeight: '1.2',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                {/* Description */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Mô tả ngắn</label>
                  <textarea 
                    rows="2"
                    placeholder="Mô tả công dụng của Preset..." 
                    value={newPresetDesc}
                    onChange={e => setNewPresetDesc(e.target.value)}
                    style={{ fontSize: '0.85rem' }}
                  />
                </div>

                {/* Model & Language */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Mô hình AI</label>
                    <select value={presetLlmModel} onChange={e => setPresetLlmModel(e.target.value)}>
                      {models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Ngôn ngữ loa</label>
                    <select value={presetLanguage} onChange={e => {
                      setPresetLanguage(e.target.value);
                      setPresetTtsVoice((voices[e.target.value] || [])[0]?.id || '');
                    }}>
                      {languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
                    </select>
                  </div>
                </div>

                {/* Voice & Gender */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Giọng nói Assistant</label>
                    <select value={presetTtsVoice} onChange={e => setPresetTtsVoice(e.target.value)}>
                      {presetTtsVoice && !(voices[presetLanguage] || []).some(v => v.id === presetTtsVoice) && (
                        <option value={presetTtsVoice}>Giọng hiện tại</option>
                      )}
                      {(voices[presetLanguage] || []).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Giới tính</label>
                    <select value={presetGender} onChange={e => setPresetGender(e.target.value)}>
                      <option value="neutral">Chung</option>
                      <option value="female">Nữ</option>
                      <option value="male">Nam</option>
                    </select>
                  </div>
                </div>

                {/* Advanced Options Accordion */}
                <div style={{ textAlign: 'center', margin: '4px 0' }}>
                  <button 
                    type="button"
                    onClick={() => setShowPresetAdvancedOptions(!showPresetAdvancedOptions)}
                    style={{ 
                      background: 'transparent', 
                      color: 'var(--primary)', 
                      fontSize: '0.82rem', 
                      fontWeight: 600, 
                      display: 'inline-flex', 
                      alignItems: 'center', 
                      gap: '4px', 
                      textDecoration: 'underline', 
                      cursor: 'pointer', 
                      border: 'none',
                      padding: '4px 6px'
                    }}
                  >
                    <Sliders size={13} />
                    {showPresetAdvancedOptions ? 'Ẩn cấu hình nâng cao' : 'Hiện cấu hình nâng cao (Prompt, Voice, Extensions)'}
                  </button>
                </div>

                {showPresetAdvancedOptions && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', animation: 'fadeIn 0.2s ease' }}>
                    
                    {/* Voice Sliders */}
                    <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', overflow: 'hidden', background: 'rgba(255,255,255,0.01)' }}>
                      <div 
                        onClick={() => setShowPresetVoiceSettings(!showPresetVoiceSettings)}
                        style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', background: 'rgba(255,255,255,0.03)', borderBottom: showPresetVoiceSettings ? '1px solid var(--border-color)' : 'none' }}
                      >
                        <span style={{ fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Volume2 size={15} style={{ color: 'var(--primary)' }} /> Voice settings
                        </span>
                        {showPresetVoiceSettings ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </div>

                      {showPresetVoiceSettings && (
                        <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                          {/* ASR speed */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                              <Mic size={13} style={{ color: '#818cf8' }} />
                              <span>Recognition speed</span>
                            </div>
                            <input 
                              type="range" min="0" max="2" step="1"
                              value={speedOptions.indexOf(presetAsrSpeed)}
                              onChange={e => setPresetAsrSpeed(speedOptions[parseInt(e.target.value)])}
                              style={{ width: '100%', height: '4px', cursor: 'pointer', accentColor: 'var(--primary)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                              <span>Slow</span><span>Standard</span><span>Fast</span>
                            </div>
                          </div>

                          {/* TTS speed */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                              <Volume2 size={13} style={{ color: '#38bdf8' }} />
                              <span>Reply speed</span>
                            </div>
                            <input 
                              type="range" min="0" max="2" step="1"
                              value={speedOptions.indexOf(presetTtsSpeechSpeed)}
                              onChange={e => setPresetTtsSpeechSpeed(speedOptions[parseInt(e.target.value)])}
                              style={{ width: '100%', height: '4px', cursor: 'pointer', accentColor: 'var(--primary)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                              <span>Slow</span><span>Standard</span><span>Fast</span>
                            </div>
                          </div>

                          {/* TTS Pitch */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                              <Sliders size={13} style={{ color: '#f43f5e' }} />
                              <span>Reply pitch</span>
                            </div>
                            <input 
                              type="range" min="0" max="2" step="1"
                              value={pitchOptions.indexOf(presetTtsPitch)}
                              onChange={e => setPresetTtsPitch(pitchOptions[parseInt(e.target.value)])}
                              style={{ width: '100%', height: '4px', cursor: 'pointer', accentColor: 'var(--primary)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                              <span>Low</span><span>Standard</span><span>High</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Extensions */}
                    <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '12px', background: 'rgba(255,255,255,0.01)' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: '8px' }}>
                        Dịch vụ mở rộng (Extensions)
                      </span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" checked={presetExtensions.includes('2')} 
                            onChange={() => {
                              if (presetExtensions.includes('2')) setPresetExtensions(presetExtensions.filter(x => x !== '2'));
                              else setPresetExtensions([...presetExtensions, '2']);
                            }}
                          />
                          <Cloud size={14} style={{ color: '#38bdf8' }} /> Thời tiết (Weather)
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" checked={presetExtensions.includes('9')} 
                            onChange={() => {
                              if (presetExtensions.includes('9')) setPresetExtensions(presetExtensions.filter(x => x !== '9'));
                              else setPresetExtensions([...presetExtensions, '9']);
                            }}
                          />
                          <MusicIcon size={14} style={{ color: '#ec4899' }} /> Âm nhạc (Music)
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" checked={presetExtensions.includes('104')} 
                            onChange={() => {
                              if (presetExtensions.includes('104')) setPresetExtensions(presetExtensions.filter(x => x !== '104'));
                              else setPresetExtensions([...presetExtensions, '104']);
                            }}
                          />
                          <BookOpen size={14} style={{ color: '#10b981' }} /> Cơ sở tri thức (Knowledge Base)
                        </label>
                      </div>
                    </div>

                    {/* Character Prompt */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Prompt Character (System Role)</label>
                      <textarea 
                        rows="3" 
                        value={presetCharacterPrompt} 
                        onChange={e => setPresetCharacterPrompt(e.target.value)}
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        required
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Action buttons */}
              <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                {presetFormMode !== 'create' && (
                  <button 
                    type="button" 
                    onClick={() => {
                      setPresetFormMode('create');
                      setEditingPresetId(null);
                      setNewPresetName('');
                      setNewPresetDesc('');
                      setPresetIcon('✨');
                      setPresetLlmModel('qwen');
                      setPresetLanguage('en');
                      setPresetTtsVoice('');
                      setPresetAsrSpeed('normal');
                      setPresetTtsSpeechSpeed('normal');
                      setPresetTtsPitch(0);
                      setPresetGender('neutral');
                      setPresetExtensions(['2', '104']);
                      setPresetCharacterPrompt('You are Lily, a friendly teacher...');
                    }}
                    style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--text-primary)', padding: '12px', borderRadius: '8px', fontWeight: 600, flex: 1 }}
                  >
                    Hủy
                  </button>
                )}
                <button type="submit" style={{ background: 'linear-gradient(to right, #6366f1, #10b981)', color: 'white', padding: '12px', borderRadius: '8px', fontWeight: 600, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', flex: 2 }}>
                  <Plus size={18} /> {presetFormMode === 'edit' ? 'Cập nhật Preset' : presetFormMode === 'copy' ? 'Lưu bản sao' : 'Tạo Preset Mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : activeTab === 'settings' ? (
        /* SUPABASE SETTINGS TAB [NEW] */
        <div className="glass-panel animated-fade-in" style={{ padding: '32px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '32px' }}>
          
          {/* Left Side: Configuration Form */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '8px' }}>Cấu hình dự án Supabase</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.5' }}>
              Điền thông tin API của dự án Supabase để tự động đồng bộ hóa thông tin thiết bị (MAC, Tên, Trạng thái online/offline, Thông số cấu hình) mỗi khi kích hoạt hoặc lưu QR Code mới.
            </p>

            <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Supabase URL (REST Endpoint)</label>
                <input 
                  type="url" 
                  placeholder="Ví dụ: https://xxxx.supabase.co" 
                  value={supabaseUrl}
                  onChange={e => setSupabaseUrl(e.target.value)}
                  style={{ width: '100%' }}
                  required
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Supabase Anon/Service Key</label>
                <input 
                  type="password" 
                  placeholder={hasSupabaseKey ? "•••••••••••••••• (Đã lưu)" : "Nhập token API Supabase Key..."} 
                  value={supabaseKey}
                  onChange={e => setSupabaseKey(e.target.value)}
                  style={{ width: '100%' }}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  * Để trống nếu không muốn thay đổi Key đã lưu.
                </span>
              </div>

              <button 
                type="submit" 
                disabled={savingSettings}
                style={{ 
                  background: 'linear-gradient(to right, #6366f1, #10b981)', 
                  color: 'white', 
                  padding: '12px 20px', 
                  borderRadius: '8px', 
                  fontWeight: 600, 
                  display: 'flex', 
                  justifyContent: 'center', 
                  alignItems: 'center', 
                  gap: '8px',
                  alignSelf: 'flex-start',
                  cursor: 'pointer'
                }}
              >
                {savingSettings ? 'Đang lưu...' : 'Lưu cấu hình Supabase'}
              </button>
            </form>

            <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)', margin: '24px 0' }} />

            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={20} style={{ color: '#10b981' }} /> Bảo mật tài khoản Admin
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.5' }}>
              Thay đổi mật khẩu đăng nhập vào bảng điều khiển quản trị (Admin Console). Mật khẩu mặc định ban đầu là `admin`.
            </p>

            <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Mật khẩu hiện tại</label>
                <input 
                  type="password" 
                  placeholder="Nhập mật khẩu hiện tại..." 
                  value={currentPassword}
                  onChange={e => setCurrentPassword(e.target.value)}
                  style={{ width: '100%' }}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Mật khẩu mới</label>
                  <input 
                    type="password" 
                    placeholder="Mật khẩu mới..." 
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    style={{ width: '100%' }}
                    required
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Xác nhận mật khẩu mới</label>
                  <input 
                    type="password" 
                    placeholder="Xác nhận mật khẩu..." 
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    style={{ width: '100%' }}
                    required
                  />
                </div>
              </div>

              <button 
                type="submit" 
                disabled={changingPassword}
                style={{ 
                  background: 'linear-gradient(to right, #10b981, #3b82f6)', 
                  color: 'white', 
                  padding: '12px 20px', 
                  borderRadius: '8px', 
                  fontWeight: 600, 
                  display: 'flex', 
                  justifyContent: 'center', 
                  alignItems: 'center', 
                  gap: '8px',
                  alignSelf: 'flex-start',
                  cursor: 'pointer',
                  border: 'none'
                }}
              >
                {changingPassword ? 'Đang cập nhật...' : 'Đổi mật khẩu Admin'}
              </button>
            </form>
          </div>

          {/* Right Side: SQL Setup Script Instruction */}
          <div className="glass-panel" style={{ 
            padding: '24px', 
            background: 'rgba(255, 255, 255, 0.02)', 
            border: '1px solid var(--border-color)', 
            borderRadius: '16px',
            alignSelf: 'flex-start',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div>
              <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Code size={18} style={{ color: 'var(--primary)' }} /> Khởi tạo Database Supabase
              </h4>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', lineHeight: '1.5' }}>
                Chuẩn bị bảng <code>devices</code> tương thích trong cơ sở dữ liệu Supabase của bạn để đồng bộ hóa hoạt động của loa.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  const sqlText = `create table devices (
  external_id text primary key,
  name text,
  status text,
  mac_address text,
  current_language text,
  current_voice text,
  ai_prompt_template text,
  asr_speed text,
  tts_speech_speed text,
  tts_pitch integer,
  board_name text,
  serial_number text,
  is_auth boolean,
  app_version text,
  last_seen_at timestamp with time zone default timezone('utc'::text, now())
);`;
                  navigator.clipboard.writeText(sqlText);
                  showNotification('Đã sao chép SQL Setup Script vào bộ nhớ tạm!');
                }}
                style={{
                  background: 'linear-gradient(to right, #6366f1, #4f46e5)',
                  color: 'white',
                  border: 'none',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 12px rgba(99,102,241,0.2)',
                  transition: 'all 0.3s ease'
                }}
              >
                <FileText size={16} /> Sao chép SQL Setup Script
              </button>

              <button
                type="button"
                onClick={() => setShowSqlScript(!showSqlScript)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--primary)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                  padding: '8px 0',
                  textDecoration: 'underline'
                }}
              >
                {showSqlScript ? 'Ẩn câu lệnh SQL chi tiết ▴' : 'Hiển thị câu lệnh SQL chi tiết ▾'}
              </button>
            </div>

            {showSqlScript && (
              <pre className="animated-fade-in" style={{ 
                background: 'rgba(0,0,0,0.3)', 
                padding: '14px', 
                borderRadius: '10px', 
                fontFamily: 'monospace', 
                fontSize: '0.72rem', 
                overflowX: 'auto', 
                color: '#34d399',
                border: '1px solid rgba(255,255,255,0.06)',
                whiteSpace: 'pre-wrap',
                margin: 0
              }}>
{`create table devices (
  external_id text primary key,
  name text,
  status text,
  mac_address text,
  current_language text,
  current_voice text,
  ai_prompt_template text,
  asr_speed text,
  tts_speech_speed text,
  tts_pitch integer,
  board_name text,
  serial_number text,
  is_auth boolean,
  app_version text,
  last_seen_at timestamp with time zone default timezone('utc'::text, now())
);`}
              </pre>
            )}
          </div>

        </div>
      ) : (
        /* MAIN DASHBOARD & BULK CONFIG TAB */
        <div style={{ display: 'grid', gridTemplateColumns: '7fr 5fr', gap: '32px' }}>
          
          {/* LEFT: Devices List */}
          <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', height: '680px', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Danh sách thiết bị ({filteredDevices.length})</h3>
              <div style={{ display: 'flex', gap: '8px', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                <span>Đã chọn: <strong style={{ color: 'var(--primary)' }}>{selectedIds.length}</strong> thiết bị</span>
              </div>
            </div>

            {/* Filter Search */}
            <div style={{ position: 'relative', marginBottom: '20px' }}>
              <Search size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
              <input 
                type="text" 
                placeholder="Tìm kiếm bằng Tên thiết bị, MAC address hoặc ID..." 
                value={search}
                onChange={e => handleDeviceSearch(e.target.value)}
                disabled={isApplyingConfig}
                style={{ width: '100%', paddingLeft: '40px', paddingRight: activeFilterCount ? '76px' : '50px' }}
              />
              <button type="button" aria-label="Bộ lọc thiết bị" title={showDeviceFilters ? 'Ẩn bộ lọc' : 'Hiện bộ lọc'}
                aria-expanded={showDeviceFilters} aria-controls="admin-device-filters"
                onClick={() => setShowDeviceFilters(value => !value)}
                style={{ position: 'absolute', right: '8px', top: '5px', bottom: '5px', display: 'flex', alignItems: 'center', gap: '5px', padding: '3px 7px', background: showDeviceFilters || activeFilterCount ? 'var(--primary-glow)' : 'transparent', color: showDeviceFilters || activeFilterCount ? 'var(--primary)' : 'var(--text-muted)', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
                <Filter size={18} />
                {activeFilterCount > 0 && <span style={{ fontSize: '.68rem', fontWeight: 600 }}>{activeFilterCount}</span>}
              </button>
            </div>

            {showDeviceFilters && <DeviceFilters filters={deviceFilters} options={filterOptions}
              onChange={handleDeviceFilter} onClear={() => { if (!isApplyingConfig) { setDeviceFilters(emptyDeviceFilters()); resetDeviceSelection(); } }} disabled={isApplyingConfig} />}
            {(activeFilterCount > 0 || search || selectedIds.length > 0) && (
              <div className="admin-filter-toolbar" aria-live="polite">
                <span>Kết quả: {filteredDevices.length} / {devices.length} thiết bị</span>
                <button type="button" disabled={isApplyingConfig || !filteredDevices.length} onClick={() => { setSelectedIds(filteredDevices.map(device => device.id)); setBulkResult(null); }}>
                  Chọn toàn bộ {filteredDevices.length} kết quả
                </button>
                {selectedIds.length > 0 && <button type="button" disabled={isApplyingConfig} onClick={() => { setSelectedIds([]); setBulkResult(null); }}>Bỏ chọn tất cả</button>}
              </div>
            )}

            {/* Table Container */}
            <div style={{ overflowX: 'auto', maxHeight: '460px', overflowY: 'auto', flex: 1, minHeight: '100px' }}>
              <table data-testid="admin-devices-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', position: 'sticky', top: 0, background: 'var(--bg-secondary)', zIndex: 1 }}>
                    <th style={{ padding: '12px', width: '40px' }}>
                      <input 
                        type="checkbox" 
                        ref={selectPageRef}
                        aria-label="Chọn thiết bị trên trang này"
                        onChange={handleSelectAll} 
                        disabled={isApplyingConfig}
                        checked={currentDevices.length > 0 && pageSelectedCount === currentDevices.length}
                      />
                    </th>
                    <th style={{ padding: '12px' }}>Thiết bị / Phần cứng</th>
                    <th style={{ padding: '12px' }}>Trạng thái & Tài khoản</th>
                    <th style={{ padding: '12px' }}>Cấu hình AI</th>
                    <th style={{ padding: '12px' }}>Preset & Phiên bản</th>
                    <th style={{ padding: '12px', textAlign: 'center', width: '80px' }}>Hành động</th>
                  </tr>
                </thead>
                <tbody>
                  {currentDevices.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        Không tìm thấy thiết bị nào. Vui lòng thử đồng bộ hoặc thay đổi bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    currentDevices.map(d => {
                      return (
                        <tr key={d.id} data-device-id={d.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', background: selectedSet.has(d.id) ? 'rgba(99, 102, 241, 0.05)' : 'transparent' }}>
                          <td style={{ padding: '12px' }}>
                            <input 
                              type="checkbox" 
                              aria-label={`Chọn thiết bị ${d.name || d.external_id || d.id}`}
                              disabled={isApplyingConfig}
                              checked={selectedIds.includes(d.id)}
                              onChange={() => handleSelectDevice(d.id)}
                            />
                          </td>
                          <td style={{ padding: '12px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{d.name || 'Loa Xiaozhi'}</span>
                                {d.external_id && (
                                  <span style={{ 
                                    fontSize: '0.68rem', 
                                    background: 'rgba(99, 102, 241, 0.15)', 
                                    color: '#818cf8', 
                                    padding: '1px 6px', 
                                    borderRadius: '4px', 
                                    fontWeight: 600,
                                    fontFamily: 'monospace'
                                  }}>
                                    ID: {d.external_id}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', gap: '6px', alignItems: 'center', whiteSpace: 'nowrap' }}>
                                <span style={{ flexShrink: 0 }}>ID: <strong style={{ color: 'var(--text-secondary)' }}>{d.external_id}</strong></span>
                                <span style={{ color: 'rgba(255,255,255,0.1)' }}>|</span>
                                <span style={{ maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.board_name}>
                                  Board: <strong style={{ color: 'var(--text-secondary)' }}>{d.board_name || 'N/A'}</strong>
                                </span>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '12px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {d.status === 'online' ? (
                                  <span style={{ fontSize: '0.75rem', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', padding: '2px 8px', borderRadius: '12px', fontWeight: 600 }}>Online</span>
                                ) : (
                                  <span style={{ fontSize: '0.75rem', background: 'rgba(255, 255, 255, 0.06)', color: 'var(--text-muted)', padding: '2px 8px', borderRadius: '12px' }}>Offline</span>
                                )}
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{d.mac_address}</span>
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.account_label}>
                                Acc: <strong style={{ color: 'var(--text-secondary)' }}>{d.account_label || 'Chưa liên kết'}</strong>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '12px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.75rem', background: 'rgba(99, 102, 241, 0.15)', color: '#818cf8', padding: '1px 6px', borderRadius: '4px', fontWeight: 600, textTransform: 'uppercase' }}>
                                  {d.llm_model || 'qwen'}
                                </span>
                                <span style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.06)', padding: '1px 6px', borderRadius: '4px', textTransform: 'uppercase', fontWeight: 600 }}>
                                  {d.current_language || 'en'}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={getVoiceDisplayName(d.current_voice)}>
                                Voice: {getVoiceDisplayName(d.current_voice)}
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '12px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <span 
                                style={{ 
                                  fontSize: '0.8rem', 
                                  color: 'var(--text-primary)', 
                                  fontWeight: 500,
                                  maxWidth: '120px',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                                title={getDevicePresetName(d)}
                              >
                                {getDevicePresetName(d)}
                              </span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                Ver: <strong style={{ color: 'var(--text-secondary)' }}>{d.app_version || 'N/A'}</strong>
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                              {d.is_auth ? (
                                <ShieldCheck 
                                  size={18} 
                                  style={{ color: '#10b981', flexShrink: 0 }} 
                                  title="Official License" 
                                />
                              ) : (
                                <div style={{ width: '18px', height: '18px' }} /> // Spacer to keep alignment perfect
                              )}
                              <button 
                                onClick={() => setSelectedQrCode(d)}
                                style={{ 
                                  background: 'transparent', 
                                  color: 'var(--primary)', 
                                  padding: '6px', 
                                  borderRadius: '6px', 
                                  border: '1px solid rgba(255,255,255,0.08)', 
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0
                                }}
                                title="Xem mã QR"
                                type="button"
                              >
                                <QrCode size={16} />
                              </button>
                              <button 
                                onClick={() => handleDeleteDevice(d.id)}
                                disabled={isApplyingConfig}
                                style={{ 
                                  background: 'transparent', 
                                  color: '#ef4444', 
                                  padding: '6px', 
                                  borderRadius: '6px', 
                                  border: '1px solid rgba(255,255,255,0.08)', 
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0
                                }}
                                title="Xóa thiết bị"
                                type="button"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', fontSize: '0.82rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>
                  Trang {visiblePage} / {totalPages} (Tổng {filteredDevices.length} thiết bị)
                </span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button 
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    className="glass-panel"
                    type="button"
                    style={{ padding: '6px 12px', fontSize: '0.78rem', cursor: currentPage === 1 ? 'not-allowed' : 'pointer', opacity: currentPage === 1 ? 0.5 : 1 }}
                  >
                    Trước
                  </button>
                  <button 
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className="glass-panel"
                    type="button"
                    style={{ padding: '6px 12px', fontSize: '0.78rem', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', opacity: currentPage === totalPages ? 0.5 : 1 }}
                  >
                    Sau
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: AI Bulk Configuration Form */}
          <div className="glass-panel" style={{ padding: '28px', height: '680px', display: 'flex', flexDirection: 'column' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sliders size={20} style={{ color: '#6366f1' }} /> Đổ cấu hình AI hàng loạt
            </h3>

            {(isApplyingConfig || bulkResult) && <div className="admin-bulk-status" role="status" aria-live="polite">
              {isApplyingConfig ? <>
                <div>Đang xử lý {bulkProgress?.completed || 0} / {bulkProgress?.total || 0} thiết bị</div>
                <progress aria-label="Tiến độ đổ cấu hình" value={bulkProgress?.completed || 0} max={bulkProgress?.total || 1} />
                <div>Thành công: {bulkProgress?.succeeded || 0} · Lỗi / chưa xác nhận: {bulkProgress?.failed || 0}</div>
              </> : <>
                <div>Thành công: {bulkResult.succeeded} · Lỗi / chưa xác nhận: {bulkResult.failed.length}</div>
                {bulkResult.failed.length > 0 && <details><summary>Xem thiết bị lỗi</summary><ul>{bulkResult.failed.map(result => <li key={result.id}>
                  {devices.find(device => device.id === result.id)?.name || result.id}: {result.message}
                </li>)}</ul></details>}
              </>}
            </div>}

            {selectedIds.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', border: '1px dashed var(--border-color)', borderRadius: '12px', color: 'var(--text-muted)', margin: 'auto 0' }}>
                <Cpu size={32} style={{ margin: '0 auto 12px', strokeWidth: 1.5 }} />
                <p>Hãy chọn một hoặc nhiều thiết bị ở danh sách bên trái để bắt đầu cấu hình.</p>
              </div>
            ) : (
              <form onSubmit={handleApplyConfig} style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between', overflow: 'hidden' }}>
                <fieldset disabled={isApplyingConfig} style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <div className="custom-scroll" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', paddingRight: '4px', marginBottom: '16px' }}>
                  <div style={{ background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.2)', padding: '12px 16px', borderRadius: '8px', fontSize: '0.85rem' }}>
                    Đang thiết lập cho <strong>{selectedIds.length}</strong> thiết bị đã chọn.
                  </div>

                  {selectedIds.length === 1 && (
                    <div style={{
                      background: 'rgba(255, 255, 255, 0.01)',
                      border: '1px dashed var(--border-color)',
                      padding: '12px 16px',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}>
                      <div style={{ fontWeight: 600, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Volume2 size={14} /> Cấu hình hiện tại của loa:
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        <div>Mô hình: <strong style={{ color: 'var(--text-primary)' }}>{(devices.find(x => x.id === selectedIds[0])?.llm_model || 'qwen').toUpperCase()}</strong></div>
                        <div>Ngôn ngữ: <strong style={{ color: 'var(--text-primary)' }}>{getLangDisplayName(devices.find(x => x.id === selectedIds[0])?.current_language)}</strong></div>
                        <div style={{ gridColumn: 'span 2' }}>
                          Giọng nói: <strong style={{ color: 'var(--text-primary)' }}>{getVoiceDisplayName(devices.find(x => x.id === selectedIds[0])?.current_voice)}</strong>
                        </div>
                      </div>
                    </div>
                  )}

                {/* Preset Selector */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Chọn nhanh cấu hình mẫu (Presets)</label>
                  <select 
                    value={selectedPreset} 
                    onChange={e => handlePresetChange(e.target.value)}
                    style={{ border: '1px solid var(--primary)', background: 'rgba(99,102,241,0.05)' }}
                  >
                    <option value="">-- Tùy chỉnh (Custom) --</option>
                    {/* Render DB Presets */}
                    {presets.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                    {/* Static backups in case DB is empty */}
                    {presets.length === 0 && (
                      <>
                        <option value="english_lily">Học tiếng Anh với cô Lily 👩‍🏫 (Backup)</option>
                        <option value="vietnamese_story">Kể chuyện cổ tích tiếng Việt 📚 (Backup)</option>
                        <option value="bilingual_tutor">Gia sư song ngữ Anh - Việt 🧠 (Backup)</option>
                      </>
                    )}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Mô hình AI</label>
                    <select value={llmModel} onChange={e => setLlmModel(e.target.value)}>
                      {models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Ngôn ngữ loa</label>
                    <select value={language} onChange={e => {
                      setLanguage(e.target.value);
                      const voiceList = voices[e.target.value] || [];
                      if (voiceList.length > 0) setTtsVoice(voiceList[0].id);
                    }}>
                      {languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Giọng nói Assistant</label>
                  <select value={ttsVoice} onChange={e => setTtsVoice(e.target.value)}>
                    {(voices[language] || []).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </div>

                {/* Advanced Options Accordion Toggle */}
                <div style={{ textAlign: 'center', margin: '4px 0' }}>
                  <button 
                    type="button"
                    onClick={() => setShowAdvancedOptions(!showAdvancedOptions)}
                    style={{ 
                      background: 'transparent', 
                      color: 'var(--primary)', 
                      fontSize: '0.85rem', 
                      fontWeight: 600, 
                      display: 'inline-flex', 
                      alignItems: 'center', 
                      gap: '6px', 
                      textDecoration: 'underline', 
                      cursor: 'pointer', 
                      border: 'none',
                      padding: '4px 8px'
                    }}
                  >
                    <Sliders size={14} />
                    {showAdvancedOptions ? 'Ẩn cấu hình nâng cao' : 'Hiện cấu hình nâng cao (Prompt, Voice, Extensions)'}
                  </button>
                </div>

                {showAdvancedOptions && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', animation: 'fadeIn 0.2s ease' }}>
                    {/* Voice Settings Accordion (Horizontal Sliders) */}
                    <div style={{ 
                      border: '1px solid var(--border-color)', 
                      borderRadius: '12px',
                      overflow: 'hidden',
                      background: 'rgba(255,255,255,0.01)'
                    }}>
                      <div 
                        onClick={() => setShowVoiceSettings(!showVoiceSettings)}
                        style={{ 
                          padding: '12px 16px', 
                          display: 'flex', 
                          justifyContent: 'space-between', 
                          alignItems: 'center', 
                          cursor: 'pointer',
                          background: 'rgba(255,255,255,0.03)',
                          borderBottom: showVoiceSettings ? '1px solid var(--border-color)' : 'none'
                        }}
                      >
                        <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Volume2 size={16} style={{ color: 'var(--primary)' }} /> Voice settings (Cấu hình Giọng nói)
                        </span>
                        {showVoiceSettings ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </div>

                      {showVoiceSettings && (
                        <div style={{ 
                          padding: '20px', 
                          display: 'grid', 
                          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', 
                          gap: '24px'
                        }}>
                          
                          {/* Recognition speed */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 600 }}>
                              <Mic size={14} style={{ color: '#818cf8' }} />
                              <span style={{ color: 'var(--text-primary)' }}>Recognition speed</span>
                            </div>
                            <input 
                              type="range" 
                              min="0" 
                              max="2" 
                              step="1"
                              value={speedOptions.indexOf(asrSpeed)}
                              onChange={e => setAsrSpeed(speedOptions[parseInt(e.target.value)])}
                              style={{ width: '100%', height: '5px', borderRadius: '3px', cursor: 'pointer', accentColor: 'var(--primary)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              <span>Slow</span>
                              <span>Standard</span>
                              <span>Fast</span>
                            </div>
                          </div>

                          {/* Reply speed */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 600 }}>
                              <Volume2 size={14} style={{ color: '#38bdf8' }} />
                              <span style={{ color: 'var(--text-primary)' }}>Reply speed</span>
                            </div>
                            <input 
                              type="range" 
                              min="0" 
                              max="2" 
                              step="1"
                              value={speedOptions.indexOf(ttsSpeechSpeed)}
                              onChange={e => setTtsSpeechSpeed(speedOptions[parseInt(e.target.value)])}
                              style={{ width: '100%', height: '5px', borderRadius: '3px', cursor: 'pointer', accentColor: 'var(--primary)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              <span>Slow</span>
                              <span>Standard</span>
                              <span>Fast</span>
                            </div>
                          </div>

                          {/* Reply pitch */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 600 }}>
                              <Sliders size={14} style={{ color: '#f43f5e' }} />
                              <span style={{ color: 'var(--text-primary)' }}>Reply pitch</span>
                            </div>
                            <input 
                              type="range" 
                              min="0" 
                              max="2" 
                              step="1"
                              value={pitchOptions.indexOf(ttsPitch)}
                              onChange={e => setTtsPitch(pitchOptions[parseInt(e.target.value)])}
                              style={{ width: '100%', height: '5px', borderRadius: '3px', cursor: 'pointer', accentColor: 'var(--primary)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              <span>Low</span>
                              <span>Standard</span>
                              <span>High</span>
                            </div>
                          </div>

                        </div>
                      )}
                    </div>

                    {/* Extensions Configuration */}
                    <div style={{ 
                      border: '1px solid var(--border-color)', 
                      borderRadius: '12px', 
                      padding: '16px',
                      background: 'rgba(255,255,255,0.01)'
                    }}>
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: '12px' }}>
                        Dịch vụ mở rộng (Extensions)
                      </span>
                      
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {/* Weather */}
                        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.85rem', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" 
                            checked={extensions.includes('2')} 
                            onChange={() => handleExtensionToggle('2')}
                            style={{ width: '16px', height: '16px' }}
                          />
                          <Cloud size={16} style={{ color: '#38bdf8' }} /> Thời tiết (Weather)
                        </label>

                        {/* Music */}
                        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.85rem', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" 
                            checked={extensions.includes('9')} 
                            onChange={() => handleExtensionToggle('9')}
                            style={{ width: '16px', height: '16px' }}
                          />
                          <MusicIcon size={16} style={{ color: '#ec4899' }} /> Âm nhạc (Music)
                        </label>

                        {/* Knowledge base */}
                        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.85rem', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" 
                            checked={extensions.includes('104')} 
                            onChange={() => handleExtensionToggle('104')}
                            style={{ width: '16px', height: '16px' }}
                          />
                          <BookOpen size={16} style={{ color: '#10b981' }} /> Cơ sở tri thức (Knowledge Base)
                        </label>
                      </div>
                    </div>

                    {/* Prompt Character */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Prompt Character (System Role)</label>
                      <textarea 
                        rows="4" 
                        value={characterPrompt} 
                        onChange={e => setCharacterPrompt(e.target.value)}
                        style={{ resize: 'vertical', width: '100%', fontSize: '0.85rem' }}
                        required
                      />
                    </div>
                  </div>
                )}

                </div>

                <button type="submit" style={{ background: 'linear-gradient(to right, #10b981, #059669)', color: 'white', padding: '14px', borderRadius: '8px', fontWeight: 600, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', marginTop: '10px', width: '100%' }}>
                  <FileText size={18} /> Đổ cấu hình xuống Loa
                </button>
                </fieldset>
              </form>
            )}
          </div>
        </div>
      )}

      {/* QR Code Detail Modal */}
      {selectedQrCode && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0,0,0,0.8)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(8px)'
        }}>
          <div className="glass-panel animated-fade-in" style={{ padding: '32px', width: '400px', display: 'flex', flexDirection: 'column', alignItems: 'center', border: '1px solid rgba(255,255,255,0.15)' }}>
            <h4 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '8px' }}>Mã QR của thiết bị</h4>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '24px', fontWeight: 600 }}>{selectedQrCode.name || 'Loa Xiaozhi'}</p>
            
            <div style={{ background: 'white', padding: '16px', borderRadius: '12px', display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '24px' }}>
              <img 
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(getQRLink(selectedQrCode.mac_address))}`} 
                alt="Device QR" 
                style={{ width: '200px', height: '200px' }}
              />
            </div>

            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>MAC Address:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{selectedQrCode.mac_address}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Link quét:</span>
                <a href={getQRLink(selectedQrCode.mac_address)} target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', textDecoration: 'none', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {getQRLink(selectedQrCode.mac_address)}
                </a>
              </div>
            </div>

            <button 
              onClick={() => setSelectedQrCode(null)}
              style={{ background: 'var(--text-primary)', color: 'var(--bg-primary)', padding: '10px 24px', borderRadius: '8px', fontWeight: 600, width: '100%' }}
            >
              Đóng lại
            </button>
          </div>
        </div>
      )}

      {/* Preset Details Modal */}
      {viewingPreset && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0,0,0,0.8)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(8px)'
        }}>
          <div className="glass-panel animated-fade-in" style={{ padding: '32px', width: '480px', display: 'flex', flexDirection: 'column', gap: '16px', border: '1px solid rgba(255,255,255,0.15)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.5rem' }}>{viewingPreset.icon || '✨'}</span>
                <div>
                  <h4 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>{viewingPreset.name}</h4>
                  <span style={{ fontSize: '0.72rem', color: '#818cf8', fontWeight: 600 }}>Phiên bản v{viewingPreset.version || 1}</span>
                </div>
              </div>
              <span style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.06)', padding: '4px 10px', borderRadius: '4px', textTransform: 'uppercase', fontWeight: 600 }}>
                {viewingPreset.language}
              </span>
            </div>

            {viewingPreset.description && (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.4', margin: 0 }}>
                {viewingPreset.description}
              </p>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '10px', border: '1px solid var(--border-color)', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Mô hình AI:</span>
                <span style={{ fontWeight: 600 }}>{viewingPreset.llm_model}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Giọng nói:</span>
                <span style={{ fontWeight: 600 }}>{getVoiceDisplayName(viewingPreset.tts_voice)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Recognition speed (ASR):</span>
                <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{viewingPreset.asr_speed}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Reply speed (TTS):</span>
                <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{viewingPreset.tts_speech_speed}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Pitch:</span>
                <span style={{ fontWeight: 600 }}>{viewingPreset.tts_pitch === 0 ? 'Standard' : viewingPreset.tts_pitch > 0 ? 'High' : 'Low'} ({viewingPreset.tts_pitch})</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>MCP Endpoints (Extensions):</span>
                <span style={{ fontWeight: 600 }}>{viewingPreset.mcp_endpoints?.join(', ') || 'None'}</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Prompt Character (System Role):</span>
              <textarea 
                readOnly
                rows="4" 
                value={viewingPreset.character || ''} 
                style={{ width: '100%', fontSize: '0.8rem', background: 'rgba(0,0,0,0.2)', cursor: 'default', resize: 'none' }}
              />
            </div>

            <button 
              onClick={() => setViewingPreset(null)}
              style={{ background: 'var(--text-primary)', color: 'var(--bg-primary)', padding: '10px 24px', borderRadius: '8px', fontWeight: 600, width: '100%', cursor: 'pointer', border: 'none', marginTop: '8px' }}
            >
              Đóng lại
            </button>
          </div>
        </div>
      )}

      {/* Footer copyright */}
      <footer style={{
        textAlign: 'center',
        padding: '32px 24px 8px',
        fontSize: '0.78rem',
        color: 'var(--text-muted)',
        zIndex: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px'
      }}>
        <span>&copy; {new Date().getFullYear()} Globy AI Connect. Hỗ trợ hệ điều hành Xiaozhi Dashboard Lite.</span>
        <span style={{
          background: 'rgba(99, 102, 241, 0.1)',
          color: '#6366f1',
          padding: '2px 8px',
          borderRadius: '12px',
          fontSize: '0.72rem',
          fontWeight: 600,
          border: '1px solid rgba(99, 102, 241, 0.2)'
        }}>
          v1.1.1
        </span>
      </footer>

      {/* CSS Spin effect for loader */}
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .spin {
          animation: spin 1s linear infinite;
        }
      `}</style>
    </div>
  );
}
