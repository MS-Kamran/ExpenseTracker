package com.hishab.expense

import com.hishab.expense.domain.CurrencyFormatter
import com.hishab.expense.domain.DateHelper
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

class CurrencyAndDateTest {

    @Test
    fun formatsBdtCurrencyWithSignAndCompact() {
        assertEquals("৳0", CurrencyFormatter.format(0.0))
        assertEquals("৳420", CurrencyFormatter.format(420.0))
        assertEquals("৳1,250.50", CurrencyFormatter.format(1250.5))
        assertEquals("+৳45,000", CurrencyFormatter.format(45000.0, signed = true))
        assertEquals("−৳240", CurrencyFormatter.format(-240.0))
        assertEquals("৳12.5k", CurrencyFormatter.format(12500.0, compact = true))
        assertEquals("৳1.5M", CurrencyFormatter.format(1_500_000.0, compact = true))
    }

    @Test
    fun normalizesIsoDatesAndGroupHeaders() {
        val today = LocalDate.of(2026, 12, 29)
        assertEquals("2026-12-29", DateHelper.normalizeIsoDate("2026-12-29T10:15:00Z", today))
        assertEquals("Today · Dec 29", DateHelper.groupHeader("2026-12-29", today))
        assertEquals("Yesterday · Dec 28", DateHelper.groupHeader("2026-12-28", today))
        assertEquals("2026-12-29", DateHelper.normalizeIsoDate("not-a-date", today))
    }
}
