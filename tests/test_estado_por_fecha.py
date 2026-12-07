"""El estado de una fecha de una serie (2026-11-24): suspender una sesión no toca las demás semanas, salvo que se pida."""
from __future__ import annotations

from datetime import datetime
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest

from minka import ocurrencias as oc
from minka import tareas as svc

F = ("2026-11-18", "2026-11-25", "2026-12-02", "2026-12-09")


def _estados(ocs, serie="confirmado"):
    return [oc.estado_en(ocs, f, serie)[:3] for f in F]


def test_suspender_una_fecha_no_toca_las_demas():
    ocs = oc.poner_estado({}, "2026-11-25", "suspendido", "fecha", "confirmado")
    assert ocs == {"2026-11-25": {"estado": "suspendido"}}
    assert _estados(ocs) == ["con", "sus", "con", "con"]


def test_suspender_esa_y_las_siguientes_no_toca_lo_pasado():
    ocs = oc.poner_estado({}, "2026-11-25", "suspendido", "siguientes", "confirmado")
    assert _estados(ocs) == ["con", "sus", "sus", "sus"]
    # Se reanuda una sola, o desde una fecha en adelante.
    una = oc.poner_estado(ocs, "2026-12-02", "confirmado", "fecha", "confirmado")
    assert _estados(una) == ["con", "sus", "con", "sus"]
    assert _estados(oc.poner_estado(ocs, "2026-12-02", "confirmado", "siguientes", "confirmado")) == ["con", "sus", "con", "con"]


def test_siguientes_manda_sobre_lo_que_las_posteriores_tenian():
    ocs = oc.poner_estado({}, "2026-12-09", "cancelado", "fecha", "confirmado")
    ocs = oc.poner_estado(ocs, "2026-11-25", "suspendido", "siguientes", "confirmado")
    assert _estados(ocs) == ["con", "sus", "sus", "sus"]


def test_lo_que_ya_daria_ese_estado_no_se_guarda():
    ocs = oc.poner_estado({}, "2026-11-25", "suspendido", "fecha", "confirmado")
    assert oc.poner_estado(ocs, "2026-11-25", "confirmado", "fecha", "confirmado") == {}
    assert oc.poner_estado({}, "2026-11-25", "confirmado", "siguientes", "confirmado") == {}


def test_convive_con_lo_demas_de_la_fecha_y_no_muta():
    antes = {"2026-11-25": {"responsable_id": 4}}
    ocs = oc.poner_estado(antes, "2026-11-25", "suspendido", "siguientes", "confirmado")
    assert antes == {"2026-11-25": {"responsable_id": 4}}
    assert ocs["2026-11-25"] == {"responsable_id": 4, "estado_desde": "suspendido"}
    # Cambiar el responsable de esa fecha conserva su estado.
    assert oc.poner(ocs, "2026-11-25", {"responsable_id": None}) == {"2026-11-25": {"estado_desde": "suspendido"}}
    assert oc.propias(ocs, "2026-11-25") == {"responsable_id": 4}


def test_una_serie_suspendida_entera_se_corrige_por_fechas():
    ocs = oc.poner_estado({}, "2026-12-02", "confirmado", "siguientes", "cancelado")
    assert _estados(ocs, "cancelado") == ["can", "can", "con", "con"]


def test_una_solicitud_lo_es_entera():
    assert oc.estado_en({"2026-11-25": {"estado": "suspendido"}}, "2026-11-25", "propuesto") == "propuesto"
    with pytest.raises(ValueError):
        oc.poner_estado({}, "2026-11-25", "propuesto", "fecha", "confirmado")
    with pytest.raises(ValueError):
        oc.poner_estado({}, "2026-11-25", "suspendido", "todas", "confirmado")


def test_la_ocurrencia_se_muestra_con_su_estado():
    serie = {"titulo": "Sesión", "descripcion": "", "recurrencia": {"frecuencia": "semanal"}, "responsable_id": None, "estado": "confirmado"}
    ocs = {"2026-11-25": {"estado": "suspendido"}}
    assert oc.de_la_ocurrencia(serie, "2026-11-25", "2026-10-21", ocs)["estado"] == "suspendido"
    assert oc.de_la_ocurrencia(serie, "2026-12-02", "2026-10-21", ocs)["estado"] == "confirmado"
    unico = {**serie, "recurrencia": None, "estado": "cancelado"}
    assert oc.de_la_ocurrencia(unico, "2026-11-25", None, ocs)["estado"] == "cancelado"


def test_cancelar_una_fecha_se_cuenta_con_su_fecha(monkeypatch):
    emitidos = []
    monkeypatch.setattr(svc.salida, "emitir", lambda s, tipo, entidad, datos, clave="", usuario_id=None: emitidos.append((tipo, entidad, datos, clave)))
    tz = ZoneInfo("America/Lima")
    e = SimpleNamespace(id=70, titulo="Quinta Sesión ordinaria de la Comisión", tipo="comision", lugar="Sala", responsable_id=None,
                        inicio=datetime(2026, 10, 21, 15, 0, tzinfo=tz), version=8)
    assert svc.emitir_estado_en_serie(None, e, "2026-11-25", "confirmado", "cancelado", "fecha", SimpleNamespace(id=3))
    assert [x[0] for x in emitidos] == ["evento.cancelado", "evento.estado"]
    tipo, entidad, datos, clave = emitidos[0]
    assert (tipo, entidad, clave) == ("evento.cancelado", "evento:70", "evento:70:2026-11-25:cancelado:v8")
    assert datos["inicio"].startswith("2026-11-25T15:00") and datos["titulo"] == "Sesión ordinaria de la Comisión" and datos["alcance"] == "fecha"
    assert datos["ocurrencia"] == "2026-11-25"
    emitidos.clear()
    assert svc.emitir_estado_en_serie(None, e, "2026-11-25", "confirmado", "suspendido", "siguientes", None)
    assert [x[0] for x in emitidos] == ["evento.estado"]
    assert not svc.emitir_estado_en_serie(None, e, "2026-11-25", "suspendido", "suspendido", "fecha", None)
