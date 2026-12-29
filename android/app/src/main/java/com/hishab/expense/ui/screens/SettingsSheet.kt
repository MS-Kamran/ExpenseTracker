package com.hishab.expense.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hishab.expense.domain.BudgetConfig
import com.hishab.expense.domain.CurrencyFormatter
import com.hishab.expense.domain.ThemeMode
import com.hishab.expense.ui.components.GlassCard
import com.hishab.expense.ui.theme.LocalGlassPalette
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsSheet(
    apiUrl: String,
    apiToken: String,
    budgetConfig: BudgetConfig,
    themeMode: ThemeMode,
    pendingCount: Int,
    lastSyncLabel: String,
    onDismiss: () -> Unit,
    onSaveConnection: (url: String, token: String) -> Unit,
    onSaveBudget: (BudgetConfig) -> Unit,
    onSelectTheme: (ThemeMode) -> Unit,
    onExportCsv: () -> Unit,
    onSyncNow: () -> Unit
) {
    val palette = LocalGlassPalette.current
    var urlText by remember(apiUrl) { mutableStateOf(apiUrl) }
    var tokenText by remember(apiToken) { mutableStateOf(apiToken) }
    var alertsOn by remember(budgetConfig) { mutableStateOf(budgetConfig.alertsEnabled) }
    var expensePct by remember(budgetConfig) { mutableFloatStateOf(budgetConfig.clampedExpensePct.toFloat()) }
    var incomeGoalText by remember(budgetConfig) {
        mutableStateOf(
            if (budgetConfig.monthlyIncomeGoal > 0) CurrencyFormatter.formatPlainAmount(budgetConfig.monthlyIncomeGoal) else ""
        )
    }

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
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(text = "Settings", color = palette.ink, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)

            // Appearance (Monochrome Obsidian / Porcelain / System)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("APPEARANCE", color = palette.muted, fontSize = 11.sp, letterSpacing = 1.sp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(CircleShape)
                        .background(palette.pillFill)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    listOf(
                        ThemeMode.DARK to "Obsidian",
                        ThemeMode.LIGHT to "Porcelain",
                        ThemeMode.SYSTEM to "System"
                    ).forEach { (mode, label) ->
                        val sel = themeMode == mode
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(CircleShape)
                                .background(if (sel) palette.primaryBg else androidx.compose.ui.graphics.Color.Transparent)
                                .clickable { onSelectTheme(mode) }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = label,
                                color = if (sel) palette.primaryInk else palette.muted,
                                fontSize = 12.sp,
                                fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium
                            )
                        }
                    }
                }
            }

            // Unified Budget Rule (single rule for BOTH daily & monthly!)
            GlassCard(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Unified Budget Rule", color = palette.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text("Drives daily allowance & monthly cap", color = palette.muted, fontSize = 11.sp)
                        }
                        Switch(checked = alertsOn, onCheckedChange = { alertsOn = it })
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Max spend: ${expensePct.roundToInt()}%", color = palette.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        Text("Save goal: ${100 - expensePct.roundToInt()}%", color = palette.muted, fontSize = 12.sp)
                    }

                    Slider(
                        value = expensePct,
                        onValueChange = { expensePct = it },
                        valueRange = 10f..90f,
                        colors = SliderDefaults.colors(thumbColor = palette.ink, activeTrackColor = palette.ink)
                    )

                    GlassTextInput(
                        label = "Baseline Monthly Income (optional)",
                        value = incomeGoalText,
                        placeholder = "0 = use logged monthly income",
                        keyboardType = KeyboardType.Decimal,
                        onValueChange = { incomeGoalText = it.filter { c -> c.isDigit() || c == '.' } }
                    )

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(42.dp)
                            .clip(CircleShape)
                            .background(palette.primaryBg)
                            .clickable {
                                onSaveBudget(
                                    BudgetConfig(
                                        alertsEnabled = alertsOn,
                                        expenseLimitPct = expensePct.roundToInt().toDouble(),
                                        monthlyIncomeGoal = incomeGoalText.toDoubleOrNull() ?: 0.0
                                    )
                                )
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Text("Save Budget Rule", color = palette.primaryInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            // Google Sheet Sync + Optional Secret API Token
            GlassCard(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Google Sheet Sync", color = palette.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text("Queue: $pendingCount · $lastSyncLabel", color = palette.muted, fontSize = 11.sp)
                    }

                    GlassTextInput(
                        label = "Apps Script Web App URL",
                        value = urlText,
                        placeholder = "https://script.google.com/macros/s/.../exec",
                        onValueChange = { urlText = it }
                    )
                    GlassTextInput(
                        label = "Secret API Token (optional · Code.gs v2)",
                        value = tokenText,
                        placeholder = "Leave blank if API_TOKEN not set",
                        isPassword = true,
                        onValueChange = { tokenText = it }
                    )

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(42.dp)
                                .clip(CircleShape)
                                .background(palette.primaryBg)
                                .clickable { onSaveConnection(urlText, tokenText) },
                            contentAlignment = Alignment.Center
                        ) {
                            Text("Save & Sync", color = palette.primaryInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Box(
                            modifier = Modifier
                                .height(42.dp)
                                .clip(CircleShape)
                                .background(palette.pillFill)
                                .clickable(onClick = onSyncNow)
                                .padding(horizontal = 16.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("Sync", color = palette.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }

            // Backup CSV Export
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .clip(CircleShape)
                    .background(palette.pillFill)
                    .clickable(onClick = onExportCsv),
                contentAlignment = Alignment.Center
            ) {
                Text("Export CSV Backup", color = palette.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

@Composable
private fun GlassTextInput(
    label: String,
    value: String,
    placeholder: String,
    keyboardType: KeyboardType = KeyboardType.Text,
    isPassword: Boolean = false,
    onValueChange: (String) -> Unit
) {
    val palette = LocalGlassPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(text = label, color = palette.muted, fontSize = 11.sp)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(palette.pillFill)
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            if (value.isEmpty()) {
                Text(text = placeholder, color = palette.muted.copy(alpha = 0.6f), fontSize = 12.sp)
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
                visualTransformation = if (isPassword) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
                textStyle = TextStyle(color = palette.ink, fontSize = 12.sp),
                cursorBrush = SolidColor(palette.ink),
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}
