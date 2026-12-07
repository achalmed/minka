"""La ficha de una actividad en PNG, en el servidor (2026-11-09: el aviso de la Agenda la lleva debajo en Telegram)."""
import pytest
from datetime import datetime, timezone

from minka import ficha_imagen as f

E = {"id": 7, "titulo": "REUNIÓN CON LA DREA", "tipo": "despacho", "inicio": datetime(2026, 11, 12, 15, 0, tzinfo=timezone.utc),
     "fin": datetime(2026, 11, 12, 16, 30, tzinfo=timezone.utc), "lugar": "Oficina 305", "modalidad": "presencial",
     "responsable": "Ana", "participantes": [{"nombre": "Juan"}], "estado": "confirmado"}


def test_renglones_en_orden_y_en_hora_local():
    # Solo la hora de inicio (2026-12-02), aunque el evento tenga fin.
    assert f.renglones(E, "America/Lima") == [("Hora", "10:00", True), ("Lugar", "Oficina 305", False),
                                              ("Responsable", "Ana", False), ("Participan", "Juan", False)]
    assert f.renglones({**E, "todo_el_dia": True}, "America/Lima")[0] == ("Hora", "Todo el día", True)


def test_lineas_corta_y_pone_elipsis():
    assert f.lineas(len, "uno dos tres cuatro", 8) == ["uno dos", "tres", "cuatro"]
    assert f.lineas(len, "uno dos tres cuatro", 8, 2) == ["uno dos", "tres…"]


def test_guardar_la_ficha_una_vez_por_contenido(tmp_path, monkeypatch):
    pytest.importorskip("PIL")   # sin Pillow (el .venv propio de Minka) no hay imagen; en Qillqa, sí
    monkeypatch.setenv("FICHAS_DIR", str(tmp_path))
    a = f.guardar_ficha(E)
    assert a and open(a, "rb").read(8) == b"\x89PNG\r\n\x1a\n"
    assert f.guardar_ficha(E) == a                                   # la misma ficha no se rehace
    assert f.guardar_ficha({**E, "lugar": "Auditorio"}) != a        # otra ficha, otro archivo


# --- la programación del día en una sola imagen (2026-11-14) ------------------------------------------------------------

DIA = {"fecha": "2026-11-13", "n": 3, "actividades": [
    {"hora": "10:00", "fin": "11:00", "titulo": "REUNIÓN TÉCNICA SOBRE EL PROYECTO", "lugar": "Ministerio de Ejemplo",
     "tipo": "externa"},
    {"hora": "14:00", "fin": "15:00", "titulo": "Reunión con la federación", "lugar": "Despacho", "tipo": "despacho"},
    {"hora": "Todo el día", "titulo": "Semana", "lugar": "", "tipo": "otro"},
    {"hora": "18:00", "titulo": "", "lugar": "sin título: no se dibuja"},
]}


def test_filas_de_la_programacion():
    filas = f.filas_programacion(DIA["actividades"])
    assert [x["hora"] for x in filas] == ["10:00", "14:00", "Todo el día"]
    assert filas[0]["titulo"] == "Reunión técnica sobre el proyecto" and filas[0]["nombre_tipo"] == "Reunión o evento externo"
    assert filas[2]["nombre_tipo"] == ""   # «otro» no se rotula
    # 2026-12-02: la imagen no lleva la hora de fin, ni siquiera cuando la actividad la trae.
    assert all("fin" not in x for x in filas)


def test_la_programacion_va_en_una_imagen_que_crece_con_las_actividades(tmp_path, monkeypatch):
    pytest.importorskip("PIL")
    import io

    from PIL import Image

    monkeypatch.setenv("FICHAS_DIR", str(tmp_path))
    ruta = f.guardar_programacion(DIA)
    assert ruta and ruta.endswith(".png") and "programacion-2026-11-13-" in ruta
    assert f.guardar_programacion(DIA) == ruta                       # la misma no se rehace
    corta = Image.open(io.BytesIO(f.programacion_png(DIA)))
    larga = Image.open(io.BytesIO(f.programacion_png({**DIA, "n": 12, "actividades": DIA["actividades"][:2] * 6})))
    assert corta.width == larga.width == f.ANCHO and larga.height > corta.height
    assert f.programacion_png({"fecha": "2026-11-13", "actividades": []}) is None
    assert f.programacion_png({"fecha": "", "actividades": DIA["actividades"]}) is None


def test_el_contrato_ofrece_la_imagen_de_la_programacion(tmp_path, monkeypatch):
    pytest.importorskip("PIL")
    import asyncio

    from minka import contrato

    monkeypatch.setenv("FICHAS_DIR", str(tmp_path))
    assert "ficha_programacion" in dir(contrato.AGENDA_V1)
    assert asyncio.run(contrato.AGENDA_V1.ficha_programacion(DIA)).endswith(".png")
    assert asyncio.run(contrato.AGENDA_V1.ficha_programacion({"fecha": "2026-11-13", "actividades": []})) is None
