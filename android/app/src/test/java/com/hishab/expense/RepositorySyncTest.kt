package com.hishab.expense

import com.hishab.expense.data.local.HishabDao
import com.hishab.expense.data.local.PendingOpEntity
import com.hishab.expense.data.local.SettingsStore
import com.hishab.expense.data.local.TransactionEntity
import com.hishab.expense.data.remote.SheetsApiClient
import com.hishab.expense.data.sync.HishabRepository
import com.hishab.expense.data.sync.SyncResult
import com.hishab.expense.domain.BudgetConfig
import com.hishab.expense.domain.ThemeMode
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class RepositorySyncTest {
    private lateinit var server: MockWebServer
    private lateinit var dao: FakeHishabDao
    private lateinit var settings: FakeSettingsStore
    private lateinit var repo: HishabRepository

    @Before
    fun setup() {
        server = MockWebServer()
        server.start()
        dao = FakeHishabDao()
        settings = FakeSettingsStore(server.url("/exec").toString())
        repo = HishabRepository(dao, settings, SheetsApiClient())
    }

    @After
    fun teardown() {
        server.shutdown()
    }

    @Test
    fun undoProtectedDeleteIsNotResurrectedDuringSync() = runTest {
        val tx = Transaction("e_keep", "t1", "2026-12-29", 100.0, TxType.EXPENSE, category = "Food")
        dao.upsert(TransactionEntity.fromDomain(tx, pending = false))
        repo.stageDeleteForUndo(tx)

        // Remote still contains e_keep because Undo window hasn't expired
        server.enqueue(
            MockResponse().setBody(
                """{"ok":true,"expenses":[{"id":"e_keep","timestamp":"t1","date":"2026-12-29","category":"Food","amount":100}],"income":[],"savings":[]}"""
            )
        )
        val res = repo.syncNow()
        assertTrue(res is SyncResult.Success)
        assertTrue(dao.getAllOnce().none { it.id == "e_keep" })

        // Restoring from Undo brings it cleanly back
        repo.restoreFromUndo(tx)
        assertEquals(1, dao.getAllOnce().size)
    }

    @Test
    fun offlineAddThenEditUpdatesQueuedAddWithoutDuplicates() = runTest {
        val orig = Transaction("e_off", "t1", "2026-12-29", 120.0, TxType.EXPENSE, category = "Food")
        repo.addTransaction(orig)
        assertEquals(1, dao.getPendingOpsOrdered().size)

        repo.updateTransaction(orig, orig.copy(amount = 180.0, note = "Fixed"))
        val ops = dao.getPendingOpsOrdered()
        assertEquals(1, ops.size)
        assertEquals("addExpense", ops.first().action)
        assertTrue(ops.first().payloadJson.contains("180.0"))
        assertEquals(180.0, dao.findById("e_off")!!.amount, 0.01)
    }

    @Test
    fun syncFlushesPendingQueueBeforePullingRemote() = runTest {
        repo.addTransaction(Transaction("e1", "t1", "2026-12-29", 50.0, TxType.EXPENSE, category = "Food"))
        server.enqueue(MockResponse().setBody("""{"ok":true}""")) // addExpense
        server.enqueue(
            MockResponse().setBody(
                """{"ok":true,"expenses":[{"id":"e1","timestamp":"t1","date":"2026-12-29","category":"Food","amount":50}],"income":[],"savings":[]}"""
            )
        )

        val res = repo.syncNow()
        assertTrue(res is SyncResult.Success)
        assertEquals(0, dao.getPendingOpsOrdered().size)
        assertEquals(1, repo.transactionsFlow.first().size)
        assertEquals(false, repo.transactionsFlow.first().first().isPendingSync)
    }

    @Test
    fun deletingUnsentOfflineItemCancelsQueuedAddWithoutCallingServer() = runTest {
        val tx = Transaction("e_temp", "t1", "2026-12-29", 90.0, TxType.EXPENSE, category = "Other")
        repo.addTransaction(tx)
        repo.stageDeleteForUndo(tx)
        repo.commitDelete(tx)
        assertEquals(0, dao.getPendingOpsOrdered().size)
        assertEquals(0, server.requestCount)
    }
}

