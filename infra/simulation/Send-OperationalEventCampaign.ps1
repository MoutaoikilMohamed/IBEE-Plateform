param(
    [Parameter(Mandatory = $true)]
    [string]$DeviceEui,

    [string]$ApiBaseUrl = "http://localhost:8000",

    [string]$UnknownDeviceEui = "ffffffffffffffff",

    [int]$DelayMilliseconds = 250
)

<#
.SYNOPSIS
Sends a controlled 20-event operational campaign to the I-BEE ChirpStack webhook.

.DESCRIPTION
The campaign mixes accepted observations with delivery duplicates, idempotency
conflicts, temporal anomalies, context rejection, and local contract failures.
It is designed to make the ingestion trace and Grafana observability dashboard
demonstrable with one command.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function New-OperationalSensors {
    param([string]$Scenario)

    $sensors = @(
        @{ signal_type = "HIVE_AT_REFERENCE"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
        @{ signal_type = "LID_CLOSED"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
        @{ signal_type = "MAIN_POWER_PRESENT"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
        @{ signal_type = "BACKUP_POWER_AVAILABLE"; value = $true; acquisition_status = "OK"; diagnostic_code = $null },
        @{ signal_type = "INSIDE_GEOFENCE"; value = $true; acquisition_status = "OK"; diagnostic_code = $null }
    )

    switch ($Scenario) {
        "lid-open" { $sensors[1].value = $false }
        "reference-lost" { $sensors[0].value = $false }
        "geofence-exit" { $sensors[4].value = $false }
        "backup-unavailable" { $sensors[3].value = $false }
        "power-loss" {
            $sensors[2].value = $false
            $sensors[3].value = $false
        }
        "sensor-fault" {
            $sensors[0].value = $null
            $sensors[0].acquisition_status = "FAULT"
            $sensors[0].diagnostic_code = "OPEN_CIRCUIT"
        }
    }

    return $sensors
}

function New-ChirpStackPayload {
    param(
        [string]$TargetDeviceEui,
        [string]$BootId,
        [long]$SequenceNumber,
        [datetime]$ObservedAt,
        [string]$DeduplicationId,
        [string]$Scenario = "normal"
    )

    $timestamp = $ObservedAt.ToUniversalTime().ToString("o")
    return @{
        # The boot identifier scopes one campaign run. Reusing the same label within
        # a run still exercises duplicate/conflict paths, while separate executions
        # remain independent source deliveries.
        deduplicationId = "$DeduplicationId-$BootId"
        time = $timestamp
        deviceInfo = @{
            devEui = $TargetDeviceEui.ToLowerInvariant()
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
            firmware_version = "campaign-1.0.0"
            observed_at = $timestamp
            sensors = New-OperationalSensors $Scenario
        }
    }
}

function Invoke-EventCase {
    param(
        [int]$Number,
        [string]$Name,
        [string]$Expected,
        [hashtable]$Payload
    )

    $body = $Payload | ConvertTo-Json -Depth 10
    $result = [ordered]@{
        Case = $Number
        Scenario = $Name
        Expected = $Expected
        Http = "-"
        Status = "-"
        Reason = "-"
    }

    try {
        $response = Invoke-WebRequest -Method Post -Uri "$ApiBaseUrl/webhooks/chirpstack/uplink" -ContentType "application/json" -Body $body
        $result.Http = [string][int]$response.StatusCode
        $content = $response.Content | ConvertFrom-Json
        $result.Status = [string]$content.status
        $result.Reason = if ($null -eq $content.reason_code) { "-" } else { [string]$content.reason_code }
    }
    catch {
        $response = $_.Exception.Response
        if ($null -ne $response) {
            $result.Http = [string][int]$response.StatusCode
            $reader = New-Object System.IO.StreamReader($response.GetResponseStream())
            try {
                $errorBody = $reader.ReadToEnd() | ConvertFrom-Json
                $result.Status = if ($errorBody.status) { [string]$errorBody.status } else { "HTTP_ERROR" }
                $result.Reason = if ($errorBody.detail) { [string]$errorBody.detail } else { "HTTP_$($result.Http)" }
            }
            catch {
                $result.Status = "HTTP_ERROR"
                $result.Reason = "HTTP_$($result.Http)"
            }
            finally {
                $reader.Dispose()
            }
        }
        else {
            $result.Status = "CONNECTION_ERROR"
            $result.Reason = $_.Exception.Message
        }
    }

    Write-Host ("[{0:00}] {1} -> {2} ({3})" -f $Number, $Name, $result.Status, $result.Reason)
    if ($DelayMilliseconds -gt 0) {
        Start-Sleep -Milliseconds $DelayMilliseconds
    }
    return [pscustomobject]$result
}

$normalizedDeviceEui = $DeviceEui.ToLowerInvariant()
$stateDirectory = Join-Path $PSScriptRoot ".sequence-state"
$stateFile = Join-Path $stateDirectory ("campaign-" + $normalizedDeviceEui + ".txt")
New-Item -ItemType Directory -Force -Path $stateDirectory | Out-Null

$unixNow = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$lastSequence = if (Test-Path $stateFile) {
    [long](Get-Content -Path $stateFile -Raw).Trim()
}
else {
    0
}
$startSequence = [Math]::Max($unixNow, $lastSequence + 20)
$now = [DateTime]::UtcNow
$bootId = "CAMPAIGN-" + (Get-Date -Format "yyyyMMddHHmmss")
$results = [System.Collections.Generic.List[object]]::new()

Write-Host "I-BEE operational campaign"
Write-Host "Device: $normalizedDeviceEui | boot: $bootId | first sequence: $startSequence"

$baseline = New-ChirpStackPayload $normalizedDeviceEui $bootId $startSequence $now "campaign-baseline" "normal"
$results.Add((Invoke-EventCase 1 "Observation normale" "projected" $baseline))

$results.Add((Invoke-EventCase 2 "Couvercle ouvert" "projected / WARNING" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 1) $now "campaign-lid-open" "lid-open")))
$results.Add((Invoke-EventCase 3 "Secours indisponible" "projected / DEGRADED" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 2) $now "campaign-backup" "backup-unavailable")))
$results.Add((Invoke-EventCase 4 "Reference perdue" "projected / CRITICAL" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 3) $now "campaign-reference" "reference-lost")))
$results.Add((Invoke-EventCase 5 "Sortie de geofence" "projected / CRITICAL" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 4) $now "campaign-geofence" "geofence-exit")))
$results.Add((Invoke-EventCase 6 "Defaut capteur" "projected / signal unavailable" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 5) $now "campaign-fault" "sensor-fault")))
$results.Add((Invoke-EventCase 7 "Retour normal" "projected" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 6) $now "campaign-recovery" "normal")))

