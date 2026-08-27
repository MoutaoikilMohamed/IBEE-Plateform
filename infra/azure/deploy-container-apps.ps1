[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)] [string] $ResourceGroup,
  [Parameter(Mandatory = $true)] [string] $Location,
  [Parameter(Mandatory = $true)] [string] $AcrName,
  [Parameter(Mandatory = $true)] [string] $PostgresServerName,
  [Parameter(Mandatory = $true)] [string] $PostgresAdminLogin,
  [Parameter(Mandatory = $true)] [string] $PostgresAdminPassword,
  [Parameter(Mandatory = $true)] [string] $AppSecretKey,
  [Parameter(Mandatory = $true)] [string] $GroqApiKey,
  [Parameter(Mandatory = $true)] [string] $GrafanaAdminPassword,
  [string] $DatabaseName = "ibee",
  [string] $ImageTag = "latest",
  [string] $ContainerAppsEnvironmentName = "",
  [string] $ContainerAppsEnvironmentResourceGroup = ""
)

$ErrorActionPreference = "Stop"

function Get-AzureId([string] $Command) {
  return (Invoke-Expression $Command).Trim()
}

az extension add --name containerapp --upgrade --only-show-errors
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.OperationalInsights --wait
az provider register --namespace Microsoft.DBforPostgreSQL --wait
az group create --name $ResourceGroup --location $Location --output none

$acrExists = az acr show --name $AcrName --resource-group $ResourceGroup --query id --output tsv 2>$null
if (-not $acrExists) {
  az acr create --name $AcrName --resource-group $ResourceGroup --sku Basic --output none
}

$workspaceName = "$ResourceGroup-logs"
$workspaceId = az monitor log-analytics workspace show --resource-group $ResourceGroup --workspace-name $workspaceName --query customerId --output tsv 2>$null
if (-not $workspaceId) {
  az monitor log-analytics workspace create --resource-group $ResourceGroup --workspace-name $workspaceName --location $Location --output none
  $workspaceId = Get-AzureId "az monitor log-analytics workspace show --resource-group $ResourceGroup --workspace-name $workspaceName --query customerId --output tsv"
}
$workspaceKey = Get-AzureId "az monitor log-analytics workspace get-shared-keys --resource-group $ResourceGroup --workspace-name $workspaceName --query primarySharedKey --output tsv"

$environmentName = if ($ContainerAppsEnvironmentName) { $ContainerAppsEnvironmentName } else { "$ResourceGroup-apps" }
$environmentResourceGroup = if ($ContainerAppsEnvironmentResourceGroup) { $ContainerAppsEnvironmentResourceGroup } else { $ResourceGroup }
$environmentId = az containerapp env show --name $environmentName --resource-group $environmentResourceGroup --query id --output tsv 2>$null
if (-not $environmentId) {
  az containerapp env create --name $environmentName --resource-group $environmentResourceGroup --location $Location --logs-workspace-id $workspaceId --logs-workspace-key $workspaceKey --output none
  $environmentId = Get-AzureId "az containerapp env show --name $environmentName --resource-group $environmentResourceGroup --query id --output tsv"
}

$identityName = "$ResourceGroup-acr-pull"
$identityId = az identity show --name $identityName --resource-group $ResourceGroup --query id --output tsv 2>$null
if (-not $identityId) {
  az identity create --name $identityName --resource-group $ResourceGroup --location $Location --output none
  $identityId = Get-AzureId "az identity show --name $identityName --resource-group $ResourceGroup --query id --output tsv"
}
$identityPrincipalId = Get-AzureId "az identity show --name $identityName --resource-group $ResourceGroup --query principalId --output tsv"
$acrId = Get-AzureId "az acr show --name $AcrName --resource-group $ResourceGroup --query id --output tsv"
az role assignment create --assignee-object-id $identityPrincipalId --assignee-principal-type ServicePrincipal --role AcrPull --scope $acrId --output none 2>$null

$postgresExists = az postgres flexible-server show --name $PostgresServerName --resource-group $ResourceGroup --query id --output tsv 2>$null
if (-not $postgresExists) {
  az postgres flexible-server create --resource-group $ResourceGroup --name $PostgresServerName --location $Location --admin-user $PostgresAdminLogin --admin-password $PostgresAdminPassword --sku-name Standard_B1ms --tier Burstable --version 16 --storage-size 32 --public-access 0.0.0.0 --yes --output none
}
az postgres flexible-server db create --resource-group $ResourceGroup --server-name $PostgresServerName --name $DatabaseName --output none

