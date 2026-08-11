# Observabilite architecturale I-BEE

## Role

Cette couche observe le pipeline operationnel TOR sans participer a ses decisions:

```mermaid
flowchart LR
    B[Backend I-BEE\n/metrics] --> P[Prometheus\ncollecte periodique]
    P --> G[Grafana\ndashboard provisionne]
    W[Worker d'ingestion] --> B
```

Le worker mesure localement son execution. Prometheus collecte ensuite ces mesures via HTTP et Grafana les lit depuis Prometheus. Aucune regle metier, projection ou transaction PostgreSQL n'appelle Prometheus ou Grafana.

## Demarrage local

Dans le fichier `.env` a la racine du depot, definir les identifiants Grafana locaux:

```env
GF_SECURITY_ADMIN_USER=admin
GF_SECURITY_ADMIN_PASSWORD=un-mot-de-passe-local-solide
```

Puis demarrer la couche:

```powershell
docker compose -f infra/docker-compose.yml up -d --build backend prometheus grafana
```

- Backend: `http://localhost:8000/metrics`
- Prometheus: `http://localhost:9090/targets`
- Grafana: `http://localhost:3001` avec les identifiants definis dans `.env`
- Dashboard: `I-BEE - Observabilite du pipeline`

## Metriques exposees

| Metrique Prometheus | Labels bornes | Signification |
| --- | --- | --- |
| `ibee_events_consumed_total` | `source` | Evenements operationnels recus par le backend. |
| `ibee_contract_validation_total` | `result` | Contrat operationnel valide ou invalide. |
| `ibee_adapter_mapping_total` | `result` | Adaptation de la source vers la commande canonique valide ou invalide. |
| `ibee_trust_check_total` | `result` | Nouvel evenement, doublon source, doublon metier ou conflit. |
| `ibee_events_rejected_total` | `stage` | Arret au contrat, a la confiance, au contexte ou au controle temporel. |
| `ibee_temporal_classification_total` | `status` | Evenement frais, stale, hors ordre ou futur. |
| `ibee_signal_admissibility_total` | `result` | Signaux exploitables ou indisponibles. |
| `ibee_event_age_seconds` | aucun | Age `received_at - observed_at`. |
| `ibee_decision_duration_seconds` | aucun | Duree `decided_at - received_at`. |
| `ibee_decisions_total` | `state` | Etats operationnels produits par la politique. |
| `ibee_persistence_total` | `result` | Transaction de projection terminee ou en echec. |
| `ibee_shadow_projection_total` | `result` | Projection PostgreSQL du Shadow reussie ou en echec. |
| `ibee_shadow_projection_duration_seconds` | aucun | Duree `projected_at - decided_at`. |
| `ibee_pipeline_processing_duration_seconds` | aucun | Duree `projected_at - received_at`. |

Prometheus ajoute automatiquement le suffixe `_total` aux compteurs. Les noms declares dans le code n'ajoutent donc pas ce suffixe eux-memes.

Les labels restent volontairement de faible cardinalite. Les identifiants `device_id`, `hive_id`, `source_event_id` et `correlation_id` ne sont jamais des labels Prometheus. Ils restent consultables dans PostgreSQL et dans les traces applicatives.

## Horodatages et limites actuelles

- `observed_at`: instant mesure par l'equipement et decode par la source IoT.
- `received_at`: instant de reception dans la commande canonique I-BEE.
- `decided_at`: instant interne de production de la decision; utilise uniquement pour les histogrammes.
- `projected_at`: instant de mise a jour de `OperationalTwin` en PostgreSQL.
- `broker_enqueued_at`: champ canonique optionnel. L'actuel consumer Kafka ne le renseigne pas encore depuis les metadonnees du broker. La metrique `ibee_transport_wait_seconds` est donc exposee mais non alimentee pour Kafka aujourd'hui; le dashboard n'affiche volontairement pas de p50/p95 de transport.

La projection courante est le `OperationalTwin` persiste dans PostgreSQL, autrement dit le Digital Shadow local I-BEE. Eclipse Ditto n'est pas un composant actif de cette version.

## Lecture du dashboard

1. **Vue d'ensemble**: volume recu, taux de rejet, doublons et succes de projection.
2. **Contrat, adaptation, confiance et decision**: repartition valide/invalide, qualite de livraison, et severites de decision.
3. **Temporalite et admissibilite**: anomalies temporelles, age p50/p95 et disponibilite des signaux.
4. **Performances de traitement**: p50/p95 depuis la reception backend jusqu'a la projection, puis p50/p95 de la seule projection Shadow.

Les panneaux montrent des tendances agreges. Pour expliquer un cas precis, le superviseur consulte ensuite les preuves persistantes: observation, controles, decision, TwinEvent et incident associe.

## Tests

```powershell
Set-Location backend
python -m pytest tests/unit/test_observability_metrics.py
```

Les tests prouvent que les metriques utilisent des labels bornes et que `/metrics` expose le format Prometheus.

## Evenements de demonstration

Le cycle suivant envoie cinq observations operationnelles a la meme ruche de demonstration (`Ruche-4A12`). Les numeros de sequence sont incrementes afin de conserver un flux credible:

```powershell
.\infra\simulation\Send-OperationalFiveEventCycle.ps1 `
  -DeviceEui 70b3d57ed0064a12 `
  -DelaySeconds 1
```

Le cycle contient `normal`, `lid-open`, `reference-lost`, `geofence-exit` et `power-loss`. Il alimente notamment les panneaux de volume recu, validation de contrat, confiance, decisions, temporalite, admissibilite et projection Shadow.

Pour isoler un cas particulier:

```powershell
.\infra\simulation\Send-OperationalChirpStackEvent.ps1 `
  -DeviceEui 70b3d57ed0064a12 `
  -Scenario sensor-fault
```

Apres l'envoi, attendre au plus un cycle de collecte Prometheus puis le rafraichissement du dashboard. Le dashboard I-BEE est configure avec un rafraichissement de 10 secondes.

## Reponses de soutenance

**Pourquoi Prometheus plutot qu'une table de logs?** Prometheus calcule des tendances et percentiles continus a faible cout. PostgreSQL garde la preuve detaillee evenement par evenement. Les deux usages sont complementaires.

**Prometheus peut-il modifier une decision?** Non. Le pipeline ecrit localement des compteurs apres ou pendant ses etapes; Prometheus collecte de maniere asynchrone et ne repond jamais au worker.

**Pourquoi pas `hive_id` comme label?** Une serie temporelle par ruche ferait augmenter fortement le nombre de series. Le diagnostic cible reste dans les tables de trace et le Shadow; Prometheus garde la vision systeme.

**Que couvre cette version?** Le pipeline operationnel TOR: contrat, adaptation, unicite, contexte, temporalite, admissibilite, decision et projection. Les mesures biologiques ne sont pas inclues dans ce tableau de bord.
