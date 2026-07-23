# Publication d'images I-BEE dans Azure Container Registry

Le workflow GitHub construit uniquement les images maintenues par I-BEE :

- `ibee-backend` a partir de `backend/Dockerfile` ;
- `ibee-frontend` a partir de `frontend/Dockerfile`.

ChirpStack, Camunda, Elasticsearch, Grafana et PostgreSQL sont des services
tiers. Ils ne sont pas reconstruits par le projet. Une politique reseau peut
justifier leur copie dans ACR avec `az acr import`, mais ce n'est pas une phase
de build I-BEE.

## 1. Creer le registre

```powershell
$resourceGroup = "rg-ibee-pfa"
$location = "francecentral"
$acrName = "<nom-acr-unique-sans-tiret>"

az group create --name $resourceGroup --location $location
az acr create --name $acrName --resource-group $resourceGroup --sku Basic
az acr show --name $acrName --query loginServer --output tsv
```

## 2. Configurer l'identite GitHub avec OIDC

Dans Microsoft Entra ID, creez une application ou une identite geree avec une
credential federated pour le depot `MoutaoikilMohamed/IBEE-Plateform` et la
branche `main`. Donnez-lui le role `AcrPush` sur le registre (ou le role
`Container Registry Repository Writer` si le registre utilise les roles ABAC).

Dans GitHub, ouvrez `Settings > Secrets and variables > Actions` et ajoutez :

Secrets :

- `AZURE_CLIENT_ID`
- `AZURE_TENANT_ID`
- `AZURE_SUBSCRIPTION_ID`

Variables :

- `ACR_NAME` : par exemple `ibeeplatformacr`
- `ACR_LOGIN_SERVER` : par exemple `ibeeplatformacr.azurecr.io`
- `VITE_API_URL` : URL publique HTTPS du backend, par exemple
  `https://ibee-api.<domaine>`

Le workflow `quality.yml` emploie OIDC : aucun mot de passe ACR ni secret
Docker n'est stocke dans GitHub.

## 3. Images publiees

Sur un push vers `main`, apres le succes des tests, GitHub publie :

```text
<acr>.azurecr.io/ibee-backend:sha-<commit>
<acr>.azurecr.io/ibee-backend:latest
<acr>.azurecr.io/ibee-frontend:sha-<commit>
<acr>.azurecr.io/ibee-frontend:latest
```

Les tags SHA sont immuables et doivent etre utilises pour un deploiement. Le
tag `latest` sert uniquement a la demonstration ou au developpement.

## Images tierces optionnelles

Si une regle Azure impose que toutes les images transitent par ACR, importez
les images officielles sans les reconstruire :

```powershell
az acr import --name $acrName --source docker.io/chirpstack/chirpstack:4 --image thirdparty/chirpstack:4
az acr import --name $acrName --source docker.io/camunda/camunda:8.8.31 --image thirdparty/camunda:8.8.31
```

Pour le PFA, ChirpStack reste preferable en environnement local ou sur une VM
ou un cluster : son gateway bridge utilise UDP. Camunda et Elasticsearch sont
egalement des services etatful a deployer separement, pas des composants du
frontend ou du backend I-BEE.
