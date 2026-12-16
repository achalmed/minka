"""Reemplazar una reunión por otra: la revisión de cada documento y el texto nuevo (minka/reemplazo.py). Puras."""

from datetime import date, time

from minka import reemplazo as rz
from minka.agenda_detectada import detectar

REF = date(2026, 12, 10)
FORO = ("Tengo el agrado de invitarle al Foro con trabajadores municipales que se realizará el sábado 19 de "
        "diciembre de 2026, a las 9:00 a. m., en el auditorio de la municipalidad.")


def _det(texto=FORO):
    return detectar(texto, REF)


def test_detectar_guarda_el_texto_tal_cual():
    d = _det()[0]
    assert (d.fecha_txt, d.hora_txt, d.nombre_txt) == ("sábado 19 de diciembre de 2026", "a las 9:00 a. m.", "Foro")


def test_tema_de():
    assert rz.tema_de("Reunión magisterial") == "reunion"
    assert rz.tema_de("Foro con trabajadores municipales") == "foro"
    assert rz.tema_de("Mesa técnica del agua") == "mesa"
    assert rz.tema_de("Almuerzo") is None
    assert rz.nombre_de_actividad("Reunión magisterial") == "reunión"


def test_coincide_sin_alerta():
    r = rz.revisar(_det(), date(2026, 12, 19), time(9, 0), "foro")
    assert not rz.alerta(r)
    assert rz.accion_sugerida(False, "borrador", r) == "mantener"


def test_otro_tema_el_mismo_dia():
    r = rz.revisar(_det(), date(2026, 12, 19), time(9, 0), "reunion")
    assert r["otro_tema"] and not r["otra_fecha"] and not r["otra_hora"]
    assert "Foro" in r["motivo"]


def test_otra_fecha_y_otra_hora():
    r = rz.revisar(_det(), date(2026, 12, 21), time(10, 0), "foro")
    assert r["otra_fecha"] and "sábado 19 de diciembre" in r["motivo"]
    r = rz.revisar(_det(), date(2026, 12, 19), time(10, 0), "foro")
    assert r["otra_hora"] and not r["otra_fecha"]


def test_sin_nada_detectado_no_alerta():
    r = rz.revisar(detectar("Remito el informe solicitado.", REF), date(2026, 12, 19), None, "foro")
    assert r["anuncia"] is None and not rz.alerta(r)


def test_accion_segun_tramite():
    otra_fecha = {"otra_fecha": True}
    otro_tema = {"otro_tema": True}
    assert rz.accion_sugerida(False, "borrador", otra_fecha) == "reescribir"
    assert rz.accion_sugerida(False, "borrador", otro_tema) == "archivar"     # un borrador de otro asunto no se reutiliza
    assert rz.accion_sugerida(True, "por_firmar", otro_tema) == "corregir"    # numerado: se corrige en él mismo
    assert rz.accion_sugerida(True, "firmado", otra_fecha) == "corregir"
    assert rz.accion_sugerida(True, "enviado", otra_fecha) == "precisar"
    assert rz.accion_sugerida(True, "recibido", otro_tema) == "dejar_sin_efecto"


def test_reemplazos_fecha_hora_tema():
    r = rz.reemplazos_sugeridos(_det(), date(2026, 12, 21), time(15, 30), None, "reunión")
    assert r == [
        {"campo": "fecha", "de": "sábado 19 de diciembre de 2026", "a": "lunes 21 de diciembre de 2026"},
        {"campo": "hora", "de": "a las 9:00 a. m.", "a": "a las 3:30 p. m."},
        {"campo": "tema", "de": "Foro", "a": "Reunión"},
    ]


def test_reemplazos_solo_lo_que_difiere():
    assert rz.reemplazos_sugeridos(_det(), date(2026, 12, 19), time(9, 0), None, "foro") == []


def test_reemplazos_respetan_el_estilo():
    det = detectar("Reunión el 19/12/2026 de 9:00 a 11:00 horas.", REF)
    r = rz.reemplazos_sugeridos(det, date(2026, 12, 21), time(10, 0), time(12, 0), None)
    assert r == [{"campo": "fecha", "de": "19/12/2026", "a": "21/12/2026"},
                 {"campo": "hora", "de": "de 9:00 a 11:00 horas", "a": "de 10:00 a 12:00 horas"}]
    det = detectar("La reunión del 19 de diciembre a las 3 p. m.", REF)
    r = rz.reemplazos_sugeridos(det, date(2026, 12, 20), time(13, 0), None, None)
    assert r == [{"campo": "fecha", "de": "19 de diciembre", "a": "20 de diciembre"},
                 {"campo": "hora", "de": "a las 3 p. m.", "a": "a la 1:00 p. m."}]


