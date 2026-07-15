param(
    [string]$Branch,
    [string]$Commit,
    [string]$Environment = "local-docker",
    [ValidateSet("docker", "local")]
    [string]$ImportMode = "docker"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\python.exe"
$reportDirectory = Join-Path $root "backend\test-results"
$report = Join-Path $reportDirectory "junit.xml"
$compose = Join-Path $root "infra\docker-compose.yml"

New-Item -ItemType Directory -Force -Path $reportDirectory | Out-Null

& $python -m pytest (Join-Path $root "backend\tests") -q "--junitxml=$report"
$testExitCode = $LASTEXITCODE

if ($ImportMode -eq "docker") {
    & docker compose -f $compose cp $report "backend:/tmp/junit.xml"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $arguments = @(
        "compose", "-f", $compose, "exec", "-T", "-e", "ENV=production",
        "backend", "python", "-m", "app.quality.import_junit", "/tmp/junit.xml",
        "--source", "local", "--environment", $Environment
    )
    if ($Branch) { $arguments += @("--branch", $Branch) }
    if ($Commit) { $arguments += @("--commit", $Commit) }
    & docker @arguments
    $importExitCode = $LASTEXITCODE
}
else {
    Push-Location (Join-Path $root "backend")
    try {
        $arguments = @(
            "-m", "app.quality.import_junit", $report,
            "--source", "local", "--environment", $Environment
        )
        if ($Branch) { $arguments += @("--branch", $Branch) }
        if ($Commit) { $arguments += @("--commit", $Commit) }
        & $python @arguments
        $importExitCode = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }
}

if ($importExitCode -ne 0) { exit $importExitCode }
exit $testExitCode
