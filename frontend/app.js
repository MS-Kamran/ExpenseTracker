/**
 * Ledger — Interactive Personal Expense Tracker PWA
 *
 * SETUP:
 *   1. Deploy /backend/Code.gs as a Google Apps Script Web App.
 *   2. Paste your deployed Web App URL into CONFIG.APPS_SCRIPT_URL below
 *      (or enter it inside the app via the sync status pill).
 */
const CONFIG = {
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwS0CMbQww2G3cwDqSshu2ITP5vU3XWtU8lh0-abu9dzhFENj8xw90bIuUQBbOT_aDe4w/exec',
  SPREADSHEET_ID: '16BR17emwnQKL3Sc2_VYTUj8H4q942V0xc7_Z6hNFCVo',
  CURRENCY_SYMBOL: '৳',
  CURRENCY_CODE: 'BDT',
  DEFAULT_CATEGORIES: [
    'Food',
    'Transportation',
    'Entertainment',
    'Bills & Utilities',
    'Shopping',
    'Health',
    'Other',
  ],
  DEFAULT_INCOME_SOURCES: ['Salary', 'Freelance', 'Bonus', 'Business', 'Other'],
  FALLBACK_EXPENSE_AMOUNTS: [50, 100, 200, 500, 1000],
  FALLBACK_INCOME_AMOUNTS: [5000, 10000, 25000, 50000],
};

const STORAGE_KEYS = {
  CACHE: 'et_cache_v1',
  PENDING: 'et_pending_v1',
  CUSTOM_URL: 'et_api_url_v1',
  TARGET: 'et_target_v1',
  THEME: 'et_theme_v1',
  UI_STYLE: 'et_ui_style_v1',
};

const TARGET_PRESETS = {
  saver3070: [
    { name: 'Food', kind: 'expense', pct: 15 },
    { name: 'Travel', kind: 'expense', pct: 10 },
    { name: 'Other', kind: 'expense', pct: 5 },
    { name: 'Savings', kind: 'savings', pct: 70 },
  ],
  rule503020: [
    { name: 'Bills & Utilities', kind: 'expense', pct: 30 },
    { name: 'Food', kind: 'expense', pct: 20 },
    { name: 'Transportation', kind: 'expense', pct: 15 },
    { name: 'Entertainment', kind: 'expense', pct: 15 },
    { name: 'Savings', kind: 'savings', pct: 20 },
  ],
  travelLife: [
    { name: 'Travel', kind: 'expense', pct: 20 },
    { name: 'Food', kind: 'expense', pct: 20 },
    { name: 'Shopping', kind: 'expense', pct: 10 },
    { name: 'Savings', kind: 'savings', pct: 50 },
  ],
  studentLean: [
    { name: 'Food', kind: 'expense', pct: 25 },
    { name: 'Transportation', kind: 'expense', pct: 15 },
    { name: 'Health', kind: 'expense', pct: 10 },
    { name: 'Savings', kind: 'savings', pct: 50 },
  ],
};

const MONO_PALETTE = [
  '#FFFFFF',
  '#D9D9D9',
  '#B3B3B3',
  '#8E8E8E',
  '#6E6E6E',
  '#525252',
];

const LIGHT_MONO_PALETTE = [
  '#0B0B0F',
  '#34343E',
  '#5C5C68',
  '#82828E',
  '#A5A5B0',
  '#C7C7D1',
];

const state = {
  expenses: [],
  income: [],
  customCategories: [],
  pendingOps: [],
  lastSync: null,
  lastSyncError: '',
  theme: 'dark', // 'dark' | 'light'
  uiStyle: '3d', // '3d' | 'classic'
  timeframe: 'daily', // Opens on Daily Spending by default
  historyScope: 'all', // 'all' | 'monthly' | 'weekly' | 'daily'
  activeView: 'dashboard',
  entryMode: 'expense',
  selectedCategory: 'Food',
  selectedSource: 'Salary',
  categoryChartType: 'doughnut',
  trendChartType: 'bar',
  selectedCategoryIndex: null,
  historyTypeFilter: 'all',
  historyCategoryFilter: 'all',
  historySearch: '',
  activeRequests: 0,
  syncEpoch: 0,
  categoryChart: null,
  trendChart: null,
  pendingUndoDelete: null,
  clearConfirmArmed: false,
  editingTx: null,
  inspectedTx: null,
  draftAllocations: [],
  target: {
    enabled: true,
    presetId: 'saver3070',
    allocations: TARGET_PRESETS.saver3070.map((a) => ({ ...a })),
    monthlyIncomeGoal: 0,
  },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* --------------------------------------------------------------------------
   Haptics & Helpers: Dates, Normalization, Currency, IDs, Escaping
   -------------------------------------------------------------------------- */

function haptic(kind = 'tap') {
  if (!navigator.vibrate) return;
  try {
    if (kind === 'warn') {
      navigator.vibrate([18, 40, 24]);
    } else if (kind === 'success') {
      navigator.vibrate([10, 24, 10]);
    } else {
      navigator.vibrate(8);
    }
  } catch {
    // Ignore unsupported vibration calls
  }
}

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDateStr(raw) {
  if (!raw) return getTodayStr();
  const str = String(raw).trim();
  const isoPrefix = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix && !str.includes('T')) {
    return isoPrefix[1];
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return isoPrefix ? isoPrefix[1] : getTodayStr();
}

function normalizeTransaction(item, forcedType = null) {
  if (!item || typeof item !== 'object') return null;
  const type = forcedType || (item.type === 'income' ? 'income' : 'expense');
  const amount = Math.round((Number(item.amount) || 0) * 100) / 100;
  if (!(amount > 0)) return null;

  const base = {
    id: String(item.id || generateId(type === 'income' ? 'inc' : 'exp')),
    timestamp: String(item.timestamp || new Date().toISOString()),
    date: normalizeDateStr(item.date),
    amount,
    type,
  };

  if (type === 'income') {
    base.source = String(item.source || 'Salary').trim() || 'Salary';
  } else {
    base.category = String(item.category || 'Other').trim() || 'Other';
    base.note = String(item.note || item.itemNote || '').trim();
  }
  return base;
}

function shiftDateStr(baseDateStr, deltaDays) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatBDT(value, { signed = false, compact = false } = {}) {
  const num = Number(value) || 0;
  const abs = Math.abs(num);

  let formatted;
  if (compact && abs >= 1000) {
    const k = abs / 1000;
    formatted = `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  } else {
    const hasDecimals = Math.abs(abs - Math.round(abs)) > 0.001;
    formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    });
  }

  if (signed) {
    const sign = num >= 0 ? '+' : '−';
    return `${sign}${CONFIG.CURRENCY_SYMBOL}${formatted}`;
  }
  if (num < 0) return `−${CONFIG.CURRENCY_SYMBOL}${formatted}`;
  return `${CONFIG.CURRENCY_SYMBOL}${formatted}`;
}

function formatShortDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatGroupDateHeader(dateStr) {
  const today = getTodayStr();
  if (dateStr === today) return `Today · ${formatShortDate(dateStr)}`;
  if (dateStr === shiftDateStr(today, -1)) return `Yesterday · ${formatShortDate(dateStr)}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || 'Unknown Date';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const currentYear = new Date().getFullYear();
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(y !== currentYear ? { year: 'numeric' } : {}),
  });
}

function generateId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getApiUrl() {
  const override = localStorage.getItem(STORAGE_KEYS.CUSTOM_URL);
  const candidate = (override || CONFIG.APPS_SCRIPT_URL || '').trim();
  if (!candidate || candidate.includes('PASTE_YOUR_GOOGLE_APPS_SCRIPT')) {
    return '';
  }
  return candidate;
}

function isConfigured() {
  return Boolean(getApiUrl());
}

/* --------------------------------------------------------------------------
   Local Persistence (Instant Launch + Offline Queue + Target Config)
   -------------------------------------------------------------------------- */

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
    if (raw) {
      const parsed = JSON.parse(raw);
      state.expenses = Array.isArray(parsed.expenses)
        ? parsed.expenses.map((e) => normalizeTransaction(e, 'expense')).filter(Boolean)
        : [];
      state.income = Array.isArray(parsed.income)
        ? parsed.income.map((i) => normalizeTransaction(i, 'income')).filter(Boolean)
        : [];
      state.customCategories = Array.isArray(parsed.customCategories) ? parsed.customCategories : [];
      state.lastSync = parsed.lastSync || null;
    }
  } catch (err) {
    console.warn('Cache parse error:', err);
  }

  try {
    const pendingRaw = localStorage.getItem(STORAGE_KEYS.PENDING);
    state.pendingOps = pendingRaw ? JSON.parse(pendingRaw) : [];
  } catch {
    state.pendingOps = [];
  }

  try {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME);
    state.theme = savedTheme === 'light' ? 'light' : 'dark';
  } catch {
    state.theme = 'dark';
  }

  try {
    const savedUiStyle = localStorage.getItem(STORAGE_KEYS.UI_STYLE);
    state.uiStyle = savedUiStyle === 'classic' ? 'classic' : '3d';
  } catch {
    state.uiStyle = '3d';
  }

  try {
    const targetRaw = localStorage.getItem(STORAGE_KEYS.TARGET);
    if (targetRaw) {
      const parsed = JSON.parse(targetRaw);
      if (Array.isArray(parsed.allocations) && parsed.allocations.length > 0) {
        const cleanAllocs = parsed.allocations
          .map((a) => ({
            name: String(a.name || '').trim() || 'Other',
            kind: a.kind === 'savings' ? 'savings' : 'expense',
            pct: Math.min(100, Math.max(0, Math.round((Number(a.pct) || 0) * 10) / 10)),
          }))
          .filter((a) => a.pct > 0);
        if (cleanAllocs.length > 0) {
          state.target = {
            enabled: parsed.enabled !== false,
            presetId: parsed.presetId || 'custom',
            allocations: cleanAllocs,
            monthlyIncomeGoal: Math.max(0, Number(parsed.monthlyIncomeGoal) || 0),
          };
        }
      } else if (typeof parsed.expensePct === 'number') {
        const expPct = Math.min(95, Math.max(5, Math.round(parsed.expensePct || 30)));
        state.target = {
          enabled: parsed.enabled !== false,
          presetId: 'custom',
          allocations: [
            { name: 'Expenses', kind: 'expense', pct: expPct },
            { name: 'Savings', kind: 'savings', pct: 100 - expPct },
          ],
          monthlyIncomeGoal: Math.max(0, Number(parsed.monthlyIncomeGoal) || 0),
        };
      }
    }
  } catch {
    // Keep default 30/70 split
  }
}

function saveCache() {
  try {
    localStorage.setItem(
      STORAGE_KEYS.CACHE,
      JSON.stringify({
        expenses: state.expenses,
        income: state.income,
        customCategories: state.customCategories,
        lastSync: state.lastSync,
      })
    );
  } catch (err) {
    console.warn('Failed to save cache:', err);
  }
}

function savePendingOps() {
  try {
    localStorage.setItem(STORAGE_KEYS.PENDING, JSON.stringify(state.pendingOps));
  } catch (err) {
    console.warn('Failed to save pending queue:', err);
  }
}

function saveTargetSettings() {
  try {
    localStorage.setItem(STORAGE_KEYS.TARGET, JSON.stringify(state.target));
  } catch (err) {
    console.warn('Failed to save target settings:', err);
  }
}

function getChartPalette() {
  return state.theme === 'light' ? LIGHT_MONO_PALETTE : MONO_PALETTE;
}

function applyTheme(rerenderCharts = false) {
  const isLight = state.theme === 'light';
  document.body.classList.toggle('theme-light', isLight);

  const sun = $('#themeIconSun');
  const moon = $('#themeIconMoon');
  if (sun && moon) {
    sun.classList.toggle('hidden', !isLight);
    moon.classList.toggle('hidden', isLight);
  }

  const targetStatus = computeMonthlyTargetStatus();
  const themeMeta = $('#themeColorMeta');
  if (themeMeta) {
    if (targetStatus.exceeded) {
      themeMeta.setAttribute('content', isLight ? '#FFE5E5' : '#1A0505');
    } else {
      themeMeta.setAttribute('content', isLight ? '#F5F5F7' : '#000000');
    }
  }

  if (rerenderCharts) {
    if (state.categoryChart) {
      state.categoryChart.destroy();
      state.categoryChart = null;
    }
    if (state.trendChart) {
      state.trendChart.destroy();
      state.trendChart = null;
    }
    renderDashboard();
  }
}

function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, state.theme);
  } catch {
    // Ignore storage error
  }
  haptic('tap');
  applyTheme(true);
  showToast(state.theme === 'light' ? 'Day mode enabled' : 'Night mode enabled');
}

function getAllCategories() {
  const map = new Map();
  const add = (cat) => {
    const clean = String(cat || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, clean);
  };
  CONFIG.DEFAULT_CATEGORIES.forEach(add);
  state.customCategories.forEach(add);
  state.target.allocations.forEach((a) => {
    if (a.kind === 'expense' && a.name.toLowerCase() !== 'expenses') {
      add(a.name);
    }
  });
  state.expenses.forEach((e) => add(e.category));
  return Array.from(map.values());
}

/* --------------------------------------------------------------------------
   Google Apps Script API Client (Race-Safe & CORS Preflight-Free)
   -------------------------------------------------------------------------- */

