# Déploiement Azure I-BEE

ACR est un registre d'images ; il n'exécute aucun conteneur. Cette configuration déploie les images I-BEE dans Azure Container Apps et les données dans Azure Database for PostgreSQL Flexible Server.

| Élément | Service Azure |
| --- | --- |
| Frontend | Azure Container App `ibee-frontend` |
| Backend et webhook LoRaWAN | Azure Container App `ibee-backend` |
| PostgreSQL / TimescaleDB | Azure Database for PostgreSQL Flexible Server |
| Prometheus | Azure Container App interne `ibee-prometheus` |
| Grafana | Azure Container App `ibee-grafana` |
| Images | Azure Container Registry |

## Prérequis

- Azure CLI connecté avec `az login` et une souscription sélectionnée ;
- droits de création sur le groupe de ressources ;
- images ACR construites par le workflow GitHub après le push sur `main` ;
- extension Azure Container Apps installable par Azure CLI.

Le workflow `.github/workflows/quality.yml` publie uniquement `ibee-backend` et `ibee-frontend` dans ACR, puis met à jour uniquement ces deux Azure Container Apps. Grafana, Prometheus et PostgreSQL ne sont ni reconstruits ni modifiés par le pipeline. Configurez dans GitHub les secrets OIDC Azure déjà listés dans le workflow, ainsi que les variables `ACR_NAME`, `ACR_LOGIN_SERVER` et `AZURE_RESOURCE_GROUP`.

## Déploiement initial

1. Copiez `infra/azure/production.env.example` dans un emplacement non versionné et remplacez les valeurs factices.
2. Publiez le code sur `main`, puis attendez la fin du workflow GitHub afin que les images soient dans ACR.
3. Exécutez le script ci-dessous depuis PowerShell. Préférez un tag immuable, par exemple `sha-<commit>`, plutôt que `latest`.

```powershell
./infra/azure/deploy-container-apps.ps1 `
  -ResourceGroup "rg-ibee-prod" `
  -Location "francecentral" `
  -AcrName "ibeeplatformacr" `
  -PostgresServerName "ibee-postgres-unique" `
  -PostgresAdminLogin "ibeeadmin" `
  -PostgresAdminPassword "<mot-de-passe-postgresql>" `
  -AppSecretKey "<secret-jwt-long-et-aleatoire>" `
  -GroqApiKey "<cle-groq>" `
  -GrafanaAdminPassword "<mot-de-passe-grafana>" `
  -ImageTag "sha-<commit>"
```

Une souscription Azure for Students peut limiter une région à un seul environnement Container Apps. Réutilisez l'environnement existant avec les paramètres suivants, après l'avoir identifié par `az containerapp env list --output table` :

```powershell
  -ContainerAppsEnvironmentName "<nom-environnement-existant>" `
  -ContainerAppsEnvironmentResourceGroup "<groupe-de-ressources-environnement>"
```

Le script affiche les URL HTTPS du frontend, du backend, de Grafana et du webhook. Il configure le frontend avec l'URL publique du backend au démarrage du conteneur : aucune reconstruction de l'image frontend n'est nécessaire après la création du backend.

## PostgreSQL et les ruches

Une base Azure neuve contient les tables créées au démarrage du backend, mais aucune ruche, aucun utilisateur ni historique. Pour retrouver votre démonstration locale, migrez les données existantes.

```powershell
docker compose -f infra/docker-compose.yml exec -T db pg_dump -U ibee -d ibee -Fc > ibee-local.backup
```

Ajoutez temporairement votre adresse IP publique au pare-feu PostgreSQL Azure, puis restaurez le fichier avec un client PostgreSQL 16 :

```powershell
az postgres flexible-server firewall-rule create `
  --resource-group "rg-ibee-prod" `
  --server-name "ibee-postgres-unique" `
  --name "migration-locale" `
  --start-ip-address "<votre-ip-publique>" `
  --end-ip-address "<votre-ip-publique>"

docker run --rm -i postgres:16 pg_restore `
  --host "ibee-postgres-unique.postgres.database.azure.com" `
  --port 5432 `
  --username "ibeeadmin" `
  --dbname "ibee" `
  --no-owner --clean --if-exists < ibee-local.backup
```

Le mot de passe PostgreSQL vous sera demandé. Supprimez ensuite la règle de pare-feu temporaire. Pour la production, remplacez l'accès public de démonstration par une intégration VNet privée entre Container Apps et PostgreSQL.

## Webhook LoRaWAN

Oui : le backend Azure reste accessible pour les requêtes POST. Configurez dans ChirpStack l'URL affichée par le script :

```text
https://<backend-fqdn>/webhooks/chirpstack/uplink
```

Cette route est publiquement accessible pour recevoir les uplinks. Avant un déploiement réel, protégez-la avec un secret partagé au niveau de ChirpStack ou d'Azure API Management.

## Exploitation

- Le backend est limité à une réplique afin de conserver le cache Groq de 60 secondes cohérent.
- Prometheus est interne à l'environnement Container Apps ; Grafana accède à ses métriques sans exposition publique de Prometheus.
- Les secrets sont créés comme secrets Container Apps et ne doivent jamais être ajoutés à `.env`, Git ou GitHub Variables.
