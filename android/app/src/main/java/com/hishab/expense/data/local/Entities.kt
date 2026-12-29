package com.hishab.expense.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType

@Entity(tableName = "transactions")
data class TransactionEntity(
    @PrimaryKey val id: String,
    val timestamp: String,
    val date: String,
    val amount: Double,
    val type: String, // expense | income | savings
    val category: String = "",
    val source: String = "",
    val note: String = "",
    val paymentMethod: String = "",
    val savingsAction: String = "deposit",
    val isPendingSync: Boolean = false
) {
    fun toDomain(): Transaction = Transaction(
        id = id,
        timestamp = timestamp,
        date = date,
        amount = amount,
        type = TxType.fromWire(type),
        category = category,
        source = source,
        note = note,
        paymentMethod = paymentMethod,
        savingsAction = SavingsAction.fromWire(savingsAction),
        isPendingSync = isPendingSync
    )

    companion object {
        fun fromDomain(tx: Transaction, pending: Boolean = tx.isPendingSync): TransactionEntity =
            TransactionEntity(
                id = tx.id,
                timestamp = tx.timestamp,
                date = tx.date,
                amount = tx.amount,
                type = tx.type.wire,
                category = tx.category,
                source = tx.source,
                note = tx.note,
                paymentMethod = tx.paymentMethod,
                savingsAction = tx.savingsAction.wire,
                isPendingSync = pending
            )
    }
}

@Entity(tableName = "pending_ops")
data class PendingOpEntity(
    @PrimaryKey(autoGenerate = true) val seqId: Long = 0L,
    val action: String,        // addExpense | addIncome | addSavings | updateTransaction | deleteTransaction | saveSettings
    val targetTxId: String,    // transaction id (empty for saveSettings)
    val payloadJson: String,   // serialized request payload without secret token (token injected at send time)
    val createdAtMs: Long,
    val retryCount: Int = 0
)