async function apiGetAll() {
  const url = getApiUrl();
  if (!url) return null;
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}action=getAll&t=${Date.now()}`, {
    method: 'GET',
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Failed to fetch data');
  return data;
}

async function apiPost(payload) {
  const url = getApiUrl();
  if (!url) return null;
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    // text/plain prevents CORS preflight OPTIONS failure on Google Apps Script
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function updateSyncStatusUI() {
  const dot = $('#syncDot');
  const text = $('#syncText');
  const refreshBtn = $('#refreshBtn');
  const syncing = state.activeRequests > 0;

  refreshBtn.classList.toggle('spinning', syncing);
  dot.classList.remove('online', 'syncing');

  if (!isConfigured()) {
    text.textContent = 'Local Mode · Tap to link Sheet';
  } else if (syncing) {
    dot.classList.add('syncing');
    text.textContent = 'Syncing Sheet...';
  } else if (!navigator.onLine) {
    text.textContent = state.pendingOps.length
      ? `Offline · ${state.pendingOps.length} queued`
      : 'Offline · Cached';
  } else if (state.pendingOps.length > 0) {
    dot.classList.add('online');
    text.textContent = `Pending Sync (${state.pendingOps.length})`;
  } else if (state.lastSyncError) {
    text.textContent = 'Sync retry needed · Tap';
  } else {
    dot.classList.add('online');
    text.textContent = state.lastSync ? 'Synced with Sheet' : 'Sheet Connected';
  }

  $('#pendingQueueCount').textContent = String(state.pendingOps.length);
  $('#lastSyncTime').textContent = state.lastSync
    ? new Date(state.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Never';
}

async function flushPendingOps() {
  if (!isConfigured() || !navigator.onLine || state.pendingOps.length === 0) return;

  const remaining = [];
  for (let i = 0; i < state.pendingOps.length; i++) {
    const op = state.pendingOps[i];
    try {
      await apiPost(op);
    } catch (err) {
      console.warn('Queued op sync failed:', op.action, err);
      remaining.push(...state.pendingOps.slice(i));
      break;
    }
  }
  state.pendingOps = remaining;
  savePendingOps();
}

async function syncWithBackend({ silent = false } = {}) {
  if (!isConfigured()) {
    updateSyncStatusUI();
    return;
  }

  commitPendingUndoDelete();
  const epochAtStart = state.syncEpoch;
  state.activeRequests++;
  state.lastSyncError = '';
  updateSyncStatusUI();

  try {
    await flushPendingOps();
    const data = await apiGetAll();
    if (data && epochAtStart === state.syncEpoch && state.pendingOps.length === 0) {
      state.expenses = Array.isArray(data.expenses)
        ? data.expenses.map((e) => normalizeTransaction(e, 'expense')).filter(Boolean)
        : [];
      state.income = Array.isArray(data.income)
        ? data.income.map((i) => normalizeTransaction(i, 'income')).filter(Boolean)
        : [];
      if (Array.isArray(data.categories)) {
        const defaultLower = new Set(CONFIG.DEFAULT_CATEGORIES.map((c) => c.toLowerCase()));
        const custom = data.categories.filter((c) => !defaultLower.has(String(c).toLowerCase()));
        state.customCategories = Array.from(new Set([...state.customCategories, ...custom]));
      }
      state.lastSync = new Date().toISOString();
      state.lastSyncError = '';
      saveCache();
      renderAll();
      if (!silent) showToast('Synced with Google Sheets');
    }
  } catch (err) {
    console.warn('Sync failed:', err);
    state.lastSyncError = err && err.message ? err.message : 'Sync failed';
    renderHistory();
    if (!silent) showToast('Sync failed — showing cached data');
  } finally {
    state.activeRequests = Math.max(0, state.activeRequests - 1);
    updateSyncStatusUI();
  }
}

async function dispatchMutation(payload) {
  if (!isConfigured()) {
    updateSyncStatusUI();
    return;
  }

  if (!navigator.onLine) {
    state.pendingOps.push(payload);
    savePendingOps();
    updateSyncStatusUI();
    return;
  }

  state.activeRequests++;
  updateSyncStatusUI();
  try {
    await apiPost(payload);
    state.lastSync = new Date().toISOString();
    state.lastSyncError = '';
    saveCache();
  } catch (err) {
    console.warn('Mutation queued after error:', err);
    state.pendingOps.push(payload);
    savePendingOps();
    showToast('Saved locally — will retry sync');
  } finally {
    state.activeRequests = Math.max(0, state.activeRequests - 1);
    updateSyncStatusUI();
  }
}

/* --------------------------------------------------------------------------
   Financial Calculations, Timeframe Filtering & Monthly Target Guard
   -------------------------------------------------------------------------- */

function formatRangeEndpoint(dateStr, includeYear = false) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

function diffDaysInclusive(startStr, endStr) {
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
}

function getTimeframeBounds(tf) {
  const today = getTodayStr();
  if (tf === 'daily') {
    return {
      start: today,
      end: today,
      label: 'TODAY',
      rangeText: formatShortDate(today),
      avgDivisor: 1,
      avgBasis: 'Today total',
    };
  }
  if (tf === 'weekly') {
    const start = shiftDateStr(today, -6);
    return {
      start,
      end: today,
      label: 'LAST 7 DAYS',
      rangeText: `${formatShortDate(start)} – ${formatShortDate(today)}`,
      avgDivisor: 7,
      avgBasis: '7-day average',
    };
  }
  if (tf === 'all') {
    const allDates = [...state.expenses, ...state.income]
      .map((item) => normalizeDateStr(item.date))
      .filter(Boolean)
      .sort();

    if (allDates.length === 0) {
      return {
        start: null,
        end: null,
        label: 'ALL TIME',
        rangeText: 'Full history',
        avgDivisor: 1,
        avgBasis: 'All-time total',
      };
    }

    const minDate = allDates[0];
    const maxDate = allDates[allDates.length - 1];
    const spanEnd = maxDate > today ? maxDate : today;
    const spanDays = diffDaysInclusive(minDate, spanEnd);
    const currentYear = today.slice(0, 4);
    const includeYear = minDate.slice(0, 4) !== maxDate.slice(0, 4) || minDate.slice(0, 4) !== currentYear;
    const rangeText =
      minDate === maxDate
        ? formatRangeEndpoint(minDate, includeYear)
        : `${formatRangeEndpoint(minDate, includeYear)} – ${formatRangeEndpoint(maxDate, includeYear)}`;

    return {
      start: null,
      end: null,
      label: 'ALL TIME',
      rangeText,
      avgDivisor: spanDays,
      avgBasis: `${spanDays} day${spanDays > 1 ? 's' : ''} total`,
    };
  }
  const monthStart = `${today.slice(0, 7)}-01`;
  const dayOfMonth = Math.max(1, Number(today.slice(8, 10)) || 1);
  const dt = new Date();
  const monthName = dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return {
    start: monthStart,
    end: today,
    label: 'THIS MONTH',
    rangeText: monthName,
    avgDivisor: dayOfMonth,
    avgBasis: `${dayOfMonth} day${dayOfMonth > 1 ? 's' : ''} elapsed`,
  };
}

function filterByDateBounds(items, start, end) {
  if (!start && !end) return items;
  return items.filter((item) => {
    const d = normalizeDateStr(item.date);
    return (!start || d >= start) && (!end || d <= end);
  });
}

function sortNewestFirst(items) {
  return [...items].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
  });
}

function computePeriodStats() {
  const bounds = getTimeframeBounds(state.timeframe);
  const periodExpenses = sortNewestFirst(filterByDateBounds(state.expenses, bounds.start, bounds.end));
  const periodIncome = sortNewestFirst(filterByDateBounds(state.income, bounds.start, bounds.end));

  const totalSpent = periodExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalIncome = periodIncome.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const net = totalIncome - totalSpent;
  const dailyAvg = totalSpent / bounds.avgDivisor;

  const byCategoryMap = {};
  periodExpenses.forEach((e) => {
    const cat = e.category || 'Other';
    byCategoryMap[cat] = (byCategoryMap[cat] || 0) + (Number(e.amount) || 0);
  });

  const categoriesRanked = Object.entries(byCategoryMap)
    .map(([category, amount]) => ({
      category,
      amount,
      pct: totalSpent > 0 ? (amount / totalSpent) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    bounds,
    periodExpenses,
    periodIncome,
    totalSpent,
    totalIncome,
    net,
    dailyAvg,
    categoriesRanked,
  };
}

function computeMonthlyTargetStatus(extraExpenseAmount = 0, extraCategory = '') {
  const today = getTodayStr();
  const monthPrefix = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const dayOfMonth = Math.max(1, Number(today.slice(8, 10)) || 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const remainingDays = Math.max(1, daysInMonth - dayOfMonth + 1);

  const monthExpenses = state.expenses.filter((e) => e.date.startsWith(monthPrefix));
  const monthIncomeList = state.income.filter((i) => i.date.startsWith(monthPrefix));

  const extraAmt = Number(extraExpenseAmount) || 0;
  const monthSpent = monthExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) + extraAmt;
  const loggedIncome = monthIncomeList.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const todaySpent =
    state.expenses
      .filter((e) => e.date === today)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0) + extraAmt;

  const byCatMonth = {};
  monthExpenses.forEach((e) => {
    const key = String(e.category || 'Other').trim().toLowerCase();
    byCatMonth[key] = (byCatMonth[key] || 0) + (Number(e.amount) || 0);
  });
  if (extraAmt !== 0 && extraCategory) {
    const key = String(extraCategory).trim().toLowerCase();
    byCatMonth[key] = Math.max(0, (byCatMonth[key] || 0) + extraAmt);
  }

  const baselineGoal = Number(state.target.monthlyIncomeGoal) || 0;
  const effectiveIncome = loggedIncome > 0 ? loggedIncome : baselineGoal;
  const usingBaseline = loggedIncome <= 0 && baselineGoal > 0;

  const allocs = Array.isArray(state.target.allocations) && state.target.allocations.length > 0
    ? state.target.allocations
    : TARGET_PRESETS.saver3070;

  const expenseAllocs = allocs.filter((a) => a.kind !== 'savings');
  const savingsAllocs = allocs.filter((a) => a.kind === 'savings');

  const rawExpenseLimitPct = expenseAllocs.reduce((s, a) => s + (Number(a.pct) || 0), 0);
  const rawSavingsPct = savingsAllocs.reduce((s, a) => s + (Number(a.pct) || 0), 0);
  const limitPct = Math.round(rawExpenseLimitPct * 10) / 10;
  const savingsGoalPct = Math.round((rawSavingsPct > 0 ? rawSavingsPct : Math.max(0, 100 - limitPct)) * 10) / 10;

  if (effectiveIncome <= 0) {
    return {
      hasIncome: false,
      enabled: state.target.enabled,
      limitPct,
      savingsGoalPct,
      effectiveIncome: 0,
      usingBaseline: false,
      monthSpent,
      todaySpent,
      allowedExpense: 0,
      targetSavingsAmount: 0,
      actualExpensePct: 0,
      actualSavingsPct: 0,
      actualSavingsAmount: -monthSpent,
      overAmount: 0,
      remainingBudget: 0,
      dailyCap: 0,
      safeDailyLeft: 0,
      exceeded: false,
      overallExceeded: false,
      overBuckets: [],
      buckets: allocs.map((a) => ({
        ...a,
        spent: a.kind === 'savings' ? 0 : byCatMonth[a.name.toLowerCase()] || 0,
        cap: 0,
        actualPct: 0,
        over: false,
        near: false,
      })),
      nearLimit: false,
    };
  }

  const allowedExpense = effectiveIncome * (limitPct / 100);
  const targetSavingsAmount = effectiveIncome * (savingsGoalPct / 100);
  const actualExpensePct = (monthSpent / effectiveIncome) * 100;
  const actualSavingsPct = ((effectiveIncome - monthSpent) / effectiveIncome) * 100;
  const actualSavingsAmount = effectiveIncome - monthSpent;
  const remainingBudget = allowedExpense - monthSpent;
  const overAmount = Math.max(0, monthSpent - allowedExpense);
  const dailyCap = allowedExpense / daysInMonth;
  const safeDailyLeft = Math.max(0, remainingBudget / remainingDays);

  const buckets = allocs.map((a) => {
    const cap = effectiveIncome * ((Number(a.pct) || 0) / 100);
    if (a.kind === 'savings') {
      const savedRatioPct = actualSavingsPct;
      const underSavings = state.target.enabled && actualExpensePct > limitPct + 0.01;
      return {
        ...a,
        spent: actualSavingsAmount,
        cap,
        actualPct: savedRatioPct,
        over: underSavings,
        near: false,
      };
    }
    const catKey = a.name.trim().toLowerCase();
    const spent = catKey === 'expenses' ? monthSpent : byCatMonth[catKey] || 0;
    const catPct = (spent / effectiveIncome) * 100;
    const over = Boolean(state.target.enabled && catPct > a.pct + 0.01);
    const near = Boolean(state.target.enabled && !over && catPct >= a.pct * 0.85);
    return {
      ...a,
      spent,
      cap,
      actualPct: catPct,
      over,
      near,
    };
  });

  const overBuckets = buckets.filter((b) => b.kind !== 'savings' && b.over);
  const overallExceeded = Boolean(state.target.enabled && actualExpensePct > limitPct + 0.01);
  const exceeded = Boolean(state.target.enabled && (overallExceeded || overBuckets.length > 0));
  const nearLimit = Boolean(
    state.target.enabled &&
      !exceeded &&
      (actualExpensePct >= limitPct * 0.85 || buckets.some((b) => b.near))
  );

  return {
    hasIncome: true,
    enabled: state.target.enabled,
    limitPct,
    savingsGoalPct,
    effectiveIncome,
    usingBaseline,
    monthSpent,
    todaySpent,
    allowedExpense,
    targetSavingsAmount,
    actualExpensePct,
    actualSavingsPct,
    actualSavingsAmount,
    overAmount,
    remainingBudget,
    dailyCap,
    safeDailyLeft,
    exceeded,
    overallExceeded,
    overBuckets,
    buckets,
    nearLimit,
  };
}

function applyTargetAlertTheme(targetStatus) {
  const isRed = Boolean(targetStatus.exceeded);
  document.body.classList.toggle('target-exceeded', isRed);

  const isLight = state.theme === 'light';
  const themeMeta = $('#themeColorMeta');
  if (themeMeta) {
    if (isRed) {
      themeMeta.setAttribute('content', isLight ? '#FFE5E5' : '#1A0505');
    } else {
      themeMeta.setAttribute('content', isLight ? '#F5F5F7' : '#000000');
    }
  }

  $('#headerAlertPill').classList.toggle('hidden', !isRed);

  const banner = $('#targetAlertBanner');
  if (isRed) {
    banner.classList.remove('hidden');
    if (targetStatus.overallExceeded) {
      $('#targetAlertTitle').textContent = `EXPENSE TARGET EXCEEDED (${targetStatus.actualExpensePct.toFixed(1)}% / ${targetStatus.limitPct}%)`;
      $('#targetAlertDesc').textContent = `Over ${targetStatus.limitPct}% cap by ${formatBDT(targetStatus.overAmount)} · Savings at ${Math.max(0, targetStatus.actualSavingsPct).toFixed(1)}%`;
    } else {
      const firstOver = targetStatus.overBuckets[0];
      $('#targetAlertTitle').textContent = `${firstOver.name.toUpperCase()} TARGET EXCEEDED (${firstOver.actualPct.toFixed(1)}% / ${firstOver.pct}%)`;
      $('#targetAlertDesc').textContent = `Over ${firstOver.name} cap (${formatBDT(firstOver.cap)}) · Spent ${formatBDT(firstOver.spent)}`;
    }
  } else {
    banner.classList.add('hidden');
  }
}

function renderTargetTrackerCard(targetStatus) {
  const {
    enabled,
    hasIncome,
    limitPct,
    savingsGoalPct,
    monthSpent,
    allowedExpense,
    actualExpensePct,
    actualSavingsPct,
    actualSavingsAmount,
    overAmount,
    remainingBudget,
    dailyCap,
    todaySpent,
    usingBaseline,
    buckets,
  } = targetStatus;

  $('#targetSplitBtnLabel').textContent = `${limitPct} / ${savingsGoalPct}%`;
  $('#targetCardSubtitle').textContent = enabled
    ? `Max ${limitPct}% Expense · Min ${savingsGoalPct}% Savings${usingBaseline ? ' (Baseline)' : ''}`
    : 'Target alerts paused · Tap to enable';

  const marker = $('#targetMarker');
  marker.style.left = `${Math.min(98, Math.max(2, limitPct))}%`;
  $('#targetMarkerLabel').textContent = `${limitPct}%`;

  const badge = $('#targetStateBadge');
  const fill = $('#targetProgressFill');
  const allocListEl = $('#targetAllocationsList');
  badge.classList.remove('warn', 'exceeded', 'neutral');
  fill.classList.remove('ok', 'warn', 'exceeded');

  if (!enabled) {
    badge.classList.add('neutral');
    badge.textContent = 'PAUSED';
    fill.style.width = '0%';
    $('#targetSpentPct').textContent = '—';
    $('#targetSpentAmt').textContent = formatBDT(monthSpent);
    $('#targetLimitPct').textContent = `${limitPct}%`;
    $('#targetLimitAmt').textContent = hasIncome ? formatBDT(allowedExpense) : 'No income';
    $('#targetSavingsPct').textContent = `${savingsGoalPct}%`;
    $('#targetSavingsAmt').textContent = hasIncome ? formatBDT(actualSavingsAmount) : '—';
    $('#targetDailyPace').textContent = 'Enable Red Alert Target Guard to monitor monthly limits.';
    allocListEl.innerHTML = '';
    return;
  }

  if (!hasIncome) {
    badge.classList.add('neutral');
    badge.textContent = 'AWAITING INCOME';
    fill.style.width = '0%';
    $('#targetSpentPct').textContent = '0%';
    $('#targetSpentAmt').textContent = formatBDT(monthSpent);
    $('#targetLimitPct').textContent = `${limitPct}%`;
    $('#targetLimitAmt').textContent = 'Set/Log Income';
    $('#targetSavingsPct').textContent = `${savingsGoalPct}%`;
    $('#targetSavingsAmt').textContent = '—';
    $('#targetDailyPace').innerHTML = `<span>Log monthly income or tap <strong>${limitPct} / ${savingsGoalPct}%</strong> to set a baseline.</span>`;
    allocListEl.innerHTML = buckets
      .map((b) => {
        const isSav = b.kind === 'savings';
        return `
          <div class="target-alloc-row">
            <div class="target-alloc-top">
              <span class="target-alloc-name">${escapeHtml(b.name)} <span class="target-alloc-kind ${isSav ? 'savings' : ''}">${isSav ? 'Save' : 'Cap'} ${b.pct}%</span></span>
              <span class="target-alloc-meta">${isSav ? 'Goal' : formatBDT(b.spent)}</span>
            </div>
          </div>
        `;
      })
      .join('');
    return;
  }

  const barWidth = Math.min(100, Math.max(0, actualExpensePct));
  fill.style.width = `${barWidth}%`;

  if (targetStatus.exceeded) {
    badge.classList.add('exceeded');
    badge.textContent = targetStatus.overallExceeded ? 'EXCEEDED' : 'CAT OVER';
    fill.classList.add('exceeded');
  } else if (targetStatus.nearLimit) {
    badge.classList.add('warn');
    badge.textContent = 'NEAR LIMIT';
    fill.classList.add('warn');
  } else {
    fill.classList.add('ok');
    badge.textContent = 'ON TRACK';
  }

  $('#targetSpentPct').textContent = `${actualExpensePct.toFixed(1)}%`;
  $('#targetSpentAmt').textContent = formatBDT(monthSpent);
  $('#targetLimitPct').textContent = `${limitPct}%`;
  $('#targetLimitAmt').textContent = formatBDT(allowedExpense);
  $('#targetSavingsPct').textContent = `${Math.max(-999, actualSavingsPct).toFixed(1)}%`;
  $('#targetSavingsAmt').textContent = formatBDT(actualSavingsAmount);

  if (targetStatus.overallExceeded) {
    $('#targetDailyPace').innerHTML = `
      <span>Over ${limitPct}% cap by <strong>${formatBDT(overAmount)}</strong></span>
      <span>Today: ${formatBDT(todaySpent)}</span>
    `;
  } else if (targetStatus.overBuckets.length > 0) {
    const names = targetStatus.overBuckets.map((b) => b.name).join(', ');
    $('#targetDailyPace').innerHTML = `
      <span>Over budget in <strong>${escapeHtml(names)}</strong></span>
      <span>Today: ${formatBDT(todaySpent)}</span>
    `;
  } else {
    $('#targetDailyPace').innerHTML = `
      <span>Left in ${limitPct}% cap: <strong>${formatBDT(remainingBudget)}</strong></span>
      <span>Daily cap: ${formatBDT(dailyCap)} · Today: ${formatBDT(todaySpent)}</span>
    `;
  }

  allocListEl.innerHTML = buckets
    .map((b) => {
      const isSav = b.kind === 'savings';
      const fillRatio = b.pct > 0 ? Math.min(100, Math.max(0, (b.actualPct / b.pct) * 100)) : 0;
      const stateClass = isSav
        ? b.over
          ? 'exceeded'
          : 'ok'
        : b.over
        ? 'exceeded'
        : b.near
        ? 'warn'
        : 'ok';
      const statusLabel = isSav
        ? `${Math.max(0, b.actualPct).toFixed(1)}% / ${b.pct}%`
        : `${b.actualPct.toFixed(1)}% / ${b.pct}% · ${formatBDT(b.spent)} / ${formatBDT(b.cap)}`;

      return `
        <div class="target-alloc-row ${b.over ? 'over' : ''}">
          <div class="target-alloc-top">
            <span class="target-alloc-name">
              ${escapeHtml(b.name)}
              <span class="target-alloc-kind ${isSav ? 'savings' : ''}">${b.over ? 'OVER' : isSav ? 'Save' : 'Exp'}</span>
            </span>
            <span class="target-alloc-meta">${statusLabel}</span>
          </div>
          <div class="target-alloc-bar">
            <div class="target-alloc-fill ${stateClass}" style="width: ${fillRatio}%"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

