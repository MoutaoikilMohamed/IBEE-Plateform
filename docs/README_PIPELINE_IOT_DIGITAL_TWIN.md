# I-BEE - Pipeline IoT, validation et Digital Twin

Ce document décrit le flux réellement implémenté dans I-BEE, depuis une trame IoT jusqu'à la mise à jour contrôlée du Digital Twin.

L'architecture est un **monolithe modulaire** : les responsabilités sont séparées dans le code, sans imposer le coût opérationnel de microservices pour le périmètre actuel.

## Règle principale

Une mesure ne met jamais à jour l'état d'une ruche uniquement parce qu'elle est reçue. Elle doit d'abord être conforme au contrat de sa source, normalisée, protégée contre les doublons, validée, puis persistée dans une transaction atomique.

```mermaid
flowchart TD
    SRC["ChirpStack / MQTT / Simulateur"] --> ENV["RawIoTEnvelope"]
    ENV --> P1["Pilier 1 : contrat et adaptation"]
    P1 --> CMD["MeasurementCommand"]
    CMD --> P2["Pilier 2 : idempotence et validation"]
    P2 -->|"ACCEPTED"| P3["Pilier 3 : TwinProjectionService"]
    P2 -->|"SUSPICIOUS"| CAND["ObservationCandidate"]
    P2 -->|"REJECTED"| QUAR["IngestionQuarantine"]
    P3 --> TWIN["HiveTwin + HiveTwinMetric + TwinEvent"]
    TWIN --> UI["API technicien / SSE / React"]
```

## Pilier 1 - Ingestion, contrats et adaptateurs

### But

Ce pilier absorbe les différences entre les producteurs. Une trame ChirpStack, MQTT ou de simulation ne possède pas le même format technique. Ces différences ne doivent pas atteindre les règles métier.

### Composants

| Composant | Responsabilité |
|---|---|
| `RawIoTEnvelope` | Porte la source, le type/version éventuels et le payload brut. |
| `SourceContractValidator` | Vérifie la structure par source avec les schémas Pydantic. |
| `SourceAdapterRegistry` | Sélectionne un unique adaptateur compatible avec la source. |
| `ChirpStackAdapter` | Convertit un uplink ChirpStack vers le contrat canonique. |
| `MqttAdapter` | Convertit un message MQTT normalisé. |
| `SimulatorAdapter` | Convertit une mesure de laboratoire ou de simulation. |
| `MeasurementCommand` | Contrat métier commun utilisé dans le reste de l'application. |

### Diagramme du pilier 1

```mermaid
flowchart LR
    CS["ChirpStack v4"] --> ENV["RawIoTEnvelope"]
    MQTT["MQTT"] --> ENV
    SIM["Simulateur"] --> ENV
    ENV --> VALID["SourceContractValidator"]
    VALID -->|"UNSUPPORTED_CONTRACT ou INVALID_PAYLOAD_STRUCTURE"| TECHQ["Quarantaine technique"]
    VALID --> REG["SourceAdapterRegistry"]
    REG --> CH["ChirpStackAdapter"]
    REG --> MQ["MqttAdapter"]
    REG --> SA["SimulatorAdapter"]
    REG -->|"UNSUPPORTED_SOURCE"| TECHQ
    CH --> CMD["MeasurementCommand"]
    MQ --> CMD
    SA --> CMD
```

### Résultat

La commande canonique contient notamment `device_eui`, `source`, `observed_at`, `received_at`, `correlation_id`, `source_event_id`, `temperature_c`, `humidity_pct`, `sound_level`, `door_open`, `weight_kg`, `gps_lat`, `gps_lng`, `battery_v`, `rssi` et `snr`.

Une erreur de contrat ou de mapping est conservée dans `IngestionQuarantine` avec le stage `technical`. Elle ne passe jamais à la validation métier.

## Pilier 2 - Idempotence, validation et décision

### But

Ce pilier protège l'intégrité des données. Il évite qu'un redémarrage, une retransmission réseau ou un webhook répété crée plusieurs mesures pour un même événement. Il décide ensuite si une mesure est fiable, suspecte ou rejetée.

