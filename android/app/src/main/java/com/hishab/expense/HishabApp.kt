package com.hishab.expense

import android.app.Application
import com.hishab.expense.data.local.HishabDatabase
import com.hishab.expense.data.local.PreferencesStore
import com.hishab.expense.data.remote.SheetsApiClient
import com.hishab.expense.data.sync.HishabRepository
import com.hishab.expense.data.sync.SyncWorker

class HishabApp : Application() {
    lateinit var settingsStore: PreferencesStore
        private set
    lateinit var repository: HishabRepository
        private set

    override fun onCreate() {
        super.onCreate()
        settingsStore = PreferencesStore(this)
        val db = HishabDatabase.getInstance(this)
        val api = SheetsApiClient()
        repository = HishabRepository(
            dao = db.hishabDao(),
            settings = settingsStore,
            api = api,
            onScheduleBackgroundSync = { SyncWorker.enqueueOneShot(this) }
        )
        SyncWorker.schedulePeriodic(this)
    }
}
