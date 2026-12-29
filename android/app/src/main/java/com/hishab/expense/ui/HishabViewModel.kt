package com.hishab.expense.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.hishab.expense.data.local.SettingsStore
import com.hishab.expense.data.sync.HishabRepository
import com.hishab.expense.data.sync.SyncResult
import com.hishab.expense.domain.AppDefaults
import com.hishab.expense.domain.BudgetCalculator
import com.hishab.expense.domain.BudgetConfig
import com.hishab.expense.domain.CsvExporter
import com.hishab.expense.domain.DashboardSnapshot
import com.hishab.expense.domain.LedgerDateScope
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.ThemeMode
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.time.Instant
import java.time.LocalDate
import java.util.Date
import java.util.Locale

sealed class UiEvent {
    data class Toast(val message: String, val undoTx: Transaction? = null) : UiEvent()
    data class ShareCsv(val csvContent: String) : UiEvent()
}

data class LedgerFilterState(
    val scope: LedgerDateScope = LedgerDateScope.ALL,
    val typeFilter: TxType? = null,
    val walletFilter: String? = null,
    val query: String = ""
)

data class HishabUiState(
    val snapshot: DashboardSnapshot,
    val allTransactions: List<Transaction>,
    val filteredLedger: List<Transaction>,
    val filter: LedgerFilterState,
    val allCategories: List<String>,
    val budgetConfig: BudgetConfig,
    val themeMode: ThemeMode,
    val apiUrl: String,
    val apiToken: String,
    val pendingCount: Int,
    val isSyncing: Boolean,
    val syncStatusText: String,
    val lastSyncLabel: String
)

