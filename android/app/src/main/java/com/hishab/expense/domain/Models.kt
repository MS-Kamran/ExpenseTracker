package com.hishab.expense.domain

enum class TxType(val wire: String) {
    EXPENSE("expense"),
    INCOME("income"),
    SAVINGS("savings");

    companion object {
        fun fromWire(raw: String?): TxType = when (raw?.trim()?.lowercase()) {
            "income" -> INCOME
            "savings" -> SAVINGS
            else -> EXPENSE
        }
    }
}

enum class SavingsAction(val wire: String) {
    DEPOSIT("deposit"),
    WITHDRAW("withdraw");

    companion object {
        fun fromWire(raw: String?): SavingsAction =
            if (raw?.trim()?.lowercase() == "withdraw") WITHDRAW else DEPOSIT
    }
}

enum class ThemeMode(val wire: String) {
    DARK("dark"),
    LIGHT("light"),
    SYSTEM("system");

    companion object {
        fun fromWire(raw: String?): ThemeMode = when (raw?.trim()?.lowercase()) {
            "light" -> LIGHT
            "system" -> SYSTEM
            else -> DARK
        }
    }
}

enum class LedgerDateScope(val label: String) {
    ALL("All"),
    TODAY("Today"),
    WEEK("7 Days"),
    MONTH("Month")
}

data class Transaction(
    val id: String,
    val timestamp: String,
    val date: String, // YYYY-MM-DD
    val amount: Double,
    val type: TxType,
    val category: String = "",      // expense
    val source: String = "",        // income
    val note: String = "",          // expense & savings
    val paymentMethod: String = "", // Cash, bKash, Nagad, Card, Bank Transfer, Other MFS
    val savingsAction: SavingsAction = SavingsAction.DEPOSIT,
    val isPendingSync: Boolean = false
) {
    val displayTitle: String
        get() = when (type) {
            TxType.EXPENSE -> note.ifBlank { category.ifBlank { "Expense" } }
            TxType.INCOME -> source.ifBlank { "Income" }
            TxType.SAVINGS -> note.ifBlank {
                if (savingsAction == SavingsAction.WITHDRAW) "Withdrawn to Income" else "Added to Vault"
            }
        }

    val displayCategory: String
        get() = when (type) {
            TxType.EXPENSE -> category.ifBlank { "Other" }
            TxType.INCOME -> source.ifBlank { "Salary" }
            TxType.SAVINGS -> if (savingsAction == SavingsAction.WITHDRAW) "Withdraw" else "Savings"
        }
}

data class BudgetConfig(
    val alertsEnabled: Boolean = true,
    val expenseLimitPct: Double = 30.0, // Unified single source of truth (1..95)
    val monthlyIncomeGoal: Double = 0.0 // Optional baseline when no monthly income logged
) {
    val clampedExpensePct: Double
        get() = expenseLimitPct.coerceIn(5.0, 95.0)
    val savingsGoalPct: Double
        get() = (100.0 - clampedExpensePct).coerceAtLeast(0.0)
}

data class DailyAllowanceSummary(
    val date: String,
    val hasIncome: Boolean,
    val usingBaseline: Boolean,
    val monthlyIncome: Double,
    val monthlyExpenseCap: Double,
    val dailyAllowance: Double,
    val daySpent: Double,
    val remaining: Double,
    val overBy: Double,
    val ratioPct: Double,
    val isNearCap: Boolean,
    val isOverCap: Boolean
)

data class MonthSummary(
    val monthPrefix: String,
    val rawIncome: Double,
    val effectiveIncome: Double,
    val usingBaseline: Boolean,
    val totalSpent: Double,
    val savingsDeposits: Double,
    val savingsWithdrawals: Double,
    val netSavings: Double,
    val spendableIncome: Double,
    val netBalance: Double,
    val expenseCapAmount: Double,
    val expenseRatioPct: Double,
    val savingsRatePct: Double,
    val isOverCap: Boolean
)

data class WalletSummary(
    val method: String,
    val shortLabel: String,
    val periodSpent: Double,
    val allTimeIn: Double,
    val allTimeOut: Double,
    val balance: Double,
    val txCount: Int
)

data class CategorySlice(
    val category: String,
    val amount: Double,
    val pct: Double
)

data class DayBarPoint(
    val date: String,
    val label: String,
    val amount: Double,
    val isOverCap: Boolean
)

data class StreakDay(
    val date: String,
    val label: String,
    val withinCap: Boolean,
    val hasData: Boolean
)

data class StreakSummary(
    val currentStreak: Int,
    val bestStreak: Int,
    val last7Days: List<StreakDay>
)

data class DashboardSnapshot(
    val today: DailyAllowanceSummary,
    val month: MonthSummary,
    val vaultBalance: Double,
    val wallets: List<WalletSummary>,
    val categorySlices: List<CategorySlice>,
    val last7DayBars: List<DayBarPoint>,
    val streak: StreakSummary,
    val recentToday: List<Transaction>
)

object AppDefaults {
    const val DEFAULT_APPS_SCRIPT_URL =
        "https://script.google.com/macros/s/AKfycbwS0CMbQww2G3cwDqSshu2ITP5vU3XWtU8lh0-abu9dzhFENj8xw90bIuUQBbOT_aDe4w/exec"

    const val CURRENCY_SYMBOL = "৳"

    val DEFAULT_CATEGORIES = listOf(
        "Food",
        "Transportation",
        "Bills & Utilities",
        "Shopping",
        "Health",
        "Entertainment",
        "Other"
    )

    val DEFAULT_INCOME_SOURCES = listOf(
        "Salary",
        "Freelance",
        "Bonus",
        "Business",
        "Other"
    )

    val PAYMENT_METHODS = listOf(
        "Cash",
        "bKash",
        "Nagad",
        "Card",
        "Bank Transfer",
        "Other MFS"
    )

    fun shortMethodLabel(method: String): String = when (normalizePaymentMethod(method)) {
        "Bank Transfer" -> "Bank"
        "Other MFS" -> "MFS"
        else -> normalizePaymentMethod(method).ifBlank { "Cash" }
    }

    fun normalizePaymentMethod(raw: String?, fallback: String = ""): String {
        val clean = raw?.trim().orEmpty()
        if (clean.isEmpty()) return fallback
        return when (clean.lowercase()) {
            "cash" -> "Cash"
            "bkash" -> "bKash"
            "nagad" -> "Nagad"
            "card" -> "Card"
            "bank transfer", "bank" -> "Bank Transfer"
            "other mfs", "mfs", "rocket", "upay" -> "Other MFS"
            else -> clean
        }
    }
}
