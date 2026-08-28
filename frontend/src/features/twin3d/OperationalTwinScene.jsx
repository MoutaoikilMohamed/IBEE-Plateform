import { Canvas } from "@react-three/fiber";
import { Billboard, ContactShadows, Html, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { Suspense, useMemo, useRef, useState } from "react";
import { MessageCircleMore } from "lucide-react";

const MODEL_URL = "/models/ibee_connected_hive.glb";
const INITIAL_CAMERA = new THREE.Vector3(3.1, 2.2, 4.1);
const GROUND_Y = -1.08;

// Même ambiance visuelle que la vue flotte : un fond vert très doux et une
// parcelle claire sous la ruche pour situer l'objet sans surcharger la scène.
const SCENE_BACKGROUND = "#edf3e9";
const SCENE_FOG = "#dfe9da";
const GROUND_OUTER = "#d9e7d2";
const GROUND_MAIN = "#c7dab9";
const GROUND_CENTER = "#d3e2ca";
const GROUND_BOUNDARY = "#799b6c";

// These are node names authored inside ibee_connected_hive.glb. The operational
// Twin colours the real components; it does not add fictional sensor objects.
const SIGNAL_MESHES = {
  LID_CLOSED: ["HIVE_DOOR", "SENSOR_DOOR", "INDICATOR_DOOR"],
  MAIN_POWER_PRESENT: ["IOT_CONTROL_BOX", "SENSOR_BATTERY", "INDICATOR_BATTERY"],
  BACKUP_POWER_AVAILABLE: ["IOT_CONTROL_BOX", "SENSOR_BATTERY", "INDICATOR_BATTERY"],
  POWER_VOLTAGE: ["IOT_CONTROL_BOX", "SENSOR_BATTERY", "INDICATOR_BATTERY"],
};

const CONNECTIVITY_MESHES = ["SENSOR_COMMUNICATION", "COMMUNICATION_ANTENNA", "INDICATOR_COMMUNICATION"];

// Each marker is anchored to an actual named object of the GLB. Two operational
// signals share the battery enclosure, hence their deliberately separated labels.
const SIGNAL_HOTSPOTS = [
  { signalType: "LID_CLOSED", nodeName: "INDICATOR_DOOR", label: "Couvercle", tooltipLabel: "Couvercle", offset: [0, 0.02, 0.03], radius: 0.1 },
  { signalType: "MAIN_POWER_PRESENT", nodeName: "INDICATOR_BATTERY", label: "Alimentation principale", tooltipLabel: "Alimentation principale", offset: [-0.12, 0.04, 0.03], radius: 0.085 },
  { signalType: "BACKUP_POWER_AVAILABLE", nodeName: "INDICATOR_BATTERY", label: "Alimentation secondaire", tooltipLabel: "Alimentation secondaire", offset: [0.12, 0.04, 0.03], radius: 0.085 },
  { signalType: "POWER_VOLTAGE", nodeName: "INDICATOR_PRESENCE", label: "Tension", tooltipLabel: "Tension d’alimentation", offset: [0, 0.02, 0.03], radius: 0.09 },
];

// Mapping for the biological view. The GLB contains operational
// hardware, not laboratory probes, so these anchors are visual references only.
const BIOLOGICAL_SIGNAL_MESHES = {
  BIO_TEMPERATURE: ["IOT_CONTROL_BOX", "SENSOR_TILT"],
  BIO_HUMIDITY: ["SENSOR_COMMUNICATION", "INDICATOR_COMMUNICATION"],
  BIO_SOUND: ["SENSOR_COMMUNICATION", "COMMUNICATION_ANTENNA"],
  BIO_WEIGHT: ["SENSOR_HIVE_PRESENCE", "PRESENCE_MAGNET"],
  BIO_BATTERY: ["SENSOR_BATTERY", "INDICATOR_BATTERY"],
  BIO_DOOR: ["HIVE_DOOR", "SENSOR_DOOR", "INDICATOR_DOOR"],
};

const BIOLOGICAL_HOTSPOTS = [
  { signalType: "BIO_TEMPERATURE", nodeName: "IOT_CONTROL_BOX", label: "Température", offset: [-0.16, 0.2, 0] },
  { signalType: "BIO_HUMIDITY", nodeName: "SENSOR_COMMUNICATION", label: "Humidité", offset: [0, 0.2, 0] },
  { signalType: "BIO_SOUND", nodeName: "COMMUNICATION_ANTENNA", label: "Son", offset: [0.16, 0.2, 0] },
  { signalType: "BIO_WEIGHT", nodeName: "SENSOR_HIVE_PRESENCE", label: "Poids", offset: [0, 0.2, 0] },
  { signalType: "BIO_BATTERY", nodeName: "SENSOR_BATTERY", label: "Batterie", offset: [0.16, 0.2, 0] },
  { signalType: "BIO_DOOR", nodeName: "INDICATOR_DOOR", label: "Porte", offset: [0, 0.2, 0] },
];

function severityRank(state) {
  return { critical: 4, rejected: 4, unavailable: 4, warning: 3, candidate: 3, degraded: 2, stale: 2, normal: 1, fresh: 1 }[state] || 0;
}

function stateColor(state) {
  if (["critical", "rejected", "unavailable"].includes(state)) return "#e14b4b";
  if (["warning", "candidate"].includes(state)) return "#ed9a18";
  if (["degraded", "stale"].includes(state)) return "#4e82d7";
  return "#18a35c";
}

function stateLabel(state) {
  return {
    critical: "Critique",
    rejected: "Critique",
    unavailable: "Indisponible",
    warning: "À surveiller",
    candidate: "À surveiller",
    degraded: "Dégradé",
    stale: "Retardé",
    normal: "Normal",
    fresh: "Normal",
  }[state] || "Inconnu";
}

function strongestSignalState(signalIds, sensorStates) {
  return signalIds.reduce((selected, signalId) => {
    const candidate = sensorStates[signalId]?.state || "normal";
    return severityRank(candidate) > severityRank(selected) ? candidate : selected;
  }, "normal");
}

function signalForNode(name, signalMeshes) {
  const matchingSignals = Object.entries(signalMeshes)
    .filter(([, nodes]) => nodes.includes(name))
    .map(([signal]) => signal);
  return matchingSignals.length ? matchingSignals : null;
}

function applyMaterialState(mesh, color, selected) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const styledMaterials = materials.map((material) => {
    const styled = material.clone();
    if (styled.color) styled.color.lerp(new THREE.Color(color), 0.68);
    if ("emissive" in styled) {
      styled.emissive = new THREE.Color(color);
      styled.emissiveIntensity = selected ? 1.25 : 0.38;
    }
    return styled;
  });
  mesh.material = Array.isArray(mesh.material) ? styledMaterials : styledMaterials[0];
}