### Idempotence

`IdempotencyService` construit une identité stable :

```text
identity_key = source + ":" + source_event_id
payload_hash = SHA-256 des champs métier stables
```

La réservation est déléguée à `PostgresProcessedEventRepository`. La contrainte d'unicité PostgreSQL et la transaction atomique protègent contre les courses concurrentes.

| Statut | Conséquence |
|---|---|
| `NEW` | Le traitement continue. |
| `DUPLICATE` | Arrêt sans mesure ni événement Twin. |
| `CONFLICT` | Même identité, payload différent : quarantaine d'intégrité. |
| `NOT_APPLICABLE` | Identité forte indisponible : traitement avec avertissement traçable. |

### Validation déterministe

`ValidationEngine` exécute trois familles de règles :

- **qualité** : complétude, fraîcheur et confiance de la source ;
- **physique** : plages de température/humidité, unités et coordonnées ;
- **temporelle** : ordre des mesures, variations et contexte historique.

`DecisionPolicy` transforme les `RuleResult` en décision. Une erreur produit `REJECTED`, un avertissement produit `SUSPICIOUS` et aucune règle échouée produit `ACCEPTED`. Le score est un indicateur explicatif ; il n'est pas la cause unique de la décision.

### Diagramme du pilier 2

```mermaid
flowchart TD
    CMD["MeasurementCommand"] --> IDEM["IdempotencyService"]
    IDEM -->|"DUPLICATE"| STOP["COMMIT puis arrêt"]
    IDEM -->|"CONFLICT"| IQ["IngestionQuarantine : integrity"]
    IDEM -->|"NEW / NOT_APPLICABLE"| RESOLVE["DeviceHiveResolver"]
    RESOLVE -->|"Référence introuvable"| BQ["IngestionQuarantine : business_reference"]
    RESOLVE --> HISTORY["MeasurementHistoryRepository"]
    HISTORY --> ENGINE["ValidationEngine"]
    ENGINE --> QUALITY["Règles qualité"]
    ENGINE --> PHYSICAL["Règles physiques"]
    ENGINE --> TEMPORAL["Règles temporelles"]
    QUALITY --> POLICY["DecisionPolicy"]
    PHYSICAL --> POLICY
    TEMPORAL --> POLICY
    POLICY --> RESULT["ValidationResult : score, preuves, version"]
    RESULT --> PERSIST["PersistenceCoordinator"]
```

### Persistance atomique

`PersistenceCoordinator` crée toujours une `ValidationTrace`, puis applique la politique métier :

```mermaid
flowchart LR
    TRACE["ValidationTrace"] --> DECISION{"Décision"}
    DECISION -->|"ACCEPTED"| MEASURE["Measurement"]
    MEASURE --> TWIN["TwinProjectionService"]
    DECISION -->|"SUSPICIOUS"| CAND["ObservationCandidate"]
    DECISION -->|"REJECTED"| QUAR["IngestionQuarantine : quality"]
    TWIN --> COMMIT["COMMIT"]
    CAND --> COMMIT
    QUAR --> COMMIT
```

Après le commit d'une mesure acceptée, `AcceptedMeasurementProjector` réalise l'enrichissement IA optionnel et actualise le cache SSE. Une indisponibilité de l'IA ne remet pas en cause une acceptation déterministe.

## Pilier 3 - Digital Twin opérationnel

### Définition retenue

Le Twin I-BEE est **opérationnel**. Il ne prétend pas simuler la biologie de la colonie ; il représente l'état fiable et courant de la ruche à partir des seules mesures `ACCEPTED`.

| Entité | Rôle |
|---|---|
| `HiveTwin` | Cycle de vie, connectivité, santé, révision et versions de politique. |
| `HiveTwinMetric` | Dernière valeur fiable de chaque métrique et fraîcheur. |
| `TwinEvent` | Transition ciblée : création, métrique, santé ou connectivité. |
| `TwinStatePolicy` | Calcule les états à partir des métriques et seuils. |
| `TwinProjectionService` | Met à jour le Twin dans la transaction d'une mesure acceptée. |

