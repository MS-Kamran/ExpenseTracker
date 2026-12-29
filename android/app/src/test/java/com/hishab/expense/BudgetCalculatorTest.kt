package com.hishab.expense

import com.hishab.expense.domain.BudgetCalculator
import com.hishab.expense.domain.BudgetConfig
import com.hishab.expense.domain.LedgerDateScope
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class BudgetCalculatorTest {

    private val dec29 = LocalDate.of(2026, 12, 29) // 31 days in December

    @Test
    fun unifiedBudgetDerivesDailyAllowanceFromMonthlyRule() {
        val config = BudgetConfig(alertsEnabled = true, expenseLimitPct = 31.0, monthlyIncomeGoal = 0.0)
        val txs = listOf(
            Transaction("i1", "2026-12-01T10:00:00Z", "2026-12-01", 31_000.0, TxType.INCOME, source = "Salary", paymentMethod = "Bank Transfer"),
            Transaction("e1", "2026-12-29T08:00:00Z", "2026-12-29", 250.0, TxType.EXPENSE, category = "Food", paymentMethod = "bKash")
        )
        val snap = BudgetCalculator.computeDashboard(txs, config, dec29)
        // 31% of 31,000 = 9,610 / 31 days = 310.00 daily allowance
        assertEquals(9610.0, snap.today.monthlyExpenseCap, 0.01)
        assertEquals(310.0, snap.today.dailyAllowance, 0.01)
        assertEquals(60.0, snap.today.remaining, 0.01)
        assertFalse(snap.today.isOverCap)
        assertFalse(snap.month.isOverCap)
    }

    @Test
    fun overDailyAllowanceFlagsCalmAlertWithoutHardcodedTwentyPercentClash() {
        // User chose 50% expense cap on 31,000 => daily allowance = 500
        val config = BudgetConfig(alertsEnabled = true, expenseLimitPct = 50.0)
        val txs = listOf(
            Transaction("i1", "2026-12-01T10:00:00Z", "2026-12-01", 31_000.0, TxType.INCOME, source = "Salary", paymentMethod = "Bank Transfer"),
            Transaction("e1", "2026-12-29T09:00:00Z", "2026-12-29", 400.0, TxType.EXPENSE, category = "Food", paymentMethod = "Cash")
        )
        // Under old buggy app, 400 > 20% daily (206.67) triggered harsh red alert!
        // Under unified rule, 400 <= 500 => NOT over cap!
        val under = BudgetCalculator.computeDashboard(txs, config, dec29)
        assertFalse(under.today.isOverCap)

        val over = BudgetCalculator.computeDashboard(
            txs + Transaction("e2", "2026-12-29T13:00:00Z", "2026-12-29", 150.0, TxType.EXPENSE, category = "Food", paymentMethod = "Cash"),
            config,
            dec29
        )
        assertTrue(over.today.isOverCap)
        assertEquals(50.0, over.today.overBy, 0.01)
    }

    @Test
    fun walletBalancesIncludeSavingsDepositsAndWithdrawals() {
        val txs = listOf(
            Transaction("i1", "2026-12-01T00:00:00Z", "2026-12-01", 10_000.0, TxType.INCOME, source = "Salary", paymentMethod = "Bank Transfer"),
            Transaction("e1", "2026-12-05T00:00:00Z", "2026-12-05", 1_500.0, TxType.EXPENSE, category = "Bills & Utilities", paymentMethod = "Bank Transfer"),
            Transaction("s1", "2026-12-06T00:00:00Z", "2026-12-06", 3_000.0, TxType.SAVINGS, savingsAction = SavingsAction.DEPOSIT, paymentMethod = "Bank Transfer"),
            Transaction("s2", "2026-12-08T00:00:00Z", "2026-12-08", 500.0, TxType.SAVINGS, savingsAction = SavingsAction.WITHDRAW, paymentMethod = "Bank Transfer")
        )
        val snap = BudgetCalculator.computeDashboard(txs, BudgetConfig(), dec29)
        val bank = snap.wallets.first { it.method == "Bank Transfer" }
        // 10,000 - 1,500 - 3,000 + 500 = 6,000
        assertEquals(6_000.0, bank.balance, 0.01)
        assertEquals(2_500.0, snap.vaultBalance, 0.01)
    }

    @Test
    fun streakDoesNotAwardFakeDaysBeforeFirstLoggedEntryOrBorrowBaselineForPastMonths() {
        val config = BudgetConfig(alertsEnabled = true, expenseLimitPct = 30.0, monthlyIncomeGoal = 30_000.0)
        // Only logged income on Dec 27 (3 days ago)
        val txs = listOf(
            Transaction("i1", "2026-12-27T10:00:00Z", "2026-12-27", 31_000.0, TxType.INCOME, source = "Salary", paymentMethod = "Cash"),
            Transaction("e1", "2026-12-28T10:00:00Z", "2026-12-28", 100.0, TxType.EXPENSE, category = "Food", paymentMethod = "Cash")
        )
        val streak = BudgetCalculator.computeStreak(txs, config, dec29)
        // Should only count Dec 27, Dec 28, Dec 29 => 3 days (NOT 29 days!)
        assertEquals(3, streak.currentStreak)
        assertEquals(3, streak.bestStreak)
    }

    @Test
    fun ledgerFilteringSupportsScopeTypeWalletAndSearch() {
        val txs = listOf(
            Transaction("1", "t1", "2026-12-29", 240.0, TxType.EXPENSE, category = "Food", note = "Lunch", paymentMethod = "bKash"),
            Transaction("2", "t2", "2026-12-25", 1000.0, TxType.EXPENSE, category = "Bills & Utilities", note = "Wifi", paymentMethod = "Nagad"),
            Transaction("3", "t3", "2026-11-15", 5000.0, TxType.INCOME, source = "Bonus", paymentMethod = "bKash")
        )
        val week = BudgetCalculator.filterLedger(txs, LedgerDateScope.WEEK, null, null, "", dec29)
        assertEquals(2, week.size)

        val bkashExp = BudgetCalculator.filterLedger(txs, LedgerDateScope.ALL, TxType.EXPENSE, "bKash", "lunch", dec29)
        assertEquals(1, bkashExp.size)
        assertEquals("1", bkashExp.first().id)
    }
}
