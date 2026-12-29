package com.hishab.expense.domain

import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToLong

/**
 * Unified financial engine fixing the audit's core conflicts:
 * 1. ONE single budget rule drives both monthly cap AND daily allowance (no 20% vs 30% clash).
 * 2. Wallet balances account for Savings deposits & withdrawals when Payment_Method is present.
 * 3. Streak only counts real days after the earliest logged activity with income (no fake XP).
 */
object BudgetCalculator {

    private fun round2(v: Double): Double = (v * 100.0).roundToLong() / 100.0

    fun computeDashboard(
        transactions: List<Transaction>,
        config: BudgetConfig,
        today: LocalDate = LocalDate.now()
    ): DashboardSnapshot {
        val todayIso = today.toString()
        val monthPrefix = todayIso.substring(0, 7)

        val monthTx = transactions.filter { it.date.startsWith(monthPrefix) }
        val monthIncomeRaw = round2(monthTx.filter { it.type == TxType.INCOME }.sumOf { it.amount })
        val monthSpent = round2(monthTx.filter { it.type == TxType.EXPENSE }.sumOf { it.amount })
        val monthSavDeposits = round2(
            monthTx.filter { it.type == TxType.SAVINGS && it.savingsAction == SavingsAction.DEPOSIT }.sumOf { it.amount }
        )
        val monthSavWithdrawals = round2(
            monthTx.filter { it.type == TxType.SAVINGS && it.savingsAction == SavingsAction.WITHDRAW }.sumOf { it.amount }
        )
        val monthNetSavings = round2(monthSavDeposits - monthSavWithdrawals)

        val usingBaseline = monthIncomeRaw <= 0.0 && config.monthlyIncomeGoal > 0.0
        val effectiveIncome = if (monthIncomeRaw > 0.0) monthIncomeRaw else config.monthlyIncomeGoal.coerceAtLeast(0.0)
        val hasIncome = effectiveIncome > 0.0

        val expenseCapPct = config.clampedExpensePct
        val monthCap = round2(effectiveIncome * (expenseCapPct / 100.0))
        val daysInMonth = max(1, today.lengthOfMonth())
        val dailyAllowance = round2(monthCap / daysInMonth.toDouble())

        val spendableIncome = round2(monthIncomeRaw - monthSavDeposits + monthSavWithdrawals)
        val netBalance = round2(spendableIncome - monthSpent)
        val monthExpenseRatio = if (hasIncome) (monthSpent / effectiveIncome) * 100.0 else 0.0
        val monthSavingsRate = if (hasIncome) (monthNetSavings / effectiveIncome) * 100.0 else 0.0
        val monthOverCap = config.alertsEnabled && hasIncome && monthSpent > monthCap + 0.005

        val todaySpent = round2(
            transactions.filter { it.type == TxType.EXPENSE && it.date == todayIso }.sumOf { it.amount }
        )
        val dailyRatio = when {
            dailyAllowance > 0.0 -> (todaySpent / dailyAllowance) * 100.0
            todaySpent > 0.0 -> 100.0
            else -> 0.0
        }
        val dayOver = config.alertsEnabled && hasIncome && dailyAllowance > 0.0 && todaySpent > dailyAllowance + 0.005
        val dayNear = config.alertsEnabled && !dayOver && hasIncome && dailyAllowance > 0.0 && todaySpent >= dailyAllowance * 0.85

        val dailySummary = DailyAllowanceSummary(
            date = todayIso,
            hasIncome = hasIncome,
            usingBaseline = usingBaseline,
            monthlyIncome = effectiveIncome,
            monthlyExpenseCap = monthCap,
            dailyAllowance = dailyAllowance,
            daySpent = todaySpent,
            remaining = round2((dailyAllowance - todaySpent).coerceAtLeast(0.0)),
            overBy = round2((todaySpent - dailyAllowance).coerceAtLeast(0.0)),
            ratioPct = round2(dailyRatio),
            isNearCap = dayNear,
            isOverCap = dayOver
        )

        val monthSummary = MonthSummary(
            monthPrefix = monthPrefix,
            rawIncome = monthIncomeRaw,
            effectiveIncome = effectiveIncome,
            usingBaseline = usingBaseline,
            totalSpent = monthSpent,
            savingsDeposits = monthSavDeposits,
            savingsWithdrawals = monthSavWithdrawals,
            netSavings = monthNetSavings,
            spendableIncome = spendableIncome,
            netBalance = netBalance,
            expenseCapAmount = monthCap,
            expenseRatioPct = round2(monthExpenseRatio),
            savingsRatePct = round2(monthSavingsRate),
            isOverCap = monthOverCap
        )

        val vaultBalance = round2(
            transactions.filter { it.type == TxType.SAVINGS }.sumOf {
                if (it.savingsAction == SavingsAction.WITHDRAW) -it.amount else it.amount
            }
        )

        val wallets = computeWallets(transactions, monthTx)
        val categorySlices = computeCategorySlices(monthTx.filter { it.type == TxType.EXPENSE })
        val last7DayBars = computeLast7DayBars(transactions, dailyAllowance, config.alertsEnabled && hasIncome, today)
        val streak = computeStreak(transactions, config, today)

        val recentToday = transactions
            .filter { it.date == todayIso }
            .sortedWith(compareByDescending<Transaction> { it.timestamp }.thenByDescending { it.id })
            .take(5)

        return DashboardSnapshot(
            today = dailySummary,
            month = monthSummary,
            vaultBalance = vaultBalance,
            wallets = wallets,
            categorySlices = categorySlices,
            last7DayBars = last7DayBars,
            streak = streak,
            recentToday = recentToday
        )
    }

