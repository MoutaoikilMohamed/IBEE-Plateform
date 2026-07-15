import { Canvas } from "@react-three/fiber";
import { ContactShadows, Html, OrbitControls, RoundedBox } from "@react-three/drei";
import { useMemo, useState } from "react";

const SENSOR_POSITIONS = {
  "TEMP-001": [-0.9, 0.55, 0.55],
  "HUM-001": [0.92, 0.18, 0.48],
  "WEIGHT-001": [0, -0.88, 0],
  "SOUND-001": [0.88, 0.56, -0.2],
  "BAT-001": [-0.88, 0.1, -0.55],
  "DOOR-001": [0.02, -0.12, 0.7],
  "GPS-001": [0.38, 0.9, -0.3],
};

function sensorColor(state, active) {
  if (active) return "#3478e5";
  if (state === "candidate") return "#ef9300";
  if (state === "rejected" || state === "unavailable") return "#e54d4d";
  if (state === "stale") return "#7d8998";
  return "#13a55b";
}

function SensorModule({ id, active, state, label, onSelect }) {
  const [hovered, setHovered] = useState(false);
  const color = sensorColor(state, active);
  const position = SENSOR_POSITIONS[id];
  const material = <meshStandardMaterial color="#1f2f45" metalness={0.45} roughness={0.38} />;
  const led = <mesh position={[0, 0.08, 0.08]}><sphereGeometry args={[0.045, 16, 16]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.1} /></mesh>;
  const body = id === "TEMP-001" ? <><mesh rotation={[0, 0, Math.PI / 2]}>{material}<cylinderGeometry args={[0.07, 0.07, 0.4, 16]} /></mesh>{led}</>
    : id === "HUM-001" ? <><RoundedBox args={[0.26, 0.2, 0.1]} radius={0.025}>{material}</RoundedBox>{[-0.07, 0, 0.07].map((offset) => <mesh key={offset} position={[offset, 0, 0.055]}><boxGeometry args={[0.025, 0.1, 0.02]} /><meshStandardMaterial color="#a7bccd" /></mesh>)}{led}</>
      : id === "WEIGHT-001" ? <><mesh>{material}<cylinderGeometry args={[0.16, 0.16, 0.1, 20]} /></mesh><mesh position={[0, -0.075, 0]}><cylinderGeometry args={[0.21, 0.21, 0.035, 20]} /><meshStandardMaterial color="#768ca0" metalness={0.5} /></mesh>{led}</>
        : id === "BAT-001" ? <><RoundedBox args={[0.28, 0.18, 0.12]} radius={0.025}>{material}</RoundedBox><mesh position={[0, 0.11, 0]}><boxGeometry args={[0.12, 0.04, 0.08]} /><meshStandardMaterial color="#d8a63b" /></mesh>{led}</>
          : <><RoundedBox args={[0.24, 0.1, 0.08]} radius={0.02}>{material}</RoundedBox><mesh position={[0.17, 0, 0]}><boxGeometry args={[0.06, 0.06, 0.06]} /><meshStandardMaterial color="#c9d5de" metalness={0.45} /></mesh>{led}</>;
  return <group
    position={position}
    onClick={(event) => { event.stopPropagation(); onSelect(id); }}
    onPointerEnter={(event) => { event.stopPropagation(); setHovered(true); }}
    onPointerLeave={() => setHovered(false)}
    scale={active ? 1.18 : 1}
  >
    {body}
    <mesh scale={state === "candidate" ? 2.8 : active ? 2.2 : 1.65}><sphereGeometry args={[0.09, 16, 16]} /><meshBasicMaterial color={color} transparent opacity={state === "candidate" ? 0.2 : 0.1} /></mesh>
    {(hovered || active) && <Html center distanceFactor={7} position={[0, 0.32, 0]}><span className={`twin-sensor-tooltip ${state}`}>{label}</span></Html>}
  </group>;
}

function HiveModel({ selectedSensor, health, connectivity, sensorStates, onSelect }) {
  const markers = useMemo(() => Object.keys(sensorStates).filter((id) => SENSOR_POSITIONS[id]), [sensorStates]);
  const healthColor = health === "critical" ? "#e54d4d" : health === "degraded" ? "#e99a16" : health === "unknown" ? "#7d8998" : "#13a55b";
  const networkColor = connectivity === "offline" ? "#e54d4d" : connectivity === "delayed" ? "#e99a16" : connectivity === "online" ? "#3478e5" : "#7d8998";
  return <group rotation={[0, -0.38, 0]}>
    <mesh position={[0, -0.81, 0]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[1.52, 0.04, 12, 72]} /><meshStandardMaterial color={healthColor} emissive={healthColor} emissiveIntensity={0.75} /></mesh>
    <mesh position={[0, -0.8, 0]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[1.67, 0.014, 8, 72]} /><meshBasicMaterial color={networkColor} transparent opacity={0.55} /></mesh>
    <RoundedBox args={[1.85, 0.18, 1.25]} radius={0.06} position={[0, -0.78, 0]}><meshStandardMaterial color="#9b5a2b" roughness={0.72} /></RoundedBox>
    {[0, 1, 2, 3].map((level) => <RoundedBox key={level} args={[1.65, 0.34, 1.05]} radius={0.04} position={[0, -0.5 + level * 0.34, 0]}><meshStandardMaterial color={level % 2 ? "#d4893c" : "#c97932"} roughness={0.84} /></RoundedBox>)}
    <mesh position={[0, 0.98, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1.13, 0.42, 1.13]}><coneGeometry args={[1, 1, 4]} /><meshStandardMaterial color="#553426" roughness={0.78} /></mesh>
    <RoundedBox args={[0.42, 0.42, 0.06]} radius={0.03} position={[0, -0.15, 0.56]}><meshStandardMaterial color="#38251d" roughness={0.6} /></RoundedBox>
    <mesh position={[0, -0.2, 0.6]}><sphereGeometry args={[0.11, 18, 18]} /><meshStandardMaterial color="#1d2a3d" metalness={0.32} roughness={0.42} /></mesh>
    {markers.map((id) => <SensorModule key={id} id={id} active={selectedSensor === id} {...sensorStates[id]} onSelect={onSelect} />)}
  </group>;
}

export default function HiveTwinScene({ selectedSensor, health = "unknown", connectivity = "unknown", sensorStates = {}, onSelect }) {
  return <div className="twin-3d-canvas" aria-label="Représentation 3D interactive de la ruche">
    <Canvas camera={{ position: [3.1, 2.2, 4.1], fov: 38 }} dpr={[1, 1.5]}>
      <color attach="background" args={["#f7faef"]} />
      <ambientLight intensity={1.2} /><directionalLight position={[4, 5, 3]} intensity={2.3} castShadow /><pointLight position={[-3, 1.5, -2]} intensity={1.1} color="#ffcc7c" />
      <HiveModel selectedSensor={selectedSensor} health={health} connectivity={connectivity} sensorStates={sensorStates} onSelect={onSelect} />
      <ContactShadows position={[0, -0.9, 0]} opacity={0.22} scale={5} blur={2.4} far={1.6} />
      <OrbitControls enablePan={false} minDistance={3.2} maxDistance={6.5} minPolarAngle={0.7} maxPolarAngle={1.45} autoRotate autoRotateSpeed={0.75} />
    </Canvas>
    <span className="twin-3d-hint">Glisser pour tourner · Cliquer un capteur</span>
  </div>;
}
