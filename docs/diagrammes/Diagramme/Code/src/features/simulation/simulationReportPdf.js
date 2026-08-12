import { jsPDF } from "jspdf";

const PAGE = { width: 595.28, height: 841.89, margin: 42, footer: 42 };
const COLORS = {
  navy: [19, 38, 70],
  ink: [38, 54, 79],
  muted: [104, 122, 148],
  line: [219, 227, 237],
  green: [31, 154, 90],
  orange: [245, 142, 0],
  red: [222, 70, 70],
  paleGreen: [236, 248, 241],
  paleBlue: [238, 245, 255],
};

function formatDateTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function safeText(value, fallback = "-") {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

function slug(value) {
  return safeText(value, "rapport")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function severityColor(severity) {
  const level = safeText(severity).toUpperCase();
  if (level === "CRITICAL" || level === "CRITIQUE") return COLORS.red;
  if (level === "WARNING" || level === "ATTENTION") return COLORS.orange;
  return COLORS.green;
}

function createWriter(doc) {
  let y = PAGE.margin + 66;

  const footer = () => {
    const pageCount = doc.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      doc.setPage(page);
      doc.setDrawColor(...COLORS.line);
      doc.line(PAGE.margin, PAGE.height - PAGE.footer, PAGE.width - PAGE.margin, PAGE.height - PAGE.footer);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.muted);
      doc.text("I-BEE | Rapport de simulation biologique | Document généré localement", PAGE.margin, PAGE.height - 25);
      doc.text(`Page ${page} / ${pageCount}`, PAGE.width - PAGE.margin, PAGE.height - 25, { align: "right" });
    }
  };

  const pageBreak = () => {
    doc.addPage();
    y = PAGE.margin;
  };

  const ensure = (height) => {
    if (y + height > PAGE.height - PAGE.footer - 14) pageBreak();
  };

  const paragraph = (text, { size = 10, color = COLORS.ink, leading = 15, font = "normal", indent = 0 } = {}) => {
    doc.setFont("helvetica", font);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(safeText(text), PAGE.width - (PAGE.margin * 2) - indent);
    lines.forEach((line) => {
      ensure(leading);
      doc.text(line, PAGE.margin + indent, y);
      y += leading;
    });
  };

  const section = (title) => {
    ensure(34);
    y += 8;
    doc.setDrawColor(...COLORS.green);
    doc.setLineWidth(2);
    doc.line(PAGE.margin, y - 7, PAGE.margin + 22, y - 7);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...COLORS.navy);
    doc.text(title, PAGE.margin + 30, y - 3);
    y += 16;
  };

  const fact = (label, value, { accent = COLORS.green } = {}) => {
    const valueLines = doc.splitTextToSize(safeText(value), PAGE.width - (PAGE.margin * 2) - 150);
    const height = Math.max(28, (valueLines.length * 12) + 14);
    ensure(height + 5);
    doc.setFillColor(...COLORS.paleBlue);
    doc.roundedRect(PAGE.margin, y - 10, PAGE.width - (PAGE.margin * 2), height, 4, 4, "F");
    doc.setFillColor(...accent);
    doc.roundedRect(PAGE.margin, y - 10, 4, height, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(label.toUpperCase(), PAGE.margin + 14, y + 2);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.ink);
    doc.text(valueLines, PAGE.margin + 145, y + 2);
    y += height + 7;
  };

  const decisionRow = (decision) => {
    const severity = safeText(decision?.severity, "NORMAL");
    const values = [
      safeText(decision?.table),
      safeText(decision?.state),
      severity,
    ];
    const cols = [PAGE.margin, PAGE.margin + 220, PAGE.margin + 370];
    ensure(27);
    doc.setFillColor(...COLORS.paleGreen);
    doc.roundedRect(PAGE.margin, y - 10, PAGE.width - (PAGE.margin * 2), 23, 3, 3, "F");
    values.forEach((value, index) => {
      doc.setFont("helvetica", index === 2 ? "bold" : "normal");
      doc.setFontSize(9);
      doc.setTextColor(...(index === 2 ? severityColor(severity) : COLORS.ink));
      doc.text(value, cols[index] + 10, y + 4);
    });
    y += 30;
  };

  const jsonBlock = (json) => {
    const lines = doc.splitTextToSize(JSON.stringify(json, null, 2), PAGE.width - (PAGE.margin * 2) - 20);
    doc.setFont("courier", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.ink);
    lines.forEach((line) => {
      ensure(10);
      doc.setFillColor(247, 249, 252);
      doc.rect(PAGE.margin, y - 8, PAGE.width - (PAGE.margin * 2), 11, "F");
      doc.text(line, PAGE.margin + 8, y);
      y += 10;
    });
  };

  return { footer, paragraph, section, fact, decisionRow, jsonBlock, getY: () => y };
}

