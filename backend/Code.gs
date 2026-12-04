/**
 * Hishab — Personal Expense, Income & Wallet Tracker (Headless Google Apps Script Backend)
 *
 * Attach this script to your Google Sheet (Extensions -> Apps Script),
 * then deploy as a Web App:
 *   - Execute as: Me
 *   - Who has access: Anyone
 */

const SPREADSHEET_ID = '16BR17emwnQKL3Sc2_VYTUj8H4q942V0xc7_Z6hNFCVo';

const SHEET_EXPENSES = 'Expenses';
const SHEET_INCOME = 'Income';
const SHEET_SAVINGS = 'Savings';

// Payment_Method is appended as the last column so existing sheets stay 100% compatible.
const EXPENSES_HEADERS = ['ID', 'Timestamp', 'Date', 'Category', 'Item_Note', 'Amount', 'Payment_Method'];
const INCOME_HEADERS = ['ID', 'Timestamp', 'Date', 'Source', 'Amount', 'Payment_Method'];
const SAVINGS_HEADERS = ['ID', 'Timestamp', 'Date', 'Action', 'Note', 'Amount'];

const DEFAULT_CATEGORIES = [
  'Food',
  'Transportation',
  'Entertainment',
  'Bills & Utilities',
  'Shopping',
  'Health',
  'Other',
];

/**
 * Resolve the target spreadsheet whether bound to the sheet or standalone.
 * @return {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

/**
 * Ensure Expenses, Income, and Savings sheets exist with proper headers.
 * @return {{ expensesSheet: GoogleAppsScript.Spreadsheet.Sheet, incomeSheet: GoogleAppsScript.Spreadsheet.Sheet, savingsSheet: GoogleAppsScript.Spreadsheet.Sheet }}
 */
function initSheets_() {
  const ss = getSpreadsheet_();
  const expensesSheet = ensureSheet_(ss, SHEET_EXPENSES, EXPENSES_HEADERS);
  const incomeSheet = ensureSheet_(ss, SHEET_INCOME, INCOME_HEADERS);
  const savingsSheet = ensureSheet_(ss, SHEET_SAVINGS, SAVINGS_HEADERS);
  return { expensesSheet, incomeSheet, savingsSheet };
}

/**
 * Get or create a sheet tab and enforce header row if empty.
 */
function ensureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }

  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
    // Keep ID, Timestamp, and Date columns as plain text to avoid auto-reformatting.
    sheet.getRange('A:C').setNumberFormat('@');
    const amountCol = headers.indexOf('Amount') + 1;
    if (amountCol > 0) {
      sheet.getRange(1, amountCol, sheet.getMaxRows(), 1).setNumberFormat('#,##0.00');
    }
  } else {
    const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    const hasHeader = firstRow.some((cell) => String(cell).trim() !== '');
    if (!hasHeader) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    } else {
      // Backfill any newly added trailing headers (e.g., Payment_Method) on existing sheets.
      for (let c = 0; c < headers.length; c++) {
        if (String(firstRow[c] || '').trim() === '') {
          const cell = sheet.getRange(1, c + 1);
          cell.setValue(headers[c]);
          cell.setFontWeight('bold');
        }
      }
    }
  }

  return sheet;
}

/**
 * Normalize a spreadsheet date cell or input string to YYYY-MM-DD.
 */
function normalizeDate_(value, timeZone) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, timeZone, 'yyyy-MM-dd');
  }
  const str = String(value || '').trim();
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, timeZone, 'yyyy-MM-dd');
  }
  return Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
}

/**
 * Normalize timestamp cell to ISO-8601 string.
 */
function normalizeTimestamp_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString();
  }
  const str = String(value || '').trim();
  return str || new Date().toISOString();
}

/**
 * Parse numeric amount safely.
 */
