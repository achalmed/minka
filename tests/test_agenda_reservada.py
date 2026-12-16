"""Una actividad reservada (2026-12-09, Edison: «que no mandes mensajes a Telegram hasta que yo active a público»):
mientras lo esté, no sale ningún aviso y solo la ven su autor y su responsable. Publicarla la anuncia por primera vez.
Sin base: la sesión es el doble de `test_eventos_temas`."""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace

from minka import acciones
from minka import tareas as svc
from minka.modelos import EventoAgenda

from test_eventos_temas import Sesion, evento


# --- Mientras está reservada no sale nada -----------------------------------------------------------------------------


def test_una_actividad_reservada_no_se_anuncia_al_crearla():
    for estado in ("propuesto", "confirmado"):
        s = Sesion()
        asyncio.run(svc.anunciar_evento(s, evento(estado=estado, privado=True), SimpleNamespace(id=3)))
        assert not s.salidas(), estado


def test_la_misma_actividad_sin_reservar_si_se_anuncia():
    s = Sesion()
    asyncio.run(svc.anunciar_evento(s, evento(privado=False), SimpleNamespace(id=3)))
    assert [e.tipo for e in s.salidas()] == ["evento.solicitado"]


def test_reprogramar_una_reservada_no_avisa_a_nadie():
    otra_hora = datetime(2026, 12, 17, 13, 0, tzinfo=timezone.utc)
    e = evento(estado="confirmado", privado=True, version=2, inicio=otra_hora)
    s = Sesion()
    emitido = svc.emitir_cambio_evento(s, e, "confirmado", datetime(2026, 12, 15, 14, 0, tzinfo=timezone.utc),
                                       SimpleNamespace(id=3))
    assert emitido is None and not s.salidas()


def test_cambiar_de_estado_una_reservada_tampoco_avisa():
    e = evento(estado="cancelado", privado=True, version=2)
    s = Sesion()
    assert svc.emitir_cambio_evento(s, e, "confirmado", None, SimpleNamespace(id=3)) is None
    assert not s.salidas()


def test_sin_reservar_reprogramar_si_avisa():
    """El contraste: la misma reprogramación, publicada, sí sale."""
    otra_hora = datetime(2026, 12, 17, 13, 0, tzinfo=timezone.utc)
    e = evento(estado="confirmado", privado=False, version=2, inicio=otra_hora)
    s = Sesion()
    emitido = svc.emitir_cambio_evento(s, e, "confirmado", datetime(2026, 12, 15, 14, 0, tzinfo=timezone.utc),
                                       SimpleNamespace(id=3))
    assert emitido == "evento.reprogramado" and [x.tipo for x in s.salidas()] == ["evento.reprogramado"]


# --- Quién la ve ------------------------------------------------------------------------------------------------------


def _sql(condicion) -> str:
    return str(condicion.compile(compile_kwargs={"literal_binds": True}))


def test_sin_cuenta_solo_se_ve_lo_publicado():
    assert _sql(acciones.visibles_para(None)) == "agenda_eventos.privado IS false"


def test_con_cuenta_se_ve_ademas_lo_reservado_propio():
    sql = _sql(acciones.visibles_para(7))
    assert "agenda_eventos.privado IS false" in sql
    assert "agenda_eventos.creado_por = 7" in sql
    assert "agenda_eventos.responsable_id = 7" in sql


def test_el_interruptor_muestra_todo_sin_mirar_cuenta_ni_privado():
    """Con el interruptor del despacho (2026-12-14) la condición no filtra por `privado` ni por la cuenta:
    todo el equipo ve lo reservado, aunque no lo haya creado. Es solo visibilidad de lectura."""
    sql = _sql(acciones.visibles_para(7, todas=True)).lower()
    assert "privado" not in sql
    assert "creado_por" not in sql


# --- El interruptor ---------------------------------------------------------------------------------------------------


def _nuevo(**kw) -> EventoAgenda:
    base = dict(id=9, titulo="Reunión en San Miguel", tipo="externa", estado="confirmado",
                inicio=datetime(2026, 12, 17, 14, 0, tzinfo=timezone.utc), lugar="San Miguel", descripcion="",
                todo_el_dia=False, responsable_id=None, recurrencia=None, creado_por=3, privado=True, version=1)
    e = EventoAgenda()
    for k, v in {**base, **kw}.items():
        setattr(e, k, v)
    return e