$powerLoss = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 7) $now "campaign-power-loss" "power-loss"
$results.Add((Invoke-EventCase 8 "Perte alimentation" "projected / CRITICAL" $powerLoss))
$results.Add((Invoke-EventCase 9 "Doublon de livraison" "duplicate / SOURCE_DELIVERY_DUPLICATE" $powerLoss))

$sourceReuseConflict = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 8) $now "campaign-power-loss" "normal"
$results.Add((Invoke-EventCase 10 "Identifiant source reutilise" "technical_quarantine / conflict" $sourceReuseConflict))

$businessDuplicate = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 7) $now "campaign-business-duplicate" "power-loss"
$results.Add((Invoke-EventCase 11 "Doublon metier" "duplicate / CROSS_SOURCE_DUPLICATE" $businessDuplicate))

$outOfOrder = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 3) $now "campaign-out-of-order" "normal"
$results.Add((Invoke-EventCase 12 "Sequence desordonnee" "historical_only / OUT_OF_ORDER_SEQUENCE" $outOfOrder))

$oldObservation = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 9) $now.AddMinutes(-20) "campaign-old" "normal"
$results.Add((Invoke-EventCase 13 "Observation trop ancienne" "historical_only or temporal_quarantine" $oldObservation))

$futureObservation = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 10) $now.AddMinutes(10) "campaign-future" "normal"
$results.Add((Invoke-EventCase 14 "Observation future" "temporal_quarantine / OBSERVATION_IN_FUTURE" $futureObservation))

$missingDevice = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 11) $now "campaign-missing-device" "normal"
$missingDevice.deviceInfo = @{}
$results.Add((Invoke-EventCase 15 "Contrat technique: device absent" "technical_quarantine / MISSING_DEVICE_ID" $missingDevice))

$missingSourceId = New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 12) $now "campaign-missing-source" "normal"
$missingSourceId.Remove("deduplicationId")
$results.Add((Invoke-EventCase 16 "Contrat technique: source event absent" "technical_quarantine / MISSING_SOURCE_EVENT_ID" $missingSourceId))

$results.Add((Invoke-EventCase 17 "Equipement inconnu" "context_rejected / DEVICE_NOT_REGISTERED" (New-ChirpStackPayload $UnknownDeviceEui $bootId ($startSequence + 13) $now "campaign-unknown-device" "normal")))
$results.Add((Invoke-EventCase 18 "Reprise apres anomalies" "projected" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 14) $now "campaign-resume" "normal")))
$results.Add((Invoke-EventCase 19 "Couvercle ouvert final" "projected / WARNING" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 15) $now "campaign-lid-final" "lid-open")))
$results.Add((Invoke-EventCase 20 "Etat final normal" "projected" (New-ChirpStackPayload $normalizedDeviceEui $bootId ($startSequence + 16) $now "campaign-final-normal" "normal")))

Set-Content -Path $stateFile -Value ($startSequence + 16)

Write-Host ""
Write-Host "Campaign summary"
$results | Format-Table -AutoSize
Write-Host ""
Write-Host "The next execution will use higher sequence numbers: $stateFile"
