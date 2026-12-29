package com.hishab.expense

import com.hishab.expense.domain.CsvExporter
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CsvExporterTest {

    @Test
    fun neutralizesSpreadsheetFormulaInjection() {
        assertEquals("'=SUM(A1:A5)", CsvExporter.sanitizeFormula("=SUM(A1:A5)"))
        assertEquals("'+cmd", CsvExporter.sanitizeFormula("+cmd"))
        assertEquals("'-100", CsvExporter.sanitizeFormula("-100"))
        assertEquals("'@evil", CsvExporter.sanitizeFormula("@evil"))
        assertEquals("Normal Lunch", CsvExporter.sanitizeFormula("Normal Lunch"))
    }

    @Test
    fun escapesQuotesCommasAndFormatsHeaders() {
        val csv = CsvExporter.export(
            listOf(
                Transaction(
                    id = "exp_1",
                    timestamp = "2026-12-29T10:00:00Z",
                    date = "2026-12-29",
                    amount = 240.0,
                    type = TxType.EXPENSE,
                    category = "Food",
                    note = "=1+1, \"quoted\"",
                    paymentMethod = "bKash"
                )
            )
        )
        assertTrue(csv.startsWith("ID,Timestamp,Date,Type,Category_Or_Source,Action,Note,Amount_BDT,Payment_Method"))
        assertTrue(csv.contains("\"'=1+1, \"\"quoted\"\"\""))
        assertTrue(csv.contains(",240,"))
    }
}
