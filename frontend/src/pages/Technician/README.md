# I-BEE - Cockpit Technicien Operationnel

Ce dossier regroupe le cockpit dedie au parcours des signaux operationnels de
la ruche. Il ne contient plus les ecrans historiques de mesures environnementales.

## Ecrans

- `OperationalPages.jsx` : pipeline IoT, detail d'evenement, gouvernance des
  contrats et sources, incidents, decisions, politiques, Operational Twins et
  simulation sans persistance.
- `useOperationalTechnicianData.js` : lecture du tableau de bord operationnel.
- `components/AppShell.jsx` : navigation limitee aux trois piliers.
- `PrototypeApp.jsx` : point d'entree du cockpit.

Les donnees proviennent de l'API `/api/technician/operational` et des tables
`operational_twin`, `operational_twin_signal`, `operational_twin_event` et
`operational_decision_trace`.
