package com.hishab.expense.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface HishabDao {
    @Query("SELECT * FROM transactions ORDER BY date DESC, timestamp DESC")
    fun observeAll(): Flow<List<TransactionEntity>>

    @Query("SELECT * FROM transactions ORDER BY date DESC, timestamp DESC")
    suspend fun getAllOnce(): List<TransactionEntity>

    @Query("SELECT * FROM transactions WHERE id = :id LIMIT 1")
    suspend fun findById(id: String): TransactionEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: TransactionEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(entities: List<TransactionEntity>)

    @Query("DELETE FROM transactions WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM transactions")
    suspend fun clearTransactions()

    @Transaction
    suspend fun replaceAllTransactions(entities: List<TransactionEntity>) {
        clearTransactions()
        upsertAll(entities)
    }

    @Query("UPDATE transactions SET isPendingSync = :pending WHERE id = :id")
    suspend fun setPendingFlag(id: String, pending: Boolean)

    @Query("SELECT COUNT(*) FROM pending_ops")
    fun observePendingCount(): Flow<Int>

    @Query("SELECT * FROM pending_ops ORDER BY seqId ASC")
    suspend fun getPendingOpsOrdered(): List<PendingOpEntity>

    @Insert
    suspend fun enqueueOp(op: PendingOpEntity): Long

    @Query("DELETE FROM pending_ops WHERE seqId = :seqId")
    suspend fun deletePendingOp(seqId: Long)

    @Query("DELETE FROM pending_ops WHERE targetTxId = :txId")
    suspend fun deletePendingOpsForTx(txId: String)

    @Query("UPDATE pending_ops SET retryCount = retryCount + 1 WHERE seqId = :seqId")
    suspend fun incrementRetry(seqId: Long)

    @Query("DELETE FROM pending_ops")
    suspend fun clearPendingOps()
}