def test_hora_texto():
    assert rz.hora_texto(time(12, 0)) == "12:00 m."
    assert rz.hora_texto(time(0, 30)) == "12:30 a. m."
    assert rz.hora_texto(time(18, 5), "horas") == "18:05 horas"


# --- La acción, con la sesión doble de test_eventos_temas ------------------------------------------------------------

import asyncio  # noqa: E402
from datetime import datetime, timezone  # noqa: E402
from types import SimpleNamespace  # noqa: E402

import pytest  # noqa: E402

from minka import acciones  # noqa: E402
from minka import tareas as svc  # noqa: E402
from minka.modelos import EventoAgenda, VinculoMinka  # noqa: E402

from test_eventos_temas import Sesion  # noqa: E402

FORO_INICIO = datetime(2026, 12, 19, 14, 0, tzinfo=timezone.utc)   # sábado 19, 9:00 en Lima


def _viejo(**kw):
    base = dict(id=9, titulo="Foro con trabajadores municipales", tipo="externa", estado="confirmado", inicio=FORO_INICIO,
                fin=None, todo_el_dia=False, lugar="Huanta", recurrencia=None, privado=False, version=3, origen="qillqa",
                externo_id="", actualizado_por=None, creado_por=1, responsable_id=None)
    return SimpleNamespace(**{**base, **kw})


def _entrada(**kw):
    base = dict(titulo="Reunión magisterial", descripcion="", tipo="externa", estado="confirmado", inicio=FORO_INICIO,
                fin=None, todo_el_dia=False, lugar="Huamanga", modalidad="presencial", enlace="", recurrencia=None,
                responsable_id=None, participantes=[], vinculos=[], version=3, recordatorio_minutos=None,
                recordatorios=None, privado=False, model_fields_set=set())
    return SimpleNamespace(**{**base, **kw})


@pytest.fixture
def entorno(monkeypatch):
    puestos: dict[str, list[str]] = {"evento:9": ["doc:620", "doc:621", "entrada:5", "tarea:2"]}

    async def vinculos(_s, origenes):
        return {o: list(puestos.get(o, [])) for o in origenes}

    async def poner(_s, origen, destinos, _uid):
        puestos[origen] = list(destinos)

    async def participantes(*_a, **_k):
        return None

    async def ficha(_s, e):
        return {"id": e.id, "titulo": e.titulo}

    monkeypatch.setattr(svc, "vinculos_de", vinculos)
    monkeypatch.setattr(svc, "poner_vinculos", poner)
    monkeypatch.setattr(acciones, "poner_participantes", participantes)
    monkeypatch.setattr(acciones, "ficha_evento", ficha)
    monkeypatch.setattr(acciones, "validar_evento", lambda _d: None)
    return puestos


def test_reemplazar_crea_el_nuevo_cancela_el_viejo_y_pasa_los_documentos(entorno):
    s, u, viejo = Sesion(), SimpleNamespace(id=3, rol="asesor"), _viejo()
    ficha = asyncio.run(acciones.reemplazar_evento(s, viejo, _entrada(), "El diputado cambió el foro", False, u))
    nuevo = next(x for x in s.agregados if isinstance(x, EventoAgenda))
    assert ficha["titulo"] == "Reunión magisterial" and nuevo.estado == "confirmado"
    assert viejo.estado == "cancelado" and viejo.version == 4
    assert entorno[f"evento:{nuevo.id}"] == ["doc:620", "doc:621", "entrada:5"]
    assert entorno["evento:9"] == ["tarea:2"]
    citas = {(v.origen, v.destino): v.datos for v in s.agregados if isinstance(v, VinculoMinka)}
    assert citas[(f"evento:{nuevo.id}", "evento:9")]["reemplazo"] == "a"
    assert citas[("evento:9", f"evento:{nuevo.id}")]["reemplazo"] == "por"
    assert citas[("evento:9", f"evento:{nuevo.id}")]["motivo"] == "El diputado cambió el foro"
    # Sin avisar: solo la bitácora; nada al chat ni a Telegram.
    assert [x.tipo for x in s.salidas()] == ["bitacora.nueva"] and s.commits == 1


