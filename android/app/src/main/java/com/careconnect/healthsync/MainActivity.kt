package com.careconnect.healthsync

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.ZoneId
import java.time.format.DateTimeFormatter

class MainActivity : AppCompatActivity() {

    private companion object {
        const val PREFS_AUTH = "careconnect_auth"
        const val KEY_BASE_URL = "base_url"
        const val KEY_TOKEN = "token"
        const val KEY_NAME = "name"
    }

    private lateinit var syncManager: HealthConnectSyncManager
    private lateinit var accountStatusText: TextView
    private lateinit var loginCard: LinearLayout
    private lateinit var syncCard: LinearLayout
    private lateinit var serverUrlInput: EditText
    private lateinit var emailInput: EditText
    private lateinit var passwordInput: EditText
    private lateinit var loginButton: Button
    private lateinit var hcStatusText: TextView
    private lateinit var lastSyncedText: TextView
    private lateinit var grantPermissionButton: Button
    private lateinit var grantBackgroundButton: Button
    private lateinit var syncNowButton: Button
    private lateinit var logoutButton: Button
    private lateinit var syncLogText: TextView

    private var isSyncing = false
    private var autoSyncedThisSession = false
    private val timeFormatter = DateTimeFormatter.ofPattern("MMM d, HH:mm:ss")
        .withZone(ZoneId.systemDefault())

    private val requestPermissionsLauncher = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { granted ->
        if (granted.containsAll(HealthConnectSyncManager.CORE_PERMISSIONS)) {
            syncLogText.text = "Health Connect permissions granted."
            if (granted.contains(HealthConnectSyncManager.BACKGROUND_PERMISSION)) {
                HealthSyncWorker.schedule(this)
            }
            autoSyncedThisSession = false
        } else {
            syncLogText.text = "Permissions missing. Please allow SpO2 and Heart Rate access."
        }
        refreshHealthConnectStatus()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        syncManager = HealthConnectSyncManager(this)
        accountStatusText = findViewById(R.id.accountStatusText)
        loginCard = findViewById(R.id.loginCard)
        syncCard = findViewById(R.id.syncCard)
        serverUrlInput = findViewById(R.id.serverUrlInput)
        emailInput = findViewById(R.id.emailInput)
        passwordInput = findViewById(R.id.passwordInput)
        loginButton = findViewById(R.id.loginButton)
        hcStatusText = findViewById(R.id.hcStatusText)
        lastSyncedText = findViewById(R.id.lastSyncedText)
        grantPermissionButton = findViewById(R.id.grantPermissionButton)
        grantBackgroundButton = findViewById(R.id.grantBackgroundButton)
        syncNowButton = findViewById(R.id.syncNowButton)
        logoutButton = findViewById(R.id.logoutButton)
        syncLogText = findViewById(R.id.syncLogText)

        val prefs = getSharedPreferences(PREFS_AUTH, MODE_PRIVATE)
        serverUrlInput.setText(prefs.getString(KEY_BASE_URL, getString(R.string.default_server_url)))

        loginButton.setOnClickListener { handleLogin() }
        grantPermissionButton.setOnClickListener { requestCoreAccess() }
        grantBackgroundButton.setOnClickListener {
            requestPermissionsLauncher.launch(
                HealthConnectSyncManager.CORE_PERMISSIONS + HealthConnectSyncManager.BACKGROUND_PERMISSION
            )
        }
        syncNowButton.setOnClickListener { handleSyncNow() }
        logoutButton.setOnClickListener { handleLogout() }

        renderAuthState()
    }

    override fun onResume() {
        super.onResume()
        if (!currentToken().isNullOrBlank()) {
            refreshHealthConnectStatus()
        }
    }

    private fun currentToken(): String? =
        getSharedPreferences(PREFS_AUTH, MODE_PRIVATE).getString(KEY_TOKEN, null)

    private fun currentBaseUrl(): String =
        getSharedPreferences(PREFS_AUTH, MODE_PRIVATE)
            .getString(KEY_BASE_URL, getString(R.string.default_server_url))
            ?: getString(R.string.default_server_url)

    private fun renderAuthState() {
        val prefs = getSharedPreferences(PREFS_AUTH, MODE_PRIVATE)
        val token = prefs.getString(KEY_TOKEN, null)
        val name = prefs.getString(KEY_NAME, null)

        if (token.isNullOrBlank()) {
            accountStatusText.text = "Sign in with your CareConnect patient account"
            loginCard.visibility = View.VISIBLE
            syncCard.visibility = View.GONE
            syncLogText.text = "Waiting for sign in."
        } else {
            accountStatusText.text = "Signed in as ${name ?: "Patient"} (${currentBaseUrl()})"
            loginCard.visibility = View.GONE
            syncCard.visibility = View.VISIBLE
            updateLastSyncedLabel()
            refreshHealthConnectStatus()
        }
    }

    private fun updateLastSyncedLabel() {
        val last = syncManager.lastSyncedAt()
        lastSyncedText.text = if (last != null) {
            "Last synced: ${timeFormatter.format(last)}"
        } else {
            "Last synced: never"
        }
    }

