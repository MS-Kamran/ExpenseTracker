package com.hishab.expense.domain

import kotlin.math.roundToLong

/**
 * Safe recursive-descent arithmetic parser for inline quick entry math (e.g. "120+85*2", "500-75", "300÷4").
 * Zero eval/reflection; guards against division by zero, malformed syntax, and non-positive totals.
 */
object MathExpressionParser {

    fun hasOperator(raw: String): Boolean {
        val trimmed = raw.trim()
        if (trimmed.length <= 1) return false
        return trimmed.substring(1).any { it in charArrayOf('+', '-', '*', '/', '×', '÷', '−') }
    }

    fun evaluate(raw: String): Double? {
        val cleaned = raw
            .replace(",", "")
            .replace('×', '*')
            .replace('x', '*')
            .replace('X', '*')
            .replace('÷', '/')
            .replace('−', '-')
            .replace(" ", "")
            .trim()

        if (cleaned.isEmpty()) return null
        if (!cleaned.all { it in '0'..'9' || it in charArrayOf('.', '+', '-', '*', '/', '(', ')') }) {
            return null
        }

        val parser = Parser(cleaned)
        val result = parser.parseExpression()
        if (!parser.isAtEnd || !result.isFinite() || result <= 0.0) return null
        return (result * 100.0).roundToLong() / 100.0
    }

    private class Parser(private val input: String) {
        private var pos = 0

        val isAtEnd: Boolean
            get() = pos >= input.length

        private fun peek(): Char? = if (pos < input.length) input[pos] else null

        fun parseExpression(): Double {
            var value = parseTerm()
            while (peek() == '+' || peek() == '-') {
                val op = input[pos++]
                val rhs = parseTerm()
                if (!value.isFinite() || !rhs.isFinite()) return Double.NaN
                value = if (op == '+') value + rhs else value - rhs
            }
            return value
        }

        private fun parseTerm(): Double {
            var value = parseFactor()
            while (peek() == '*' || peek() == '/') {
                val op = input[pos++]
                val rhs = parseFactor()
                if (!value.isFinite() || !rhs.isFinite()) return Double.NaN
                if (op == '/' && rhs == 0.0) return Double.NaN
                value = if (op == '*') value * rhs else value / rhs
            }
            return value
        }

        private fun parseFactor(): Double {
            var sign = 1.0
            when (peek()) {
                '+' -> pos++
                '-' -> {
                    sign = -1.0
                    pos++
                }
            }
            if (peek() == '(') {
                pos++
                val value = parseExpression()
                if (peek() != ')') return Double.NaN
                pos++
                return sign * value
            }
            val start = pos
            var dots = 0
            while (pos < input.length) {
                val ch = input[pos]
                if (ch.isDigit()) {
                    pos++
                } else if (ch == '.') {
                    dots++
                    if (dots > 1) return Double.NaN
                    pos++
                } else {
                    break
                }
            }
            if (pos == start) return Double.NaN
            val number = input.substring(start, pos).toDoubleOrNull() ?: return Double.NaN
            return sign * number
        }
    }
}
