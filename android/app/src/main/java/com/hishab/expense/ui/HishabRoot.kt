package com.hishab.expense.ui

import android.content.Intent
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import com.hishab.expense.ui.components.AmbientGlassBackground
import com.hishab.expense.ui.components.FloatingLiquidGlassNav
import com.hishab.expense.ui.components.GlassTab
import com.hishab.expense.ui.screens.LedgerScreen
import com.hishab.expense.ui.screens.PulseScreen
import com.hishab.expense.ui.screens.QuickEntrySheet
import com.hishab.expense.ui.screens.SettingsSheet
import com.hishab.expense.ui.screens.TodayScreen
import com.hishab.expense.ui.screens.TransactionDetailSheet
import java.io.File

@Composable
fun HishabRoot(viewModel: HishabViewModel) {
    val state by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    var activeTab by remember { mutableStateOf(GlassTab.TODAY) }
    var showAddSheet by remember { mutableStateOf(false) }
    var addMode by remember { mutableStateOf(TxType.EXPENSE) }
    var addSavingsAction by remember { mutableStateOf(SavingsAction.DEPOSIT) }
    var editingTx by remember { mutableStateOf<Transaction?>(null) }
    var inspectedTx by remember { mutableStateOf<Transaction?>(null) }
    var showSettings by remember { mutableStateOf(false) }

    LaunchedEffect(viewModel) {
        viewModel.events.collect { ev ->
            when (ev) {
                is UiEvent.Toast -> {
                    val result = snackbarHostState.showSnackbar(
                        message = ev.message,
                        actionLabel = if (ev.undoTx != null) "Undo" else null,
                        duration = if (ev.undoTx != null) SnackbarDuration.Long else SnackbarDuration.Short
                    )
                    if (result == SnackbarResult.ActionPerformed && ev.undoTx != null) {
                        viewModel.undoDelete(ev.undoTx)
                    }
                }
                is UiEvent.ShareCsv -> {
                    runCatching {
                        val file = File(context.cacheDir, "hishab_backup.csv")
                        file.writeText(ev.csvContent)
                        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                        val shareIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/csv"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        context.startActivity(Intent.createChooser(shareIntent, "Export Hishab CSV"))
                    }
                }
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        // Drifting pearl/graphite ambient light spheres behind every screen
        AmbientGlassBackground(alertActive = state.snapshot.today.isOverCap && activeTab == GlassTab.TODAY)

        Scaffold(
            containerColor = Color.Transparent,
            snackbarHost = {
                SnackbarHost(
                    hostState = snackbarHostState,
                    modifier = Modifier.padding(bottom = 92.dp)
                )
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .statusBarsPadding()
            ) {
                Crossfade(
                    targetState = activeTab,
                    animationSpec = tween(220),
                    label = "tabCrossfade"
                ) { tab ->
                    when (tab) {
                        GlassTab.TODAY -> TodayScreen(
                            snapshot = state.snapshot,
                            syncStatusText = state.syncStatusText,
                            isSyncing = state.isSyncing,
                            pendingCount = state.pendingCount,
                            onSyncClick = { viewModel.syncNow(silent = false) },
                            onSettingsClick = { showSettings = true },
                            onWalletClick = { wallet ->
                                viewModel.setLedgerWallet(wallet)
                                activeTab = GlassTab.LEDGER
                            },
                            onSeeAllClick = { activeTab = GlassTab.LEDGER },
                            onTransactionClick = { inspectedTx = it },
                            onAddClick = {
                                editingTx = null
                                addMode = TxType.EXPENSE
                                showAddSheet = true
                            }
                        )

                        GlassTab.LEDGER -> LedgerScreen(
                            transactions = state.filteredLedger,
                            searchQuery = state.filter.query,
                            scope = state.filter.scope,
                            typeFilter = state.filter.typeFilter,
                            walletFilter = state.filter.walletFilter,
                            onSearchChange = viewModel::setLedgerSearch,
                            onScopeChange = viewModel::setLedgerScope,
                            onTypeFilterChange = viewModel::setLedgerType,
                            onWalletFilterChange = viewModel::setLedgerWallet,
                            onClearFilters = viewModel::clearLedgerFilters,
                            onTransactionClick = { inspectedTx = it },
                            onSettingsClick = { showSettings = true }
                        )

                        GlassTab.PULSE -> PulseScreen(
                            snapshot = state.snapshot,
                            budgetConfig = state.budgetConfig,
                            onAddSavingsClick = {
                                editingTx = null
                                addMode = TxType.SAVINGS
                                addSavingsAction = SavingsAction.DEPOSIT
                                showAddSheet = true
                            },
                            onWithdrawSavingsClick = {
                                editingTx = null
                                addMode = TxType.SAVINGS
                                addSavingsAction = SavingsAction.WITHDRAW
                                showAddSheet = true
                            },
                            onSettingsClick = { showSettings = true }
                        )
                    }
                }

                // Floating Apple Liquid Glass Pill Nav + Detached + Orb
                FloatingLiquidGlassNav(
                    activeTab = activeTab,
                    onSelectTab = { activeTab = it },
                    onAddClick = {
                        editingTx = null
                        addMode = TxType.EXPENSE
                        addSavingsAction = SavingsAction.DEPOSIT
                        showAddSheet = true
                    },
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                )
            }
        }
    }

    if (showAddSheet) {
        QuickEntrySheet(
            initialMode = addMode,
            initialSavingsAction = addSavingsAction,
            editingTx = editingTx,
            snapshot = state.snapshot,
            allCategories = state.allCategories,
            defaultExpenseMethod = viewModel.defaultExpenseMethod(),
            defaultIncomeMethod = viewModel.defaultIncomeMethod(),
            onDismiss = {
                showAddSheet = false
                editingTx = null
            },
            onSave = { old, mode, amount, catOrSource, note, method, dateIso, savAct ->
                viewModel.saveEntry(old, mode, amount, catOrSource, note, method, dateIso, savAct)
                showAddSheet = false
                editingTx = null
            },
            onAddCustomCategory = viewModel::addCustomCategory
        )
    }

    inspectedTx?.let { tx ->
        TransactionDetailSheet(
            tx = tx,
            onDismiss = { inspectedTx = null },
            onRepeatToday = {
                viewModel.repeatToday(it)
                inspectedTx = null
            },
            onEdit = {
                inspectedTx = null
                editingTx = it
                addMode = it.type
                addSavingsAction = it.savingsAction
                showAddSheet = true
            },
            onDelete = {
                inspectedTx = null
                viewModel.deleteWithUndo(it)
            }
        )
    }

    if (showSettings) {
        SettingsSheet(
            apiUrl = state.apiUrl,
            apiToken = state.apiToken,
            budgetConfig = state.budgetConfig,
            themeMode = state.themeMode,
            pendingCount = state.pendingCount,
            lastSyncLabel = state.lastSyncLabel,
            onDismiss = { showSettings = false },
            onSaveConnection = { url, token ->
                viewModel.saveConnection(url, token)
                showSettings = false
            },
            onSaveBudget = {
                viewModel.saveBudget(it)
                showSettings = false
            },
            onSelectTheme = viewModel::setThemeMode,
            onExportCsv = {
                viewModel.exportCsv()
                showSettings = false
            },
            onSyncNow = {
                viewModel.syncNow(silent = false)
                showSettings = false
            }
        )
    }
}
