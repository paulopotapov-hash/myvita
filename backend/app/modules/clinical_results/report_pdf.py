"""The clinic's result report as a PDF: an A4 sheet like a lab or imaging service issues.

A small, dependency-free PDF writer: the standard Helvetica fonts (WinAnsi encoding, so
Portuguese accents print), lines, filled boxes and JPEG images (embedded as they are,
DCTDecode). Enough for a report; not a general PDF library.
"""

import io
import unicodedata
from datetime import datetime

from PIL import Image

from app.modules.clinical_results.report import age_on, local
from app.modules.clinical_results.schemas import ClinicalResultCategory, ClinicalResultReport

PAGE_W, PAGE_H = 595.28, 841.89
LEFT, RIGHT = 48.0, 547.28
TOP, BOTTOM = 800.0, 96.0

INK = (0.059, 0.090, 0.165)  # slate-900
MUTED = (0.392, 0.455, 0.545)  # slate-500
LINE = (0.886, 0.910, 0.941)  # slate-200
SOFT = (0.945, 0.961, 0.976)  # slate-100
BRAND = (0.059, 0.463, 0.431)  # teal-700
ALERT = (0.745, 0.071, 0.235)  # rose-700

# Helvetica / Helvetica-Bold advance widths (1/1000 em) for ASCII 32-126, from the AFM files.
_REGULAR = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
_BOLD = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
    975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
    333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
    611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
]
_SPECIAL = {"–": 556, "—": 1000, "·": 278, "°": 400, "µ": 556, "«": 556, "»": 556, "€": 556, "º": 365, "ª": 370}
_REPLACE = {"≤": "<=", "≥": ">=", "→": "->", "←": "<-", " ": " ", " ": " "}


def _clean(text: str) -> str:
    return "".join(_REPLACE.get(char, char) for char in text)


def text_width(text: str, size: float, bold: bool = False) -> float:
    table = _BOLD if bold else _REGULAR
    total = 0
    for char in _clean(text):
        if char in _SPECIAL:
            total += _SPECIAL[char]
            continue
        base = unicodedata.normalize("NFD", char)[0]  # "ã" is as wide as "a"
        code = ord(base)
        total += table[code - 32] if 32 <= code <= 126 else 556
    return total * size / 1000


def wrap(text: str, size: float, width: float, bold: bool = False) -> list[str]:
    lines: list[str] = []
    for paragraph in text.splitlines() or [""]:
        line = ""
        for word in paragraph.split():
            candidate = f"{line} {word}".strip()
            if text_width(candidate, size, bold) <= width or not line:
                line = candidate
            else:
                lines.append(line)
                line = word
        lines.append(line)
    return lines


def _pdf_string(text: str) -> bytes:
    raw = _clean(text).encode("cp1252", errors="replace")
    return b"(" + raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)") + b")"


def _rgb(color: tuple[float, float, float]) -> str:
    return " ".join(f"{part:.3f}" for part in color)


