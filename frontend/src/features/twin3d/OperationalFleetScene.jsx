import { Canvas } from "@react-three/fiber";
import { ContactShadows, Html, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { Suspense, useMemo } from "react";

const MODEL_URL = "/models/ibee_connected_hive.glb";
const FLOOR_Y = -0.78;

function stateColor(severity) {
  if (severity === "CRITICAL") return "#e14b4b";
  if (severity === "WARNING") return "#ed9a18";
  if (severity === "DEGRADED") return "#4e82d7";
  return "#18a35c";
}

function fleetPosition(index, total) {
  if (total <= 1) return [0, FLOOR_Y, 0];
  const columns = Math.min(3, total);
  const row = Math.floor(index / columns);
  const column = index % columns;
  return [(column - (columns - 1) / 2) * 2.25, FLOOR_Y, (row - Math.floor((total - 1) / columns) / 2) * 2.4];
}

function FleetHive({ twin, index, total, onSelect }) {
  const { scene } = useGLTF(MODEL_URL);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const scale = 1.08 / (Math.max(size.x, size.y, size.z) || 1);
    clone.position.sub(center);
    clone.scale.setScalar(scale);
    clone.rotation.x = -Math.PI / 2;
    clone.updateMatrixWorld(true);
    const grounded = new THREE.Box3().setFromObject(clone);
    clone.position.y -= grounded.min.y;
    clone.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
    });
    return clone;
  }, [scene]);
  const color = stateColor(twin.global_severity);

  return <group position={fleetPosition(index, total)} onClick={(event) => { event.stopPropagation(); onSelect(twin.hive_id); }}>
    <mesh rotation={[-Math.PI / 2, 0, 0]}>
      <torusGeometry args={[0.77, 0.035, 12, 48]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.72} />
    </mesh>
    <primitive object={model} />
    <Html position={[0, 1.18, 0]} center distanceFactor={8} style={{ pointerEvents: "auto" }}>
      <button type="button" className="fleet-hive-label" onClick={() => onSelect(twin.hive_id)}>
        <i style={{ backgroundColor: color }} />
        {twin.hive_name}
      </button>
    </Html>
  </group>;
}

export default function OperationalFleetScene({ twins, onSelect }) {
  const rows = Math.max(1, Math.ceil(twins.length / 3));
  const targetY = rows > 1 ? 0 : 0.1;
  return <div className="operational-fleet-canvas" aria-label="Vue 3D de la flotte de ruches opérationnelles">
    <Canvas camera={{ position: [0, 4.8, twins.length > 3 ? 8.4 : 6.3], fov: 40 }} dpr={[1, 1.5]} shadows>
      <color attach="background" args={["#f7faef"]} />
      <ambientLight intensity={1.25} />
      <directionalLight position={[4, 6, 3]} intensity={2.2} castShadow />
      <pointLight position={[-3, 2, -2]} intensity={0.9} color="#ffcc7c" />
      <Suspense fallback={null}>{twins.map((twin, index) => <FleetHive key={twin.id} twin={twin} index={index} total={twins.length} onSelect={onSelect} />)}</Suspense>
      <ContactShadows position={[0, FLOOR_Y - 0.01, 0]} opacity={0.2} scale={Math.max(5, twins.length * 2.2)} blur={2.5} far={1.8} />
      <OrbitControls target={[0, targetY, 0]} enablePan={false} minDistance={3.5} maxDistance={10} minPolarAngle={0.7} maxPolarAngle={1.42} />
    </Canvas>
    <span className="operational-fleet-hint">Cliquer une ruche pour ouvrir son Twin · Glisser pour tourner</span>
  </div>;
}

useGLTF.preload(MODEL_URL);
