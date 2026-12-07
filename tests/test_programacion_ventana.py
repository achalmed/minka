"""La ventana de la programación del día (2026-11-10): la programación y los plazos se publican solos de las 7:00 a las
12:00 (hora del despacho; por entorno, MINKA_PROGRAMACION_DESDE y MINKA_PROGRAMACION_HASTA). Un reinicio por la tarde
no publica. Y `del_dia`, la programación como datos, que usan el aviso y el contrato. Sin base ni red."""
import asyncio
from datetime import date, datetime
from zoneinfo import ZoneInfo

from minka import config as cfg
from minka import eventos as salida
from minka import programacion
from minka.modelos import SalidaMinka

LIMA = ZoneInfo("America/Lima")


def a_las(hora: int, minuto: int = 0) -> datetime:
    return datetime(2026, 11, 10, hora, minuto, tzinfo=LIMA)


def test_solo_se_publica_dentro_de_la_ventana_de_la_manana():
    assert programacion.en_ventana(a_las(7)) and programacion.en_ventana(a_las(8, 30)) and programacion.en_ventana(a_las(11, 59))
    # Antes de las 7:00 espera; desde las 12:00 ya no (un reinicio por la tarde no vuelve a contar el día).
    for hora, minuto in ((0, 0), (6, 59), (12, 0), (15, 20), (23, 59)):
        assert not programacion.en_ventana(a_las(hora, minuto)), (hora, minuto)


def test_la_ventana_se_puede_mover():
    assert programacion.en_ventana(a_las(15), 6, 18) and not programacion.en_ventana(a_las(18), 6, 18)
    assert programacion.en_ventana(a_las(23, 59), 0, 24) and programacion.en_ventana(a_las(0), 0, 24)


def test_la_ventana_de_fabrica_y_la_del_entorno(monkeypatch):
    assert (programacion.HORA, programacion.HORA_HASTA) == (7, 12)
    monkeypatch.delenv("MINKA_PROGRAMACION_DESDE", raising=False)
    monkeypatch.delenv("MINKA_PROGRAMACION_HASTA", raising=False)
    de_fabrica = cfg.ConfigMinka(_env_file=None)
    assert (de_fabrica.minka_programacion_desde, de_fabrica.minka_programacion_hasta) == ("7", "12")
    monkeypatch.setenv("MINKA_PROGRAMACION_DESDE", "6")
    monkeypatch.setenv("MINKA_PROGRAMACION_HASTA", "14")
    del_entorno = cfg.ConfigMinka(_env_file=None)
    assert (del_entorno.minka_programacion_desde, del_entorno.minka_programacion_hasta) == ("6", "14")
    monkeypatch.setattr(cfg, "config", del_entorno)
    assert programacion.ventana() == (6, 14)


def test_una_ventana_mal_puesta_vuelve_a_la_de_fabrica(monkeypatch):
    monkeypatch.setattr(cfg.config, "minka_programacion_desde", 6)
    monkeypatch.setattr(cfg.config, "minka_programacion_hasta", 14)
    assert programacion.ventana() == (6, 14)
    for desde, hasta in ((14, 6), (9, 9), (-1, 12), (7, 25)):
        monkeypatch.setattr(cfg.config, "minka_programacion_desde", desde)
        monkeypatch.setattr(cfg.config, "minka_programacion_hasta", hasta)
        assert programacion.ventana() == (7, 12), (desde, hasta)


def test_una_hora_que_no_es_entera_no_tumba_minka_y_vuelve_a_la_de_fabrica(monkeypatch, caplog):
    # Una línea «MINKA_PROGRAMACION_DESDE=7:00» o vacía en el .env tumbaba la importación de minka.config (y con ella
    # minka.db, las Tareas y la Agenda): ahora se lee como texto y `ventana()` vuelve a la de 7 a 12, dejándolo anotado.
    for desde, hasta in (("7:00", "12"), ("", "12"), ("7", ""), ("siete", "doce"), ("", "")):
        monkeypatch.setenv("MINKA_PROGRAMACION_DESDE", desde)
        monkeypatch.setenv("MINKA_PROGRAMACION_HASTA", hasta)
        leida = cfg.ConfigMinka(_env_file=None)  # no lanza
        monkeypatch.setattr(cfg, "config", leida)
        caplog.clear()
        with caplog.at_level("WARNING", logger="qillqa.programacion"):
            assert programacion.ventana() == (7, 12), (desde, hasta)
        assert "no válida" in caplog.text, (desde, hasta)
    monkeypatch.setenv("MINKA_PROGRAMACION_DESDE", " 8 ")
    monkeypatch.setenv("MINKA_PROGRAMACION_HASTA", "13")
    monkeypatch.setattr(cfg, "config", cfg.ConfigMinka(_env_file=None))
    assert programacion.ventana() == (8, 13)


def test_minka_se_importa_con_la_ventana_mal_escrita_en_el_entorno():
    import os
    import subprocess
    import sys

    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    entorno = {**os.environ, "MINKA_PROGRAMACION_DESDE": "7:00", "MINKA_PROGRAMACION_HASTA": "", "PYTHONPATH": raiz}
    orden = "import minka.db, minka.programacion as p; print(p.ventana())"
    hecho = subprocess.run([sys.executable, "-c", orden], cwd=raiz, env=entorno, capture_output=True, text=True, timeout=60)
    assert hecho.returncode == 0, hecho.stderr
    assert hecho.stdout.strip().splitlines()[-1] == "(7, 12)"


# --- la programación del día como datos --------------------------------------------------------------------------------