$acrLoginServer = Get-AzureId "az acr show --name $AcrName --resource-group $ResourceGroup --query loginServer --output tsv"
$postgresHost = "$PostgresServerName.postgres.database.azure.com"
$encodedPassword = [uri]::EscapeDataString($PostgresAdminPassword)
$databaseUrl = "postgresql+psycopg://$PostgresAdminLogin`:$encodedPassword@$postgresHost`:5432/$DatabaseName?sslmode=require"

az containerapp create --name ibee-backend --resource-group $ResourceGroup --environment $environmentId --image "$acrLoginServer/ibee-backend:$ImageTag" --user-assigned $identityId --registry-server $acrLoginServer --registry-identity $identityId --target-port 8000 --ingress external --min-replicas 1 --max-replicas 1 --secrets "database-url=$databaseUrl" "app-secret-key=$AppSecretKey" "groq-api-key=$GroqApiKey" --env-vars "DATABASE_URL=secretref:database-url" "SECRET_KEY=secretref:app-secret-key" "GROQ_API_KEY=secretref:groq-api-key" "GROQ_MODEL=openai/gpt-oss-20b" "ENV=production" "KAFKA_ENABLED=false" "EMAIL_DELIVERY_MODE=console" "ALLOWED_ORIGINS=*" --output none
$backendFqdn = Get-AzureId "az containerapp show --name ibee-backend --resource-group $ResourceGroup --query properties.configuration.ingress.fqdn --output tsv"

az containerapp create --name ibee-prometheus --resource-group $ResourceGroup --environment $environmentId --image "$acrLoginServer/ibee-prometheus:$ImageTag" --user-assigned $identityId --registry-server $acrLoginServer --registry-identity $identityId --target-port 9090 --ingress internal --min-replicas 1 --max-replicas 1 --env-vars "BACKEND_METRICS_TARGET=$backendFqdn:443" --output none

az containerapp create --name ibee-grafana --resource-group $ResourceGroup --environment $environmentId --image "$acrLoginServer/ibee-grafana:$ImageTag" --user-assigned $identityId --registry-server $acrLoginServer --registry-identity $identityId --target-port 3000 --ingress external --min-replicas 1 --max-replicas 1 --secrets "grafana-admin-password=$GrafanaAdminPassword" "postgres-password=$PostgresAdminPassword" --env-vars "GF_SECURITY_ADMIN_USER=admin" "GF_SECURITY_ADMIN_PASSWORD=secretref:grafana-admin-password" "PROMETHEUS_URL=http://ibee-prometheus" "POSTGRES_HOST=$postgresHost" "POSTGRES_USER=$PostgresAdminLogin" "POSTGRES_PASSWORD=secretref:postgres-password" "POSTGRES_DATABASE=$DatabaseName" --output none

az containerapp create --name ibee-frontend --resource-group $ResourceGroup --environment $environmentId --image "$acrLoginServer/ibee-frontend:$ImageTag" --user-assigned $identityId --registry-server $acrLoginServer --registry-identity $identityId --target-port 80 --ingress external --min-replicas 1 --max-replicas 2 --env-vars "API_URL=https://$backendFqdn" --output none

$frontendFqdn = Get-AzureId "az containerapp show --name ibee-frontend --resource-group $ResourceGroup --query properties.configuration.ingress.fqdn --output tsv"
$grafanaFqdn = Get-AzureId "az containerapp show --name ibee-grafana --resource-group $ResourceGroup --query properties.configuration.ingress.fqdn --output tsv"
az containerapp update --name ibee-backend --resource-group $ResourceGroup --set-env-vars "FRONTEND_URL=https://$frontendFqdn" "ALLOWED_ORIGINS=https://$frontendFqdn" --output none

Write-Host "Frontend: https://$frontendFqdn"
Write-Host "Backend: https://$backendFqdn"
Write-Host "Webhook: https://$backendFqdn/webhooks/chirpstack/uplink"
Write-Host "Grafana: https://$grafanaFqdn"
