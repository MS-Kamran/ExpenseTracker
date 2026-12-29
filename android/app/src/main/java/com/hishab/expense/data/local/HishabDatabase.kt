package com.hishab.expense.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [TransactionEntity::class, PendingOpEntity::class],
    version = 1,
    exportSchema = false
)
abstract class HishabDatabase : RoomDatabase() {
    abstract fun hishabDao(): HishabDao

    companion object {
        @Volatile
        private var instance: HishabDatabase? = null

        fun getInstance(context: Context): HishabDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    HishabDatabase::class.java,
                    "hishab_local.db"
                ).fallbackToDestructiveMigration(dropAllTables = false)
                    .build()
                    .also { instance = it }
            }
        }
    }
}
