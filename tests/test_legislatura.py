"""La legislatura y el receso (2026-12-21): las fechas del Reglamento para cualquier año, la ampliación publicada, lo puesto a
mano y qué series se omiten. Puras, salvo el recordatorio, que usa una sesión de juguete."""
import asyncio
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from minka import agenda_reglas as ar
from minka import legislatura as leg
from minka import tareas as svc
from minka import tareas_reglas as reglas

MARTES = {"frecuencia": "semanal", "intervalo": 1, "dias": [1], "hasta": None}


def dia(t: str) -> date:
    return date.fromisoformat(t)


def lista(desde="2026-12-01", hasta="2027-03-31", ajuste=None):
    return leg.periodos(dia(desde), dia(hasta), ajuste)


def reglas_de(**k) -> leg.Reglas:
    return leg.Reglas(periodos=lista(), **k)


def omite(r: leg.Reglas, fecha: str, tipo="comision", titulo="Sesión ordinaria de la Comisión de Justicia", serie=MARTES, id=70):
    return r.de(id, tipo, serie, fecha, titulo)


def test_las_fechas_salen_del_reglamento_para_cualquier_anio():
    p = leg.de_fabrica("2028-2029-1")
    assert (p.desde, p.hasta, p.ampliada_hasta) == (dia("2028-07-27"), dia("2028-12-15"), None)
    q = leg.de_fabrica("2028-2029-2")
    assert (q.desde, q.hasta) == (dia("2029-03-01"), dia("2029-06-15"))
    for mala in ("", "2028-2030-1", "2028-2029-3", "x"):
        with pytest.raises(ValueError):
            leg.de_fabrica(mala)


def test_las_comisiones_se_omiten_hasta_marzo_y_vuelven_solas():
    r = reglas_de()
    assert not omite(r, "2026-12-15").omitir                      # el último día de la legislatura
    for f in ("2026-12-22", "2026-12-29", "2027-01-05", "2027-02-23", "2027-02-28"):
        o = omite(r, f)
        assert (o.motivo, o.omitir) == ("receso", True), f
        assert o.rotulo == "Receso parlamentario hasta el 28 de febrero"
    assert omite(r, "2027-03-01") == leg.Omision() and omite(r, "2027-03-02") == leg.Omision()
    # El segundo receso del periodo anual, hasta el 26 de julio.
    r2 = leg.Reglas(periodos=lista("2027-06-01", "2027-07-31"))
    assert omite(r2, "2027-06-22").rotulo == "Receso parlamentario hasta el 26 de julio"
    assert not omite(r2, "2027-07-27").omitir


def test_la_ampliacion_es_del_pleno_y_no_de_las_comisiones():
    r = reglas_de()
    assert omite(r, "2026-12-16").rotulo == "Legislatura ampliada solo para el Pleno"
    assert not omite(r, "2026-12-21", "pleno", "Pleno de la Cámara de Diputados").omitir
    assert omite(r, "2026-12-22", "pleno", "Pleno de la Cámara de Diputados").omitir
    con_comisiones = leg.limpiar_ajuste({"periodos": {"2026-2027-1": {
        "desde": "2026-07-27", "hasta": "2026-12-15", "ampliada_hasta": "2027-01-31", "comisiones": True}}})
    r = leg.Reglas(periodos=lista(ajuste=con_comisiones))
    assert not omite(r, "2027-01-26").omitir and omite(r, "2027-02-02").omitir


def test_lo_que_no_se_detiene_en_el_receso():
    r = reglas_de()
    f = "2027-01-12"
    assert not omite(r, f, titulo="Sesión de la Comisión Permanente").omitir
    assert not omite(r, f, titulo="Comisión Investigadora de los sucesos de Ayacucho").omitir
    assert not omite(r, f, titulo="Comisión especial de investigación").omitir
    assert not omite(r, f, serie=None).omitir                     # una extraordinaria, suelta
    assert not omite(r, f, "medio", "Programa radial").omitir
    assert not omite(r, f, "externa", "Sesión ordinaria del Consejo Regional").omitir
    # Una comisión cargada con otro tipo sí se reconoce, como en la Semana.
    assert omite(r, f, "otro", "Sesión ordinaria de la Comisión de Trabajo").omitir


def test_reactivar_una_fecha_y_apagar_la_regla():
    r = reglas_de(ajuste_sr=ar.ajuste_sr({"reactivadas": ["70:2027-01-12"]}))
    assert omite(r, "2027-01-12") == leg.Omision("receso", "Receso parlamentario hasta el 28 de febrero", False)
    assert omite(r, "2027-01-19").omitir and omite(r, "2027-01-12", id=75).omitir
    apagada = reglas_de(omitir_en_receso=False)
    assert omite(apagada, "2027-01-12").omitir is False and omite(apagada, "2027-01-12").motivo == "receso"


def test_la_semana_y_el_receso_a_la_vez():
    dias = {"2026-12-16": "Semana de representación SR-03"}
    assert omite(reglas_de(dias_sr=dias), "2026-12-16").motivo == "semana"
    # Apagada la regla de la Semana, el receso todavía la omite.
    o = omite(reglas_de(dias_sr=dias, ajuste_sr=ar.ajuste_sr({"omitir": False})), "2026-12-16")
    assert (o.motivo, o.omitir) == ("receso", True)
    # Reactivada, ninguna de las dos.
    assert not omite(reglas_de(dias_sr=dias, ajuste_sr=ar.ajuste_sr({"reactivadas": ["70:2026-12-16"]})), "2026-12-16").omitir


