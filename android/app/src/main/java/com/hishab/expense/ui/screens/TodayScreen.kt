package com.hishab.expense.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import com.hishab.expense.domain.CurrencyFormatter
import com.hishab.expense.domain.DashboardSnapshot
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import com.hishab.expense.ui.components.GlassCard
import com.hishab.expense.ui.components.GlassRingGauge
import com.hishab.expense.ui.components.Tilt3DGlassCard
import com.hishab.expense.ui.components.iconForTransaction
import com.hishab.expense.ui.theme.LocalGlassPalette
import kotlin.math.roundToInt

@Composable
fun TodayScreen(
    snapshot: DashboardSnapshot,
    syncStatusText: String,
    isSyncing: Boolean,
    pendingCount: Int,
    onSyncClick: () -> Unit,
    onSettingsClick: () -> Unit,
    onWalletClick: (String) -> Unit,
    onSeeAllClick: () -> Unit,
    onTransactionClick: (Transaction) -> Unit,
    onAddClick: () -> Unit
) {
    val palette = LocalGlassPalette.current
    var heroPage by rememberSaveable { mutableIntStateOf(0) } // 0: Today, 1: Month Net, 2: Vault

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        // Minimal Header
        item(key = "header") {
            ScreenHeader(
                title = "Hishab",
                subtitle = syncStatusText,
                dotColor = when {
                    pendingCount > 0 -> palette.warnDot
                    isSyncing -> palette.ink
                    else -> palette.okDot
                },
                onSyncClick = onSyncClick,
                onSettingsClick = onSettingsClick
            )
        }

        // Single Interactive 3D Liquid Glass Hero Card (Tap to cycle 3 core views!)
        item(key = "hero3d") {
            val isTodayAlert = snapshot.today.isOverCap && heroPage == 0
            Tilt3DGlassCard(
                modifier = Modifier.fillMaxWidth(),
                alertActive = isTodayAlert,
                onTap = { heroPage = (heroPage + 1) % 3 }
            ) {
                Column(modifier = Modifier.padding(22.dp)) {
                    AnimatedContent(
                        targetState = heroPage,
                        transitionSpec = {
                            (fadeIn() + slideInHorizontally { it / 8 }) togetherWith
                                (fadeOut() + slideOutHorizontally { -it / 8 })
                        },
                        label = "heroFlip"
                    ) { page ->
                        when (page) {
                            0 -> HeroCardBody(
                                eyebrow = if (snapshot.today.isOverCap) "TODAY · OVER CAP" else "TODAY · SPENT",
                                value = CurrencyFormatter.format(snapshot.today.daySpent),
                                subtitle = when {
                                    !snapshot.today.hasIncome -> "Tap Settings to set income/cap"
                                    snapshot.today.isOverCap -> "${CurrencyFormatter.format(snapshot.today.overBy)} over daily allowance"
                                    else -> "${CurrencyFormatter.format(snapshot.today.remaining)} left today"
                                },
                                ringPct = if (snapshot.today.hasIncome) snapshot.today.ratioPct else 0.0,
                                isAlert = snapshot.today.isOverCap,
                                dotColor = when {
                                    snapshot.today.isOverCap -> palette.alertAccent
                                    snapshot.today.isNearCap -> palette.warnDot
                                    else -> palette.okDot
                                },
                                footLeftLabel = "Daily cap",
                                footLeftValue = if (snapshot.today.hasIncome) CurrencyFormatter.format(snapshot.today.dailyAllowance) else "Unset"
                            )

                            1 -> HeroCardBody(
                                eyebrow = "MONTH · NET",
                                value = CurrencyFormatter.format(snapshot.month.netBalance, signed = true, compact = true),
                                subtitle = "In ${CurrencyFormatter.format(snapshot.month.rawIncome, compact = true)} · Out ${CurrencyFormatter.format(snapshot.month.totalSpent, compact = true)}",
                                ringPct = if (snapshot.month.effectiveIncome > 0) snapshot.month.expenseRatioPct else 0.0,
                                isAlert = snapshot.month.isOverCap,
                                dotColor = if (snapshot.month.isOverCap) palette.alertAccent else palette.okDot,
                                footLeftLabel = "Spend ratio",
                                footLeftValue = "${snapshot.month.expenseRatioPct.roundToInt()}%"
                            )

                            else -> HeroCardBody(
                                eyebrow = "SAVINGS VAULT",
                                value = CurrencyFormatter.format(snapshot.vaultBalance),
                                subtitle = "Month saved: ${CurrencyFormatter.format(snapshot.month.netSavings, signed = true, compact = true)}",
                                ringPct = snapshot.month.savingsRatePct.coerceIn(0.0, 100.0),
                                isAlert = false,
                                dotColor = palette.okDot,
                                footLeftLabel = "Streak",
                                footLeftValue = "${snapshot.streak.currentStreak}d"
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))
                    // Subtle page dots showing tap-to-switch affordance
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Tap card to switch",
                            color = palette.muted,
                            fontSize = 11.sp,
                            modifier = Modifier.padding(end = 8.dp)
                        )
                        (0..2).forEach { idx ->
                            Box(
                                modifier = Modifier
                                    .padding(start = 5.dp)
                                    .height(6.dp)
                                    .width(if (idx == heroPage) 18.dp else 6.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (idx == heroPage) palette.ink else palette.muted.copy(alpha = 0.35f)
                                    )
                            )
                        }
                    }
                }
            }
        }

        // Ultra-slim Single Wallet Glance Strip
        item(key = "wallets") {
            val visibleWallets = snapshot.wallets
                .sortedByDescending { if (it.periodSpent > 0 || it.balance != 0.0) 1 else 0 }
                .take(5)

            LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                items(visibleWallets, key = { it.method }) { w ->
                    GlassCard(
                        shape = CircleShape,
                        modifier = Modifier.clickable { onWalletClick(w.method) }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 15.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = w.shortLabel,
                                color = palette.ink,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                text = CurrencyFormatter.format(w.periodSpent, compact = true),
                                color = palette.muted,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }
        }

        // Single Calm Recent Activity Glass Card
        item(key = "recentCard") {
            GlassCard(
                shape = RoundedCornerShape(30.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(horizontal = 18.dp, vertical = 16.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "TODAY",
                            color = palette.muted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = 1.2.sp
                        )
                        Text(
                            text = "All ›",
                            color = palette.ink,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable(onClick = onSeeAllClick)
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }

                    if (snapshot.recentToday.isEmpty()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 22.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(
                                text = "No entries today yet.",
                                color = palette.muted,
                                fontSize = 13.sp
                            )
                            Box(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(palette.pillFill)
                                    .clickable(onClick = onAddClick)
                                    .padding(horizontal = 18.dp, vertical = 9.dp)
                            ) {
                                Text(
                                    text = "+ Log first expense",
                                    color = palette.ink,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    } else {
                        snapshot.recentToday.forEachIndexed { idx, tx ->
                            TransactionGlassRow(tx = tx, onClick = { onTransactionClick(tx) })
                            if (idx < snapshot.recentToday.lastIndex) {
                                HorizontalDivider(color = palette.hairline, thickness = 0.75.dp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HeroCardBody(
    eyebrow: String,
    value: String,
    subtitle: String,
    ringPct: Double,
    isAlert: Boolean,
    dotColor: androidx.compose.ui.graphics.Color,
    footLeftLabel: String,
    footLeftValue: String
) {
    val palette = LocalGlassPalette.current
    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(end = 12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = eyebrow,
                        color = palette.muted,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        letterSpacing = 1.2.sp
                    )
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(dotColor)
                    )
                }
                Text(
                    text = value,
                    color = palette.ink,
                    fontSize = 40.sp,
                    lineHeight = 44.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = subtitle,
                    color = palette.muted,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            GlassRingGauge(
                progressPct = ringPct,
                isAlert = isAlert,
                size = 92.dp,
                strokeWidth = 7.5.dp
            )
        }
        Spacer(modifier = Modifier.height(16.dp))
        HorizontalDivider(color = palette.hairline, thickness = 0.75.dp)
        Spacer(modifier = Modifier.height(10.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(text = "$footLeftLabel: ", color = palette.muted, fontSize = 12.sp)
            Text(
                text = footLeftValue,
                color = palette.ink,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}

@Composable
fun ScreenHeader(
    title: String,
    subtitle: String,
    dotColor: androidx.compose.ui.graphics.Color,
    onSyncClick: (() -> Unit)? = null,
    onSettingsClick: () -> Unit
) {
    val palette = LocalGlassPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                text = title,
                color = palette.ink,
                fontSize = 28.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = (-0.6).sp
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .clip(CircleShape)
                        .background(dotColor)
                )
                Text(text = subtitle, color = palette.muted, fontSize = 12.sp)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (onSyncClick != null) {
                GlassCard(
                    shape = CircleShape,
                    modifier = Modifier
                        .size(42.dp)
                        .clickable(onClick = onSyncClick)
                ) {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Sync",
                            tint = palette.ink,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
            GlassCard(
                shape = CircleShape,
                modifier = Modifier
                    .size(42.dp)
                    .clickable(onClick = onSettingsClick)
            ) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.Settings,
                        contentDescription = "Settings",
                        tint = palette.ink,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun TransactionGlassRow(
    tx: Transaction,
    onClick: () -> Unit
) {
    val palette = LocalGlassPalette.current
    val sign = when (tx.type) {
        TxType.INCOME -> "+"
        TxType.SAVINGS -> if (tx.savingsAction == SavingsAction.WITHDRAW) "↙ " else "↗ "
        TxType.EXPENSE -> "−"
    }
    val amountColor = when (tx.type) {
        TxType.INCOME -> palette.okDot
        else -> palette.ink
    }
    val methodText = if (tx.paymentMethod.isNotBlank()) " · ${com.hishab.expense.domain.AppDefaults.shortMethodLabel(tx.paymentMethod)}" else ""
    val pendingText = if (tx.isPendingSync) " · Pending" else ""

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 11.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(
            modifier = Modifier
                .weight(1f)
                .padding(end = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(palette.pillFill),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = iconForTransaction(tx),
                    contentDescription = tx.displayCategory,
                    tint = palette.ink,
                    modifier = Modifier.size(18.dp)
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = tx.displayTitle,
                    color = palette.ink,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "${tx.displayCategory}$methodText$pendingText",
                    color = if (tx.isPendingSync) palette.warnDot else palette.muted,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        Text(
            text = "$sign${CurrencyFormatter.format(tx.amount)}",
            color = amountColor,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}