    fun computeWallets(allTransactions: List<Transaction>, periodTransactions: List<Transaction>): List<WalletSummary> {
        data class Acc(var periodSpent: Double = 0.0, var allIn: Double = 0.0, var allOut: Double = 0.0, var count: Int = 0)

        val map = LinkedHashMap<String, Acc>()
        AppDefaults.PAYMENT_METHODS.forEach { map[it] = Acc() }

        periodTransactions.forEach { tx ->
            if (tx.type != TxType.EXPENSE) return@forEach
            val m = AppDefaults.normalizePaymentMethod(tx.paymentMethod)
            if (m.isEmpty()) return@forEach
            val acc = map.getOrPut(m) { Acc() }
            acc.periodSpent += tx.amount
            acc.count += 1
        }

        allTransactions.forEach { tx ->
            val m = AppDefaults.normalizePaymentMethod(tx.paymentMethod)
            if (m.isEmpty()) return@forEach
            val acc = map.getOrPut(m) { Acc() }
            when (tx.type) {
                TxType.INCOME -> acc.allIn += tx.amount
                TxType.EXPENSE -> acc.allOut += tx.amount
                TxType.SAVINGS -> {
                    // Saving deducts from wallet; withdrawing puts money back into wallet
                    if (tx.savingsAction == SavingsAction.DEPOSIT) acc.allOut += tx.amount
                    else acc.allIn += tx.amount
                }
            }
        }

        return map.entries.map { (method, acc) ->
            WalletSummary(
                method = method,
                shortLabel = AppDefaults.shortMethodLabel(method),
                periodSpent = round2(acc.periodSpent),
                allTimeIn = round2(acc.allIn),
                allTimeOut = round2(acc.allOut),
                balance = round2(acc.allIn - acc.allOut),
                txCount = acc.count
            )
        }
    }

    fun computeCategorySlices(expenses: List<Transaction>): List<CategorySlice> {
        val total = expenses.sumOf { it.amount }
        if (total <= 0.0) return emptyList()
        val grouped = expenses.groupBy { it.category.ifBlank { "Other" } }
            .mapValues { (_, list) -> round2(list.sumOf { it.amount }) }
            .entries
            .sortedByDescending { it.value }

        return grouped.map { (cat, amt) ->
            CategorySlice(
                category = cat,
                amount = amt,
                pct = round2((amt / total) * 100.0)
            )
        }
    }