/* --------------------------------------------------------------------------
   Smart Auto-Suggested Numbers & Frequent Notes Engine
   -------------------------------------------------------------------------- */

function getFrequentAmounts(mode, categoryOrSource, prefix = '') {
  const list = mode === 'income' ? state.income : state.expenses;
  const cleanPrefix = String(prefix || '').trim();
  const map = new Map();

  list.forEach((tx, idx) => {
    const amt = Math.round((Number(tx.amount) || 0) * 100) / 100;
    if (!(amt > 0)) return;
    const key = String(amt);
    const entry = map.get(key) || { amount: amt, count: 0, score: 0 };
    entry.count += 1;
    // Higher score for frequency + slight recency + matching current category/source
    const recencyWeight = Math.max(0.2, 2 - idx * 0.03);
    const contextBoost =
      mode === 'expense'
        ? tx.category === categoryOrSource
          ? 2.2
          : 0
        : tx.source === categoryOrSource
          ? 2.2
          : 0;
    entry.score += 3 + recencyWeight + contextBoost;
    map.set(key, entry);
  });

  let candidates = Array.from(map.values()).sort((a, b) => b.score - a.score || b.count - a.count);

  if (cleanPrefix) {
    const matching = candidates.filter((item) => String(item.amount).startsWith(cleanPrefix));
    if (matching.length > 0) {
      return { items: matching.slice(0, 6), isPrefixMatch: true };
    }
  }

  const fallbacks = mode === 'income' ? CONFIG.FALLBACK_INCOME_AMOUNTS : CONFIG.FALLBACK_EXPENSE_AMOUNTS;
  const existingSet = new Set(candidates.map((c) => c.amount));
  const merged = [...candidates];
  fallbacks.forEach((amt) => {
    if (!existingSet.has(amt) && merged.length < 5) {
      merged.push({ amount: amt, count: 0, score: 0 });
    }
  });

  return { items: merged.slice(0, 6), isPrefixMatch: false };
}

function getFrequentNotes(category) {
  const noteMap = new Map();
  state.expenses.forEach((tx) => {
    const note = String(tx.note || '').trim();
    if (!note) return;
    const key = note.toLowerCase();
    const cur = noteMap.get(key) || { note, score: 0 };
    cur.score += tx.category === category ? 3 : 1;
    noteMap.set(key, cur);
  });
  return Array.from(noteMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.note);
}

function renderEntrySuggestions() {
  const typed = $('#amountInput').value.trim();
  const contextKey = state.entryMode === 'expense' ? state.selectedCategory : state.selectedSource;
  const { items, isPrefixMatch } = getFrequentAmounts(state.entryMode, contextKey, typed);

  $('#suggestLabel').textContent = isPrefixMatch ? 'MATCHING YOUR NUMBERS' : 'MOST USED AMOUNTS';
  $('#suggestHint').textContent = isPrefixMatch ? 'Tap to complete' : 'Auto-suggested';

  const currentVal = Number(typed);
  const wrap = $('#suggestedAmountPills');
  wrap.innerHTML = items
    .map((item) => {
      const active = currentVal === item.amount ? 'active' : '';
      const countBadge = item.count > 1 ? `<span class="suggest-chip-count">${item.count}×</span>` : '';
      return `
        <button type="button" class="suggest-chip ${active}" data-suggest-amt="${item.amount}">
          <span>${formatBDT(item.amount)}</span>
          ${countBadge}
        </button>
      `;
    })
    .join('');

  wrap.querySelectorAll('[data-suggest-amt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      $('#amountInput').value = btn.dataset.suggestAmt;
      updateAmountBoxControls();
      renderEntrySuggestions();
      renderEntryTargetImpact();
    });
  });

  // Frequent Notes (Expense mode only)
  const notesWrap = $('#frequentNotesWrap');
  const notesList = $('#frequentNotePills');
  if (state.entryMode === 'expense') {
    const notes = getFrequentNotes(state.selectedCategory);
    if (notes.length > 0) {
      notesWrap.classList.remove('hidden');
      notesList.innerHTML = notes
        .map((n) => `<button type="button" class="note-chip" data-suggest-note="${escapeHtml(n)}">${escapeHtml(n)}</button>`)
        .join('');
      notesList.querySelectorAll('[data-suggest-note]').forEach((btn) => {
        btn.addEventListener('click', () => {
          haptic('tap');
          $('#noteInput').value = btn.dataset.suggestNote;
        });
      });
    } else {
      notesWrap.classList.add('hidden');
      notesList.innerHTML = '';
    }
  } else {
    notesWrap.classList.add('hidden');
  }
}

function updateAmountBoxControls() {
  const hasVal = String($('#amountInput').value || '').trim().length > 0;
  $('#clearAmountBtn').classList.toggle('hidden', !hasVal);
}

function renderEntryTargetImpact() {
  const pill = $('#entryTargetImpact');
  if (state.entryMode !== 'expense' || !state.target.enabled) {
    pill.classList.add('hidden');
    return;
  }

  const typedAmt = Math.max(0, Number($('#amountInput').value) || 0);
  const editOffset =
    state.editingTx && state.editingTx.type === 'expense'
      ? -Number(state.editingTx.originalAmount || 0)
      : 0;

  const preview = computeMonthlyTargetStatus(typedAmt + editOffset, state.selectedCategory);
  if (!preview.hasIncome) {
    pill.classList.add('hidden');
    return;
  }

  pill.classList.remove('hidden', 'ok', 'warn', 'exceeded');
  if (preview.exceeded) {
    pill.classList.add('exceeded');
    if (preview.overallExceeded) {
      pill.textContent = `⚠ Crosses ${preview.limitPct}% target → ${preview.actualExpensePct.toFixed(1)}% spent (${formatBDT(preview.overAmount)} over)`;
    } else {
      const overB = preview.overBuckets[0];
      pill.textContent = `⚠ Crosses ${overB.name} ${overB.pct}% cap → ${overB.actualPct.toFixed(1)}% spent`;
    }
  } else if (preview.nearLimit) {
    pill.classList.add('warn');
    pill.textContent = `Near ${preview.limitPct}% cap → ${preview.actualExpensePct.toFixed(1)}% spent (${formatBDT(preview.remainingBudget)} left)`;
  } else {
    pill.classList.add('ok');
    pill.textContent = `Within ${preview.limitPct}% limit → ${preview.actualExpensePct.toFixed(1)}% spent (${formatBDT(preview.remainingBudget)} left)`;
  }
}

