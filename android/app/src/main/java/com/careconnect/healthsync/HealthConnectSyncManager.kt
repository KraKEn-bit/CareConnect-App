package com.careconnect.healthsync

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.roundToInt

data class SyncSummary(
    val uploadedCount: Int,
    val duplicateCount: Int,
    val skippedNoPulseCount: Int,
    val failedCount: Int,
    val syncedAt: Instant,
    val lines: List<String>,
)

class HealthConnectSyncManager(private val context: Context) {

    companion object {
        const val PROVIDER_PACKAGE = "com.google.android.apps.healthdata"
        private const val PREFS_NAME = "careconnect_health_sync"
        private const val KEY_CHANGES_TOKEN = "changes_token"
        private const val KEY_LAST_SYNC_MS = "last_sync_epoch_ms"
        private const val HEART_RATE_WINDOW_MS = 15 * 60 * 1000L

        val CORE_PERMISSIONS = setOf(
            HealthPermission.getReadPermission(OxygenSaturationRecord::class),
            HealthPermission.getReadPermission(HeartRateRecord::class)
        )

        val BACKGROUND_PERMISSION = HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND
    }

    fun sdkStatus(): Int = HealthConnectClient.getSdkStatus(context, PROVIDER_PACKAGE)

    fun createClient(): HealthConnectClient = HealthConnectClient.getOrCreate(context)

    fun isBackgroundReadSupported(client: HealthConnectClient): Boolean =
        client.features.getFeatureStatus(
            HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND
        ) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE

    suspend fun hasCorePermissions(client: HealthConnectClient): Boolean {
        val granted = client.permissionController.getGrantedPermissions()
        return granted.containsAll(CORE_PERMISSIONS)
    }

    suspend fun hasBackgroundPermission(client: HealthConnectClient): Boolean {
        val granted = client.permissionController.getGrantedPermissions()
        return granted.contains(BACKGROUND_PERMISSION)
    }

    fun lastSyncedAt(): Instant? {
        val ms = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getLong(KEY_LAST_SYNC_MS, 0L)
        return if (ms > 0L) Instant.ofEpochMilli(ms) else null
    }

    fun clearSyncState() {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
    }

    suspend fun syncLatestReadings(
        client: HealthConnectClient,
        baseUrl: String,
        token: String,
    ): SyncSummary {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedToken = prefs.getString(KEY_CHANGES_TOKEN, null)
        val now = Instant.now()

        val (oxygenRecords, nextToken) = if (!savedToken.isNullOrBlank()) {
            readIncrementalFromChanges(client, savedToken, now)
        } else {
            val since = now.minus(30, ChronoUnit.DAYS)
            val records = readAllOxygenRecords(client, since, now)
            val freshToken = client.getChangesToken(
                ChangesTokenRequest(recordTypes = setOf(OxygenSaturationRecord::class))
            )
            records to freshToken
        }

        if (oxygenRecords.isEmpty()) {
            prefs.edit()
                .putString(KEY_CHANGES_TOKEN, nextToken)
                .putLong(KEY_LAST_SYNC_MS, now.toEpochMilli())
                .apply()

            return SyncSummary(
                uploadedCount = 0,
                duplicateCount = 0,
                skippedNoPulseCount = 0,
                failedCount = 0,
                syncedAt = now,
                lines = listOf("Up to date. No new SpO2 records in Health Connect.")
            )
        }

        val minTime = oxygenRecords.minOf { it.time }.minusMillis(HEART_RATE_WINDOW_MS)
        val maxTime = oxygenRecords.maxOf { it.time }.plusMillis(HEART_RATE_WINDOW_MS)
        val heartSamples = readAllHeartRateSamples(client, minTime, maxTime)

        var uploaded = 0
        var duplicates = 0
        var skippedNoPulse = 0
        var failed = 0
        val lines = mutableListOf<String>()
        val seenTimes = HashSet<Instant>()

        for (record in oxygenRecords.sortedBy { it.time }) {
            if (!seenTimes.add(record.time)) {
                duplicates++
                continue
            }

            val spo2 = record.percentage.value.roundToInt()
            if (spo2 !in 50..100) {
                lines.add("Skipped out-of-range SpO2 ($spo2%) at ${record.time}")
                continue
            }

            val pulse = findClosestPulse(record.time, heartSamples)
            if (pulse == null) {
                skippedNoPulse++
                lines.add("Skipped SpO2 $spo2% at ${record.time} (no matching heart rate within 15 min)")
                continue
            }

            val origin = record.metadata.dataOrigin.packageName
            try {
                val res = CareConnectApi.uploadReading(
                    baseUrl = baseUrl,
                    token = token,
                    spo2 = spo2,
                    pulse = pulse,
                    measuredAtIso = record.time.toString()
                )
                if (res.created) {
                    uploaded++
                    lines.add(
                        "Uploaded SpO2 ${res.spo2}% · Pulse ${res.pulse} bpm " +
                            "[${res.flagLevel.uppercase()}] from $origin"
                    )
                } else {
                    duplicates++
                }
            } catch (err: Exception) {
                failed++
                lines.add("Failed at ${record.time}: ${err.message}")
            }
        }

        if (failed == 0) {
            prefs.edit()
                .putString(KEY_CHANGES_TOKEN, nextToken)
                .putLong(KEY_LAST_SYNC_MS, now.toEpochMilli())
                .apply()
        }

        return SyncSummary(uploaded, duplicates, skippedNoPulse, failed, now, lines)
    }

