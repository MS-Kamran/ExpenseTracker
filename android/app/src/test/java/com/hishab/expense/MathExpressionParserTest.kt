package com.hishab.expense

import com.hishab.expense.domain.MathExpressionParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MathExpressionParserTest {

    @Test
    fun parsesSimpleAndFormattedNumbers() {
        assertEquals(120.0, MathExpressionParser.evaluate("120")!!, 0.001)
        assertEquals(1250.5, MathExpressionParser.evaluate("1,250.50")!!, 0.001)
        assertFalse(MathExpressionParser.hasOperator("120"))
    }

    @Test
    fun parsesOperatorPrecedenceAndUnicodeSymbols() {
        assertEquals(290.0, MathExpressionParser.evaluate("120+85*2")!!, 0.001)
        assertEquals(410.0, MathExpressionParser.evaluate("(120+85)×2")!!, 0.001)
        assertEquals(75.0, MathExpressionParser.evaluate("300÷4")!!, 0.001)
        assertEquals(425.0, MathExpressionParser.evaluate("500−75")!!, 0.001)
        assertTrue(MathExpressionParser.hasOperator("120+60"))
        assertTrue(MathExpressionParser.hasOperator("300÷4"))
    }

    @Test
    fun roundsToTwoDecimals() {
        assertEquals(33.33, MathExpressionParser.evaluate("100/3")!!, 0.001)
    }

    @Test
    fun rejectsZeroNegativeMalformedAndInjectionStrings() {
        assertNull(MathExpressionParser.evaluate(""))
        assertNull(MathExpressionParser.evaluate("0"))
        assertNull(MathExpressionParser.evaluate("-50"))
        assertNull(MathExpressionParser.evaluate("50-100"))
        assertNull(MathExpressionParser.evaluate("100/0"))
        assertNull(MathExpressionParser.evaluate("12..3+5"))
        assertNull(MathExpressionParser.evaluate("12+(3*4"))
        assertNull(MathExpressionParser.evaluate("alert(1)"))
    }
}