def test_publicarla_la_anuncia_por_primera_vez(monkeypatch):
    s, e = Sesion(), _nuevo()
    puestos = []
    monkeypatch.setattr(acciones, "ficha_evento", _ficha)
    monkeypatch.setattr(svc, "propagar", lambda ent: _anotar(puestos, ent))
    asyncio.run(acciones.reservar_evento(s, e, False, SimpleNamespace(id=3, rol="asesor")))
    assert e.privado is False
    assert [x.tipo for x in s.salidas()] == ["evento.creado"]
    assert s.salidas()[0].datos["clave"] == "evento:9:publicado"
    # Sin refrescar tras el commit, armar la ficha lee la base fuera de contexto y responde 500 (2026-12-09)
    assert getattr(s, "refrescos", 0) == 1
    # Mientras estuvo reservada su tarjeta del grupo no se movió: al publicarla se pone al día (2026-12-09)
    assert puestos == ["evento:9"]


def test_quien_no_la_creo_ni_la_tiene_a_cargo_no_la_publica(monkeypatch):
    monkeypatch.setattr(acciones, "ficha_evento", _ficha)
    try:
        asyncio.run(acciones.reservar_evento(Sesion(), _nuevo(), False, SimpleNamespace(id=8, rol="asesor")))
    except acciones.SinPermiso:
        return
    raise AssertionError("debió rechazar a quien no es su autor ni su responsable")


def test_publicar_lo_ya_publicado_no_vuelve_a_anunciar(monkeypatch):
    s = Sesion()
    monkeypatch.setattr(acciones, "ficha_evento", _ficha)
    asyncio.run(acciones.reservar_evento(s, _nuevo(privado=False), False, SimpleNamespace(id=3, rol="asesor")))
    assert not s.salidas()


async def _ficha(sesion, e):
    return {"id": e.id, "privado": e.privado}


# --- Lo que ya está en el grupo no se mueve ---------------------------------------------------------------------------


def test_una_reservada_no_propaga_y_su_tarjeta_del_grupo_se_queda_quieta(monkeypatch):
    """El hueco del 2026-12-09: mover una reservada no mandaba aviso nuevo, pero sí editaba la leyenda de su tarjeta
    en Telegram, así que el grupo veía el cambio igual."""
    puestos = []
    monkeypatch.setattr(svc, "opcional", lambda _n: SimpleNamespace(propagar=lambda e: _anotar(puestos, e)))
    monkeypatch.setattr(svc, "_reservada", _es_reservada({9: True, 10: False}))
    asyncio.run(svc.propagar("evento:9"))
    assert puestos == [], "una reservada no debe mover su tarjeta del grupo"
    asyncio.run(svc.propagar("evento:10"))
    assert puestos == ["evento:10"]


def test_una_tarea_propaga_siempre():
    """La guarda es solo de actividades: una tarea no tiene por qué consultarse."""
    assert asyncio.run(svc._reservada("tarea:3")) is False
    assert asyncio.run(svc._reservada("evento:sin-numero")) is False


def _anotar(donde, entidad):
    async def _hecho():
        donde.append(entidad)
    return _hecho()


def _es_reservada(tabla):
    async def _consulta(entidad):
        return tabla.get(int(entidad.split(":")[1]), False) if entidad.startswith("evento:") else False
    return _consulta


# --- Lo detectado en un oficio nuestro no es una solicitud (2026-12-15) ------------------------------------------------
def test_lo_detectado_en_un_oficio_propio_no_sale_como_solicitud():
    s = Sesion()
    asyncio.run(svc.anunciar_evento(s, evento(privado=False, origen="detectado", externo_id="doc:652:x"), SimpleNamespace(id=3)))
    assert not s.salidas()


def test_lo_detectado_en_un_recibido_si_sale_como_solicitud():
    s = Sesion()
    asyncio.run(svc.anunciar_evento(s, evento(privado=False, origen="detectado", externo_id="entrada:265:x"), SimpleNamespace(id=3)))
    assert [e.tipo for e in s.salidas()] == ["evento.solicitado"]
