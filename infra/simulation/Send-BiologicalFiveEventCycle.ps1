param(
    [string]$DeviceEui = "70b3d57ed0064a12",
    [string]$ApiBaseUrl = "http://localhost:8000",
    [int]$DelaySeconds = 2
)

$ErrorActionPreference = "Stop"

$stateDirectory = Join-Path $PSScriptRoot ".sequence-state"
$stateFile = Join-Path $stateDirectory ("biological-" + $DeviceEui.ToLowerInvariant() + ".txt")
if (-not (Test-Path $stateDirectory)) {
    New-Item -ItemType Directory -Path $stateDirectory | Out-Null
}

$nextSequence = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
if (Test-Path $stateFile) {
    $savedSequence = [long](Get-Content $stateFile -Raw)
    $nextSequence = [Math]::Max($nextSequence, $savedSequence + 1)
}

$readings = @(
    @{ name = "stable";      temperature_c = 34.2; humidity_pct = 58; weight_kg = 41.8; battery_v = 3.95; door_open = $false; sound_level = 45 },
    @{ name = "warm-humid";  temperature_c = 38.4; humidity_pct = 78; weight_kg = 41.6; battery_v = 3.82; door_open = $false; sound_level = 60 },
    @{ name = "door-noisy";  temperature_c = 36.2; humidity_pct = 68; weight_kg = 41.1; battery_v = 3.69; door_open = $true;  sound_level = 76 },
    @{ name = "critical";    temperature_c = 41.3; humidity_pct = 87; weight_kg = 40.5; battery_v = 3.02; door_open = $true;  sound_level = 95 },
    @{ name = "recovery";    temperature_c = 34.6; humidity_pct = 60; weight_kg = 41.0; battery_v = 3.90; door_open = $false; sound_level = 48 }
)

foreach ($reading in $readings) {
    $sequence = $nextSequence
    $observedAt = [DateTime]::UtcNow.ToString("o")
    $payload = @{
        deduplicationId = "biological-$($DeviceEui.ToLowerInvariant())-$sequence"
        time = $observedAt
        deviceInfo = @{
            tenantId = "ibee-simulation"
            applicationId = "ibee-biological-lab"
            deviceName = "Biological lab $DeviceEui"
            devEui = $DeviceEui.ToLowerInvariant()
            tags = @{ profile = "biological-v1" }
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

    Write-Host "[$($reading.name)] device=$DeviceEui sequence=$sequence"
    $response = Invoke-RestMethod -Method Post -Uri "$ApiBaseUrl/webhooks/chirpstack/uplink" `
        -ContentType "application/json" `
        -Body ($payload | ConvertTo-Json -Depth 8)
    if ($response.status -ne "biological_measurement_persisted") {
        $reason = if ($response.reason_code) { " reason_code=$($response.reason_code)" } else { "" }
        throw "The backend did not persist the biological reading (status=$($response.status)$reason). Restart or rebuild the backend before running this cycle."
    }
    Write-Host "  -> $($response.status), measurement_id=$($response.measurement_id), hive_id=$($response.hive_id)"

    Set-Content -Path $stateFile -Value $sequence -NoNewline
    $nextSequence++
    if ($reading -ne $readings[-1]) {
        Start-Sleep -Seconds $DelaySeconds
    }
}

Write-Host "Five biological observations were sent for $DeviceEui."
