"""Presentable PDFs for Ana's DEMO documents (vaccination record, thyroid ultrasound, blood tests).

The DEMO documents were placeholders (a few lines of plain text). This step draws them as
a clinic issues them, with the result report's PDF writer: header, patient block, table
or report text, signature. The values match Ana's DEMO results. It rewrites the stored
file of each document (found by its filename): a new stored object, then the old one is
removed once the database points at the new one. Run it as often as you like.

DEMO only: refuses unless LOCAL_DEMO_MODE and the database is the DEMO fixture.

    python -m dev_only.documents
"""

import io
from collections.abc import Callable
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import Clinic, Document, Patient, User
from app.modules.clinical_results.report_pdf import (
    BRAND,
    INK,
    LEFT,
    LINE,
    MUTED,
    RIGHT,
    SOFT,
    TOP,
    _Writer,
    wrap,
)
from app.modules.documents.storage import LocalDocumentStorage
from dev_only.fixture import is_demo_fixture

ALERT = (0.745, 0.071, 0.235)
ANA = "ana.ferreira@demo.example.com"


class Sheet:
    """One A4 page: clinic header, title, patient block, then content top to bottom."""

    def __init__(self, clinic: str, service: str, title: str, number: str, issued: date) -> None:
        self.pdf = _Writer()
        self.pdf.new_page()
        self.title = title
        self.issued = issued
        pdf = self.pdf
        pdf.box(LEFT, TOP - 4, 22, 22, color=BRAND)
        pdf.text(LEFT + 6.5, TOP + 2.5, "+", size=15, bold=True, color=(1, 1, 1))
        pdf.text(LEFT + 30, TOP + 4, clinic, size=15, bold=True)
        pdf.text(LEFT + 30, TOP - 9, service, size=9, color=MUTED)
        pdf.text(RIGHT, TOP + 4, title.upper(), size=10.5, bold=True, color=BRAND, align="right")
        pdf.text(RIGHT, TOP - 9, f"N.º {number}", size=9, align="right")
        pdf.text(RIGHT, TOP - 21, f"Emitido em {issued:%d/%m/%Y}", size=8, color=MUTED, align="right")
        pdf.line(LEFT, TOP - 32, RIGHT, TOP - 32, width=1.4, color=BRAND)
        self.y = TOP - 44

    def patient(self, cells: list[tuple[str, str]]) -> None:
        """Up to four label/value pairs in a grey box, two columns."""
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

    def paragraph(self, text: str, size: float = 9.5, color=INK) -> None:
        for line in wrap(text, size, RIGHT - LEFT):
            self.pdf.text(LEFT, self.y, line, size=size, color=color)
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

    def signature(self, who: str, role: str, when: date) -> None:
        self.y -= 18
        x = RIGHT - 200
        self.pdf.text(x, self.y, who, size=10, bold=True)
        self.pdf.text(x, self.y - 12, role, size=8.5, color=MUTED)
        self.pdf.text(x, self.y - 23, f"Validado eletronicamente em {when:%d/%m/%Y}", size=8, color=MUTED)

    def bytes(self, clinic: str) -> bytes:
        pdf = self.pdf
        pdf.line(LEFT, 76, RIGHT, 76)
        pdf.text(LEFT, 62, f"Documento emitido eletronicamente por {clinic} na plataforma myVita.", size=7.5, color=MUTED)
        pdf.text(LEFT, 51, "Dados fictícios de demonstração.", size=7.5, color=MUTED)
        pdf.text(RIGHT, 62, "Página 1 de 1", size=7.5, color=MUTED, align="right")
        return pdf.render(self.title, datetime.combine(self.issued, datetime.min.time()))


def _who(name: str, birth: date | None, extra: list[tuple[str, str]]) -> list[tuple[str, str]]:
    today = date(2026, 12, 1)
    age = today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day)) if birth else None
    born = f"{birth:%d/%m/%Y} ({age} anos)" if birth else "—"
    return [("Utente", name), extra[0], ("Data de nascimento", born), *extra[1:]]


def vaccines(clinic: str, name: str, birth: date | None) -> bytes:
    sheet = Sheet(clinic, "Medicina Geral e Familiar", "Boletim de vacinas", "VAC-2026-0412", date(2026, 12, 1))
    sheet.patient(_who(name, birth, [("Médico de família", "Dr. Miguel Santos"), ("Atualizado em", "01/12/2026")]))
    sheet.heading("Vacinas administradas")
    sheet.table(
        [(8, "Vacina"), (196, "Dose"), (276, "Data"), (346, "Lote"), (416, "Administrada por")],
        [
            ["Gripe sazonal 2025/26", "Anual", "20/10/2025", "FLU25-0931", "Enf. Sara Lima"],
            ["COVID-19 (reforço)", "Reforço", "05/11/2024", "CV24-1187", "Enf. Sara Lima"],
            ["Gripe sazonal 2024/25", "Anual", "14/10/2024", "FLU24-0712", "Enf. Sara Lima"],
            ["Tétano e difteria (Td)", "Reforço", "12/03/2021", "TD21-0458", "Enf. Rui Costa"],
            ["Hepatite B", "3.ª dose", "02/09/2009", "HB09-2210", "Centro de Saúde"],
            ["VASPR (sarampo, papeira, rubéola)", "2.ª dose", "15/05/1996", "—", "Centro de Saúde"],
        ],
    )
    sheet.heading("Próximas vacinas recomendadas")
    sheet.paragraph("Gripe sazonal 2026/27: a partir de outubro de 2026. Tétano e difteria (Td): reforço em 2031.")
    sheet.signature("Dr. Miguel Santos", "Medicina Geral e Familiar", date(2026, 12, 1))
    return sheet.bytes(clinic)