private class FakeHishabDao : HishabDao {
    private val txMap = LinkedHashMap<String, TransactionEntity>()
    private val txFlow = MutableStateFlow<List<TransactionEntity>>(emptyList())
    private val ops = mutableListOf<PendingOpEntity>()
    private val opsCount = MutableStateFlow(0)
    private var nextSeq = 1L

    private fun emitTx() {
        txFlow.value = txMap.values.sortedWith(compareByDescending<TransactionEntity> { it.date }.thenByDescending { it.timestamp })
    }

    override fun observeAll(): Flow<List<TransactionEntity>> = txFlow
    override suspend fun getAllOnce(): List<TransactionEntity> = txFlow.value
    override suspend fun findById(id: String): TransactionEntity? = txMap[id]
    override suspend fun upsert(entity: TransactionEntity) { txMap[entity.id] = entity; emitTx() }
    override suspend fun upsertAll(entities: List<TransactionEntity>) { entities.forEach { txMap[it.id] = it }; emitTx() }
    override suspend fun deleteById(id: String) { txMap.remove(id); emitTx() }
    override suspend fun clearTransactions() { txMap.clear(); emitTx() }
    override suspend fun setPendingFlag(id: String, pending: Boolean) {
        txMap[id]?.let { txMap[id] = it.copy(isPendingSync = pending); emitTx() }
    }
    override fun observePendingCount(): Flow<Int> = opsCount
    override suspend fun getPendingOpsOrdered(): List<PendingOpEntity> = ops.sortedBy { it.seqId }
    override suspend fun enqueueOp(op: PendingOpEntity): Long {
        val id = nextSeq++
        ops.add(op.copy(seqId = id))
        opsCount.value = ops.size
        return id
    }
    override suspend fun deletePendingOp(seqId: Long) { ops.removeAll { it.seqId == seqId }; opsCount.value = ops.size }
    override suspend fun deletePendingOpsForTx(txId: String) { ops.removeAll { it.targetTxId == txId }; opsCount.value = ops.size }
    override suspend fun incrementRetry(seqId: Long) {
        val idx = ops.indexOfFirst { it.seqId == seqId }
        if (idx >= 0) ops[idx] = ops[idx].copy(retryCount = ops[idx].retryCount + 1)
    }
    override suspend fun clearPendingOps() { ops.clear(); opsCount.value = 0 }
}

private class FakeSettingsStore(url: String) : SettingsStore {
    private val _budget = MutableStateFlow(BudgetConfig())
    private val _theme = MutableStateFlow(ThemeMode.DARK)
    private val _cats = MutableStateFlow<List<String>>(emptyList())
    private val _sync = MutableStateFlow(0L)
    private val _url = MutableStateFlow(url)
    private val _token = MutableStateFlow("")
    private val methods = mutableMapOf<String, String>()

    override val budgetConfig: StateFlow<BudgetConfig> = _budget.asStateFlow()
    override val themeMode: StateFlow<ThemeMode> = _theme.asStateFlow()
    override val customCategories: StateFlow<List<String>> = _cats.asStateFlow()
    override val lastSyncTimeMs: StateFlow<Long> = _sync.asStateFlow()
    override val apiUrl: StateFlow<String> = _url.asStateFlow()
    override val apiToken: StateFlow<String> = _token.asStateFlow()

    override fun updateApiConnection(url: String, token: String) { _url.value = url; _token.value = token }
    override fun updateBudgetConfig(config: BudgetConfig) { _budget.value = config }
    override fun updateThemeMode(mode: ThemeMode) { _theme.value = mode }
    override fun addCustomCategory(category: String) { _cats.value = (_cats.value + category).distinct() }
    override fun replaceCustomCategories(categories: List<String>) { _cats.value = categories }
    override fun setLastSyncTime(ms: Long) { _sync.value = ms }
    override fun getLastMethod(contextKey: String, default: String): String = methods[contextKey] ?: default
    override fun setLastMethod(contextKey: String, method: String) { methods[contextKey] = method }
}
