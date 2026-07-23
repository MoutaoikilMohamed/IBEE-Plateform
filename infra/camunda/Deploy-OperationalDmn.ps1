param(
    [string]$CamundaApiBaseUrl = "http://localhost:8088/v2",
    [ValidateSet("operational", "environmental", "all")]
    [string]$PolicyGroup = "operational"
)

$ErrorActionPreference = "Stop"
$dmnRoot = Join-Path $PSScriptRoot "dmn"
if ($PolicyGroup -eq "operational") {
    $models = Get-ChildItem -Path $dmnRoot -Filter *.dmn -File | Sort-Object Name
} elseif ($PolicyGroup -eq "environmental") {
    $models = Get-ChildItem -Path (Join-Path $dmnRoot "environmental") -Filter *.dmn -File | Sort-Object Name
} else {
    $models = Get-ChildItem -Path $dmnRoot -Filter *.dmn -Recurse | Sort-Object FullName
}

if ($models.Count -eq 0) {
    throw "No DMN model was found in infra/camunda/dmn."
}

$arguments = @("--fail-with-body", "--silent", "--show-error", "-X", "POST", "$CamundaApiBaseUrl/deployments", "-H", "Accept: application/json")
foreach ($model in $models) {
    $arguments += "-F"
    $arguments += "resources=@$($model.FullName)"
}

$response = & curl.exe @arguments
if ($LASTEXITCODE -ne 0) {
    throw "Camunda deployment failed with exit code $LASTEXITCODE."
}

Write-Host "I-BEE $PolicyGroup DMN deployment completed:"
$response | ConvertFrom-Json | ConvertTo-Json -Depth 8
