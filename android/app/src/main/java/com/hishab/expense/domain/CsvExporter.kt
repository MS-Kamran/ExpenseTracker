package com.hishab.expense.domain

/**
 * Generates RFC-4180 CSV with spreadsheet formula-injection neutralization
 * so opening exported backups in Excel or Google Sheets is safe.
 */
object CsvExporter {

    fun sanitizeFormula(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return ""
        val first = trimmed[0]
        return if (first in charArrayOf('=', '+', '-', '@', '\t', '\r')) {
            "'$trimmed"
        } else {
            trimmed
        }
    }

    private fun escapeCell(raw: String): String {
        val safe = sanitizeFormula(raw)
        val escaped = safe.replace("\"", "\"\"")
        return "\"$escaped\""
    }

    fun export(transactions: List<Transaction>): String {
        val sb = StringBuilder()
        sb.appendLine("ID,Timestamp,Date,Type,Category_Or_Source,Action,Note,Amount_BDT,Payment_Method")
        transactions
            .sortedWith(compareByDescending<Transaction> { it.date }.thenByDescending { it.timestamp })
            .forEach { tx ->
                val catOrSource = when (tx.type) {
                    TxType.EXPENSE -> tx.category
                    TxType.INCOME -> tx.source
                    TxType.SAVINGS -> "Savings"
                }
                val action = if (tx.type == TxType.SAVINGS) tx.savingsAction.wire else ""
                sb.append(escapeCell(tx.id)).append(',')
                    .append(escapeCell(tx.timestamp)).append(',')
                    .append(escapeCell(tx.date)).append(',')
                    .append(escapeCell(tx.type.wire)).append(',')
                    .append(escapeCell(catOrSource)).append(',')
                    .append(escapeCell(action)).append(',')
                    .append(escapeCell(tx.note)).append(',')
                    .append(CurrencyFormatter.formatPlainAmount(tx.amount).ifBlank { "0" }).append(',')
                    .append(escapeCell(tx.paymentMethod))
                    .appendLine()
            }
        return sb.toString()
    }
}
