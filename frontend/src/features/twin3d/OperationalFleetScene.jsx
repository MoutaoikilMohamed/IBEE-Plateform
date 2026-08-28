import { Canvas } from "@react-three/fiber";
import { ContactShadows, Html, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { Suspense, useEffect, useMemo, useState, useRef } from "react";
import { Zap } from "lucide-react";

const MODEL_URL = "/models/ibee_connected_hive.glb";
const FLOOR_Y = -0.78;

const SCENE_BACKGROUND = "#edf3e9";
const SCENE_FOG = "#dfe9da";
const GROUND_OUTER = "#d9e7d2";
const GROUND_MAIN = "#c7dab9";
const GROUND_CENTER = "#d3e2ca";
const GROUND_BOUNDARY = "#799b6c";
const operational = false;

function stateColor(severity) {
  if (severity === "CRITICAL") return "#e14b4b";
  if (severity === "WARNING") return "#ed9a18";
  if (severity === "DEGRADED") return "#4e82d7";
  return "#18a35c";
}

function stateLabel(severity) {
  const value = String(severity || "NORMAL").toUpperCase();
  if (value === "CRITICAL") return "Critique";
  if (value === "WARNING" || value === "DEGRADED") return "À surveiller";
  return "Normal";
}

function severityClass(severity) {
  const value = String(severity || "NORMAL").toUpperCase();
  if (value === "CRITICAL") return "critical";
  if (value === "WARNING" || value === "DEGRADED") return "warning";
  return "normal";
}

function formatClock(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  const moroccoTime = new Date(parsed.getTime() + 2 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(moroccoTime);
}

function reasonLabel(reasonCodes = []) {
  const reason = Array.isArray(reasonCodes) ? reasonCodes[0] : reasonCodes;
  if (!reason) return "Aucune cause prioritaire";

  const labels = {
    NO_POWER: "Alimentation indisponible",
    BACKUP_POWER: "Fonctionnement sur secours",
    MAIN_WITHOUT_BACKUP: "Secours indisponible",
    ENERGY_SIGNAL_UNKNOWN: "Signal alimentation indisponible",
    MOVED_INSIDE_AREA: "Déplacement dans la zone",
    OUTSIDE_ALLOWED_AREA: "Hors zone autorisée",
    POSITION_INCONSISTENT: "Position incohérente",
    POSITION_SIGNAL_UNKNOWN: "Signal position indisponible",
    OPEN_DURATION_UNKNOWN: "Couvercle ouvert · durée inconnue",
    OPEN_RECENTLY: "Couvercle récemment ouvert",
    OPEN_PROLONGED: "Ouverture prolongée",
    OPEN_CRITICAL: "Ouverture critique",
    LID_SIGNAL_UNKNOWN: "Signal couvercle indisponible",
  };

  return labels[String(reason)] || String(reason).replaceAll("_", " ").toLowerCase();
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
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y - 0.07, 0]}>
        <circleGeometry args={[radius * 1.1, 96]} />
        <meshBasicMaterial color={GROUND_OUTER} transparent opacity={0.9} toneMapped={false} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y - 0.05, 0]} receiveShadow>
        <circleGeometry args={[radius, 96]} />
        <meshStandardMaterial color={GROUND_MAIN} roughness={1} metalness={0} toneMapped={false} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y - 0.041, 0]}>
        <circleGeometry args={[radius * 0.7, 96]} />
        <meshBasicMaterial color={GROUND_CENTER} transparent opacity={0.16} depthWrite={false} toneMapped={false} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y - 0.028, 0]}>
        <ringGeometry args={[radius * 0.84, radius * 0.855, 96]} />
        <meshBasicMaterial color={GROUND_BOUNDARY} transparent opacity={0.42} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function FleetHive({ twin, index, total, onSelect, recentChange, observationIsNew, onAcknowledgeObservation, demoObservation, onAcknowledgeDemoObservation }) {
  const [hovered, setHovered] = useState(false);
  const [observationAcknowledged, setObservationAcknowledged] = useState(false);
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
  const previousState = recentChange?.previous_value;
  const nextState = recentChange?.new_value || twin.global_severity;
  const showObservationBadge = Boolean(demoObservation) || (
    observationIsNew && !observationAcknowledged
  );
  const badgeSeverity = demoObservation?.severity || twin.global_severity;
  const badgeTimestamp = demoObservation
    ? recentChange?.projected_at || demoObservation.timestamp
    : recentChange?.projected_at || recentChange?.observed_at || twin.last_projected_at || twin.last_biological_observed_at;
  const displayedProjection = demoObservation
    ? recentChange?.projected_at || twin.last_projected_at
    : twin.last_projected_at;
  const currentState = stateLabel(twin.global_severity);
  const biologicalSummary = twin.biological_signal_summary;
  const availableSignals = operational
    ? (twin.signals || []).filter((signal) => signal.acquisition_status === "OK").length
    : biologicalSummary?.available ?? 0;
  const totalSignals = operational
    ? (twin.signals || []).length
    : biologicalSummary?.total ?? 0;

  useEffect(() => {
    setObservationAcknowledged(false);
  }, [twin.last_biological_observation_id]);

  return (
    <group
      position={fleetPosition(index, total)}
      onClick={(event) => {
        event.stopPropagation();
        if (showObservationBadge) {
          setObservationAcknowledged(true);
          onAcknowledgeObservation?.(twin.hive_id);
          onAcknowledgeDemoObservation?.(twin.hive_id);
        }
        onSelect(twin.hive_id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "auto";
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} scale={hovered ? 1.09 : 1}>
        <torusGeometry args={[0.77, 0.035, 12, 48]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={hovered ? 1 : 0.72} />
      </mesh>

      <primitive object={model} />

      <mesh position={[0, 1.18, 0]}>
        <sphereGeometry args={[hovered ? 0.095 : 0.065, 16, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} />
      </mesh>

      {!hovered && showObservationBadge ? (
        <Html
          position={[0, 1.58, 0]}
          center
          distanceFactor={8.5}
          zIndexRange={[40, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className={`fleet-hive-change-badge ${severityClass(badgeSeverity)}`}>
            <span className="fleet-hive-observation-energy"><Zap size={11} /></span>
            <span className="fleet-hive-badge-copy">
              <b>Observation reçue</b>
              <small>{`${stateLabel(badgeSeverity)} · ${formatClock(badgeTimestamp)}`}</small>
            </span>
          </div>
        </Html>
      ) : null}

      {hovered ? (
        <Html
          position={[0, 1.65, 0]}
          center
          distanceFactor={7.7}
          zIndexRange={[60, 0]}
          style={{ pointerEvents: "none" }}
        >
          <article className="fleet-hive-hover-card">
            <header>
              <div>
                <small>FICHE DE LA RUCHE</small>
                <strong>{twin.hive_name}</strong>
              </div>
              <span className={`fleet-hive-current-state ${String(twin.global_severity || "NORMAL").toLowerCase()}`}>
                <i /> {stateLabel(twin.global_severity)}
              </span>
            </header>

            <dl>
              <div>
                <dt>Dernière projection</dt>
                <dd>{formatClock(displayedProjection)}</dd>
              </div>

              <div>
                <dt>{operational ? "Signaux opérationnels" : "Mesures biologiques"}</dt>
                <dd>
                  {availableSignals}/{totalSignals}
                </dd>
              </div>
            </dl>

            {recentChange ? (
              <section className="fleet-hive-hover-change">
                <small>DERNIER CHANGEMENT</small>
                <b>
                  {stateLabel(previousState)} → {stateLabel(nextState)}
                </b>
                <span>{reasonLabel(recentChange.reason_codes)}</span>
                <time>{formatClock(recentChange.projected_at || recentChange.observed_at)}</time>
              </section>
            ) : (
              <section className="fleet-hive-hover-stable">
                <span className="fleet-hive-observation-energy"><Zap size={11} /></span>
                {twin.last_biological_observation_id ? `Dernière observation · état ${currentState}` : "Aucun changement récent"}
              </section>
            )}

            <footer>Cliquer pour ouvrir le détail de la ruche</footer>
          </article>
        </Html>
      ) : null}
    </group>
  );
}

export default function OperationalFleetScene({
  twins,
  onSelect,
  recentChangeByHive = {},
  demoObservationByHive = {},
  onAcknowledgeDemoObservation,
  className = "",
}) {
  const [unreadObservationIds, setUnreadObservationIds] = useState({});
  const rows = Math.max(1, Math.ceil(twins.length / 3));
  const targetY = rows > 1 ? 0 : 0.1;

  useEffect(() => {
    const newUnreadIds = {};

    twins.forEach((twin) => {
      const observationId = twin.last_biological_observation_id;
      if (observationId == null) return;

      const storageKey = `ibee.fleet.observation.${twin.hive_id}`;
      const acknowledgedId = window.sessionStorage.getItem(storageKey);

      if (acknowledgedId === null) {
        window.sessionStorage.setItem(storageKey, String(observationId));
      } else if (acknowledgedId !== String(observationId)) {
        newUnreadIds[twin.hive_id] = observationId;
      }
    });

    if (Object.keys(newUnreadIds).length) {
      setUnreadObservationIds((current) => ({ ...current, ...newUnreadIds }));
    }
  }, [twins]);

  const acknowledgeObservation = (hiveId) => {
    setUnreadObservationIds((current) => {
      if (!(hiveId in current)) return current;
      window.sessionStorage.setItem(
        `ibee.fleet.observation.${hiveId}`,
        String(current[hiveId]),
      );
      const next = { ...current };
      delete next[hiveId];
      return next;
    });
  };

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
              recentChange={recentChangeByHive[String(twin.hive_id)] || null}
              observationIsNew={Boolean(unreadObservationIds[twin.hive_id])}
              onAcknowledgeObservation={acknowledgeObservation}
              demoObservation={demoObservationByHive[twin.hive_id] || null}
              onAcknowledgeDemoObservation={onAcknowledgeDemoObservation}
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
        Survoler une ruche pour afficher sa fiche · Cliquer pour ouvrir son détail · Glisser pour tourner
      </span>
    </div>
  );
}

useGLTF.preload(MODEL_URL);
