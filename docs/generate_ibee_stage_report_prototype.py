"""Generate a structured ENSIASD-compliant Word prototype for the I-BEE PFA report."""

from __future__ import annotations

from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "report_assets"
OUTPUT = ROOT / "Prototype_Rapport_PFA_IBEE.docx"

NAVY = "183153"
ORANGE = "E98717"
GREEN = "159957"
RED = "D65151"
MUTED = "607087"


def image_color(value: str) -> str:
    return value if value.startswith("#") else f"#{value}"


def font(size: int, bold: bool = False):
    path = "C:/Windows/Fonts/timesbd.ttf" if bold else "C:/Windows/Fonts/times.ttf"
    return ImageFont.truetype(path, size)


def draw_center(draw: ImageDraw.ImageDraw, text: str, y: int, fill: str, size: int, bold: bool = False) -> None:
    current = font(size, bold)
    box = draw.textbbox((0, 0), text, font=current)
    draw.text(((1600 - (box[2] - box[0])) / 2, y), text, font=current, fill=image_color(fill))


def rounded(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], text: str, color: str, detail: str) -> None:
    draw.rounded_rectangle(box, radius=24, fill="#FFFFFF", outline=image_color(color), width=4)
    title = font(25, True)
    info = font(19)
    title_box = draw.textbbox((0, 0), text, font=title)
    draw.text(((box[0] + box[2] - (title_box[2] - title_box[0])) / 2, box[1] + 38), text, font=title, fill=image_color(NAVY))
    detail_box = draw.textbbox((0, 0), detail, font=info)
    draw.text(((box[0] + box[2] - (detail_box[2] - detail_box[0])) / 2, box[1] + 100), detail, font=info, fill=image_color(MUTED))
    draw.ellipse((box[0] + 25, box[1] + 25, box[0] + 54, box[1] + 54), fill=image_color(color))


def arrow(draw: ImageDraw.ImageDraw, start: tuple[int, int], end: tuple[int, int], color: str = NAVY) -> None:
    draw.line((start, end), fill=image_color(color), width=5)
    x, y = end
    draw.polygon([(x, y), (x - 20, y - 11), (x - 20, y + 11)], fill=image_color(color))


def pipeline_diagram(path: Path) -> None:
    image = Image.new("RGB", (1600, 650), "#F8FAF7")
    draw = ImageDraw.Draw(image)
    draw_center(draw, "Pipeline de données IoT et projection du Twin opérationnel", 34, NAVY, 34, True)
    boxes = [
        (55, 210, 305, 390, "Sources IoT", ORANGE, "ChirpStack · MQTT · Simulateur"),
        (365, 210, 615, 390, "Contrat + Adapter", "4A7EE8", "RawIoTEnvelope → Command"),
        (675, 210, 925, 390, "Idempotence", "7864D8", "Identité et hash contrôlés"),
        (985, 210, 1235, 390, "Validation", GREEN, "Qualité · Physique · Temporelle"),
        (1295, 210, 1545, 390, "HiveTwin", "7864D8", "État fiable projeté"),
    ]
    for values in boxes:
        rounded(draw, values[:4], values[4], values[5], values[6])
    for index in range(4):
        arrow(draw, (boxes[index][2] + 12, 300), (boxes[index + 1][0] - 15, 300))
    draw.line((1110, 410, 1110, 510), fill=image_color(GREEN), width=4)
    arrow(draw, (1110, 510), (1510, 510), GREEN)
    draw.text((1140, 482), "ACCEPTED : mise à jour fiable du Twin", font=font(20, True), fill=image_color(GREEN))
    draw.line((1110, 425, 1110, 570), fill=image_color(ORANGE), width=3)
    arrow(draw, (1110, 570), (1440, 570), ORANGE)
    draw.text((1140, 545), "SUSPICIOUS : observation candidate", font=font(19, True), fill=image_color(ORANGE))
    image.save(path)