    fun computeLast7DayBars(
        transactions: List<Transaction>,
        dailyAllowance: Double,
        capActive: Boolean,
        today: LocalDate
    ): List<DayBarPoint> {
        val spentByDate = transactions
            .filter { it.type == TxType.EXPENSE }
            .groupBy { it.date }
            .mapValues { (_, list) -> round2(list.sumOf { it.amount }) }

        return (6 downTo 0).map { offset ->
            val date = today.minusDays(offset.toLong())
            val iso = date.toString()
            val spent = spentByDate[iso] ?: 0.0
            val label = if (offset == 0) "Now" else date.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.US)
            DayBarPoint(
                date = iso,
                label = label,
                amount = spent,
                isOverCap = capActive && dailyAllowance > 0.0 && spent > dailyAllowance + 0.005
            )
        }
    }

    fun computeStreak(
        transactions: List<Transaction>,
        config: BudgetConfig,
        today: LocalDate
    ): StreakSummary {
        if (transactions.isEmpty()) {
            return StreakSummary(
                currentStreak = 0,
                bestStreak = 0,
                last7Days = (6 downTo 0).map { off ->
                    val d = today.minusDays(off.toLong())
                    StreakDay(
                        date = d.toString(),
                        label = d.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.US),
                        withinCap = true,
                        hasData = false
                    )
                }
            )
        }

        val spentByDate = transactions
            .filter { it.type == TxType.EXPENSE }
            .groupBy { it.date }
            .mapValues { (_, list) -> list.sumOf { it.amount } }

        val incomeByMonth = transactions
            .filter { it.type == TxType.INCOME }
            .groupBy { it.date.take(7) }
            .mapValues { (_, list) -> list.sumOf { it.amount } }

        // Only start counting from the earliest actual transaction date (capped to 60-day lookback)
        val earliestLogged = transactions
            .mapNotNull { runCatching { LocalDate.parse(it.date) }.getOrNull() }
            .filter { !it.isAfter(today) }
            .minOrNull() ?: today

        val windowStart = maxOf(earliestLogged, today.minusDays(59))

        var current = 0
        var best = 0
        val dayOkMap = mutableMapOf<String, Pair<Boolean, Boolean>>() // date -> (hasData, withinCap)

        var cursor = windowStart
        while (!cursor.isAfter(today)) {
            val iso = cursor.toString()
            val monthKey = iso.take(7)
            val loggedMonthIncome = incomeByMonth[monthKey] ?: 0.0
            // Never borrow today's baseline for older months that have no logged income
            val monthIncome = if (loggedMonthIncome > 0.0) {
                loggedMonthIncome
            } else if (monthKey == today.toString().take(7)) {
                config.monthlyIncomeGoal.coerceAtLeast(0.0)
            } else {
                0.0
            }

            if (monthIncome <= 0.0) {
                dayOkMap[iso] = false to true
            } else {
                val dailyCap = (monthIncome * (config.clampedExpensePct / 100.0)) / max(1, cursor.lengthOfMonth())
                val spent = spentByDate[iso] ?: 0.0
                val ok = spent <= dailyCap + 0.005
                dayOkMap[iso] = true to ok
                if (ok) {
                    current++
                    if (current > best) best = current
                } else {
                    current = 0
                }
            }
            cursor = cursor.plusDays(1)
        }

        val last7 = (6 downTo 0).map { offset ->
            val d = today.minusDays(offset.toLong())
            val iso = d.toString()
            val pair = dayOkMap[iso] ?: (false to true)
            StreakDay(
                date = iso,
                label = d.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.US),
                withinCap = pair.second,
                hasData = pair.first
            )
        }

        return StreakSummary(
            currentStreak = current,
            bestStreak = best,
            last7Days = last7
        )
    }

    fun filterLedger(
        transactions: List<Transaction>,
        scope: LedgerDateScope,
        typeFilter: TxType?,
        walletFilter: String?,
        query: String,
        today: LocalDate = LocalDate.now()
    ): List<Transaction> {
        val todayIso = today.toString()
        val weekStartIso = today.minusDays(6).toString()
        val monthPrefix = todayIso.take(7)
        val q = query.trim().lowercase()

        return transactions.filter { tx ->
            val dateMatch = when (scope) {
                LedgerDateScope.ALL -> true
                LedgerDateScope.TODAY -> tx.date == todayIso
                LedgerDateScope.WEEK -> tx.date in weekStartIso..todayIso
                LedgerDateScope.MONTH -> tx.date.startsWith(monthPrefix)
            }
            if (!dateMatch) return@filter false
            if (typeFilter != null && tx.type != typeFilter) return@filter false
            if (!walletFilter.isNullOrBlank()) {
                val normalizedFilter = AppDefaults.normalizePaymentMethod(walletFilter)
                if (!AppDefaults.normalizePaymentMethod(tx.paymentMethod).equals(normalizedFilter, ignoreCase = true)) {
                    return@filter false
                }
            }
            if (q.isNotEmpty()) {
                val hay = "${tx.displayTitle} ${tx.displayCategory} ${tx.note} ${tx.paymentMethod} ${tx.amount}".lowercase()
                if (!hay.contains(q)) return@filter false
            }
            true
        }.sortedWith(compareByDescending<Transaction> { it.date }.thenByDescending { it.timestamp })
    }
}
