"""Lo que vale para UNA ocurrencia de una serie (2026-11-11, la programación del miércoles 11/11): la ficha con SU fecha,
el título sin el ordinal de la primera sesión, sin el responsable de la madre y con los temas breves de la sesión."""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest

import minka.db
from minka import contrato
from minka import ficha_imagen
from minka import ocurrencias as oc
from minka import tareas as svc
from minka import tareas_reglas as reglas

LIMA = ZoneInfo("America/Lima")
SEMANAL_MIERCOLES = {"dias": [2], "hasta": None, "intervalo": 1, "frecuencia": "semanal"}


def test_sin_ordinal_quita_el_numero_de_la_sesion_y_nada_mas():
    casos = {
        "5ta Sesión ordinaria de Comisión de Educación, cultura y deporte": "Sesión ordinaria de Comisión de Educación, cultura y deporte",
        "Sexta Sesión ordinaria de la Comisión de Trabajo": "Sesión ordinaria de la Comisión de Trabajo",
        "Comisión de Trabajo — quinta sesión ordinaria": "Comisión de Trabajo — sesión ordinaria",
        "Sesión ordinaria N.° 12 de la Comisión de Salud": "Sesión ordinaria de la Comisión de Salud",
        "Décimo primera sesión ordinaria": "Sesión ordinaria",
        "5.ª sesión extraordinaria": "Sesión extraordinaria",
        "1ra Reunión de coordinación": "Reunión de coordinación",
    }
    for antes, despues in casos.items():
        assert oc.sin_ordinal(antes) == despues, antes
        assert oc.tiene_ordinal(antes)
    # Lo que no es el número de una sesión no se toca.
    for igual in ("Sustentación de la Ley N.° 27669", "Mesa de trabajo: Primera Infancia", "Sesión del Pleno",
                  "Programa radial «Democraticemos el Perú»", "Sesion ordinaria de la Comision de Justicia", ""):
        assert oc.sin_ordinal(igual) == igual
        assert not oc.tiene_ordinal(igual)


def test_los_temas_son_los_puntos_tal_como_vienen_y_lo_demas_son_notas():
    d = ("- 6.1 Presentación de la superintendenta de SUNAFIL.\n- 6.2 Predictamen que modifica la Ley 27669,\n"
         "  Ley del Trabajo de la Enfermera(o).\nEl Dr. Jack analiza las proposiciones.")
    temas, notas = oc.partes(d)
    assert temas == ["6.1 Presentación de la superintendenta de SUNAFIL.",
                     "6.2 Predictamen que modifica la Ley 27669, Ley del Trabajo de la Enfermera(o)."]
    assert notas == "El Dr. Jack analiza las proposiciones."
    # «Orden del día:» y sus renglones; sin viñetas ni cabecera, no hay temas.
    assert oc.temas("Orden del día:\nAprobación del acta\nDespacho") == ["Aprobación del acta", "Despacho"]
    assert oc.partes("Convoca: Presidente.\nMisma hora que la otra.") == ([], "Convoca: Presidente.\nMisma hora que la otra.")
    assert oc.temas("Detectado en OF-1: «sesión del 18»\nAsunto: x\nRevíselo y confírmelo o bórrelo.") == []
    # Breves: hasta 4 y «y N más»; un punto largo, con «…».
    assert oc.breves([str(i) for i in range(1, 7)]) == ["1", "2", "3", "4", "y 2 más"]
    largo = oc.temas("- " + "palabra " * 40)[0]
    assert largo.endswith("…") and len(largo) <= oc.LARGO_TEMA + 1


def test_la_ocurrencia_de_otra_fecha_no_hereda_ordinal_responsable_ni_temas():
    madre = {"id": 75, "titulo": "5ta Sesión ordinaria de Comisión de Educación", "recurrencia": SEMANAL_MIERCOLES,
             "responsable_id": 11, "descripcion": "- 1. Acta\n- 2. Ministro de Cultura\nSala 1"}
    primera = oc.de_la_ocurrencia(madre, "2026-10-21", "2026-10-21")
    assert (primera["titulo"], primera["responsable_id"], primera["temas"]) == (madre["titulo"], 11, ["1. Acta", "2. Ministro de Cultura"])
    otra = oc.de_la_ocurrencia(madre, "2026-11-11", "2026-10-21")
    assert (otra["titulo"], otra["responsable_id"], otra["temas"], otra["notas"]) == (
        "Sesión ordinaria de Comisión de Educación", None, [], "Sala 1")
    assert otra["descripcion"] == madre["descripcion"]          # lo guardado no se borra: solo no se muestra
    # Lo que esa fecha tiene de suyo (la secretaria puso el responsable; el oficio, su número y su agenda).
    propias = {"2026-11-11": {"responsable_id": 12, "titulo": "7ma Sesión ordinaria", "descripcion": "- Informe del MINEDU"}}
    suya = oc.de_la_ocurrencia(madre, "2026-11-11", "2026-10-21", propias)
    assert (suya["titulo"], suya["responsable_id"], suya["temas"]) == ("7ma Sesión ordinaria", 12, ["Informe del MINEDU"])
    # Un evento único, tal cual.
    unico = {**madre, "recurrencia": None}
    assert oc.de_la_ocurrencia(unico, "2026-11-11", "2026-10-21")["responsable_id"] == 11


