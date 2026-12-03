package com.careconnect.healthsync

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class HealthSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    companion object {
        private const val WORK_NAME = "CareConnectHealthSyncPeriodic"
        private const val PREFS_AUTH = "careconnect_auth"
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_TOKEN = "token"

        fun schedule(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = PeriodicWorkRequestBuilder<HealthSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        }
    }

    override suspend fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences(PREFS_AUTH, Context.MODE_PRIVATE)
        val token = prefs.getString(KEY_TOKEN, null)
        val baseUrl = prefs.getString(KEY_BASE_URL, null)
        if (token.isNullOrBlank() || baseUrl.isNullOrBlank()) {
            return Result.success()
        }

        val syncManager = HealthConnectSyncManager(applicationContext)
        if (syncManager.sdkStatus() != HealthConnectClient.SDK_AVAILABLE) {
            return Result.success()
        }

        val client = syncManager.createClient()
        if (!syncManager.hasCorePermissions(client) || !syncManager.hasBackgroundPermission(client)) {
            return Result.success()
        }

        return try {
            val summary = syncManager.syncLatestReadings(client, baseUrl, token)
            if (summary.failedCount > 0) Result.retry() else Result.success()
        } catch (_: SecurityException) {
            // Permission was revoked in system settings; do not retry until user re-grants.
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