function SensorHotspot({ hotspot, state, signal, selected, onSelect }) {
  const color = stateColor(state);
  const [isHovered, setIsHovered] = useState(false);
  const radius = hotspot.radius || 0.135;
  const displayRadius = selected || isHovered ? radius * 1.26 : radius;

  return <group position={hotspot.position}>
    <mesh
      onClick={(event) => {
        event.stopPropagation();
        onSelect(hotspot.signalType);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setIsHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setIsHovered(false);
        document.body.style.cursor = "auto";
      }}
    >
      <sphereGeometry args={[displayRadius, 24, 18]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected || isHovered ? 1.1 : 0.55} transparent opacity={selected || isHovered ? 0.48 : 0.28} depthWrite={false} />
    </mesh>
    <Billboard follow>
      <mesh position={[0, 0, displayRadius + 0.035]}>
        <ringGeometry args={[displayRadius * 0.7, displayRadius * 0.86, 28]} />
        <meshBasicMaterial color={color} transparent opacity={0.96} depthTest={false} />
      </mesh>
    </Billboard>
    {isHovered && <Html position={[0, 0.24, 0]} center distanceFactor={8} style={{ pointerEvents: "none" }}>
      <span className="twin-sensor-tooltip">
        <i style={{ backgroundColor: color }} />
        <span>
          <small>ÉTAT DU CAPTEUR</small>
          <b>{hotspot.tooltipLabel || hotspot.label}</b>
          <em>{signal?.value || "Indisponible"} · {stateLabel(state)}</em>
        </span>
      </span>
    </Html>}
  </group>;
}