function parseAmount_(value) {
  const num = Number(value);
  if (!isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

/**
 * Generate a unique ID when client does not supply one.
 */
function generateId_(prefix) {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return prefix + '_' + ts + '_' + rand;
}

/**
 * Normalize savings action string to 'deposit' or 'withdraw'.
 */
function normalizeSavingsAction_(value) {
  const str = String(value || '').trim().toLowerCase();
  return str === 'withdraw' ? 'withdraw' : 'deposit';
}

/**
 * Normalize payment method string cleanly while keeping legacy blank rows safe.
 */
function normalizePaymentMethod_(value, fallback) {
  const raw = String(value || '').trim();
  if (!raw) return fallback || '';
  const lower = raw.toLowerCase();
  if (lower === 'cash') return 'Cash';
  if (lower === 'bkash') return 'bKash';
  if (lower === 'nagad') return 'Nagad';
  if (lower === 'card') return 'Card';
  if (lower === 'bank transfer' || lower === 'bank') return 'Bank Transfer';
  if (lower === 'other mfs' || lower === 'mfs' || lower === 'rocket' || lower === 'upay') return 'Other MFS';
  return raw;
}

/**
 * Read all rows from Expenses, Income, and Savings sheets.
 */
function readAllData_() {
  const { expensesSheet, incomeSheet, savingsSheet } = initSheets_();
  const tz = getSpreadsheet_().getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Dhaka';

  const expenses = [];
  const expLastRow = expensesSheet.getLastRow();
  if (expLastRow > 1) {
    const expRows = expensesSheet.getRange(2, 1, expLastRow - 1, EXPENSES_HEADERS.length).getValues();
    for (let i = 0; i < expRows.length; i++) {
      const row = expRows[i];
      const id = String(row[0] || '').trim();
      const amount = Number(row[5]);
      if (!id && !amount) continue;
      expenses.push({
        id: id || generateId_('exp'),
        timestamp: normalizeTimestamp_(row[1]),
        date: normalizeDate_(row[2], tz),
        category: String(row[3] || 'Other').trim() || 'Other',
        note: String(row[4] || '').trim(),
        amount: isFinite(amount) ? Math.round(amount * 100) / 100 : 0,
        paymentMethod: normalizePaymentMethod_(row[6], ''),
        type: 'expense',
      });
    }
  }

  const income = [];
  const incLastRow = incomeSheet.getLastRow();
  if (incLastRow > 1) {
    const incRows = incomeSheet.getRange(2, 1, incLastRow - 1, INCOME_HEADERS.length).getValues();
    for (let i = 0; i < incRows.length; i++) {
      const row = incRows[i];
      const id = String(row[0] || '').trim();
      const amount = Number(row[4]);
      if (!id && !amount) continue;
      income.push({
        id: id || generateId_('inc'),
        timestamp: normalizeTimestamp_(row[1]),
        date: normalizeDate_(row[2], tz),
        source: String(row[3] || 'Salary').trim() || 'Salary',
        amount: isFinite(amount) ? Math.round(amount * 100) / 100 : 0,
        paymentMethod: normalizePaymentMethod_(row[5], ''),
        type: 'income',
      });
    }
  }

  const savings = [];
  let savingsBalance = 0;
  const savLastRow = savingsSheet.getLastRow();
  if (savLastRow > 1) {
    const savRows = savingsSheet.getRange(2, 1, savLastRow - 1, SAVINGS_HEADERS.length).getValues();
    for (let i = 0; i < savRows.length; i++) {
      const row = savRows[i];
      const id = String(row[0] || '').trim();
      const amount = Number(row[5]);
      if (!id && !amount) continue;
      const cleanAmt = isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
      const savingsAction = normalizeSavingsAction_(row[3]);
      savingsBalance += savingsAction === 'withdraw' ? -cleanAmt : cleanAmt;
      savings.push({
        id: id || generateId_('sav'),
        timestamp: normalizeTimestamp_(row[1]),
        date: normalizeDate_(row[2], tz),
        savingsAction,
        note: String(row[4] || '').trim(),
        amount: cleanAmt,
        type: 'savings',
      });
    }
  }
  savingsBalance = Math.round(savingsBalance * 100) / 100;

  // Sort newest first by date, then timestamp
  const byNewest = (a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return String(b.timestamp).localeCompare(String(a.timestamp));
  };
  expenses.sort(byNewest);
  income.sort(byNewest);
  savings.sort(byNewest);

  const categorySet = new Set(DEFAULT_CATEGORIES);
  expenses.forEach((e) => {
    if (e.category) categorySet.add(e.category);
  });

  return {
    expenses,
    income,
    savings,
    savingsBalance,
    categories: Array.from(categorySet),
    summaries: computeSummaries_(expenses, income, savings, tz),
  };
}

/**
 * Compute Daily, Weekly (last 7 days), Monthly (current month), and All-Time summaries.
 */
function computeSummaries_(expenses, income, savings, tz) {
  const now = new Date();
  const todayStr = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  const monthPrefix = todayStr.slice(0, 7);

  const weekStartDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const weekStartStr = Utilities.formatDate(weekStartDate, tz, 'yyyy-MM-dd');

  const dayOfMonth = Number(todayStr.slice(8, 10)) || 1;

  function summarize(datePred, avgDivisor) {
    let spent = 0;
    let expCount = 0;
    const byCategory = {};
    const byPaymentMethod = {};

    for (let i = 0; i < expenses.length; i++) {
      const e = expenses[i];
      if (!datePred(e)) continue;
      spent += e.amount;
      expCount++;
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
      const pm = e.paymentMethod || 'Unspecified';
      byPaymentMethod[pm] = (byPaymentMethod[pm] || 0) + e.amount;
    }

    let rawIncome = 0;
    let incCount = 0;
    for (let i = 0; i < income.length; i++) {
      const inc = income[i];
      if (!datePred(inc)) continue;
      rawIncome += inc.amount;
      incCount++;
    }

    let savingsDeposits = 0;
    let savingsWithdrawals = 0;
    for (let i = 0; i < savings.length; i++) {
      const sav = savings[i];
      if (!datePred(sav)) continue;
      if (sav.savingsAction === 'withdraw') {
        savingsWithdrawals += sav.amount;
      } else {
        savingsDeposits += sav.amount;
      }
    }

    spent = Math.round(spent * 100) / 100;
    rawIncome = Math.round(rawIncome * 100) / 100;
    savingsDeposits = Math.round(savingsDeposits * 100) / 100;
    savingsWithdrawals = Math.round(savingsWithdrawals * 100) / 100;

    // Adding savings deducts from spendable income; withdrawing adds back to spendable income
    const totalIncome = Math.round((rawIncome - savingsDeposits + savingsWithdrawals) * 100) / 100;
    const netSaved = Math.round((savingsDeposits - savingsWithdrawals) * 100) / 100;
    const net = Math.round((totalIncome - spent) * 100) / 100;
    const dailyAvg = avgDivisor > 0 ? Math.round((spent / avgDivisor) * 100) / 100 : spent;

    return {
      rawIncome,
      income: totalIncome,
      spent,
      net,
      savingsDeposits,
      savingsWithdrawals,
      netSaved,
      status: net >= 0 ? 'surplus' : 'deficit',
      dailyAvg,
      expenseCount: expCount,
      incomeCount: incCount,
      byCategory,
      byPaymentMethod,
    };
  }

  return {
    daily: summarize((item) => item.date === todayStr, 1),
    weekly: summarize((item) => item.date >= weekStartStr && item.date <= todayStr, 7),
    monthly: summarize((item) => item.date.indexOf(monthPrefix) === 0, dayOfMonth),
    allTime: summarize(() => true, 1),
  };
}

/**
 * Append a new expense entry to the Expenses sheet.
 */
function addExpense_(payload) {
  const amount = parseAmount_(payload.amount);
  if (amount === null) {
    throw new Error('Invalid expense amount. Must be greater than 0.');
  }

  const { expensesSheet } = initSheets_();
  const tz = getSpreadsheet_().getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Dhaka';

  const id = String(payload.id || '').trim() || generateId_('exp');
  const timestamp = String(payload.timestamp || '').trim() || new Date().toISOString();
  const date = normalizeDate_(payload.date, tz);
  const category = String(payload.category || 'Other').trim() || 'Other';
  const note = String(payload.note || payload.itemNote || '').trim();
  const paymentMethod = normalizePaymentMethod_(payload.paymentMethod || payload.method, 'Cash');

  // Prevent duplicate insertion if client retries the same optimistic ID
  if (findRowById_(expensesSheet, id) !== -1) {
    const data = readAllData_();
    return {
      ok: true,
      duplicate: true,
      item: { id, timestamp, date, category, note, amount, paymentMethod, type: 'expense' },
      summaries: data.summaries,
    };
  }

  expensesSheet.appendRow([id, timestamp, date, category, note, amount, paymentMethod]);
  const newRow = expensesSheet.getLastRow();
  expensesSheet.getRange(newRow, 1, 1, 3).setNumberFormat('@');
  expensesSheet.getRange(newRow, 6).setNumberFormat('#,##0.00');

  const data = readAllData_();
  return {
    ok: true,
    item: { id, timestamp, date, category, note, amount, paymentMethod, type: 'expense' },
    summaries: data.summaries,
  };
}

/**
 * Append a new income entry to the Income sheet.
 */
function addIncome_(payload) {
  const amount = parseAmount_(payload.amount);
  if (amount === null) {
    throw new Error('Invalid income amount. Must be greater than 0.');
  }

  const { incomeSheet } = initSheets_();
  const tz = getSpreadsheet_().getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Dhaka';

  const id = String(payload.id || '').trim() || generateId_('inc');
  const timestamp = String(payload.timestamp || '').trim() || new Date().toISOString();
  const date = normalizeDate_(payload.date, tz);
  const source = String(payload.source || 'Salary').trim() || 'Salary';
  const paymentMethod = normalizePaymentMethod_(payload.paymentMethod || payload.method, 'Bank Transfer');

  if (findRowById_(incomeSheet, id) !== -1) {
    const data = readAllData_();
    return {
      ok: true,
      duplicate: true,
      item: { id, timestamp, date, source, amount, paymentMethod, type: 'income' },
      summaries: data.summaries,
    };
  }

  incomeSheet.appendRow([id, timestamp, date, source, amount, paymentMethod]);
  const newRow = incomeSheet.getLastRow();
  incomeSheet.getRange(newRow, 1, 1, 3).setNumberFormat('@');
  incomeSheet.getRange(newRow, 5).setNumberFormat('#,##0.00');

  const data = readAllData_();
  return {
    ok: true,
    item: { id, timestamp, date, source, amount, paymentMethod, type: 'income' },
    summaries: data.summaries,
  };
}

/**
 * Append a new savings deposit or withdrawal entry to the Savings sheet.
 */
function addSavings_(payload) {
  const amount = parseAmount_(payload.amount);
  if (amount === null) {
    throw new Error('Invalid savings amount. Must be greater than 0.');
  }

  const { savingsSheet } = initSheets_();
  const tz = getSpreadsheet_().getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Dhaka';

  const id = String(payload.id || '').trim() || generateId_('sav');
  const timestamp = String(payload.timestamp || '').trim() || new Date().toISOString();
  const date = normalizeDate_(payload.date, tz);
  const savingsAction = normalizeSavingsAction_(payload.savingsAction || payload.mode || 'deposit');
  const note = String(payload.note || payload.itemNote || '').trim();

  if (findRowById_(savingsSheet, id) !== -1) {
    const data = readAllData_();
    return {
      ok: true,
      duplicate: true,
      item: { id, timestamp, date, savingsAction, note, amount, type: 'savings' },
      savingsBalance: data.savingsBalance,
      summaries: data.summaries,
    };
  }

  savingsSheet.appendRow([id, timestamp, date, savingsAction, note, amount]);
  const newRow = savingsSheet.getLastRow();
  savingsSheet.getRange(newRow, 1, 1, 3).setNumberFormat('@');
  savingsSheet.getRange(newRow, 6).setNumberFormat('#,##0.00');

  const data = readAllData_();
  return {
    ok: true,
    item: { id, timestamp, date, savingsAction, note, amount, type: 'savings' },
    savingsBalance: data.savingsBalance,
    summaries: data.summaries,
  };
}

/**
 * Find 1-based row index by ID in column A, or -1 if not found.
 */
function findRowById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === id) {
      return i + 2;
    }
  }
  return -1;
}

