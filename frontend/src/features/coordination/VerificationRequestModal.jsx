import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  GripVertical,
  Lightbulb,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { requestLocalVerification } from "../../api/incidentCoordination";
import "./verificationRequestModal.css";

const DEFAULT_ITEMS = [
  {
    code: "SIGNAL",
    label: "Vérifier le signal concerné",
    instruction: "Comparer l'état physique au signal affiché.",
    required: true,
  },
  {
    code: "ENVIRONMENT",
    label: "Vérifier l'environnement de la ruche",
    instruction: "Signaler toute condition inhabituelle autour de la ruche.",
    required: true,
  },
];

const PRIORITIES = [
  { value: "LOW", label: "Basse", hint: "Contrôle non urgent" },
  { value: "MEDIUM", label: "Moyenne", hint: "À planifier" },
  { value: "HIGH", label: "Haute", hint: "À traiter rapidement" },
  { value: "CRITICAL", label: "Critique", hint: "Action immédiate" },
];

const QUICK_INSTRUCTIONS = [
  "Joindre une photo de la zone contrôlée.",
  "Indiquer si l'état observé correspond au Twin.",
  "Préciser toute action réalisée sur place.",
];

const SIGNAL_TEMPLATES = {
  LID_CLOSED: {
    reason: "Confirmer localement la position réelle du couvercle.",
    instructions: "Vérifier le couvercle, l'aimant et le capteur. Joindre une photo si l'état observé ne correspond pas au Twin.",
    items: [
      { code: "LID_POSITION", label: "Contrôler la fermeture du couvercle", instruction: "Confirmer visuellement si le couvercle est complètement fermé.", required: true },
      { code: "MAGNET", label: "Contrôler l'aimant et son alignement", instruction: "Vérifier la fixation et l'alignement avec le capteur.", required: true },
      { code: "PHOTO", label: "Joindre une preuve visuelle", instruction: "Ajouter une photo du couvercle et du capteur.", required: false },
    ],
  },
  MAIN_POWER_PRESENT: {
    reason: "Vérifier l'alimentation électrique principale de la ruche.",
    instructions: "Contrôler la source, les connecteurs et les câbles sans modifier le branchement avant constat.",
    items: [
      { code: "POWER_SOURCE", label: "Contrôler la source principale", instruction: "Vérifier la présence d'alimentation et l'état du dispositif.", required: true },
      { code: "CABLES", label: "Inspecter les câbles et connecteurs", instruction: "Rechercher un câble desserré, coupé ou oxydé.", required: true },
      { code: "BACKUP", label: "Vérifier la source de secours", instruction: "Indiquer si la source de secours est disponible.", required: false },
    ],
  },
  BACKUP_POWER_AVAILABLE: {
    reason: "Confirmer la disponibilité réelle de la source de secours.",
    instructions: "Inspecter la batterie de secours, son raccordement et son indicateur d'état.",
    items: [
      { code: "BACKUP_STATE", label: "Contrôler l'état de la source de secours", instruction: "Vérifier son indicateur et sa disponibilité physique.", required: true },
      { code: "BACKUP_CONNECTION", label: "Contrôler le raccordement", instruction: "Inspecter le câble et les bornes de connexion.", required: true },
      { code: "PHOTO", label: "Joindre une photo", instruction: "Photographier l'indicateur et le raccordement.", required: false },
    ],
  },
  HIVE_AT_REFERENCE: {
    reason: "Vérifier la position réelle de la ruche par rapport à sa référence.",
    instructions: "Contrôler la position physique, la fixation du repère et l'environnement immédiat.",
    items: [
      { code: "REFERENCE", label: "Contrôler la référence de position", instruction: "Vérifier que la ruche est correctement positionnée sur son repère.", required: true },
      { code: "FIXATION", label: "Inspecter la fixation", instruction: "Signaler tout déplacement ou support instable.", required: true },
      { code: "PHOTO", label: "Joindre une vue d'ensemble", instruction: "Photographier la ruche et son repère.", required: false },
    ],
  },
  INSIDE_GEOFENCE: {
    reason: "Confirmer que la ruche se trouve dans la zone autorisée.",
    instructions: "Vérifier la position réelle de la ruche et rechercher un déplacement récent ou une incohérence de localisation.",
    items: [
      { code: "LOCATION", label: "Confirmer la position de la ruche", instruction: "Vérifier qu'elle est dans son emplacement autorisé.", required: true },
      { code: "MOVEMENT", label: "Rechercher un déplacement récent", instruction: "Signaler toute trace de déplacement ou intervention.", required: true },
      { code: "PHOTO", label: "Joindre une photo de l'emplacement", instruction: "Inclure les repères visibles autour de la ruche.", required: false },
    ],
  },
};

