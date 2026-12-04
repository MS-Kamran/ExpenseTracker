/**
 * Hishab — Interactive Personal Expense, Income & Wallet Tracker PWA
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
  PAYMENT_METHODS: ['Cash', 'bKash', 'Nagad', 'Card', 'Bank Transfer', 'Other MFS'],
  PAYMENT_SHORT_LABELS: {
    Cash: 'Cash',
    bKash: 'bKash',
    Nagad: 'Nagad',
    Card: 'Card',
    'Bank Transfer': 'Bank',
    'Other MFS': 'Other MFS',
  },
  FALLBACK_EXPENSE_AMOUNTS: [50, 100, 200, 500, 1000],
  FALLBACK_INCOME_AMOUNTS: [5000, 10000, 25000, 50000],
  FALLBACK_SAVINGS_AMOUNTS: [500, 1000, 2000, 5000, 10000],
};

const STORAGE_KEYS = {
  CACHE: 'et_cache_v1',
  PENDING: 'et_pending_v1',
  CUSTOM_URL: 'et_api_url_v1',
  TARGET: 'et_target_v1',
  THEME: 'et_theme_v1',
  UI_STYLE: 'et_ui_style_v1',
  LAST_METHODS: 'hishab_last_methods_v1',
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
  savings: [],
  customCategories: [],
  pendingOps: [],
  lastSync: null,
  lastSyncError: '',
  theme: 'dark', // 'dark' | 'light'
  uiStyle: '3d', // '3d' | 'classic'
  timeframe: 'daily', // 'daily' | 'weekly' | 'monthly' | 'all' | 'range' | 'date'
  rangeStart: '',
  rangeEnd: '',
  pickedDate: '',
  historyScope: 'all', // 'all' | 'daily' | 'weekly' | 'monthly' | 'range' | 'date'
  historyRangeStart: '',
  historyRangeEnd: '',
  historyPickedDate: '',
  activeView: 'dashboard',
  entryMode: 'expense',
  entrySavingsAction: 'deposit', // 'deposit' | 'withdraw'
  savingsFilter: 'all', // 'all' | 'deposit' | 'withdraw'
  selectedCategory: 'Food',
  selectedSource: 'Salary',
  selectedExpenseMethod: 'Cash',
  selectedIncomeMethod: 'Bank Transfer',
  lastMethodsByContext: {},
  walletMode: 'spent', // 'spent' | 'balance'
  categoryChartType: 'doughnut',
  trendChartType: 'bar',
  selectedCategoryIndex: null,
  historyTypeFilter: 'all',
  historyMethodFilter: 'all',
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

function normalizePaymentMethod(raw, fallback = '') {
  const str = String(raw || '').trim();
  if (!str) return fallback;
  const lower = str.toLowerCase();
  if (lower === 'cash') return 'Cash';
  if (lower === 'bkash') return 'bKash';
  if (lower === 'nagad') return 'Nagad';
  if (lower === 'card') return 'Card';
  if (lower === 'bank transfer' || lower === 'bank') return 'Bank Transfer';
  if (lower === 'other mfs' || lower === 'mfs' || lower === 'rocket' || lower === 'upay') return 'Other MFS';
  return str;
}

function getMethodShortLabel(method) {
  if (!method) return '';
  return CONFIG.PAYMENT_SHORT_LABELS[method] || method;
}

/**
 * Safely evaluate simple arithmetic expressions like "120+85+40" or "500-75*2".
 */