def test_reemplazar_avisando(entorno, monkeypatch):
    async def sin_recibidos(*_a, **_k):
        return None

    monkeypatch.setattr(svc, "anunciar_recibidos", sin_recibidos)
    s, u = Sesion(), SimpleNamespace(id=3, rol="asesor")
    asyncio.run(acciones.reemplazar_evento(s, _viejo(), _entrada(), "Cambio", True, u))
    assert {"evento.cancelado", "evento.creado"} <= {x.tipo for x in s.salidas()}


def test_reemplazar_un_reservado_no_avisa_aunque_se_pida(entorno):
    s, u = Sesion(), SimpleNamespace(id=3, rol="asesor")
    asyncio.run(acciones.reemplazar_evento(s, _viejo(privado=True), _entrada(), "Cambio", True, u))
    nuevo = next(x for x in s.agregados if isinstance(x, EventoAgenda))
    assert nuevo.privado and [x.tipo for x in s.salidas()] == ["bitacora.nueva"]


def test_reemplazar_rechaza(entorno):
    u = SimpleNamespace(id=3, rol="asesor")
    for viejo, entrada, motivo in ((_viejo(), _entrada(), " "), (_viejo(estado="cancelado"), _entrada(), "x"),
                                   (_viejo(recurrencia={"frecuencia": "semanal"}), _entrada(), "x"),
                                   (_viejo(version=4), _entrada(), "x")):
        with pytest.raises(acciones.Rechazo):
            asyncio.run(acciones.reemplazar_evento(Sesion(), viejo, entrada, motivo, False, u))


class _Docs:
    def __init__(self, fichas):
        self._f = fichas

    async def fichas(self, ids):
        return {i: self._f[i] for i in ids if i in self._f}


def test_documentos_del_evento_alerta_y_accion(entorno, monkeypatch):
    nuevo = _viejo(id=50, titulo="Reunión magisterial", inicio=datetime(2026, 12, 19, 15, 0, tzinfo=timezone.utc))
    entorno["evento:50"] = ["doc:620", "doc:608", "doc:700"]
    fichas = {
        620: {"id": 620, "numero": None, "mostrado": "Borrador", "asunto": "Invitación al foro", "estado": "BORRADOR",
              "fecha_campo": "2026-12-12", "texto": FORO},
        608: {"id": 608, "numero": 281, "mostrado": "OF-0281", "asunto": "Reunión", "estado": "ENVIADO",
              "fecha_campo": "2026-12-12",
              "texto": "Le invito a la reunión del lunes 14 de diciembre de 2026 a las 10:00 a. m."},
        700: {"id": 700, "numero": None, "mostrado": "Borrador", "asunto": "x", "estado": "BORRADOR",
              "fecha_campo": "2026-12-12", "texto": "Reunión magisterial el sábado 19 de diciembre a las 10:00 a. m."},
    }
    monkeypatch.setattr(acciones, "opcional", lambda _n: _Docs(fichas))

    async def situaciones(destinos):
        return {"doc:608": {"clave": "enviado", "texto": "Enviado"}}

    monkeypatch.setattr(svc, "situaciones_de", situaciones)
    r = asyncio.run(acciones.documentos_del_evento(Sesion(), nuevo))
    por = {d["doc_id"]: d for d in r["documentos"]}
    assert r["alertas"] == 2 and [d["doc_id"] for d in r["documentos"]][-1] == 700
    assert por[620]["accion"] == "archivar" and por[620]["revision"]["otro_tema"]   # foro: borrador de otro asunto
    assert por[608]["accion"] == "precisar" and por[608]["entregado"] and por[608]["revision"]["otra_fecha"]
    assert {"campo": "fecha", "de": "lunes 14 de diciembre de 2026", "a": "sábado 19 de diciembre de 2026"} in por[608]["reemplazos"]
    assert por[700]["accion"] == "mantener" and not por[700]["alerta"]
    assert r["evento"]["hora"] == "10:00" and r["evento"]["nombre"] == "reunión"
