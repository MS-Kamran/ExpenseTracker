package com.hishab.expense.data.remote

import com.hishab.expense.domain.AppDefaults
import com.hishab.expense.domain.DateHelper
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import kotlinx.serialization.Serializable

@Serializable
data class ExpenseDto(
    val id: String = "",
    val timestamp: String = "",
    val date: String = "",
    val category: String = "Other",
    val note: String = "",
    val amount: Double = 0.0,
    val paymentMethod: String = ""
) {
    fun toDomain(): Transaction? {
        if (id.isBlank() || amount <= 0.0) return null
        return Transaction(
            id = id.trim(),
            timestamp = timestamp.ifBlank { date },
            date = DateHelper.normalizeIsoDate(date),
            amount = amount,
            type = TxType.EXPENSE,
            category = category.ifBlank { "Other" }.trim(),
            note = note.trim(),
            paymentMethod = AppDefaults.normalizePaymentMethod(paymentMethod)
        )
    }
}

@Serializable
data class IncomeDto(
    val id: String = "",
    val timestamp: String = "",
    val date: String = "",
    val source: String = "Salary",
    val amount: Double = 0.0,
    val paymentMethod: String = ""
) {
    fun toDomain(): Transaction? {
        if (id.isBlank() || amount <= 0.0) return null
        return Transaction(
            id = id.trim(),
            timestamp = timestamp.ifBlank { date },
            date = DateHelper.normalizeIsoDate(date),
            amount = amount,
            type = TxType.INCOME,
            source = source.ifBlank { "Salary" }.trim(),
            paymentMethod = AppDefaults.normalizePaymentMethod(paymentMethod)
        )
    }
}

@Serializable
data class SavingsDto(
    val id: String = "",
    val timestamp: String = "",
    val date: String = "",
    val savingsAction: String = "deposit",
    val note: String = "",
    val amount: Double = 0.0,
    val paymentMethod: String = ""
) {
    fun toDomain(): Transaction? {
        if (id.isBlank() || amount <= 0.0) return null
        return Transaction(
            id = id.trim(),
            timestamp = timestamp.ifBlank { date },
            date = DateHelper.normalizeIsoDate(date),
            amount = amount,
            type = TxType.SAVINGS,
            note = note.trim(),
            paymentMethod = AppDefaults.normalizePaymentMethod(paymentMethod),
            savingsAction = SavingsAction.fromWire(savingsAction)
        )
    }
}

@Serializable
data class GetAllResponseDto(
    val ok: Boolean = false,
    val version: String = "1.0",
    val error: String = "",
    val code: Int = 0,
    val expenses: List<ExpenseDto> = emptyList(),
    val income: List<IncomeDto> = emptyList(),
    val savings: List<SavingsDto> = emptyList(),
    val categories: List<String> = emptyList(),
    val settings: Map<String, String> = emptyMap(),
    val serverTime: String = ""
)

@Serializable
data class MutationResponseDto(
    val ok: Boolean = false,
    val duplicate: Boolean = false,
    val error: String = "",
    val code: Int = 0,
    val deletedId: String = ""
)

@Serializable
data class PendingMutationPayload(
    val action: String,
    val id: String = "",
    val timestamp: String = "",
    val date: String = "",
    val type: String = "",
    val category: String = "",
    val source: String = "",
    val note: String = "",
    val amount: Double = 0.0,
    val paymentMethod: String = "",
    val savingsAction: String = "",
    val settings: Map<String, String> = emptyMap()
)
