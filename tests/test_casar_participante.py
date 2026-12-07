"""tests/test_casar_participante.py — casar un participante pegado con el equipo o el Directorio: lo de siempre y, si
nadie casa así, el criterio común de la plataforma (`tiqsi.nombres_de_persona`, 2026-11-12, auditoría de integraciones de
Qillqa, pendiente 10). Datos inventados."""
import pytest

from minka.api_agenda import _casar_participante

EQUIPO = [{"id": 1, "nombre_completo": "Ana María Quispe Rojas", "usuario": "aquispe"},
          {"id": 2, "nombre_completo": "Luis Pérez Huamán", "usuario": "lperez"}]
PERSONAS = [{"id": 10, "nombre": "Jans Erik Cavero Cárdenas"}, {"id": 11, "nombre": "Rosa Mamani Flores"},
            {"id": 12, "nombre": "Rosa Mamani Quispe"}]


def test_lo_de_siempre_no_cambia():
    assert _casar_participante("Ana María Quispe Rojas", EQUIPO, PERSONAS)["usuario_id"] == 1
    assert _casar_participante("lperez", EQUIPO, PERSONAS)["usuario_id"] == 2
    assert _casar_participante("Jans Erik Cavero", EQUIPO, PERSONAS)["persona_id"] == 10     # contenido (10 letras o más)
    assert _casar_participante("Rosa Mamani", EQUIPO, PERSONAS) is None                      # dos: no se adivina
    assert _casar_participante("", EQUIPO, PERSONAS) is None


def test_el_criterio_comun_casa_lo_que_antes_quedaba_suelto():
    pytest.importorskip("tiqsi.nombres_de_persona")
    assert _casar_participante("Quispe Rojas, Ana María", EQUIPO, PERSONAS)["usuario_id"] == 1   # otro orden
    assert _casar_participante("Cavero Cárdenas Jans", EQUIPO, PERSONAS)["persona_id"] == 10      # otro orden, una de menos
    assert _casar_participante("Pedro Ramos", EQUIPO, PERSONAS) is None