function ConnectedHiveModel({ sensorStates, selectedSensor, connectivity, onSelect, signalMeshes, hotspots: hotspotDefinitions }) {
  const { scene } = useGLTF(MODEL_URL);
  const { model, hotspots } = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const scale = 2.25 / (Math.max(size.x, size.y, size.z) || 1);

    clone.position.sub(center);
    clone.scale.setScalar(scale);
    // The asset was authored with Z as its up axis. Convert it once, then
    // calculate its true lower bound so the feet sit exactly on the scene floor.
    clone.rotation.x = -Math.PI / 2;
    clone.updateMatrixWorld(true);
    const orientedBox = new THREE.Box3().setFromObject(clone);
    clone.position.y -= orientedBox.min.y;
    clone.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;

      const relatedSignals = signalForNode(node.name, signalMeshes);
      if (relatedSignals) {
        const state = strongestSignalState(relatedSignals, sensorStates);
        const selected = relatedSignals.includes(selectedSensor);
        node.userData.operationalSignal = relatedSignals[0];
        applyMaterialState(node, stateColor(state), selected);
        return;
      }

      if (CONNECTIVITY_MESHES.includes(node.name)) {
        const state = connectivity === "offline" ? "critical" : connectivity === "delayed" ? "warning" : "normal";
        applyMaterialState(node, stateColor(state), false);
      }
    });

    const markerPositions = hotspotDefinitions.map((hotspot) => {
      const anchor = clone.getObjectByName(hotspot.nodeName);
      const position = new THREE.Vector3(...hotspot.offset);
      if (anchor) anchor.getWorldPosition(position).add(new THREE.Vector3(...hotspot.offset));
      return { ...hotspot, position: position.toArray() };
    });

    return { model: clone, hotspots: markerPositions };
  }, [scene, sensorStates, selectedSensor, connectivity, signalMeshes, hotspotDefinitions]);

  const selectModelSignal = (event) => {
    event.stopPropagation();
    let node = event.object;
    while (node) {
      if (node.userData?.operationalSignal) {
        onSelect(node.userData.operationalSignal);
        return;
      }
      node = node.parent;
    }
  };

  // Yaw is intentionally on a parent group: it keeps the converted model upright.
  return <group position={[0, GROUND_Y, 0]} rotation={[0, 0.3, 0]}>
    <primitive object={model} onClick={selectModelSignal} />
    {hotspots.map((hotspot) => {
      const signal = sensorStates[hotspot.signalType];
      const state = signal?.state || "normal";
      return <SensorHotspot
        key={hotspot.signalType}
        hotspot={hotspot}
        state={state}
        signal={signal}
        selected={selectedSensor === hotspot.signalType}
        onSelect={onSelect}
      />;
    })}
  </group>;
}

