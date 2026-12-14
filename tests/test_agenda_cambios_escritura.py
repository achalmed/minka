"""Cómo se guarda lo que un documento cambia en la agenda (minka/agenda_cambios.py, 2026-11-11): en el evento único, en lo
propio de la ocurrencia de una serie o separándola (una excepción en la serie y un evento único con su fecha). La sesión,
los vínculos y los avisos son de mentira: nada toca una base."""

import asyncio
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from minka import agenda_cambios as ac  # noqa: E402
from minka import tareas as svc  # noqa: E402
from minka.modelos import EventoAgenda  # noqa: E402

TZ = ZoneInfo("America/Lima")


class _Resultado:
    def scalars(self):
        return self

    def all(self):
        return []


class Sesion:
    def __init__(self, *eventos):
        self.eventos = {e.id: e for e in eventos}
        self.nuevos = []

    async def get(self, _modelo, eid, with_for_update=False):
        return self.eventos.get(eid)

    def add(self, obj):
        if isinstance(obj, EventoAgenda):
            obj.id = 900 + len(self.nuevos)
            self.nuevos.append(obj)

    async def flush(self):
        pass

    async def execute(self, _consulta):
        return _Resultado()


def _evento(**k):
    base = dict(id=76, titulo="Sexta Sesión ordinaria de la Comisión de Trabajo", descripcion="Convoca: Comisión de Trabajo",
                tipo="comision", estado="confirmado", inicio=datetime(2026, 10, 21, 15, 0, tzinfo=TZ),
                fin=datetime(2026, 10, 21, 17, 0, tzinfo=TZ), todo_el_dia=False, lugar="Sala Grau", modalidad="presencial",
                enlace="", recurrencia={"frecuencia": "semanal", "intervalo": 1, "dias": [2], "hasta": None}, excepciones=[],
                ocurrencias={}, responsable_id=None, origen="qillqa", externo_id="", recordatorio_minutos=None,
                recordatorios=None, recordatorios_avisados=[], recordatorio_avisado_en=None, version=3, actualizado_por=None)
    base.update(k)
    return EventoAgenda(**base)


def _ocurrencia(e, fecha="2026-11-11"):
    i = datetime.fromisoformat(f"{fecha}T15:00").replace(tzinfo=TZ)
    return ac.Candidata(e.id, "Sesión ordinaria de la Comisión de Trabajo", e.tipo, e.estado, i, i.replace(hour=17), False,
                        e.lugar, "Convoca: Comisión de Trabajo", ocurrencia=fecha)


def _sin_red(monkeypatch):
    llamadas = {"vinculos": [], "anunciados": [], "recibidos": []}

    async def vinculos_de(_s, origenes):
        return {}

    async def poner_vinculos(_s, origen, destinos, _u):
        llamadas["vinculos"].append((origen, list(destinos)))

    async def anunciar_evento(_s, e, _u, clave=None):
        llamadas["anunciados"].append(e.estado)
        llamadas.setdefault("claves", []).append(clave)

    async def anunciar_recibidos(_s, e, _u, destinos=None, solo_para_agendar=False):
        llamadas["recibidos"].append((e.id, destinos))
        return 0

    for nombre, fn in (("vinculos_de", vinculos_de), ("poner_vinculos", poner_vinculos), ("anunciar_evento", anunciar_evento),
                       ("anunciar_recibidos", anunciar_recibidos)):
        monkeypatch.setattr(svc, nombre, fn)
    return llamadas


def test_suspender_una_fecha_de_la_serie_la_separa_y_no_toca_las_demas(monkeypatch):
    llamadas = _sin_red(monkeypatch)
    serie = _evento()
    s = Sesion(serie)
    c = _ocurrencia(serie)
    cambios = ac.cambios_para(c, {"cambio": "suspension", "inicio": "2026-11-11 15:00", "motivo": "por ser día no laborable"}, TZ)
    eid, anunciado, propagar = asyncio.run(ac._escribir(s, c, cambios, {}, "entrada:130", SimpleNamespace(id=4), TZ))
    nuevo = s.nuevos[0]
    assert eid == nuevo.id and anunciado and propagar == ["evento:76"]
    assert serie.excepciones == ["2026-11-11"] and serie.recurrencia and serie.version == 4   # la serie sigue, sin esa fecha
    assert (nuevo.estado, nuevo.recurrencia, nuevo.externo_id) == ("suspendido", None, "serie:76:2026-11-11")
    assert nuevo.inicio == datetime(2026, 11, 11, 15, 0, tzinfo=TZ) and nuevo.titulo == "Sesión ordinaria de la Comisión de Trabajo"
    assert nuevo.descripcion.endswith("Suspendida: por ser día no laborable.")
    assert llamadas["vinculos"] == [(f"evento:{nuevo.id}", ["entrada:130", "evento:76"])]
    assert llamadas["anunciados"] == ["suspendido"]   # anunciar_evento no cuenta lo suspendido como «Agendado»