def validation_diagram(path: Path) -> None:
    image = Image.new("RGB", (1600, 610), "#F8FAF7")
    draw = ImageDraw.Draw(image)
    draw_center(draw, "Moteur de validation et politique de décision", 35, NAVY, 34, True)
    rounded(draw, (80, 230, 380, 405), "MeasurementCommand", "4A7EE8", "Commande canonique validable")
    rounded(draw, (510, 130, 810, 280), "Règles qualité", GREEN, "Complétude · fraîcheur · source")
    rounded(draw, (510, 340, 810, 490), "Règles physiques", GREEN, "Plages · unités · coordonnées")
    rounded(draw, (940, 230, 1210, 405), "DecisionPolicy", "7864D8", "Score, preuves et version")
    arrow(draw, (395, 315), (490, 205))
    arrow(draw, (395, 315), (490, 415))
    arrow(draw, (825, 205), (920, 300))
    arrow(draw, (825, 415), (920, 335))
    for y, label, color in [(155, "ACCEPTED", GREEN), (280, "SUSPICIOUS", ORANGE), (405, "REJECTED", RED)]:
        draw.rounded_rectangle((1300, y, 1530, y + 75), radius=16, fill="#FFFFFF", outline=image_color(color), width=4)
        draw.text((1332, y + 22), label, font=font(21, True), fill=image_color(color))
        arrow(draw, (1225, 317), (1280, y + 38), color)
    image.save(path)


def twin_diagram(path: Path) -> None:
    image = Image.new("RGB", (1600, 620), "#F8FAF7")
    draw = ImageDraw.Draw(image)
    draw_center(draw, "Cycle de vie du Digital Twin opérationnel", 35, NAVY, 34, True)
    rounded(draw, (80, 220, 355, 390), "Mesure ACCEPTED", GREEN, "Seule donnée fiable")
    rounded(draw, (465, 220, 740, 390), "TwinProjectionService", "4A7EE8", "Métriques et états")
    rounded(draw, (850, 125, 1135, 270), "HiveTwinMetric", "7864D8", "Dernières valeurs fiables")
    rounded(draw, (850, 350, 1135, 495), "TwinEvent", ORANGE, "Transition d'état auditée")
    rounded(draw, (1245, 220, 1520, 390), "Interface technicien", NAVY, "API, SSE et scène 3D")
    arrow(draw, (370, 305), (445, 305))
    arrow(draw, (755, 290), (830, 195))
    arrow(draw, (755, 330), (830, 425))
    arrow(draw, (1150, 195), (1225, 275))
    arrow(draw, (1150, 425), (1225, 335))
    image.save(path)


def set_run_font(run, size: int = 12, bold: bool = False, italic: bool = False, color: str | None = None) -> None:
    run.font.name = "Times New Roman"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    if color:
        run.font.color.rgb = RGBColor.from_string(color.lstrip("#"))


def add_field(paragraph, instruction: str) -> None:
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = instruction
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run = paragraph.add_run()
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(separate)
    run._r.append(end)


def add_page_number(section) -> None:
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    add_field(footer, "PAGE")


def restart_page_number(section) -> None:
    pg_num = OxmlElement("w:pgNumType")
    pg_num.set(qn("w:start"), "1")
    section._sectPr.append(pg_num)


def set_cell_text(cell, text: str, bold: bool = False) -> None:
    cell.text = ""
    paragraph = cell.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run(text)
    set_run_font(run, 10, bold=bold)


def shade_cell(cell, color: str) -> None:
    shading = OxmlElement("w:shd")
    shading.set(qn("w:fill"), color)
    cell._tc.get_or_add_tcPr().append(shading)


def add_caption(document: Document, label: str, text: str) -> None:
    paragraph = document.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run(f"{label} : {text}")
    set_run_font(run, 11, italic=True)
    paragraph.paragraph_format.space_before = Pt(6)
    paragraph.paragraph_format.space_after = Pt(6)


