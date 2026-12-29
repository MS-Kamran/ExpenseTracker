package com.hishab.expense.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hishab.expense.domain.BudgetConfig
import com.hishab.expense.domain.CurrencyFormatter
import com.hishab.expense.domain.DashboardSnapshot
import com.hishab.expense.domain.DateHelper
import com.hishab.expense.ui.components.GlassCapsuleBarChart
import com.hishab.expense.ui.components.GlassCard
import com.hishab.expense.ui.components.MonochromeDonutChart
import com.hishab.expense.ui.theme.LocalGlassPalette
import kotlin.math.roundToInt

/**
 * Unified Pulse screen combining Analytics, 7-Day Flow, Savings Vault, and calm Streak dots
 * into 3 serene frosted glass cards (no clutter!).
 */
@Composable
fun PulseScreen(
    snapshot: DashboardSnapshot,
    budgetConfig: BudgetConfig,
    onAddSavingsClick: () -> Unit,
    onWithdrawSavingsClick: () -> Unit,
    onSettingsClick: () -> Unit
) {
    val palette = LocalGlassPalette.current
    var selectedSliceIdx by rememberSaveable { mutableIntStateOf(0) }
    var selectedBarIdx by rememberSaveable { mutableIntStateOf(6) }

    val safeSliceIdx = selectedSliceIdx.coerceIn(0, (snapshot.categorySlices.size - 1).coerceAtLeast(0))
    val activeSlice = snapshot.categorySlices.getOrNull(safeSliceIdx)
    val safeBarIdx = selectedBarIdx.coerceIn(0, (snapshot.last7DayBars.size - 1).coerceAtLeast(0))
    val activeBar = snapshot.last7DayBars.getOrNull(safeBarIdx)
    val opacities = listOf(1.0f, 0.68f, 0.46f, 0.30f, 0.20f, 0.14f)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item(key = "pulseHeader") {
            ScreenHeader(
                title = "Pulse",
                subtitle = DateHelper.monthTitle(),
                dotColor = if (snapshot.month.isOverCap) palette.alertAccent else palette.okDot,
                onSettingsClick = onSettingsClick
            )
        }

        // Card 1: Interactive Category Breakdown Donut Ring
        item(key = "donutCard") {
            GlassCard(shape = RoundedCornerShape(32.dp), modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "BREAKDOWN",
                            color = palette.muted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = 1.2.sp
                        )
                        Text(
                            text = activeSlice?.let { "${it.category} · ${CurrencyFormatter.format(it.amount)}" } ?: "No expenses",
                            color = palette.ink,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(18.dp)
                    ) {
                        MonochromeDonutChart(
                            slices = snapshot.categorySlices,
                            selectedIndex = safeSliceIdx,
                            onSelectIndex = { selectedSliceIdx = it }
                        )

                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            val top = snapshot.categorySlices.take(5)
                            if (top.isEmpty()) {
                                Text("Log expenses to see your split.", color = palette.muted, fontSize = 12.sp)
                            } else {
                                top.forEachIndexed { idx, s ->
                                    val selected = idx == safeSliceIdx
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(if (selected) palette.pillFill else androidx.compose.ui.graphics.Color.Transparent)
                                            .clickable { selectedSliceIdx = idx }
                                            .padding(horizontal = 8.dp, vertical = 5.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Row(
                                            modifier = Modifier.weight(1f),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(8.dp)
                                                    .clip(CircleShape)
                                                    .background(palette.ink.copy(alpha = opacities.getOrElse(idx) { 0.2f }))
                                            )
                                            Text(
                                                text = s.category,
                                                color = palette.ink,
                                                fontSize = 12.sp,
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                        Text(
                                            text = "${s.pct.roundToInt()}%",
                                            color = palette.muted,
                                            fontSize = 12.sp
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Card 2: Interactive 7-Day Floating Glass Capsule Bars
        item(key = "flowCard") {
            GlassCard(shape = RoundedCornerShape(30.dp), modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "7-DAY FLOW",
                            color = palette.muted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = 1.2.sp
                        )
                        Text(
                            text = activeBar?.let { "${it.label} · ${CurrencyFormatter.format(it.amount)}" } ?: "৳0",
                            color = if (activeBar?.isOverCap == true) palette.alertAccent else palette.ink,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    GlassCapsuleBarChart(
                        bars = snapshot.last7DayBars,
                        selectedIndex = safeBarIdx,
                        onSelectIndex = { selectedBarIdx = it }
                    )
                }
            }
        }

        // Card 3: Savings Vault + Unified Target + Subtle Streak Dots
        item(key = "vaultCard") {
            GlassCard(shape = RoundedCornerShape(30.dp), modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                text = "SAVINGS VAULT",
                                color = palette.muted,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                letterSpacing = 1.2.sp
                            )
                            Text(
                                text = CurrencyFormatter.format(snapshot.vaultBalance),
                                color = palette.ink,
                                fontSize = 28.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Cap ${budgetConfig.clampedExpensePct.roundToInt()}% spend · ${budgetConfig.savingsGoalPct.roundToInt()}% save",
                                color = palette.muted,
                                fontSize = 12.sp
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(CircleShape)
                                .background(palette.primaryBg)
                                .clickable(onClick = onAddSavingsClick)
                                .padding(vertical = 11.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "+ Save",
                                color = palette.primaryInk,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(CircleShape)
                                .background(palette.pillFill)
                                .clickable(onClick = onWithdrawSavingsClick)
                                .padding(vertical = 11.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "Withdraw",
                                color = palette.ink,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }
                    }

                    HorizontalDivider(color = palette.hairline, thickness = 0.75.dp)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "${snapshot.streak.currentStreak}d calm streak · Best ${snapshot.streak.bestStreak}d",
                            color = palette.muted,
                            fontSize = 12.sp
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            snapshot.streak.last7Days.forEach { day ->
                                val dotColor = when {
                                    !day.hasData -> palette.muted.copy(alpha = 0.25f)
                                    day.withinCap -> palette.ink.copy(alpha = 0.90f)
                                    else -> palette.alertAccent
                                }
                                Box(
                                    modifier = Modifier
                                        .size(9.dp)
                                        .clip(CircleShape)
                                        .background(dotColor)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