### Diagramme du pilier 3

```mermaid
flowchart TD
    ACCEPTED["Measurement ACCEPTED"] --> PROJECT["TwinProjectionService"]
    PROJECT --> LOAD["Charger ou créer HiveTwin"]
    LOAD --> METRICS["Upsert HiveTwinMetric : valeurs présentes seulement"]
    METRICS --> POLICY["TwinStatePolicy"]
    POLICY --> HEALTH["health_status"]
    POLICY --> CONNECT["connectivity_status"]
    HEALTH --> EVENTS["TwinEvent si changement"]
    CONNECT --> EVENTS
    EVENTS --> SAVE["HiveTwin + métriques + événements"]
    SAVE --> COMMIT["COMMIT"]
    COMMIT --> SSE["SSE et interface technicien"]
```

### Invariant essentiel

```text
SUSPICIOUS et REJECTED ne modifient jamais HiveTwin ni HiveTwinMetric.
```

Une candidate peut être revue par un technicien. Une confirmation explicite crée une `Measurement`, projette le Twin et enregistre `CANDIDATE_CONFIRMED`. Une mise en quarantaine crée un enregistrement `manual_review`.

## API technicien et visualisation

`/api/technician` est réservé aux rôles `technician`, `admin` et `superuser`.

| Route | Usage |
|---|---|
| `GET /api/technician/pipeline/summary` | Compteurs de décisions, doublons, quarantaines et Twins. |
| `GET /api/technician/traces` | Traces de validation récentes. |
| `GET /api/technician/traces/{trace_id}` | Preuve détaillée d'une décision. |
| `GET /api/technician/candidates` | Candidates encore `pending`. |
| `POST /api/technician/candidates/{id}/review` | Confirmation ou quarantaine humaine. |
| `GET /api/technician/twins` | Liste des Twins et métriques fiables. |
| `GET /api/technician/twins/{hive_id}` | Twin et événements d'une ruche. |

Le frontend technicien affiche une carte de flux opérationnel, les traces, les candidates et les Twins. La scène React Three Fiber est une visualisation de l'API Twin, jamais une seconde source de vérité.

## Séquence transactionnelle

```mermaid
sequenceDiagram
    participant S as Source IoT
    participant I as IngestionService
    participant DB as PostgreSQL
    participant T as TwinProjectionService
    participant UI as Interface technicien

    S->>I: RawIoTEnvelope
    I->>I: Contrat, adaptation, idempotence, validation
    alt ACCEPTED
        I->>DB: ValidationTrace + Measurement
        I->>T: project_accepted()
        T->>DB: HiveTwinMetric + TwinEvent
        DB-->>I: COMMIT
        I-->>UI: SSE / API Twin fiable
    else SUSPICIOUS
        I->>DB: ValidationTrace + ObservationCandidate
        DB-->>I: COMMIT
    else REJECTED
        I->>DB: ValidationTrace + IngestionQuarantine
        DB-->>I: COMMIT
    end
```

## Tests et qualité

Les tests sont organisés dans `backend/tests/` :

```text
backend/tests/
├── unit/          # adaptateurs, contrats, idempotence, règles et Twin
├── integration/   # flux IoT et persistance Twin
└── functional/    # scénarios de bout en bout à étendre
```

Exécution locale :

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
```

Le workflow GitHub Actions ajoute les tests backend et la build frontend à chaque push et Pull Request.

## Limites et perspectives

- Les règles sont déterministes et versionnées dans le code ; une administration métier de règles peut être ajoutée.
- `SensorSilenceMonitor` est une extension prévue pour détecter les capteurs silencieux de manière planifiée.
- La scène Three.js peut recevoir un modèle `hive.glb` optimisé sans modifier le backend.
- Une plateforme cloud comme Azure Digital Twins est une perspective ; PostgreSQL/FastAPI reste actuellement la source de vérité afin d'éviter une double synchronisation.
