import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { Suspense, useMemo, useState } from "react";

const MODEL_URL = "/models/ibee_connected_hive.glb";
const FLOOR_Y = -0.78;

// Palette très légère : le fond reste sobre, tandis que la zone verte
// matérialise clairement l'emplacement physique du rucher.
const SCENE_BACKGROUND = "#edf3e9";
const SCENE_FOG = "#dfe9da";
const GROUND_OUTER = "#d9e7d2";
const GROUND_MAIN = "#c7dab9";
const GROUND_CENTER = "#d3e2ca";
const GROUND_BOUNDARY = "#799b6c";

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

  return [
    (column - (columns - 1) / 2) * 2.25,
    FLOOR_Y,
    (row - Math.floor((total - 1) / columns) / 2) * 2.4,
  ];
}

function ApiaryGround({ total }) {
  const radius = Math.max(4.8, Math.ceil(Math.sqrt(total)) * 2.55);

  return (
    <group>
      {/* Transition extérieure douce entre le rucher et l'arrière-plan. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, FLOOR_Y - 0.07, 0]}
      >
        <circleGeometry args={[radius * 1.1, 96]} />
        <meshBasicMaterial
          color={GROUND_OUTER}
          transparent
          opacity={0.9}
          toneMapped={false}
        />
      </mesh>

      {/* Sol vert sauge : meshBasicMaterial garde le vert visible. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, FLOOR_Y - 0.05, 0]}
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

      {/* Variation centrale très discrète, sans blanchir la parcelle. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, FLOOR_Y - 0.041, 0]}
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

      {/* Limite discrète de la zone opérationnelle. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, FLOOR_Y - 0.028, 0]}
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

  return (
    <group
      position={fleetPosition(index, total)}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(twin.hive_id);
      }}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} scale={hovered ? 1.09 : 1}>
        <torusGeometry args={[0.77, 0.035, 12, 48]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.72}
        />
      </mesh>

      <primitive object={model} />

      <mesh position={[0, 1.18, 0]}>
        <sphereGeometry args={[hovered ? 0.095 : 0.065, 16, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.2}
        />
      </mesh>
    </group>
  );
}

export default function OperationalFleetScene({
  twins,
  onSelect,
  className = "",
}) {
  const rows = Math.max(1, Math.ceil(twins.length / 3));
  const targetY = rows > 1 ? 0 : 0.1;

  return (
    <div
      className={`operational-fleet-canvas ${className}`.trim()}
      aria-label="Vue 3D de la flotte de ruches opérationnelles"
    >
      <Canvas
        camera={{
          position: [0, 4.8, twins.length > 3 ? 8.4 : 6.3],
          fov: 40,
        }}
        dpr={[1, 1.5]}
        shadows
        gl={{ antialias: true, alpha: false }}
        onCreated={({ gl }) => {
          gl.shadowMap.enabled = true;
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
        }}
      >
        <color attach="background" args={[SCENE_BACKGROUND]} />
        <fog attach="fog" args={[SCENE_FOG, 7.2, 17]} />

        <ambientLight intensity={0.72} />
        <hemisphereLight args={["#f8fff4", "#8da47f", 0.42]} />
        <directionalLight
          position={[5, 8, 4]}
          intensity={2.25}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={0.1}
          shadow-camera-far={24}
          shadow-camera-left={-9}
          shadow-camera-right={9}
          shadow-camera-top={9}
          shadow-camera-bottom={-9}
          shadow-bias={-0.00035}
          shadow-normalBias={0.025}
        />
        <pointLight position={[-3, 2, -2]} intensity={0.42} color="#ffcc7c" />

        <ApiaryGround total={twins.length} />

        <Suspense fallback={null}>
          {twins.map((twin, index) => (
            <FleetHive
              key={twin.id || twin.hive_id}
              twin={twin}
              index={index}
              total={twins.length}
              onSelect={onSelect}
            />
          ))}
        </Suspense>

        <ContactShadows
          position={[0, FLOOR_Y - 0.044, 0]}
          opacity={0.46}
          scale={Math.max(12, Math.ceil(Math.sqrt(twins.length)) * 5.6)}
          blur={1.65}
          far={3}
          resolution={1024}
          color="#294424"
        />

        <OrbitControls
          target={[0, targetY, 0]}
          enablePan={false}
          minDistance={3.5}
          maxDistance={10}
          minPolarAngle={0.7}
          maxPolarAngle={1.42}
        />
      </Canvas>

      <span className="operational-fleet-hint">
        Cliquer une ruche pour ouvrir son Twin · Glisser pour tourner
      </span>
    </div>
  );
}

useGLTF.preload(MODEL_URL);
