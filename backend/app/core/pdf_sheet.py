"""A formal one-page clinic document (A4): the clinic's header, the title and number, the
patient block, then headings, text, tables and the professional's signature.

Drawn with the result report's PDF writer (Helvetica, WinAnsi: Portuguese accents print).
Used for prescriptions and for the DEMO documents.
"""

from datetime import date, datetime

from app.modules.clinical_results.report_pdf import BRAND, INK, LEFT, LINE, MUTED, RIGHT, TOP, _Writer, wrap

ALERT = (0.745, 0.071, 0.235)  # rose-700


class Sheet:
    """One A4 page: clinic header, title, patient block, then content top to bottom."""

    def __init__(self, clinic: str, service: str, title: str, number: str, issued: date, contacts: str | None = None) -> None:
        self.pdf = _Writer()
        self.pdf.new_page()
        self.clinic = clinic
        self.title = title
        self.number = number
        self.issued = issued
        pdf = self.pdf
        pdf.box(LEFT, TOP - 4, 22, 22, color=BRAND)
        pdf.text(LEFT + 6.5, TOP + 2.5, "+", size=15, bold=True, color=(1, 1, 1))
        pdf.text(LEFT + 30, TOP + 4, clinic, size=15, bold=True)
        pdf.text(LEFT + 30, TOP - 9, service, size=9, color=MUTED)
        if contacts:
            pdf.text(LEFT + 30, TOP - 21, contacts, size=8, color=MUTED)
        pdf.text(RIGHT, TOP + 4, title.upper(), size=10.5, bold=True, color=BRAND, align="right")
        pdf.text(RIGHT, TOP - 9, f"N.º {number}", size=9, align="right")
        pdf.text(RIGHT, TOP - 21, f"Emitido em {issued:%d/%m/%Y}", size=8, color=MUTED, align="right")
        pdf.line(LEFT, TOP - 32, RIGHT, TOP - 32, width=1.4, color=BRAND)
        self.y = TOP - 44

    def patient(self, cells: list[tuple[str, str]]) -> None:
        """Label/value pairs in a grey box, two columns."""
        rows = (len(cells) + 1) // 2
        height = 24 * rows + 8
        self.pdf.box(LEFT, self.y - height, RIGHT - LEFT, height)
        for index, (label, value) in enumerate(cells):
            x = LEFT + 12 + (index % 2) * 250
            y = self.y - 14 - (index // 2) * 24
            self.pdf.text(x, y, label.upper(), size=6.5, bold=True, color=MUTED)
            self.pdf.text(x, y - 11, value, size=10, bold=True)
        self.y -= height + 24

    def heading(self, text: str) -> None:
        self.pdf.text(LEFT, self.y, text, size=11, bold=True)
        self.y -= 17

    def paragraph(self, text: str, size: float = 9.5, color=INK, bold: bool = False) -> None:
        for line in wrap(text, size, RIGHT - LEFT, bold):
            self.pdf.text(LEFT, self.y, line, size=size, color=color, bold=bold)
            self.y -= size + 4.5
        self.y -= 4

    def table(self, columns: list[tuple[float, str]], rows: list[list[str]], flags: dict[int, int] | None = None) -> None:
        """columns: (x offset from LEFT, header); flags: row index -> column drawn in red."""
        self.pdf.box(LEFT, self.y - 5, RIGHT - LEFT, 17)
        for x, label in columns:
            self.pdf.text(LEFT + x, self.y, label.upper(), size=7, bold=True, color=MUTED)
        self.y -= 21
        for index, row in enumerate(rows):
            for column, ((x, _), value) in enumerate(zip(columns, row, strict=True)):
                red = flags is not None and flags.get(index) == column
                self.pdf.text(LEFT + x, self.y, value, size=9.5, bold=column == 0 or red, color=ALERT if red else INK)
            self.pdf.line(LEFT, self.y - 7, RIGHT, self.y - 7, color=LINE)
            self.y -= 20
        self.y -= 6

    def fields(self, rows: list[tuple[str, str]], label_width: float = 150) -> None:
        """Label on the left, value on the right (wrapped), one ruled row each."""
        for label, value in rows:
            lines = wrap(value, 9.5, RIGHT - LEFT - label_width - 8)
            self.pdf.text(LEFT + 8, self.y, label, size=8.5, color=MUTED)
            for index, line in enumerate(lines):
                self.pdf.text(LEFT + label_width, self.y - 13 * index, line, size=9.5, bold=index == 0 and len(lines) == 1)
            self.y -= 13 * (len(lines) - 1)
            self.pdf.line(LEFT, self.y - 7, RIGHT, self.y - 7, color=LINE)
            self.y -= 20
        self.y -= 6

    def signature(self, who: str, lines: list[str], when: date, verb: str = "Validado") -> None:
        self.y -= 18
        x = RIGHT - 200
        self.pdf.line(x, self.y + 14, RIGHT, self.y + 14, color=LINE)
        self.pdf.text(x, self.y, who, size=10, bold=True)
        for index, line in enumerate([*lines, f"{verb} eletronicamente em {when:%d/%m/%Y}"], start=1):
            self.pdf.text(x, self.y - 11.5 * index, line, size=8.5 if index <= len(lines) else 8, color=MUTED)
        self.y -= 11.5 * (len(lines) + 1) + 8

    def bytes(self, notes: list[str] | None = None) -> bytes:
        pdf = self.pdf
        pdf.line(LEFT, 76, RIGHT, 76)
        pdf.text(LEFT, 62, f"Documento emitido eletronicamente por {self.clinic} na plataforma myVita.", size=7.5, color=MUTED)
        for index, note in enumerate(notes or []):
            pdf.text(LEFT, 51 - 11 * index, note, size=7.5, color=MUTED)
        pdf.text(RIGHT, 62, "Página 1 de 1", size=7.5, color=MUTED, align="right")
        return pdf.render(f"{self.title} N.º {self.number}", datetime.combine(self.issued, datetime.min.time()))