OCURRENCIAS = [
    {"titulo": "Pleno", "inicio": "2026-11-12T09:00:00-05:00", "estado": "confirmado", "lugar": "Hemiciclo"},
    {"titulo": "Reunión con el gremio", "inicio": "2026-11-12T10:00:00-05:00", "estado": "propuesto"},
]


class Sesion:
    def __init__(self):
        self.agregados, self.commits = [], 0

    def add(self, obj):
        self.agregados.append(obj)

    async def commit(self):
        self.commits += 1


def _agenda_doble(monkeypatch, ocurrencias):
    from minka import api_agenda

    pedidos = []

    async def eventos_en(_sesion, ini, fin):
        pedidos.append((ini, fin))
        return []

    async def expandir(_sesion, _eventos, _ini, _fin):
        return list(ocurrencias), {}

    monkeypatch.setattr(api_agenda, "_eventos_en", eventos_en)
    monkeypatch.setattr(api_agenda, "_expandir", expandir)
    return pedidos


def test_la_programacion_del_dia_como_datos_no_emite_ni_escribe(monkeypatch):
    pedidos = _agenda_doble(monkeypatch, OCURRENCIAS)
    s = Sesion()
    datos = asyncio.run(programacion.del_dia(s, date(2026, 11, 12)))
    n, texto = programacion.resumen(OCURRENCIAS)
    assert datos == {"fecha": "2026-11-12", "n": 1, "resumen": texto, "actividades": programacion.actividades(OCURRENCIAS),
                     "ruta": "/agenda?vista=dia&fecha=2026-11-12"}
    assert n == 1 and [a["titulo"] for a in datos["actividades"]] == ["Pleno"]  # lo por confirmar no entra
    # evento_id y ocurrencia: la ficha en imagen del aviso, la de ese día; temas: la agenda de la sesión (2026-11-11);
    # fin y tipo: la imagen única de la programación (2026-11-14)
    assert set(datos["actividades"][0]) == {"hora", "titulo", "lugar", "tipo", "evento_id", "ocurrencia", "temas"}
    # El día entero del despacho, de medianoche a medianoche.
    assert pedidos == [(datetime(2026, 11, 12, tzinfo=LIMA), datetime(2026, 11, 13, tzinfo=LIMA))]
    assert s.agregados == [] and s.commits == 0


def test_un_dia_sin_actividades_da_cero_y_no_se_publica(monkeypatch):
    _agenda_doble(monkeypatch, [])

    async def nunca(*_a):
        return False

    monkeypatch.setattr(salida, "ya_emitido", nunca)
    s = Sesion()
    datos = asyncio.run(programacion.del_dia(s, date(2026, 11, 12)))
    assert datos["n"] == 0 and datos["actividades"] == []
    assert not asyncio.run(programacion.publicar_hoy(s, date(2026, 11, 12))) and s.agregados == [] and s.commits == 0


def test_el_aviso_publica_los_mismos_datos_una_vez_con_su_clave(monkeypatch):
    _agenda_doble(monkeypatch, OCURRENCIAS)
    emitidos = []

    async def ya_emitido(_sesion, nombre, clave):
        emitidos.append((nombre, clave))
        return False

    monkeypatch.setattr(salida, "ya_emitido", ya_emitido)
    s = Sesion()
    assert asyncio.run(programacion.publicar_hoy(s, date(2026, 11, 12)))
    (ev,) = [x for x in s.agregados if isinstance(x, SalidaMinka)]
    assert ev.tipo == "agenda.programacion_diaria" and ev.datos["clave"] == "agenda:2026-11-12:programacion_diaria"
    assert ev.datos["datos"] == asyncio.run(programacion.del_dia(s, date(2026, 11, 12)))
    assert emitidos == [("agenda.programacion_diaria", "agenda:2026-11-12:programacion_diaria")] and s.commits == 1

    async def siempre(*_a):
        return True

    monkeypatch.setattr(salida, "ya_emitido", siempre)
    s = Sesion()
    assert not asyncio.run(programacion.publicar_hoy(s, date(2026, 11, 12))) and s.agregados == []


# --- la ventana que se fija desde el centro de control del bot de Qillqa (2026-11-14) ---------------------------------


def test_la_ventana_guardada_se_valida():
    assert programacion.ventana_de({"desde": 6, "hasta": 10}) == (6, 10)
    assert programacion.ventana_de({"desde": " 8 ", "hasta": "13"}) == (8, 13)
    for malo in ({}, None, {"desde": 10, "hasta": 9}, {"desde": -1, "hasta": 5}, {"desde": "7:00", "hasta": 12}, {"desde": 7, "hasta": 25}):
        assert programacion.ventana_de(malo) is None


def test_sin_base_rige_la_del_entorno(monkeypatch):
    import asyncio

    from minka import db

    class _Rota:
        async def __aenter__(self):
            raise OSError("sin base")

        async def __aexit__(self, *a):
            return False

    monkeypatch.setattr(db, "SesionMinka", lambda: _Rota())
    assert asyncio.run(programacion.ventana_vigente()) == (programacion.ventana(), "entorno")


def test_la_ventana_mala_no_se_guarda():
    import asyncio

    import pytest

    with pytest.raises(ValueError):
        asyncio.run(programacion.fijar_ventana(12, 7))


def test_el_contrato_ofrece_la_ventana():
    from minka import contrato

    assert contrato.AGENDA_V1.ventana_programacion is contrato.ventana_programacion
    assert contrato.AGENDA_V1.fijar_ventana_programacion is contrato.fijar_ventana_programacion