export function downloadSimulationPdf({ result, payload, scenario, state, hiveName }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4", compress: true });
  const writer = createWriter(doc);
  const decision = result?.decision || {};
  const sourceEvent = result?.inputPayload || payload || {};
  const simulationId = result?.simulationId || "simulation";
  const domainLabel = state?.domain === "BIOLOGICAL" ? "Laboratoire biologique" : "Laboratoire opérationnel";
  const scenarioLabel = state?.mode === "MANUAL"
    ? "Configuration manuelle"
    : [scenario?.id, scenario?.name].filter(Boolean).join(" - ") || "Scénario prédéfini";

  doc.setFillColor(...COLORS.navy);
  doc.rect(0, 0, PAGE.width, 72, "F");
  doc.setFillColor(...COLORS.green);
  doc.rect(0, 68, PAGE.width, 4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text("I-BEE", PAGE.margin, 33);
  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text("Rapport de simulation biologique", PAGE.margin, 52);
  doc.setFontSize(8);
  doc.text(`Généré le ${formatDateTime(new Date().toISOString())}`, PAGE.width - PAGE.margin, 32, { align: "right" });
  doc.text("Document de laboratoire isolé", PAGE.width - PAGE.margin, 48, { align: "right" });

  writer.section("Résumé de l'exécution");
  writer.fact("Identifiant de simulation", simulationId);
  writer.fact("Ruche cible", hiveName || state?.target?.hiveId || sourceEvent?.object?.hive_id);
  writer.fact("Laboratoire et mode", `${domainLabel} | ${scenarioLabel}`);
  writer.fact("Statut", result?.status || "ACCEPTED", { accent: severityColor(decision?.globalSeverity) });
  writer.fact("Décision globale", decision?.globalSeverity || "NORMAL", { accent: severityColor(decision?.globalSeverity) });
  writer.fact("Raisons principales", (decision?.primaryReasons || []).join(" | ") || "Aucune anomalie prioritaire.", { accent: severityColor(decision?.globalSeverity) });

  writer.section("Traçabilité de la source");
  writer.fact("Source", sourceEvent?.deviceInfo?.tags?.source || result?.source || "SIMULATOR");
  writer.fact("Équipement", sourceEvent?.deviceInfo?.devEui || state?.target?.deviceId);
  writer.fact("Horodatage observé", formatDateTime(sourceEvent?.time || sourceEvent?.object?.observed_at));
  writer.fact("Identifiant de corrélation", result?.correlationId || sourceEvent?.deduplicationId || payload?.correlation_id);

  writer.section("Décisions locales");
  const localDecisions = decision?.localDecisions || [];
  if (localDecisions.length) {
    localDecisions.forEach((item) => writer.decisionRow(item));
  } else {
    writer.paragraph("Aucune décision locale n'a été retournée pour cette simulation.", { color: COLORS.muted });
  }

  writer.section("Garantie d'isolement");
  writer.paragraph(
    "Cette exécution utilise un contexte de laboratoire isolé. Le résultat est conservé pour audit, mais ne modifie ni le Twin opérationnel, ni les incidents, ni les observations de production.",
    { color: COLORS.ink, leading: 16 },
  );

  writer.section("Annexe - événement ChirpStack simulé");
  writer.paragraph(
    "L'événement ci-dessous correspond au message source évalué par le laboratoire. Les valeurs de l'objet biologique reflètent exactement les paramètres de la simulation.",
    { color: COLORS.muted, size: 9, leading: 14 },
  );
  writer.jsonBlock(sourceEvent);
  writer.footer();

  doc.save(`ibee-rapport-simulation-${slug(simulationId)}.pdf`);
}