/**
 * Delete a transaction by ID from Expenses, Income, or Savings.
 */
function deleteTransaction_(payload) {
  const id = String(payload.id || '').trim();
  if (!id) {
    throw new Error('Transaction ID is required for deletion.');
  }

  const { expensesSheet, incomeSheet, savingsSheet } = initSheets_();
  const preferredType = String(payload.type || '').trim().toLowerCase();

  const targets = [
    { type: 'expense', sheet: expensesSheet },
    { type: 'income', sheet: incomeSheet },
    { type: 'savings', sheet: savingsSheet },
  ];
  if (preferredType) {
    targets.sort((a, b) => (a.type === preferredType ? -1 : b.type === preferredType ? 1 : 0));
  }

  let deletedType = null;
  for (let i = 0; i < targets.length; i++) {
    const row = findRowById_(targets[i].sheet, id);
    if (row !== -1) {
      targets[i].sheet.deleteRow(row);
      deletedType = targets[i].type;
      break;
    }
  }

  if (!deletedType) {
    return {
      ok: false,
      error: 'Transaction not found: ' + id,
    };
  }

  const data = readAllData_();
  return {
    ok: true,
    deletedId: id,
    type: deletedType,
    savingsBalance: data.savingsBalance,
    summaries: data.summaries,
  };
}