def test_lo_puesto_a_mano_se_valida():
    bueno = {"desde": "2027-02-15", "hasta": "2027-06-15"}
    assert leg.con_ajuste("2026-2027-2", bueno).ajustado
    for malo in ({}, {"desde": "x", "hasta": "2027-06-15"}, {"desde": "2027-06-15", "hasta": "2027-03-01"},
                 {**bueno, "ampliada_hasta": "2027-06-10"}):
        with pytest.raises(ValueError):
            leg.con_ajuste("2026-2027-2", malo)
    # Guardado roto: rige el Reglamento. Y dos legislaturas no comparten días.
    assert leg.limpiar_ajuste({"omitir": False, "periodos": {"2026-2027-2": {"desde": "x"}}}) == {"omitir": False, "periodos": {}}
    assert leg.limpiar_ajuste(None) == {"omitir": True, "periodos": {}}
    p = leg.con_ajuste("2026-2027-1", {"desde": "2026-07-27", "hasta": "2026-12-15", "ampliada_hasta": "2027-03-05"})
    assert leg.se_solapa(p, lista()).clave == "2026-2027-2"
    assert leg.se_solapa(leg.de_fabrica("2026-2027-1"), lista()) is None


def test_ida_y_vuelta_del_ajuste():
    p = leg.con_ajuste("2026-2027-2", {"desde": "2027-02-15", "hasta": "2027-06-15", "nota": " Adelantada "})
    assert leg.limpiar_ajuste({"periodos": {p.clave: p.datos()}})["periodos"] == {p.clave: p}


def test_el_estado_de_hoy():
    assert leg.estado(dia("2026-12-10"), lista())["texto"] == "Primera legislatura 2026-2027, hasta el 21 de diciembre"
    assert leg.estado(dia("2026-12-21"), lista()) == {
        "fase": "ampliacion", "texto": "Primera legislatura 2026-2027, ampliada hasta el 21 de diciembre, solo para el Pleno",
        "hasta": "2026-12-21"}
    e = leg.estado(dia("2026-12-22"), lista())
    assert e["fase"] == "receso" and e["hasta"] == "2027-02-28" and "Comisión Permanente" in e["texto"]


def test_los_hitos_del_calendario():
    h = [(x["fecha"], x["nombre"]) for x in leg.hitos(dia("2026-12-01"), dia("2027-03-31"), lista())]
    assert h == [("2026-12-16", "Legislatura ampliada (solo el Pleno)"), ("2026-12-21", "Fin de la primera legislatura"),
                 ("2026-12-22", "Inicio del receso parlamentario"), ("2027-03-01", "Inicio de la segunda legislatura")]
    assert {x["tipo"] for x in leg.hitos(dia("2026-12-01"), dia("2027-03-31"), lista())} == {"civica"}


def test_en_el_receso_no_sale_el_recordatorio(monkeypatch):
    """Antes la omisión solo la veía el calendario: el recordatorio de la sesión omitida salía al chat."""
    from minka import api_agenda

    async def sin_semana(*_a):   # la sesión de juguete no filtra por tipo
        return {}

    monkeypatch.setattr(api_agenda, "_dias_sr", sin_semana)
    monkeypatch.setattr(svc.config, "zona_horaria", "America/Lima")
    e = SimpleNamespace(
        id=70, titulo="Sesión ordinaria de la Comisión de Justicia", descripcion="", tipo="comision", estado="confirmado",
        inicio=datetime(2026, 10, 20, 20, 0, tzinfo=timezone.utc), fin=None, todo_el_dia=False, lugar="", recurrencia=MARTES,
        excepciones=[], ocurrencias={}, responsable_id=None, creado_por=8, recordatorios=None, recordatorio_minutos=None,
        recordatorios_avisados=[], recordatorio_avisado_en=None)

    class S:
        def __init__(self):
            self.agregados = []

        def add(self, x):
            self.agregados.append(x)

        async def commit(self):
            pass

        async def get(self, *_a, **_k):
            return None

        async def execute(self, consulta):
            filas = [e] if consulta.get_final_froms()[0].name == "agenda_eventos" else []
            return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: filas))

    # El martes 8/12 (legislatura), 120 minutos antes de las 15:00, sí avisa; el 22/12, en receso, no.
    for cuando, avisos in ((datetime(2026, 12, 8, 18, 1, tzinfo=timezone.utc), 1), (datetime(2026, 12, 22, 18, 1, tzinfo=timezone.utc), 0)):
        monkeypatch.setattr(reglas, "ahora_utc", lambda c=cuando: c)
        e.recordatorios_avisados, e.recordatorio_avisado_en = [], None
        assert asyncio.run(svc.recordatorios_eventos(S())) == avisos, cuando


def test_un_documento_que_anuncia_la_sesion_la_reactiva(monkeypatch):
    from minka import api_agenda as api

    monkeypatch.setattr(svc.config, "zona_horaria", "America/Lima")
    guardado = {}

    async def sin_semana(*_a):
        return {}

    async def guardar(_s, valor):
        guardado.update(valor)

    async def nada(*_a, **_k):
        return None

    monkeypatch.setattr(api, "_dias_sr", sin_semana)
    monkeypatch.setattr(api, "_guardar_ajuste_sr", guardar)
    e = SimpleNamespace(id=70, tipo="comision", recurrencia=MARTES, titulo="Sesión ordinaria de la Comisión de Justicia")
    s = SimpleNamespace(get=nada)
    assert asyncio.run(api.sesion_anunciada(s, e, "2027-01-12")) is True
    assert guardado["reactivadas"] == ["70:2027-01-12"]
    guardado.clear()
    assert asyncio.run(api.sesion_anunciada(s, e, "2027-03-02")) is False and not guardado