def add_body(document: Document, text: str) -> None:
    paragraph = document.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    paragraph.paragraph_format.first_line_indent = Cm(0.7)
    paragraph.paragraph_format.line_spacing = 1.5
    paragraph.add_run(text)


def add_chapter(document: Document, number: int, title: str) -> None:
    document.add_page_break()
    heading = document.add_paragraph(style="Heading 1")
    heading.add_run(f"CHAPITRE {number} : {title.upper()}")


def add_section_heading(document: Document, number: str, title: str, level: int = 2) -> None:
    heading = document.add_paragraph(style=f"Heading {level}")
    heading.add_run(f"{number}. {title}")


def build_document() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    pipeline = ASSETS / "pipeline_iot.png"
    validation = ASSETS / "validation_engine.png"
    twin = ASSETS / "operational_twin.png"
    pipeline_diagram(pipeline)
    validation_diagram(validation)
    twin_diagram(twin)

    document = Document()
    section = document.sections[0]
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.left_margin = Cm(2.5)
    section.right_margin = Cm(2.5)

    normal = document.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    normal.font.size = Pt(12)
    normal.paragraph_format.line_spacing = 1.5
    normal.paragraph_format.space_after = Pt(0)

    for style_name, size, alignment, after in [("Heading 1", 16, WD_ALIGN_PARAGRAPH.RIGHT, 54), ("Heading 2", 14, WD_ALIGN_PARAGRAPH.LEFT, 12), ("Heading 3", 12, WD_ALIGN_PARAGRAPH.LEFT, 6)]:
        style = document.styles[style_name]
        style.font.name = "Times New Roman"
        style._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
        style.font.size = Pt(size)
        style.font.bold = True
        style.paragraph_format.alignment = alignment
        style.paragraph_format.space_before = Pt(0 if style_name == "Heading 1" else 12)
        style.paragraph_format.space_after = Pt(after)

    for name in ["TOC Heading", "Caption"]:
        if name not in document.styles:
            document.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
        document.styles[name].font.name = "Times New Roman"
        document.styles[name].font.size = Pt(12)

    settings = document.settings.element
    update_fields = OxmlElement("w:updateFields")
    update_fields.set(qn("w:val"), "true")
    settings.append(update_fields)

    # Cover page
    for _ in range(4):
        document.add_paragraph()
    cover = document.add_paragraph()
    cover.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = cover.add_run("RAPPORT DE STAGE PFA")
    set_run_font(run, 19, bold=True, color=NAVY)
    document.add_paragraph()
    institution = document.add_paragraph()
    institution.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_run_font(institution.add_run("Filière : Ingénierie Logicielle\nENSIASD de Taroudant"), 14, bold=True)
    for _ in range(5):
        document.add_paragraph()
    subject = document.add_paragraph()
    subject.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_run_font(subject.add_run("Architecture logicielle et évolution d’une plateforme\nde ruche connectée intégrant IoT, cloud et intelligence artificielle"), 20, bold=True, color=NAVY)
    document.add_paragraph()
    cover_info = document.add_paragraph()
    cover_info.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_run_font(cover_info.add_run("Présenté par : Moutaoikil Mohamed\n\nEntreprise d’accueil : [à compléter]\nEncadrant organisme : [à compléter]\nEncadrant pédagogique : [à compléter]\n\nAnnée universitaire 2025 - 2026"), 13)

    # Front matter
    document.add_page_break()
    document.add_heading("DÉDICACES", level=1)
    add_body(document, "Je dédie ce travail à mes parents pour leur confiance et leur soutien constant, à ma famille, à mes enseignants et à toutes les personnes qui m’ont encouragé durant mon parcours. Je le dédie également à celles et ceux qui ont contribué, directement ou indirectement, à la réalisation de ce projet.")
    document.add_page_break()
    document.add_heading("REMERCIEMENTS", level=1)
    add_body(document, "Je remercie sincèrement mon encadrant au sein de l’organisme d’accueil pour son accompagnement, ses orientations et les moyens mis à disposition durant le stage. J’adresse aussi mes remerciements à l’équipe pédagogique de l’ENSIASD, aux membres du jury et à toutes les personnes ayant apporté un soutien technique ou moral à ce travail.")
    document.add_page_break()
    document.add_heading("RÉSUMÉ", level=1)
    add_body(document, "Ce rapport présente l’analyse et l’évolution d’une plateforme de ruche connectée nommée I-BEE. Le travail cible la fiabilisation du flux IoT, depuis la réception des données issues de ChirpStack, MQTT ou d’un simulateur jusqu’à leur exploitation par une représentation opérationnelle de la ruche. La solution proposée repose sur des adaptateurs de sources, une validation de contrat, un mécanisme d’idempotence, un moteur de validation qualité, physique et temporelle, ainsi qu’un Digital Twin opérationnel mis à jour uniquement par les observations acceptées. Une interface technicien rend le parcours de données, les décisions de validation, les candidates et l’état du Twin traçables. Les résultats mettent en évidence une architecture modulaire, testable et extensible, adaptée à l’évolution progressive de la plateforme.")
    keywords = document.add_paragraph()
    set_run_font(keywords.add_run("Mots-clés : IoT, LoRaWAN, ChirpStack, validation de données, idempotence, Digital Twin, architecture logicielle."), 11, italic=True)

    document.add_page_break()
    document.add_heading("TABLE DES MATIÈRES", level=1)
    toc = document.add_paragraph()
    add_field(toc, 'TOC \\o "1-3" \\h \\z \\u')
    document.add_page_break()
    document.add_heading("LISTE DES ABRÉVIATIONS", level=1)
    abbreviations = [("API", "Application Programming Interface"), ("DT", "Digital Twin"), ("IoT", "Internet of Things"), ("JSON", "JavaScript Object Notation"), ("MQTT", "Message Queuing Telemetry Transport"), ("SSE", "Server-Sent Events")]
    table = document.add_table(rows=1, cols=2)
    table.style = "Table Grid"
    for index, header in enumerate(["Abréviation", "Signification"]):
        set_cell_text(table.rows[0].cells[index], header, bold=True)
        shade_cell(table.rows[0].cells[index], "EAF1F8")
    for key, label in abbreviations:
        cells = table.add_row().cells
        set_cell_text(cells[0], key, bold=True)
        set_cell_text(cells[1], label)
    document.add_page_break()
    document.add_heading("LISTE DES FIGURES", level=1)
    list_figures = document.add_paragraph()
    add_field(list_figures, 'TOC \\h \\z \\c "Figure"')
    document.add_page_break()
    document.add_heading("LISTE DES TABLEAUX", level=1)
    list_tables = document.add_paragraph()
    add_field(list_tables, 'TOC \\h \\z \\c "Tableau"')

    # Main section starts page 1.
    main = document.add_section(WD_SECTION.NEW_PAGE)
    main.top_margin = main.bottom_margin = main.left_margin = main.right_margin = Cm(2.5)
    restart_page_number(main)
    add_page_number(main)

    document.add_heading("INTRODUCTION GÉNÉRALE", level=1)
    add_body(document, "La surveillance des ruches connectées mobilise des capteurs, des réseaux bas débit et des services logiciels capables de transformer des trames techniques hétérogènes en informations exploitables. Une donnée reçue ne doit cependant pas être considérée immédiatement comme fiable : elle peut être incomplète, dupliquée, incohérente ou reçue hors ordre.")
    add_body(document, "Le stage s’inscrit dans cette problématique. Son objectif est de faire évoluer la plateforme I-BEE vers une architecture plus modulaire et plus fiable, tout en améliorant la visibilité technique offerte aux utilisateurs. La contribution ne porte pas sur la fabrication des capteurs ni sur la couche embarquée ; elle se concentre sur le traitement logiciel depuis l’arrivée d’un message jusqu’à la mise à jour contrôlée de l’état numérique de la ruche.")
    add_body(document, "Le rapport est organisé en six chapitres. Il présente d’abord le cadre et le besoin, puis les exigences, l’architecture, la réalisation et la stratégie de validation. La dernière partie expose les résultats, les limites et les pistes d’évolution vers une visualisation 3D plus immersive et une exploitation cloud à plus grande échelle.")

    add_chapter(document, 1, "Cadre et contexte du stage")
    add_section_heading(document, "I", "Contexte général")
    add_body(document, "L’apiculture connectée vise à observer l’environnement d’une ruche et à soutenir la prise de décision par des données telles que la température, l’humidité, le poids, le niveau sonore ou l’état d’ouverture. Dans ce contexte, la plateforme I-BEE fédère les données remontées par les dispositifs IoT et les restitue sous une forme exploitable par les apiculteurs et les techniciens.")
    add_section_heading(document, "II", "Périmètre de la contribution")
    add_body(document, "Le périmètre du stage couvre l’architecture applicative et la qualité du traitement de données. Les équipements physiques, la passerelle LoRaWAN et la configuration primaire des services de collecte constituent des sources externes. La contribution commence lorsque l’application reçoit une trame exploitable depuis ChirpStack, MQTT ou un simulateur.")
    add_section_heading(document, "III", "Organisation du travail")
    add_body(document, "La démarche a combiné l’analyse du code existant, la définition d’un flux canonique, le développement incrémental des composants, l’écriture de tests unitaires et d’intégration, puis l’amélioration de l’interface technicien. Cette organisation limite les changements risqués et permet de démontrer chaque pilier de manière indépendante.")

    add_chapter(document, 2, "Présentation du projet et problématique")
    add_section_heading(document, "I", "Problématique")
    add_body(document, "La plateforme doit accepter des messages provenant de sources différentes tout en évitant qu’une trame invalide, dupliquée ou suspecte dégrade l’état affiché de la ruche. Sans contrat unifié, sans mécanisme d’idempotence et sans décision explicite, les mesures peuvent être stockées de façon incohérente et produire une représentation numérique peu fiable.")
    add_section_heading(document, "II", "Objectif principal")
    add_body(document, "L’objectif principal est de renforcer la modularité, la maintenabilité, l’évolutivité et la fiabilité de l’architecture logicielle d’I-BEE, en mettant en place un parcours de données auditable et une projection opérationnelle de l’état de chaque ruche.")
    add_section_heading(document, "III", "Objectifs spécifiques")
    for item in ["Normaliser plusieurs formats techniques vers une MeasurementCommand canonique.", "Détecter les doublons et les conflits avant toute écriture métier.", "Évaluer la qualité, la cohérence physique et la cohérence temporelle des mesures.", "Mettre à jour le Twin uniquement après une décision ACCEPTED.", "Fournir une interface technicien de traçabilité, de simulation et de supervision."]:
        add_body(document, item)

    add_chapter(document, 3, "Ingénierie des exigences et contraintes")
    add_section_heading(document, "I", "Besoins fonctionnels")
    requirements = [("RF1", "Accepter les sources ChirpStack, MQTT et simulation via une enveloppe normalisée."), ("RF2", "Transformer chaque trame valide en commande métier canonique."), ("RF3", "Distinguer un nouvel événement, un doublon et un conflit d’identité."), ("RF4", "Classer une mesure en ACCEPTED, SUSPICIOUS ou REJECTED avec preuve."), ("RF5", "Projeter les seules mesures ACCEPTED vers le Digital Twin.")]
    table = document.add_table(rows=1, cols=2)
    table.style = "Table Grid"
    for index, header in enumerate(["Référence", "Exigence"]):
        set_cell_text(table.rows[0].cells[index], header, bold=True)
        shade_cell(table.rows[0].cells[index], "EAF1F8")
    for code, description in requirements:
        cells = table.add_row().cells
        set_cell_text(cells[0], code, bold=True)
        set_cell_text(cells[1], description)
    add_caption(document, "Tableau III.1", "Synthèse des exigences fonctionnelles")
    add_section_heading(document, "II", "Besoins non fonctionnels")
    add_body(document, "Les composants doivent être découplés, testables, traçables et compatibles avec une évolution progressive. La décision de validation doit être explicable, le traitement doit rester atomique et le frontend ne doit pas représenter une mesure non fiable comme un état confirmé de la ruche.")
    add_section_heading(document, "III", "Contraintes")
    add_body(document, "Le projet est réalisé dans le cadre d’un stage PFA de deux mois. L’architecture retenue est donc un monolithe modulaire : elle évite le coût d’exploitation d’une multiplication prématurée des microservices, tout en conservant des frontières de modules prêtes à évoluer.")

    add_chapter(document, 4, "Architecture et conception")
    add_section_heading(document, "I", "Architecture de traitement des données")
    add_body(document, "Le flux démarre par une RawIoTEnvelope. Après validation du contrat de la source, un adaptateur sélectionné par registre produit une MeasurementCommand. La commande passe ensuite par l’idempotence, la résolution de la ruche et le moteur de validation. La persistance et la projection du Twin sont regroupées dans une transaction cohérente.")
    document.add_picture(str(pipeline), width=Cm(16))
    add_caption(document, "Figure IV.1", "Flux de données IoT vers le Twin opérationnel")
    add_section_heading(document, "II", "Moteur de validation")
    add_body(document, "Le moteur applique des règles déterministes de qualité, de plausibilité physique et de cohérence temporelle. Chaque règle produit un résultat explicite, puis une politique de décision agrège les preuves et le score. Les résultats suspects restent conservés comme observations candidates sans affecter le Twin fiable.")
    document.add_picture(str(validation), width=Cm(16))
    add_caption(document, "Figure IV.2", "Évaluation des règles et politique de décision")
    add_section_heading(document, "III", "Modèle du Digital Twin")
    add_body(document, "Le Digital Twin retenu est opérationnel et non géométrique. Il contient le cycle de vie, l’état de connectivité, l’état de santé et les dernières métriques fiables. La vue 3D du frontend constitue une projection immersive de ce modèle métier et ne porte aucune règle de décision.")
    document.add_picture(str(twin), width=Cm(16))
    add_caption(document, "Figure IV.3", "Cycle de mise à jour du Digital Twin opérationnel")

    add_chapter(document, 5, "Réalisation de la solution")
    add_section_heading(document, "I", "Implémentation backend")
    add_body(document, "Le backend FastAPI regroupe les adaptateurs, le registre de sources, le validateur de contrats, le service d’idempotence, le moteur de validation et les services de projection. PostgreSQL assure la persistance des mesures, traces de validation, candidates, quarantaines et entités du Twin. Les routes technicien exposent les traces et permettent une revue contrôlée des candidates.")
    add_section_heading(document, "II", "Interface technicien")
    add_body(document, "L’interface React fournit une carte de flux opérationnel, les décisions récentes, les candidates à traiter et les Twins disponibles. Une scène Three.js représente une ruche, des modules capteurs et un anneau de santé. Cette visualisation consomme l’API du Twin sans dupliquer la logique métier du backend.")
    add_section_heading(document, "III", "Conteneurisation et intégration continue")
    add_body(document, "Les dépendances frontend et backend sont décrites séparément. Un workflow GitHub Actions exécute les tests backend et la build frontend à chaque push et à chaque Pull Request. Cette automatisation introduit une première barrière de qualité avant l’intégration du code.")

    add_chapter(document, 6, "Validation, tests et résultats")
    add_section_heading(document, "I", "Stratégie de test")
    add_body(document, "La validation a été organisée autour de tests unitaires pour les adaptateurs, les contrats, l’idempotence, les règles et les politiques du Twin. Des tests d’intégration vérifient le parcours depuis l’enveloppe IoT jusqu’à la MeasurementCommand, puis l’écriture d’une mesure acceptée et la mise à jour du Twin.")
    add_section_heading(document, "II", "Scénarios représentatifs")
    scenarios = [("S1", "Trame ChirpStack valide", "MeasurementCommand puis ACCEPTED"), ("S2", "Événement déjà traité", "DUPLICATE sans mesure ni TwinEvent"), ("S3", "Valeur physiquement incohérente", "REJECTED et quarantaine"), ("S4", "Variation suspecte", "SUSPICIOUS et ObservationCandidate"), ("S5", "Candidate confirmée par technicien", "Mesure créée et Twin projeté")]
    table = document.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    for index, header in enumerate(["ID", "Scénario", "Résultat attendu"]):
        set_cell_text(table.rows[0].cells[index], header, bold=True)
        shade_cell(table.rows[0].cells[index], "EAF1F8")
    for row in scenarios:
        cells = table.add_row().cells
        for index, value in enumerate(row):
            set_cell_text(cells[index], value, bold=index == 0)
    add_caption(document, "Tableau VI.1", "Scénarios de validation de la chaîne IoT")
    add_section_heading(document, "III", "Limites et évaluation")
    add_body(document, "Le prototype apporte une traçabilité explicite et des règles déterministes. Les seuils et la politique peuvent toutefois être enrichis par des profils métier, une surveillance planifiée du silence capteur et une analyse statistique complémentaire. Les indicateurs de performance définitifs devront être mesurés sur un jeu de données réel et représentatif.")

    document.add_page_break()
    document.add_heading("CONCLUSION GÉNÉRALE", level=1)
    add_body(document, "Le travail réalisé a permis de proposer une évolution structurée de la plateforme I-BEE. La chaîne de traitement sépare les responsabilités de réception, adaptation, idempotence, validation, persistance et projection du Twin. Cette séparation garantit que la représentation opérationnelle de la ruche est construite à partir de données contrôlées et traçables.")
    add_body(document, "Les perspectives comprennent l’intégration de données terrain plus nombreuses, l’administration de règles versionnées, la mesure de performances sous charge, la supervision des capteurs silencieux et l’extension de la visualisation 3D. L’architecture modulaire retenue permet de faire évoluer ces axes sans remettre en cause le noyau de fiabilité déjà établi.")

    document.add_page_break()
    document.add_heading("RÉFÉRENCES BIBLIOGRAPHIQUES", level=1)
    references = [
        "[1] FastAPI. Documentation officielle. https://fastapi.tiangolo.com/. Consulté le 13/07/2026.",
        "[2] ChirpStack. Documentation officielle. https://www.chirpstack.io/docs/. Consulté le 13/07/2026.",
        "[3] MQTT Standard. OASIS MQTT Version 5.0. https://docs.oasis-open.org/mqtt/mqtt/v5.0/. Consulté le 13/07/2026.",
        "[4] PostgreSQL. Documentation officielle. https://www.postgresql.org/docs/. Consulté le 13/07/2026.",
        "[5] Three.js. Documentation officielle. https://threejs.org/docs/. Consulté le 13/07/2026.",
    ]
    for reference in references:
        paragraph = document.add_paragraph()
        paragraph.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        paragraph.add_run(reference)

    document.add_page_break()
    document.add_heading("ANNEXES", level=1)
    add_section_heading(document, "A", "Structure fonctionnelle du pipeline")
    add_body(document, "RawIoTEnvelope → SourceContractValidator → SourceAdapterRegistry → MeasurementCommand → IdempotencyService → ValidationEngine → PersistenceCoordinator → TwinProjectionService.")
    add_section_heading(document, "B", "Éléments à compléter avant dépôt final")
    for item in ["Nom de l’entreprise d’accueil et encadrants.", "Dates exactes du stage et de la soutenance.", "Captures finales de l’interface technicien et du Twin 3D.", "Résultats de tests obtenus sur une base de démonstration ou de production.", "Références bibliographiques effectivement consultées."]:
        add_body(document, item)

    document.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build_document()
