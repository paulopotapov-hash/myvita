"""The DEMO documents are drawn as real PDFs (one A4 page each) with the patient's data."""

from datetime import date

import pytest

from dev_only.documents import DOCUMENTS


@pytest.mark.parametrize("filename", sorted(DOCUMENTS))
def test_each_demo_document_is_a_one_page_pdf_for_the_patient(filename):
    data = DOCUMENTS[filename]("Clínica DEMO myVita", "Ana Ferreira", date(1991, 4, 12))
    assert data.startswith(b"%PDF-1.4") and data.rstrip().endswith(b"%%EOF")
    assert b"/Count 1" in data
    assert b"(Ana Ferreira)" in data and b"12/04/1991 \\(35 anos\\)" in data
    assert "Clínica DEMO myVita".encode("cp1252") in data
    assert "Dados fictícios de demonstração.".encode("cp1252") in data


def test_the_blood_test_matches_the_demo_results():
    data = DOCUMENTS["analises-novembro-2026.pdf"]("Clínica", "Ana Ferreira", None)
    for value in (b"(Vitamina D \\(25-OH\\))", b"(24  baixo)", b"(Glicemia em jejum)", b"(88)"):
        assert value in data
