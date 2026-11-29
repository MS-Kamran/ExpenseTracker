/**
 * Ledger — Minimalist Personal Expense Tracker PWA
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
};

const STORAGE_KEYS = {
  CACHE: 'et_cache_v1',
  PENDING: 'et_pending_v1',
  CUSTOM_URL: 'et_api_url_v1',
};

const MONO_PALETTE = [
  '#FFFFFF',
  '#D9D9D9',
  '#B3B3B3',
  '#8E8E8E',
  '#6E6E6E',
  '#525252',
];

const state = {
  expenses: [],
  income: [],
  customCategories: [],
  pendingOps: [],
  lastSync: null,
  timeframe: 'monthly',
  historyAllTime: false,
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
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* --------------------------------------------------------------------------
   Helpers: Dates, Currency, IDs, Escaping
   -------------------------------------------------------------------------- */

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
   Local Persistence (Instant Launch + Offline Queue)
   -------------------------------------------------------------------------- */

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
    if (raw) {
      const parsed = JSON.parse(raw);
      state.expenses = Array.isArray(parsed.expenses) ? parsed.expenses : [];
      state.income = Array.isArray(parsed.income) ? parsed.income : [];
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
  updateSyncStatusUI();

  try {
    await flushPendingOps();
    const data = await apiGetAll();
    if (data && epochAtStart === state.syncEpoch && state.pendingOps.length === 0) {
      state.expenses = Array.isArray(data.expenses) ? data.expenses : [];
      state.income = Array.isArray(data.income) ? data.income : [];
      if (Array.isArray(data.categories)) {
        const defaultLower = new Set(CONFIG.DEFAULT_CATEGORIES.map((c) => c.toLowerCase()));
        const custom = data.categories.filter((c) => !defaultLower.has(String(c).toLowerCase()));
        state.customCategories = Array.from(new Set([...state.customCategories, ...custom]));
      }
      state.lastSync = new Date().toISOString();
      saveCache();
      renderAll();
      if (!silent) showToast('Synced with Google Sheets');
    }
  } catch (err) {
    console.warn('Sync failed:', err);
    if (!silent) showToast('Sync failed — saved locally');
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
   Financial Calculations & Timeframe Filtering
   -------------------------------------------------------------------------- */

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
  return items.filter((item) => item.date >= start && item.date <= end);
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

/* --------------------------------------------------------------------------
   Rendering: Dashboard KPIs, Charts, Breakdown, Lists
   -------------------------------------------------------------------------- */

function renderDashboard() {
  const stats = computePeriodStats();
  const { bounds, totalIncome, totalSpent, net, dailyAvg, periodExpenses, periodIncome } = stats;

  $('#periodLabel').textContent = `${bounds.label} · NET BALANCE`;
  $('#periodDateRange').textContent = bounds.rangeText;

  const hasActivity = totalIncome > 0 || totalSpent > 0;
  const isSurplus = net >= 0;

  $('#heroNetBalance').textContent = hasActivity ? formatBDT(net, { signed: true }) : formatBDT(0);

  const badge = $('#statusBadge');
  badge.classList.remove('surplus', 'deficit', 'neutral');
  if (!hasActivity) {
    badge.classList.add('neutral');
    $('#statusSign').textContent = '';
    $('#statusLabel').textContent = 'EVEN';
  } else if (isSurplus) {
    badge.classList.add('surplus');
    $('#statusSign').textContent = '+';
    $('#statusLabel').textContent = 'SURPLUS';
  } else {
    badge.classList.add('deficit');
    $('#statusSign').textContent = '−';
    $('#statusLabel').textContent = 'DEFICIT';
  }

  let ratioPct = 0;
  if (totalIncome > 0) {
    ratioPct = Math.min(100, Math.round((totalSpent / totalIncome) * 100));
  } else if (totalSpent > 0) {
    ratioPct = 100;
  }
  $('#spendRatioBar').style.width = `${ratioPct}%`;
  $('#spendRatioText').textContent =
    totalIncome > 0
      ? `${ratioPct}% of income spent`
      : totalSpent > 0
      ? 'No income logged in period'
      : 'No activity logged yet';

  // KPI Cards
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
  if (item) {
    $('#categorySelectedInfo').textContent = `${item.category}: ${formatBDT(item.amount)} (${item.pct.toFixed(1)}%)`;
    $('#doughnutCenterLabel').textContent = item.category.toUpperCase();
    $('#doughnutCenterVal').textContent = `${item.pct.toFixed(0)}%`;
  } else {
    $('#categorySelectedInfo').textContent = 'Tap a slice or bar for exact share';
    $('#doughnutCenterLabel').textContent = 'SPENT';
    $('#doughnutCenterVal').textContent = formatBDT(totalSpent);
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
  updateCategorySelectionReadout(categoriesRanked, totalSpent);

  // Ranked breakdown list (works even if Chart.js is offline)
  listEl.innerHTML = categoriesRanked
    .map((item, idx) => {
      const color = MONO_PALETTE[idx % MONO_PALETTE.length];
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

  listEl.querySelectorAll('.breakdown-item').forEach((el) => {
    el.addEventListener('click', () => {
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
    ? '220px'
    : `${Math.max(180, categoriesRanked.length * 38)}px`;

  const labels = categoriesRanked.map((c) => c.category);
  const values = categoriesRanked.map((c) => c.amount);
  const colors = categoriesRanked.map((_, idx) => MONO_PALETTE[idx % MONO_PALETTE.length]);
  const targetType = isDoughnut ? 'doughnut' : 'bar';

  if (state.categoryChart && state.categoryChart.config.type === targetType) {
    const chart = state.categoryChart;
    chart.data.labels = labels;
    chart.data.datasets[0].data = values;
    chart.data.datasets[0].backgroundColor = colors;
    chart.options.onClick = (_, elements) => {
      if (!elements || elements.length === 0) {
        state.selectedCategoryIndex = null;
      } else {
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
          borderColor: '#0E0E0E',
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
          const idx = elements[0].index;
          state.selectedCategoryIndex = state.selectedCategoryIndex === idx ? null : idx;
        }
        updateCategorySelectionReadout(categoriesRanked, totalSpent);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#FFFFFF',
          titleColor: '#000000',
          bodyColor: '#000000',
          borderColor: '#262626',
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
              grid: { color: '#1A1A1A' },
              ticks: {
                color: '#888888',
                font: { size: 10 },
                callback: (v) => formatBDT(v, { compact: true }),
              },
            },
            y: {
              grid: { display: false },
              ticks: { color: '#FFFFFF', font: { size: 11 }, autoSkip: false },
            },
          },
    },
  });
}

function buildTrendSeries() {
  const today = getTodayStr();
  const dailyTotals = {};
  state.expenses.forEach((e) => {
    dailyTotals[e.date] = (dailyTotals[e.date] || 0) + (Number(e.amount) || 0);
  });

  const points = [];
  if (state.timeframe === 'daily' || state.timeframe === 'weekly') {
    for (let offset = -6; offset <= 0; offset++) {
      const dateStr = shiftDateStr(today, offset);
      points.push({
        date: dateStr,
        label: offset === 0 ? 'Today' : formatShortDate(dateStr),
        value: dailyTotals[dateStr] || 0,
        isFocus: state.timeframe === 'weekly' || offset === 0,
      });
    }
  } else {
    const dayCount = Math.max(1, Number(today.slice(8, 10)) || 1);
    const prefix = today.slice(0, 7);
    for (let d = 1; d <= dayCount; d++) {
      const dateStr = `${prefix}-${String(d).padStart(2, '0')}`;
      points.push({
        date: dateStr,
        label: String(d),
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

  const labels = series.map((p) => p.label);
  const values = series.map((p) => p.value);
  const bg = isBar
    ? series.map((p) => (p.isFocus ? '#FFFFFF' : '#4A4A4A'))
    : 'rgba(255, 255, 255, 0.12)';

  if (state.trendChart && state.trendChart.config.type === targetType) {
    const chart = state.trendChart;
    chart.data.labels = labels;
    chart.data.datasets[0].data = values;
    chart.data.datasets[0].backgroundColor = bg;
    chart.options.onClick = (_, elements) => {
      if (!elements || elements.length === 0) return;
      const p = series[elements[0].index];
      if (p) $('#trendSelectedInfo').textContent = `${formatShortDate(p.date)}: ${formatBDT(p.value)}`;
    };
    chart.options.plugins.tooltip.callbacks.title = (items) => {
      const p = series[items[0].dataIndex];
      return p ? formatShortDate(p.date) : '';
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
          borderColor: '#FFFFFF',
          borderWidth: isBar ? 0 : 2,
          borderRadius: isBar ? 4 : 0,
          fill: !isBar,
          tension: 0.32,
          pointRadius: isBar ? 0 : 3,
          pointBackgroundColor: '#FFFFFF',
          pointHoverRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (_, elements) => {
        if (!elements || elements.length === 0) return;
        const p = series[elements[0].index];
        if (p) {
          $('#trendSelectedInfo').textContent = `${formatShortDate(p.date)}: ${formatBDT(p.value)}`;
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#FFFFFF',
          titleColor: '#000000',
          bodyColor: '#000000',
          displayColors: false,
          callbacks: {
            title: (items) => {
              const p = series[items[0].dataIndex];
              return p ? formatShortDate(p.date) : '';
            },
            label: (ctxItem) => formatBDT(ctxItem.raw),
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: '#888888',
            font: { size: 10 },
            maxTicksLimit: 8,
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: '#1A1A1A' },
          ticks: {
            color: '#888888',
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
      triggerAnimatedDelete();
    });

    // Axis-locked touch swipe-left to delete
    let startX = 0;
    let startY = 0;
    let currentDx = 0;
    let gestureLock = null; // null | 'x' | 'y'
    let thresholdReached = false;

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
        }

        currentDx = Math.min(0, Math.max(-124, dx));
        row.style.transform = `translateX(${currentDx}px)`;

        const pastThreshold = currentDx <= -76;
        if (pastThreshold !== thresholdReached) {
          thresholdReached = pastThreshold;
          bg.textContent = pastThreshold ? 'Release' : 'Delete';
          if (pastThreshold && navigator.vibrate) navigator.vibrate(10);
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
  });
}

function renderRecentList(stats) {
  const combined = sortNewestFirst([...stats.periodExpenses, ...stats.periodIncome]).slice(0, 5);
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
   Rendering: History View
   -------------------------------------------------------------------------- */

function renderHistory() {
  const bounds = getTimeframeBounds(state.timeframe);
  const allCats = getAllCategories();

  $('#historyScopeLabel').textContent = state.historyAllTime ? 'All Time' : bounds.rangeText;
  const allTimeBtn = $('#historyAllTimeBtn');
  allTimeBtn.classList.toggle('active', state.historyAllTime);
  allTimeBtn.setAttribute('aria-pressed', String(state.historyAllTime));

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
        const label = cat === 'all' ? 'All Categories' : cat;
        return `<button type="button" class="cat-pill ${active}" data-hist-cat="${escapeHtml(cat)}">${escapeHtml(label)}</button>`;
      })
      .join('');

    pillContainer.querySelectorAll('[data-hist-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.historyCategoryFilter = btn.dataset.histCat;
        renderHistory();
      });
    });
  }

  let items = [];
  if (state.historyTypeFilter !== 'income') {
    items.push(
      ...(state.historyAllTime
        ? state.expenses
        : filterByDateBounds(state.expenses, bounds.start, bounds.end))
    );
  }
  if (state.historyTypeFilter !== 'expense') {
    items.push(
      ...(state.historyAllTime
        ? state.income
        : filterByDateBounds(state.income, bounds.start, bounds.end))
    );
  }

  if (state.historyCategoryFilter !== 'all') {
    items = items.filter((item) => item.type === 'expense' && item.category === state.historyCategoryFilter);
  }

  const q = state.historySearch.trim().toLowerCase();
  if (q) {
    items = items.filter((item) => {
      const haystack = `${item.category || ''} ${item.note || ''} ${item.source || ''} ${item.date || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }

  items = sortNewestFirst(items);

  $('#historyCountLabel').textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;
  const list = $('#historyTxList');
  const empty = $('#historyEmpty');

  if (items.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  list.innerHTML = items.map(createTransactionRowHTML).join('');
  bindTransactionRowEvents(list);
}

function renderAll() {
  renderDashboard();
  renderHistory();
  updateSyncStatusUI();
}

/* --------------------------------------------------------------------------
   Quick Entry Modal (Expense & Income) + Smooth Bottom-Sheet Physics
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
      state.selectedCategory = btn.dataset.cat;
      renderEntryPills();
    });
  });

  const incWrap = $('#incomeSourcePills');
  incWrap.innerHTML = CONFIG.DEFAULT_INCOME_SOURCES.map((src) => {
    const active = src === state.selectedSource ? 'active' : '';
    return `<button type="button" class="cat-pill ${active}" data-src="${escapeHtml(src)}">${escapeHtml(src)}</button>`;
  }).join('');

  incWrap.querySelectorAll('[data-src]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedSource = btn.dataset.src;
      $('#sourceInput').value = srcValueForInput(btn.dataset.src);
      renderEntryPills();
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
  $('#saveEntryBtn').textContent = isExp ? 'Save Expense' : 'Save Income';
}

function openModal(backdrop) {
  document.body.classList.add('modal-open');
  backdrop.classList.remove('closing', 'hidden');
}

function closeModal(backdrop) {
  if (backdrop.classList.contains('hidden')) return;
  const sheet = backdrop.querySelector('.bottom-sheet');
  backdrop.classList.add('closing');
  setTimeout(() => {
    backdrop.classList.add('hidden');
    backdrop.classList.remove('closing');
    if (sheet) sheet.style.transform = '';
    if (
      $('#entryModal').classList.contains('hidden') &&
      $('#settingsModal').classList.contains('hidden')
    ) {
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

function openEntryModal(mode = 'expense') {
  const today = getTodayStr();
  $('#dateInput').value = today;
  $('#incomeDateInput').value = today;
  $('#amountInput').value = '';
  $('#noteInput').value = '';
  $('#sourceInput').value = srcValueForInput(state.selectedSource);
  $('#customCatRow').classList.add('hidden');
  $('#customCatInput').value = '';

  setEntryMode(mode);
  renderEntryPills();
  openModal($('#entryModal'));
  requestAnimationFrame(() => $('#amountInput').focus({ preventScroll: true }));
}

function closeEntryModal() {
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

  $('#customCatInput').value = '';
  $('#customCatRow').classList.add('hidden');
  renderEntryPills();
  renderHistory();
}

function handleEntrySubmit(e) {
  e.preventDefault();
  const rawAmt = Number($('#amountInput').value);
  if (!isFinite(rawAmt) || rawAmt <= 0) {
    showToast('Enter a valid amount greater than 0');
    $('#amountInput').focus();
    return;
  }

  const amount = Math.round(rawAmt * 100) / 100;
  const nowIso = new Date().toISOString();
  state.syncEpoch++;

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
    showToast(`Logged ${formatBDT(amount)} · ${category}`);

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
    showToast(`Added +${formatBDT(amount)} · ${source}`);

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
  showToast('Restored transaction');
}

function deleteTransaction(id, type) {
  if (!id) return;

  // Commit any prior pending undo-delete first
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
   Navigation, Toast, Pull-to-Refresh & Settings Modal
   -------------------------------------------------------------------------- */

function switchView(viewName) {
  state.activeView = viewName;
  $('#viewDashboard').classList.toggle('active', viewName === 'dashboard');
  $('#viewHistory').classList.toggle('active', viewName === 'history');
  $$('.nav-btn').forEach((btn) => {
    const active = btn.dataset.nav === viewName;
    btn.classList.toggle('active', active);
    if (active) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

let toastTimer = null;
function showToast(msg, { onUndo = null, duration = 2600 } = {}) {
  const el = $('#toast');
  const msgEl = $('#toastMessage');
  const undoBtn = $('#toastUndoBtn');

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
  // Bottom Nav
  $$('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.nav));
  });
  $('#seeAllHistoryBtn').addEventListener('click', () => switchView('history'));
  $('#emptyLogBtn').addEventListener('click', () => openEntryModal('expense'));

  // Timeframe Switcher
  $$('.tf-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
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

  // Chart Type Toggles
  $$('[data-cat-chart]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.categoryChartType = btn.dataset.catChart;
      $$('[data-cat-chart]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCategoryChart(computePeriodStats());
    });
  });

  $$('[data-trend-chart]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.trendChartType = btn.dataset.trendChart;
      $$('[data-trend-chart]').forEach((b) => b.classList.toggle('active', b === btn));
      renderTrendChart();
    });
  });

  // History Filters
  $$('[data-type-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.historyTypeFilter = btn.dataset.typeFilter;
      $$('[data-type-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderHistory();
    });
  });
  $('#historyAllTimeBtn').addEventListener('click', () => {
    state.historyAllTime = !state.historyAllTime;
    renderHistory();
  });
  $('#historySearch').addEventListener('input', (e) => {
    state.historySearch = e.target.value;
    renderHistory();
  });
  $('#historySearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.target.blur();
  });

  // Quick Entry Modal Triggers & Drag Dismiss
  $('#openAddModalBtn').addEventListener('click', () => openEntryModal('expense'));
  $('#quickIncomeBtn').addEventListener('click', () => openEntryModal('income'));
  $('#closeEntryBtn').addEventListener('click', closeEntryModal);
  $('#entryModal').addEventListener('click', (e) => {
    if (e.target === $('#entryModal')) closeEntryModal();
  });
  attachSheetDragToDismiss($('#entryDragZone'), $('#entrySheet'), $('#entryModal'), closeEntryModal);

  $('#modeExpenseBtn').addEventListener('click', () => setEntryMode('expense'));
  $('#modeIncomeBtn').addEventListener('click', () => setEntryMode('income'));

  // Quick Amount Chips (rounded to 2 decimals)
  $$('[data-quick-amt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const add = Number(btn.dataset.quickAmt) || 0;
      const cur = Number($('#amountInput').value) || 0;
      const next = Math.round((cur + add) * 100) / 100;
      $('#amountInput').value = String(next);
    });
  });
  $('#clearAmountBtn').addEventListener('click', () => {
    $('#amountInput').value = '';
    $('#amountInput').focus();
  });

  // Custom Category Creator (Enter submits category, not entryForm)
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

  $('#entryForm').addEventListener('submit', handleEntrySubmit);

  // Sync & Settings
  $('#refreshBtn').addEventListener('click', () => {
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

  // Escape key closes active modal
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#entryModal').classList.contains('hidden')) closeEntryModal();
    if (!$('#settingsModal').classList.contains('hidden')) closeSettingsModal();
  });

  // VisualViewport height sync so modals stay usable with virtual keyboard open
  if (window.visualViewport) {
    const updateVvh = () => {
      document.documentElement.style.setProperty('--vvh', `${window.visualViewport.height}px`);
    };
    window.visualViewport.addEventListener('resize', updateVvh);
    updateVvh();
  }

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

document.addEventListener('DOMContentLoaded', () => {
  loadFromStorage();
  bindEvents();
  renderAll();
  registerServiceWorker();
  if (isConfigured()) {
    syncWithBackend({ silent: true });
  }
});