    private suspend fun readIncrementalFromChanges(
        client: HealthConnectClient,
        initialToken: String,
        now: Instant,
    ): Pair<List<OxygenSaturationRecord>, String> {
        var currentToken = initialToken
        val records = mutableListOf<OxygenSaturationRecord>()

        do {
            val response = client.getChanges(currentToken)
            if (response.changesTokenExpired) {
                val since = now.minus(30, ChronoUnit.DAYS)
                val fallback = readAllOxygenRecords(client, since, now)
                val freshToken = client.getChangesToken(
                    ChangesTokenRequest(recordTypes = setOf(OxygenSaturationRecord::class))
                )
                return fallback to freshToken
            }

            for (change in response.changes) {
                if (change is UpsertionChange && change.record is OxygenSaturationRecord) {
                    val rec = change.record as OxygenSaturationRecord
                    if (rec.metadata.dataOrigin.packageName != context.packageName) {
                        records.add(rec)
                    }
                }
            }
            currentToken = response.nextChangesToken
        } while (response.hasMore)

        return records to currentToken
    }

    private suspend fun readAllOxygenRecords(
        client: HealthConnectClient,
        start: Instant,
        end: Instant,
    ): List<OxygenSaturationRecord> {
        val all = mutableListOf<OxygenSaturationRecord>()
        var pageToken: String? = null
        do {
            val response = client.readRecords(
                ReadRecordsRequest(
                    recordType = OxygenSaturationRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(start, end),
                    pageToken = pageToken
                )
            )
            all.addAll(response.records)
            pageToken = response.pageToken
        } while (pageToken != null)
        return all
    }

    private suspend fun readAllHeartRateSamples(
        client: HealthConnectClient,
        start: Instant,
        end: Instant,
    ): List<HeartRateRecord.Sample> {
        val samples = mutableListOf<HeartRateRecord.Sample>()
        var pageToken: String? = null
        do {
            val response = client.readRecords(
                ReadRecordsRequest(
                    recordType = HeartRateRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(start, end),
                    pageToken = pageToken
                )
            )
            for (record in response.records) {
                samples.addAll(record.samples)
            }
            pageToken = response.pageToken
        } while (pageToken != null)
        return samples
    }

    private fun findClosestPulse(
        targetTime: Instant,
        samples: List<HeartRateRecord.Sample>,
    ): Int? {
        val targetMs = targetTime.toEpochMilli()
        var bestBpm: Int? = null
        var bestDiffMs = Long.MAX_VALUE

        for (sample in samples) {
            val bpm = sample.beatsPerMinute.toInt()
            if (bpm !in 20..250) continue
            val diff = abs(sample.time.toEpochMilli() - targetMs)
            if (diff <= HEART_RATE_WINDOW_MS && diff < bestDiffMs) {
                bestDiffMs = diff
                bestBpm = bpm
            }
        }
        return bestBpm
    }
}