function evaluateMathExpression(raw) {
  const cleaned = String(raw || '')
    .replace(/,/g, '')
    .replace(/[×xX]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−]/g, '-')
    .replace(/\s+/g, '');

  if (!cleaned) return null;
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  }
  if (!/^[0-9+\-*/().]+$/.test(cleaned)) return null;

  let pos = 0;
  function peek() {
    return cleaned[pos];
  }
  function parseNumber() {
    let sign = 1;
    if (peek() === '+' || peek() === '-') {
      if (peek() === '-') sign = -1;
      pos++;
    }
    if (peek() === '(') {
      pos++;
      const val = parseExpr();
      if (peek() !== ')') return NaN;
      pos++;
      return sign * val;
    }
    const start = pos;
    let dots = 0;
    while (pos < cleaned.length && (/[0-9]/.test(cleaned[pos]) || cleaned[pos] === '.')) {
      if (cleaned[pos] === '.') dots++;
      if (dots > 1) return NaN;
      pos++;
    }
    if (pos === start) return NaN;
    return sign * Number(cleaned.slice(start, pos));
  }
  function parseTerm() {
    let val = parseNumber();
    while (peek() === '*' || peek() === '/') {
      const op = cleaned[pos++];
      const rhs = parseNumber();
      if (!isFinite(rhs) || (op === '/' && rhs === 0)) return NaN;
      val = op === '*' ? val * rhs : val / rhs;
    }
    return val;
  }
  function parseExpr() {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = cleaned[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  const result = parseExpr();
  if (pos !== cleaned.length || !isFinite(result) || result <= 0) return null;
  return Math.round(result * 100) / 100;
}

function hasMathOperator(raw) {
  const s = String(raw || '').trim();
  return /[+\-*/×÷]/.test(s.slice(1));
}

function normalizeTransaction(item, forcedType = null) {
  if (!item || typeof item !== 'object') return null;
  const rawType = forcedType || item.type;
  const type = rawType === 'income' ? 'income' : rawType === 'savings' ? 'savings' : 'expense';
  const amount = Math.round((Number(item.amount) || 0) * 100) / 100;
  if (!(amount > 0)) return null;

  const prefix = type === 'income' ? 'inc' : type === 'savings' ? 'sav' : 'exp';
  const base = {
    id: String(item.id || generateId(prefix)),
    timestamp: String(item.timestamp || new Date().toISOString()),
    date: normalizeDateStr(item.date),
    amount,
    type,
  };

  if (type === 'income') {
    base.source = String(item.source || 'Salary').trim() || 'Salary';
    base.paymentMethod = normalizePaymentMethod(item.paymentMethod || item.method, '');
  } else if (type === 'savings') {
    const act = String(item.savingsAction || item.action || 'deposit').trim().toLowerCase();
    base.savingsAction = act === 'withdraw' ? 'withdraw' : 'deposit';
    base.note = String(item.note || item.itemNote || '').trim();
  } else {
    base.category = String(item.category || 'Other').trim() || 'Other';
    base.note = String(item.note || item.itemNote || '').trim();
    base.paymentMethod = normalizePaymentMethod(item.paymentMethod || item.method, '');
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
  if (dateStr === shiftDateStr(today, -2)) return `Day Before Yesterday · ${formatShortDate(dateStr)}`;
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
      state.savings = Array.isArray(parsed.savings)
        ? parsed.savings.map((s) => normalizeTransaction(s, 'savings')).filter(Boolean)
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
    const lastMethodsRaw = localStorage.getItem(STORAGE_KEYS.LAST_METHODS);
    if (lastMethodsRaw) {
      const parsedMethods = JSON.parse(lastMethodsRaw);
      if (parsedMethods && typeof parsedMethods === 'object') {
        state.lastMethodsByContext = parsedMethods;
        if (parsedMethods.__lastExpense) state.selectedExpenseMethod = normalizePaymentMethod(parsedMethods.__lastExpense, 'Cash');
        if (parsedMethods.__lastIncome) state.selectedIncomeMethod = normalizePaymentMethod(parsedMethods.__lastIncome, 'Bank Transfer');
      }
    }
  } catch {
    state.lastMethodsByContext = {};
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
        savings: state.savings,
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
      if (Array.isArray(data.savings)) {
        state.savings = data.savings.map((s) => normalizeTransaction(s, 'savings')).filter(Boolean);
      }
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

function ensureDefaultDateRanges() {
  const today = getTodayStr();
  const weekAgo = shiftDateStr(today, -6);
  const yesterday = shiftDateStr(today, -1);
  if (!state.rangeStart) state.rangeStart = weekAgo;
  if (!state.rangeEnd) state.rangeEnd = today;
  if (!state.pickedDate) state.pickedDate = yesterday;
  if (!state.historyRangeStart) state.historyRangeStart = weekAgo;
  if (!state.historyRangeEnd) state.historyRangeEnd = today;
  if (!state.historyPickedDate) state.historyPickedDate = yesterday;
}

function getPickedDateMeta(dateStr) {
  const today = getTodayStr();
  const clean = normalizeDateStr(dateStr || shiftDateStr(today, -1));
  if (clean === today) {
    return { date: clean, label: 'TODAY', caption: `Today · ${formatShortDate(clean)}` };
  }
  if (clean === shiftDateStr(today, -1)) {
    return { date: clean, label: 'YESTERDAY', caption: `Yesterday · ${formatShortDate(clean)}` };
  }
  if (clean === shiftDateStr(today, -2)) {
    return { date: clean, label: 'DAY BEFORE YESTERDAY', caption: `Day Before Yesterday · ${formatShortDate(clean)}` };
  }
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const includeYear = clean.slice(0, 4) !== today.slice(0, 4);
  const caption = dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
  return { date: clean, label: 'SELECTED DATE', caption };
}

function syncDayPanelUI(panelSel, inputSel, labelSel, nextBtnSel, todayBtnSel, isVisible, dateVal) {
  const panel = $(panelSel);
  if (!panel) return;
  panel.classList.toggle('hidden', !isVisible);
  if (!isVisible) return;

  const today = getTodayStr();
  const meta = getPickedDateMeta(dateVal);
  const inputEl = $(inputSel);
  if (inputEl && inputEl.value !== meta.date) inputEl.value = meta.date;

  const labelEl = $(labelSel);
  if (labelEl) labelEl.textContent = meta.caption;

  const nextBtn = $(nextBtnSel);
  if (nextBtn) nextBtn.disabled = meta.date >= today;

  const todayBtn = $(todayBtnSel);
  if (todayBtn) todayBtn.classList.toggle('hidden', meta.date === today);
}

function resolveRangePreset(preset) {
  const today = getTodayStr();
  if (preset === 'prevMonth') {
    const [y, m] = today.split('-').map(Number);
    const prevEnd = new Date(y, m - 1, 0);
    const py = prevEnd.getFullYear();
    const pm = String(prevEnd.getMonth() + 1).padStart(2, '0');
    const pd = String(prevEnd.getDate()).padStart(2, '0');
    return { start: `${py}-${pm}-01`, end: `${py}-${pm}-${pd}` };
  }
  const days = Math.max(1, Number(preset) || 7);
  return { start: shiftDateStr(today, -(days - 1)), end: today };
}

function syncRangePanelUI(panelSel, startInputSel, endInputSel, presetsSel, presetAttr, isVisible, startVal, endVal) {
  const panel = $(panelSel);
  if (!panel) return;
  panel.classList.toggle('hidden', !isVisible);
  if (!isVisible) return;

  const startEl = $(startInputSel);
  const endEl = $(endInputSel);
  if (startEl && startEl.value !== startVal) startEl.value = startVal;
  if (endEl && endEl.value !== endVal) endEl.value = endVal;

  const presetsEl = $(presetsSel);
  if (presetsEl) {
    presetsEl.querySelectorAll(`[${presetAttr}]`).forEach((btn) => {
      const { start, end } = resolveRangePreset(btn.getAttribute(presetAttr));
      btn.classList.toggle('active', start === startVal && end === endVal);
    });
  }
}

function getTimeframeBounds(
  tf,
  customStart = state.rangeStart,
  customEnd = state.rangeEnd,
  customDate = state.pickedDate
) {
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
  if (tf === 'date') {
    const meta = getPickedDateMeta(customDate);
    const includeYear = meta.date.slice(0, 4) !== today.slice(0, 4);
    return {
      start: meta.date,
      end: meta.date,
      label: meta.label,
      rangeText: formatRangeEndpoint(meta.date, includeYear),
      avgDivisor: 1,
      avgBasis: `${formatShortDate(meta.date)} total`,
    };
  }
  if (tf === 'range') {
    let start = normalizeDateStr(customStart || shiftDateStr(today, -6));
    let end = normalizeDateStr(customEnd || today);
    if (start > end) {
      [start, end] = [end, start];
    }
    const spanDays = diffDaysInclusive(start, end);
    const currentYear = today.slice(0, 4);
    const includeYear = start.slice(0, 4) !== end.slice(0, 4) || start.slice(0, 4) !== currentYear;
    const rangeText =
      start === end
        ? formatRangeEndpoint(start, includeYear)
        : `${formatRangeEndpoint(start, includeYear)} – ${formatRangeEndpoint(end, includeYear)}`;

    return {
      start,
      end,
      label: 'DATE RANGE',
      rangeText,
      avgDivisor: spanDays,
      avgBasis: `${spanDays} day${spanDays > 1 ? 's' : ''} range`,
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

function getSavingsSummary() {
  let totalDeposits = 0;
  let totalWithdrawals = 0;
  state.savings.forEach((s) => {
    const amt = Number(s.amount) || 0;
    if (s.savingsAction === 'withdraw') totalWithdrawals += amt;
    else totalDeposits += amt;
  });
  totalDeposits = Math.round(totalDeposits * 100) / 100;
  totalWithdrawals = Math.round(totalWithdrawals * 100) / 100;
  const balance = Math.round((totalDeposits - totalWithdrawals) * 100) / 100;
  const allRawIncome = state.income.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const totalAvailableIncome = Math.round((allRawIncome - totalDeposits + totalWithdrawals) * 100) / 100;
  return {
    totalDeposits,
    totalWithdrawals,
    balance,
    totalAvailableIncome,
  };
}

function getMonthlyRawIncome(monthPrefix, fallbackBaseline = true) {
  const logged = Math.round(
    state.income
      .filter((i) => i.date.startsWith(monthPrefix))
      .reduce((sum, i) => sum + (Number(i.amount) || 0), 0) * 100
  ) / 100;
  const baseline = Math.max(0, Number(state.target.monthlyIncomeGoal) || 0);
  const rawMonthlyIncome = logged > 0 ? logged : fallbackBaseline ? baseline : 0;
  return {
    loggedMonthlyIncome: logged,
    rawMonthlyIncome,
    usingBaseline: logged <= 0 && fallbackBaseline && baseline > 0,
    hasIncome: rawMonthlyIncome > 0,
  };
}

function computeDailyCapContext(dateStr = getTodayStr(), extraExpense = 0) {
  const cleanDate = normalizeDateStr(dateStr);
  const monthPrefix = cleanDate.slice(0, 7);
  const { rawMonthlyIncome, usingBaseline, hasIncome } = getMonthlyRawIncome(monthPrefix, true);

  const dailyIncome = Math.round((rawMonthlyIncome / 30) * 100) / 100;
  const cap20 = Math.round(dailyIncome * 0.2 * 100) / 100;
  const daySpent = Math.round(
    (state.expenses
      .filter((e) => e.date === cleanDate)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0) +
      (Number(extraExpense) || 0)) *
      100
  ) / 100;

  const pct = dailyIncome > 0 ? (daySpent / dailyIncome) * 100 : daySpent > 0 ? 100 : 0;
  const isOver20 = Boolean(hasIncome && daySpent > 0 && daySpent > cap20 + 0.005);
  const isNear20 = Boolean(hasIncome && !isOver20 && daySpent > 0 && cap20 > 0 && daySpent >= cap20 * 0.85);
  const left = Math.max(0, Math.round((cap20 - daySpent) * 100) / 100);
  const overBy = Math.max(0, Math.round((daySpent - cap20) * 100) / 100);

  return {
    date: cleanDate,
    rawMonthlyIncome,
    usingBaseline,
    hasIncome,
    dailyIncome,
    cap20,
    daySpent,
    pct,
    isOver20,
    isNear20,
    left,
    overBy,
  };
}

function computePaymentChannelStats(periodExpenses = state.expenses) {
  const map = {};
  CONFIG.PAYMENT_METHODS.forEach((method) => {
    map[method] = { method, shortLabel: getMethodShortLabel(method), spent: 0, allIn: 0, allOut: 0, balance: 0, count: 0 };
  });

  periodExpenses.forEach((e) => {
    const m = normalizePaymentMethod(e.paymentMethod, '');
    if (!m) return;
    if (!map[m]) {
      map[m] = { method: m, shortLabel: getMethodShortLabel(m), spent: 0, allIn: 0, allOut: 0, balance: 0, count: 0 };
    }
    map[m].spent += Number(e.amount) || 0;
    map[m].count += 1;
  });

  state.income.forEach((i) => {
    const m = normalizePaymentMethod(i.paymentMethod, '');
    if (!m) return;
    if (!map[m]) {
      map[m] = { method: m, shortLabel: getMethodShortLabel(m), spent: 0, allIn: 0, allOut: 0, balance: 0, count: 0 };
    }
    map[m].allIn += Number(i.amount) || 0;
  });

  state.expenses.forEach((e) => {
    const m = normalizePaymentMethod(e.paymentMethod, '');
    if (!m) return;
    if (!map[m]) {
      map[m] = { method: m, shortLabel: getMethodShortLabel(m), spent: 0, allIn: 0, allOut: 0, balance: 0, count: 0 };
    }
    map[m].allOut += Number(e.amount) || 0;
  });

  return Object.values(map).map((ch) => ({
    ...ch,
    spent: Math.round(ch.spent * 100) / 100,
    allIn: Math.round(ch.allIn * 100) / 100,
    allOut: Math.round(ch.allOut * 100) / 100,
    balance: Math.round((ch.allIn - ch.allOut) * 100) / 100,
  }));
}

function computePeriodStats() {
  const bounds = getTimeframeBounds(state.timeframe);
  const periodExpenses = sortNewestFirst(filterByDateBounds(state.expenses, bounds.start, bounds.end));
  const periodIncome = sortNewestFirst(filterByDateBounds(state.income, bounds.start, bounds.end));
  const periodSavings = sortNewestFirst(filterByDateBounds(state.savings, bounds.start, bounds.end));

  const totalSpent = Math.round(periodExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0) * 100) / 100;
  const rawIncome = Math.round(periodIncome.reduce((sum, i) => sum + (Number(i.amount) || 0), 0) * 100) / 100;

  let periodSavingsDeposits = 0;
  let periodSavingsWithdrawals = 0;
  periodSavings.forEach((s) => {
    const amt = Number(s.amount) || 0;
    if (s.savingsAction === 'withdraw') periodSavingsWithdrawals += amt;
    else periodSavingsDeposits += amt;
  });
  periodSavingsDeposits = Math.round(periodSavingsDeposits * 100) / 100;
  periodSavingsWithdrawals = Math.round(periodSavingsWithdrawals * 100) / 100;

  // Adding savings deducts from income; withdrawing savings adds back to income
  const totalIncome = Math.round((rawIncome - periodSavingsDeposits + periodSavingsWithdrawals) * 100) / 100;
  const net = Math.round((totalIncome - totalSpent) * 100) / 100;
  const dailyAvg = totalSpent / bounds.avgDivisor;

  // Daily 20% rule: Daily Income = Raw Monthly Income / 30, safe limit = 20% of Daily Income
  const today = getTodayStr();
  const focusDate = state.timeframe === 'date' ? getPickedDateMeta(state.pickedDate).date : today;
  const dailyCtx = computeDailyCapContext(focusDate);
  const isSingleDay = state.timeframe === 'daily' || state.timeframe === 'date';
  const isWeekly = state.timeframe === 'weekly';

  let spendCap20;
  if (isSingleDay) {
    spendCap20 = {
      active: true,
      mode: 'day',
      hasIncome: dailyCtx.hasIncome,
      dailyIncome: dailyCtx.dailyIncome,
      rawMonthlyIncome: dailyCtx.rawMonthlyIncome,
      usingBaseline: dailyCtx.usingBaseline,
      cap: dailyCtx.cap20,
      left: dailyCtx.left,
      overBy: dailyCtx.overBy,
      pct: dailyCtx.pct,
      isOver20: dailyCtx.isOver20,
      isNear20: dailyCtx.isNear20,
    };
  } else if (isWeekly) {
    const weekIncomeRef = Math.round(dailyCtx.dailyIncome * 7 * 100) / 100;
    const weekCap20 = Math.round(dailyCtx.cap20 * 7 * 100) / 100;
    const weekPct = weekIncomeRef > 0 ? (totalSpent / weekIncomeRef) * 100 : totalSpent > 0 ? 100 : 0;
    const isOver = Boolean(dailyCtx.hasIncome && totalSpent > 0 && totalSpent > weekCap20 + 0.005);
    const isNear = Boolean(dailyCtx.hasIncome && !isOver && totalSpent > 0 && weekCap20 > 0 && totalSpent >= weekCap20 * 0.85);
    spendCap20 = {
      active: true,
      mode: 'week',
      hasIncome: dailyCtx.hasIncome,
      dailyIncome: weekIncomeRef,
      rawMonthlyIncome: dailyCtx.rawMonthlyIncome,
      usingBaseline: dailyCtx.usingBaseline,
      cap: weekCap20,
      left: Math.max(0, Math.round((weekCap20 - totalSpent) * 100) / 100),
      overBy: Math.max(0, Math.round((totalSpent - weekCap20) * 100) / 100),
      pct: weekPct,
      isOver20: isOver,
      isNear20: isNear,
    };
  } else {
    spendCap20 = {
      active: false,
      mode: 'period',
      hasIncome: dailyCtx.hasIncome,
      dailyIncome: dailyCtx.dailyIncome,
      rawMonthlyIncome: dailyCtx.rawMonthlyIncome,
      usingBaseline: dailyCtx.usingBaseline,
      cap: 0,
      left: 0,
      overBy: 0,
      pct: totalIncome > 0 ? (totalSpent / totalIncome) * 100 : 0,
      isOver20: false,
      isNear20: false,
    };
  }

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

  const channels = computePaymentChannelStats(periodExpenses);

  return {
    bounds,
    periodExpenses,
    periodIncome,
    rawIncome,
    periodSavingsDeposits,
    periodSavingsWithdrawals,
    totalSpent,
    totalIncome,
    net,
    dailyAvg,
    categoriesRanked,
    channels,
    spendCap20,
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
  const monthSavingsList = state.savings.filter((s) => s.date.startsWith(monthPrefix));

  const extraAmt = Number(extraExpenseAmount) || 0;
  const monthSpent = monthExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) + extraAmt;
  const loggedIncome = monthIncomeList.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  let monthSavingsDeposits = 0;
  let monthSavingsWithdrawals = 0;
  monthSavingsList.forEach((s) => {
    const amt = Number(s.amount) || 0;
    if (s.savingsAction === 'withdraw') monthSavingsWithdrawals += amt;
    else monthSavingsDeposits += amt;
  });
  const monthNetSavings = Math.round((monthSavingsDeposits - monthSavingsWithdrawals) * 100) / 100;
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
      actualSavingsAmount: monthNetSavings,
      savingsBelow20: false,
      overAmount: 0,
      remainingBudget: 0,
      dailyCap: 0,
      safeDailyLeft: 0,
      exceeded: false,
      overallExceeded: false,
      overBuckets: [],
      buckets: allocs.map((a) => ({
        ...a,
        spent: a.kind === 'savings' ? monthNetSavings : byCatMonth[a.name.toLowerCase()] || 0,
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
  const actualSavingsAmount = monthNetSavings;
  const actualSavingsPct = (actualSavingsAmount / effectiveIncome) * 100;
  const savingsBelow20 = actualSavingsPct < 20 - 0.01;
  const remainingBudget = allowedExpense - monthSpent;
  const overAmount = Math.max(0, monthSpent - allowedExpense);
  const dailyCap = allowedExpense / daysInMonth;
  const safeDailyLeft = Math.max(0, remainingBudget / remainingDays);

  const buckets = allocs.map((a) => {
    const cap = effectiveIncome * ((Number(a.pct) || 0) / 100);
    if (a.kind === 'savings') {
      const savedRatioPct = actualSavingsPct;
      const underMin20 = Boolean(savingsBelow20);
      const underGoal = Boolean(!underMin20 && savedRatioPct < a.pct - 0.01);
      return {
        ...a,
        spent: actualSavingsAmount,
        cap,
        actualPct: savedRatioPct,
        over: underMin20,
        near: underGoal,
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
    savingsBelow20,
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

function applyTargetAlertTheme(targetStatus, dailyCtx = computeDailyCapContext()) {
  const isDailyRed = Boolean(dailyCtx && dailyCtx.isOver20);
  const isMonthlyRed = Boolean(targetStatus.exceeded);
  const isRed = isDailyRed || isMonthlyRed;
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

  const headerPill = $('#headerAlertPill');
  if (headerPill) {
    headerPill.classList.toggle('hidden', !isRed);
    headerPill.textContent = isDailyRed ? 'OVER 20%' : 'OVER CAP';
  }

  const banner = $('#targetAlertBanner');
  if (isRed) {
    banner.classList.remove('hidden');
    if (isDailyRed) {
      $('#targetAlertTitle').textContent = `DAILY 20% CAP EXCEEDED (${dailyCtx.pct.toFixed(1)}% OF DAILY INCOME)`;
      $('#targetAlertDesc').textContent = `Spent ${formatBDT(dailyCtx.daySpent)} vs 20% cap ${formatBDT(dailyCtx.cap20)} (Daily income ${formatBDT(dailyCtx.dailyIncome)})`;
    } else if (targetStatus.overallExceeded) {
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
    savingsBelow20,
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

  const floorEl = $('#monthlySavingsFloor');
  const floorFill = $('#monthlySavingsFloorFill');
  const floorBadge = $('#monthlySavingsFloorBadge');
  const floorMeta = $('#monthlySavingsFloorMeta');
  if (floorEl && floorFill && floorBadge && floorMeta) {
    floorEl.classList.remove('below-min');
    floorFill.classList.remove('ok', 'warn', 'exceeded');
    floorBadge.classList.remove('exceeded');
    if (!hasIncome) {
      floorFill.style.width = '0%';
      floorBadge.textContent = 'MIN 20%';
      floorMeta.textContent = actualSavingsAmount > 0 ? `${formatBDT(actualSavingsAmount)} saved` : '0% / 20% min';
    } else if (savingsBelow20) {
      floorEl.classList.add('below-min');
      floorFill.classList.add('exceeded');
      floorFill.style.width = `${Math.max(8, Math.min(100, actualSavingsPct))}%`;
      floorBadge.textContent = 'BELOW 20%';
      floorMeta.textContent = `${Math.max(0, actualSavingsPct).toFixed(1)}% (${formatBDT(actualSavingsAmount)}) · Need 20%`;
    } else {
      floorFill.classList.add('ok');
      floorFill.style.width = `${Math.min(100, Math.max(0, actualSavingsPct))}%`;
      floorBadge.textContent = '20%+ MET';
      floorMeta.textContent = `${actualSavingsPct.toFixed(1)}% (${formatBDT(actualSavingsAmount)})`;
    }
  }

  if (!enabled) {
    badge.classList.add('neutral');
    badge.textContent = 'PAUSED';
    fill.style.width = '0%';
    $('#targetSpentPct').textContent = '—';
    $('#targetSpentAmt').textContent = formatBDT(monthSpent);
    $('#targetLimitPct').textContent = `${limitPct}%`;
    $('#targetLimitAmt').textContent = hasIncome ? formatBDT(allowedExpense) : 'No income';
    $('#targetSavingsPct').textContent = hasIncome ? `${Math.max(-999, actualSavingsPct).toFixed(1)}%` : `${savingsGoalPct}%`;
    $('#targetSavingsAmt').textContent = formatBDT(actualSavingsAmount);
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
    $('#targetSavingsAmt').textContent = actualSavingsAmount !== 0 ? formatBDT(actualSavingsAmount) : '—';
    $('#targetDailyPace').innerHTML = `<span>Log monthly income or tap <strong>${limitPct} / ${savingsGoalPct}%</strong> to set a baseline.</span>`;
    allocListEl.innerHTML = buckets
      .map((b) => {
        const isSav = b.kind === 'savings';
        return `
          <div class="target-alloc-row">
            <div class="target-alloc-top">
              <span class="target-alloc-name">${escapeHtml(b.name)} <span class="target-alloc-kind ${isSav ? 'savings' : ''}">${isSav ? 'Save' : 'Cap'} ${b.pct}%</span></span>
              <span class="target-alloc-meta">${isSav ? formatBDT(b.spent) : formatBDT(b.spent)}</span>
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
      const rawFillRatio = b.pct > 0 ? Math.min(100, Math.max(0, (b.actualPct / b.pct) * 100)) : 0;
      const fillRatio = isSav && b.over ? Math.max(8, rawFillRatio) : rawFillRatio;
      const stateClass = isSav
        ? b.over
          ? 'exceeded'
          : b.near
          ? 'warn'
          : 'ok'
        : b.over
        ? 'exceeded'
        : b.near
        ? 'warn'
        : 'ok';
      const kindTag = isSav
        ? b.over
          ? '<20% MIN'
          : 'Save'
        : b.over
        ? 'OVER'
        : 'Exp';
      const statusLabel = isSav
        ? `${Math.max(0, b.actualPct).toFixed(1)}% / ${b.pct}% · ${formatBDT(b.spent)}`
        : `${b.actualPct.toFixed(1)}% / ${b.pct}% · ${formatBDT(b.spent)} / ${formatBDT(b.cap)}`;

      return `
        <div class="target-alloc-row ${b.over ? 'over' : ''}">
          <div class="target-alloc-top">
            <span class="target-alloc-name">
              ${escapeHtml(b.name)}
              <span class="target-alloc-kind ${isSav ? 'savings' : ''}">${kindTag}</span>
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
  const list = mode === 'income' ? state.income : mode === 'savings' ? state.savings : state.expenses;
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
        : mode === 'income'
        ? tx.source === categoryOrSource
          ? 2.2
          : 0
        : tx.savingsAction === state.entrySavingsAction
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

  const fallbacks =
    mode === 'income'
      ? CONFIG.FALLBACK_INCOME_AMOUNTS
      : mode === 'savings'
      ? CONFIG.FALLBACK_SAVINGS_AMOUNTS
      : CONFIG.FALLBACK_EXPENSE_AMOUNTS;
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

function getParsedAmountValue() {
  const raw = String($('#amountInput').value || '').trim();
  if (!raw) return 0;
  return evaluateMathExpression(raw) || 0;
}

function updateAmountBoxControls() {
  const raw = String($('#amountInput').value || '').trim();
  const hasVal = raw.length > 0;
  $('#clearAmountBtn').classList.toggle('hidden', !hasVal);

  const chip = $('#calcPreviewChip');
  if (chip) {
    if (hasVal && hasMathOperator(raw)) {
      const evaluated = evaluateMathExpression(raw);
      if (evaluated && evaluated > 0) {
        chip.textContent = `= ${formatBDT(evaluated)}`;
        chip.classList.remove('hidden');
      } else {
        chip.textContent = '...';
        chip.classList.remove('hidden');
      }
    } else {
      chip.classList.add('hidden');
    }
  }
}

function insertCalcOperator(op) {
  const input = $('#amountInput');
  if (!input) return;
  let val = String(input.value || '').trim();
  if (!val) return;
  if (/[+\-*/×÷]$/.test(val)) {
    val = val.slice(0, -1) + op;
  } else {
    val += op;
  }
  input.value = val;
  updateAmountBoxControls();
  renderEntryTargetImpact();
  input.focus();
}

function applyCalcEvaluation() {
  const input = $('#amountInput');
  if (!input) return;
  const val = String(input.value || '').trim();
  if (!val) return;
  const evaluated = evaluateMathExpression(val);
  if (evaluated && evaluated > 0) {
    input.value = String(evaluated);
    haptic('tap');
    updateAmountBoxControls();
    renderEntrySuggestions();
    renderEntryTargetImpact();
  } else {
    haptic('warn');
    showToast('Finish the math expression (e.g. 120+85)');
  }
}

function renderEntrySavingsImpact() {
  const pill = $('#entrySavingsImpact');
  const hint = $('#savingsAvailableHint');
  if (!pill) return;

  const { balance, totalAvailableIncome } = getSavingsSummary();
  const editSavOffset =
    state.editingTx && state.editingTx.type === 'savings'
      ? state.editingTx.savingsAction === 'withdraw'
        ? Number(state.editingTx.originalAmount || 0)
        : -Number(state.editingTx.originalAmount || 0)
      : 0;
  const effectiveVault = Math.max(0, Math.round((balance + editSavOffset) * 100) / 100);
  if (hint) hint.textContent = `Vault: ${formatBDT(effectiveVault)}`;

  if (state.entryMode !== 'savings') {
    pill.classList.add('hidden');
    return;
  }

  const typedAmt = getParsedAmountValue();
  if (typedAmt <= 0) {
    pill.classList.add('hidden');
    return;
  }

  pill.classList.remove('hidden', 'ok', 'warn', 'exceeded');
  if (state.entrySavingsAction === 'withdraw') {
    const afterVault = Math.round((effectiveVault - typedAmt) * 100) / 100;
    if (afterVault < 0) {
      pill.classList.add('exceeded');
      pill.textContent = `⚠ Exceeds Savings Vault (${formatBDT(effectiveVault)} available)`;
    } else {
      pill.classList.add('warn');
      pill.textContent = `Adds +${formatBDT(typedAmt)} to Income · Vault left: ${formatBDT(afterVault)}`;
    }
  } else {
    const afterVault = Math.round((effectiveVault + typedAmt) * 100) / 100;
    const afterIncome = Math.round((totalAvailableIncome - typedAmt) * 100) / 100;
    pill.classList.add('ok');
    pill.textContent = `Deducts ${formatBDT(typedAmt)} from Income (${formatBDT(afterIncome)} left) · Vault: ${formatBDT(afterVault)}`;
  }
}

function renderEntryTargetImpact() {
  renderEntrySavingsImpact();
  const pill = $('#entryTargetImpact');
  if (state.entryMode !== 'expense') {
    pill.classList.add('hidden');
    return;
  }

  const typedAmt = getParsedAmountValue();
  const editOffset =
    state.editingTx && state.editingTx.type === 'expense'
      ? -Number(state.editingTx.originalAmount || 0)
      : 0;

  const entryDate = ($('#dateInput') && $('#dateInput').value) || getTodayStr();
  const dailyPreview = computeDailyCapContext(entryDate, typedAmt + editOffset);
  const monthlyPreview = state.target.enabled
    ? computeMonthlyTargetStatus(typedAmt + editOffset, state.selectedCategory)
    : null;

  if (!dailyPreview.hasIncome && (!monthlyPreview || !monthlyPreview.hasIncome)) {
    pill.classList.add('hidden');
    return;
  }

  pill.classList.remove('hidden', 'ok', 'warn', 'exceeded');
  if (dailyPreview.hasIncome) {
    if (dailyPreview.isOver20) {
      pill.classList.add('exceeded');
      pill.textContent = `⚠ Red Alert: ${dailyPreview.pct.toFixed(1)}% of daily income (${formatBDT(dailyPreview.overBy)} over 20% cap)`;
      return;
    }
    if (dailyPreview.isNear20) {
      pill.classList.add('warn');
      pill.textContent = `Caution: ${dailyPreview.pct.toFixed(1)}% of daily income (${formatBDT(dailyPreview.left)} left in 20% cap)`;
      return;
    }
    if (monthlyPreview && monthlyPreview.exceeded) {
      pill.classList.add('exceeded');
      const overB = monthlyPreview.overBuckets[0];
      pill.textContent = monthlyPreview.overallExceeded
        ? `⚠ Daily OK (${dailyPreview.pct.toFixed(1)}%) · Monthly ${monthlyPreview.limitPct}% cap crossed`
        : `⚠ Daily OK (${dailyPreview.pct.toFixed(1)}%) · ${overB.name} cap crossed`;
      return;
    }
    pill.classList.add('ok');
    pill.textContent = `OK: ${dailyPreview.pct.toFixed(1)}% of ${formatBDT(dailyPreview.dailyIncome)} daily income (${formatBDT(dailyPreview.left)} left)`;
    return;
  }

  if (monthlyPreview && monthlyPreview.hasIncome) {
    if (monthlyPreview.exceeded) {
      pill.classList.add('exceeded');
      pill.textContent = `⚠ Crosses ${monthlyPreview.limitPct}% monthly target (${monthlyPreview.actualExpensePct.toFixed(1)}% spent)`;
    } else if (monthlyPreview.nearLimit) {
      pill.classList.add('warn');
      pill.textContent = `Near ${monthlyPreview.limitPct}% cap (${formatBDT(monthlyPreview.remainingBudget)} left)`;
    } else {
      pill.classList.add('ok');
      pill.textContent = `Within ${monthlyPreview.limitPct}% limit (${formatBDT(monthlyPreview.remainingBudget)} left)`;
    }
  }
}

/* --------------------------------------------------------------------------
   Gamified Streak Arena, Wallets, Dashboard KPIs & Charts
   -------------------------------------------------------------------------- */

const ARENA_RANKS = [
  { minXp: 0, level: 1, title: 'Coin Rookie' },
  { minXp: 150, level: 2, title: 'Taka Scout' },
  { minXp: 350, level: 3, title: 'Budget Tactician' },
  { minXp: 650, level: 4, title: '20% Guardian' },
  { minXp: 1050, level: 5, title: 'Vault Master' },
  { minXp: 1600, level: 6, title: 'Hishab Legend' },
];

function computeGamificationState() {
  const today = getTodayStr();
  const monthPrefix = today.slice(0, 7);
  const dayOfMonth = Math.max(1, Number(today.slice(8, 10)) || 1);

  const dailySpendMap = {};
  const loggedDays = new Set();
  const usedMethods = new Set();
  state.expenses.forEach((e) => {
    const d = normalizeDateStr(e.date);
    dailySpendMap[d] = (dailySpendMap[d] || 0) + (Number(e.amount) || 0);
    loggedDays.add(d);
    if (e.paymentMethod) usedMethods.add(e.paymentMethod);
  });
  state.income.forEach((i) => {
    loggedDays.add(normalizeDateStr(i.date));
    if (i.paymentMethod) usedMethods.add(i.paymentMethod);
  });

  const allDates = [...state.expenses, ...state.income]
    .map((tx) => normalizeDateStr(tx.date))
    .filter((d) => d <= today)
    .sort();
  const earliestDate = allDates.length > 0 ? allDates[0] : today;
  const windowFloor = shiftDateStr(today, -59);
  const startDate = earliestDate < windowFloor ? windowFloor : earliestDate;

  let currentStreak = 0;
  let bestStreak = 0;
  let shields = 0;
  let greenRunSinceShield = 0;
  let xp = 0;
  let zeroSpendDays = 0;
  const dayStatusMap = {};

  if (allDates.length > 0) {
    const totalDays = diffDaysInclusive(startDate, today);
    for (let i = 0; i < totalDays; i++) {
      const d = shiftDateStr(startDate, i);
      const mPrefix = d.slice(0, 7);
      const { rawMonthlyIncome, hasIncome } = getMonthlyRawIncome(mPrefix, true);
      const cap20 = (rawMonthlyIncome / 30) * 0.2;
      const spent = Math.round((dailySpendMap[d] || 0) * 100) / 100;

      if (!hasIncome) {
        dayStatusMap[d] = 'idle';
        continue;
      }

      if (spent <= cap20 + 0.005) {
        currentStreak += 1;
        greenRunSinceShield += 1;
        if (currentStreak > bestStreak) bestStreak = currentStreak;
        if (greenRunSinceShield >= 5 && shields < 2) {
          shields += 1;
          greenRunSinceShield = 0;
        }
        if (spent === 0) {
          dayStatusMap[d] = 'zero';
          zeroSpendDays += 1;
          xp += 35;
        } else {
          dayStatusMap[d] = 'ok';
          xp += 20;
        }
        if (currentStreak > 0 && currentStreak % 5 === 0) xp += 50;
      } else if (shields > 0) {
        shields -= 1;
        greenRunSinceShield = 0;
        dayStatusMap[d] = 'shielded';
      } else {
        currentStreak = 0;
        greenRunSinceShield = 0;
        dayStatusMap[d] = 'over';
      }
    }
  }

  xp += loggedDays.size * 10;
  const targetStatus = computeMonthlyTargetStatus();
  if (targetStatus.hasIncome && !targetStatus.savingsBelow20) xp += 100;
  if (usedMethods.size >= 3) xp += 25;

  let rank = ARENA_RANKS[0];
  let nextRank = ARENA_RANKS[1];
  for (let i = 0; i < ARENA_RANKS.length; i++) {
    if (xp >= ARENA_RANKS[i].minXp) {
      rank = ARENA_RANKS[i];
      nextRank = ARENA_RANKS[i + 1] || null;
    }
  }
  const rankSpan = nextRank ? Math.max(1, nextRank.minXp - rank.minXp) : 1;
  const rankProgressPct = nextRank ? Math.min(100, Math.round(((xp - rank.minXp) / rankSpan) * 100)) : 100;

  const { rawMonthlyIncome, hasIncome: hasMonthIncome } = getMonthlyRawIncome(monthPrefix, true);
  const dailyCap20 = (rawMonthlyIncome / 30) * 0.2;
  const monthSpent = state.expenses
    .filter((e) => e.date.startsWith(monthPrefix))
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const carryover = hasMonthIncome ? Math.round((dailyCap20 * dayOfMonth - monthSpent) * 100) / 100 : 0;

  const weekDays = [];
  for (let offset = -6; offset <= 0; offset++) {
    const d = shiftDateStr(today, offset);
    const [yy, mm, dd] = d.split('-').map(Number);
    const dt = new Date(yy, mm - 1, dd);
    const dayLetter = dt.toLocaleDateString('en-US', { weekday: 'narrow' });
    weekDays.push({
      date: d,
      label: offset === 0 ? 'Now' : dayLetter,
      status: dayStatusMap[d] || 'idle',
      isToday: offset === 0,
    });
  }

  const todayCtx = computeDailyCapContext(today);
  const txTodayCount =
    state.expenses.filter((e) => e.date === today).length +
    state.income.filter((i) => i.date === today).length;

  const quests = [
    {
      title: 'Stay Under 20% Today',
      reward: '+25 XP',
      done: todayCtx.hasIncome && !todayCtx.isOver20,
      progressText: todayCtx.hasIncome
        ? `${todayCtx.pct.toFixed(1)}% / 20%`
        : 'Log monthly income first',
      pct: todayCtx.hasIncome ? Math.min(100, Math.round((todayCtx.daySpent / Math.max(1, todayCtx.cap20)) * 100)) : 0,
      over: todayCtx.isOver20,
    },
    {
      title: "Log Today's Hishab",
      reward: '+15 XP',
      done: txTodayCount > 0,
      progressText: txTodayCount > 0 ? `${txTodayCount} logged today` : '0 logged today',
      pct: txTodayCount > 0 ? 100 : 0,
      over: false,
    },
    {
      title: '3-Day Green Streak',
      reward: '+50 XP',
      done: currentStreak >= 3,
      progressText: `${Math.min(3, currentStreak)} / 3 days`,
      pct: Math.min(100, Math.round((currentStreak / 3) * 100)),
      over: false,
    },
    {
      title: 'Save 20%+ This Month',
      reward: '+100 XP',
      done: targetStatus.hasIncome && !targetStatus.savingsBelow20,
      progressText: targetStatus.hasIncome
        ? `${Math.max(0, targetStatus.actualSavingsPct).toFixed(1)}% / 20%`
        : '0% / 20%',
      pct: targetStatus.hasIncome ? Math.min(100, Math.max(0, Math.round((targetStatus.actualSavingsPct / 20) * 100))) : 0,
      over: false,
    },
  ];

  const badges = [
    { id: 'first', icon: '✦', name: 'First Step', desc: 'Log your first entry', unlocked: allDates.length > 0 },
    { id: 'streak3', icon: '🔥', name: '3-Day Flame', desc: '3 days under 20%', unlocked: bestStreak >= 3 },
    { id: 'streak7', icon: '⚡', name: '7-Day Iron', desc: '7 days under 20%', unlocked: bestStreak >= 7 },
    { id: 'zero', icon: '★', name: 'Zero-Spend', desc: '৳0 spent day', unlocked: zeroSpendDays >= 1 },
    { id: 'channels', icon: '◈', name: 'Channel Pro', desc: 'Use 3+ payment ways', unlocked: usedMethods.size >= 3 },
    { id: 'saver20', icon: '🛡', name: '20% Saver', desc: 'Save 20%+ this month', unlocked: targetStatus.hasIncome && !targetStatus.savingsBelow20 },
  ];

  return {
    currentStreak,
    bestStreak,
    shields,
    xp,
    rank,
    nextRank,
    rankProgressPct,
    hasMonthIncome,
    carryover,
    weekDays,
    quests,
    badges,
    todayCtx,
  };
}

function renderStreakCard(gamification, mot) {
  const card = $('#dashStreakCard');
  if (!card) return;
  card.classList.remove('ok', 'warn', 'danger', 'neutral');
  card.classList.add(mot.tone);

  $('#streakFlameBadge').textContent = gamification.todayCtx.isOver20 ? '⚠' : gamification.currentStreak > 0 ? '🔥' : '✦';
  $('#streakCountTitle').textContent = `${gamification.currentStreak} Day Streak`;
  $('#streakShieldPill').textContent = `🛡 ${gamification.shields}`;
  $('#streakRankLine').textContent = `Lv. ${gamification.rank.level} · ${gamification.rank.title} · ${gamification.xp} XP`;
  $('#motivationBadge').textContent = mot.badge;
  $('#streakXpFill').style.width = `${gamification.rankProgressPct}%`;

  const carryoverEl = $('#streakCarryoverText');
  carryoverEl.classList.remove('positive', 'negative');
  if (!gamification.hasMonthIncome) {
    carryoverEl.textContent = 'Carryover: Set income';
  } else if (gamification.carryover >= 0) {
    carryoverEl.classList.add('positive');
    carryoverEl.textContent = `Carryover: +${formatBDT(gamification.carryover)}`;
  } else {
    carryoverEl.classList.add('negative');
    carryoverEl.textContent = `Pace: −${formatBDT(Math.abs(gamification.carryover))}`;
  }
  $('#motivationLine').textContent = `${mot.line} · Quests ›`;

  const strip = $('#streakWeekStrip');
  if (strip) {
    strip.innerHTML = gamification.weekDays
      .map((day) => {
        const icon =
          day.status === 'zero'
            ? '★'
            : day.status === 'ok'
            ? '✓'
            : day.status === 'shielded'
            ? '🛡'
            : day.status === 'over'
            ? '!'
            : '·';
        return `
          <div class="streak-day-node ${day.status} ${day.isToday ? 'today' : ''}" title="${escapeHtml(day.date)}">
            <span class="streak-day-icon">${icon}</span>
            <span class="streak-day-lbl">${escapeHtml(day.label)}</span>
          </div>
        `;
      })
      .join('');
  }
}

function renderArenaModal() {
  const g = computeGamificationState();
  $('#arenaLevelLabel').textContent = `LEVEL ${g.rank.level}`;
  $('#arenaRankTitle').textContent = g.rank.title;
  $('#arenaXpPill').textContent = `${g.xp} XP`;
  $('#arenaXpFill').style.width = `${g.rankProgressPct}%`;
  $('#arenaNextRankHint').textContent = g.nextRank
    ? `${Math.max(0, g.nextRank.minXp - g.xp)} XP to ${g.nextRank.title}`
    : 'Max Rank Achieved!';

  $('#arenaCurrentStreak').textContent = `${g.currentStreak}d`;
  $('#arenaBestStreak').textContent = `${g.bestStreak}d`;
  $('#arenaShields').textContent = `🛡 ${g.shields}`;

  const coVal = $('#arenaCarryoverVal');
  coVal.classList.remove('surplus', 'deficit');
  if (!g.hasMonthIncome) {
    coVal.textContent = '৳0';
    $('#arenaCarryoverDesc').textContent = 'Log monthly income to start banking daily 20% allowance';
  } else {
    coVal.textContent = formatBDT(g.carryover, { signed: true });
    coVal.classList.add(g.carryover >= 0 ? 'surplus' : 'deficit');
    $('#arenaCarryoverDesc').textContent =
      g.carryover >= 0
        ? 'You kept this much daily 20% budget unspent so far this month'
        : 'Total spend exceeded accumulated daily 20% allowances this month';
  }

  $('#arenaQuestsList').innerHTML = g.quests
    .map(
      (q) => `
      <div class="arena-quest-item ${q.done ? 'done' : q.over ? 'over' : ''}">
        <div class="arena-quest-top">
          <span class="arena-quest-title">${q.done ? '✓ ' : ''}${escapeHtml(q.title)}</span>
          <span class="arena-quest-reward">${escapeHtml(q.reward)}</span>
        </div>
        <div class="arena-quest-bar">
          <div class="arena-quest-fill ${q.done ? 'ok' : q.over ? 'exceeded' : ''}" style="width:${q.pct}%"></div>
        </div>
        <span class="muted-tiny">${escapeHtml(q.progressText)}</span>
      </div>
    `
    )
    .join('');

  $('#arenaBadgesGrid').innerHTML = g.badges
    .map(
      (b) => `
      <div class="arena-badge-card ${b.unlocked ? 'unlocked' : 'locked'}">
        <span class="arena-badge-icon">${b.icon}</span>
        <strong class="arena-badge-name">${escapeHtml(b.name)}</strong>
        <span class="arena-badge-desc">${escapeHtml(b.desc)}</span>
      </div>
    `
    )
    .join('');
}

function openArenaModal() {
  renderArenaModal();
  openModal($('#arenaModal'));
}

function closeArenaModal() {
  closeModal($('#arenaModal'));
}

function renderWalletsCard(stats) {
  const grid = $('#dashWalletsGrid');
  if (!grid) return;

  const isBalance = state.walletMode === 'balance';
  $$('[data-wallet-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.walletMode === state.walletMode);
  });
  $('#walletsSubtitle').textContent = isBalance
    ? 'All-time In − Out · Tap to filter'
    : `${stats.bounds.label.toLowerCase()} spend · Tap to filter`;

  grid.innerHTML = stats.channels
    .map((ch) => {
      const val = isBalance ? ch.balance : ch.spent;
      const valText = isBalance && val !== 0 ? formatBDT(val, { signed: true }) : formatBDT(val);
      const toneClass = isBalance
        ? val > 0
          ? 'positive'
          : val < 0
          ? 'negative'
          : ''
        : val > 0
        ? 'spent'
        : '';
      return `
        <button type="button" class="wallet-tile" data-wallet-method="${escapeHtml(ch.method)}">
          <span class="wallet-tile-name">${escapeHtml(ch.shortLabel)}</span>
          <strong class="wallet-tile-amt ${toneClass}">${valText}</strong>
        </button>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-wallet-method]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.historyMethodFilter = btn.dataset.walletMethod;
      state.historyScope = isBalance ? 'all' : state.timeframe;
      state.historyTypeFilter = isBalance ? 'all' : 'expense';
      $$('[data-type-filter]').forEach((b) => b.classList.toggle('active', b.dataset.typeFilter === state.historyTypeFilter));
      renderHistory();
      switchView('history');
    });
  });
}

function renderPaymentBreakdownCard(stats) {
  const listEl = $('#paymentBreakdownList');
  const emptyEl = $('#paymentBreakdownEmpty');
  const topBadge = $('#paymentTopBadge');
  if (!listEl || !emptyEl) return;

  const activeChannels = stats.channels
    .filter((ch) => ch.spent > 0 || ch.allIn > 0)
    .sort((a, b) => b.spent - a.spent);

  if (activeChannels.length === 0) {
    listEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    if (topBadge) topBadge.textContent = '—';
    return;
  }

  emptyEl.classList.add('hidden');
  const totalPeriodSpent = Math.max(
    1,
    activeChannels.reduce((s, c) => s + c.spent, 0)
  );
  const top = activeChannels[0];
  if (topBadge) {
    topBadge.textContent = top.spent > 0 ? `Top: ${top.shortLabel}` : 'Active';
  }

  const palette = getChartPalette();
  listEl.innerHTML = activeChannels
    .map((ch, idx) => {
      const pct = stats.totalSpent > 0 ? (ch.spent / totalPeriodSpent) * 100 : 0;
      const color = palette[idx % palette.length];
      return `
        <li class="breakdown-item">
          <div class="breakdown-row">
            <span class="breakdown-name">
              <span class="swatch" style="background:${color}"></span>
              ${escapeHtml(ch.method)}
            </span>
            <span class="breakdown-meta">
              ${formatBDT(ch.spent)}
              <span>${pct.toFixed(0)}% · Bal ${formatBDT(ch.balance, { signed: ch.balance !== 0 })}</span>
            </span>
          </div>
          <div class="breakdown-bar-track">
            <div class="breakdown-bar-fill" style="width:${Math.max(3, pct)}%;background:${color}"></div>
          </div>
        </li>
      `;
    })
    .join('');
}

function computeMotivation(stats, targetStatus) {
  const { totalIncome, totalSpent, net, spendCap20 } = stats;

  if (state.timeframe === 'daily') {
    if (!spendCap20.hasIncome && totalSpent === 0) {
      return { tag: "TODAY'S FOCUS", line: 'Log monthly income to start', badge: 'READY', tone: 'neutral' };
    }
    if (!spendCap20.hasIncome && totalSpent > 0) {
      return { tag: "TODAY'S FOCUS", line: 'Add monthly income for 20% limit', badge: 'NO INCOME', tone: 'warn' };
    }
    if (totalSpent === 0) {
      return { tag: "TODAY'S FOCUS", line: 'Zero spent today · Bonus XP', badge: 'PERFECT', tone: 'ok' };
    }
    if (spendCap20.isOver20) {
      return { tag: "TODAY'S FOCUS", line: 'Crossed 20% daily limit', badge: 'OVER 20%', tone: 'danger' };
    }
    if (spendCap20.isNear20) {
      return { tag: "TODAY'S FOCUS", line: 'Near 20% daily cap · Slow down', badge: 'CAREFUL', tone: 'warn' };
    }
    return { tag: "TODAY'S FOCUS", line: 'Under 20% cap · Streak safe', badge: 'OK', tone: 'ok' };
  }

  if (state.timeframe === 'date') {
    if (!spendCap20.hasIncome) {
      return { tag: 'DAY RECAP', line: totalSpent > 0 ? `Spent ${formatBDT(totalSpent)}` : 'Quiet day', badge: 'QUIET', tone: 'neutral' };
    }
    if (totalSpent === 0) return { tag: 'DAY RECAP', line: 'Zero-spend day achieved', badge: 'PERFECT', tone: 'ok' };
    if (spendCap20.isOver20) return { tag: 'DAY RECAP', line: 'Exceeded 20% daily cap', badge: 'OVER 20%', tone: 'danger' };
    return { tag: 'DAY RECAP', line: 'Stayed within 20% cap', badge: 'OK', tone: 'ok' };
  }

  if (state.timeframe === 'weekly') {
    if (spendCap20.isOver20) return { tag: 'WEEKLY FOCUS', line: 'Weekly 20% pace exceeded', badge: 'OVER 20%', tone: 'danger' };
    if (spendCap20.isNear20) return { tag: 'WEEKLY FOCUS', line: 'Near weekly 20% cap', badge: 'CAREFUL', tone: 'warn' };
    return { tag: 'WEEKLY FOCUS', line: 'Weekly spending under control', badge: 'ON TRACK', tone: 'ok' };
  }

  if (state.timeframe === 'monthly') {
    if (!targetStatus.hasIncome) return { tag: 'MONTHLY FOCUS', line: 'Log monthly income to track', badge: 'READY', tone: 'neutral' };
    if (targetStatus.overallExceeded) return { tag: 'MONTHLY FOCUS', line: 'Monthly cap exceeded', badge: 'OVER CAP', tone: 'danger' };
    if (targetStatus.savingsBelow20) return { tag: 'MONTHLY FOCUS', line: 'Save 20%+ to stay green', badge: 'LOW SAVE', tone: 'danger' };
    return { tag: 'MONTHLY FOCUS', line: 'Monthly target on track', badge: 'ON TRACK', tone: 'ok' };
  }

  if (totalIncome === 0 && totalSpent === 0) {
    return { tag: 'ALL-TIME', line: 'Every taka builds freedom', badge: 'START', tone: 'neutral' };
  }
  if (net < 0) return { tag: 'ALL-TIME', line: 'Spend less to rebuild surplus', badge: 'DEFICIT', tone: 'danger' };
  return { tag: 'ALL-TIME', line: 'Consistent habits build wealth', badge: 'GROWING', tone: 'ok' };
}

function renderDashboard() {
  ensureDefaultDateRanges();
  const showTf = state.activeView !== 'history' && state.activeView !== 'savings';
  syncRangePanelUI(
    '#timeframeRangePanel',
    '#tfRangeStart',
    '#tfRangeEnd',
    '#tfRangePresets',
    'data-tf-preset',
    showTf && state.timeframe === 'range',
    state.rangeStart,
    state.rangeEnd
  );
  syncDayPanelUI(
    '#timeframeDayPanel',
    '#tfDayInput',
    '#tfDayLabel',
    '#tfDayNextBtn',
    '#tfDayTodayBtn',
    showTf && state.timeframe === 'date',
    state.pickedDate
  );

  const stats = computePeriodStats();
  const targetStatus = computeMonthlyTargetStatus();
  const todayCapCtx = computeDailyCapContext(getTodayStr());
  applyTargetAlertTheme(targetStatus, todayCapCtx);
  renderTargetTrackerCard(targetStatus);

  const { bounds, totalIncome, totalSpent, net, dailyAvg, periodExpenses, periodIncome, spendCap20 } = stats;
  const isSingleDay = state.timeframe === 'daily' || state.timeframe === 'date';
  const isOver20Card = Boolean(spendCap20.active && spendCap20.isOver20);

  $('#periodDateRange').textContent = bounds.rangeText;

  const heroCard = $('#heroCard');
  heroCard.classList.toggle('spend-over-20', isOver20Card);

  const hasActivity = totalIncome !== 0 || totalSpent > 0;
  const isSurplus = net >= 0;

  const heroAmtEl = $('#heroNetBalance');
  heroAmtEl.classList.remove('surplus', 'deficit');
  const badge = $('#statusBadge');
  badge.classList.remove('surplus', 'deficit', 'neutral');

  let ratioPct = 0;
  if (isSingleDay) {
    $('#periodLabel').textContent = `${bounds.label} · SPENT`;
    heroAmtEl.textContent = formatBDT(totalSpent);
    $('#heroMetricLeftLabel').textContent = spendCap20.usingBaseline ? 'DAILY INCOME (BASE ÷30)' : 'DAILY INCOME (÷30)';
    $('#heroMetricRightLabel').textContent = '20% DAILY CAP';
    $('#heroQuickIncome').textContent = formatBDT(spendCap20.dailyIncome);
    $('#heroQuickSpent').textContent = formatBDT(spendCap20.cap);

    if (isOver20Card) {
      heroAmtEl.classList.add('deficit');
      badge.classList.add('deficit');
      $('#statusSign').textContent = '!';
      $('#statusLabel').textContent = `OVER 20% (${spendCap20.pct.toFixed(0)}%)`;
    } else if (!spendCap20.hasIncome) {
      badge.classList.add('neutral');
      $('#statusSign').textContent = '';
      $('#statusLabel').textContent = 'SET INCOME';
    } else {
      heroAmtEl.classList.add('surplus');
      badge.classList.add('surplus');
      $('#statusSign').textContent = '✓';
      $('#statusLabel').textContent = `OK · ${spendCap20.pct.toFixed(1)}%`;
    }

    ratioPct = spendCap20.hasIncome ? Math.min(100, Math.round(spendCap20.pct)) : totalSpent > 0 ? 100 : 0;
    if (!spendCap20.hasIncome) {
      $('#spendRatioText').textContent =
        totalSpent > 0
          ? `Spent ${formatBDT(totalSpent)} · Log monthly income for 20% limit`
          : 'Log monthly income to unlock daily 20% tracking';
    } else if (isOver20Card) {
      $('#spendRatioText').textContent = `Over 20% cap by ${formatBDT(spendCap20.overBy)} (${spendCap20.pct.toFixed(1)}% of ${formatBDT(spendCap20.dailyIncome)})`;
    } else {
      $('#spendRatioText').textContent = `${formatBDT(spendCap20.left)} left today · Max ${formatBDT(spendCap20.cap)} (20%)`;
    }
  } else {
    $('#periodLabel').textContent = `${bounds.label} · NET BALANCE`;
    heroAmtEl.textContent = hasActivity ? formatBDT(net, { signed: true }) : formatBDT(0);
    $('#heroMetricLeftLabel').textContent = 'INCOME (+)';
    $('#heroMetricRightLabel').textContent = 'SPENT (−)';
    $('#heroQuickIncome').textContent = formatBDT(totalIncome, { signed: true });
    $('#heroQuickSpent').textContent = `−${formatBDT(totalSpent)}`;

    if (isOver20Card) {
      heroAmtEl.classList.add('deficit');
      badge.classList.add('deficit');
      $('#statusSign').textContent = '!';
      $('#statusLabel').textContent = 'OVER 20%';
    } else if (!hasActivity) {
      badge.classList.add('neutral');
      $('#statusSign').textContent = '';
      $('#statusLabel').textContent = 'EVEN';
    } else if (isSurplus) {
      heroAmtEl.classList.add('surplus');
      badge.classList.add('surplus');
      $('#statusSign').textContent = '+';
      $('#statusLabel').textContent = 'PLUS';
    } else {
      heroAmtEl.classList.add('deficit');
      badge.classList.add('deficit');
      $('#statusSign').textContent = '−';
      $('#statusLabel').textContent = 'MINUS';
    }

    if (spendCap20.active && spendCap20.hasIncome) {
      ratioPct = Math.min(100, Math.round(spendCap20.pct));
      $('#spendRatioText').textContent = isOver20Card
        ? `Over 7-day 20% cap (${formatBDT(spendCap20.cap)}) · ${spendCap20.pct.toFixed(1)}%`
        : `${spendCap20.pct.toFixed(1)}% of 7-day income · ${formatBDT(spendCap20.left)} left in 20% cap`;
    } else {
      ratioPct = totalIncome > 0 ? Math.min(100, Math.round((totalSpent / totalIncome) * 100)) : totalSpent > 0 ? 100 : 0;
      $('#spendRatioText').textContent =
        totalIncome > 0
          ? `${ratioPct}% of spendable income spent`
          : totalSpent > 0
          ? `Spent ${formatBDT(totalSpent)}`
          : 'No activity logged yet';
    }
  }

  const spendBar = $('#spendRatioBar');
  spendBar.style.width = `${ratioPct}%`;
  spendBar.classList.toggle('over-20', isOver20Card);

  const capMarker = $('#spendCapMarker');
  if (capMarker) {
    capMarker.classList.toggle('hidden', !(spendCap20.active && spendCap20.hasIncome));
  }

  // Insights tab red alert dot
  $('#insightsAlertDot').classList.toggle('hidden', !(targetStatus.exceeded || targetStatus.savingsBelow20 || todayCapCtx.isOver20));

  // Gamified Streak Card & Payment Wallets Card
  const mot = computeMotivation(stats, targetStatus);
  const gamification = computeGamificationState();
  renderStreakCard(gamification, mot);
  renderWalletsCard(stats);
  renderPaymentBreakdownCard(stats);

  // KPI Cards (Insights View)
  $('#kpiIncome').textContent = formatBDT(totalIncome);
  $('#kpiIncomeCount').textContent = `${periodIncome.length} entr${periodIncome.length === 1 ? 'y' : 'ies'}`;

  $('#kpiSpent').textContent = formatBDT(totalSpent);
  $('#kpiSpentCount').textContent = isOver20Card
    ? `Over 20% cap (${formatBDT(spendCap20.cap)})`
    : `${periodExpenses.length} entr${periodExpenses.length === 1 ? 'y' : 'ies'}`;

  const kpiSpentCard = $('#kpiSpentCard');
  const kpiNetCard = $('#kpiNetCard');
  if (kpiSpentCard) kpiSpentCard.classList.toggle('spend-over-20', isOver20Card);
  if (kpiNetCard) kpiNetCard.classList.toggle('spend-over-20', isOver20Card);

  $('#kpiNet').textContent = hasActivity ? formatBDT(net, { signed: true }) : formatBDT(0);
  $('#kpiNetStatus').textContent = isOver20Card
    ? 'Over 20% limit!'
    : !hasActivity
    ? 'No activity'
    : isSurplus
    ? 'Plus (+ Surplus)'
    : 'Minus (− Deficit)';

  $('#kpiDailyAvg').textContent = formatBDT(dailyAvg);
  $('#kpiAvgBasis').textContent = bounds.avgBasis;

  renderCategoryChart(stats);
  renderTrendChart();
  renderRecentList(stats);
  renderSavingsView(targetStatus);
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
  } else if (state.timeframe === 'date') {
    const focusDate = getPickedDateMeta(state.pickedDate).date;
    for (let offset = -6; offset <= 0; offset++) {
      const dateStr = shiftDateStr(focusDate, offset);
      points.push({
        date: dateStr,
        label: dateStr === today ? 'Today' : formatShortDate(dateStr),
        tooltipLabel: formatShortDate(dateStr),
        value: dailyTotals[dateStr] || 0,
        isFocus: offset === 0,
      });
    }
  } else if (state.timeframe === 'range') {
    const bounds = getTimeframeBounds('range');
    const spanDays = diffDaysInclusive(bounds.start, bounds.end);
    if (spanDays > 62) {
      const monthlyTotals = {};
      state.expenses.forEach((e) => {
        const d = normalizeDateStr(e.date);
        if (d < bounds.start || d > bounds.end) return;
        const m = d.slice(0, 7);
        monthlyTotals[m] = (monthlyTotals[m] || 0) + (Number(e.amount) || 0);
      });
      const [startY, startM] = bounds.start.slice(0, 7).split('-').map(Number);
      const [endY, endM] = bounds.end.slice(0, 7).split('-').map(Number);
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
      for (let i = 0; i < spanDays; i++) {
        const dateStr = shiftDateStr(bounds.start, i);
        points.push({
          date: dateStr,
          label: formatShortDate(dateStr),
          tooltipLabel: formatShortDate(dateStr),
          value: dailyTotals[dateStr] || 0,
          isFocus: true,
        });
      }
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
  } else if (state.timeframe === 'date') {
    const meta = getPickedDateMeta(state.pickedDate);
    $('#trendSelectedInfo').textContent = `${formatShortDate(meta.date)} vs. prior 7 days`;
  } else if (state.timeframe === 'weekly') {
    $('#trendSelectedInfo').textContent = '7-day daily spending';
  } else if (state.timeframe === 'range') {
    const bounds = getTimeframeBounds('range');
    $('#trendSelectedInfo').textContent = `Spending trend · ${bounds.rangeText}`;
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
    ? series.map((p) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.value > 0) {
          const { rawMonthlyIncome, hasIncome } = getMonthlyRawIncome(p.date.slice(0, 7), true);
          const cap20 = (rawMonthlyIncome / 30) * 0.2;
          if (hasIncome && p.value > cap20 + 0.005) return '#FF3B30';
        }
        return p.isFocus ? (isLight ? '#0B0B0F' : '#FFFFFF') : isLight ? '#B6B6C2' : '#4A4A4A';
      })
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
  const isSavings = tx.type === 'savings';
  const isDeposit = isSavings && tx.savingsAction !== 'withdraw';

  let title;
  let badgeChar;
  let badgeClass = '';
  let amountClass = '';
  let signedAmount;
  const subParts = [formatShortDate(tx.date)];

  if (isSavings) {
    title = isDeposit ? 'Added to Savings' : 'Withdrawn to Income';
    badgeChar = isDeposit ? '+' : '→';
    badgeClass = isDeposit ? 'savings-add' : 'savings-withdraw';
    amountClass = badgeClass;
    signedAmount = isDeposit ? `+${formatBDT(tx.amount)}` : `−${formatBDT(tx.amount)}`;
    subParts.push(isDeposit ? 'From Income' : 'Added to Income');
    if (tx.note) subParts.push(tx.note);
  } else if (isIncome) {
    title = tx.source || 'Income';
    badgeChar = '+';
    badgeClass = 'income';
    amountClass = 'income';
    signedAmount = formatBDT(tx.amount, { signed: true });
    subParts.push('Income');
    if (tx.paymentMethod) subParts.push(getMethodShortLabel(tx.paymentMethod));
  } else {
    title = tx.category || 'Expense';
    badgeChar = (title[0] || '•').toUpperCase();
    signedAmount = `−${formatBDT(tx.amount)}`;
    if (tx.paymentMethod) subParts.push(getMethodShortLabel(tx.paymentMethod));
    if (tx.note) subParts.push(tx.note);
  }

  return `
    <li class="tx-row-wrap" data-id="${escapeHtml(tx.id)}" data-type="${escapeHtml(tx.type)}">
      <div class="tx-swipe-bg" aria-hidden="true">Delete</div>
      <div class="tx-row">
        <div class="tx-left">
          <div class="tx-badge-icon ${badgeClass}">${escapeHtml(badgeChar)}</div>
          <div class="tx-info">
            <div class="tx-title">${escapeHtml(title)}</div>
            <div class="tx-meta">${escapeHtml(subParts.join(' · '))}</div>
          </div>
        </div>
        <div class="tx-right">
          <span class="tx-amount ${amountClass}">${signedAmount}</span>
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
   Rendering: Savings Vault View
   -------------------------------------------------------------------------- */

function renderSavingsView(targetStatus = computeMonthlyTargetStatus()) {
  const { totalDeposits, totalWithdrawals, balance } = getSavingsSummary();
  const balEl = $('#savingsTotalBalance');
  if (!balEl) return;

  balEl.textContent = formatBDT(balance);
  $('#savingsMonthNet').textContent = formatBDT(targetStatus.actualSavingsAmount, { signed: true });
  $('#savingsTotalFlows').textContent = `+${formatBDT(totalDeposits)} / −${formatBDT(totalWithdrawals)}`;

  const rateBadge = $('#savingsRateBadge');
  const goalBadge = $('#savingsGoalBadge');
  const goalFill = $('#savingsGoalFill');
  const goalSub = $('#savingsGoalSubtitle');
  const goalFoot = $('#savingsGoalFoot');

  rateBadge.classList.remove('warn', 'exceeded', 'neutral');
  goalBadge.classList.remove('warn', 'exceeded', 'neutral');
  goalFill.classList.remove('ok', 'warn', 'exceeded');

  if (!targetStatus.hasIncome) {
    rateBadge.classList.add('neutral');
    rateBadge.textContent = 'NO INCOME';
    goalBadge.classList.add('neutral');
    goalBadge.textContent = 'MIN 20%';
    goalFill.style.width = '0%';
    goalSub.textContent = 'Log monthly income to calculate your 20% savings rate';
    goalFoot.innerHTML = '<span>Adding savings deducts from spendable income; withdrawing adds back.</span>';
  } else {
    const pct = Math.max(0, targetStatus.actualSavingsPct);
    const min20Amt = targetStatus.effectiveIncome * 0.2;
    const neededAmt = Math.max(0, min20Amt - targetStatus.actualSavingsAmount);
    rateBadge.textContent = `${pct.toFixed(1)}% SAVED`;

    if (targetStatus.savingsBelow20) {
      rateBadge.classList.add('exceeded');
      goalBadge.classList.add('exceeded');
      goalBadge.textContent = 'BELOW 20%';
      goalFill.classList.add('exceeded');
      goalFill.style.width = `${Math.max(8, Math.min(100, pct))}%`;
      goalSub.textContent = `Saved ${pct.toFixed(1)}% of ${formatBDT(targetStatus.effectiveIncome)} · Below 20% min`;
      goalFoot.innerHTML = `<span>Need <strong>${formatBDT(neededAmt)}</strong> more this month to reach 20%</span>`;
    } else {
      goalBadge.textContent = '20%+ MET';
      goalFill.classList.add('ok');
      goalFill.style.width = `${Math.min(100, pct)}%`;
      goalSub.textContent = `Saved ${pct.toFixed(1)}% of ${formatBDT(targetStatus.effectiveIncome)} this month`;
      goalFoot.innerHTML = `<span>20% target (${formatBDT(min20Amt)}) achieved! Keep stacking.</span>`;
    }
  }

  $$('[data-sav-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.savFilter === state.savingsFilter);
  });

  let filtered = sortNewestFirst(state.savings);
  if (state.savingsFilter === 'deposit') {
    filtered = filtered.filter((s) => s.savingsAction !== 'withdraw');
  } else if (state.savingsFilter === 'withdraw') {
    filtered = filtered.filter((s) => s.savingsAction === 'withdraw');
  }

  $('#savingsCountLabel').textContent = `${filtered.length} item${filtered.length === 1 ? '' : 's'}`;
  const list = $('#savingsTxList');
  const empty = $('#savingsEmpty');
  if (filtered.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
  } else {
    empty.classList.add('hidden');
    list.innerHTML = filtered.map(createTransactionRowHTML).join('');
    bindTransactionRowEvents(list);
  }
}

/* --------------------------------------------------------------------------
   Rendering: History View (Always Reliable, Grouped by Date + Summary)
   -------------------------------------------------------------------------- */

function getHistoryScopeMeta() {
  ensureDefaultDateRanges();
  if (state.historyScope === 'all') {
    return { label: 'All Time', bounds: null };
  }
  const bounds =
    state.historyScope === 'range'
      ? getTimeframeBounds('range', state.historyRangeStart, state.historyRangeEnd)
      : state.historyScope === 'date'
      ? getTimeframeBounds('date', state.historyRangeStart, state.historyRangeEnd, state.historyPickedDate)
      : getTimeframeBounds(state.historyScope);
  return { label: bounds.rangeText, bounds };
}

function renderHistory() {
  const { label, bounds } = getHistoryScopeMeta();
  const allCats = getAllCategories();

  $('#historyScopeLabel').textContent = label;
  $$('[data-history-scope]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.historyScope === state.historyScope);
  });

  syncRangePanelUI(
    '#historyRangePanel',
    '#histRangeStart',
    '#histRangeEnd',
    '#histRangePresets',
    'data-hist-preset',
    state.historyScope === 'range',
    state.historyRangeStart,
    state.historyRangeEnd
  );
  syncDayPanelUI(
    '#historyDayPanel',
    '#histDayInput',
    '#histDayLabel',
    '#histDayNextBtn',
    '#histDayTodayBtn',
    state.historyScope === 'date',
    state.historyPickedDate
  );

  $('#clearHistorySearchBtn').classList.toggle('hidden', !state.historySearch);

  const methodPillContainer = $('#historyMethodPills');
  if (methodPillContainer) {
    const hideMethodPills = state.historyTypeFilter === 'savings';
    methodPillContainer.classList.toggle('hidden', hideMethodPills);
    if (hideMethodPills) {
      state.historyMethodFilter = 'all';
    } else {
      const methodNames = ['all', ...CONFIG.PAYMENT_METHODS];
      methodPillContainer.innerHTML = methodNames
        .map((m) => {
          const active = state.historyMethodFilter === m ? 'active' : '';
          const mLabel = m === 'all' ? 'All Ways' : getMethodShortLabel(m);
          return `<button type="button" class="cat-pill ${active}" data-hist-method="${escapeHtml(m)}">${escapeHtml(mLabel)}</button>`;
        })
        .join('');

      methodPillContainer.querySelectorAll('[data-hist-method]').forEach((btn) => {
        btn.addEventListener('click', () => {
          haptic('tap');
          state.historyMethodFilter = btn.dataset.histMethod;
          renderHistory();
        });
      });
    }
  }

  const pillContainer = $('#historyCategoryPills');
  const hideCategoryPills = state.historyTypeFilter === 'income' || state.historyTypeFilter === 'savings';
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
  if (state.historyTypeFilter === 'savings') {
    // Savings money ONLY shows in the Savings tab/filter, never in All
    items.push(
      ...(bounds ? filterByDateBounds(state.savings, bounds.start, bounds.end) : state.savings)
    );
  } else {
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
  }

  if (state.historyMethodFilter !== 'all') {
    items = items.filter((item) => item.type !== 'savings' && item.paymentMethod === state.historyMethodFilter);
  }

  if (state.historyCategoryFilter !== 'all') {
    items = items.filter((item) => item.type === 'expense' && item.category === state.historyCategoryFilter);
  }

  const q = state.historySearch.trim().toLowerCase();
  if (q) {
    items = items.filter((item) => {
      const savLabel = item.type === 'savings' ? (item.savingsAction === 'withdraw' ? 'withdraw income' : 'add deposit savings') : '';
      const haystack = `${item.category || ''} ${item.paymentMethod || ''} ${item.note || ''} ${item.source || ''} ${savLabel} ${item.date || ''} ${item.amount || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }

  items = sortNewestFirst(items);

  $('#historyCountLabel').textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;
  const list = $('#historyTxList');
  const empty = $('#historyEmpty');
  const summaryStrip = $('#historySummaryStrip');

  let sumIn = 0;
  let sumOut = 0;
  const isSavFilter = state.historyTypeFilter === 'savings';
  items.forEach((tx) => {
    if (tx.type === 'savings') {
      if (tx.savingsAction === 'withdraw') sumOut += tx.amount;
      else sumIn += tx.amount;
    } else if (tx.type === 'income') {
      sumIn += tx.amount;
    } else {
      sumOut += tx.amount;
    }
  });
  const sumNet = sumIn - sumOut;
  if ($('#historySumInLabel')) {
    $('#historySumInLabel').textContent = isSavFilter ? 'ADDED' : 'CREDIT (+)';
    $('#historySumOutLabel').textContent = isSavFilter ? 'WITHDRAWN' : 'DEBIT (−)';
    $('#historySumNetLabel').textContent = isSavFilter ? 'NET SAVED' : 'NET';
  }
  $('#historySumIncome').textContent = `+${formatBDT(sumIn)}`;
  $('#historySumExpense').textContent = `−${formatBDT(sumOut)}`;
  const sumNetEl = $('#historySumNet');
  sumNetEl.textContent = items.length > 0 ? formatBDT(sumNet, { signed: true }) : formatBDT(0);
  sumNetEl.classList.remove('surplus', 'deficit');
  if (items.length > 0) {
    sumNetEl.classList.add(sumNet >= 0 ? 'surplus' : 'deficit');
  }

  const showSummary = items.length > 0 || state.historyScope !== 'all';
  summaryStrip.classList.toggle('hidden', !showSummary);

  if (items.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');

    const hasFilters =
      state.historyScope !== 'all' ||
      state.historyTypeFilter !== 'all' ||
      state.historyMethodFilter !== 'all' ||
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
    if (tx.type === 'savings') {
      if (tx.savingsAction === 'withdraw') grp.spent += tx.amount;
      else grp.income += tx.amount;
    } else if (tx.type === 'income') {
      grp.income += tx.amount;
    } else {
      grp.spent += tx.amount;
    }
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

function saveMethodMemory(contextKey, method, mode) {
  if (!method) return;
  if (mode === 'expense') {
    state.lastMethodsByContext.__lastExpense = method;
    if (contextKey) state.lastMethodsByContext[`exp:${contextKey.toLowerCase()}`] = method;
  } else if (mode === 'income') {
    state.lastMethodsByContext.__lastIncome = method;
    if (contextKey) state.lastMethodsByContext[`inc:${contextKey.toLowerCase()}`] = method;
  }
  try {
    localStorage.setItem(STORAGE_KEYS.LAST_METHODS, JSON.stringify(state.lastMethodsByContext));
  } catch {
    // Ignore storage error
  }
}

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
      const remembered = state.lastMethodsByContext[`exp:${state.selectedCategory.toLowerCase()}`];
      if (remembered && !state.editingTx) {
        state.selectedExpenseMethod = normalizePaymentMethod(remembered, state.selectedExpenseMethod);
      }
      renderEntryPills();
      renderEntrySuggestions();
    });
  });

  const expMethodWrap = $('#expenseMethodPills');
  if (expMethodWrap) {
    expMethodWrap.innerHTML = CONFIG.PAYMENT_METHODS.map((m) => {
      const active = m === state.selectedExpenseMethod ? 'active' : '';
      return `<button type="button" class="cat-pill method-pill ${active}" data-exp-method="${escapeHtml(m)}">${escapeHtml(getMethodShortLabel(m))}</button>`;
    }).join('');
    expMethodWrap.querySelectorAll('[data-exp-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('tap');
        state.selectedExpenseMethod = btn.dataset.expMethod;
        renderEntryPills();
      });
    });
  }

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
      const remembered = state.lastMethodsByContext[`inc:${state.selectedSource.toLowerCase()}`];
      if (remembered && !state.editingTx) {
        state.selectedIncomeMethod = normalizePaymentMethod(remembered, state.selectedIncomeMethod);
      }
      renderEntryPills();
      renderEntrySuggestions();
    });
  });

  const incMethodWrap = $('#incomeMethodPills');
  if (incMethodWrap) {
    incMethodWrap.innerHTML = CONFIG.PAYMENT_METHODS.map((m) => {
      const active = m === state.selectedIncomeMethod ? 'active' : '';
      return `<button type="button" class="cat-pill method-pill ${active}" data-inc-method="${escapeHtml(m)}">${escapeHtml(getMethodShortLabel(m))}</button>`;
    }).join('');
    incMethodWrap.querySelectorAll('[data-inc-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('tap');
        state.selectedIncomeMethod = btn.dataset.incMethod;
        renderEntryPills();
      });
    });
  }
}

function srcValueForInput(src) {
  return src === 'Other' ? '' : src;
}

function setSavingsAction(action) {
  state.entrySavingsAction = action === 'withdraw' ? 'withdraw' : 'deposit';
  const isWithdraw = state.entrySavingsAction === 'withdraw';
  $('#savDepositBtn').classList.toggle('active', !isWithdraw);
  $('#savWithdrawBtn').classList.toggle('active', isWithdraw);
  if (state.entryMode === 'savings') {
    $('#saveEntryBtn').textContent = state.editingTx
      ? 'Update Savings Entry'
      : isWithdraw
      ? 'Withdraw to Income'
      : 'Add to Savings';
  }
  renderEntrySuggestions();
  renderEntrySavingsImpact();
}

function setEntryMode(mode) {
  state.entryMode = mode;
  const isExp = mode === 'expense';
  const isInc = mode === 'income';
  const isSav = mode === 'savings';

  $('#modeExpenseBtn').classList.toggle('active', isExp);
  $('#modeExpenseBtn').setAttribute('aria-selected', String(isExp));
  $('#modeIncomeBtn').classList.toggle('active', isInc);
  $('#modeIncomeBtn').setAttribute('aria-selected', String(isInc));
  $('#modeSavingsBtn').classList.toggle('active', isSav);
  $('#modeSavingsBtn').setAttribute('aria-selected', String(isSav));

  $('#expenseFields').classList.toggle('hidden', !isExp);
  $('#incomeFields').classList.toggle('hidden', !isInc);
  $('#savingsFields').classList.toggle('hidden', !isSav);

  if (state.editingTx) {
    $('#saveEntryBtn').textContent = isExp
      ? 'Update Expense'
      : isInc
      ? 'Update Income'
      : 'Update Savings Entry';
  } else {
    $('#saveEntryBtn').textContent = isExp
      ? 'Save Expense'
      : isInc
      ? 'Save Income'
      : state.entrySavingsAction === 'withdraw'
      ? 'Withdraw to Income'
      : 'Add to Savings';
  }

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
  state.editingTx =
    prefill && prefill.isEdit
      ? {
          id: prefill.id,
          type: prefill.type,
          originalAmount: prefill.amount,
          savingsAction: prefill.savingsAction,
        }
      : null;

  $('#entryModalTitle').textContent = state.editingTx ? 'Edit Transaction' : 'Quick Entry';
  $('#dateInput').value = prefill?.date || today;
  $('#incomeDateInput').value = prefill?.date || today;
  $('#savingsDateInput').value = prefill?.date || today;
  $('#amountInput').value = prefill?.amount ? String(prefill.amount) : '';
  $('#noteInput').value = prefill?.type === 'expense' ? prefill?.note || '' : '';
  $('#savingsNoteInput').value = prefill?.type === 'savings' ? prefill?.note || '' : '';

  if (prefill?.category) {
    state.selectedCategory = prefill.category;
  }
  if (prefill?.paymentMethod) {
    if (prefill.type === 'income') {
      state.selectedIncomeMethod = normalizePaymentMethod(prefill.paymentMethod, state.selectedIncomeMethod);
    } else if (prefill.type === 'expense') {
      state.selectedExpenseMethod = normalizePaymentMethod(prefill.paymentMethod, state.selectedExpenseMethod);
    }
  } else if (!state.editingTx) {
    const rememberedExp = state.lastMethodsByContext[`exp:${state.selectedCategory.toLowerCase()}`];
    if (rememberedExp) state.selectedExpenseMethod = normalizePaymentMethod(rememberedExp, state.selectedExpenseMethod);
  }
  if (prefill?.source) {
    state.selectedSource = CONFIG.DEFAULT_INCOME_SOURCES.includes(prefill.source) ? prefill.source : 'Other';
    $('#sourceInput').value = prefill.source;
  } else {
    $('#sourceInput').value = srcValueForInput(state.selectedSource);
  }

  setSavingsAction(prefill?.savingsAction || 'deposit');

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
  const rawAmt = getParsedAmountValue();
  if (!isFinite(rawAmt) || rawAmt <= 0) {
    haptic('warn');
    showToast('Enter a valid amount or math expression > 0');
    $('#amountInput').focus();
    return;
  }

  const amount = Math.round(rawAmt * 100) / 100;
  $('#amountInput').value = String(amount);

  if (state.entryMode === 'savings' && state.entrySavingsAction === 'withdraw') {
    const { balance } = getSavingsSummary();
    const editSavOffset =
      state.editingTx && state.editingTx.type === 'savings'
        ? state.editingTx.savingsAction === 'withdraw'
          ? Number(state.editingTx.originalAmount || 0)
          : -Number(state.editingTx.originalAmount || 0)
        : 0;
    const effectiveVault = Math.max(0, Math.round((balance + editSavOffset) * 100) / 100);
    if (amount > effectiveVault + 0.005) {
      haptic('warn');
      showToast(`Only ${formatBDT(effectiveVault)} available in Savings Vault`, { danger: true });
      $('#amountInput').focus();
      return;
    }
  }

  const nowIso = new Date().toISOString();
  state.syncEpoch++;

  // If editing an existing entry, remove old copy optimistically & queue backend delete
  if (state.editingTx) {
    const { id: oldId, type: oldType } = state.editingTx;
    if (oldType === 'income') {
      state.income = state.income.filter((i) => i.id !== oldId);
    } else if (oldType === 'savings') {
      state.savings = state.savings.filter((s) => s.id !== oldId);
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
    const paymentMethod = state.selectedExpenseMethod || 'Cash';
    const note = $('#noteInput').value.trim();

    saveMethodMemory(category, paymentMethod, 'expense');

    const item = {
      id,
      timestamp: nowIso,
      date,
      category,
      paymentMethod,
      note,
      amount,
      type: 'expense',
    };

    state.expenses.unshift(item);
    saveCache();
    closeEntryModal();
    renderAll();

    const dailyAfter = computeDailyCapContext(date);
    const targetAfter = computeMonthlyTargetStatus();
    if (dailyAfter.isOver20) {
      haptic('warn');
      showToast(
        `⚠ Red Alert! ${dailyAfter.pct.toFixed(1)}% of daily income (Over 20% cap ${formatBDT(dailyAfter.cap20)})`,
        { danger: true, duration: 3800 }
      );
    } else if (targetAfter.exceeded) {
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
      showToast(`${wasEdit ? 'Updated' : 'Logged'} ${formatBDT(amount)} · ${category} (${getMethodShortLabel(paymentMethod)})`);
    }

    dispatchMutation({
      action: 'addExpense',
      id,
      timestamp: nowIso,
      date,
      category,
      paymentMethod,
      note,
      amount,
    });
  } else if (state.entryMode === 'income') {
    const id = generateId('inc');
    const date = $('#incomeDateInput').value || getTodayStr();
    const source = $('#sourceInput').value.trim() || state.selectedSource || 'Salary';
    const paymentMethod = state.selectedIncomeMethod || 'Bank Transfer';

    saveMethodMemory(source, paymentMethod, 'income');

    const item = {
      id,
      timestamp: nowIso,
      date,
      source,
      paymentMethod,
      amount,
      type: 'income',
    };

    state.income.unshift(item);
    saveCache();
    closeEntryModal();
    renderAll();
    haptic('success');
    showToast(`${wasEdit ? 'Updated' : 'Added'} +${formatBDT(amount)} · ${source} (${getMethodShortLabel(paymentMethod)})`);

    dispatchMutation({
      action: 'addIncome',
      id,
      timestamp: nowIso,
      date,
      source,
      paymentMethod,
      amount,
    });
  } else if (state.entryMode === 'savings') {
    const id = generateId('sav');
    const date = $('#savingsDateInput').value || getTodayStr();
    const savingsAction = state.entrySavingsAction === 'withdraw' ? 'withdraw' : 'deposit';
    const note = $('#savingsNoteInput').value.trim();

    const item = {
      id,
      timestamp: nowIso,
      date,
      savingsAction,
      note,
      amount,
      type: 'savings',
    };

    state.savings.unshift(item);
    saveCache();
    closeEntryModal();
    renderAll();
    haptic('success');
    showToast(
      savingsAction === 'withdraw'
        ? `${wasEdit ? 'Updated' : 'Moved'} ${formatBDT(amount)} from Savings → Income`
        : `${wasEdit ? 'Updated' : 'Saved'} ${formatBDT(amount)} to Savings`
    );

    dispatchMutation({
      action: 'addSavings',
      id,
      timestamp: nowIso,
      date,
      savingsAction,
      note,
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
  const list = type === 'income' ? state.income : type === 'savings' ? state.savings : state.expenses;
  const tx = list.find((item) => item.id === id);
  if (!tx) return;

  state.inspectedTx = tx;
  const isIncome = tx.type === 'income';
  const isSavings = tx.type === 'savings';
  const isDeposit = isSavings && tx.savingsAction !== 'withdraw';

  if (isSavings) {
    $('#txDetailType').textContent = isDeposit ? 'SAVINGS · ADD' : 'SAVINGS · WITHDRAW';
    $('#txDetailAmount').textContent = isDeposit ? `+${formatBDT(tx.amount)}` : `−${formatBDT(tx.amount)}`;
    $('#txDetailMeta').textContent = `${isDeposit ? 'Deducted from Income' : 'Added to Income'} · ${formatShortDate(tx.date)}`;
  } else {
    $('#txDetailType').textContent = isIncome ? 'INCOME' : 'EXPENSE';
    $('#txDetailAmount').textContent = isIncome ? formatBDT(tx.amount, { signed: true }) : `−${formatBDT(tx.amount)}`;
    const methodPart = tx.paymentMethod ? ` · ${tx.paymentMethod}` : '';
    $('#txDetailMeta').textContent = `${isIncome ? tx.source : tx.category}${methodPart} · ${formatShortDate(tx.date)}`;
  }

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
  } else if (type === 'savings') {
    state.savings.push(item);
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

  const sourceList = type === 'income' ? state.income : type === 'savings' ? state.savings : state.expenses;
  const target = sourceList.find((item) => item.id === id);
  if (!target) return;

  if (type === 'income') {
    state.income = state.income.filter((i) => i.id !== id);
  } else if (type === 'savings') {
    state.savings = state.savings.filter((s) => s.id !== id);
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
  $('#viewSavings').classList.toggle('active', viewName === 'savings');
  $('#viewHistory').classList.toggle('active', viewName === 'history');
  const showTf = viewName !== 'history' && viewName !== 'savings';
  $('#timeframeBar').classList.toggle('hidden', !showTf);
  const tfRangePanel = $('#timeframeRangePanel');
  if (tfRangePanel) {
    tfRangePanel.classList.toggle('hidden', !showTf || state.timeframe !== 'range');
  }
  const tfDayPanel = $('#timeframeDayPanel');
  if (tfDayPanel) {
    tfDayPanel.classList.toggle('hidden', !showTf || state.timeframe !== 'date');
  }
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
  // Bottom Nav, Gamified Streak Arena & Wallets Mode Toggle
  $$('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      switchView(btn.dataset.nav);
    });
  });
  const streakCard = $('#dashStreakCard');
  if (streakCard) {
    streakCard.addEventListener('click', () => {
      haptic('tap');
      openArenaModal();
    });
  }
  const closeArenaBtn = $('#closeArenaBtn');
  if (closeArenaBtn) closeArenaBtn.addEventListener('click', closeArenaModal);
  const arenaModalEl = $('#arenaModal');
  if (arenaModalEl) {
    arenaModalEl.addEventListener('click', (e) => {
      if (e.target === arenaModalEl) closeArenaModal();
    });
    attachSheetDragToDismiss($('#arenaDragZone'), $('#arenaSheet'), arenaModalEl, closeArenaModal);
  }
  $$('[data-wallet-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.walletMode = btn.dataset.walletMode === 'balance' ? 'balance' : 'spent';
      renderWalletsCard(computePeriodStats());
    });
  });
  $('#seeAllHistoryBtn').addEventListener('click', () => {
    haptic('tap');
    state.historyScope = state.timeframe;
    ensureDefaultDateRanges();
    if (state.timeframe === 'range') {
      state.historyRangeStart = state.rangeStart;
      state.historyRangeEnd = state.rangeEnd;
    } else if (state.timeframe === 'date') {
      state.historyPickedDate = state.pickedDate;
    }
    renderHistory();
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
      ensureDefaultDateRanges();
      state.timeframe = btn.dataset.tf;
      state.selectedCategoryIndex = null;
      $$('.tf-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      renderAll();
    });
  });

  // Home & Insights Custom Date Range Controls
  const bindDateRangeInputs = (startSel, endSel, presetsSel, presetAttr, getStart, setStart, getEnd, setEnd, onUpdate) => {
    const startInput = $(startSel);
    const endInput = $(endSel);
    if (startInput) {
      startInput.addEventListener('change', (e) => {
        const val = e.target.value;
        if (!val) return;
        setStart(val);
        if (val > getEnd()) setEnd(val);
        onUpdate();
      });
    }
    if (endInput) {
      endInput.addEventListener('change', (e) => {
        const val = e.target.value;
        if (!val) return;
        setEnd(val);
        if (val < getStart()) setStart(val);
        onUpdate();
      });
    }
    const presetsEl = $(presetsSel);
    if (presetsEl) {
      presetsEl.querySelectorAll(`[${presetAttr}]`).forEach((btn) => {
        btn.addEventListener('click', () => {
          haptic('tap');
          const { start, end } = resolveRangePreset(btn.getAttribute(presetAttr));
          setStart(start);
          setEnd(end);
          onUpdate();
        });
      });
    }
  };

  bindDateRangeInputs(
    '#tfRangeStart',
    '#tfRangeEnd',
    '#tfRangePresets',
    'data-tf-preset',
    () => state.rangeStart,
    (v) => { state.rangeStart = v; },
    () => state.rangeEnd,
    (v) => { state.rangeEnd = v; },
    () => renderAll()
  );

  bindDateRangeInputs(
    '#histRangeStart',
    '#histRangeEnd',
    '#histRangePresets',
    'data-hist-preset',
    () => state.historyRangeStart,
    (v) => { state.historyRangeStart = v; },
    () => state.historyRangeEnd,
    (v) => { state.historyRangeEnd = v; },
    () => renderHistory()
  );

  // Single-Day Stepper & Direct Date Picker (Home/Insights & History)
  const bindDayStepperControls = (prevSel, nextSel, inputSel, todaySel, getDate, setDate, onUpdate) => {
    const prevBtn = $(prevSel);
    const nextBtn = $(nextSel);
    const dateInput = $(inputSel);
    const todayBtn = $(todaySel);
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        haptic('tap');
        setDate(shiftDateStr(getPickedDateMeta(getDate()).date, -1));
        onUpdate();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const today = getTodayStr();
        const cur = getPickedDateMeta(getDate()).date;
        if (cur >= today) return;
        haptic('tap');
        const next = shiftDateStr(cur, 1);
        setDate(next > today ? today : next);
        onUpdate();
      });
    }
    if (dateInput) {
      dateInput.addEventListener('change', (e) => {
        if (!e.target.value) return;
        setDate(normalizeDateStr(e.target.value));
        onUpdate();
      });
    }
    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        haptic('tap');
        setDate(getTodayStr());
        onUpdate();
      });
    }
  };

  bindDayStepperControls(
    '#tfDayPrevBtn',
    '#tfDayNextBtn',
    '#tfDayInput',
    '#tfDayTodayBtn',
    () => state.pickedDate,
    (v) => { state.pickedDate = v; },
    () => renderAll()
  );

  bindDayStepperControls(
    '#histDayPrevBtn',
    '#histDayNextBtn',
    '#histDayInput',
    '#histDayTodayBtn',
    () => state.historyPickedDate,
    (v) => { state.historyPickedDate = v; },
    () => renderHistory()
  );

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
    ensureDefaultDateRanges();
    if (state.timeframe === 'range') {
      state.historyRangeStart = state.rangeStart;
      state.historyRangeEnd = state.rangeEnd;
    } else if (state.timeframe === 'date') {
      state.historyPickedDate = state.pickedDate;
    }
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
      ensureDefaultDateRanges();
      state.historyScope = btn.dataset.historyScope;
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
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
    state.historyMethodFilter = 'all';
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

  // Savings Vault View Actions & Filters
  $('#quickAddSavingsBtn').addEventListener('click', () => {
    haptic('tap');
    openEntryModal('savings', { savingsAction: 'deposit' });
  });
  $('#quickWithdrawSavingsBtn').addEventListener('click', () => {
    haptic('tap');
    openEntryModal('savings', { savingsAction: 'withdraw' });
  });
  $('#emptyAddSavingsBtn').addEventListener('click', () => {
    haptic('tap');
    openEntryModal('savings', { savingsAction: 'deposit' });
  });
  $$('[data-sav-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      state.savingsFilter = btn.dataset.savFilter;
      renderSavingsView();
    });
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
  $('#modeSavingsBtn').addEventListener('click', () => {
    haptic('tap');
    setEntryMode('savings');
  });
  $('#savDepositBtn').addEventListener('click', () => {
    haptic('tap');
    setSavingsAction('deposit');
  });
  $('#savWithdrawBtn').addEventListener('click', () => {
    haptic('tap');
    setSavingsAction('withdraw');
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

  // Quick Amount Increment Chips & Inline Math Operators
  $$('[data-calc-op]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      insertCalcOperator(btn.dataset.calcOp);
    });
  });
  const calcEvalBtn = $('#calcEvalBtn');
  if (calcEvalBtn) {
    calcEvalBtn.addEventListener('click', applyCalcEvaluation);
  }
  $('#dateInput').addEventListener('change', renderEntryTargetImpact);
  $$('[data-quick-amt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('tap');
      const add = Number(btn.dataset.quickAmt) || 0;
      const cur = getParsedAmountValue();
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
  $('#savingsNoteInput').addEventListener('keydown', (e) => {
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
    state.savings = [];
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
    if ($('#arenaModal') && !$('#arenaModal').classList.contains('hidden')) closeArenaModal();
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
