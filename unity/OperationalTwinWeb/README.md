# Operational Twin Web

Sous-projet Unity WebGL de la vue `Operational Twins` d'I-BEE.

## Responsabilites

- charge `Assets/StreamingAssets/ibee_connected_hive.glb` avec glTFast ;
- applique l'etat operationnel recu depuis React ;
- colore les composants connus du modele ;
- retourne le signal selectionne au frontend par le pont WebGL.

React reste proprietaire des donnees, de la navigation, des panneaux et des droits. Unity ne contient que la scene 3D interactive.

## Generer le player WebGL

Depuis la racine du depot, avec Unity `6000.5.5f1` installe :

```powershell
& "C:\Program Files\Unity\Hub\Editor\6000.5.5f1\Editor\Unity.exe" `
  -batchmode -nographics -quit `
  -projectPath "$PWD\unity\OperationalTwinWeb" `
  -executeMethod Ibee.OperationalTwin.Editor.OperationalTwinWebBuild.BuildWebGl `
  -logFile "$PWD\unity\OperationalTwinWeb\unity-build.log"
```

Le player est genere dans `frontend/public/unity/operational-twin/`. Il est volontairement ignore par Git : il s'agit d'un artefact de build, tandis que le projet Unity et le GLB source sont versionnes.
