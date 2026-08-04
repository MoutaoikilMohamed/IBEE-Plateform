[CmdletBinding()]
param(
    [string]$DeviceEui = "70b3d57ed0064a12",

    [string]$ApiBaseUrl = "http://localhost:8000",

    [ValidateRange(0, 30)]
    [int]$DelaySeconds = 2
)

$ErrorActionPreference = "Stop"

$senderScript = Join-Path $PSScriptRoot "Send-OperationalChirpStackEvent.ps1"
$stateDirectory = Join-Path $PSScriptRoot ".sequence-state"
$stateFile = Join-Path $stateDirectory ("{0}.txt" -f $DeviceEui.ToLowerInvariant())

if (-not (Test-Path -LiteralPath $stateDirectory)) {
    New-Item -ItemType Directory -Path $stateDirectory | Out-Null
}

$currentUnixSequence = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$lastSequence = $null

if (Test-Path -LiteralPath $stateFile) {
    $storedSequence = (Get-Content -LiteralPath $stateFile -Raw).Trim()
    [long]$parsedSequence = 0
    if ([long]::TryParse($storedSequence, [ref]$parsedSequence)) {
        $lastSequence = $parsedSequence
    }
}

$firstSequence = if ($null -eq $lastSequence) {
    $currentUnixSequence
}
else {
    [Math]::Max($currentUnixSequence, $lastSequence + 1)
}

# This cycle creates five distinct operational situations for the same hive.
$scenarios = @(
    "normal",
    "lid-open",
    "reference-lost",
    "geofence-exit",
    "power-loss"
)
$bootId = "SIM-OPERATIONAL-CYCLE"

Write-Host "Operational cycle: device=$DeviceEui | first sequence=$firstSequence"

for ($index = 0; $index -lt $scenarios.Count; $index++) {
    $sequenceNumber = $firstSequence + $index
    $scenario = $scenarios[$index]

    & $senderScript `
        -DeviceEui $DeviceEui `
        -Scenario $scenario `
        -ApiBaseUrl $ApiBaseUrl `
        -BootId $bootId `
        -SequenceNumber $sequenceNumber

    Set-Content -LiteralPath $stateFile -Value $sequenceNumber -NoNewline

    if ($index -lt ($scenarios.Count - 1) -and $DelaySeconds -gt 0) {
        Start-Sleep -Seconds $DelaySeconds
    }
}

Write-Host "Cycle complete: 5 events sent to device=$DeviceEui."