def test_el_numero_y_los_temas_de_una_fecha_van_en_lo_suyo_sin_separarla(monkeypatch):
    llamadas = _sin_red(monkeypatch)
    serie = _evento()
    s = Sesion(serie)
    c = _ocurrencia(serie, "2026-11-18")
    act = {"titulo": "Séptima Sesión Ordinaria de la Comisión de Trabajo", "sesion_numero": 7, "inicio": "2026-11-18 15:00",
           "temas": ["Aprobación del acta", "Dictamen del PL 1234/2025"]}
    cambios = ac.cambios_para(c, act, TZ)
    eid, anunciado, propagar = asyncio.run(ac._escribir(s, c, cambios, act, "entrada:131", SimpleNamespace(id=4), TZ))
    assert (eid, anunciado, propagar, s.nuevos) == (76, False, ["evento:76"], [])
    propio = serie.ocurrencias["2026-11-18"]
    assert propio["titulo"] == "Séptima Sesión Ordinaria de la Comisión de Trabajo"
    assert propio["descripcion"] == "Convoca: Comisión de Trabajo\n\n- Aprobación del acta\n- Dictamen del PL 1234/2025"
    assert serie.excepciones == [] and serie.titulo.startswith("Sexta")   # la serie y las demás fechas, igual
    assert llamadas["vinculos"] == [("evento:76", ["entrada:131"])] and llamadas["recibidos"] == [(76, ["entrada:131"])]


def test_reprogramar_un_evento_unico_lo_mueve_y_vuelve_a_avisar(monkeypatch):
    _sin_red(monkeypatch)
    e = _evento(id=153, titulo="Sesión del Pleno de la Cámara de Diputados", tipo="externa", recurrencia=None,
                inicio=datetime(2026, 11, 10, 15, 0, tzinfo=TZ), fin=None, recordatorios_avisados=["x|60"])
    s = Sesion(e)
    c = ac.Candidata(153, e.titulo, e.tipo, e.estado, e.inicio, None, False, "Hemiciclo", "")
    cambios = ac.cambios_para(c, {"cambio": "reprogramacion", "inicio": "2026-11-12 10:00", "fecha_anterior": "2026-11-10 15:00"}, TZ)
    eid, anunciado, propagar = asyncio.run(ac._escribir(s, c, cambios, {}, "entrada:132", SimpleNamespace(id=4), TZ))
    # Reprogramada: el chat la cuenta con su hecho y pone al día lo demás al recibirlo (2026-11-24).
    assert (eid, anunciado, propagar) == (153, False, [])
    assert e.inicio == datetime(2026, 11, 12, 10, 0, tzinfo=TZ) and e.version == 4 and e.recordatorios_avisados == []
    assert e.descripcion == "Convoca: Comisión de Trabajo\n\nReprogramada."


def test_la_misma_citacion_solo_se_vincula(monkeypatch):
    llamadas = _sin_red(monkeypatch)
    e = _evento(id=153, recurrencia=None)
    s = Sesion(e)
    c = ac.Candidata(153, e.titulo, e.tipo, e.estado, e.inicio, e.fin, False, e.lugar, "")
    eid, anunciado, propagar = asyncio.run(ac._escribir(s, c, {}, {}, "entrada:79", SimpleNamespace(id=4), TZ))
    assert (eid, anunciado, propagar, e.version) == (153, False, [], 3)
    assert llamadas["vinculos"] == [("evento:153", ["entrada:79"])]


# --- la respuesta a un documento nuestro (2026-12-11) ----------------------------------------------------------------

def test_la_respuesta_que_concede_la_reunion_la_confirma_y_la_anuncia_como_agendada(monkeypatch):
    """El caso del 2026-12-11: el oficio del despacho pidió la reunión (quedó por confirmar, vinculada a él) y la entidad
    la concede. No nace otra: la misma queda confirmada, con el recibido vinculado, y se cuenta como lo agendado."""
    llamadas = _sin_red(monkeypatch)
    emitidos = []
    monkeypatch.setattr(svc, "emitir_cambio_evento", lambda _s, e, antes, inicio_antes, _u: emitidos.append((antes, inicio_antes)))
    e = _evento(id=254, titulo="Reunión con la UGEL", tipo="semana_representacion", estado="propuesto", recurrencia=None,
                inicio=datetime(2026, 12, 14, 11, 0, tzinfo=TZ), fin=datetime(2026, 12, 14, 12, 0, tzinfo=TZ), lugar="UGEL",
                descripcion="Detectado en OF-0282", origen="detectado", externo_id="doc:602:2026-12-14T11:00", version=2)
    s = Sesion(e)
    c = ac.Candidata(254, e.titulo, e.tipo, e.estado, e.inicio, e.fin, False, e.lugar, e.descripcion, vinculos=("doc:602",))
    act = {"titulo": "Reunión de trabajo solicitada por el despacho (Oficio N° 0282)", "inicio": "2026-12-14 11:00",
           "lugar": "Despacho de la Dirección de la UGEL", "responde_a": "doc:602", "confirma": True,
           "documento": "Oficio N° 002729-2026"}
    cambios = ac.cambios_para(c, act, TZ)
    eid, anunciado, propagar = asyncio.run(ac._escribir(s, c, cambios, act, "entrada:358", SimpleNamespace(id=2), TZ))
    assert (eid, anunciado, propagar, s.nuevos) == (254, True, ["evento:254"], [])
    assert (e.estado, e.lugar, e.version) == ("confirmado", "Despacho de la Dirección de la UGEL", 3)
    assert e.descripcion.endswith("Confirmada por la entidad con Oficio N° 002729-2026.")
    assert emitidos == [("propuesto", None)]   # confirmar no es reprogramar: lo cuenta `evento.creado`
    assert llamadas["anunciados"] == ["confirmado"] and llamadas["claves"] == ["evento:254:creado:v3"]
    # El recibido se vincula ANTES de anunciar (va con su aviso) y `_vincular` no lo cuenta por su lado.
    assert llamadas["vinculos"] == [("evento:254", ["entrada:358"])] and llamadas["recibidos"] == []