class _Writer:
    """Pages of drawing operators, images, and the final file."""

    def __init__(self) -> None:
        self.pages: list[list[bytes]] = []
        self.images: list[tuple[bytes, int, int, str]] = []
        self.current = -1  # the page being drawn on

    def new_page(self) -> None:
        self.pages.append([])
        self.current = len(self.pages) - 1

    def _op(self, op: str | bytes) -> None:
        self.pages[self.current].append(op.encode("ascii") if isinstance(op, str) else op)

    def text(self, x: float, y: float, text: str, size: float = 9.5, bold: bool = False,
             color: tuple[float, float, float] = INK, align: str = "left") -> None:
        if align == "right":
            x -= text_width(text, size, bold)
        self._op(f"BT /{'F2' if bold else 'F1'} {size:.2f} Tf {_rgb(color)} rg {x:.2f} {y:.2f} Td ".encode() + _pdf_string(text) + b" Tj ET")

    def line(self, x1: float, y1: float, x2: float, y2: float, width: float = 0.6,
             color: tuple[float, float, float] = LINE) -> None:
        self._op(f"{_rgb(color)} RG {width:.2f} w {x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S")

    def box(self, x: float, y: float, w: float, h: float, color: tuple[float, float, float] = SOFT) -> None:
        self._op(f"{_rgb(color)} rg {x:.2f} {y:.2f} {w:.2f} {h:.2f} re f")

    def image(self, data: bytes, x: float, y: float, w: float, h: float) -> bool:
        """A JPEG, drawn as is. Returns False for anything it cannot embed."""
        try:
            with Image.open(io.BytesIO(data)) as picture:
                if picture.format != "JPEG" or picture.mode not in {"L", "RGB"}:
                    return False
                size, mode = picture.size, picture.mode
        except OSError:
            return False
        self.images.append((data, size[0], size[1], "DeviceGray" if mode == "L" else "DeviceRGB"))
        self._op(f"q {w:.2f} 0 0 {h:.2f} {x:.2f} {y:.2f} cm /Im{len(self.images)} Do Q")
        return True

    def render(self, title: str, created: datetime) -> bytes:
        objects: list[bytes] = []

        def add(body: bytes) -> int:
            objects.append(body)
            return len(objects)

        catalog = add(b"")  # filled in below
        pages_id = add(b"")
        regular = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
        bold = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
        image_ids = [
            add(
                f"<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /{space} "
                f"/BitsPerComponent 8 /Filter /DCTDecode /Length {len(data)} >>\nstream\n".encode()
                + data + b"\nendstream"
            )
            for data, w, h, space in self.images
        ]
        xobjects = " ".join(f"/Im{index} {object_id} 0 R" for index, object_id in enumerate(image_ids, start=1))
        resources = f"<< /Font << /F1 {regular} 0 R /F2 {bold} 0 R >> /XObject << {xobjects} >> >>"
        page_ids = []
        for operators in self.pages:
            stream = b"\n".join(operators)
            content = add(f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream")
            page_ids.append(add(
                f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}] "
                f"/Resources {resources} /Contents {content} 0 R >>".encode()
            ))
        objects[catalog - 1] = f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode()
        kids = " ".join(f"{page} 0 R" for page in page_ids)
        objects[pages_id - 1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode()
        info = add(
            b"<< /Title " + _pdf_string(title) + b" /Producer (myVita) /CreationDate (D:"
            + created.strftime("%Y%m%d%H%M%S").encode() + b") >>"
        )

        out = io.BytesIO()
        out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets = []
        for number, body in enumerate(objects, start=1):
            offsets.append(out.tell())
            out.write(f"{number} 0 obj\n".encode() + body + b"\nendobj\n")
        xref = out.tell()
        out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
        for offset in offsets:
            out.write(f"{offset:010d} 00000 n \n".encode())
        out.write(f"trailer\n<< /Size {len(objects) + 1} /Root {catalog} 0 R /Info {info} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
        return out.getvalue()


def _date(value) -> str:
    return value.strftime("%d/%m/%Y")


def _moment(value: datetime) -> str:
    return local(value).strftime("%d/%m/%Y, %H:%M")


class _Layout:
    def __init__(self, report: ClinicalResultReport) -> None:
        self.report = report
        self.pdf = _Writer()
        self.y = 0.0
        self.page()

    def page(self) -> None:
        self.pdf.new_page()
        report, pdf = self.report, self.pdf
        pdf.text(LEFT, TOP, report.clinic.name, size=15, bold=True)
        pdf.text(LEFT, TOP - 14, f"Serviço de {report.service}", size=9, color=MUTED)
        contacts = " · ".join(part for part in (
            report.clinic.address,
            f"Tel. {report.clinic.phone}" if report.clinic.phone else None,
            f"NIF {report.clinic.nif}" if report.clinic.nif else None,
        ) if part)
        if contacts:
            pdf.text(LEFT, TOP - 26, contacts, size=8, color=MUTED)
        pdf.text(RIGHT, TOP, report.title.upper(), size=10.5, bold=True, color=BRAND, align="right")
        pdf.text(RIGHT, TOP - 14, f"N.º {report.number}", size=9, align="right")
        pdf.text(RIGHT, TOP - 26, f"Emitido em {_moment(report.issued_at)}", size=8, color=MUTED, align="right")
        pdf.line(LEFT, TOP - 38, RIGHT, TOP - 38, width=1.4, color=BRAND)

        # Who and when.
        top = TOP - 50
        pdf.box(LEFT, top - 54, RIGHT - LEFT, 54)
        birth = report.patient.birth_date
        born = f"{_date(birth)} ({age_on(birth, report.clinical_date)} anos)" if birth else "—"
        day_label = "Data da colheita" if report.category == ClinicalResultCategory.LABORATORY else "Data do exame"
        cells = [
            (LEFT + 12, top - 16, "Utente", report.patient.name),
            (LEFT + 12, top - 40, "Data de nascimento", born),
            (LEFT + 262, top - 16, day_label, _date(report.clinical_date)),
            (LEFT + 262, top - 40, "Validado em", _moment(report.validated_at)),
        ]
        for x, y, label, value in cells:
            pdf.text(x, y + 9, label.upper(), size=6.5, bold=True, color=MUTED)
            pdf.text(x, y - 2, value, size=10, bold=True)
        self.y = top - 80

    def need(self, height: float) -> None:
        if self.y - height < BOTTOM:
            self.page()

    def heading(self, text: str) -> None:
        self.need(30)
        self.pdf.text(LEFT, self.y, text, size=11, bold=True)
        self.y -= 16

    def paragraph(self, text: str, size: float = 9.5, color=INK, indent: float = 0) -> None:
        for line in wrap(text, size, RIGHT - LEFT - indent):
            self.need(size + 4)
            self.pdf.text(LEFT + indent, self.y, line, size=size, color=color)
            self.y -= size + 4

    def laboratory(self) -> None:
        columns = [(LEFT + 8, "Análise"), (LEFT + 222, "Resultado"), (LEFT + 312, "Unidades"), (LEFT + 392, "Valores de referência")]

        def header() -> None:
            self.pdf.box(LEFT, self.y - 5, RIGHT - LEFT, 17)
            for x, label in columns:
                self.pdf.text(x, self.y, label.upper(), size=7, bold=True, color=MUTED)
            self.y -= 20

        self.heading("Resultados")
        header()
        flagged = False
        for row in self.report.rows:
            title_lines = wrap(row.title + (" (corrigido)" if row.corrects_previous else ""), 9.5, 205)
            height = 12 * len(title_lines) + 6
            if self.y - height < BOTTOM:
                self.page()
                self.heading("Resultados (continuação)")
                header()
            for index, line in enumerate(title_lines):
                self.pdf.text(columns[0][0], self.y - 12 * index, line)
            value = row.value or "Ver observações"
            if row.flag:
                flagged = True
                self.pdf.text(columns[1][0], self.y, value, bold=True, color=ALERT)
                self.pdf.text(columns[1][0] + text_width(value, 9.5, True) + 4, self.y,
                              "baixo" if row.flag == "low" else "alto", size=7, bold=True, color=ALERT)
            else:
                self.pdf.text(columns[1][0], self.y, value, bold=row.value is not None)
            self.pdf.text(columns[2][0], self.y, row.unit or "", color=MUTED)
            self.pdf.text(columns[3][0], self.y, row.reference_range or "—", color=MUTED)
            self.y -= height
            self.pdf.line(LEFT, self.y + 9, RIGHT, self.y + 9)
        if flagged:
            self.y -= 2
            self.paragraph("Valores a vermelho: fora do intervalo de referência do laboratório.", size=7.5, color=MUTED)
        notes = [row for row in self.report.rows if row.summary]
        if notes:
            self.y -= 8
            self.heading("Observações")
            for row in notes:
                self.paragraph(f"{row.title}: {row.summary}")
                self.y -= 2

    def descriptive(self, images: dict) -> None:
        for row in self.report.rows:
            self.need(60)
            self.pdf.text(LEFT, self.y, "EXAME", size=6.5, bold=True, color=MUTED)
            self.y -= 13
            self.pdf.text(LEFT, self.y, row.title + (" (corrigido)" if row.corrects_previous else ""), size=12, bold=True)
            self.y -= 22
            if row.value:
                self.paragraph(f"Resultado: {row.value}{f' {row.unit}' if row.unit else ''}"
                               f"{f' (referência: {row.reference_range})' if row.reference_range else ''}")
            if row.summary:
                self.heading("Relatório")
                self.paragraph(row.summary)
            data = images.get(row.result_id)
            if data:
                try:
                    with Image.open(io.BytesIO(data)) as picture:
                        width, height = picture.size
                except OSError:
                    width = height = 0
                if width and height:
                    scale = min(300 / width, 280 / height)
                    w, h = width * scale, height * scale
                    self.y -= 6
                    self.need(h + 24)
                    x = LEFT + (RIGHT - LEFT - w) / 2
                    self.pdf.box(x - 4, self.y - h - 4, w + 8, h + 8, color=(0.06, 0.06, 0.08))
                    if self.pdf.image(data, x, self.y - h, w, h):
                        self.y -= h + 18
                        self.pdf.text((LEFT + RIGHT) / 2 - text_width(f"Imagem: {row.title}", 7.5) / 2, self.y,
                                      f"Imagem: {row.title}", size=7.5, color=MUTED)
                        self.y -= 14
            self.y -= 12

    def finish(self) -> bytes:
        report, pdf = self.report, self.pdf
        total = len(pdf.pages)
        for number in range(1, total + 1):
            pdf.current = number - 1
            pdf.line(LEFT, 76, RIGHT, 76)
            pdf.text(LEFT, 64, f"Resultados validados por {report.validated_by} em {_moment(report.validated_at)}.", size=8)
            pdf.text(LEFT, 53, f"Documento emitido eletronicamente por {report.clinic.name} na plataforma myVita.", size=7.5, color=MUTED)
            pdf.text(RIGHT, 53, f"Página {number} de {total}", size=7.5, color=MUTED, align="right")
        return pdf.render(f"{report.title} N.º {report.number}", report.issued_at)


def render_report_pdf(report: ClinicalResultReport, images: dict) -> bytes:
    """images: result id -> JPEG bytes, for imaging results whose linked document is a picture."""
    layout = _Layout(report)
    if report.category == ClinicalResultCategory.LABORATORY and any(row.value for row in report.rows):
        layout.laboratory()
    else:
        layout.descriptive(images)
    return layout.finish()
