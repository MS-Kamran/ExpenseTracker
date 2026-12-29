package com.hishab.expense.domain

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

object CurrencyFormatter {
    private val symbols = DecimalFormatSymbols(Locale.US)
    private val intFmt = DecimalFormat("#,##0", symbols)
    private val decFmt = DecimalFormat("#,##0.00", symbols)

    fun format(amount: Double, signed: Boolean = false, compact: Boolean = false): String {
        val safe = if (amount.isFinite()) amount else 0.0
        val absVal = abs(safe)

        val numStr = when {
            compact && absVal >= 1_000_000.0 -> {
                val m = absVal / 1_000_000.0
                if (abs(m - m.roundToLong()) < 0.05) "${m.roundToLong()}M" else String.format(Locale.US, "%.1fM", m)
            }
            compact && absVal >= 1_000.0 -> {
                val k = absVal / 1_000.0
                if (abs(k - k.roundToLong()) < 0.05) "${k.roundToLong()}k" else String.format(Locale.US, "%.1fk", k)
            }
            abs(absVal - absVal.roundToLong()) > 0.005 -> decFmt.format(absVal)
            else -> intFmt.format(absVal.roundToLong())
        }

        val sym = AppDefaults.CURRENCY_SYMBOL
        return when {
            signed && safe >= 0.0 -> "+$sym$numStr"
            signed && safe < 0.0 -> "−$sym$numStr"
            safe < 0.0 -> "−$sym$numStr"
            else -> "$sym$numStr"
        }
    }

    fun formatPlainAmount(amount: Double): String {
        val safe = if (amount.isFinite() && amount > 0.0) amount else return ""
        val rounded = (safe * 100.0).roundToLong() / 100.0
        return if (abs(rounded - rounded.roundToLong()) < 0.001) {
            rounded.roundToLong().toString()
        } else {
            String.format(Locale.US, "%.2f", rounded)
        }
    }
}

object DateHelper {
    private val isoFmt = DateTimeFormatter.ISO_LOCAL_DATE
    private val shortFmt = DateTimeFormatter.ofPattern("MMM d", Locale.US)
    private val groupFmt = DateTimeFormatter.ofPattern("EEE, MMM d", Locale.US)
    private val groupYearFmt = DateTimeFormatter.ofPattern("EEE, MMM d, yyyy", Locale.US)
    private val monthNameFmt = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.US)

    fun normalizeIsoDate(raw: String?, fallback: LocalDate = LocalDate.now()): String {
        val str = raw?.trim().orEmpty()
        if (str.length >= 10) {
            val prefix = str.substring(0, 10)
            runCatching { LocalDate.parse(prefix, isoFmt) }.getOrNull()?.let {
                return it.format(isoFmt)
            }
        }
        return fallback.format(isoFmt)
    }

    fun parseLocalDate(iso: String, fallback: LocalDate = LocalDate.now()): LocalDate =
        runCatching { LocalDate.parse(normalizeIsoDate(iso, fallback), isoFmt) }.getOrDefault(fallback)

    fun shortDate(iso: String): String =
        parseLocalDate(iso).format(shortFmt)

    fun monthTitle(today: LocalDate = LocalDate.now()): String =
        today.format(monthNameFmt)

    fun groupHeader(iso: String, today: LocalDate = LocalDate.now()): String {
        val date = parseLocalDate(iso, today)
        return when (date) {
            today -> "Today · ${date.format(shortFmt)}"
            today.minusDays(1) -> "Yesterday · ${date.format(shortFmt)}"
            else -> if (date.year == today.year) date.format(groupFmt) else date.format(groupYearFmt)
        }
    }
}
