package com.hishab.expense.ui.components

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.DirectionsBus
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Savings
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.ui.graphics.vector.ImageVector
import com.hishab.expense.domain.SavingsAction
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType

fun iconForTransaction(tx: Transaction): ImageVector = when (tx.type) {
    TxType.INCOME -> Icons.Rounded.ArrowUpward
    TxType.SAVINGS -> if (tx.savingsAction == SavingsAction.WITHDRAW) Icons.Rounded.ArrowDownward else Icons.Rounded.Savings
    TxType.EXPENSE -> iconForCategory(tx.category)
}

fun iconForCategory(category: String): ImageVector = when (category.trim().lowercase()) {
    "food", "groceries", "dining", "lunch", "dinner", "coffee" -> Icons.Rounded.Restaurant
    "transportation", "transport", "travel", "rickshaw", "uber", "bus" -> Icons.Rounded.DirectionsBus
    "bills & utilities", "bills", "rent", "internet", "utility", "utilities" -> Icons.Rounded.Bolt
    "shopping" -> Icons.Rounded.ShoppingBag
    "health", "medical", "medicine" -> Icons.Rounded.FavoriteBorder
    "entertainment", "movie", "fun" -> Icons.Rounded.Movie
    "other" -> Icons.AutoMirrored.Rounded.ReceiptLong
    else -> Icons.Rounded.AccountBalanceWallet
}
