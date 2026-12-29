package com.hishab.expense.data.sync

import com.hishab.expense.data.local.HishabDao
import com.hishab.expense.data.local.PendingOpEntity
import com.hishab.expense.data.local.SettingsStore
import com.hishab.expense.data.local.TransactionEntity
import com.hishab.expense.data.remote.PendingMutationPayload
import com.hishab.expense.data.remote.SheetApiException
import com.hishab.expense.data.remote.SheetsApiClient
import com.hishab.expense.data.remote.UnauthorizedSheetException
import com.hishab.expense.domain.BudgetConfig
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.time.Instant
import java.util.UUID

sealed class SyncResult {
    data class Success(val syncedCount: Int) : SyncResult()
    data class Error(val message: String, val isAuthError: Boolean = false) : SyncResult()
    data object Skipped : SyncResult()
}

/**
 * Offline-first repository backed by Room as single source of truth.
 * Guarantees:
 * - Zero data loss on Edit (atomic `updateTransaction` with safe v1 fallback)
 * - Pending Undo deletes are never prematurely flushed during background sync
 * - Idempotent pending ops queue so network retries never duplicate rows
 */
class HishabRepository(
    private val dao: HishabDao,
    private val settings: SettingsStore,
    private val api: SheetsApiClient,
    private val onScheduleBackgroundSync: () -> Unit = {},
    private val json: Json = Json { ignoreUnknownKeys = true }
) {
    private val syncMutex = Mutex()

    // IDs currently inside the user's 4s Undo snackbar window (never auto-committed by sync!)
    @Volatile
    private var undoProtectedIds: Set<String> = emptySet()

    val transactionsFlow: Flow<List<Transaction>> =
        dao.observeAll().map { list -> list.map { it.toDomain() } }

    val pendingCountFlow: Flow<Int> = dao.observePendingCount()

    fun generateId(type: TxType): String {
        val prefix = when (type) {
            TxType.INCOME -> "inc"
            TxType.SAVINGS -> "sav"
            TxType.EXPENSE -> "exp"
        }
        val short = UUID.randomUUID().toString().replace("-", "").take(10)
        return "${prefix}_${System.currentTimeMillis().toString(36)}_$short"
    }

    suspend fun addTransaction(tx: Transaction) {
        val clean = tx.copy(
            id = tx.id.ifBlank { generateId(tx.type) },
            timestamp = tx.timestamp.ifBlank { Instant.now().toString() },
            isPendingSync = true
        )
        dao.upsert(TransactionEntity.fromDomain(clean, pending = true))

        val action = when (clean.type) {
            TxType.INCOME -> "addIncome"
            TxType.SAVINGS -> "addSavings"
            TxType.EXPENSE -> "addExpense"
        }
        val payload = PendingMutationPayload(
            action = action,
            id = clean.id,
            timestamp = clean.timestamp,
            date = clean.date,
            type = clean.type.wire,
            category = clean.category,
            source = clean.source,
            note = clean.note,
            amount = clean.amount,
            paymentMethod = clean.paymentMethod,
            savingsAction = clean.savingsAction.wire
        )
        dao.enqueueOp(
            PendingOpEntity(
                action = action,
                targetTxId = clean.id,
                payloadJson = json.encodeToString(payload),
                createdAtMs = System.currentTimeMillis()
            )
        )
        onScheduleBackgroundSync()
    }

    suspend fun updateTransaction(oldTx: Transaction, updatedTx: Transaction) {
        val merged = updatedTx.copy(
            id = oldTx.id,
            timestamp = oldTx.timestamp,
            isPendingSync = true
        )
        dao.upsert(TransactionEntity.fromDomain(merged, pending = true))

        // If user edited a brand new offline entry that isn't even on the server yet, replace its queued add
        val pendingOps = dao.getPendingOpsOrdered()
        val hasUnsentAdd = pendingOps.any {
            it.targetTxId == oldTx.id && (it.action == "addExpense" || it.action == "addIncome" || it.action == "addSavings")
        }
        if (oldTx.type != merged.type) {
            // Safe cross-sheet type change: add new sheet entry first, then delete old sheet entry
            val newTx = merged.copy(id = generateId(merged.type))
            dao.deleteById(oldTx.id)
            dao.deletePendingOpsForTx(oldTx.id)
            addTransaction(newTx)
            if (!hasUnsentAdd) {
                val delPayload = PendingMutationPayload(
                    action = "deleteTransaction",
                    id = oldTx.id,
                    type = oldTx.type.wire
                )
                dao.enqueueOp(
                    PendingOpEntity(
                        action = "deleteTransaction",
                        targetTxId = oldTx.id,
                        payloadJson = json.encodeToString(delPayload),
                        createdAtMs = System.currentTimeMillis()
                    )
                )
            }
            onScheduleBackgroundSync()
            return
        }

        if (hasUnsentAdd) {
            dao.deletePendingOpsForTx(oldTx.id)
            val addAction = when (merged.type) {
                TxType.INCOME -> "addIncome"
                TxType.SAVINGS -> "addSavings"
                TxType.EXPENSE -> "addExpense"
            }
            val payload = PendingMutationPayload(
                action = addAction,
                id = merged.id,
                timestamp = merged.timestamp,
                date = merged.date,
                type = merged.type.wire,
                category = merged.category,
                source = merged.source,
                note = merged.note,
                amount = merged.amount,
                paymentMethod = merged.paymentMethod,
                savingsAction = merged.savingsAction.wire
            )
            dao.enqueueOp(
                PendingOpEntity(
                    action = addAction,
                    targetTxId = merged.id,
                    payloadJson = json.encodeToString(payload),
                    createdAtMs = System.currentTimeMillis()
                )
            )
        } else {
            // Queue atomic updateTransaction (server v1 fallback runs inside SheetsApiClient safely)
            val payload = PendingMutationPayload(
                action = "updateTransaction",
                id = merged.id,
                timestamp = merged.timestamp,
                date = merged.date,
                type = merged.type.wire,
                category = merged.category,
                source = merged.source,
                note = merged.note,
                amount = merged.amount,
                paymentMethod = merged.paymentMethod,
                savingsAction = merged.savingsAction.wire
            )
            dao.enqueueOp(
                PendingOpEntity(
                    action = "updateTransaction",
                    targetTxId = merged.id,
                    payloadJson = json.encodeToString(payload),
                    createdAtMs = System.currentTimeMillis()
                )
            )
        }
        onScheduleBackgroundSync()
    }

    /** Stage deletion locally and protect from sync resurrection while Undo snackbar is visible. */
    suspend fun stageDeleteForUndo(tx: Transaction) {
        undoProtectedIds = undoProtectedIds + tx.id
        dao.deleteById(tx.id)
    }

    /** Restore transaction if user tapped Undo within the snackbar window. */
    suspend fun restoreFromUndo(tx: Transaction) {
        undoProtectedIds = undoProtectedIds - tx.id
        dao.upsert(TransactionEntity.fromDomain(tx, pending = tx.isPendingSync))
    }

    /** Permanently commit a staged deletion to the Sheet queue after Undo window closes. */
    suspend fun commitDelete(tx: Transaction) {
        undoProtectedIds = undoProtectedIds - tx.id
        val pendingOps = dao.getPendingOpsOrdered()
        val hadOnlyUnsentAdd = pendingOps.any {
            it.targetTxId == tx.id && (it.action == "addExpense" || it.action == "addIncome" || it.action == "addSavings")
        }
        dao.deletePendingOpsForTx(tx.id)
        if (!hadOnlyUnsentAdd) {
            val payload = PendingMutationPayload(
                action = "deleteTransaction",
                id = tx.id,
                type = tx.type.wire
            )
            dao.enqueueOp(
                PendingOpEntity(
                    action = "deleteTransaction",
                    targetTxId = tx.id,
                    payloadJson = json.encodeToString(payload),
                    createdAtMs = System.currentTimeMillis()
                )
            )
            onScheduleBackgroundSync()
        }
    }

    suspend fun saveBudgetAndSync(config: BudgetConfig) {
        settings.updateBudgetConfig(config)
        val payload = PendingMutationPayload(
            action = "saveSettings",
            settings = mapOf(
                "alertsEnabled" to config.alertsEnabled.toString(),
                "expenseLimitPct" to config.clampedExpensePct.toString(),
                "monthlyIncomeGoal" to config.monthlyIncomeGoal.coerceAtLeast(0.0).toString()
            )
        )
        dao.enqueueOp(
            PendingOpEntity(
                action = "saveSettings",
                targetTxId = "",
                payloadJson = json.encodeToString(payload),
                createdAtMs = System.currentTimeMillis()
            )
        )
        onScheduleBackgroundSync()
    }

    suspend fun syncNow(): SyncResult = syncMutex.withLock {
        val url = settings.apiUrl.value.trim()
        if (url.isBlank()) return SyncResult.Skipped
        val token = settings.apiToken.value.trim()

        // 1. Flush queued mutations in strict FIFO order
        val ops = dao.getPendingOpsOrdered()
        for (op in ops) {
            try {
                val payload = json.decodeFromString<PendingMutationPayload>(op.payloadJson)
                if (op.action == "updateTransaction") {
                    val tx = Transaction(
                        id = payload.id,
                        timestamp = payload.timestamp,
                        date = payload.date,
                        amount = payload.amount,
                        type = TxType.fromWire(payload.type),
                        category = payload.category,
                        source = payload.source,
                        note = payload.note,
                        paymentMethod = payload.paymentMethod,
                        savingsAction = com.hishab.expense.domain.SavingsAction.fromWire(payload.savingsAction)
                    )
                    api.updateWithLegacyFallback(url, tx, payload.id, payload.type, token)
                } else {
                    api.sendPayload(url, payload, token)
                }
                dao.deletePendingOp(op.seqId)
                if (op.targetTxId.isNotBlank()) dao.setPendingFlag(op.targetTxId, false)
            } catch (ex: UnauthorizedSheetException) {
                return SyncResult.Error(ex.message ?: "Unauthorized", isAuthError = true)
            } catch (ex: SheetApiException) {
                // If saveSettings isn't supported on legacy Code.gs v1, drop quietly so queue never jams
                if (op.action == "saveSettings" && ex.message?.contains("Unknown action", ignoreCase = true) == true) {
                    dao.deletePendingOp(op.seqId)
                    continue
                }
                dao.incrementRetry(op.seqId)
                return SyncResult.Error(ex.message ?: "Sync failed")
            } catch (ex: Exception) {
                dao.incrementRetry(op.seqId)
                return SyncResult.Error(ex.message ?: "Network error")
            }
        }

        // 2. Pull fresh state ONLY when queue is empty to avoid overwriting local unsent edits
        if (dao.getPendingOpsOrdered().isNotEmpty()) {
            return SyncResult.Skipped
        }

        return try {
            val remote = api.getAll(url, token)
            val protectedNow = undoProtectedIds

            val allRemote = buildList {
                remote.expenses.mapNotNull { it.toDomain() }.forEach { add(it) }
                remote.income.mapNotNull { it.toDomain() }.forEach { add(it) }
                remote.savings.mapNotNull { it.toDomain() }.forEach { add(it) }
            }.filter { it.id !in protectedNow }

            dao.replaceAllTransactions(allRemote.map { TransactionEntity.fromDomain(it, pending = false) })

            if (remote.categories.isNotEmpty()) {
                settings.replaceCustomCategories(remote.categories)
            }

            // Apply remote settings from Code.gs v2 if present
            if (remote.settings.isNotEmpty()) {
                val cur = settings.budgetConfig.value
                val alerts = remote.settings["alertsEnabled"]?.toBooleanStrictOrNull() ?: cur.alertsEnabled
                val expPct = remote.settings["expenseLimitPct"]?.toDoubleOrNull() ?: cur.expenseLimitPct
                val goal = remote.settings["monthlyIncomeGoal"]?.toDoubleOrNull() ?: cur.monthlyIncomeGoal
                settings.updateBudgetConfig(BudgetConfig(alerts, expPct, goal))
            }

            settings.setLastSyncTime(System.currentTimeMillis())
            SyncResult.Success(allRemote.size)
        } catch (ex: UnauthorizedSheetException) {
            SyncResult.Error(ex.message ?: "Unauthorized", isAuthError = true)
        } catch (ex: Exception) {
            SyncResult.Error(ex.message ?: "Failed to refresh from Sheet")
        }
    }

    suspend fun clearLocalCache() {
        dao.clearPendingOps()
        dao.clearTransactions()
        settings.setLastSyncTime(0L)
    }
}
