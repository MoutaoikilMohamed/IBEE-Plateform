import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { Suspense, useMemo, useState } from "react";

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

function ApiaryGround({ total }) {
  const radius = Math.max(4.8, Math.ceil(Math.sqrt(total)) * 2.55);
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y - 0.035, 0]} receiveShadow>
      <circleGeometry args={[radius, 64]} />
      <meshBasicMaterial color="#e1f0d1" />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y - 0.025, 0]}>
      <ringGeometry args={[radius * 0.83, radius * 0.84, 64]} />
      <meshBasicMaterial color="#85b979" transparent opacity={0.34} />
    </mesh>
  </group>;
}

function FleetHive({ twin, index, total, onSelect }) {
  const [hovered, setHovered] = useState(false);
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

  return <group position={fleetPosition(index, total)} onClick={(event) => { event.stopPropagation(); onSelect(twin.hive_id); }} onPointerOver={() => setHovered(true)} onPointerOut={() => setHovered(false)}>
    <mesh rotation={[-Math.PI / 2, 0, 0]} scale={hovered ? 1.09 : 1}>
      <torusGeometry args={[0.77, 0.035, 12, 48]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.72} />
    </mesh>
    <primitive object={model} />
    <mesh position={[0, 1.18, 0]}>
      <sphereGeometry args={[hovered ? 0.095 : 0.065, 16, 16]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} />
    </mesh>
  </group>;
}

export default function OperationalFleetScene({ twins, onSelect, className = "" }) {
  const rows = Math.max(1, Math.ceil(twins.length / 3));
  const targetY = rows > 1 ? 0 : 0.1;
  return <div className={`operational-fleet-canvas ${className}`.trim()} aria-label="Vue 3D de la flotte de ruches opérationnelles">
    <Canvas camera={{ position: [0, 4.8, twins.length > 3 ? 8.4 : 6.3], fov: 40 }} dpr={[1, 1.5]} shadows>
      <color attach="background" args={["#f7faef"]} />
      <fog attach="fog" args={["#f7faef", 8, 18]} />
      <ambientLight intensity={1.25} />
      <hemisphereLight args={["#f7fff2", "#cbd6bd", 0.7]} />
      <directionalLight position={[4, 6, 3]} intensity={2.2} castShadow />
      <pointLight position={[-3, 2, -2]} intensity={0.9} color="#ffcc7c" />
      <ApiaryGround total={twins.length} />
      <Suspense fallback={null}>{twins.map((twin, index) => <FleetHive key={twin.id || twin.hive_id} twin={twin} index={index} total={twins.length} onSelect={onSelect} />)}</Suspense>
      <ContactShadows position={[0, FLOOR_Y - 0.01, 0]} opacity={0.2} scale={Math.max(5, twins.length * 2.2)} blur={2.5} far={1.8} />
      <OrbitControls target={[0, targetY, 0]} enablePan={false} minDistance={3.5} maxDistance={10} minPolarAngle={0.7} maxPolarAngle={1.42} />
    </Canvas>
    <span className="operational-fleet-hint">Cliquer une ruche pour ouvrir son Twin · Glisser pour tourner</span>
  </div>;
}

useGLTF.preload(MODEL_URL);
