package com.hishab.expense.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hishab.expense.domain.AppDefaults
import com.hishab.expense.domain.CurrencyFormatter
import com.hishab.expense.domain.DashboardSnapshot
import com.hishab.expense.domain.DateHelper
import com.hishab.expense.domain.MathExpressionParser
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import com.hishab.expense.ui.components.GlassCard
import com.hishab.expense.ui.theme.LocalGlassPalette
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun QuickEntrySheet(
    initialMode: TxType,
    initialSavingsAction: SavingsAction,
    editingTx: Transaction?,
    snapshot: DashboardSnapshot,
    allCategories: List<String>,
    defaultExpenseMethod: String,
    defaultIncomeMethod: String,
    onDismiss: () -> Unit,
    onSave: (
        editingOld: Transaction?,
        mode: TxType,
        amount: Double,
        categoryOrSource: String,
        note: String,
        paymentMethod: String,
        dateIso: String,
        savingsAction: SavingsAction
    ) -> Unit,
    onAddCustomCategory: (String) -> Unit
) {
    val palette = LocalGlassPalette.current
    var mode by remember(editingTx, initialMode) { mutableStateOf(editingTx?.type ?: initialMode) }
    var savingsAction by remember(editingTx, initialSavingsAction) {
        mutableStateOf(editingTx?.savingsAction ?: initialSavingsAction)
    }
    var expr by remember(editingTx) {
        mutableStateOf(editingTx?.let { CurrencyFormatter.formatPlainAmount(it.amount) } ?: "")
    }
    var category by remember(editingTx, allCategories) {
        mutableStateOf(
            when (editingTx?.type) {
                TxType.EXPENSE -> editingTx.category.ifBlank { allCategories.firstOrNull() ?: "Food" }
                TxType.INCOME -> editingTx.source.ifBlank { "Salary" }
                else -> allCategories.firstOrNull() ?: "Food"
            }
        )
    }
    var source by remember(editingTx) {
        mutableStateOf(editingTx?.source?.ifBlank { "Salary" } ?: "Salary")
    }
    var wallet by remember(editingTx, mode) {
        mutableStateOf(
            editingTx?.paymentMethod?.takeIf { it.isNotBlank() }
                ?: if (mode == TxType.INCOME) defaultIncomeMethod else defaultExpenseMethod
        )
    }
    var note by remember(editingTx) { mutableStateOf(editingTx?.note ?: "") }
    var dateIso by remember(editingTx) { mutableStateOf(editingTx?.date ?: LocalDate.now().toString()) }
    var showDatePicker by remember { mutableStateOf(false) }
    var showCustomCat by remember { mutableStateOf(false) }
    var customCatText by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val evaluated = remember(expr) { MathExpressionParser.evaluate(expr) }
    val showCalcChip = evaluated != null && MathExpressionParser.hasOperator(expr)

    val previewText = when {
        mode == TxType.EXPENSE && evaluated != null && snapshot.today.hasIncome -> {
            val editBack = if (editingTx?.type == TxType.EXPENSE && editingTx.date == dateIso) editingTx.amount else 0.0
            val projected = snapshot.today.daySpent - editBack + evaluated
            val diff = snapshot.today.dailyAllowance - projected
            if (diff >= 0) "${CurrencyFormatter.format(diff)} left after this"
            else "${CurrencyFormatter.format(-diff)} over daily allowance"
        }
        mode == TxType.SAVINGS && savingsAction == SavingsAction.WITHDRAW -> {
            val avail = snapshot.vaultBalance +
                if (editingTx?.type == TxType.SAVINGS && editingTx.savingsAction == SavingsAction.WITHDRAW) editingTx.amount else 0.0
            "Available in vault: ${CurrencyFormatter.format(avail)}"
        }
        else -> null
    }
    val previewOver = previewText?.contains("over daily") == true

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = palette.sheetBg,
        contentColor = palette.ink
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 26.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text(
                text = if (editingTx != null) "Edit Entry" else "New Entry",
                color = palette.ink,
                fontSize = 20.sp,
                fontWeight = FontWeight.SemiBold
            )

            // Sliding Mode Switch (Expense | Income | Savings)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(CircleShape)
                    .background(palette.pillFill)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                TxType.entries.forEach { t ->
                    val sel = mode == t
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(CircleShape)
                            .background(if (sel) palette.primaryBg else androidx.compose.ui.graphics.Color.Transparent)
                            .clickable {
                                mode = t
                                errorMsg = null
                                if (editingTx == null) {
                                    wallet = if (t == TxType.INCOME) defaultIncomeMethod else defaultExpenseMethod
                                }
                            }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = t.wire.replaceFirstChar { it.uppercase() },
                            color = if (sel) palette.primaryInk else palette.muted,
                            fontSize = 12.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium
                        )
                    }
                }
            }

            // Big luminous Amount Box with inline calc readout
            GlassCard(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(text = AppDefaults.CURRENCY_SYMBOL, color = palette.muted, fontSize = 26.sp)
                        Box(modifier = Modifier.weight(1f)) {
                            if (expr.isEmpty()) {
                                Text(text = "0 or 120+60", color = palette.muted.copy(alpha = 0.6f), fontSize = 26.sp)
                            }
                            BasicTextField(
                                value = expr,
                                onValueChange = {
                                    expr = it.filter { ch -> ch in '0'..'9' || ch in charArrayOf('.', '+', '-', '*', '/', '×', '÷', '−', '(', ')') }
                                    errorMsg = null
                                },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
                                textStyle = TextStyle(color = palette.ink, fontSize = 28.sp, fontWeight = FontWeight.SemiBold),
                                cursorBrush = SolidColor(palette.ink),
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    if (showCalcChip) {
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(palette.pillFill)
                                .clickable { expr = CurrencyFormatter.formatPlainAmount(evaluated!!) }
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Text(
                                text = "= ${CurrencyFormatter.format(evaluated!!)}",
                                color = palette.ink,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }

            // Compact inline math operators
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf("+" to "+", "−" to "-", "×" to "*", "÷" to "/").forEach { (label, op) ->
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(36.dp)
                            .clip(CircleShape)
                            .background(palette.pillFill)
                            .clickable { expr += op },
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = palette.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            if (previewText != null) {
                Text(
                    text = previewText,
                    color = if (previewOver) palette.alertAccent else palette.muted,
                    fontSize = 12.sp,
                    fontWeight = if (previewOver) FontWeight.SemiBold else FontWeight.Normal,
                    modifier = Modifier.padding(horizontal = 4.dp)
                )
            }

            // Mode-specific compact selectors
            if (mode == TxType.EXPENSE) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    allCategories.forEach { c ->
                        SelectableGlassPill(c, category == c) { category = c }
                    }
                    SelectableGlassPill("+ Custom", showCustomCat) { showCustomCat = !showCustomCat }
                }
                if (showCustomCat) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        GlassCard(shape = CircleShape, modifier = Modifier.weight(1f).height(42.dp)) {
                            Box(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                                contentAlignment = Alignment.CenterStart
                            ) {
                                if (customCatText.isEmpty()) {
                                    Text("Category name...", color = palette.muted, fontSize = 13.sp)
                                }
                                BasicTextField(
                                    value = customCatText,
                                    onValueChange = { customCatText = it.take(28) },
                                    singleLine = true,
                                    textStyle = TextStyle(color = palette.ink, fontSize = 13.sp),
                                    cursorBrush = SolidColor(palette.ink),
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                        SelectableGlassPill("Add", true) {
                            val clean = customCatText.trim()
                            if (clean.isNotEmpty()) {
                                onAddCustomCategory(clean)
                                category = clean
                                customCatText = ""
                                showCustomCat = false
                            }
                        }
                    }
                }
            } else if (mode == TxType.INCOME) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppDefaults.DEFAULT_INCOME_SOURCES.forEach { src ->
                        SelectableGlassPill(src, source == src) { source = src }
                    }
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    SavingsAction.entries.forEach { act ->
                        val sel = savingsAction == act
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(CircleShape)
                                .background(if (sel) palette.primaryBg else palette.pillFill)
                                .clickable { savingsAction = act }
                                .padding(vertical = 9.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = if (act == SavingsAction.DEPOSIT) "Add to Vault" else "Withdraw → Income",
                                color = if (sel) palette.primaryInk else palette.ink,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }
                    }
                }
            }

            // Single-tap Wallet cycler + Date pill + Note
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(palette.pillFill)
                        .clickable {
                            val idx = AppDefaults.PAYMENT_METHODS.indexOf(wallet)
                            wallet = AppDefaults.PAYMENT_METHODS[(idx + 1) % AppDefaults.PAYMENT_METHODS.size]
                        }
                        .padding(horizontal = 14.dp, vertical = 10.dp)
                ) {
                    Text(
                        text = "${AppDefaults.shortMethodLabel(wallet)} ▾",
                        color = palette.ink,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }

                Box(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(palette.pillFill)
                        .clickable { showDatePicker = true }
                        .padding(horizontal = 14.dp, vertical = 10.dp)
                ) {
                    Text(
                        text = if (dateIso == LocalDate.now().toString()) "Today" else DateHelper.shortDate(dateIso),
                        color = palette.ink,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                }

                GlassCard(shape = CircleShape, modifier = Modifier.weight(1f).height(40.dp)) {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        contentAlignment = Alignment.CenterStart
                    ) {
                        if (note.isEmpty()) {
                            Text("Note (optional)", color = palette.muted, fontSize = 12.sp)
                        }
                        BasicTextField(
                            value = note,
                            onValueChange = { note = it.take(100) },
                            singleLine = true,
                            textStyle = TextStyle(color = palette.ink, fontSize = 13.sp),
                            cursorBrush = SolidColor(palette.ink),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }

            if (errorMsg != null) {
                Text(text = errorMsg!!, color = palette.alertAccent, fontSize = 12.sp)
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .clip(CircleShape)
                    .background(palette.primaryBg)
                    .clickable {
                        val amt = MathExpressionParser.evaluate(expr)
                        if (amt == null || amt <= 0.0) {
                            errorMsg = "Enter a valid amount or math expression > 0"
                            return@clickable
                        }
                        if (mode == TxType.SAVINGS && savingsAction == SavingsAction.WITHDRAW) {
                            val avail = snapshot.vaultBalance +
                                if (editingTx?.type == TxType.SAVINGS && editingTx.savingsAction == SavingsAction.WITHDRAW) editingTx.amount else 0.0
                            if (amt > avail + 0.005) {
                                errorMsg = "Only ${CurrencyFormatter.format(avail.coerceAtLeast(0.0))} available in Vault"
                                return@clickable
                            }
                        }
                        onSave(
                            editingTx,
                            mode,
                            amt,
                            if (mode == TxType.INCOME) source else category,
                            note.trim(),
                            wallet,
                            dateIso,
                            savingsAction
                        )
                    },
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = if (editingTx != null) "Save Changes" else "Save ${mode.wire.replaceFirstChar { it.uppercase() }}",
                    color = palette.primaryInk,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }

    if (showDatePicker) {
        val initialMillis = remember(dateIso) {
            DateHelper.parseLocalDate(dateIso).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
        }
        val state = rememberDatePickerState(initialSelectedDateMillis = initialMillis)
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { ms ->
                        dateIso = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate().toString()
                    }
                    showDatePicker = false
                }) { Text("OK") }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) { Text("Cancel") }
            }
        ) {
            DatePicker(state = state)
        }
    }
}
