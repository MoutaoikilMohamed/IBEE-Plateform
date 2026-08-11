param(
    [string]$DeviceEui = "70b3d57ed0064a12",
    [string]$ApiBaseUrl = "http://localhost:8000",
    [int]$DelaySeconds = 2
)

$ErrorActionPreference = "Stop"

# The persisted value guarantees a new source event id on every execution.
$stateDirectory = Join-Path $PSScriptRoot ".sequence-state"
$stateFile = Join-Path $stateDirectory ("biological-critical-" + $DeviceEui.ToLowerInvariant() + ".txt")
if (-not (Test-Path $stateDirectory)) {
    New-Item -ItemType Directory -Path $stateDirectory | Out-Null
}

$nextSequence = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
if (Test-Path $stateFile) {
    $savedSequence = [long](Get-Content $stateFile -Raw)
    $nextSequence = [Math]::Max($nextSequence, $savedSequence + 1)
}

# The four readings model one biological progression for the same hive.
# The final reading exceeds the policy's critical thresholds:
# temperature > 40 C, humidity > 85 %, and battery < 3.1 V.
$readings = @(
    @{ name = "stable"; temperature_c = 34.4; humidity_pct = 59; weight_kg = 41.8; battery_v = 3.95; door_open = $false; sound_level = 44 },
    @{ name = "temperature-attention"; temperature_c = 38.2; humidity_pct = 69; weight_kg = 41.5; battery_v = 3.74; door_open = $false; sound_level = 57 },
    @{ name = "battery-degraded"; temperature_c = 37.0; humidity_pct = 74; weight_kg = 40.8; battery_v = 3.32; door_open = $true; sound_level = 71 },
    @{ name = "critical"; temperature_c = 41.5; humidity_pct = 88; weight_kg = 39.6; battery_v = 3.00; door_open = $true; sound_level = 94 }
)

$cycleStartedAt = [DateTime]::UtcNow.AddMinutes(-3)

for ($index = 0; $index -lt $readings.Count; $index++) {
    $reading = $readings[$index]
    $sequence = $nextSequence + $index
    $observedAt = $cycleStartedAt.AddMinutes($index).ToString("o")
    $payload = @{
        deduplicationId = "biological-critical-$($DeviceEui.ToLowerInvariant())-$sequence"
        time = $observedAt
        deviceInfo = @{
            tenantId = "ibee-simulation"
            applicationId = "ibee-biological-lab"
            deviceName = "Biological critical cycle $DeviceEui"
            devEui = $DeviceEui.ToLowerInvariant()
            tags = @{ profile = "biological-v1"; scenario = "critical-sequence" }
        }
        devAddr = "01020304"
        fCnt = $sequence
        fPort = 1
        data = ""
        object = @{
            payload_version = "1.0.0"
            temperature_c = $reading.temperature_c
            humidity_pct = $reading.humidity_pct
            weight_kg = $reading.weight_kg
            battery_v = $reading.battery_v
            door_open = $reading.door_open
            sound_level = $reading.sound_level
        }
        rxInfo = @()
        txInfo = @{}
        regionConfigId = "eu868"
    }

    Write-Host "[$($index + 1)/$($readings.Count) - $($reading.name)] device=$DeviceEui sequence=$sequence"
    $response = Invoke-RestMethod -Method Post -Uri "$ApiBaseUrl/webhooks/chirpstack/uplink" `
        -ContentType "application/json" `
        -Body ($payload | ConvertTo-Json -Depth 8)

    if ($response.status -ne "biological_measurement_persisted") {
        $reason = if ($response.reason_code) { " reason_code=$($response.reason_code)" } else { "" }
        throw "The backend did not persist biological reading '$($reading.name)' (status=$($response.status)$reason)."
    }

    Write-Host "  -> $($response.status), measurement_id=$($response.measurement_id), hive_id=$($response.hive_id)"
    if ($response.biological_severity) {
        Write-Host "  -> severity=$($response.biological_severity)"
    }

    Set-Content -Path $stateFile -Value $sequence -NoNewline
    if ($index -lt ($readings.Count - 1)) {
        Start-Sleep -Seconds $DelaySeconds
    }
}

Write-Host "Four biological observations were sent. The fourth is intentionally critical."