/**
 * Build a JSON ContentService response.
 */
function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Parse incoming POST body (supports text/plain JSON to avoid CORS preflight).
 */
function parsePostPayload_(e) {
  if (e && e.postData && e.postData.contents) {
    return JSON.parse(e.postData.contents);
  }
  if (e && e.parameter && e.parameter.payload) {
    return JSON.parse(e.parameter.payload);
  }
  if (e && e.parameter) {
    return e.parameter;
  }
  return {};
}

/**
 * HTTP GET handler — fetches transactions and calculated summaries.
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'getAll';

    if (action === 'health') {
      initSheets_();
      return jsonResponse_({
        ok: true,
        status: 'healthy',
        currency: 'BDT',
        symbol: '৳',
        serverTime: new Date().toISOString(),
      });
    }

    const data = readAllData_();
    return jsonResponse_({
      ok: true,
      currency: 'BDT',
      symbol: '৳',
      expenses: data.expenses,
      income: data.income,
      savings: data.savings,
      savingsBalance: data.savingsBalance,
      categories: data.categories,
      summaries: data.summaries,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

/**
 * HTTP POST handler — creates or deletes transactions under script lock.
 * Client sends Content-Type: text/plain;charset=utf-8 to bypass CORS preflight.
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const payload = parsePostPayload_(e);
    const action = String(payload.action || '').trim();

    let result;
    switch (action) {
      case 'addExpense':
        result = addExpense_(payload);
        break;
      case 'addIncome':
        result = addIncome_(payload);
        break;
      case 'addSavings':
        result = addSavings_(payload);
        break;
      case 'deleteTransaction':
        result = deleteTransaction_(payload);
        break;
      case 'getAll': {
        const data = readAllData_();
        result = {
          ok: true,
          currency: 'BDT',
          symbol: '৳',
          expenses: data.expenses,
          income: data.income,
          savings: data.savings,
          savingsBalance: data.savingsBalance,
          categories: data.categories,
          summaries: data.summaries,
          serverTime: new Date().toISOString(),
        };
        break;
      }
      default:
        result = { ok: false, error: 'Unknown action: ' + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {
      // Ignore if lock was never acquired
    }
  }
}
