# Allow CareConnect dev server (port 3000) from other devices on your network (phone).
# Run once in PowerShell *as Administrator*:
#   Set-ExecutionPolicy -Scope Process Bypass; & "$PSScriptRoot\allow-careconnect-firewall.ps1"

$port = if ($env:PORT) { $env:PORT } else { 3000 }
$ruleName = "CareConnect dev TCP $port"

$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "Firewall rule already exists: $ruleName"
} else {
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow | Out-Null
  Write-Host "Added firewall rule: $ruleName"
}

Write-Host "Phones on the same Wi-Fi can reach http://<your-laptop-ip>:$port/patient/"
Write-Host "Find your IP: ipconfig  (IPv4 Address)"
Write-Host "Or from the project: cd server && npm run phone-url"