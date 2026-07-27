param(
    [Parameter(Mandatory = $true)]
    [ValidateRange(1, 2147483647)]
    [int]$ApiculteurId,

    [ValidateRange(1, 30)]
    [int]$HiveCount = 8,

    [ValidatePattern("^[A-Za-z0-9_-]+$")]
    [string]$HivePrefix = "IBEE-DEMO",

    [ValidateSet("mixed", "normal", "power-loss", "lid-open", "sensor-fault")]
    [string]$Scenario = "mixed",

    [string]$ApiBaseUrl = "http://localhost:8000",

    [switch]$SkipEvents
)

$ErrorActionPreference = "Stop"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$composeFile = Join-Path $repositoryRoot "infra\docker-compose.yml"
$eventScript = Join-Path $PSScriptRoot "Send-OperationalChirpStackEvent.ps1"

function Get-DeviceEui([int]$Index) {
    return "70b3d57e{0:x4}{1:x4}" -f $ApiculteurId, $Index
}

$sqlTemplate = @'
DO $fleet$
DECLARE
    profile_id integer;
    hive_id_value integer;
    hive_name_value text;
    device_eui_value text;
    fleet_index integer;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM apiculteur WHERE id = {{APICULTEUR_ID}} AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Active apiculteur % does not exist', {{APICULTEUR_ID}};
    END IF;

    INSERT INTO operational_profile (name, version, is_active, configuration, created_at)
    VALUES ('operational-standard', '1.0.0', true, '{}'::json, now())
    ON CONFLICT (name, version)
    DO UPDATE SET is_active = true
    RETURNING id INTO profile_id;

    IF profile_id IS NULL THEN
        SELECT id INTO profile_id
        FROM operational_profile
        WHERE name = 'operational-standard' AND version = '1.0.0';
    END IF;

    FOR fleet_index IN 1..{{HIVE_COUNT}} LOOP
        hive_name_value := '{{HIVE_PREFIX}}-' || lpad(fleet_index::text, 2, '0');
        device_eui_value := '70b3d57e'
            || lpad(to_hex({{APICULTEUR_ID}}), 4, '0')
            || lpad(to_hex(fleet_index), 4, '0');

        SELECT id INTO hive_id_value
        FROM hive
        WHERE apiculteur_id = {{APICULTEUR_ID}}
          AND name = hive_name_value
          AND deleted_at IS NULL
        ORDER BY id
        LIMIT 1;

        IF hive_id_value IS NULL THEN
            INSERT INTO hive (
                name,
                location_name,
                apiculteur_id,
                operational_profile_id,
                is_active,
                created_at
            )
            VALUES (
                hive_name_value,
                'Rucher de démonstration',
                {{APICULTEUR_ID}},
                profile_id,
                true,
                now()
            )
            RETURNING id INTO hive_id_value;
        ELSE
            UPDATE hive
            SET operational_profile_id = profile_id,
                is_active = true
            WHERE id = hive_id_value;
        END IF;

        INSERT INTO device (dev_eui, hive_id, status, created_at)
        VALUES (device_eui_value, hive_id_value, 'online', now())
        ON CONFLICT (dev_eui)
        DO UPDATE SET
            hive_id = EXCLUDED.hive_id,
            status = 'online';

        hive_id_value := NULL;
    END LOOP;
END
$fleet$;
'@

$sql = $sqlTemplate.
    Replace("{{APICULTEUR_ID}}", $ApiculteurId.ToString()).
    Replace("{{HIVE_COUNT}}", $HiveCount.ToString()).
    Replace("{{HIVE_PREFIX}}", $HivePrefix)

Write-Host "Preparing $HiveCount hives for apiculteur $ApiculteurId..."
$sql | & docker compose -f $composeFile exec -T db `
    psql -U ibee -d ibee -v ON_ERROR_STOP=1

if ($LASTEXITCODE -ne 0) {
    throw "PostgreSQL fleet preparation failed."
}

if ($SkipEvents) {
    Write-Host "Fleet context prepared. Event publication was skipped."
    exit 0
}

$mixedScenarios = @("normal", "normal", "lid-open", "power-loss", "sensor-fault")
for ($index = 1; $index -le $HiveCount; $index++) {
    $deviceEui = Get-DeviceEui $index
    $selectedScenario = if ($Scenario -eq "mixed") {
        $mixedScenarios[($index - 1) % $mixedScenarios.Count]
    } else {
        $Scenario
    }

    Write-Host "[$index/$HiveCount] $deviceEui -> $selectedScenario"
    & $eventScript `
        -DeviceEui $deviceEui `
        -Scenario $selectedScenario `
        -ApiBaseUrl $ApiBaseUrl `
        -SequenceNumber ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() + $index)

    if ($LASTEXITCODE -ne 0) {
        throw "Event publication failed for device $deviceEui."
    }
}

Write-Host ""
Write-Host "Operational fleet ready."
Write-Host "Refresh the Technician > Operational Twins page."