const friendlySignal = (signal) => ({
  HIVE_AT_REFERENCE: "Référence magnétique",
  LID_CLOSED: "Couvercle",
  MAIN_POWER_PRESENT: "Alimentation principale",
  BACKUP_POWER_AVAILABLE: "Source de secours",
  INSIDE_GEOFENCE: "Zone autorisée",
}[signal] || signal || "Signal opérationnel");

function requestErrorMessage(error) {
  const detail = error?.response?.data?.detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => item?.msg).filter(Boolean).join(" ") || "La demande est invalide.";
  }
  if (typeof detail === "string") return detail;
  if (typeof detail?.message === "string") return detail.message;
  return error?.message || "La demande n'a pas pu être créée.";
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function defaultFrame() {
  const width = Math.min(900, Math.max(720, window.innerWidth - 80));
  const height = Math.min(760, Math.max(560, window.innerHeight - 72));
  return {
    width,
    height,
    x: Math.max(16, (window.innerWidth - width) / 2),
    y: Math.max(16, (window.innerHeight - height) / 2),
  };
}

export default function VerificationRequestModal({ context, onClose, onCreated }) {
  const dialogRef = useRef(null);
  const interactionRef = useRef(null);
  const saveTimerRef = useRef(null);
  const dragItemRef = useRef(null);

  const incidentReference = context?.incident?.reference || "draft";
  const draftKey = `ibee.verification-draft.${incidentReference}`;
  const frameKey = "ibee.verification-modal.frame";

  const [step, setStep] = useState(1);
  const [maxStepReached, setMaxStepReached] = useState(1);
  const [items, setItems] = useState(DEFAULT_ITEMS);
  const [reason, setReason] = useState("");
  const [instructions, setInstructions] = useState("");
  const [priority, setPriority] = useState("HIGH");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [closeWarning, setCloseWarning] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [frame, setFrame] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(frameKey));
      return stored?.width ? stored : defaultFrame();
    } catch {
      return defaultFrame();
    }
  });

  const signalType = context?.signal?.signal_type;
  const signalLabel = friendlySignal(signalType);
  const suggestion = SIGNAL_TEMPLATES[signalType];
  const dirty = Boolean(
    reason.trim()
      || instructions.trim()
      || priority !== "HIGH"
      || items.length !== DEFAULT_ITEMS.length
      || items.some((item, index) => {
        const base = DEFAULT_ITEMS[index];
        return !base
          || item.label !== base.label
          || item.instruction !== base.instruction
          || item.required !== base.required;
      }),
  );
  const reasonTooShort = reason.trim().length > 0 && reason.trim().length < 3;

  const preparedItems = useMemo(
    () => items.map((item, index) => ({
      ...item,
      code: item.code || `CHECK_${index + 1}`,
      label: item.label.trim(),
      instruction: item.instruction?.trim() || null,
    })),
    [items],
  );

  const canContinue = step === 1
    ? Boolean(context?.incident?.reference)
    : step === 2
      ? preparedItems.length > 0 && preparedItems.every((item) => item.label)
      : reason.trim().length >= 3;

  const progress = ((step - 1) / 3) * 100;

  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey));
      if (draft?.incidentReference === incidentReference) {
        setItems(Array.isArray(draft.items) && draft.items.length ? draft.items : DEFAULT_ITEMS);
        setReason(draft.reason || "");
        setInstructions(draft.instructions || "");
        setPriority(draft.priority || "HIGH");
        setStep(clamp(Number(draft.step || 1), 1, 4));
        setMaxStepReached(clamp(Number(draft.maxStepReached || draft.step || 1), 1, 4));
        setSavedAt(draft.updatedAt || null);
        setDraftRestored(true);
      }
    } catch {
      localStorage.removeItem(draftKey);
    }
  }, [draftKey, incidentReference]);

  useEffect(() => {
    if (!dirty || pending) return undefined;
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      const updatedAt = new Date().toISOString();
      localStorage.setItem(draftKey, JSON.stringify({
        incidentReference,
        step,
        maxStepReached,
        items,
        reason,
        instructions,
        priority,
        updatedAt,
      }));
      setSavedAt(updatedAt);
    }, 450);
    return () => window.clearTimeout(saveTimerRef.current);
  }, [dirty, draftKey, incidentReference, step, maxStepReached, items, reason, instructions, priority, pending]);

  useEffect(() => {
    localStorage.setItem(frameKey, JSON.stringify(frame));
  }, [frame]);

  useEffect(() => {
    const first = dialogRef.current?.querySelector("button, input, textarea, select");
    first?.focus();

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (minimized) {
          setMinimized(false);
        } else {
          dirty ? setCloseWarning(true) : onClose();
        }
      }

      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        if (step < 4 && canContinue) goNext();
        if (step === 4 && !pending) submit();
      }

      if (event.key !== "Tab" || !dialogRef.current || minimized) return;
      const focusables = [...dialogRef.current.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])',
      )];
      if (!focusables.length) return;
      const firstItem = focusables[0];
      const lastItem = focusables.at(-1);
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      }
      if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    const onPointerMove = (event) => {
      const session = interactionRef.current;
      if (!session || maximized) return;
      const dx = event.clientX - session.startX;
      const dy = event.clientY - session.startY;

      if (session.mode === "move") {
        setFrame((current) => ({
          ...current,
          x: clamp(session.frame.x + dx, 8, Math.max(8, window.innerWidth - current.width - 8)),
          y: clamp(session.frame.y + dy, 8, Math.max(8, window.innerHeight - 72)),
        }));
        return;
      }

      setFrame((current) => {
        const next = { ...current };
        if (session.edge.includes("right")) {
          next.width = clamp(session.frame.width + dx, 620, window.innerWidth - session.frame.x - 8);
        }
        if (session.edge.includes("bottom")) {
          next.height = clamp(session.frame.height + dy, 460, window.innerHeight - session.frame.y - 8);
        }
        if (session.edge.includes("left")) {
          const width = clamp(session.frame.width - dx, 620, session.frame.x + session.frame.width - 8);
          next.x = session.frame.x + (session.frame.width - width);
          next.width = width;
        }
        if (session.edge.includes("top")) {
          const height = clamp(session.frame.height - dy, 460, session.frame.y + session.frame.height - 8);
          next.y = session.frame.y + (session.frame.height - height);
          next.height = height;
        }
        return next;
      });
    };

    const onPointerUp = () => {
      interactionRef.current = null;
      document.body.classList.remove("verification-window-interacting");
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [maximized]);

  const beginMove = (event) => {
    if (event.button !== 0 || maximized || event.target.closest("button")) return;
    interactionRef.current = { mode: "move", startX: event.clientX, startY: event.clientY, frame };
    document.body.classList.add("verification-window-interacting");
    event.preventDefault();
  };

  const beginResize = (edge) => (event) => {
    if (event.button !== 0 || maximized) return;
    interactionRef.current = { mode: "resize", edge, startX: event.clientX, startY: event.clientY, frame };
    document.body.classList.add("verification-window-interacting");
    event.preventDefault();
    event.stopPropagation();
  };

  const resetFrame = () => {
    setMaximized(false);
    setFrame(defaultFrame());
  };

  const applySuggestion = () => {
    if (!suggestion) return;
    setItems(suggestion.items.map((item) => ({ ...item })));
    setReason(suggestion.reason);
    setInstructions(suggestion.instructions);
    setMaxStepReached((current) => Math.max(current, 3));
  };

  const discardDraft = () => {
    localStorage.removeItem(draftKey);
    setItems(DEFAULT_ITEMS);
    setReason("");
    setInstructions("");
    setPriority("HIGH");
    setStep(1);
    setMaxStepReached(1);
    setSavedAt(null);
    setDraftRestored(false);
  };

  const updateItem = (index, field, value) => {
    setItems((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [field]: value } : item
    )));
  };

  const removeItem = (index) => {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const duplicateItem = (index) => {
    setItems((current) => {
      const next = [...current];
      const source = current[index];
      next.splice(index + 1, 0, {
        ...source,
        code: `${source.code || "CHECK"}_COPY_${Date.now()}`,
        label: `${source.label} (copie)`,
      });
      return next;
    });
  };

  const addItem = () => {
    setItems((current) => [...current, {
      code: `CHECK_${Date.now()}`,
      label: "Nouvel élément à vérifier",
      instruction: "",
      required: true,
    }]);
  };

  const move = (index, offset) => {
    setItems((current) => {
      const next = [...current];
      const target = index + offset;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const onItemDrop = (targetIndex) => {
    const sourceIndex = dragItemRef.current;
    dragItemRef.current = null;
    if (sourceIndex == null || sourceIndex === targetIndex) return;
    setItems((current) => {
      const next = [...current];
      const [item] = next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, item);
      return next;
    });
  };

  const appendQuickInstruction = (sentence) => {
    setInstructions((current) => current.trim()
      ? `${current.trim()}\n${sentence}`
      : sentence);
  };

  const goNext = () => {
    if (!canContinue) return;
    setStep((current) => {
      const next = Math.min(4, current + 1);
      setMaxStepReached((reached) => Math.max(reached, next));
      return next;
    });
  };

  const goToStep = (target) => {
    if (target <= maxStepReached) setStep(target);
  };

  const submit = async () => {
    setPending(true);
    setError("");
    try {
      const verification = await requestLocalVerification(context.incident.reference, {
        reason: reason.trim(),
        instructions: instructions.trim() || null,
        priority,
        anomaly_code: context.anomaly?.code || null,
        initial_message: instructions.trim() || reason.trim(),
        items: preparedItems,
      });
      localStorage.removeItem(draftKey);
      onCreated(verification);
    } catch (requestError) {
      setError(requestErrorMessage(requestError));
    } finally {
      setPending(false);
    }
  };

  if (!context) return null;

  const modalStyle = maximized
    ? undefined
    : {
      width: `${frame.width}px`,
      height: minimized ? "68px" : `${frame.height}px`,
      transform: `translate3d(${frame.x}px, ${frame.y}px, 0)`,
    };

  return (
    <div
      className={`verification-modal-backdrop ${minimized ? "is-minimized" : ""}`}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !minimized) {
          dirty ? setCloseWarning(true) : onClose();
        }
      }}
    >
      <section
        className={`verification-modal ${minimized ? "is-minimized" : ""} ${maximized ? "is-maximized" : ""}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="verification-modal-title"
        style={modalStyle}
      >
        <header className="verification-window-header" onPointerDown={beginMove}>
          <div className="verification-title-block">
            <span className="verification-title-icon"><ClipboardCheck size={19} /></span>
            <div>
              <span className="section-kicker">DEMANDE STRUCTURÉE</span>
              <h2 id="verification-modal-title">Vérification locale</h2>
              <p>{context.twin.hive_name} · {signalLabel}</p>
            </div>
          </div>

          <div className="verification-window-status">
            {savedAt && !minimized && (
              <span className="verification-saved-indicator" title={`Dernière sauvegarde : ${new Date(savedAt).toLocaleTimeString("fr-FR")}`}>
                <Save size={13} /> Brouillon sauvegardé
              </span>
            )}
            <button type="button" className="icon" onClick={resetFrame} aria-label="Réinitialiser la fenêtre" title="Réinitialiser la position"><RotateCcw size={17} /></button>
            <button type="button" className="icon" onClick={() => setMinimized((current) => !current)} aria-label={minimized ? "Restaurer" : "Réduire"} title={minimized ? "Restaurer" : "Réduire"}>{minimized ? <ChevronUp size={18} /> : <Minus size={18} />}</button>
            <button type="button" className="icon" onClick={() => { setMinimized(false); setMaximized((current) => !current); }} aria-label={maximized ? "Restaurer la taille" : "Agrandir"} title={maximized ? "Restaurer la taille" : "Agrandir"}>{maximized ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
            <button type="button" className="icon close" onClick={() => (dirty ? setCloseWarning(true) : onClose())} aria-label="Fermer"><X size={18} /></button>
          </div>
        </header>

        {!minimized && (
          <>
            <div className="verification-progress" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>

            <ol className="verification-steps" aria-label="Étapes">
              {[
                [1, "Contexte"],
                [2, "Éléments"],
                [3, "Message"],
                [4, "Confirmer"],
              ].map(([value, label]) => (
                <li key={value} className={`${step === value ? "current" : ""} ${value < step || value < maxStepReached ? "complete" : ""}`}>
                  <button type="button" disabled={value > maxStepReached} onClick={() => goToStep(value)}>
                    <span>{value < step || value < maxStepReached ? <Check size={13} /> : value}</span>
                    <b>{label}</b>
                  </button>
                </li>
              ))}
            </ol>

            {draftRestored && (
              <div className="verification-draft-banner">
                <span><Save size={15} /><b>Brouillon restauré</b> — vos modifications précédentes ont été récupérées.</span>
                <button type="button" onClick={() => setDraftRestored(false)}>Continuer</button>
                <button type="button" className="danger" onClick={discardDraft}>Réinitialiser</button>
              </div>
            )}

            <div className="verification-modal-body">
              {step === 1 && (
                <section className="verification-context">
                  <div className="verification-section-heading">
                    <div><span className="section-kicker">CONTEXTE FIABLE</span><h3>Contexte attaché automatiquement</h3><p>Ces éléments seront liés à la demande et à la trace d'audit.</p></div>
                    {suggestion && <button type="button" className="verification-smart-action" onClick={applySuggestion}><Sparkles size={16} /> Préparer avec une suggestion</button>}
                  </div>

                  <dl>
                    <div><dt>Ruche</dt><dd>{context.twin.hive_name}</dd></div>
                    <div><dt>Signal</dt><dd>{signalLabel}</dd></div>
                    <div><dt>Incident</dt><dd>{context.incident.reference}</dd></div>
                    <div><dt>Destination</dt><dd>Apiculteur associé à la ruche</dd></div>
                  </dl>

                  <fieldset className="verification-priority-fieldset">
                    <legend>Priorité de la demande</legend>
                    <div className="verification-priority-grid">
                      {PRIORITIES.map((item) => (
                        <button type="button" key={item.value} className={`${priority === item.value ? "active" : ""} priority-${item.value.toLowerCase()}`} onClick={() => setPriority(item.value)}>
                          <span>{priority === item.value ? <CheckCircle2 size={16} /> : <span className="priority-dot" />}</span>
                          <b>{item.label}</b>
                          <small>{item.hint}</small>
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  {suggestion && (
                    <aside className="verification-suggestion-card">
                      <span><Lightbulb size={18} /></span>
                      <div><b>Suggestion métier disponible</b><p>Une trame adaptée au signal « {signalLabel} » peut préremplir les contrôles et le message.</p></div>
                      <button type="button" onClick={applySuggestion}>Appliquer</button>
                    </aside>
                  )}
                </section>
              )}

              {step === 2 && (
                <section className="verification-items">
                  <div className="verification-section-heading section-row">
                    <div><span className="section-kicker">CHECKLIST TERRAIN</span><h3>Éléments à vérifier</h3><p>Glissez les éléments pour les réordonner. Ils seront déclarés séparément par l'apiculteur.</p></div>
                    <button type="button" className="verification-add-button" onClick={addItem}><Plus size={15} /> Ajouter un contrôle</button>
                  </div>

                  <div className="verification-items-list">
                    {items.map((item, index) => (
                      <article
                        key={`${item.code}-${index}`}
                        className="verification-item-card"
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={() => onItemDrop(index)}
                      >
                        <button
                          type="button"
                          className="verification-drag-handle"
                          draggable
                          onDragStart={() => { dragItemRef.current = index; }}
                          onDragEnd={() => { dragItemRef.current = null; }}
                          aria-label={`Déplacer l'élément ${index + 1}`}
                          title="Glisser pour réordonner"
                        ><GripVertical size={17} /></button>

                        <div className="verification-item-fields">
                          <label><span>Contrôle {index + 1}</span><input value={item.label} onChange={(event) => updateItem(index, "label", event.target.value)} aria-label={`Élément ${index + 1}`} /></label>
                          <label><span>Consigne</span><input value={item.instruction} onChange={(event) => updateItem(index, "instruction", event.target.value)} placeholder="Consigne facultative" aria-label={`Consigne ${index + 1}`} /></label>
                        </div>

                        <label className="check"><input type="checkbox" checked={item.required} onChange={(event) => updateItem(index, "required", event.target.checked)} /><span>Requis</span></label>

                        <div className="item-actions">
                          <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Monter" title="Monter"><ChevronUp size={15} /></button>
                          <button type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)} aria-label="Descendre" title="Descendre"><ChevronDown size={15} /></button>
                          <button type="button" onClick={() => duplicateItem(index)} aria-label="Dupliquer" title="Dupliquer"><Copy size={14} /></button>
                          <button type="button" className="danger" disabled={items.length === 1} onClick={() => removeItem(index)} aria-label="Supprimer" title="Supprimer"><Trash2 size={14} /></button>
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="verification-items-footer"><ClipboardCheck size={15} /><span><b>{items.length}</b> contrôle{items.length > 1 ? "s" : ""}, dont <b>{items.filter((item) => item.required).length}</b> requis.</span></div>
                </section>
              )}

              {step === 3 && (
                <section className="verification-message">
                  <div className="verification-section-heading"><div><span className="section-kicker">MESSAGE INITIAL</span><h3>Donner un contexte clair à l'apiculteur</h3><p>Le motif doit être court et actionnable. Les consignes peuvent être plus détaillées.</p></div></div>

                  <label className="verification-rich-field">
                    <span><b>Motif</b><em>{reason.trim().length}/240</em></span>
                    <textarea value={reason} onChange={(event) => setReason(event.target.value.slice(0, 240))} placeholder="Expliquer ce qui doit être vérifié…" minLength={3} aria-describedby="verification-reason-help" autoFocus />
                  </label>
                  <small id="verification-reason-help">Le motif doit contenir au moins 3 caractères.</small>
                  {reasonTooShort && <div className="verification-inline-error" role="alert"><AlertTriangle size={14} /> Ajoutez encore {3 - reason.trim().length} caractère{3 - reason.trim().length > 1 ? "s" : ""} pour continuer.</div>}

                  <label className="verification-rich-field">
                    <span><b>Consignes complémentaires</b><em>{instructions.length}/1200</em></span>
                    <textarea value={instructions} onChange={(event) => setInstructions(event.target.value.slice(0, 1200))} placeholder="Préciser les observations attendues et le contexte." />
                  </label>

                  <div className="verification-quick-chips" aria-label="Consignes rapides">
                    <span>Ajouter rapidement :</span>
                    {QUICK_INSTRUCTIONS.map((sentence) => <button type="button" key={sentence} onClick={() => appendQuickInstruction(sentence)}><Plus size={12} />{sentence}</button>)}
                  </div>

                  <div className="verification-message-preview">
                    <span className="section-kicker">APERÇU DU MESSAGE</span>
                    <div><b>{reason.trim() || "Le motif apparaîtra ici."}</b><p>{instructions.trim() || "Les consignes complémentaires apparaîtront ici."}</p></div>
                  </div>

                  <p className="verification-proof-note"><ClipboardCheck size={15} /> La déclaration humaine sera conservée comme preuve et ne modifiera jamais le Twin directement.</p>
                </section>
              )}

              {step === 4 && (
                <section className="verification-summary">
                  <div className="verification-summary-hero"><span><CheckCircle2 size={24} /></span><div><span className="section-kicker">PRÊT À ENVOYER</span><h3>La demande est complète</h3><p>Une demande, une conversation contextualisée, une notification et une trace d'audit seront créées ensemble.</p></div></div>

                  <dl>
                    <div><dt>Ruche</dt><dd>{context.twin.hive_name}</dd></div>
                    <div><dt>Signal</dt><dd>{signalLabel}</dd></div>
                    <div><dt>Priorité</dt><dd>{PRIORITIES.find((item) => item.value === priority)?.label}</dd></div>
                    <div><dt>Destination</dt><dd>Apiculteur associé</dd></div>
                    <div className="wide"><dt>Motif</dt><dd>{reason}</dd></div>
                    <div><dt>Éléments</dt><dd>{preparedItems.length} vérification{preparedItems.length > 1 ? "s" : ""}</dd></div>
                    <div><dt>Requis</dt><dd>{preparedItems.filter((item) => item.required).length}</dd></div>
                  </dl>

                  <section className="verification-deliverables">
                    <article><Check size={15} /><span><b>Notification</b><small>Envoyée à l'apiculteur</small></span></article>
                    <article><Check size={15} /><span><b>Conversation</b><small>Créée automatiquement</small></span></article>
                    <article><Check size={15} /><span><b>Traçabilité</b><small>Ajoutée à l'incident</small></span></article>
                  </section>

                  {error && <div className="verification-form-error" role="alert"><AlertTriangle size={15} />{typeof error === "string" ? error : "La demande est invalide."}</div>}
                </section>
              )}
            </div>

            <footer>
              <div className="verification-footer-meta">
                <span>Étape {step} sur 4</span>
                <small>Ctrl + Entrée pour continuer</small>
              </div>
              <div className="verification-footer-actions">
                <button type="button" className="btn secondary" onClick={() => (step === 1 ? (dirty ? setCloseWarning(true) : onClose()) : setStep((value) => value - 1))}>
                  {step === 1 ? "Annuler" : <><ArrowLeft size={16} /> Précédent</>}
                </button>
                {step < 4 ? (
                  <button type="button" className="btn primary" disabled={!canContinue} onClick={goNext}>Suivant <ArrowRight size={16} /></button>
                ) : (
                  <button type="button" className="btn primary send" disabled={pending} onClick={submit}><Send size={16} />{pending ? "Envoi…" : "Envoyer la demande"}</button>
                )}
              </div>
            </footer>
          </>
        )}

        {!maximized && !minimized && (
          <>
            <i className="verification-resize-handle right" onPointerDown={beginResize("right")} />
            <i className="verification-resize-handle bottom" onPointerDown={beginResize("bottom")} />
            <i className="verification-resize-handle corner" onPointerDown={beginResize("right bottom")} />
          </>
        )}

        {closeWarning && (
          <div className="verification-close-warning">
            <section>
              <span><AlertTriangle size={23} /></span>
              <h3>Quitter la demande ?</h3>
              <p>Vos modifications ont été sauvegardées en brouillon. Vous pourrez les reprendre plus tard.</p>
              <div>
                <button type="button" className="danger" onClick={onClose}>Quitter</button>
                <button type="button" onClick={() => setCloseWarning(false)}>Continuer la modification</button>
              </div>
            </section>
          </div>
        )}
      </section>
    </div>
  );
}