class HishabViewModel(
    private val repository: HishabRepository,
    private val settings: SettingsStore
) : ViewModel() {

    private val filterState = MutableStateFlow(LedgerFilterState())
    private val isSyncing = MutableStateFlow(false)
    private val syncError = MutableStateFlow<String?>(null)

    private val _events = Channel<UiEvent>(Channel.BUFFERED)
    val events = _events.receiveAsFlow()

    private var pendingUndoTx: Transaction? = null
    private var pendingUndoJob: Job? = null

    private val emptySnapshot = BudgetCalculator.computeDashboard(emptyList(), BudgetConfig())

    private val metaFlow = combine(
        settings.budgetConfig,
        settings.themeMode,
        settings.customCategories,
        settings.apiUrl,
        settings.apiToken
    ) { budget, theme, customCats, url, token ->
        MetaBundle(budget, theme, customCats, url, token)
    }

    private val syncFlow = combine(
        repository.pendingCountFlow,
        settings.lastSyncTimeMs,
        isSyncing,
        syncError
    ) { pending, lastSync, syncing, err ->
        SyncBundle(pending, lastSync, syncing, err)
    }

    val uiState: StateFlow<HishabUiState> = combine(
        repository.transactionsFlow,
        filterState,
        metaFlow,
        syncFlow
    ) { txs, filter, meta, sync ->
        val snapshot = BudgetCalculator.computeDashboard(txs, meta.budget)
        val filtered = BudgetCalculator.filterLedger(
            transactions = txs,
            scope = filter.scope,
            typeFilter = filter.typeFilter,
            walletFilter = filter.walletFilter,
            query = filter.query
        )
        val mergedCategories = (AppDefaults.DEFAULT_CATEGORIES + meta.customCats +
            txs.filter { it.type == TxType.EXPENSE }.map { it.category })
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }

        val lastSyncLabel = if (sync.lastSyncMs > 0L) {
            SimpleDateFormat("h:mm a", Locale.US).format(Date(sync.lastSyncMs))
        } else {
            "Never"
        }

        val syncStatusText = when {
            meta.url.isBlank() -> "Offline mode"
            sync.syncing -> "Syncing..."
            sync.pending > 0 -> "${sync.pending} pending sync"
            sync.error != null -> "Sync retry needed"
            sync.lastSyncMs > 0L -> "Synced · $lastSyncLabel"
            else -> "Connected"
        }

        HishabUiState(
            snapshot = snapshot,
            allTransactions = txs,
            filteredLedger = filtered,
            filter = filter,
            allCategories = mergedCategories,
            budgetConfig = meta.budget,
            themeMode = meta.theme,
            apiUrl = meta.url,
            apiToken = meta.token,
            pendingCount = sync.pending,
            isSyncing = sync.syncing,
            syncStatusText = syncStatusText,
            lastSyncLabel = lastSyncLabel
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = HishabUiState(
            snapshot = emptySnapshot,
            allTransactions = emptyList(),
            filteredLedger = emptyList(),
            filter = LedgerFilterState(),
            allCategories = AppDefaults.DEFAULT_CATEGORIES,
            budgetConfig = settings.budgetConfig.value,
            themeMode = settings.themeMode.value,
            apiUrl = settings.apiUrl.value,
            apiToken = settings.apiToken.value,
            pendingCount = 0,
            isSyncing = false,
            syncStatusText = "Ready",
            lastSyncLabel = "Never"
        )
    )

    init {
        syncNow(silent = true)
    }

    fun defaultExpenseMethod(): String = settings.getLastMethod("expense_default", "Cash")
    fun defaultIncomeMethod(): String = settings.getLastMethod("income_default", "Bank Transfer")

    fun setLedgerSearch(q: String) { filterState.value = filterState.value.copy(query = q) }
    fun setLedgerScope(s: LedgerDateScope) { filterState.value = filterState.value.copy(scope = s) }
    fun setLedgerType(t: TxType?) { filterState.value = filterState.value.copy(typeFilter = t) }
    fun setLedgerWallet(w: String?) { filterState.value = filterState.value.copy(walletFilter = w) }
    fun clearLedgerFilters() { filterState.value = LedgerFilterState() }

    fun saveEntry(
        editingOld: Transaction?,
        mode: TxType,
        amount: Double,
        categoryOrSource: String,
        note: String,
        paymentMethod: String,
        dateIso: String,
        savingsAction: SavingsAction
    ) {
        viewModelScope.launch {
            if (mode == TxType.EXPENSE) settings.setLastMethod("expense_default", paymentMethod)
            if (mode == TxType.INCOME) settings.setLastMethod("income_default", paymentMethod)

            val tx = Transaction(
                id = editingOld?.id ?: "",
                timestamp = editingOld?.timestamp ?: Instant.now().toString(),
                date = dateIso,
                amount = amount,
                type = mode,
                category = if (mode == TxType.EXPENSE) categoryOrSource else "",
                source = if (mode == TxType.INCOME) categoryOrSource else "",
                note = note,
                paymentMethod = paymentMethod,
                savingsAction = savingsAction
            )
            if (editingOld != null) {
                repository.updateTransaction(editingOld, tx)
                _events.send(UiEvent.Toast("Updated ${tx.displayTitle}"))
            } else {
                repository.addTransaction(tx)
                _events.send(UiEvent.Toast("Saved ${tx.displayTitle}"))
            }
            syncNow(silent = true)
        }
    }

    fun repeatToday(tx: Transaction) {
        viewModelScope.launch {
            val copy = tx.copy(
                id = "",
                timestamp = Instant.now().toString(),
                date = LocalDate.now().toString()
            )
            repository.addTransaction(copy)
            _events.send(UiEvent.Toast("Logged again for today"))
            syncNow(silent = true)
        }
    }

    fun deleteWithUndo(tx: Transaction) {
        viewModelScope.launch {
            // Flush any previous staged delete immediately before staging the next one
            pendingUndoTx?.let { prev ->
                pendingUndoJob?.cancel()
                repository.commitDelete(prev)
            }
            pendingUndoTx = tx
            repository.stageDeleteForUndo(tx)
            _events.send(UiEvent.Toast("Deleted ${tx.displayTitle}", undoTx = tx))

            pendingUndoJob = viewModelScope.launch {
                delay(4_000)
                pendingUndoTx?.let { target ->
                    pendingUndoTx = null
                    repository.commitDelete(target)
                    syncNow(silent = true)
                }
            }
        }
    }

    fun undoDelete(tx: Transaction) {
        viewModelScope.launch {
            if (pendingUndoTx?.id == tx.id) {
                pendingUndoJob?.cancel()
                pendingUndoTx = null
            }
            repository.restoreFromUndo(tx)
            _events.send(UiEvent.Toast("Restored"))
        }
    }

    fun addCustomCategory(cat: String) {
        settings.addCustomCategory(cat)
    }

    fun saveBudget(config: BudgetConfig) {
        viewModelScope.launch {
            repository.saveBudgetAndSync(config)
            _events.send(UiEvent.Toast("Budget rule saved"))
            syncNow(silent = true)
        }
    }

    fun saveConnection(url: String, token: String) {
        settings.updateApiConnection(url, token)
        syncNow(silent = false)
    }

    fun setThemeMode(mode: ThemeMode) {
        settings.updateThemeMode(mode)
    }

    fun exportCsv() {
        viewModelScope.launch {
            val csv = CsvExporter.export(uiState.value.allTransactions)
            _events.send(UiEvent.ShareCsv(csv))
        }
    }

    fun syncNow(silent: Boolean = false) {
        if (isSyncing.value) return
        viewModelScope.launch {
            isSyncing.value = true
            syncError.value = null
            when (val res = repository.syncNow()) {
                is SyncResult.Success -> {
                    if (!silent) _events.send(UiEvent.Toast("Synced ${res.syncedCount} records"))
                }
                is SyncResult.Error -> {
                    syncError.value = res.message
                    if (!silent || res.isAuthError) {
                        _events.send(UiEvent.Toast(res.message))
                    }
                }
                SyncResult.Skipped -> Unit
            }
            isSyncing.value = false
        }
    }

    override fun onCleared() {
        super.onCleared()
        // Note: any active Undo delete is safely re-hydrated or committed by explicit UI actions;
        // do NOT run blocking IO onCleared.
    }

    private data class MetaBundle(
        val budget: BudgetConfig,
        val theme: ThemeMode,
        val customCats: List<String>,
        val url: String,
        val token: String
    )

    private data class SyncBundle(
        val pending: Int,
        val lastSyncMs: Long,
        val syncing: Boolean,
        val error: String?
    )

    class Factory(
        private val repository: HishabRepository,
        private val settings: SettingsStore
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return HishabViewModel(repository, settings) as T
        }
    }
}
