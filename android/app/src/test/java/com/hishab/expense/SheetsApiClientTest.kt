package com.hishab.expense

import com.hishab.expense.data.remote.PendingMutationPayload
import com.hishab.expense.data.remote.SheetsApiClient
import com.hishab.expense.data.remote.UnauthorizedSheetException
import com.hishab.expense.domain.Transaction
import com.hishab.expense.domain.TxType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class SheetsApiClientTest {
    private lateinit var server: MockWebServer
    private lateinit var client: SheetsApiClient

    @Before
    fun setup() {
        server = MockWebServer()
        server.start()
        client = SheetsApiClient()
    }

    @After
    fun teardown() {
        server.shutdown()
    }

    @Test
    fun getAllParsesV2ResponseAndPassesTokenParam() {
        server.enqueue(
            MockResponse().setBody(
                """
                {
                  "ok": true,
                  "version": "2.0",
                  "expenses": [{"id":"e1","timestamp":"t1","date":"2026-12-29","category":"Food","note":"Tea","amount":40,"paymentMethod":"Cash"}],
                  "income": [{"id":"i1","timestamp":"t2","date":"2026-12-01","source":"Salary","amount":40000,"paymentMethod":"Bank Transfer"}],
                  "savings": [],
                  "settings": {"expenseLimitPct": "35"},
                  "categories": ["Food", "Gym"]
                }
                """.trimIndent()
            )
        )
        val res = client.getAll(server.url("/exec").toString(), token = "sec123")
        val req = server.takeRequest()
        assertTrue(req.path!!.contains("token=sec123"))
        assertEquals(1, res.expenses.size)
        assertEquals("35", res.settings["expenseLimitPct"])
    }

    @Test
    fun followsAppsScript302Redirect() {
        val targetUrl = server.url("/macros/echo").toString()
        server.enqueue(MockResponse().setResponseCode(302).addHeader("Location", targetUrl))
        server.enqueue(MockResponse().setBody("""{"ok":true,"expenses":[],"income":[],"savings":[]}"""))
        val res = client.getAll(server.url("/exec").toString())
        assertTrue(res.ok)
        assertEquals(2, server.requestCount)
    }

    @Test(expected = UnauthorizedSheetException::class)
    fun throwsUnauthorizedOn401JsonResponse() {
        server.enqueue(MockResponse().setBody("""{"ok":false,"error":"Unauthorized","code":401}"""))
        client.getAll(server.url("/exec").toString(), token = "bad")
    }

    @Test
    fun updateFallsBackSafelyToAddThenDeleteOnLegacyV1Server() {
        // 1. updateTransaction returns Unknown action on legacy Code.gs
        server.enqueue(MockResponse().setBody("""{"ok":false,"error":"Unknown action: updateTransaction"}"""))
        // 2. Fallback adds new row FIRST
        server.enqueue(MockResponse().setBody("""{"ok":true}"""))
        // 3. Fallback deletes old row ONLY after add succeeds
        server.enqueue(MockResponse().setBody("""{"ok":true,"deletedId":"e1"}"""))

        val updated = Transaction("e1", "t1", "2026-12-29", 300.0, TxType.EXPENSE, category = "Food", note = "Updated", paymentMethod = "bKash")
        client.updateWithLegacyFallback(server.url("/exec").toString(), updated, oldId = "e1", oldType = "expense")

        val req1 = server.takeRequest().body.readUtf8()
        val req2 = server.takeRequest().body.readUtf8()
        val req3 = server.takeRequest().body.readUtf8()
        assertTrue(req1.contains("updateTransaction"))
        assertTrue(req2.contains("addExpense"))
        assertTrue(req3.contains("deleteTransaction"))
    }

    @Test
    fun postUsesTextPlainContentTypeForAppsScript() {
        server.enqueue(MockResponse().setBody("""{"ok":true}"""))
        client.sendPayload(
            server.url("/exec").toString(),
            PendingMutationPayload(action = "addExpense", id = "e9", amount = 50.0, date = "2026-12-29", category = "Food")
        )
        val req = server.takeRequest()
        assertTrue(req.getHeader("Content-Type")!!.startsWith("text/plain"))
    }
}
