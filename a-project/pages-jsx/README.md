# I-BEE — Pages JSX

Ce dossier contient les interfaces du prototype sous forme de composants React JSX indépendants.

## Pages

- `PipelinePage.jsx` — cockpit Source → Validation → Digital Twin.
- `SourcesPage.jsx` — catalogue des sources IoT.
- `SourceDetailPage.jsx` — détail et santé d’une source.
- `AdaptersPage.jsx` — catalogue des adapters d’entrée.
- `MappingPage.jsx` — mapping payload externe vers `MeasurementCommand`.
- `ValidationPage.jsx` — centre de validation.
- `FlowDetailPage.jsx` — traçabilité complète d’un uplink.
- `RulesPage.jsx` — règles structurelles et physiques.
- `LabPage.jsx` — test interactif d’un payload JSON.
- `SuspiciousPage.jsx` — traitement humain des mesures suspectes.
- `TwinsPage.jsx` — catalogue des Digital Twins.
- `TwinPage.jsx` — jumeau numérique détaillé de la Ruche 1.
- `SimulationPage.jsx` — simulation des valeurs et impact métier.
- `ReportsPage.jsx` — rapports de tests et qualité.

## Composants partagés

- `components/AppShell.jsx` — navigation et sélection des pages.
- `components/UI.jsx` — badges, métriques, tableaux, capteurs et ruban du pipeline.
- `data.js` — données de démonstration réutilisées.
- `PrototypeApp.jsx` — point d’entrée du prototype.

Le fichier `app/page.tsx` importe uniquement `PrototypeApp`, ce qui laisse chaque interface isolée et réutilisable dans un autre frontend React.
