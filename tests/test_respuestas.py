"""La respuesta de cada invitado a una actividad (minka/respuestas.py, 2026-12-15) y lo que eso hace con lo que un recibido
cambia en la agenda (agenda_cambios: con varios invitados, la respuesta de uno no mueve la actividad entera)."""

import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from minka import agenda_cambios as ac  # noqa: E402
from minka import respuestas as rs  # noqa: E402

TZ = ZoneInfo("America/Lima")


def test_normalizar_valida_estado_medio_y_fecha():
    assert rs.normalizar(None) is None and rs.normalizar("") is None
    assert rs.normalizar("confirma", "whatsapp", "2026-12-15", "  Lo  dijo   el jefe ") == {
        "estado": "confirma", "medio": "whatsapp", "fecha": "2026-12-15", "nota": "Lo dijo el jefe"}
    assert rs.normalizar("cancela")["medio"] == "otro"
    for malo in (("asiste",), ("confirma", "fax"), ("confirma", "correo", "15/12/2026")):
        with pytest.raises(ValueError):
            rs.normalizar(*malo)


def test_de_documento_por_cambio_o_por_tipo():
    assert rs.de_documento("confirma") == "confirma" and rs.de_documento("Autoriza") == "confirma"
    assert rs.de_documento("niega") == "cancela"
    assert rs.de_documento("informa") == "" and rs.de_documento(None) == "" and rs.de_documento("acusa_recibo") == ""
    assert rs.de_documento("confirma", "reprogramacion") == "reprograma"   # el cambio de agenda manda
    assert rs.de_documento("", "cancelacion") == "cancela"


def test_resumen_y_confirmacion_general():
    r = rs.resumen([None, {"estado": "confirma"}, None, None])
    assert r == {"invitados": 4, "confirma": 1, "va_igual": 0, "reprograma": 0, "cancela": 0, "sin_respuesta": 3, "todos": False,
                 "decidido": False}
    assert rs.resumen([{"estado": "confirma"}, {"estado": "confirma"}])["todos"]
    assert not rs.resumen([{"estado": "confirma"}, {"estado": "cancela"}])["todos"]
    assert not rs.resumen([])["todos"]


def test_lo_de_una_persona_no_lo_pisa_un_documento():
    assert rs.puede_pisar(None, "documento") and rs.puede_pisar({"origen": "documento"}, "documento")
    assert not rs.puede_pisar({"origen": "manual"}, "documento")
    assert rs.puede_pisar({"origen": "manual"}, "manual")


def test_para_mostrar():
    assert rs.para_mostrar(None) is None and rs.para_mostrar({"estado": "otro"}) is None
    m = rs.para_mostrar({"estado": "reprograma", "medio": "llamada", "por": 3}, {3: "Ana"})
    assert (m["texto"], m["medio_texto"], m["por_nombre"]) == ("Pide reprogramar", "Llamada", "Ana")


def _cand(**k):
    base = dict(evento_id=264, titulo="Reunión con la DRAA, Agro Rural, el INIA y Sierra Azul", tipo="despacho",
                estado="confirmado", inicio=datetime(2026, 12, 15, 14, 30, tzinfo=TZ),
                fin=datetime(2026, 12, 15, 16, 0, tzinfo=TZ), lugar="Agro Rural")
    base.update(k)
    return ac.Candidata(**base)


_INIA = {"titulo": "Reunión", "inicio": "2026-12-15 14:30", "responde_a": "doc:592", "confirma": True, "documento": "Oficio 1"}


def test_uno_de_varios_confirma_y_la_actividad_no_cambia():
    c = _cand(estado="propuesto", invitados=("doc:590", "doc:591", "doc:592", "doc:593"))
    assert ac.de_un_invitado(c, _INIA)
    assert ac.respuesta_de_invitado(_INIA) == "confirma"
    assert ac.cambios_para(c, _INIA, TZ) == {}          # antes: estado → confirmado con su nota


def test_uno_de_varios_cancela_o_reprograma_y_no_se_cancela_ni_se_mueve():
    c = _cand(invitados=("doc:590", "doc:592"))
    cancela = {**_INIA, "confirma": False, "cambio": "cancelacion"}
    assert ac.respuesta_de_invitado(cancela) == "cancela" and ac.cambios_para(c, cancela, TZ) == {}
    mueve = {**_INIA, "confirma": False, "cambio": "reprogramacion", "inicio": "2026-12-18 10:00"}
    assert ac.respuesta_de_invitado(mueve) == "reprograma" and ac.cambios_para(c, mueve, TZ) == {}