/* --------------------------------------------------------------------------
   Rendering: Dashboard KPIs, Charts, Breakdown, Lists
   -------------------------------------------------------------------------- */

function renderDashboard() {
  const stats = computePeriodStats();
  const targetStatus = computeMonthlyTargetStatus();
  applyTargetAlertTheme(targetStatus);
  renderTargetTrackerCard(targetStatus);

  const { bounds, totalIncome, totalSpent, net, dailyAvg, periodExpenses, periodIncome } = stats;

  $('#periodLabel').textContent = `${bounds.label} · NET BALANCE`;
  $('#periodDateRange').textContent = bounds.rangeText;

  const hasActivity = totalIncome > 0 || totalSpent > 0;
  const isSurplus = net >= 0;

  const heroAmtEl = $('#heroNetBalance');
  heroAmtEl.textContent = hasActivity ? formatBDT(net, { signed: true }) : formatBDT(0);
  heroAmtEl.classList.remove('surplus', 'deficit');
  if (hasActivity) {
    heroAmtEl.classList.add(isSurplus ? 'surplus' : 'deficit');
  }

  const badge = $('#statusBadge');
  badge.classList.remove('surplus', 'deficit', 'neutral');
  if (!hasActivity) {
    badge.classList.add('neutral');
    $('#statusSign').textContent = '';
    $('#statusLabel').textContent = 'EVEN';
  } else if (isSurplus) {
    badge.classList.add('surplus');
    $('#statusSign').textContent = '+';
    $('#statusLabel').textContent = 'PLUS';
  } else {
    badge.classList.add('deficit');
    $('#statusSign').textContent = '−';
    $('#statusLabel').textContent = 'MINUS';
  }

  let ratioPct = 0;
  if (totalIncome > 0) {
    ratioPct = Math.min(100, Math.round((totalSpent / totalIncome) * 100));
  } else if (totalSpent > 0) {
    ratioPct = 100;
  }
  $('#spendRatioBar').style.width = `${ratioPct}%`;

  const monthPrefix = getTodayStr().slice(0, 7);
  const monthInc = state.income
    .filter((i) => i.date.startsWith(monthPrefix))
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const monthExp = state.expenses
    .filter((e) => e.date.startsWith(monthPrefix))
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const monthNet = monthInc - monthExp;
  const hasMonthActivity = monthInc > 0 || monthExp > 0;

  if (state.timeframe === 'daily') {
    $('#spendRatioText').textContent =
      totalIncome > 0
        ? `${ratioPct}% of today's income spent`
        : hasMonthActivity
        ? `Month Balance: ${formatBDT(monthNet, { signed: true })}`
        : 'No activity logged today';
  } else if (state.timeframe === 'all') {
    $('#spendRatioText').textContent =
      totalIncome > 0
        ? `${ratioPct}% of total income spent`
        : totalSpent > 0
        ? 'No income logged yet'
        : 'No activity logged yet';
  } else {
    $('#spendRatioText').textContent =
      totalIncome > 0
        ? `${ratioPct}% of income spent`
        : totalSpent > 0
        ? 'No income logged in period'
        : 'No activity logged yet';
  }

  // Hero Inline Summary Pills (Explicit + and −)
  $('#heroQuickIncome').textContent = formatBDT(totalIncome, { signed: true });
  $('#heroQuickSpent').textContent = `−${formatBDT(totalSpent)}`;

  // Compact Monthly Target Glance Card on Home
  $('#insightsAlertDot').classList.toggle('hidden', !targetStatus.exceeded);
  $('#dashTargetTitle').textContent = `${targetStatus.limitPct}% Expense · ${targetStatus.savingsGoalPct}% Savings`;
  const dashBadge = $('#dashTargetBadge');
  dashBadge.classList.remove('warn', 'exceeded', 'neutral');
  if (!targetStatus.enabled) {
    dashBadge.classList.add('neutral');
    dashBadge.textContent = 'PAUSED';
    $('#dashTargetFill').style.width = '0%';
    $('#dashTargetSub').textContent = 'Target guard paused · Tap to open Insights';
  } else if (!targetStatus.hasIncome) {
    dashBadge.classList.add('neutral');
    dashBadge.textContent = 'SETUP';
    $('#dashTargetFill').style.width = '0%';
    $('#dashTargetSub').textContent = 'Tap to configure split targets & analytics';
  } else if (targetStatus.exceeded) {
    dashBadge.classList.add('exceeded');
    dashBadge.textContent = targetStatus.overallExceeded ? 'EXCEEDED' : 'CAT OVER';
    $('#dashTargetFill').style.width = `${Math.min(100, targetStatus.actualExpensePct)}%`;
    $('#dashTargetSub').textContent = `Spent ${targetStatus.actualExpensePct.toFixed(1)}% of income · Tap for breakdown`;
  } else if (targetStatus.nearLimit) {
    dashBadge.classList.add('warn');
    dashBadge.textContent = 'NEAR LIMIT';
    $('#dashTargetFill').style.width = `${Math.min(100, targetStatus.actualExpensePct)}%`;
    $('#dashTargetSub').textContent = `${formatBDT(targetStatus.remainingBudget)} left in ${targetStatus.limitPct}% cap · Tap for Insights`;
  } else {
    dashBadge.textContent = 'ON TRACK';
    $('#dashTargetFill').style.width = `${Math.min(100, targetStatus.actualExpensePct)}%`;
    $('#dashTargetSub').textContent = `${targetStatus.actualExpensePct.toFixed(1)}% spent · Tap for charts & targets`;
  }

  // KPI Cards (Insights View)
  $('#kpiIncome').textContent = formatBDT(totalIncome);
  $('#kpiIncomeCount').textContent = `${periodIncome.length} entr${periodIncome.length === 1 ? 'y' : 'ies'}`;

  $('#kpiSpent').textContent = formatBDT(totalSpent);
  $('#kpiSpentCount').textContent = `${periodExpenses.length} entr${periodExpenses.length === 1 ? 'y' : 'ies'}`;

  $('#kpiNet').textContent = hasActivity ? formatBDT(net, { signed: true }) : formatBDT(0);
  $('#kpiNetStatus').textContent = !hasActivity
    ? 'No activity'
    : isSurplus
    ? 'Plus (+ Surplus)'
    : 'Minus (− Deficit)';

  $('#kpiDailyAvg').textContent = formatBDT(dailyAvg);
  $('#kpiAvgBasis').textContent = bounds.avgBasis;

  renderCategoryChart(stats);
  renderTrendChart();
  renderRecentList(stats);
}

function updateCategorySelectionReadout(categoriesRanked, totalSpent) {
  const idx = state.selectedCategoryIndex;
  const item = idx !== null && categoriesRanked[idx] ? categoriesRanked[idx] : null;
  const drillBar = $('#categoryDrilldownBar');

  $$('.breakdown-item').forEach((el) => {
    el.classList.toggle('selected', Number(el.dataset.catIdx) === idx);
  });

  if (item) {
    $('#categorySelectedInfo').textContent = `${item.category}: ${formatBDT(item.amount)} (${item.pct.toFixed(1)}%)`;
    $('#doughnutCenterLabel').textContent = item.category.toUpperCase();
    $('#doughnutCenterVal').textContent = `${item.pct.toFixed(0)}%`;
    drillBar.classList.remove('hidden');
    $('#catDrilldownText').textContent = `${item.category} · ${formatBDT(item.amount)}`;
  } else {
    $('#categorySelectedInfo').textContent = 'Tap a slice or bar for exact share';
    $('#doughnutCenterLabel').textContent = 'SPENT';
    $('#doughnutCenterVal').textContent = formatBDT(totalSpent);
    drillBar.classList.add('hidden');
  }
}

function renderCategoryChart(stats) {
  const { categoriesRanked, totalSpent } = stats;
  const container = $('#categoryChartContainer');
  const empty = $('#categoryEmpty');
  const listEl = $('#categoryBreakdownList');
  const centerEl = $('#doughnutCenter');

  if (categoriesRanked.length === 0) {
    state.selectedCategoryIndex = null;
    container.classList.add('hidden');
    empty.classList.remove('hidden');
    listEl.innerHTML = '';
    $('#categoryDrilldownBar').classList.add('hidden');
    $('#categorySelectedInfo').textContent = 'Tap a slice or bar for exact share';
    if (state.categoryChart) {
      state.categoryChart.destroy();
      state.categoryChart = null;
    }
    return;
  }

  if (state.selectedCategoryIndex !== null && !categoriesRanked[state.selectedCategoryIndex]) {
    state.selectedCategoryIndex = null;
  }

  empty.classList.add('hidden');

  const palette = getChartPalette();
  const isLight = state.theme === 'light';

  listEl.innerHTML = categoriesRanked
    .map((item, idx) => {
      const color = palette[idx % palette.length];
      return `
        <li class="breakdown-item" data-cat-idx="${idx}">
          <div class="breakdown-row">
            <span class="breakdown-name">
              <span class="swatch" style="background:${color}"></span>
              ${escapeHtml(item.category)}
            </span>
            <span class="breakdown-meta">
              ${formatBDT(item.amount)}
              <span>${item.pct.toFixed(1)}%</span>
            </span>
          </div>
          <div class="breakdown-bar-track">
            <div class="breakdown-bar-fill" style="width:${Math.max(3, item.pct)}%;background:${color}"></div>
          </div>
        </li>
      `;
    })
    .join('');

  updateCategorySelectionReadout(categoriesRanked, totalSpent);

  listEl.querySelectorAll('.breakdown-item').forEach((el) => {
    el.addEventListener('click', () => {
      haptic('tap');
      const idx = Number(el.dataset.catIdx);
      state.selectedCategoryIndex = state.selectedCategoryIndex === idx ? null : idx;
      updateCategorySelectionReadout(categoriesRanked, totalSpent);
    });
  });

  if (typeof Chart === 'undefined') {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');
  const isDoughnut = state.categoryChartType === 'doughnut';
  centerEl.classList.toggle('hidden', !isDoughnut);
  container.style.height = isDoughnut
    ? '210px'
    : `${Math.max(175, categoriesRanked.length * 38)}px`;

  const labels = categoriesRanked.map((c) => c.category);
  const values = categoriesRanked.map((c) => c.amount);
  const colors = categoriesRanked.map((_, idx) => palette[idx % palette.length]);
  const targetType = isDoughnut ? 'doughnut' : 'bar';

  if (state.categoryChart && state.categoryChart.config.type === targetType) {
    const chart = state.categoryChart;
    chart.data.labels = labels;
    chart.data.datasets[0].data = values;
    chart.data.datasets[0].backgroundColor = colors;
    chart.data.datasets[0].borderColor = isLight ? '#FFFFFF' : '#0E0E0E';
    chart.options.onClick = (_, elements) => {
      if (!elements || elements.length === 0) {
        state.selectedCategoryIndex = null;
      } else {
        haptic('tap');
        const idx = elements[0].index;
        state.selectedCategoryIndex = state.selectedCategoryIndex === idx ? null : idx;
      }
      updateCategorySelectionReadout(categoriesRanked, totalSpent);
    };
    chart.update();
    return;
  }

  if (state.categoryChart) {
    state.categoryChart.destroy();
  }

  const ctx = $('#categoryChart').getContext('2d');
  state.categoryChart = new Chart(ctx, {
    type: targetType,
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: colors,
          borderColor: isLight ? '#FFFFFF' : '#0E0E0E',
          borderWidth: isDoughnut ? 2 : 0,
          borderRadius: isDoughnut ? 3 : 6,
          hoverOffset: isDoughnut ? 6 : 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: isDoughnut ? '68%' : undefined,
      indexAxis: isDoughnut ? 'x' : 'y',
      onClick: (_, elements) => {
        if (!elements || elements.length === 0) {
          state.selectedCategoryIndex = null;
        } else {
          haptic('tap');
          const idx = elements[0].index;
          state.selectedCategoryIndex = state.selectedCategoryIndex === idx ? null : idx;
        }
        updateCategorySelectionReadout(categoriesRanked, totalSpent);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: isLight ? '#111111' : '#FFFFFF',
          titleColor: isLight ? '#FFFFFF' : '#000000',
          bodyColor: isLight ? '#FFFFFF' : '#000000',
          borderColor: isLight ? '#DCDCE2' : '#262626',
          borderWidth: 1,
          displayColors: false,
          callbacks: {
            label: (ctxItem) => {
              const item = categoriesRanked[ctxItem.dataIndex];
              return item ? `${formatBDT(item.amount)} (${item.pct.toFixed(1)}%)` : '';
            },
          },
        },
      },
      scales: isDoughnut
        ? undefined
        : {
            x: {
              grid: { color: isLight ? '#E6E6EC' : '#1A1A1A' },
              ticks: {
                color: isLight ? '#666670' : '#888888',
                font: { size: 10 },
                callback: (v) => formatBDT(v, { compact: true }),
              },
            },
            y: {
              grid: { display: false },
              ticks: { color: isLight ? '#0B0B0F' : '#FFFFFF', font: { size: 11 }, autoSkip: false },
            },
          },
    },
  });
}