def test_poner_lo_de_una_fecha_y_quitarlo():
    a = oc.poner({}, "2026-11-11", {"responsable_id": "12", "otro": "x"})
    assert a == {"2026-11-11": {"responsable_id": 12}}
    b = oc.poner(a, "2026-11-18", {"titulo": "7ma Sesión"})
    assert b == {"2026-11-11": {"responsable_id": 12}, "2026-11-18": {"titulo": "7ma Sesión"}} and a is not b
    assert oc.poner(b, "2026-11-11", {"responsable_id": None}) == {"2026-11-18": {"titulo": "7ma Sesión"}}


# --- por el contrato: la ficha de la ocurrencia del 11/11 ----------------------------------------------------------


class Vacio:
    def scalars(self):
        return []


class Sesion:
    def __init__(self, e):
        self.e = e

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_a):
        return False

    async def get(self, _modelo, pk):
        return self.e if pk == self.e.id else None

    async def execute(self, _consulta):
        return Vacio()


def serie(**kw):
    base = dict(id=75, titulo="5ta Sesión ordinaria de Comisión de Educación, cultura y deporte", tipo="comision",
                inicio=datetime(2026, 10, 21, 20, 0, tzinfo=timezone.utc), fin=datetime(2026, 10, 21, 23, 0, tzinfo=timezone.utc),
                todo_el_dia=False, lugar="sala Carlos Torres y Torres Lara", modalidad="presencial", enlace="", descripcion="",
                estado="confirmado", responsable_id=11, creado_por=8, recurrencia=SEMANAL_MIERCOLES, excepciones=[], ocurrencias={})
    return SimpleNamespace(**{**base, **kw})


@pytest.fixture
def lima(monkeypatch):
    monkeypatch.setattr(svc, "zona", lambda: LIMA)


def test_el_evento_de_una_ocurrencia_trae_su_fecha_y_no_lo_de_la_madre(monkeypatch, lima):
    monkeypatch.setattr(minka.db, "SesionMinka", lambda: Sesion(serie()))
    madre = asyncio.run(contrato.evento(75))
    assert madre["inicio"] == datetime(2026, 10, 21, 20, 0, tzinfo=timezone.utc) and madre["responsable_id"] == 11
    for pedida in ("2026-11-11", "2026-11-11T15:00:00-05:00"):     # la fecha, o el inicio de un recordatorio
        e = asyncio.run(contrato.evento(75, pedida))
        assert e["inicio"].astimezone(LIMA) == datetime(2026, 11, 11, 15, 0, tzinfo=LIMA)
        assert e["fin"].astimezone(LIMA) == datetime(2026, 11, 11, 18, 0, tzinfo=LIMA)
        assert e["titulo"] == "Sesión ordinaria de Comisión de Educación, cultura y deporte"
        assert e["responsable_id"] is None and e["temas"] == []
    # El responsable que alguien puso para ese día, sí.
    monkeypatch.setattr(minka.db, "SesionMinka", lambda: Sesion(serie(ocurrencias={"2026-11-11": {"responsable_id": 10}})))
    assert asyncio.run(contrato.evento(75, "2026-11-11"))["responsable_id"] == 10


def test_la_ficha_de_la_ocurrencia_dibuja_su_dia(monkeypatch, lima, tmp_path):
    monkeypatch.setattr(minka.db, "SesionMinka", lambda: Sesion(serie()))
    monkeypatch.setenv("FICHAS_DIR", str(tmp_path))
    vistos = []
    monkeypatch.setattr(ficha_imagen, "guardar_ficha", lambda e, _zona: vistos.append(e) or "ruta")
    assert asyncio.run(contrato.ficha(75, "2026-11-11")) == "ruta"
    e = vistos[0]
    assert e["inicio"].astimezone(LIMA).date().isoformat() == "2026-11-11" and "responsable" not in e
    assert ficha_imagen.renglones(e, "America/Lima")[0] == ("Hora", "15:00", True)   # sin la hora de fin (2026-12-02)
    assert all(etiqueta != "Responsable" for etiqueta, _t, _f in ficha_imagen.renglones(e, "America/Lima"))


def test_la_ficha_con_temas_es_otra_imagen(tmp_path, monkeypatch):
    pytest.importorskip("PIL")
    monkeypatch.setenv("FICHAS_DIR", str(tmp_path))
    e = {"id": 7, "titulo": "Sesión", "tipo": "comision", "inicio": datetime(2026, 11, 11, 20, 0, tzinfo=timezone.utc),
         "temas": [], "notas": ""}
    a = ficha_imagen.guardar_ficha(e)
    b = ficha_imagen.guardar_ficha({**e, "temas": ["1. Acta", "y 2 más"]})
    assert a and b and a != b