function ApiaryGround() {
  const radius = 2.75;

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, GROUND_Y - 0.075, 0]}
      >
        <circleGeometry args={[radius * 1.1, 96]} />
        <meshBasicMaterial
          color={GROUND_OUTER}
          transparent
          opacity={0.9}
          toneMapped={false}
        />
      </mesh>

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, GROUND_Y - 0.055, 0]}
        receiveShadow
      >
        <circleGeometry args={[radius, 96]} />
        <meshStandardMaterial
          color={GROUND_MAIN}
          roughness={1}
          metalness={0}
          toneMapped={false}
        />
      </mesh>

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, GROUND_Y - 0.044, 0]}
      >
        <circleGeometry args={[radius * 0.7, 96]} />
        <meshBasicMaterial
          color={GROUND_CENTER}
          transparent
          opacity={0.16}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, GROUND_Y - 0.03, 0]}
      >
        <ringGeometry args={[radius * 0.84, radius * 0.855, 96]} />
        <meshBasicMaterial
          color={GROUND_BOUNDARY}
          transparent
          opacity={0.42}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function OperationalHiveScene({ selectedSensor, health, connectivity, sensorStates, onSelect, signalMeshes, hotspots }) {
  const healthColor = stateColor(health);
  const networkColor = stateColor(connectivity === "offline" ? "critical" : connectivity === "delayed" ? "warning" : "normal");

  return <group>
    <mesh position={[0, GROUND_Y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <torusGeometry args={[1.53, 0.04, 12, 72]} />
      <meshStandardMaterial color={healthColor} emissive={healthColor} emissiveIntensity={0.72} />
    </mesh>
    <mesh position={[0, GROUND_Y + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <torusGeometry args={[1.68, 0.014, 8, 72]} />
      <meshBasicMaterial color={networkColor} transparent opacity={0.55} />
    </mesh>
    <ConnectedHiveModel sensorStates={sensorStates} selectedSensor={selectedSensor} connectivity={connectivity} onSelect={onSelect} signalMeshes={signalMeshes} hotspots={hotspots} />
  </group>;
}

export default function OperationalTwinScene({
  selectedSensor,
  health = "unknown",
  connectivity = "unknown",
  sensorStates = {},
  onSelect,
  onAddAnnotation,
  messageCount = 0,
  onOpenMessages,
  mode = "operational",
}) {
  const controlsRef = useRef(null);
  const cameraRef = useRef(null);
  const isBiological = mode === "biological";
  const signalMeshes = isBiological ? BIOLOGICAL_SIGNAL_MESHES : SIGNAL_MESHES;
  const hotspots = isBiological ? BIOLOGICAL_HOTSPOTS : SIGNAL_HOTSPOTS;

  const changeZoom = (factor) => {
    const camera = cameraRef.current;
    if (!camera) return;
    camera.position.copy(camera.position.clone().multiplyScalar(factor).clampLength(3.2, 6.5));
    controlsRef.current?.update();
  };

  const resetView = () => {
    cameraRef.current?.position.copy(INITIAL_CAMERA);
    controlsRef.current?.target.set(0, 0, 0);
    controlsRef.current?.update();
  };

  const openAnnotation = (event) => {
    if (!onAddAnnotation) return;
    event.preventDefault();
    onAddAnnotation();
  };

  return <div className="twin-3d-canvas" aria-label="Représentation 3D interactive de la ruche" onContextMenu={openAnnotation}>
    <div className="twin-3d-toolbar" aria-label="Commandes de la vue 3D">
      <button type="button" title="Zoomer" aria-label="Zoomer" onClick={() => changeZoom(0.82)}>+</button>
      <button type="button" title="Dézoomer" aria-label="Dézoomer" onClick={() => changeZoom(1.18)}>-</button>
      <button type="button" title="Réinitialiser la vue" aria-label="Réinitialiser la vue" onClick={resetView}>↺</button>
    </div>
    {onOpenMessages && <button type="button" className="twin-hive-messages" onClick={onOpenMessages} aria-label={`Ouvrir les messages de la ruche (${messageCount})`} title="Messages liés à la ruche"><MessageCircleMore size={18}/><span>{messageCount}</span></button>}
    <Canvas
      camera={{ position: INITIAL_CAMERA.toArray(), fov: 38 }}
      dpr={[1, 1.5]}
      shadows
      gl={{ antialias: true, alpha: false }}
      onCreated={({ camera, gl }) => {
        cameraRef.current = camera;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
      }}
    >
      <color attach="background" args={[SCENE_BACKGROUND]} />
      <fog attach="fog" args={[SCENE_FOG, 4.8, 10.5]} />
      <ambientLight intensity={0.72} />
      <hemisphereLight args={["#f8fff4", "#8da47f", 0.42]} />
      <directionalLight
        position={[4, 6, 3]}
        intensity={2.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={0.1}
        shadow-camera-far={16}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-bias={-0.00035}
        shadow-normalBias={0.025}
      />
      <pointLight position={[-3, 1.5, -2]} intensity={0.42} color="#ffcc7c" />
      <ApiaryGround />
      <Suspense fallback={null}>
        <OperationalHiveScene selectedSensor={selectedSensor} health={health} connectivity={connectivity} sensorStates={sensorStates} onSelect={onSelect} signalMeshes={signalMeshes} hotspots={hotspots} />
      </Suspense>
      <ContactShadows
        position={[0, GROUND_Y - 0.049, 0]}
        opacity={0.46}
        scale={5.5}
        blur={1.65}
        far={2.8}
        resolution={1024}
        color="#294424"
      />
      <OrbitControls ref={controlsRef} target={[0, 0, 0]} enablePan={false} enableZoom minDistance={3.2} maxDistance={6.5} minPolarAngle={0.7} maxPolarAngle={1.45} autoRotate autoRotateSpeed={0.5} />
    </Canvas>
    <span className="twin-3d-hint">Glisser pour tourner · Molette pour zoomer · Cliquer un composant{onAddAnnotation ? " · Clic droit pour annoter" : ""}</span>
  </div>;
}

useGLTF.preload(MODEL_URL);