function buildTrendSeries() {
  const today = getTodayStr();
  const dailyTotals = {};
  state.expenses.forEach((e) => {
    const d = normalizeDateStr(e.date);
    dailyTotals[d] = (dailyTotals[d] || 0) + (Number(e.amount) || 0);
  });

  const points = [];
  if (state.timeframe === 'daily' || state.timeframe === 'weekly') {
    for (let offset = -6; offset <= 0; offset++) {
      const dateStr = shiftDateStr(today, offset);
      points.push({
        date: dateStr,
        label: offset === 0 ? 'Today' : formatShortDate(dateStr),
        tooltipLabel: formatShortDate(dateStr),
        value: dailyTotals[dateStr] || 0,
        isFocus: state.timeframe === 'weekly' || offset === 0,
      });
    }
  } else if (state.timeframe === 'all') {
    const sortedDates = Object.keys(dailyTotals).sort();
    if (sortedDates.length === 0) return points;

    const minDate = sortedDates[0];
    const maxDate = sortedDates[sortedDates.length - 1];
    const minMonth = minDate.slice(0, 7);
    const maxMonth = maxDate.slice(0, 7);

    if (minMonth !== maxMonth) {
      const monthlyTotals = {};
      sortedDates.forEach((d) => {
        const m = d.slice(0, 7);
        monthlyTotals[m] = (monthlyTotals[m] || 0) + dailyTotals[d];
      });
      const [startY, startM] = minMonth.split('-').map(Number);
      const [endY, endM] = maxMonth.split('-').map(Number);
      const spansMultipleYears = startY !== endY;
      let y = startY;
      let m = startM;
      while (y < endY || (y === endY && m <= endM)) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        const dt = new Date(y, m - 1, 1);
        const shortMonth = dt.toLocaleDateString('en-US', { month: 'short' });
        const fullLabel = dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        points.push({
          date: key,
          label: spansMultipleYears ? `${shortMonth} '${String(y).slice(-2)}` : shortMonth,
          tooltipLabel: fullLabel,
          value: monthlyTotals[key] || 0,
          isFocus: true,
        });
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
    } else {
      const spanDays = diffDaysInclusive(minDate, maxDate);
      for (let i = 0; i < spanDays; i++) {
        const dateStr = shiftDateStr(minDate, i);
        points.push({
          date: dateStr,
          label: formatShortDate(dateStr),
          tooltipLabel: formatShortDate(dateStr),
          value: dailyTotals[dateStr] || 0,
          isFocus: true,
        });
      }
    }
  } else {
    const dayCount = Math.max(1, Number(today.slice(8, 10)) || 1);
    const prefix = today.slice(0, 7);
    for (let d = 1; d <= dayCount; d++) {
      const dateStr = `${prefix}-${String(d).padStart(2, '0')}`;
      points.push({
        date: dateStr,
        label: String(d),
        tooltipLabel: formatShortDate(dateStr),
        value: dailyTotals[dateStr] || 0,
        isFocus: true,
      });
    }
  }
  return points;
}

function renderTrendChart() {
  const series = buildTrendSeries();
  const hasAnySpend = series.some((p) => p.value > 0);
  const container = $('#trendChartContainer');
  const empty = $('#trendEmpty');

  if (!hasAnySpend) {
    container.classList.add('hidden');
    empty.classList.remove('hidden');
    $('#trendSelectedInfo').textContent = 'Spending trajectory across period';
    if (state.trendChart) {
      state.trendChart.destroy();
      state.trendChart = null;
    }
    return;
  }

  empty.classList.add('hidden');
  if (state.timeframe === 'daily') {
    $('#trendSelectedInfo').textContent = 'Today vs. last 7 days';
  } else if (state.timeframe === 'weekly') {
    $('#trendSelectedInfo').textContent = '7-day daily spending';
  } else if (state.timeframe === 'all') {
    $('#trendSelectedInfo').textContent = 'All-time spending trajectory';
  } else {
    $('#trendSelectedInfo').textContent = 'Month-to-date daily spikes';
  }

  if (typeof Chart === 'undefined') {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');
  const isBar = state.trendChartType === 'bar';
  const targetType = isBar ? 'bar' : 'line';
  const isLight = state.theme === 'light';

  const labels = series.map((p) => p.label);
  const values = series.map((p) => p.value);
  const bg = isBar
    ? series.map((p) => (p.isFocus ? (isLight ? '#0B0B0F' : '#FFFFFF') : (isLight ? '#B6B6C2' : '#4A4A4A')))
    : isLight
    ? 'rgba(11, 11, 15, 0.12)'
    : 'rgba(255, 255, 255, 0.12)';
  const lineInk = isLight ? '#0B0B0F' : '#FFFFFF';

  if (state.trendChart && state.trendChart.config.type === targetType) {
    const chart = state.trendChart;
    chart.data.labels = labels;
    chart.data.datasets[0].data = values;
    chart.data.datasets[0].backgroundColor = bg;
    chart.data.datasets[0].borderColor = lineInk;
    chart.data.datasets[0].pointBackgroundColor = lineInk;
    chart.options.onClick = (_, elements) => {
      if (!elements || elements.length === 0) return;
      haptic('tap');
      const p = series[elements[0].index];
      if (p) $('#trendSelectedInfo').textContent = `${p.tooltipLabel || formatShortDate(p.date)}: ${formatBDT(p.value)}`;
    };
    chart.options.plugins.tooltip.callbacks.title = (items) => {
      const p = series[items[0].dataIndex];
      return p ? p.tooltipLabel || formatShortDate(p.date) : '';
    };
    chart.update();
    return;
  }

  if (state.trendChart) {
    state.trendChart.destroy();
  }

  const ctx = $('#trendChart').getContext('2d');
  state.trendChart = new Chart(ctx, {
    type: targetType,
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: bg,
          borderColor: lineInk,
          borderWidth: isBar ? 0 : 2,
          borderRadius: isBar ? 4 : 0,
          fill: !isBar,
          tension: 0.32,
          pointRadius: isBar ? 0 : 3,
          pointBackgroundColor: lineInk,
          pointHoverRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (_, elements) => {
        if (!elements || elements.length === 0) return;
        haptic('tap');
        const p = series[elements[0].index];
        if (p) {
          $('#trendSelectedInfo').textContent = `${p.tooltipLabel || formatShortDate(p.date)}: ${formatBDT(p.value)}`;
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: isLight ? '#111111' : '#FFFFFF',
          titleColor: isLight ? '#FFFFFF' : '#000000',
          bodyColor: isLight ? '#FFFFFF' : '#000000',
          displayColors: false,
          callbacks: {
            title: (items) => {
              const p = series[items[0].dataIndex];
              return p ? p.tooltipLabel || formatShortDate(p.date) : '';
            },
            label: (ctxItem) => formatBDT(ctxItem.raw),
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: isLight ? '#666670' : '#888888',
            font: { size: 10 },
            maxTicksLimit: 8,
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: isLight ? '#E6E6EC' : '#1A1A1A' },
          ticks: {
            color: isLight ? '#666670' : '#888888',
            font: { size: 10 },
            maxTicksLimit: 5,
            callback: (v) => formatBDT(v, { compact: true }),
          },
        },
      },
    },
  });
}

function createTransactionRowHTML(tx) {
  const isIncome = tx.type === 'income';
  const title = isIncome ? tx.source || 'Income' : tx.category || 'Expense';
  const subParts = [formatShortDate(tx.date)];
  if (!isIncome && tx.note) subParts.push(tx.note);
  if (isIncome) subParts.push('Income');
  const badgeChar = isIncome ? '+' : (title[0] || '•').toUpperCase();
  const signedAmount = isIncome ? formatBDT(tx.amount, { signed: true }) : `−${formatBDT(tx.amount)}`;

  return `
    <li class="tx-row-wrap" data-id="${escapeHtml(tx.id)}" data-type="${escapeHtml(tx.type)}">
      <div class="tx-swipe-bg" aria-hidden="true">Delete</div>
      <div class="tx-row">
        <div class="tx-left">
          <div class="tx-badge-icon ${isIncome ? 'income' : ''}">${escapeHtml(badgeChar)}</div>
          <div class="tx-info">
            <div class="tx-title">${escapeHtml(title)}</div>
            <div class="tx-meta">${escapeHtml(subParts.join(' · '))}</div>
          </div>
        </div>
        <div class="tx-right">
          <span class="tx-amount ${isIncome ? 'income' : ''}">${signedAmount}</span>
          <button type="button" class="tx-del-btn" aria-label="Delete transaction" title="Delete">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="M19 6l-1 14H6L5 6" />
            </svg>
          </button>
        </div>
      </div>
    </li>
  `;
}

function bindTransactionRowEvents(container) {
  container.querySelectorAll('.tx-row-wrap').forEach((wrap) => {
    const id = wrap.dataset.id;
    const type = wrap.dataset.type;
    const row = wrap.querySelector('.tx-row');
    const bg = wrap.querySelector('.tx-swipe-bg');
    const delBtn = wrap.querySelector('.tx-del-btn');

    let deleting = false;
    const triggerAnimatedDelete = () => {
      if (deleting) return;
      deleting = true;
      wrap.classList.add('collapsing');
      setTimeout(() => deleteTransaction(id, type), 165);
    };

    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      haptic('tap');
      triggerAnimatedDelete();
    });

    // Axis-locked touch swipe-left to delete + tap to inspect/repeat/edit
    let startX = 0;
    let startY = 0;
    let currentDx = 0;
    let gestureLock = null; // null | 'x' | 'y'
    let thresholdReached = false;
    let didSwipe = false;

    const resetSwipe = () => {
      row.classList.remove('dragging');
      row.style.transform = '';
      bg.textContent = 'Delete';
      gestureLock = null;
      currentDx = 0;
      thresholdReached = false;
    };

    row.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1 || deleting) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        currentDx = 0;
        gestureLock = null;
        thresholdReached = false;
        didSwipe = false;
      },
      { passive: true }
    );

    row.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length !== 1 || deleting || gestureLock === 'y') return;
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;

        if (gestureLock === null) {
          if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
          gestureLock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
          if (gestureLock === 'y') return;
          row.classList.add('dragging');
          didSwipe = true;
        }

        currentDx = Math.min(0, Math.max(-124, dx));
        row.style.transform = `translateX(${currentDx}px)`;

        const pastThreshold = currentDx <= -76;
        if (pastThreshold !== thresholdReached) {
          thresholdReached = pastThreshold;
          bg.textContent = pastThreshold ? 'Release' : 'Delete';
          if (pastThreshold) haptic('tap');
        }
      },
      { passive: true }
    );

    row.addEventListener('touchend', () => {
      if (deleting) return;
      row.classList.remove('dragging');
      if (gestureLock === 'x' && currentDx <= -76) {
        row.style.transform = 'translateX(-100%)';
        triggerAnimatedDelete();
      } else {
        resetSwipe();
      }
    });

    row.addEventListener('touchcancel', resetSwipe);

    row.addEventListener('click', (e) => {
      if (didSwipe || e.target.closest('.tx-del-btn')) return;
      haptic('tap');
      openTxActionModal(id, type);
    });
  });
}

