param(
    [Parameter(Mandatory = $true)]
    [string]$DeviceEui,

    [ValidateSet(
        "normal",
        "power-loss",
        "lid-open",
        "sensor-fault",
        "reference-lost",
        "geofence-exit",
        "backup-unavailable"
    )]
    [string]$Scenario = "normal",

    [string]$ApiBaseUrl = "http://localhost:8000",

    [string]$BootId = ("SIM-" + (Get-Date -Format "yyyyMMdd")),

    [long]$SequenceNumber = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
)

$sensors = @(
    @{ signal_type = "HIVE_AT_REFERENCE"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
    @{ signal_type = "LID_CLOSED"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
    @{ signal_type = "MAIN_POWER_PRESENT"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
    @{ signal_type = "BACKUP_POWER_AVAILABLE"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
    @{ signal_type = "INSIDE_GEOFENCE"; value = $true; acquisition_status = "OK"; diagnostic_code = $null }
)

switch ($Scenario) {
    "power-loss" {
        $sensors[2].value = $false
        $sensors[3].value = $false
    }
    "lid-open" {
        $sensors[1].value = $false
    }
    "reference-lost" {
        $sensors[0].value = $false
    }
    "geofence-exit" {
        $sensors[4].value = $false
    }
    "backup-unavailable" {
        $sensors[3].value = $false
    }
    "sensor-fault" {
        $sensors[0].value = $null
        $sensors[0].acquisition_status = "FAULT"
        $sensors[0].diagnostic_code = "OPEN_CIRCUIT"
    }
}

$now = [DateTime]::UtcNow.ToString("o")
$payload = @{
    deduplicationId = "sim-" + [guid]::NewGuid().ToString("N")
    time = $now
    deviceInfo = @{
        devEui = $DeviceEui.ToLowerInvariant()
    }
    rxInfo = @(
        @{
            gatewayId = "simulation-gateway"
            rssi = -72
            snr = 7.2
        }
    )
    object = @{
        payload_version = "1.0.0"
        boot_id = $BootId
        sample_sequence = $SequenceNumber
        firmware_version = "simulation-1.0.0"
        observed_at = $now
        sensors = $sensors
    }
}

$body = $payload | ConvertTo-Json -Depth 8
Write-Host "Scenario: $Scenario | device: $DeviceEui | sequence: $SequenceNumber"
try {
    $result = Invoke-RestMethod -Method Post -Uri "$ApiBaseUrl/webhooks/chirpstack/uplink" -ContentType "application/json" -Body $body
    Write-Host "Pipeline outcome:"
    $result | ConvertTo-Json -Depth 5
}
catch {
    $response = $_.Exception.Response
    if ($null -ne $response) {
        $reader = New-Object System.IO.StreamReader($response.GetResponseStream())
        $responseBody = $reader.ReadToEnd()
        throw "Backend returned HTTP $([int]$response.StatusCode): $responseBody"
    }
    throw
}
