package com.hishab.expense.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hishab.expense.domain.AppDefaults
import com.hishab.expense.domain.CurrencyFormatter
import com.hishab.expense.domain.DateHelper
import com.hishab.expense.domain.LedgerDateScope
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import com.hishab.expense.ui.components.GlassCard
import com.hishab.expense.ui.theme.LocalGlassPalette

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun LedgerScreen(
    transactions: List<Transaction>,
    searchQuery: String,
    scope: LedgerDateScope,
    typeFilter: TxType?,
    walletFilter: String?,
    onSearchChange: (String) -> Unit,
    onScopeChange: (LedgerDateScope) -> Unit,
    onTypeFilterChange: (TxType?) -> Unit,
    onWalletFilterChange: (String?) -> Unit,
    onClearFilters: () -> Unit,
    onTransactionClick: (Transaction) -> Unit,
    onSettingsClick: () -> Unit
) {
    val palette = LocalGlassPalette.current
    var showFilterSheet by remember { mutableStateOf(false) }
    val hasActiveFilter = scope != LedgerDateScope.ALL || typeFilter != null || !walletFilter.isNullOrBlank()

    val totalIn = transactions.filter { it.type == TxType.INCOME }.sumOf { it.amount }
    val totalOut = transactions.filter { it.type == TxType.EXPENSE }.sumOf { it.amount }
    val grouped = remember(transactions) {
        transactions.groupBy { it.date }.entries.sortedByDescending { it.key }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item(key = "ledgerHeader") {
            ScreenHeader(
                title = "Ledger",
                subtitle = "${transactions.size} records",
                dotColor = palette.okDot,
                onSettingsClick = onSettingsClick
            )
        }

        // Single clean Glass Search Pill + 1 Filter Orb (replaces 5 stacked filter rows!)
        item(key = "searchBar") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                GlassCard(
                    shape = CircleShape,
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = null,
                            tint = palette.muted,
                            modifier = Modifier.size(18.dp)
                        )
                        Box(modifier = Modifier.weight(1f)) {
                            if (searchQuery.isEmpty()) {
                                Text(text = "Search note, wallet, amount...", color = palette.muted, fontSize = 14.sp)
                            }
                            BasicTextField(
                                value = searchQuery,
                                onValueChange = onSearchChange,
                                singleLine = true,
                                textStyle = TextStyle(color = palette.ink, fontSize = 14.sp),
                                cursorBrush = SolidColor(palette.ink),
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        if (searchQuery.isNotEmpty()) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Clear",
                                tint = palette.muted,
                                modifier = Modifier
                                    .size(18.dp)
                                    .clickable { onSearchChange("") }
                            )
                        }
                    }
                }

                GlassCard(
                    shape = CircleShape,
                    modifier = Modifier
                        .size(48.dp)
                        .clickable { showFilterSheet = true }
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(if (hasActiveFilter) palette.primaryBg else androidx.compose.ui.graphics.Color.Transparent),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.FilterList,
                            contentDescription = "Filter",
                            tint = if (hasActiveFilter) palette.primaryInk else palette.ink,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }
        }

        // Active filter pills only shown when selected
        if (hasActiveFilter) {
            item(key = "activeChips") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (scope != LedgerDateScope.ALL) ActiveFilterChip(scope.label)
                    if (typeFilter != null) ActiveFilterChip(typeFilter.wire.replaceFirstChar { it.uppercase() })
                    if (!walletFilter.isNullOrBlank()) ActiveFilterChip(AppDefaults.shortMethodLabel(walletFilter))
                    Text(
                        text = "Clear",
                        color = palette.muted,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(onClick = onClearFilters)
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }
        }

        // Compact Summary Pill
        item(key = "ledgerSummary") {
            GlassCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(text = "In", color = palette.muted, fontSize = 12.sp)
                        Text(
                            text = CurrencyFormatter.format(totalIn, signed = true, compact = true),
                            color = palette.okDot,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(text = "Out", color = palette.muted, fontSize = 12.sp)
                        Text(
                            text = "−${CurrencyFormatter.format(totalOut, compact = true)}",
                            color = palette.ink,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }

        if (grouped.isEmpty()) {
            item(key = "emptyLedger") {
                GlassCard(shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(36.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(text = "No matching records", color = palette.muted, fontSize = 14.sp)
                    }
                }
            }
        } else {
            grouped.forEach { (dateIso, list) ->
                item(key = "group_$dateIso") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = DateHelper.groupHeader(dateIso),
                            color = palette.muted,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(horizontal = 6.dp)
                        )
                        GlassCard(shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                                list.forEachIndexed { idx, tx ->
                                    TransactionGlassRow(tx = tx, onClick = { onTransactionClick(tx) })
                                    if (idx < list.lastIndex) {
                                        HorizontalDivider(color = palette.hairline, thickness = 0.75.dp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showFilterSheet) {
        ModalBottomSheet(
            onDismissRequest = { showFilterSheet = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = palette.sheetBg,
            contentColor = palette.ink
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 22.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text(text = "Filter Ledger", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = palette.ink)

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(text = "PERIOD", color = palette.muted, fontSize = 11.sp, letterSpacing = 1.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        LedgerDateScope.entries.forEach { s ->
                            SelectableGlassPill(
                                text = s.label,
                                selected = scope == s,
                                onClick = { onScopeChange(s) }
                            )
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(text = "TYPE", color = palette.muted, fontSize = 11.sp, letterSpacing = 1.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SelectableGlassPill("All", typeFilter == null) { onTypeFilterChange(null) }
                        TxType.entries.forEach { t ->
                            SelectableGlassPill(
                                text = t.wire.replaceFirstChar { it.uppercase() },
                                selected = typeFilter == t,
                                onClick = { onTypeFilterChange(t) }
                            )
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(text = "WALLET", color = palette.muted, fontSize = 11.sp, letterSpacing = 1.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SelectableGlassPill("Any", walletFilter.isNullOrBlank()) { onWalletFilterChange(null) }
                        AppDefaults.PAYMENT_METHODS.forEach { m ->
                            SelectableGlassPill(
                                text = AppDefaults.shortMethodLabel(m),
                                selected = walletFilter == m,
                                onClick = { onWalletFilterChange(m) }
                            )
                        }
                    }
                }

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                        .clip(CircleShape)
                        .background(palette.primaryBg)
                        .clickable { showFilterSheet = false },
                    contentAlignment = Alignment.Center
                ) {
                    Text("Done", color = palette.primaryInk, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                }
            }
        }
    }
}

@Composable
private fun ActiveFilterChip(label: String) {
    val palette = LocalGlassPalette.current
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(palette.pillFill)
            .padding(horizontal = 12.dp, vertical = 5.dp)
    ) {
        Text(text = label, color = palette.ink, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun SelectableGlassPill(
    text: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    val palette = LocalGlassPalette.current
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(if (selected) palette.primaryBg else palette.pillFill)
            .clickable(onClick = onClick)
            .padding(horizontal = 15.dp, vertical = 9.dp)
    ) {
        Text(
            text = text,
            color = if (selected) palette.primaryInk else palette.ink,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium
        )
    }
}