function renderRecentList(stats) {
  const combined = sortNewestFirst([...stats.periodExpenses, ...stats.periodIncome]).slice(0, 4);
  const list = $('#recentTxList');
  const empty = $('#recentEmpty');

  if (combined.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  list.innerHTML = combined.map(createTransactionRowHTML).join('');
  bindTransactionRowEvents(list);
}

/* --------------------------------------------------------------------------
   Rendering: History View (Always Reliable, Grouped by Date + Summary)
   -------------------------------------------------------------------------- */

function getHistoryScopeMeta() {
  if (state.historyScope === 'all') {
    return { label: 'All Time', bounds: null };
  }
  const bounds = getTimeframeBounds(state.historyScope);
  return { label: bounds.rangeText, bounds };
}

function renderHistory() {
  const { label, bounds } = getHistoryScopeMeta();
  const allCats = getAllCategories();

  $('#historyScopeLabel').textContent = label;
  $$('[data-history-scope]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.historyScope === state.historyScope);
  });

  $('#clearHistorySearchBtn').classList.toggle('hidden', !state.historySearch);

  const pillContainer = $('#historyCategoryPills');
  const hideCategoryPills = state.historyTypeFilter === 'income';
  pillContainer.classList.toggle('hidden', hideCategoryPills);
  if (hideCategoryPills) {
    state.historyCategoryFilter = 'all';
  } else {
    const pillNames = ['all', ...allCats];
    pillContainer.innerHTML = pillNames
      .map((cat) => {
        const active = state.historyCategoryFilter === cat ? 'active' : '';
        const catLabel = cat === 'all' ? 'All Categories' : cat;
        return `<button type="button" class="cat-pill ${active}" data-hist-cat="${escapeHtml(cat)}">${escapeHtml(catLabel)}</button>`;
      })
      .join('');

    pillContainer.querySelectorAll('[data-hist-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('tap');
        state.historyCategoryFilter = btn.dataset.histCat;
        renderHistory();
      });
    });
  }

  let items = [];
  if (state.historyTypeFilter !== 'income') {
    items.push(
      ...(bounds ? filterByDateBounds(state.expenses, bounds.start, bounds.end) : state.expenses)
    );
  }
  if (state.historyTypeFilter !== 'expense') {
    items.push(
      ...(bounds ? filterByDateBounds(state.income, bounds.start, bounds.end) : state.income)
    );
  }

  if (state.historyCategoryFilter !== 'all') {
    items = items.filter((item) => item.type === 'expense' && item.category === state.historyCategoryFilter);
  }

  const q = state.historySearch.trim().toLowerCase();
  if (q) {
    items = items.filter((item) => {
      const haystack = `${item.category || ''} ${item.note || ''} ${item.source || ''} ${item.date || ''} ${item.amount || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }

  items = sortNewestFirst(items);

  $('#historyCountLabel').textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;
  const list = $('#historyTxList');
  const empty = $('#historyEmpty');
  const summaryStrip = $('#historySummaryStrip');

  if (items.length === 0) {
    list.innerHTML = '';
    summaryStrip.classList.add('hidden');
    empty.classList.remove('hidden');

    const hasFilters =
      state.historyScope !== 'all' ||
      state.historyTypeFilter !== 'all' ||
      state.historyCategoryFilter !== 'all' ||
      Boolean(q);
    $('#historyResetFiltersBtn').classList.toggle('hidden', !hasFilters);

    if (state.lastSyncError) {
      $('#historyEmptyText').textContent = `Unable to reach Google Sheets (${state.lastSyncError}). Tap Sync Sheet to retry.`;
    } else if (hasFilters) {
      $('#historyEmptyText').textContent = 'No transactions match these filters.';
    } else {
      $('#historyEmptyText').textContent = 'No transactions logged yet. Add one or sync with your Google Sheet.';
    }
    return;
  }

  empty.classList.add('hidden');
  summaryStrip.classList.remove('hidden');

  let sumIn = 0;
  let sumOut = 0;
  items.forEach((tx) => {
    if (tx.type === 'income') sumIn += tx.amount;
    else sumOut += tx.amount;
  });
  const sumNet = sumIn - sumOut;
  $('#historySumIncome').textContent = `+${formatBDT(sumIn)}`;
  $('#historySumExpense').textContent = `−${formatBDT(sumOut)}`;
  $('#historySumNet').textContent = formatBDT(sumNet, { signed: true });

  // Group items by normalized date
  const groups = [];
  const groupMap = new Map();
  items.forEach((tx) => {
    const key = tx.date || 'Unknown';
    if (!groupMap.has(key)) {
      const grp = { date: key, items: [], spent: 0, income: 0 };
      groupMap.set(key, grp);
      groups.push(grp);
    }
    const grp = groupMap.get(key);
    grp.items.push(tx);
    if (tx.type === 'income') grp.income += tx.amount;
    else grp.spent += tx.amount;
  });

  list.innerHTML = groups
    .map((grp) => {
      const dayBadge =
        grp.spent > 0 && grp.income > 0
          ? `+${formatBDT(grp.income)} / −${formatBDT(grp.spent)}`
          : grp.income > 0
          ? `+${formatBDT(grp.income)}`
          : `−${formatBDT(grp.spent)}`;

      return `
        <div class="history-date-group">
          <div class="history-date-header">
            <span>${escapeHtml(formatGroupDateHeader(grp.date))}</span>
            <span>${escapeHtml(dayBadge)}</span>
          </div>
          <ul class="tx-list">
            ${grp.items.map(createTransactionRowHTML).join('')}
          </ul>
        </div>
      `;
    })
    .join('');

  bindTransactionRowEvents(list);
}

function renderAll() {
  renderDashboard();
  renderHistory();
  updateSyncStatusUI();
}

/* --------------------------------------------------------------------------
   Quick Entry Modal, Frequent Suggestions, Edit/Repeat & Keyboard-Safe Sheets
   -------------------------------------------------------------------------- */

function renderEntryPills() {
  const cats = getAllCategories();
  if (!cats.includes(state.selectedCategory)) {
    state.selectedCategory = cats[0] || 'Other';
  }

  const expWrap = $('#expenseCategoryPills');
  expWrap.innerHTML = cats
    .map((cat) => {
      const active = cat === state.selectedCategory ? 'active' : '';
      return `<button type="button" class="cat-pill ${active}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
    })
    .join('');

  expWrap.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.selectedCategory = btn.dataset.cat;
      renderEntryPills();
      renderEntrySuggestions();
    });
  });

  const incWrap = $('#incomeSourcePills');
  incWrap.innerHTML = CONFIG.DEFAULT_INCOME_SOURCES.map((src) => {
    const active = src === state.selectedSource ? 'active' : '';
    return `<button type="button" class="cat-pill ${active}" data-src="${escapeHtml(src)}">${escapeHtml(src)}</button>`;
  }).join('');

  incWrap.querySelectorAll('[data-src]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.selectedSource = btn.dataset.src;
      $('#sourceInput').value = srcValueForInput(btn.dataset.src);
      renderEntryPills();
      renderEntrySuggestions();
    });
  });
}

function srcValueForInput(src) {
  return src === 'Other' ? '' : src;
}

function setEntryMode(mode) {
  state.entryMode = mode;
  const isExp = mode === 'expense';
  $('#modeExpenseBtn').classList.toggle('active', isExp);
  $('#modeExpenseBtn').setAttribute('aria-selected', String(isExp));
  $('#modeIncomeBtn').classList.toggle('active', !isExp);
  $('#modeIncomeBtn').setAttribute('aria-selected', String(!isExp));

  $('#expenseFields').classList.toggle('hidden', !isExp);
  $('#incomeFields').classList.toggle('hidden', isExp);
  $('#saveEntryBtn').textContent = state.editingTx
    ? isExp
      ? 'Update Expense'
      : 'Update Income'
    : isExp
    ? 'Save Expense'
    : 'Save Income';

  renderEntrySuggestions();
  renderEntryTargetImpact();
}

function openModal(backdrop) {
  document.body.classList.add('modal-open');
  backdrop.classList.remove('closing', 'hidden');
  syncVisualViewport();
}

function closeModal(backdrop) {
  if (backdrop.classList.contains('hidden')) return;
  if (document.activeElement && backdrop.contains(document.activeElement)) {
    document.activeElement.blur();
  }
  const sheet = backdrop.querySelector('.bottom-sheet');
  backdrop.classList.add('closing');
  setTimeout(() => {
    backdrop.classList.add('hidden');
    backdrop.classList.remove('closing');
    if (sheet) sheet.style.transform = '';
    const anyOpen = $$('.modal-backdrop').some((m) => !m.classList.contains('hidden'));
    if (!anyOpen) {
      document.body.classList.remove('modal-open');
    }
  }, 185);
}

function attachSheetDragToDismiss(dragZone, sheet, backdrop, onClose) {
  let startY = 0;
  let currentDy = 0;
  let startTime = 0;
  let dragging = false;

  dragZone.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1 || e.target.closest('button')) return;
      startY = e.touches[0].clientY;
      startTime = Date.now();
      currentDy = 0;
      dragging = true;
      sheet.classList.add('dragging');
    },
    { passive: true }
  );

  dragZone.addEventListener(
    'touchmove',
    (e) => {
      if (!dragging || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      currentDy = Math.max(0, dy);
      sheet.style.transform = `translateY(${currentDy}px)`;
    },
    { passive: true }
  );

  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('dragging');
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = currentDy / elapsed;
    if (currentDy > 90 || (currentDy > 30 && velocity > 0.45)) {
      onClose();
    } else {
      sheet.style.transform = '';
    }
  };

  dragZone.addEventListener('touchend', finishDrag);
  dragZone.addEventListener('touchcancel', finishDrag);
}

function openEntryModal(mode = 'expense', prefill = null) {
  const today = getTodayStr();
  state.editingTx = prefill && prefill.isEdit ? { id: prefill.id, type: prefill.type, originalAmount: prefill.amount } : null;

  $('#entryModalTitle').textContent = state.editingTx ? 'Edit Transaction' : 'Quick Entry';
  $('#dateInput').value = prefill?.date || today;
  $('#incomeDateInput').value = prefill?.date || today;
  $('#amountInput').value = prefill?.amount ? String(prefill.amount) : '';
  $('#noteInput').value = prefill?.note || '';

  if (prefill?.category) {
    state.selectedCategory = prefill.category;
  }
  if (prefill?.source) {
    state.selectedSource = CONFIG.DEFAULT_INCOME_SOURCES.includes(prefill.source) ? prefill.source : 'Other';
    $('#sourceInput').value = prefill.source;
  } else {
    $('#sourceInput').value = srcValueForInput(state.selectedSource);
  }

  $('#customCatRow').classList.add('hidden');
  $('#customCatInput').value = '';

  setEntryMode(prefill?.type || mode);
  renderEntryPills();
  updateAmountBoxControls();
  renderEntrySuggestions();
  renderEntryTargetImpact();
  openModal($('#entryModal'));

  const scrollBody = $('#entryScrollBody');
  if (scrollBody) scrollBody.scrollTop = 0;
}

function closeEntryModal() {
  state.editingTx = null;
  closeModal($('#entryModal'));
}

function addCustomCategory() {
  const raw = $('#customCatInput').value.trim();
  if (!raw) return;

  const existing = getAllCategories().find((c) => c.toLowerCase() === raw.toLowerCase());
  if (existing) {
    state.selectedCategory = existing;
  } else {
    state.customCategories.push(raw);
    state.selectedCategory = raw;
    saveCache();
  }

  haptic('tap');
  $('#customCatInput').value = '';
  $('#customCatRow').classList.add('hidden');
  renderEntryPills();
  renderEntrySuggestions();
  renderHistory();
}

function handleEntrySubmit(e) {
  e.preventDefault();
  const rawAmt = Number($('#amountInput').value);
  if (!isFinite(rawAmt) || rawAmt <= 0) {
    haptic('warn');
    showToast('Enter a valid amount greater than 0');
    $('#amountInput').focus();
    return;
  }

  const amount = Math.round(rawAmt * 100) / 100;
  const nowIso = new Date().toISOString();
  state.syncEpoch++;

  // If editing an existing entry, remove old copy optimistically & queue backend delete
  if (state.editingTx) {
    const { id: oldId, type: oldType } = state.editingTx;
    if (oldType === 'income') {
      state.income = state.income.filter((i) => i.id !== oldId);
    } else {
      state.expenses = state.expenses.filter((x) => x.id !== oldId);
    }
    dispatchMutation({
      action: 'deleteTransaction',
      id: oldId,
      type: oldType,
    });
  }

  const wasEdit = Boolean(state.editingTx);
  const wasAlreadyExceeded = computeMonthlyTargetStatus().exceeded;

  if (state.entryMode === 'expense') {
    const id = generateId('exp');
    const date = $('#dateInput').value || getTodayStr();
    const category = state.selectedCategory || 'Other';
    const note = $('#noteInput').value.trim();

    const item = {
      id,
      timestamp: nowIso,
      date,
      category,
      note,
      amount,
      type: 'expense',
    };

    state.expenses.unshift(item);
    saveCache();
    closeEntryModal();
    renderAll();

    const targetAfter = computeMonthlyTargetStatus();
    if (targetAfter.exceeded) {
      haptic('warn');
      if (targetAfter.overallExceeded) {
        showToast(
          wasAlreadyExceeded
            ? `⚠ Over ${targetAfter.limitPct}% target (${targetAfter.actualExpensePct.toFixed(1)}% spent)`
            : `⚠ Target crossed! Spent ${targetAfter.actualExpensePct.toFixed(1)}% (Limit ${targetAfter.limitPct}%)`,
          { danger: true, duration: 3600 }
        );
      } else {
        const overB = targetAfter.overBuckets[0];
        showToast(
          `⚠ ${overB.name} crossed ${overB.pct}% cap (${overB.actualPct.toFixed(1)}% spent)`,
          { danger: true, duration: 3600 }
        );
      }
    } else {
      haptic('success');
      showToast(`${wasEdit ? 'Updated' : 'Logged'} ${formatBDT(amount)} · ${category}`);
    }

    dispatchMutation({
      action: 'addExpense',
      id,
      timestamp: nowIso,
      date,
      category,
      note,
      amount,
    });
  } else {
    const id = generateId('inc');
    const date = $('#incomeDateInput').value || getTodayStr();
    const source = $('#sourceInput').value.trim() || state.selectedSource || 'Salary';

    const item = {
      id,
      timestamp: nowIso,
      date,
      source,
      amount,
      type: 'income',
    };

    state.income.unshift(item);
    saveCache();
    closeEntryModal();
    renderAll();
    haptic('success');
    showToast(`${wasEdit ? 'Updated' : 'Added'} +${formatBDT(amount)} · ${source}`);

    dispatchMutation({
      action: 'addIncome',
      id,
      timestamp: nowIso,
      date,
      source,
      amount,
    });
  }
}

/* --------------------------------------------------------------------------
   Target Split Settings Modal (Custom Categories + Presets)
   -------------------------------------------------------------------------- */

function updateTargetCategoryDatalist() {
  const dl = $('#targetCategorySuggestions');
  if (!dl) return;
  const suggestions = new Set([
    ...getAllCategories(),
    'Travel',
    'Food',
    'Rent',
    'Groceries',
    'Savings',
    'Emergency Fund',
  ]);
  dl.innerHTML = Array.from(suggestions)
    .map((name) => `<option value="${escapeHtml(name)}"></option>`)
    .join('');
}

function updateTargetDraftSummary() {
  const total = Math.round(state.draftAllocations.reduce((s, r) => s + (Number(r.pct) || 0), 0) * 10) / 10;
  const expSum =
    Math.round(
      state.draftAllocations
        .filter((r) => r.kind !== 'savings')
        .reduce((s, r) => s + (Number(r.pct) || 0), 0) * 10
    ) / 10;
  const savSum =
    Math.round(
      state.draftAllocations
        .filter((r) => r.kind === 'savings')
        .reduce((s, r) => s + (Number(r.pct) || 0), 0) * 10
    ) / 10;

  const badge = $('#targetAllocationTotalBadge');
  badge.textContent = `Total: ${total}%`;
  badge.classList.toggle('invalid', Math.abs(total - 100) > 0.1);

  $$('.target-preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.presetId === state.draftPresetId);
  });

  const baseline = Math.max(0, Number($('#targetIncomeGoalInput').value) || 0);
  const todayMonthPrefix = getTodayStr().slice(0, 7);
  const loggedIncome = state.income
    .filter((i) => i.date.startsWith(todayMonthPrefix))
    .reduce((s, i) => s + i.amount, 0);
  const previewIncome = loggedIncome > 0 ? loggedIncome : baseline;

  if (previewIncome > 0) {
    const maxSpend = previewIncome * (expSum / 100);
    const saveGoal = previewIncome * (savSum / 100);
    $('#targetPreviewHint').textContent = `On ${formatBDT(previewIncome)}: ${expSum}% Expense (${formatBDT(maxSpend)}) · ${savSum}% Savings (${formatBDT(saveGoal)})`;
  } else {
    $('#targetPreviewHint').textContent = `Split: ${expSum}% Expense · ${savSum}% Savings. Uses logged income automatically.`;
  }
}