def test_el_ultimo_que_confirma_confirma_la_actividad():
    c = _cand(estado="propuesto", invitados=("doc:591", "doc:592"), respuestas={"doc:591": {"estado": "confirma"}})
    assert ac.todos_confirman(c, _INIA)
    assert ac.cambios_para(c, _INIA, TZ)["estado"] == "confirmado"


def test_con_un_solo_invitado_sigue_como_antes():
    c = _cand(estado="propuesto", invitados=("doc:592",))
    assert not ac.de_un_invitado(c, _INIA)
    assert ac.cambios_para(c, _INIA, TZ)["estado"] == "confirmado"
    cancela = {**_INIA, "confirma": False, "cambio": "cancelacion"}
    assert ac.cambios_para(_cand(invitados=("doc:592",)), cancela, TZ)["estado"] == "cancelado"


# --- la actividad se confirma sola cuando ya no queda invitado por confirmar (2026-12-16) ---------------------------------
# Edison, por la visita del OF-0272: «es solo un invitado, no quedan invitados por confirmar: ya debió marcar confirmar
# automáticamente». Antes, la respuesta puesta a mano solo cambiaba la fila del invitado.

def test_toca_confirmar_solo_por_confirmar_y_con_todos():
    si = {"estado": "confirma"}
    assert rs.toca_confirmar("propuesto", [si])                          # el único invitado confirmó
    assert rs.toca_confirmar("propuesto", [si, si])
    assert not rs.toca_confirmar("propuesto", [si, None])                # falta uno
    assert not rs.toca_confirmar("propuesto", [si, {"estado": "reprograma"}])
    assert not rs.toca_confirmar("propuesto", [])                        # sin invitados, la decide una persona
    assert not rs.toca_confirmar("descartado", [si])                     # lo descartado no vuelve solo
    assert not rs.toca_confirmar("confirmado", [si])                     # ya está


def test_confirmar_si_todos_usa_el_confirmar_de_siempre(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS

    from minka import acciones

    llamadas = []

    async def confirmar(sesion, e, u):
        llamadas.append((e.id, u.id))
        e.estado = "confirmado"

    async def de_evento(sesion, evento_id):
        return respuestas[evento_id]

    monkeypatch.setattr(acciones, "confirmar_evento", confirmar)
    monkeypatch.setattr(rs, "de_evento", de_evento)
    respuestas = {7: [{"estado": "confirma"}], 8: [{"estado": "confirma"}, None]}
    visita, reunion = NS(id=7, estado="propuesto"), NS(id=8, estado="propuesto")
    assert asyncio.run(rs.confirmar_si_todos(None, visita, 2)) and visita.estado == "confirmado"
    assert not asyncio.run(rs.confirmar_si_todos(None, reunion, 2)) and reunion.estado == "propuesto"
    assert not asyncio.run(rs.confirmar_si_todos(None, None, 2))
    assert not asyncio.run(rs.confirmar_si_todos(None, visita, 2))     # ya confirmada: no se anuncia otra vez
    assert llamadas == [(7, 2)]


# «No confirmó, vamos igual» (2026-12-16, la reunión con SEDA y la SUNASS: «no confirmó pero vamos a ir»).

def test_vamos_igual_resuelve_al_invitado_sin_decir_que_confirmo():
    assert rs.normalizar("va_igual")["estado"] == "va_igual"
    r = rs.resumen([{"estado": "va_igual"}, {"estado": "confirma"}])
    assert r["decidido"] and not r["todos"] and r["va_igual"] == 1 and r["sin_respuesta"] == 0
    assert rs.toca_confirmar("propuesto", [{"estado": "va_igual"}, {"estado": "va_igual"}])     # SEDA y SUNASS, sin respuesta
    assert not rs.toca_confirmar("propuesto", [{"estado": "va_igual"}, None])                  # falta decidir uno
    assert not rs.resumen([None])["decidido"]


def test_un_recibido_que_confirma_al_ultimo_con_los_demas_vamos_igual():
    c = _cand(estado="propuesto", invitados=("doc:591", "doc:592"), respuestas={"doc:591": {"estado": "va_igual"}})
    assert ac.todos_confirman(c, _INIA)
    assert ac.cambios_para(c, _INIA, TZ)["estado"] == "confirmado"
