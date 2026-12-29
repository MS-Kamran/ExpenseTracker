package com.hishab.expense.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hishab.expense.domain.CurrencyFormatter
import com.hishab.expense.domain.DateHelper
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import com.hishab.expense.ui.components.GlassCard
import com.hishab.expense.ui.theme.LocalGlassPalette

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TransactionDetailSheet(
    tx: Transaction,
    onDismiss: () -> Unit,
    onRepeatToday: (Transaction) -> Unit,
    onEdit: (Transaction) -> Unit,
    onDelete: (Transaction) -> Unit
) {
    val palette = LocalGlassPalette.current
    val sign = when (tx.type) {
        TxType.INCOME -> "+"
        TxType.SAVINGS -> if (tx.savingsAction == SavingsAction.WITHDRAW) "−" else "+"
        TxType.EXPENSE -> "−"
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
                .padding(horizontal = 22.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            GlassCard(shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 22.dp, horizontal = 18.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = tx.type.wire.uppercase(),
                        color = palette.muted,
                        fontSize = 11.sp,
                        letterSpacing = 1.4.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = "$sign${CurrencyFormatter.format(tx.amount)}",
                        color = if (tx.type == TxType.INCOME) palette.okDot else palette.ink,
                        fontSize = 36.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    val meta = buildString {
                        append(tx.displayCategory)
                        if (tx.paymentMethod.isNotBlank()) append(" · ${tx.paymentMethod}")
                        append(" · ${DateHelper.shortDate(tx.date)}")
                    }
                    Text(text = meta, color = palette.muted, fontSize = 13.sp)
                    if (tx.note.isNotBlank()) {
                        Text(
                            text = tx.note,
                            color = palette.ink,
                            fontSize = 14.sp,
                            modifier = Modifier.padding(top = 4.dp)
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
                    .clickable { onRepeatToday(tx) },
                contentAlignment = Alignment.Center
            ) {
                Text("Log Again Today", color = palette.primaryInk, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .clip(CircleShape)
                        .background(palette.pillFill)
                        .clickable { onEdit(tx) },
                    contentAlignment = Alignment.Center
                ) {
                    Text("Edit", color = palette.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                }
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .clip(CircleShape)
                        .background(palette.alertAccent.copy(alpha = 0.16f))
                        .clickable { onDelete(tx) },
                    contentAlignment = Alignment.Center
                ) {
                    Text("Delete", color = palette.alertAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