function renderTargetEditorRows() {
  const container = $('#targetRowsContainer');
  container.innerHTML = state.draftAllocations
    .map((row, idx) => {
      const isSav = row.kind === 'savings';
      return `
        <div class="target-edit-row" data-row-idx="${idx}">
          <input
            type="text"
            class="target-row-name"
            list="targetCategorySuggestions"
            value="${escapeHtml(row.name)}"
            placeholder="Category (e.g. Travel)"
            maxlength="32"
            aria-label="Category name"
          />
          <button type="button" class="target-row-kind-btn ${isSav ? 'savings' : ''}" aria-label="Toggle Expense or Savings">
            ${isSav ? 'Savings' : 'Expense'}
          </button>
          <div class="target-row-pct-wrap">
            <input
              type="number"
              class="target-row-pct"
              inputmode="decimal"
              min="1"
              max="100"
              step="1"
              value="${row.pct}"
              aria-label="Percentage"
            />
            <span class="target-row-pct-sym">%</span>
          </div>
          <button type="button" class="target-row-del" aria-label="Remove category" title="Remove">×</button>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('.target-edit-row').forEach((rowEl) => {
    const idx = Number(rowEl.dataset.rowIdx);
    const nameInput = rowEl.querySelector('.target-row-name');
    const kindBtn = rowEl.querySelector('.target-row-kind-btn');
    const pctInput = rowEl.querySelector('.target-row-pct');
    const delBtn = rowEl.querySelector('.target-row-del');

    nameInput.addEventListener('input', (e) => {
      state.draftAllocations[idx].name = e.target.value;
      state.draftPresetId = 'custom';
      if (e.target.value.trim().toLowerCase() === 'savings') {
        state.draftAllocations[idx].kind = 'savings';
        kindBtn.classList.add('savings');
        kindBtn.textContent = 'Savings';
      }
      updateTargetDraftSummary();
    });

    kindBtn.addEventListener('click', () => {
      haptic('tap');
      const next = state.draftAllocations[idx].kind === 'savings' ? 'expense' : 'savings';
      state.draftAllocations[idx].kind = next;
      state.draftPresetId = 'custom';
      kindBtn.classList.toggle('savings', next === 'savings');
      kindBtn.textContent = next === 'savings' ? 'Savings' : 'Expense';
      updateTargetDraftSummary();
    });

    pctInput.addEventListener('input', (e) => {
      const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
      state.draftAllocations[idx].pct = val;
      state.draftPresetId = 'custom';
      updateTargetDraftSummary();
    });

    delBtn.addEventListener('click', () => {
      if (state.draftAllocations.length <= 1) {
        showToast('Keep at least 1 allocation');
        return;
      }
      haptic('tap');
      state.draftAllocations.splice(idx, 1);
      state.draftPresetId = 'custom';
      renderTargetEditorRows();
      updateTargetDraftSummary();
    });
  });

  updateTargetDraftSummary();
}

function applyTargetPreset(presetId) {
  const preset = TARGET_PRESETS[presetId];
  if (!preset) return;
  state.draftPresetId = presetId;
  state.draftAllocations = preset.map((a) => ({ ...a }));
  renderTargetEditorRows();
}

function autoBalanceTargetDraft() {
  if (state.draftAllocations.length === 0) return;
  const nonSavTotal = state.draftAllocations
    .filter((r) => r.kind !== 'savings')
    .reduce((s, r) => s + (Number(r.pct) || 0), 0);

  if (nonSavTotal >= 100) {
    showToast('Expenses already total 100% or more — lower an expense % first');
    return;
  }

  const remainder = Math.round((100 - nonSavTotal) * 10) / 10;
  const savIdx = state.draftAllocations.findIndex((r) => r.kind === 'savings');
  if (savIdx !== -1) {
    state.draftAllocations[savIdx].pct = remainder;
  } else {
    state.draftAllocations.push({ name: 'Savings', kind: 'savings', pct: remainder });
  }
  state.draftPresetId = 'custom';
  renderTargetEditorRows();
  haptic('tap');
}

function addTargetDraftRow(name = '', kind = 'expense', pct = 10) {
  state.draftAllocations.push({ name, kind, pct });
  state.draftPresetId = 'custom';
  renderTargetEditorRows();
  const rows = $('#targetRowsContainer').querySelectorAll('.target-row-name');
  const last = rows[rows.length - 1];
  if (last && !name) last.focus();
}

function openTargetModal() {
  $('#targetEnabledToggle').checked = state.target.enabled;
  $('#targetIncomeGoalInput').value = state.target.monthlyIncomeGoal > 0 ? String(state.target.monthlyIncomeGoal) : '';
  state.draftPresetId = state.target.presetId || 'custom';
  state.draftAllocations = (state.target.allocations || TARGET_PRESETS.saver3070).map((a) => ({ ...a }));
  updateTargetCategoryDatalist();
  renderTargetEditorRows();
  openModal($('#targetModal'));
}

function closeTargetModal() {
  closeModal($('#targetModal'));
}

function handleTargetSubmit(e) {
  e.preventDefault();
  const cleaned = state.draftAllocations
    .map((r) => ({
      name: String(r.name || '').trim(),
      kind: r.kind === 'savings' ? 'savings' : 'expense',
      pct: Math.round((Number(r.pct) || 0) * 10) / 10,
    }))
    .filter((r) => r.name && r.pct > 0);

  if (cleaned.length === 0) {
    haptic('warn');
    showToast('Add at least one category with % > 0');
    return;
  }

  const total = Math.round(cleaned.reduce((s, r) => s + r.pct, 0) * 10) / 10;
  if (Math.abs(total - 100) > 0.1) {
    haptic('warn');
    showToast(`Total must be 100% (currently ${total}%) — tap Balance 100%`);
    return;
  }

  const goal = Math.max(0, Math.round((Number($('#targetIncomeGoalInput').value) || 0) * 100) / 100);
  state.target = {
    enabled: $('#targetEnabledToggle').checked,
    presetId: state.draftPresetId || 'custom',
    allocations: cleaned,
    monthlyIncomeGoal: goal,
  };
  saveTargetSettings();
  closeTargetModal();
  renderAll();
  haptic('success');

  const expPct = Math.round(
    cleaned.filter((r) => r.kind !== 'savings').reduce((s, r) => s + r.pct, 0) * 10
  ) / 10;
  showToast(`Target saved: ${expPct}% Expense / ${Math.round((100 - expPct) * 10) / 10}% Savings`);
}

/* --------------------------------------------------------------------------
   Transaction Inspect / Repeat / Edit Modal
   -------------------------------------------------------------------------- */

function openTxActionModal(id, type) {
  const list = type === 'income' ? state.income : state.expenses;
  const tx = list.find((item) => item.id === id);
  if (!tx) return;

  state.inspectedTx = tx;
  const isIncome = tx.type === 'income';
  $('#txDetailType').textContent = isIncome ? 'INCOME' : 'EXPENSE';
  $('#txDetailAmount').textContent = isIncome ? formatBDT(tx.amount, { signed: true }) : `−${formatBDT(tx.amount)}`;
  $('#txDetailMeta').textContent = `${isIncome ? tx.source : tx.category} · ${formatShortDate(tx.date)}`;

  const noteEl = $('#txDetailNote');
  if (!isIncome && tx.note) {
    noteEl.textContent = tx.note;
    noteEl.classList.remove('hidden');
  } else {
    noteEl.classList.add('hidden');
  }

  openModal($('#txActionModal'));
}

function closeTxActionModal() {
  state.inspectedTx = null;
  closeModal($('#txActionModal'));
}

/* --------------------------------------------------------------------------
   Optimistic Delete with 3.8s Undo Window
   -------------------------------------------------------------------------- */

function commitPendingUndoDelete() {
  if (!state.pendingUndoDelete) return;
  const pending = state.pendingUndoDelete;
  clearTimeout(pending.timer);
  state.pendingUndoDelete = null;
  dispatchMutation({
    action: 'deleteTransaction',
    id: pending.item.id,
    type: pending.type,
  });
}

function undoLastDelete() {
  if (!state.pendingUndoDelete) return;
  const { item, type, timer } = state.pendingUndoDelete;
  clearTimeout(timer);
  state.pendingUndoDelete = null;
  state.syncEpoch++;

  if (type === 'income') {
    state.income.push(item);
  } else {
    state.expenses.push(item);
  }
  saveCache();
  renderAll();
  haptic('tap');
  showToast('Restored transaction');
}

function deleteTransaction(id, type) {
  if (!id) return;

  commitPendingUndoDelete();
  state.syncEpoch++;

  const sourceList = type === 'income' ? state.income : state.expenses;
  const target = sourceList.find((item) => item.id === id);
  if (!target) return;

  if (type === 'income') {
    state.income = state.income.filter((i) => i.id !== id);
  } else {
    state.expenses = state.expenses.filter((e) => e.id !== id);
  }

  saveCache();
  renderAll();

  const timer = setTimeout(() => {
    commitPendingUndoDelete();
  }, 3800);

  state.pendingUndoDelete = { item: target, type, timer };
  showToast('Transaction deleted', { onUndo: undoLastDelete, duration: 3800 });
}

/* --------------------------------------------------------------------------
   Navigation, Toast, VisualViewport Keyboard Sync, Pull-to-Refresh & Settings
   -------------------------------------------------------------------------- */

function switchView(viewName) {
  state.activeView = viewName;
  $('#viewDashboard').classList.toggle('active', viewName === 'dashboard');
  $('#viewInsights').classList.toggle('active', viewName === 'insights');
  $('#viewHistory').classList.toggle('active', viewName === 'history');
  $('#timeframeBar').classList.toggle('hidden', viewName === 'history');
  $$('.nav-btn').forEach((btn) => {
    const active = btn.dataset.nav === viewName;
    btn.classList.toggle('active', active);
    if (active) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  if (viewName === 'insights') {
    requestAnimationFrame(() => {
      if (state.categoryChart) state.categoryChart.resize();
      if (state.trendChart) state.trendChart.resize();
    });
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

let toastTimer = null;
function showToast(msg, { onUndo = null, duration = 2600, danger = false } = {}) {
  const el = $('#toast');
  const msgEl = $('#toastMessage');
  const undoBtn = $('#toastUndoBtn');

  el.classList.toggle('danger', Boolean(danger));
  msgEl.textContent = msg;
  if (typeof onUndo === 'function') {
    undoBtn.classList.remove('hidden');
    undoBtn.onclick = () => {
      onUndo();
    };
  } else {
    undoBtn.classList.add('hidden');
    undoBtn.onclick = null;
  }

  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
}

function openSettingsModal() {
  $('#apiUrlInput').value = getApiUrl();
  state.clearConfirmArmed = false;
  $('#clearCacheBtn').textContent = 'Reset Local Cache';
  updateSyncStatusUI();
  openModal($('#settingsModal'));
}

function closeSettingsModal() {
  closeModal($('#settingsModal'));
}

let baseViewportHeight = window.innerHeight;
function syncVisualViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  if (vv.height > baseViewportHeight) {
    baseViewportHeight = vv.height;
  }
  const kbHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  const estimatedKb = Math.max(kbHeight, baseViewportHeight - vv.height);
  const isKbOpen = estimatedKb > 110 && document.body.classList.contains('modal-open');

  document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
  document.documentElement.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`);
  document.documentElement.style.setProperty('--kb', `${Math.round(kbHeight)}px`);
  document.body.classList.toggle('keyboard-open', isKbOpen);
}

function ensureInputVisibleInSheet(inputEl) {
  if (!inputEl) return;
  const scrollTarget = () => {
    syncVisualViewport();
    const sheetBody = inputEl.closest('.sheet-scroll-body');
    if (sheetBody) {
      inputEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };
  setTimeout(scrollTarget, 80);
  setTimeout(scrollTarget, 280);
}

function bindPullToRefresh() {
  const ptr = $('#ptrIndicator');
  const ptrText = $('#ptrText');
  let startY = 0;
  let pulling = false;
  let ready = false;

  document.addEventListener(
    'touchstart',
    (e) => {
      if (
        e.touches.length !== 1 ||
        window.scrollY > 2 ||
        document.body.classList.contains('modal-open') ||
        state.activeRequests > 0
      ) {
        return;
      }
      startY = e.touches[0].clientY;
      pulling = true;
      ready = false;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!pulling || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 12 && window.scrollY <= 0) {
        const height = Math.min(48, Math.round(dy * 0.45));
        ptr.style.height = `${height}px`;
        ptr.classList.add('visible');
        ready = dy > 82;
        ptr.classList.toggle('ready', ready);
        ptrText.textContent = ready ? 'Release to sync' : 'Pull to sync';
      } else if (dy <= 0) {
        pulling = false;
        ptr.style.height = '0px';
        ptr.classList.remove('visible', 'ready');
      }
    },
    { passive: true }
  );

  const endPull = () => {
    if (!pulling) return;
    pulling = false;
    ptr.style.height = '0px';
    ptr.classList.remove('visible', 'ready');
    if (ready) {
      if (!isConfigured()) {
        openSettingsModal();
      } else {
        syncWithBackend();
      }
    }
    ready = false;
  };

  document.addEventListener('touchend', endPull);
  document.addEventListener('touchcancel', endPull);
}

/* --------------------------------------------------------------------------
   Event Listeners & Bootstrapping
   -------------------------------------------------------------------------- */

function bindEvents() {
  // Bottom Nav & Home Glance Card
  $$('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      switchView(btn.dataset.nav);
    });
  });
  $('#dashTargetGlance').addEventListener('click', () => {
    haptic('tap');
    switchView('insights');
  });
  $('#seeAllHistoryBtn').addEventListener('click', () => {
    haptic('tap');
    switchView('history');
  });
  $('#emptyLogBtn').addEventListener('click', () => {
    haptic('tap');
    openEntryModal('expense');
  });

  // Interactive KPI Cards
  $$('[data-kpi-action]').forEach((card) => {
    card.addEventListener('click', () => {
      haptic('tap');
      const action = card.dataset.kpiAction;
      if (action === 'income') openEntryModal('income');
      else if (action === 'expense') openEntryModal('expense');
      else if (action === 'target') openTargetModal();
      else if (action === 'trend') {
        $('#trendCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  // Day / Night Mode Toggle
  $('#themeToggleBtn').addEventListener('click', toggleTheme);

  // Target Tracker Controls
  $('#openTargetModalBtn').addEventListener('click', () => {
    haptic('tap');
    openTargetModal();
  });
  $('#targetAlertBanner').addEventListener('click', () => {
    haptic('tap');
    openTargetModal();
  });
  $('#closeTargetBtn').addEventListener('click', closeTargetModal);
  $('#targetModal').addEventListener('click', (e) => {
    if (e.target === $('#targetModal')) closeTargetModal();
  });
  attachSheetDragToDismiss($('#targetDragZone'), $('#targetSheet'), $('#targetModal'), closeTargetModal);

  $$('.target-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      applyTargetPreset(btn.dataset.presetId);
    });
  });
  $('#addTargetRowBtn').addEventListener('click', () => {
    haptic('tap');
    addTargetDraftRow('', 'expense', 10);
  });
  $$('[data-quick-bucket]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      const [name, kind, pctStr] = btn.dataset.quickBucket.split('|');
      addTargetDraftRow(name, kind, Number(pctStr) || 10);
    });
  });
  $('#autoBalanceTargetBtn').addEventListener('click', autoBalanceTargetDraft);
  $('#targetIncomeGoalInput').addEventListener('input', updateTargetDraftSummary);
  $('#targetForm').addEventListener('submit', handleTargetSubmit);

  // Timeframe Switcher
  $$('.tf-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.timeframe = btn.dataset.tf;
      state.selectedCategoryIndex = null;
      $$('.tf-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderAll();
    });
  });

  // Chart Type Toggles & Drilldown
  $$('[data-cat-chart]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.categoryChartType = btn.dataset.catChart;
      $$('[data-cat-chart]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCategoryChart(computePeriodStats());
    });
  });

  $('#catViewHistoryBtn').addEventListener('click', () => {
    const stats = computePeriodStats();
    const item = state.selectedCategoryIndex !== null ? stats.categoriesRanked[state.selectedCategoryIndex] : null;
    if (!item) return;
    haptic('tap');
    state.historyTypeFilter = 'expense';
    state.historyCategoryFilter = item.category;
    state.historyScope = state.timeframe;
    $$('[data-type-filter]').forEach((b) => b.classList.toggle('active', b.dataset.typeFilter === 'expense'));
    renderHistory();
    switchView('history');
  });

  $$('[data-trend-chart]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.trendChartType = btn.dataset.trendChart;
      $$('[data-trend-chart]').forEach((b) => b.classList.toggle('active', b === btn));
      renderTrendChart();
    });
  });

  // History Filters
  $$('[data-history-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.historyScope = btn.dataset.historyScope;
      renderHistory();
    });
  });
  $$('[data-type-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.historyTypeFilter = btn.dataset.typeFilter;
      $$('[data-type-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderHistory();
    });
  });
  $('#historySearch').addEventListener('input', (e) => {
    state.historySearch = e.target.value;
    renderHistory();
  });
  $('#historySearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.target.blur();
  });
  $('#clearHistorySearchBtn').addEventListener('click', () => {
    haptic('tap');
    state.historySearch = '';
    $('#historySearch').value = '';
    renderHistory();
  });
  $('#historyResetFiltersBtn').addEventListener('click', () => {
    haptic('tap');
    state.historyScope = 'all';
    state.historyTypeFilter = 'all';
    state.historyCategoryFilter = 'all';
    state.historySearch = '';
    $('#historySearch').value = '';
    $$('[data-type-filter]').forEach((b) => b.classList.toggle('active', b.dataset.typeFilter === 'all'));
    renderHistory();
  });
  $('#historySyncBtn').addEventListener('click', () => {
    haptic('tap');
    if (!isConfigured()) openSettingsModal();
    else syncWithBackend();
  });

  // Quick Entry Modal Triggers & Drag Dismiss
  $('#openAddModalBtn').addEventListener('click', () => {
    haptic('tap');
    openEntryModal('expense');
  });
  $('#quickIncomeBtn').addEventListener('click', () => {
    haptic('tap');
    openEntryModal('income');
  });
  $('#closeEntryBtn').addEventListener('click', closeEntryModal);
  $('#entryModal').addEventListener('click', (e) => {
    if (e.target === $('#entryModal')) closeEntryModal();
  });
  attachSheetDragToDismiss($('#entryDragZone'), $('#entrySheet'), $('#entryModal'), closeEntryModal);

  $('#modeExpenseBtn').addEventListener('click', () => {
    haptic('tap');
    setEntryMode('expense');
  });
  $('#modeIncomeBtn').addEventListener('click', () => {
    haptic('tap');
    setEntryMode('income');
  });

  // Live Amount Input -> prefix-matching auto-suggestions + live target impact
  $('#amountInput').addEventListener('input', () => {
    updateAmountBoxControls();
    renderEntrySuggestions();
    renderEntryTargetImpact();
  });
  $('#amountInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.target.blur();
    }
  });

  // Quick Amount Increment Chips
  $$('[data-quick-amt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      const add = Number(btn.dataset.quickAmt) || 0;
      const cur = Number($('#amountInput').value) || 0;
      const next = Math.round((cur + add) * 100) / 100;
      $('#amountInput').value = String(next);
      updateAmountBoxControls();
      renderEntrySuggestions();
      renderEntryTargetImpact();
    });
  });
  $('#clearAmountBtn').addEventListener('click', () => {
    haptic('tap');
    $('#amountInput').value = '';
    updateAmountBoxControls();
    renderEntrySuggestions();
    renderEntryTargetImpact();
  });

  // Custom Category Creator
  $('#toggleCustomCatBtn').addEventListener('click', () => {
    const row = $('#customCatRow');
    row.classList.toggle('hidden');
    if (!row.classList.contains('hidden')) {
      $('#customCatInput').focus();
    }
  });
  $('#addCustomCatBtn').addEventListener('click', addCustomCategory);
  $('#customCatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCustomCategory();
    }
  });
  $('#noteInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.target.blur();
    }
  });
  $('#sourceInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.target.blur();
    }
  });

  $('#entryForm').addEventListener('submit', handleEntrySubmit);

  // Transaction Action Sheet (Inspect / Repeat / Edit / Delete)
  $('#closeTxActionBtn').addEventListener('click', closeTxActionModal);
  $('#txActionModal').addEventListener('click', (e) => {
    if (e.target === $('#txActionModal')) closeTxActionModal();
  });
  attachSheetDragToDismiss(
    $('#txActionDragZone'),
    $('#txActionSheet'),
    $('#txActionModal'),
    closeTxActionModal
  );
  $('#txRepeatBtn').addEventListener('click', () => {
    const tx = state.inspectedTx;
    if (!tx) return;
    haptic('tap');
    const prefill = { ...tx, date: getTodayStr(), isEdit: false };
    closeTxActionModal();
    setTimeout(() => openEntryModal(prefill.type, prefill), 190);
  });
  $('#txEditBtn').addEventListener('click', () => {
    const tx = state.inspectedTx;
    if (!tx) return;
    haptic('tap');
    const prefill = { ...tx, isEdit: true };
    closeTxActionModal();
    setTimeout(() => openEntryModal(prefill.type, prefill), 190);
  });
  $('#txDeleteBtn').addEventListener('click', () => {
    const tx = state.inspectedTx;
    if (!tx) return;
    haptic('tap');
    closeTxActionModal();
    deleteTransaction(tx.id, tx.type);
  });

  // Sync & Settings
  $('#refreshBtn').addEventListener('click', () => {
    haptic('tap');
    if (!isConfigured()) {
      openSettingsModal();
    } else {
      syncWithBackend();
    }
  });
  $('#syncStatusBtn').addEventListener('click', openSettingsModal);
  $('#closeSettingsBtn').addEventListener('click', closeSettingsModal);
  $('#settingsModal').addEventListener('click', (e) => {
    if (e.target === $('#settingsModal')) closeSettingsModal();
  });
  attachSheetDragToDismiss(
    $('#settingsDragZone'),
    $('#settingsSheet'),
    $('#settingsModal'),
    closeSettingsModal
  );

  $('#saveApiUrlBtn').addEventListener('click', () => {
    const url = $('#apiUrlInput').value.trim();
    if (url) {
      localStorage.setItem(STORAGE_KEYS.CUSTOM_URL, url);
    } else {
      localStorage.removeItem(STORAGE_KEYS.CUSTOM_URL);
    }
    closeSettingsModal();
    syncWithBackend();
  });

  $('#clearCacheBtn').addEventListener('click', () => {
    if (!state.clearConfirmArmed) {
      state.clearConfirmArmed = true;
      $('#clearCacheBtn').textContent = state.pendingOps.length
        ? `Tap again to confirm (${state.pendingOps.length} unsynced!)`
        : 'Tap again to confirm reset';
      setTimeout(() => {
        state.clearConfirmArmed = false;
        $('#clearCacheBtn').textContent = 'Reset Local Cache';
      }, 3500);
      return;
    }

    commitPendingUndoDelete();
    state.clearConfirmArmed = false;
    state.syncEpoch++;
    localStorage.removeItem(STORAGE_KEYS.CACHE);
    localStorage.removeItem(STORAGE_KEYS.PENDING);
    state.expenses = [];
    state.income = [];
    state.customCategories = [];
    state.pendingOps = [];
    state.lastSync = null;
    renderAll();
    closeSettingsModal();
    showToast('Local cache cleared');
    if (isConfigured()) syncWithBackend({ silent: true });
  });

  $$('[data-ui-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      setUiStyle(btn.dataset.uiStyle);
    });
  });

  // Keyboard-Dismiss Done Buttons inside Modals
  $('#dismissKeyboardBtn').addEventListener('click', () => {
    if (document.activeElement) document.activeElement.blur();
    syncVisualViewport();
  });
  $$('[data-dismiss-kb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (document.activeElement) document.activeElement.blur();
      syncVisualViewport();
    });
  });

  // Auto-scroll focused inputs cleanly above virtual keyboard
  document.addEventListener('focusin', (e) => {
    const target = e.target;
    if (target && target.matches('input, textarea, select') && target.closest('.bottom-sheet')) {
      ensureInputVisibleInSheet(target);
    }
  });
  document.addEventListener('focusout', () => {
    setTimeout(syncVisualViewport, 120);
  });

  // Escape key closes active modal
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#entryModal').classList.contains('hidden')) closeEntryModal();
    if (!$('#targetModal').classList.contains('hidden')) closeTargetModal();
    if (!$('#txActionModal').classList.contains('hidden')) closeTxActionModal();
    if (!$('#settingsModal').classList.contains('hidden')) closeSettingsModal();
  });

  // VisualViewport height & offset sync so modals stay strictly above virtual keyboard
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncVisualViewport);
    window.visualViewport.addEventListener('scroll', syncVisualViewport);
    syncVisualViewport();
  }
  window.addEventListener('resize', syncVisualViewport);

  window.addEventListener('online', () => {
    updateSyncStatusUI();
    syncWithBackend({ silent: true });
  });
  window.addEventListener('offline', updateSyncStatusUI);
  window.addEventListener('pagehide', commitPendingUndoDelete);

  bindPullToRefresh();
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  }
}

