import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ClipboardCheck, GripVertical, Plus, Send, Trash2, X } from "lucide-react";
import { requestLocalVerification } from "../../api/incidentCoordination";
import "./verificationRequestModal.css";

const DEFAULT_ITEMS = [
  { code: "SIGNAL", label: "Vérifier le signal concerné", instruction: "Comparer l'état physique au signal affiché.", required: true },
  { code: "ENVIRONMENT", label: "Vérifier l'environnement de la ruche", instruction: "Signaler toute condition inhabituelle autour de la ruche.", required: true },
];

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

export default function VerificationRequestModal({ context, onClose, onCreated }) {
  const dialogRef = useRef(null);
  const [step, setStep] = useState(1);
  const [items, setItems] = useState(DEFAULT_ITEMS);
  const [reason, setReason] = useState("");
  const [instructions, setInstructions] = useState("");
  const [priority, setPriority] = useState("HIGH");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [closeWarning, setCloseWarning] = useState(false);
  const signalLabel = friendlySignal(context?.signal?.signal_type);
  const dirty = reason.trim() || instructions.trim() || items.some((item) => item.label !== DEFAULT_ITEMS.find((base) => base.code === item.code)?.label);
  const reasonTooShort = reason.trim().length > 0 && reason.trim().length < 3;

  useEffect(() => {
    const first = dialogRef.current?.querySelector("button, input, textarea, select");
    first?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") { event.preventDefault(); dirty ? setCloseWarning(true) : onClose(); }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusables = [...dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])')];
      if (!focusables.length) return;
      const firstItem = focusables[0]; const lastItem = focusables.at(-1);
      if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem.focus(); }
      if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem.focus(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dirty, onClose]);

  const preparedItems = useMemo(() => items.map((item, index) => ({ ...item, code: item.code || `CHECK_${index + 1}`, label: item.label.trim(), instruction: item.instruction?.trim() || null })), [items]);
  const canContinue = step === 1 ? Boolean(context?.incident?.reference) : step === 2 ? preparedItems.every((item) => item.label) : reason.trim().length >= 3;
  const updateItem = (index, field, value) => setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item));
  const removeItem = (index) => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  const addItem = () => setItems((current) => [...current, { code: `CHECK_${current.length + 1}`, label: "Nouvel élément à vérifier", instruction: "", required: true }]);
  const move = (index, offset) => setItems((current) => {
    const next = [...current]; const target = index + offset;
    if (target < 0 || target >= next.length) return current;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });
  const submit = async () => {
    setPending(true); setError("");
    try {
      const verification = await requestLocalVerification(context.incident.reference, {
        reason: reason.trim(), instructions: instructions.trim() || null, priority,
        anomaly_code: context.anomaly?.code || null,
        initial_message: instructions.trim() || reason.trim(), items: preparedItems,
      });
      onCreated(verification);
    } catch (requestError) {
      setError(requestErrorMessage(requestError));
    } finally { setPending(false); }
  };
  if (!context) return null;
  return <div className="verification-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) dirty ? setCloseWarning(true) : onClose(); }}>
    <section className="verification-modal" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="verification-modal-title">
      <header><div><span className="section-kicker">DEMANDE STRUCTURÉE</span><h2 id="verification-modal-title">Vérification locale</h2><p>{context.twin.hive_name} · {signalLabel}</p></div><button type="button" className="icon" onClick={() => dirty ? setCloseWarning(true) : onClose()} aria-label="Fermer"><X size={18}/></button></header>
      <ol className="verification-steps" aria-label="Étapes"><li className={step >= 1 ? "active" : ""}>Contexte</li><li className={step >= 2 ? "active" : ""}>Éléments</li><li className={step >= 3 ? "active" : ""}>Message</li><li className={step >= 4 ? "active" : ""}>Confirmer</li></ol>
      <div className="verification-modal-body">
        {step === 1 && <section className="verification-context"><h3>Contexte attaché automatiquement</h3><dl><div><dt>Ruche</dt><dd>{context.twin.hive_name}</dd></div><div><dt>Signal</dt><dd>{signalLabel}</dd></div><div><dt>Incident</dt><dd>{context.incident.reference}</dd></div><div><dt>Destination</dt><dd>Apiculteur associé à la ruche</dd></div></dl><label>Priorité<select value={priority} onChange={(event) => setPriority(event.target.value)}><option value="LOW">Basse</option><option value="MEDIUM">Moyenne</option><option value="HIGH">Haute</option><option value="CRITICAL">Critique</option></select></label></section>}
        {step === 2 && <section className="verification-items"><div className="section-row"><div><h3>Éléments à vérifier</h3><p>Ils seront déclarés séparément par l'apiculteur.</p></div><button type="button" onClick={addItem}><Plus size={15}/> Ajouter</button></div>{items.map((item, index) => <article key={`${item.code}-${index}`}><GripVertical size={16}/><div><input value={item.label} onChange={(event) => updateItem(index, "label", event.target.value)} aria-label={`Élément ${index + 1}`}/><input value={item.instruction} onChange={(event) => updateItem(index, "instruction", event.target.value)} placeholder="Consigne facultative" aria-label={`Consigne ${index + 1}`}/></div><label className="check"><input type="checkbox" checked={item.required} onChange={(event) => updateItem(index, "required", event.target.checked)}/>Requis</label><div className="item-actions"><button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Monter">↑</button><button type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)} aria-label="Descendre">↓</button><button type="button" disabled={items.length === 1} onClick={() => removeItem(index)} aria-label="Supprimer"><Trash2 size={14}/></button></div></article>)}</section>}
        {step === 3 && <section className="verification-message"><h3>Message initial</h3><label>Motif<textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Expliquer ce qui doit être vérifié…" minLength={3} aria-describedby="verification-reason-help" autoFocus/></label><small id="verification-reason-help">Le motif doit contenir au moins 3 caractères.</small>{reasonTooShort && <div className="verification-inline-error" role="alert">Ajoutez encore {3 - reason.trim().length} caractère{3 - reason.trim().length > 1 ? "s" : ""} pour continuer.</div>}<label>Consignes complémentaires<textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Préciser les observations attendues et le contexte."/></label><p><ClipboardCheck size={15}/> La déclaration humaine sera conservée comme preuve et ne modifiera jamais le Twin directement.</p></section>}
        {step === 4 && <section className="verification-summary"><h3>Prêt à envoyer</h3><p>Une demande, une conversation contextualisée, une notification et une trace d'audit seront créées ensemble.</p><dl><div><dt>Ruche</dt><dd>{context.twin.hive_name}</dd></div><div><dt>Motif</dt><dd>{reason}</dd></div><div><dt>Éléments</dt><dd>{preparedItems.length} vérification(s)</dd></div></dl>{error && <div className="verification-form-error" role="alert">{typeof error === "string" ? error : "La demande est invalide."}</div>}</section>}
      </div>
      <footer><button type="button" className="btn secondary" onClick={() => step === 1 ? (dirty ? setCloseWarning(true) : onClose()) : setStep((value) => value - 1)}>{step === 1 ? "Annuler" : <><ArrowLeft size={16}/> Précédent</>}</button>{step < 4 ? <button type="button" className="btn primary" disabled={!canContinue} onClick={() => setStep((value) => value + 1)}>Suivant <ArrowRight size={16}/></button> : <button type="button" className="btn primary" disabled={pending} onClick={submit}><Send size={16}/>{pending ? "Envoi…" : "Envoyer la demande"}</button>}</footer>
      {closeWarning && <div className="verification-close-warning"><p>Des modifications ne sont pas enregistrées.</p><button type="button" onClick={onClose}>Quitter sans enregistrer</button><button type="button" onClick={() => setCloseWarning(false)}>Continuer la modification</button></div>}
    </section>
  </div>;
}