def thyroid(clinic: str, name: str, birth: date | None) -> bytes:
    sheet = Sheet(clinic, "Imagiologia", "Relatório de ecografia", "ECO-2026-0618", date(2026, 6, 18))
    sheet.patient(_who(name, birth, [("Data do exame", "18/06/2026"), ("Pedido por", "Dr. Miguel Santos")]))
    sheet.heading("Ecografia da tiroide")
    sheet.paragraph("Indicação clínica: tiroidite de Hashimoto conhecida; controlo anual.", color=MUTED)
    sheet.heading("Técnica")
    sheet.paragraph("Ecografia cervical com sonda linear de alta frequência (12 MHz), em modo B e Doppler a cores.")
    sheet.heading("Descrição")
    sheet.table(
        [(8, "Estrutura"), (180, "Dimensões"), (296, "Observações")],
        [
            ["Lobo direito", "45 x 15 x 14 mm", "Ecoestrutura ligeiramente heterogénea"],
            ["Lobo esquerdo", "43 x 14 x 13 mm", "Ecoestrutura ligeiramente heterogénea"],
            ["Istmo", "3 mm", "Sem alterações"],
            ["Nódulos", "—", "Não se identificam"],
            ["Gânglios cervicais", "—", "Sem adenopatias suspeitas"],
        ],
    )
    sheet.paragraph(
        "Tiroide de dimensões normais, com vascularização discretamente aumentada ao Doppler, "
        "sem formações nodulares. Glândulas paratiroides não visualizadas."
    )
    sheet.heading("Conclusão")
    sheet.paragraph("Tiroide de dimensões normais, ecoestrutura ligeiramente heterogénea, compatível com tiroidite. Sem nódulos.")
    sheet.signature("Dra. Marta Lopes", "Imagiologia", date(2026, 6, 18))
    return sheet.bytes(clinic)


def blood(clinic: str, name: str, birth: date | None) -> bytes:
    sheet = Sheet(clinic, "Patologia Clínica", "Boletim de análises clínicas", "LAB-2026-1103", date(2026, 11, 4))
    sheet.patient(_who(name, birth, [("Data da colheita", "03/11/2026, 08:15"), ("Pedido por", "Dr. Miguel Santos")]))
    sheet.heading("Resultados")
    rows = [
        ["Hemoglobina", "13,2", "g/dL", "12,0 – 15,5"],
        ["Ferritina", "48", "ng/mL", "15 – 150"],
        ["Glicemia em jejum", "88", "mg/dL", "70 – 100"],
        ["Colesterol total", "182", "mg/dL", "< 190"],
        ["TSH", "2,1", "mUI/L", "0,4 – 4,0"],
        ["T4 livre", "1,2", "ng/dL", "0,9 – 1,7"],
        ["Vitamina D (25-OH)", "24  baixo", "ng/mL", "30 – 100"],
    ]
    sheet.table([(8, "Análise"), (222, "Resultado"), (312, "Unidades"), (392, "Valores de referência")], rows, flags={6: 1})
    sheet.paragraph("Valores a vermelho: fora do intervalo de referência do laboratório.", size=7.5, color=MUTED)
    sheet.heading("Observações")
    sheet.paragraph("Vitamina D abaixo do intervalo de referência: considerar suplementação e repetir em 3 meses. "
                    "Função tiroideia controlada com a dose atual de levotiroxina.")
    sheet.signature("Dr. Miguel Santos", "Medicina Geral e Familiar", date(2026, 11, 4))
    return sheet.bytes(clinic)


DOCUMENTS: dict[str, Callable[[str, str, date | None], bytes]] = {
    "boletim-vacinas.pdf": vaccines,
    "ecografia-tiroide-2026.pdf": thyroid,
    "analises-novembro-2026.pdf": blood,
}


def refresh(db: Session, storage: LocalDocumentStorage, new_keys: list[str]) -> tuple[list[str], list[str]]:
    """Redraws Ana's DEMO PDFs. Returns the filenames rewritten and the old keys to remove
    after the commit; every new key goes into `new_keys` (to remove if the commit fails)."""
    clinic = db.scalars(select(Clinic)).one()
    ana_user = db.scalars(select(User).where(User.email == ANA)).one()
    ana = db.scalars(select(Patient).where(Patient.user_id == ana_user.id)).one()
    done, old_keys = [], []
    for filename, draw in DOCUMENTS.items():
        document = db.scalars(
            select(Document).where(Document.patient_id == ana.id, Document.original_filename == filename)
        ).first()
        if document is None:
            continue
        data = draw(clinic.name, ana_user.full_name, ana.birth_date)
        key = storage.new_key()
        storage.save(key, io.BytesIO(data))
        new_keys.append(key)
        old_keys.append(document.storage_key)
        document.storage_key = key
        document.file_size = len(data)
        done.append(filename)
    return done, old_keys


def main() -> None:
    if not settings.LOCAL_DEMO_MODE:
        raise RuntimeError("LOCAL_DEMO_MODE is required to change demo documents.")
    storage = LocalDocumentStorage(settings.DOCUMENT_STORAGE_DIR)
    new_keys: list[str] = []
    with SessionLocal() as db:
        if not is_demo_fixture(set(db.scalars(select(User.email)).all())):
            raise RuntimeError("Demo database differs from the demo fixture; refusing to change it.")
        try:
            done, old_keys = refresh(db, storage, new_keys)
            db.commit()
        except Exception:
            db.rollback()
            for key in new_keys:
                storage.delete(key)
            raise
    for key in old_keys:
        storage.delete(key)
    print(f"Documentos DEMO redesenhados: {', '.join(done) or 'nenhum encontrado'}.")


if __name__ == "__main__":
    main()
