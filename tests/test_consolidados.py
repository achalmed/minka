"""tests/test_consolidados.py — lo que Tareas y Agenda aporta al motor de consolidados de Qillqa (2026-11-12, auditoría de
integraciones de Qillqa, pendiente 11). Puro; datos inventados."""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from minka import consolidados as c
from minka import contrato

LIMA = ZoneInfo("America/Lima")
COMISIONES = ["Comisión de Educación, Cultura y Deporte", "Comisión de Justicia y Derechos Humanos",
              "Comisión de Economía, Banca, Finanzas e Inteligencia Financiera"]


def test_las_fuentes_estan_bien_declaradas_y_en_sus_contratos():
    for f in (c.FUENTE_TAREAS, c.FUENTE_AGENDA):
        assert not f.errores(), f.errores()
    assert [x["clave"] for x in asyncio.run(contrato.TAREAS_V1.fuentes())] == ["tareas"]
    assert [x["clave"] for x in asyncio.run(contrato.AGENDA_V1.fuentes())] == ["agenda"]
    assert {"fuentes", "consolidado"} <= set(dir(contrato.TAREAS_V1)) and {"fuentes", "consolidado"} <= set(dir(contrato.AGENDA_V1))


def test_la_comision_con_su_nombre_oficial():
    assert c.comision_oficial("5ta Sesión ordinaria de Comisión de Educación, cultura y deporte", "comision", COMISIONES) == COMISIONES[0]
    assert c.comision_oficial("Comisión de Justicia y DD. HH. — cuarta sesión", "comision", COMISIONES) == COMISIONES[1]
    assert c.comision_oficial("Reunión con la UGEL", "externa", COMISIONES) is None
    assert c.comision_oficial("Comisión de Transportes", "comision", COMISIONES) is None   # no está en el catálogo


def test_la_fila_de_una_tarea_y_de_un_evento():
    ahora = datetime(2026, 11, 12, 15, 0, tzinfo=LIMA)
    t = SimpleNamespace(id=3, titulo="Responder a la UGEL", estado="por_hacer", prioridad="alta", importante=True, responsable_id=2,
                        vence_en=datetime(2026, 11, 10, 17, 0, tzinfo=timezone.utc), con_hora=False, etiquetas=["educación"], origen="qillqa",
                        creado_en=datetime(2026, 11, 1, 12, 0, tzinfo=timezone.utc))
    f = c.fila_de_tarea(t, "Despacho", ["doc:12"], ahora, LIMA)
    assert f["vence"] == "2026-11-10" and f["vencida"] and f["estado"] == "Por hacer" and f["prioridad"] == "Alta"
    assert f["vinculos"] == ["doc:12"] and f["_enlace"] == "/tareas?abrir=3" and f["lista"] == "Despacho"
    e = SimpleNamespace(id=8, titulo="Sesión de la Comisión de Educación, Cultura y Deporte", tipo="comision", estado="confirmado",
                        inicio=datetime(2026, 11, 13, 14, 0, tzinfo=timezone.utc), todo_el_dia=False, lugar="", modalidad="virtual",
                        recurrencia=None, responsable_id=None, origen="qillqa")
    g = c.fila_de_evento(e, ["Ana Quispe"], [], COMISIONES, LIMA)
    assert g["inicio"] == "2026-11-13" and g["hora"] == "09:00" and g["comision"] == COMISIONES[0]
    assert g["lugar"] is None and g["modalidad"] == "Virtual" and g["n_participantes"] == 1 and g["vinculos"] is None


def test_al_mapa_solo_lo_que_vincula_algo():
    tareas = [SimpleNamespace(id=1, titulo="A", estado="por_hacer"), SimpleNamespace(id=2, titulo="B", estado="hecha")]
    eventos = [SimpleNamespace(id=5, titulo="Sesión", estado="confirmado")]
    m = c.para_el_mapa(tareas, eventos, [("tarea:2", "doc:12"), ("evento:5", "pl:3")])
    assert [t["id"] for t in m["tareas"]] == [2] and m["tareas"][0]["estado"] == "Hecha"
    assert [e["id"] for e in m["eventos"]] == [5] and len(m["vinculos"]) == 2
    assert "mapa" in dir(contrato.TAREAS_V1)


def test_lo_vinculado_a_algo_borrado_no_cuenta():
    """Los vínculos marcados `destino_eliminado` (el documento se borró) no van al Mapa ni a los consolidados (2026-11-12)."""
    filas = [("tarea:1", "doc:12", {}), ("tarea:1", "doc:13", {"destino_eliminado": {"etiqueta": "OF-13"}}), ("evento:5", "pl:3", None)]
    assert c.vigentes(filas) == [("tarea:1", "doc:12"), ("evento:5", "pl:3")]
    m = c.para_el_mapa([SimpleNamespace(id=1, titulo="A", estado="por_hacer")], [], c.vigentes(filas))
    assert m["vinculos"] == [{"origen": "tarea:1", "destino": "doc:12"}, {"origen": "evento:5", "destino": "pl:3"}]