# --- el recordatorio de una ocurrencia -----------------------------------------------------------------------------


class SesionRecordatorio:
    def __init__(self, eventos):
        self.eventos, self.agregados, self.commits = eventos, [], 0

    def add(self, obj):
        self.agregados.append(obj)

    async def commit(self):
        self.commits += 1

    async def get(self, *_a, **_k):
        return None   # sin ajustes guardados

    async def execute(self, consulta):
        tabla = consulta.get_final_froms()[0].name
        filas = self.eventos if tabla == "agenda_eventos" else []
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: filas))


def _sin_semanas(monkeypatch):
    """La sesión de juguete no filtra por tipo: sin esto, la comisión pasaría por una Semana de representación."""
    from minka import api_agenda

    async def ninguna(*_a):
        return {}

    monkeypatch.setattr(api_agenda, "_dias_sr", ninguna)


def test_el_recordatorio_de_otra_semana_va_sin_ordinal_ni_responsable(monkeypatch, lima):
    e = serie(recordatorios=None, recordatorio_minutos=None, recordatorios_avisados=[], recordatorio_avisado_en=None)
    # 11/11, 13:30 en Lima: la comisión de las 15:00 avisa 120 minutos antes.
    monkeypatch.setattr(reglas, "ahora_utc", lambda: datetime(2026, 11, 11, 18, 30, tzinfo=timezone.utc))
    _sin_semanas(monkeypatch)
    s = SesionRecordatorio([e])
    assert asyncio.run(svc.recordatorios_eventos(s)) == 1
    del_bus = [x for x in s.agregados if getattr(x, "tipo", "") == "evento.recordatorio"]
    assert len(del_bus) == 1
    datos = del_bus[0].datos["datos"]
    assert datos["titulo"] == "Sesión ordinaria de Comisión de Educación, cultura y deporte"
    assert datos["responsable_id"] is None and datos["inicio"].startswith("2026-11-11T15:00")
    # La campana, sin responsable ni participantes, a quien la creó (como un evento sin responsable).
    campanas = [x.datos["usuario_id"] for x in s.agregados if getattr(x, "tipo", "") == "aviso.nuevo"]
    assert campanas == [8]


# --- la Agenda: lo de una fecha, desde la ficha ---------------------------------------------------------------------


def test_ocurrencia_de_pone_el_nombre_del_responsable_de_ese_dia(lima):
    from minka.api_agenda import ocurrencia_de

    datos = {"id": 75, "titulo": "5ta Sesión ordinaria", "recurrencia": SEMANAL_MIERCOLES, "responsable_id": 11,
             "responsable": "Renán", "descripcion": ""}
    assert ocurrencia_de(serie(), datos, "2026-10-21", {})["responsable"] == "Renán"           # su primera fecha
    assert ocurrencia_de(serie(), datos, "2026-11-11", {})["responsable"] == ""                # otra: nadie
    e = serie(ocurrencias={"2026-11-18": {"responsable_id": 10}})
    assert ocurrencia_de(e, datos, "2026-11-18", {10: "Kelinwin"})["responsable"] == "Kelinwin"


def test_poner_el_responsable_de_un_dia_por_la_api(monkeypatch, lima):
    from minka import acciones, api_agenda

    e = serie(version=4, actualizado_por=7)
    propagados = []

    class S:
        commits = 0

        async def get(self, _m, pk):
            return e if pk == 75 else None

        async def commit(self):
            S.commits += 1

        async def refresh(self, _o):
            return None

    async def valido(_uid):
        return None

    async def propagar(entidad):
        propagados.append(entidad)

    async def serializar(_s, eventos):
        return {x.id: {"id": x.id, "ocurrencias": x.ocurrencias, "version": x.version} for x in eventos}

    monkeypatch.setattr(acciones, "responsable_valido", valido)
    monkeypatch.setattr(svc, "propagar", propagar)
    monkeypatch.setattr(svc, "serializar_eventos", serializar)
    u = SimpleNamespace(id=8, rol="asesor")
    monkeypatch.setattr(api_agenda, "_puede_escribir", lambda _u: None)
    r = asyncio.run(api_agenda.ocurrencia(75, api_agenda.OcurrenciaEntrada(fecha="2026-11-18", responsable_id=10), u, S()))
    assert r["ocurrencias"] == {"2026-11-18": {"responsable_id": 10}} and r["version"] == 5
    assert e.responsable_id == 11 and e.actualizado_por == 8 and propagados == ["evento:75"]
    # Lo mismo otra vez no es un cambio: ni versión ni avisos.
    asyncio.run(api_agenda.ocurrencia(75, api_agenda.OcurrenciaEntrada(fecha="2026-11-18", responsable_id=10), u, S()))
    assert e.version == 5 and propagados == ["evento:75"] and S.commits == 1