    private fun handleLogin() {
        val baseUrl = serverUrlInput.text.toString().trim()
        val email = emailInput.text.toString().trim()
        val password = passwordInput.text.toString()

        if (baseUrl.isBlank() || email.isBlank() || password.isBlank()) {
            syncLogText.text = "Enter server URL, email, and password."
            return
        }

        loginButton.isEnabled = false
        syncLogText.text = "Signing in..."

        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    CareConnectApi.login(baseUrl, email, password)
                }
                getSharedPreferences(PREFS_AUTH, MODE_PRIVATE).edit()
                    .putString(KEY_BASE_URL, baseUrl)
                    .putString(KEY_TOKEN, result.token)
                    .putString(KEY_NAME, result.userName)
                    .apply()

                passwordInput.setText("")
                autoSyncedThisSession = false
                syncLogText.text = "Signed in as ${result.userName}."
                renderAuthState()
            } catch (err: Exception) {
                syncLogText.text = "Sign in failed: ${err.message}"
            } finally {
                loginButton.isEnabled = true
            }
        }
    }

    private fun refreshHealthConnectStatus() {
        when (syncManager.sdkStatus()) {
            HealthConnectClient.SDK_UNAVAILABLE -> {
                hcStatusText.text = "Health Connect is unavailable on this device."
                grantPermissionButton.visibility = View.GONE
                grantBackgroundButton.visibility = View.GONE
                syncNowButton.isEnabled = false
            }
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> {
                hcStatusText.text = "Health Connect app needs install or update."
                grantPermissionButton.visibility = View.VISIBLE
                grantPermissionButton.isEnabled = true
                grantPermissionButton.text = "Install / Update Health Connect"
                grantBackgroundButton.visibility = View.GONE
                syncNowButton.isEnabled = false
            }
            HealthConnectClient.SDK_AVAILABLE -> {
                val client = syncManager.createClient()
                lifecycleScope.launch {
                    val hasCore = withContext(Dispatchers.IO) { syncManager.hasCorePermissions(client) }
                    val bgSupported = syncManager.isBackgroundReadSupported(client)
                    val hasBg = if (bgSupported) {
                        withContext(Dispatchers.IO) { syncManager.hasBackgroundPermission(client) }
                    } else {
                        false
                    }

                    if (hasCore) {
                        hcStatusText.text = if (hasBg) {
                            "Health Connect ready (auto + background sync active)."
                        } else {
                            "Health Connect ready (SpO2 + Heart Rate granted)."
                        }
                        grantPermissionButton.visibility = View.GONE
                        grantBackgroundButton.visibility =
                            if (bgSupported && !hasBg) View.VISIBLE else View.GONE
                        syncNowButton.isEnabled = !isSyncing

                        if (hasBg) {
                            HealthSyncWorker.schedule(this@MainActivity)
                        }
                        if (!autoSyncedThisSession && !isSyncing) {
                            autoSyncedThisSession = true
                            handleSyncNow()
                        }
                    } else {
                        hcStatusText.text = "Permission required to read SpO2 and Heart Rate."
                        grantPermissionButton.visibility = View.VISIBLE
                        grantPermissionButton.isEnabled = true
                        grantPermissionButton.text = getString(R.string.grant_permission_button)
                        grantBackgroundButton.visibility = View.GONE
                        syncNowButton.isEnabled = false
                    }
                }
            }
        }
    }

    private fun requestCoreAccess() {
        if (syncManager.sdkStatus() == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
            val uri = Uri.parse("market://details?id=${HealthConnectSyncManager.PROVIDER_PACKAGE}")
            startActivity(Intent(Intent.ACTION_VIEW, uri))
            return
        }
        val client = syncManager.createClient()
        val permissions = if (syncManager.isBackgroundReadSupported(client)) {
            HealthConnectSyncManager.CORE_PERMISSIONS + HealthConnectSyncManager.BACKGROUND_PERMISSION
        } else {
            HealthConnectSyncManager.CORE_PERMISSIONS
        }
        requestPermissionsLauncher.launch(permissions)
    }

    private fun handleSyncNow() {
        if (isSyncing) return
        val token = currentToken() ?: return
        val baseUrl = currentBaseUrl()
        val client = syncManager.createClient()

        isSyncing = true
        syncNowButton.isEnabled = false
        syncLogText.text = "Syncing with Health Connect..."

        lifecycleScope.launch {
            try {
                val summary = withContext(Dispatchers.IO) {
                    syncManager.syncLatestReadings(client, baseUrl, token)
                }
                val header = "Sync complete: ${summary.uploadedCount} uploaded, " +
                    "${summary.duplicateCount} already synced, " +
                    "${summary.skippedNoPulseCount} skipped (no pulse), " +
                    "${summary.failedCount} failed."
                syncLogText.text = (listOf(header) + summary.lines).joinToString("\n")
                updateLastSyncedLabel()
            } catch (err: Exception) {
                syncLogText.text = "Sync failed: ${err.message}"
            } finally {
                isSyncing = false
                syncNowButton.isEnabled = true
            }
        }
    }

    private fun handleLogout() {
        HealthSyncWorker.cancel(this)
        syncManager.clearSyncState()
        getSharedPreferences(PREFS_AUTH, MODE_PRIVATE).edit()
            .remove(KEY_TOKEN)
            .remove(KEY_NAME)
            .apply()
        autoSyncedThisSession = false
        renderAuthState()
    }
}