function applyUiStyle() {
  const isClassic = state.uiStyle === 'classic';
  document.body.classList.toggle('ui-classic', isClassic);
  document.body.classList.toggle('ui-3d-promax', !isClassic);

  const btn3d = $('#uiStyle3dBtn');
  const btnClassic = $('#uiStyleClassicBtn');
  if (btn3d) btn3d.classList.toggle('active', !isClassic);
  if (btnClassic) btnClassic.classList.toggle('active', isClassic);

  if (isClassic) {
    const hero = $('#heroCard');
    if (hero) hero.style.transform = '';
  }
}

function setUiStyle(style) {
  state.uiStyle = style === 'classic' ? 'classic' : '3d';
  try {
    localStorage.setItem(STORAGE_KEYS.UI_STYLE, state.uiStyle);
  } catch {
    // Ignore storage error
  }
  applyUiStyle();
  showToast(state.uiStyle === 'classic' ? 'Reverted to Classic Flat UI' : '3D Minimal UI active');
}

function bind3DCardTilt() {
  const hero = $('#heroCard');
  if (!hero) return;
  const resetTilt = () => {
    hero.style.transform = '';
    hero.style.setProperty('--glare-x', '22%');
    hero.style.setProperty('--glare-y', '12%');
  };
  const applyTilt = (clientX, clientY) => {
    if (state.uiStyle !== '3d') return;
    const rect = hero.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const yPct = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const rotY = (xPct - 0.5) * 4.4;
    const rotX = (0.5 - yPct) * 3.8;
    hero.style.transform = `perspective(900px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    hero.style.setProperty('--glare-x', `${Math.round(xPct * 100)}%`);
    hero.style.setProperty('--glare-y', `${Math.round(yPct * 100)}%`);
  };

  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') applyTilt(e.clientX, e.clientY);
  });
  hero.addEventListener('pointerleave', resetTilt);
  hero.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 1) applyTilt(e.touches[0].clientX, e.touches[0].clientY);
    },
    { passive: true }
  );
  hero.addEventListener('touchend', resetTilt, { passive: true });
  hero.addEventListener('touchcancel', resetTilt, { passive: true });
}

document.addEventListener('DOMContentLoaded', () => {
  loadFromStorage();
  bindEvents();
  bind3DCardTilt();
  applyUiStyle();
  applyTheme(false);
  renderAll();
  registerServiceWorker();
  setTimeout(() => {
    document.body.classList.remove('app-launching');
    const veil = $('#launchVeil');
    if (veil) veil.classList.add('hidden');
  }, 560);
  if (isConfigured()) {
    syncWithBackend({ silent: true });
  }
});
