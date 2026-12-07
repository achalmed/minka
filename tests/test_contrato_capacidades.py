"""Lo que el bot del chat y de Telegram hace por «tareas.v1» y «agenda.v1» (2026-11-10): crear, completar, comentar,
asignar y cambiar el plazo de una tarea; solicitar, confirmar, rechazar, reprogramar y cancelar una reunión; y sus
lecturas. Cada función hace lo mismo que la pantalla (`minka/acciones.py`) y rechaza con un mensaje para la persona.
Sin base ni red: la sesión es un doble que guarda lo que se anota y responde por modelo y por tabla."""
import asyncio
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException

import minka.db
from minka import acciones
from minka import contrato
from minka import programacion
from minka import tareas as svc
from minka import tareas_automaticas
from minka.modelos import EventoAgenda, SalidaMinka, Tarea, TareaComentario

LIMA = ZoneInfo("America/Lima")

CUENTAS = {
    3: {"id": 3, "usuario": "ana", "nombre_completo": "Ana Quispe", "rol": "asesor", "activo": True},
    5: {"id": 5, "usuario": "luis", "nombre_completo": "Luis Ramos", "rol": "asesor", "activo": True},
    8: {"id": 8, "usuario": "visita", "nombre_completo": "Cuenta de visita", "rol": "invitado", "activo": True},
    9: {"id": 9, "usuario": "antes", "nombre_completo": "Cuenta retirada", "rol": "asesor", "activo": False},
}


class Resultado:
    def __init__(self, filas):
        self.filas = filas

    def scalars(self):
        return self

    def all(self):
        return self.filas

    def first(self):
        return self.filas[0] if self.filas else None

    def scalar_one(self):
        return 0


class Sesion:
    """Lo que se pide (`get`), lo que se anota (`add`) y, por tabla, lo que devuelve una consulta."""

    def __init__(self, objetos: dict | None = None, tablas: dict | None = None):
        self.objetos, self.tablas = objetos or {}, tablas or {}
        self.agregados, self.pedidos, self.consultas, self.commits = [], [], [], 0

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_a):
        return False

    async def get(self, modelo, pk, with_for_update=False):
        self.pedidos.append((modelo.__name__, pk, with_for_update))
        return self.objetos.get((modelo.__name__, pk))

    def add(self, obj):
        if getattr(obj, "id", 0) is None:
            obj.id = 40 + len(self.agregados)
        self.agregados.append(obj)

    async def flush(self):
        return None

    async def refresh(self, _obj):
        return None

    async def commit(self):
        self.commits += 1

    async def execute(self, consulta):
        self.consultas.append(consulta)
        if not hasattr(consulta, "get_final_froms"):  # un DELETE
            return Resultado([])
        tabla = consulta.get_final_froms()[0].name
        anotados = [x for x in self.agregados if getattr(x, "__tablename__", None) == tabla]
        return Resultado(list(self.tablas.get(tabla, [])) + anotados)

    def salidas(self, tipo=None):
        return [x for x in self.agregados if isinstance(x, SalidaMinka) and (tipo is None or x.tipo == tipo)]

    def del_bus(self):
        return [x for x in self.salidas() if x.tipo != "aviso.nuevo"]

    def campanas(self):
        return [(x.datos["usuario_id"], x.datos["texto"]) for x in self.salidas("aviso.nuevo")]

    def historial(self):
        return [(c.texto, bool(c.sistema)) for c in self.agregados if isinstance(c, TareaComentario)]


def tarea(**kw):
    base = dict(id=7, titulo="Responder al gremio de transportistas", descripcion="", estado="en_curso", prioridad="normal",
                importante=False, responsable_id=3, creado_por=5, origen="qillqa", version=2, vence_en=None, con_hora=False,
                cerrada_en=None, cerrada_por=None)
    return SimpleNamespace(**{**base, **kw})


def evento(**kw):
    base = dict(id=9, titulo="Reunión con la junta vecinal", descripcion="", tipo="externa", estado="confirmado",
                inicio=datetime(2026, 11, 20, 10, 0, tzinfo=LIMA), fin=datetime(2026, 11, 20, 11, 30, tzinfo=LIMA),
                todo_el_dia=False, lugar="Local comunal", recurrencia=None, responsable_id=None, version=4,
                actualizado_por=5, origen="qillqa", externo_id="", recordatorio_avisado_en="ayer", recordatorios_avisados=["x"],
                puesta_en_calendario=False)
    return SimpleNamespace(**{**base, **kw})


class Identidad:
    async def cuenta(self, uid):
        return CUENTAS.get(uid)


@pytest.fixture
def mundo(monkeypatch):
    """El contrato con la sesión doble y sin vecinos: identidad de cuentas inventadas y fichas mínimas."""
    m = SimpleNamespace(s=Sesion(), propagados=[], vinculos=[], sincronizadas=0)

    async def propagar(entidad):
        m.propagados.append(entidad)

    async def poner_vinculos(_sesion, origen, destinos, _uid):
        m.vinculos.append((origen, list(destinos)))

    async def nombres_usuarios(_sesion, ids):
        return {i: CUENTAS[i]["nombre_completo"] for i in ids if i in CUENTAS}

    async def serializar_tareas(_sesion, tareas):
        return [{"id": t.id, "titulo": t.titulo, "estado": t.estado, "responsable_id": t.responsable_id,
                 "vence_en": t.vence_en.isoformat() if t.vence_en else None, "con_hora": bool(t.con_hora),
                 "version": getattr(t, "version", None)} for t in tareas]

    async def serializar_eventos(_sesion, eventos):
        return {e.id: {"id": e.id, "titulo": e.titulo, "tipo": e.tipo, "estado": e.estado, "inicio": e.inicio.isoformat(),
                       "fin": e.fin.isoformat() if e.fin else None, "todo_el_dia": bool(e.todo_el_dia), "lugar": e.lugar,
                       "origen": e.origen, "version": e.version} for e in eventos}

    async def sincronizar(_sesion):
        m.sincronizadas += 1

    monkeypatch.setattr(svc, "identidad", Identidad())
    monkeypatch.setattr(svc, "propagar", propagar)
    monkeypatch.setattr(svc, "poner_vinculos", poner_vinculos)
    monkeypatch.setattr(svc, "nombres_usuarios", nombres_usuarios)
    monkeypatch.setattr(svc, "serializar_tareas", serializar_tareas)
    monkeypatch.setattr(svc, "serializar_eventos", serializar_eventos)
    monkeypatch.setattr(tareas_automaticas, "sincronizar", sincronizar)
    monkeypatch.setattr(minka.db, "SesionMinka", lambda: m.s)
    return m


def rechaza(corrutina, parte: str, tipo=ValueError):
    """La llamada se rechaza con `tipo` y un mensaje para la persona que contiene `parte`."""
    with pytest.raises(tipo) as e:
        asyncio.run(corrutina)
    assert parte in str(e.value), str(e.value)


# --- las superficies ---------------------------------------------------------------------------------------------------


def test_las_superficies_exponen_lo_nuevo_y_nada_mas():
    for nombre in ("crear_tarea", "completar", "comentar", "asignar", "cambiar_plazo", "detalle_tarea", "listar"):
        assert getattr(contrato.TAREAS_V1, nombre) is getattr(contrato, nombre)
    for nombre in ("solicitar", "confirmar", "rechazar", "reprogramar", "cancelar", "detalle_evento", "solicitudes",
                   "programacion_del_dia"):
        assert getattr(contrato.AGENDA_V1, nombre) is getattr(contrato, nombre)
    # Lo de antes sigue (el `crear` idempotente de las reglas y la lectura breve de lo por confirmar).
    assert contrato.TAREAS_V1.crear is contrato.crear and contrato.AGENDA_V1.por_confirmar is contrato.por_confirmar
    # Cada superficie, lo suyo: una orden de la agenda no se alcanza por «tareas.v1», ni un auxiliar privado.
    for ajeno in ("confirmar", "_dia_y_hora"):
        with pytest.raises(AttributeError):
            getattr(contrato.TAREAS_V1, ajeno)
    with pytest.raises(AttributeError):
        contrato.AGENDA_V1.completar


# --- las fechas que escribe una persona --------------------------------------------------------------------------------


def test_el_plazo_se_entiende_con_o_sin_hora():
    assert contrato._dia_y_hora("2026-11-20") == ("2026-11-20", None)
    assert contrato._dia_y_hora("2026-11-20 16:30") == ("2026-11-20", "16:30")
    assert contrato._dia_y_hora("2026-11-20T08:05") == ("2026-11-20", "08:05")
    assert contrato._dia_y_hora(date(2026, 11, 20)) == ("2026-11-20", None)
    assert contrato._dia_y_hora(datetime(2026, 11, 20, 9, 15)) == ("2026-11-20", "09:15")
    assert contrato._dia_y_hora(None) == contrato._dia_y_hora("") == (None, None)
    for malo in ("mañana", "20/11/2026", "2026-13-40", "2026-11-20 25:00"):
        with pytest.raises(ValueError, match="AAAA-MM-DD"):
            contrato._dia_y_hora(malo)


def test_el_momento_de_un_evento_dice_si_trae_hora():
    assert contrato._momento("2026-11-20 15:00", "el inicio") == (datetime(2026, 11, 20, 15, 0), True)
    assert contrato._momento("2026-11-20", "el inicio") == (datetime(2026, 11, 20), False)
    assert contrato._momento(date(2026, 11, 20), "el inicio") == (datetime(2026, 11, 20), False)
    con_zona = datetime(2026, 11, 20, 15, 0, tzinfo=LIMA)
    assert contrato._momento(con_zona, "el inicio") == (con_zona, True)
    for malo in ("", None, "el viernes", "2026-11-20 a las 3"):
        with pytest.raises(ValueError, match="No se entiende el inicio"):
            contrato._momento(malo, "el inicio")


def test_mover_de_dia_conserva_la_hora_que_el_evento_tenia():
    e = evento()
    assert contrato._reprogramacion(e, "2026-11-25", None, LIMA) == (datetime(2026, 11, 25, 10, 0), None, False)
    assert contrato._reprogramacion(e, "2026-11-25 16:00", "2026-11-25 17:00", LIMA) == (
        datetime(2026, 11, 25, 16, 0), datetime(2026, 11, 25, 17, 0), False)
    # Lo de todo el día sigue siendo de todo el día si solo se da la fecha; con hora, deja de serlo.
    dia = evento(todo_el_dia=True, inicio=datetime(2026, 11, 20, tzinfo=LIMA), fin=None)
    assert contrato._reprogramacion(dia, "2026-11-25", None, LIMA) == (datetime(2026, 11, 25), None, True)
    assert contrato._reprogramacion(dia, "2026-11-25 09:00", None, LIMA) == (datetime(2026, 11, 25, 9, 0), None, False)


# --- los rechazos, por la API con su código de siempre -----------------------------------------------------------------


def test_los_rechazos_salen_por_la_api_con_su_codigo():
    casos = [(acciones.SinPermiso("no puede"), 403, "no puede"), (acciones.NoExiste("no existe"), 404, "no existe"),
             (acciones.Modificado("tarea_modificada", "otra versión"), 409, {"codigo": "tarea_modificada", "mensaje": "otra versión"}),
             (acciones.Rechazo("no procede"), 422, "no procede")]
    for error, codigo, detalle in casos:
        with pytest.raises(HTTPException) as e:
            with acciones.como_http():
                raise error
        assert e.value.status_code == codigo and e.value.detail == detalle
    # Un fallo del programa no se disfraza de rechazo.
    with pytest.raises(KeyError):
        with acciones.como_http():
            raise KeyError("x")
    # Y por el contrato son lo que la regla pide: ValueError o PermissionError.
    assert issubclass(acciones.NoExiste, ValueError) and issubclass(acciones.Modificado, ValueError)
    assert issubclass(acciones.SinPermiso, PermissionError) and not issubclass(acciones.SinPermiso, ValueError)


# --- tareas: crear -----------------------------------------------------------------------------------------------------


def test_crear_una_tarea_para_otra_persona_avisa_y_cuenta_la_asignacion(mundo):
    ficha = asyncio.run(contrato.crear_tarea("  Llamar   al gremio de transportistas ", 3, responsable_id=5,
                                             vence="2026-11-20", descripcion="Antes de la reunión", vinculo="entrada:7"))
    (t,) = [x for x in mundo.s.agregados if isinstance(x, Tarea)]
    assert ficha == {"id": t.id, "titulo": "Llamar al gremio de transportistas", "estado": "por_hacer", "responsable_id": 5,
                     "vence_en": "2026-11-20T23:59:00-05:00", "con_hora": False, "version": None}
    assert (t.creado_por, t.origen, t.descripcion, t.prioridad) == (3, "qillqa", "Antes de la reunión", "normal")
    assert mundo.vinculos == [(f"tarea:{t.id}", ["entrada:7"])] and mundo.s.commits == 1
    assert mundo.s.campanas() == [(5, "Nueva tarea para usted: Llamar al gremio de transportistas")]
    (ev,) = mundo.s.del_bus()
    assert ev.tipo == "tarea.asignada" and ev.datos["entidad"] == f"tarea:{t.id}"
    assert ev.datos["clave"] == f"tarea:{t.id}:asignada:5" and ev.datos["usuario_id"] == 3
    assert ev.datos["datos"] == {"titulo": "Llamar al gremio de transportistas", "responsable_id": 5,
                                 "vence": t.vence_en.isoformat()}


def test_una_tarea_sin_responsable_es_de_quien_la_crea_y_no_se_avisa_a_si_mismo(mundo):
    ficha = asyncio.run(contrato.crear_tarea("Revisar el informe", 3, vence="2026-11-20 16:30"))
    assert ficha["responsable_id"] == 3 and ficha["vence_en"] == "2026-11-20T16:30:00-05:00" and ficha["con_hora"]
    assert mundo.s.campanas() == [] and [e.tipo for e in mundo.s.del_bus()] == ["tarea.asignada"]
    assert mundo.vinculos == [("tarea:40", [])]


def test_crear_una_tarea_rechaza_lo_que_no_procede_sin_escribir_nada(mundo):
    rechaza(contrato.crear_tarea("   ", 3), "Falta el título")
    rechaza(contrato.crear_tarea("x" * 1001, 3), "1000 caracteres")
    rechaza(contrato.crear_tarea("Revisar", 3, vinculo="el oficio de ayer"), "Vínculo no válido")
    rechaza(contrato.crear_tarea("Revisar", 3, vence="el viernes"), "No se entiende la fecha del plazo")
    rechaza(contrato.crear_tarea("Revisar", 3, responsable_id=9), "El responsable no es una cuenta activa")
    rechaza(contrato.crear_tarea("Revisar", 8), "solo puede consultar", PermissionError)
    rechaza(contrato.crear_tarea("Revisar", 99), "no existe o no está activa", PermissionError)
    rechaza(contrato.crear_tarea("Revisar", None), "no existe o no está activa", PermissionError)
    assert mundo.s.commits == 0 and not mundo.s.salidas()


# --- tareas: completar, comentar, asignar, cambiar el plazo ------------------------------------------------------------


def test_completar_deja_el_historial_avisa_a_quien_la_encargo_y_sube_la_version(mundo):
    t = tarea()
    mundo.s.objetos[("Tarea", 7)] = t
    ficha = asyncio.run(contrato.completar(7, 3))
    assert ficha["estado"] == "hecha" and ficha["version"] == 3 and t.cerrada_por == 3 and t.cerrada_en is not None
    assert mundo.s.pedidos == [("Tarea", 7, True)]  # con candado de fila: el contrato no trae la versión que leyó
    assert mundo.s.historial() == [("Estado: En curso → Hecha", True)]
    assert mundo.s.campanas() == [(5, "Tarea hecha por Ana Quispe: Responder al gremio de transportistas")]
    # El mismo hecho que la pantalla (2026-11-12): `tarea.completada`, con la versión nueva en la clave.
    (hecho,) = mundo.s.del_bus()
    assert hecho.tipo == "tarea.completada" and hecho.datos["entidad"] == "tarea:7"
    assert hecho.datos["clave"] == "tarea:7:completada:v3" and hecho.datos["usuario_id"] == 3
    assert hecho.datos["datos"] == {"titulo": "Responder al gremio de transportistas", "responsable_id": 3, "creado_por": 5,
                                    "vence": "", "estado": "hecha", "estado_anterior": "en_curso"}
    assert mundo.propagados == ["tarea:7"] and mundo.s.commits == 1


def test_completar_rechaza_lo_ya_cerrado_lo_automatico_y_lo_que_no_existe(mundo):
    mundo.s.objetos.update({("Tarea", 1): tarea(id=1, estado="hecha"), ("Tarea", 2): tarea(id=2, estado="cancelada"),
                            ("Tarea", 4): tarea(id=4, origen="automatica")})
    rechaza(contrato.completar(1, 3), "ya estaba hecha")
    rechaza(contrato.completar(2, 3), "está cancelada")
    rechaza(contrato.completar(4, 3), "tarea automática")
    rechaza(contrato.completar(77, 3), "La tarea no existe")
    rechaza(contrato.completar(None, 3), "Falta el número de la tarea")
    rechaza(contrato.completar(7, 8), "solo puede consultar", PermissionError)
    assert mundo.s.commits == 0 and not mundo.s.agregados and mundo.propagados == []


def test_comentar_es_el_avance_y_devuelve_el_detalle_con_el(mundo):
    mundo.s.objetos[("Tarea", 7)] = tarea(responsable_id=5, creado_por=5)
    detalle = asyncio.run(contrato.comentar(7, "  Ya se coordinó la fecha con el gremio ", 3))
    assert mundo.s.historial() == [("Ya se coordinó la fecha con el gremio", False)]
    (c,) = detalle["comentarios"]
    # `sistema` lo pone la base al insertar (su valor por defecto); aquí basta con que no sea una línea del historial.
    assert (c["texto"], c["usuario_id"], c["usuario"]) == ("Ya se coordinó la fecha con el gremio", 3, "Ana Quispe")
    assert not c["sistema"]
    assert detalle["id"] == 7 and mundo.s.commits == 1
    (hecho,) = mundo.s.del_bus()   # `tarea.comentada`, uno por comentario (su id en la clave)
    assert hecho.tipo == "tarea.comentada" and hecho.datos["clave"] == f"tarea:7:comentario:{c['id']}"
    assert hecho.datos["datos"]["texto"] == "Ya se coordinó la fecha con el gremio" and hecho.datos["datos"]["autor_id"] == 3
    # Responsable y quien la encargó son la misma cuenta: una sola campana.
    assert mundo.s.campanas() == [(5, "Ana Quispe comentó «Responder al gremio de transportistas»: "
                                      "Ya se coordinó la fecha con el gremio")]


def test_comentar_rechaza_el_texto_vacio_o_enorme(mundo):
    mundo.s.objetos[("Tarea", 7)] = tarea()
    rechaza(contrato.comentar(7, "   ", 3), "Falta el texto del avance")
    rechaza(contrato.comentar(7, "x" * 5001, 3), "5000 caracteres")
    rechaza(contrato.comentar(77, "Listo", 3), "La tarea no existe")
    rechaza(contrato.comentar(7, "Listo", 8), "solo puede consultar", PermissionError)
    assert mundo.s.commits == 0 and not mundo.s.agregados


def test_reabrir_vuelve_a_por_hacer_deja_el_historial_y_lo_cuenta(mundo, monkeypatch):
    for estado, etiqueta in (("hecha", "Hecha"), ("cancelada", "Cancelada")):
        mundo.s = Sesion()
        monkeypatch.setattr(minka.db, "SesionMinka", lambda: mundo.s)
        t = tarea(estado=estado, cerrada_por=5, cerrada_en="ayer")
        mundo.s.objetos[("Tarea", 7)] = t
        ficha = asyncio.run(contrato.reabrir("7", 3))
        assert ficha["estado"] == "por_hacer" and ficha["version"] == 3 and t.cerrada_en is None and t.cerrada_por is None
        assert mundo.s.pedidos == [("Tarea", 7, True)] and mundo.s.commits == 1
        assert mundo.s.historial() == [(f"Estado: {etiqueta} → Por hacer", True)]
        (hecho,) = mundo.s.del_bus()
        assert hecho.tipo == "tarea.reabierta" and hecho.datos["clave"] == "tarea:7:reabierta:v3"
        assert (hecho.datos["datos"]["estado"], hecho.datos["datos"]["estado_anterior"]) == ("por_hacer", estado)
    assert contrato.TAREAS_V1.reabrir is contrato.reabrir


def test_reabrir_rechaza_lo_abierto_lo_automatico_y_lo_que_no_existe(mundo):
    mundo.s.objetos.update({("Tarea", 7): tarea(), ("Tarea", 4): tarea(id=4, estado="hecha", origen="automatica")})
    rechaza(contrato.reabrir(7, 3), "La tarea no está cerrada: sigue «En curso»")
    rechaza(contrato.reabrir(4, 3), "Es una tarea automática")
    rechaza(contrato.reabrir(77, 3), "La tarea no existe")
    rechaza(contrato.reabrir(None, 3), "Falta el número de la tarea")
    rechaza(contrato.reabrir(7, 8), "solo puede consultar", PermissionError)
    assert mundo.s.commits == 0 and not mundo.s.agregados and mundo.propagados == []


@pytest.mark.parametrize("antes, despues, tipo", [
    ("en_curso", "hecha", "tarea.completada"), ("cancelada", "hecha", "tarea.completada"),
    ("hecha", "en_curso", "tarea.reabierta"), ("cancelada", "en_espera", "tarea.reabierta"),
    ("por_hacer", "en_curso", None), ("en_curso", "cancelada", None), ("hecha", "cancelada", None), ("hecha", "hecha", None)])
def test_la_pantalla_cuenta_lo_mismo_que_el_bot_al_mover_una_tarea(mundo, antes, despues, tipo):
    """`acciones.cambiar_tarea` es el camino de la web (PUT /api/tareas/N) y del contrato: lo emite ahí, no en la orden."""
    from minka.api_tareas import TareaCambio

    t = tarea(estado=antes)
    asyncio.run(acciones.cambiar_tarea(mundo.s, t, TareaCambio(estado=despues), SimpleNamespace(id=3, nombre_completo="Ana Quispe", rol="asesor")))
    assert [h.tipo for h in mundo.s.del_bus()] == ([tipo] if tipo else [])


def _quien():
    return SimpleNamespace(id=3, nombre_completo="Ana Quispe", rol="asesor")


def test_el_cambio_de_un_evento_desde_la_ficha_cuenta_lo_mismo_que_la_orden():
    """`svc.emitir_cambio_evento` lo llaman `acciones` (bot y botones) y el PUT de la ficha: lo cancelado, lo descartado
    y lo que cambió de fecha; nada si solo cambió el título o el lugar."""
    s = Sesion()
    inicio = datetime(2026, 11, 20, 10, 0, tzinfo=LIMA)
    e = evento(estado="cancelado", inicio=inicio + timedelta(days=1), version=6)
    assert svc.emitir_cambio_evento(s, e, "confirmado", inicio, _quien()) == "evento.estado"   # el estado gana a mover
    e = evento(estado="descartado", version=6)
    assert svc.emitir_cambio_evento(s, e, "propuesto", None, _quien()) == "evento.descartado"
    e = evento(inicio=inicio + timedelta(hours=2), version=6)
    assert svc.emitir_cambio_evento(s, e, "confirmado", inicio, _quien()) == "evento.reprogramado"
    assert svc.emitir_cambio_evento(s, evento(version=6), "confirmado", inicio, _quien()) is None          # misma fecha
    assert svc.emitir_cambio_evento(s, evento(estado="suspendido", inicio=inicio + timedelta(days=2)), "suspendido", inicio,
                                    _quien()) is None                                                    # lo inactivo no
    assert svc.emitir_cambio_evento(s, evento(estado="cancelado"), "cancelado", None, _quien()) is None  # ya lo estaba
    assert [x.datos["clave"] for x in s.salidas()] == ["evento:9:cancelado:v6", "evento:9:estado:v6", "evento:9:descartado:v6", "evento:9:reprogramado:v6"]
    assert s.salidas()[3].datos["datos"]["inicio_anterior"] == "2026-11-20T10:00:00-05:00"


def test_asignar_deja_el_historial_avisa_y_emite_la_asignacion(mundo):
    t = tarea()
    mundo.s.objetos[("Tarea", 7)] = t
    ficha = asyncio.run(contrato.asignar(7, 5, 3))
    assert ficha["responsable_id"] == 5 and ficha["version"] == 3 and t.estado == "en_curso"
    assert mundo.s.historial() == [("Responsable: Luis Ramos", True)]
    assert mundo.s.campanas() == [(5, "Nueva tarea para usted: Responder al gremio de transportistas")]
    (ev,) = mundo.s.del_bus()
    assert ev.tipo == "tarea.asignada" and ev.datos["clave"] == "tarea:7:asignada:5" and ev.datos["usuario_id"] == 3
    assert mundo.s.pedidos == [("Tarea", 7, True)] and mundo.propagados == ["tarea:7"]


def test_asignar_rechaza_lo_que_daria_una_confirmacion_falsa(mundo):
    mundo.s.objetos.update({("Tarea", 7): tarea(), ("Tarea", 1): tarea(id=1, estado="hecha")})
    rechaza(contrato.asignar(7, 3, 5), "ya es la responsable")
    rechaza(contrato.asignar(1, 5, 3), "La tarea está hecha: se reabre antes de asignarla")
    rechaza(contrato.asignar(7, 9, 3), "El responsable no es una cuenta activa")
    rechaza(contrato.asignar(7, None, 3), "Falta a quién se asigna")
    rechaza(contrato.asignar(77, 5, 3), "La tarea no existe")
    assert mundo.s.commits == 0 and not mundo.s.agregados


def test_cambiar_el_plazo_con_hora_sin_hora_y_quitarlo(mundo):
    t = tarea()
    mundo.s.objetos[("Tarea", 7)] = t
    ficha = asyncio.run(contrato.cambiar_plazo(7, "2026-12-01 16:30", 3))
    assert ficha["vence_en"] == "2026-12-01T16:30:00-05:00" and ficha["con_hora"] and ficha["version"] == 3
    ficha = asyncio.run(contrato.cambiar_plazo(7, "2026-12-02", 3))
    assert ficha["vence_en"] == "2026-12-02T23:59:00-05:00" and not ficha["con_hora"]
    ficha = asyncio.run(contrato.cambiar_plazo(7, "", 3))
    assert ficha["vence_en"] is None and t.vence_en is None and ficha["version"] == 5
    # Como en la pantalla: el plazo no deja línea en el historial ni emite nada.
    assert mundo.s.agregados == [] and mundo.s.commits == 3 and mundo.propagados == ["tarea:7"] * 3


def test_cambiar_el_plazo_rechaza_la_fecha_ilegible_y_la_tarea_cerrada(mundo):
    mundo.s.objetos.update({("Tarea", 7): tarea(), ("Tarea", 2): tarea(id=2, estado="cancelada")})
    rechaza(contrato.cambiar_plazo(7, "pasado mañana", 3), "No se entiende la fecha del plazo")
    rechaza(contrato.cambiar_plazo(2, "2026-12-01", 3), "La tarea está cancelada")
    rechaza(contrato.cambiar_plazo(77, "2026-12-01", 3), "La tarea no existe")
    assert mundo.s.commits == 0


# --- tareas: lecturas --------------------------------------------------------------------------------------------------


def test_el_detalle_trae_avances_e_historial_y_un_invitado_puede_consultarlo(mundo):
    mundo.s.objetos[("Tarea", 7)] = tarea()
    mundo.s.tablas["tareas_comentarios"] = [
        SimpleNamespace(id=1, texto="Estado: Por hacer → En curso", sistema=True, usuario_id=5,
                        creado_en=datetime(2026, 11, 9, 15, 0, tzinfo=timezone.utc)),
        SimpleNamespace(id=2, texto="Se llamó al gremio", sistema=False, usuario_id=3, creado_en=None)]
    detalle = asyncio.run(contrato.detalle_tarea(7, 8))
    assert detalle["id"] == 7 and detalle["comentarios"] == [
        {"id": 1, "texto": "Estado: Por hacer → En curso", "sistema": True, "usuario_id": 5, "usuario": "Luis Ramos",
         "creado_en": "2026-11-09T15:00:00+00:00"},
        {"id": 2, "texto": "Se llamó al gremio", "sistema": False, "usuario_id": 3, "usuario": "Ana Quispe", "creado_en": None}]
    assert asyncio.run(contrato.detalle_tarea(7))["id"] == 7  # sin cuenta: una lectura del sistema
    rechaza(contrato.detalle_tarea(77), "La tarea no existe")
    rechaza(contrato.detalle_tarea(7, 99), "no existe o no está activa", PermissionError)
    assert mundo.s.commits == 0


def test_listar_traduce_cada_filtro_a_la_consulta_de_la_pantalla(mundo, monkeypatch):
    pedidos = []

    async def listar_tareas(_sesion, **kw):
        pedidos.append(kw)
        return [{"id": 1}]

    monkeypatch.setattr(acciones, "listar_tareas", listar_tareas)
    base = dict(vista="todas", propias_de=None, responsable_id=None, estado=None, q=None, por_vencer_dias=None, limite=50)
    assert asyncio.run(contrato.listar()) == [{"id": 1}] and pedidos[-1] == base
    asyncio.run(contrato.listar(vencidas=True))
    assert pedidos[-1] == {**base, "vista": "vencidas"}
    asyncio.run(contrato.listar(responsable_id=5, limite=9999))
    assert pedidos[-1] == {**base, "responsable_id": 5, "limite": 500}
    asyncio.run(contrato.listar(sin_responsable=True, limite=0))
    assert pedidos[-1] == {**base, "responsable_id": 0, "limite": 50}
    asyncio.run(contrato.listar(estado=" en_espera , en_curso "))
    assert pedidos[-1] == {**base, "estado": "en_espera,en_curso"}
    asyncio.run(contrato.listar(por_vencer_dias=0, q="  gremio "))
    assert pedidos[-1] == {**base, "por_vencer_dias": 0, "q": "gremio"}


def test_listar_rechaza_los_filtros_que_se_contradicen_o_no_existen(mundo):
    rechaza(contrato.listar(vencidas=True, por_vencer_dias=3), "no las dos a la vez")
    rechaza(contrato.listar(responsable_id=5, sin_responsable=True), "no las dos a la vez")
    rechaza(contrato.listar(estado="bloqueada"), "Estado desconocido: bloqueada")
    rechaza(contrato.listar(por_vencer_dias=-1), "de 0 (hoy) a 366")
    assert mundo.s.consultas == [] and mundo.sincronizadas == 0


def test_listar_arma_la_consulta_real_y_pone_al_dia_las_automaticas(mundo):
    assert asyncio.run(contrato.listar(sin_responsable=True, por_vencer_dias=3)) == []
    sql = str(mundo.s.consultas[-1])
    assert "tareas.responsable_id IS NULL" in sql and "tareas.vence_en >=" in sql and "tareas.vence_en <" in sql
    assert "tareas.estado IN" in sql and mundo.sincronizadas == 1 and mundo.s.commits == 0


# --- agenda: solicitar -------------------------------------------------------------------------------------------------


def test_solicitar_deja_la_reunion_por_confirmar_y_la_cuenta(mundo):
    ficha = asyncio.run(contrato.solicitar(" Reunión con  la junta vecinal ", "2026-11-20 15:00", 3, fin="2026-11-20 16:00",
                                           lugar="Local comunal", descripcion="Convoca: la junta", tipo="externa",
                                           vinculo="entrada:7"))
    (e,) = [x for x in mundo.s.agregados if isinstance(x, EventoAgenda)]
    assert ficha == {"id": e.id, "titulo": "Reunión con la junta vecinal", "tipo": "externa", "estado": "propuesto",
                     "inicio": "2026-11-20T15:00:00-05:00", "fin": "2026-11-20T16:00:00-05:00", "todo_el_dia": False,
                     "lugar": "Local comunal", "origen": "chat", "version": None,
                     "tipo_nombre": "Reunión o evento externo", "estado_nombre": "Por confirmar"}
    assert (e.creado_por, e.modalidad, e.recurrencia) == (3, "presencial", None)
    assert mundo.vinculos == [(f"evento:{e.id}", ["entrada:7"])] and mundo.s.commits == 1
    (ev,) = mundo.s.del_bus()
    assert ev.tipo == "evento.solicitado" and ev.datos["clave"] == f"evento:{e.id}:solicitado" and ev.datos["usuario_id"] == 3
    assert ev.datos["datos"] == {"titulo": "Reunión con la junta vecinal", "tipo": "externa",
                                 "tipo_nombre": "Reunión o evento externo", "inicio": "2026-11-20T15:00:00-05:00",
                                 "lugar": "Local comunal", "descripcion": "Convoca: la junta", "todo_el_dia": False}


def test_solicitar_con_solo_la_fecha_es_todo_el_dia(mundo):
    ficha = asyncio.run(contrato.solicitar("Visita al mercado", "2026-11-21", 3))
    assert ficha["todo_el_dia"] and ficha["inicio"] == "2026-11-21T00:00:00-05:00" and ficha["tipo"] == "otro"
    assert ficha["estado"] == "propuesto" and ficha["fin"] is None


def test_solicitar_rechaza_lo_que_no_procede_sin_escribir_nada(mundo):
    rechaza(contrato.solicitar("  ", "2026-11-20 15:00", 3), "Falta el título")
    rechaza(contrato.solicitar("x" * 301, "2026-11-20 15:00", 3), "300 caracteres")
    rechaza(contrato.solicitar("Reunión", "el viernes a las 3", 3), "No se entiende el inicio")
    rechaza(contrato.solicitar("Reunión", "2026-11-20 15:00", 3, fin="tarde"), "No se entiende el fin")
    rechaza(contrato.solicitar("Reunión", "2026-11-20 15:00", 3, fin="2026-11-20 14:00"), "El fin no puede ser anterior")
    rechaza(contrato.solicitar("Reunión", "2026-11-20 15:00", 3, tipo="fiesta"), "Tipo de evento desconocido: fiesta")
    rechaza(contrato.solicitar("Reunión", "2026-11-20 15:00", 3, modalidad="telepática"), "Modalidad desconocida")
    rechaza(contrato.solicitar("Reunión", "2026-11-20 15:00", 3, vinculo="oficio"), "Vínculo no válido")
    rechaza(contrato.solicitar("Reunión", "2026-11-20 15:00", 8), "solo puede consultar", PermissionError)
    assert mundo.s.commits == 0 and not mundo.s.agregados


# --- agenda: confirmar, rechazar, reprogramar, cancelar ----------------------------------------------------------------


def test_confirmar_pasa_la_solicitud_al_calendario_y_la_anuncia(mundo):
    e = evento(estado="propuesto")
    mundo.s.objetos[("EventoAgenda", 9)] = e
    ficha = asyncio.run(contrato.confirmar(9, 3))
    assert ficha["estado"] == "confirmado" and ficha["estado_nombre"] == "Confirmado" and ficha["version"] == 5
    assert e.actualizado_por == 3 and mundo.s.pedidos == [("EventoAgenda", 9, True)] and mundo.s.commits == 1
    (ev,) = mundo.s.del_bus()
    assert ev.tipo == "evento.creado" and ev.datos["entidad"] == "evento:9" and ev.datos["usuario_id"] == 3
    assert ev.datos["datos"] == {"titulo": "Reunión con la junta vecinal", "tipo": "externa",
                                 "inicio": "2026-11-20T10:00:00-05:00", "lugar": "Local comunal", "responsable_id": None,
                                 "repeticion": ""}


def test_confirmar_recupera_lo_rechazado_y_no_confirma_en_falso_lo_que_ya_esta(mundo):
    mundo.s.objetos.update({("EventoAgenda", 1): evento(id=1, estado="descartado"), ("EventoAgenda", 2): evento(id=2),
                            ("EventoAgenda", 4): evento(id=4, estado="cancelado")})
    assert asyncio.run(contrato.confirmar(1, 3))["estado"] == "confirmado"
    rechaza(contrato.confirmar(2, 3), "Ya está en el calendario (confirmado)")
    rechaza(contrato.confirmar(4, 3), "Ya está en el calendario (cancelado)")
    rechaza(contrato.confirmar(77, 3), "El evento no existe")
    rechaza(contrato.confirmar(1, 8), "solo puede consultar", PermissionError)
    assert mundo.s.commits == 1 and [x.tipo for x in mundo.s.del_bus()] == ["evento.creado"]


def test_rechazar_descarta_la_solicitud_y_el_motivo_no_se_guarda(mundo):
    e = evento(estado="propuesto", origen="chat")
    mundo.s.objetos[("EventoAgenda", 9)] = e
    antes = set(vars(e))
    ficha = asyncio.run(contrato.rechazar(9, 3, motivo="El titular estará de viaje"))
    assert ficha["estado"] == "descartado" and ficha["estado_nombre"] == "Descartado" and ficha["version"] == 5
    assert set(vars(e)) == antes and "viaje" not in repr(vars(e))  # no hay dónde guardarlo: no se inventa un campo
    (hecho,) = mundo.s.agregados
    assert hecho.tipo == "evento.descartado" and hecho.datos["clave"] == "evento:9:descartado:v5"
    assert (hecho.datos["datos"]["estado"], hecho.datos["datos"]["estado_anterior"]) == ("descartado", "propuesto")
    assert "viaje" not in repr(hecho.datos) and mundo.propagados == [] and mundo.s.commits == 1
    # Lo que ya está en el calendario no se rechaza: se cancela.
    mundo.s.objetos[("EventoAgenda", 2)] = evento(id=2)
    rechaza(contrato.rechazar(2, 3), "Solo se descarta lo que está por confirmar")
    rechaza(contrato.rechazar(77, 3), "El evento no existe")
    assert mundo.s.commits == 1


def test_reprogramar_cambia_solo_la_fecha_y_conserva_la_duracion(mundo):
    e = evento()
    mundo.s.objetos[("EventoAgenda", 9)] = e
    ficha = asyncio.run(contrato.reprogramar(9, "2026-11-25", None, 3))
    assert (ficha["inicio"], ficha["fin"]) == ("2026-11-25T10:00:00-05:00", "2026-11-25T11:30:00-05:00")
    assert ficha["version"] == 5 and not ficha["todo_el_dia"] and (e.titulo, e.lugar, e.estado) == (
        "Reunión con la junta vecinal", "Local comunal", "confirmado")
    assert e.recordatorio_avisado_en is None and e.recordatorios_avisados == []  # vuelve a avisar
    ficha = asyncio.run(contrato.reprogramar(9, "2026-11-26 16:00", None, 3))
    assert (ficha["inicio"], ficha["fin"]) == ("2026-11-26T16:00:00-05:00", "2026-11-26T17:30:00-05:00")
    ficha = asyncio.run(contrato.reprogramar(9, "2026-11-27 09:00", "2026-11-27 09:45", 3))
    assert (ficha["inicio"], ficha["fin"]) == ("2026-11-27T09:00:00-05:00", "2026-11-27T09:45:00-05:00")
    # Cada cambio de fecha, un `evento.reprogramado` con la fecha de antes (la versión en la clave: tres hechos).
    hechos = mundo.s.del_bus()
    assert [h.tipo for h in hechos] == ["evento.reprogramado"] * 3
    assert [h.datos["clave"] for h in hechos] == ["evento:9:reprogramado:v5", "evento:9:reprogramado:v6", "evento:9:reprogramado:v7"]
    assert (hechos[0].datos["datos"]["inicio_anterior"], hechos[0].datos["datos"]["inicio"]) == (
        "2026-11-20T10:00:00-05:00", "2026-11-25T10:00:00-05:00")
    # Los avisos del chat los pone al día Qillqa al recibir el hecho (2026-11-24): aquí no se editan mientras se retiran.
    assert mundo.propagados == [] and mundo.s.commits == 3
    assert mundo.s.pedidos == [("EventoAgenda", 9, True)] * 3


def test_reprogramar_rechaza_la_serie_lo_inactivo_y_las_fechas_que_no_cuadran(mundo):
    mundo.s.objetos.update({("EventoAgenda", 9): evento(), ("EventoAgenda", 1): evento(id=1, recurrencia={"cada": "semana"}),
                            ("EventoAgenda", 2): evento(id=2, estado="cancelado"),
                            ("EventoAgenda", 4): evento(id=4, estado="realizado")})
    rechaza(contrato.reprogramar(1, "2026-11-25", None, 3), "Es una serie de la agenda")
    rechaza(contrato.reprogramar(2, "2026-11-25", None, 3), "La actividad está como «cancelado»")
    rechaza(contrato.reprogramar(4, "2026-11-25", None, 3), "La actividad está como «realizado»")
    rechaza(contrato.reprogramar(9, "la otra semana", None, 3), "No se entiende la nueva fecha")
    rechaza(contrato.reprogramar(9, "2026-11-25 10:00", "2026-11-25 09:00", 3), "El fin no puede ser anterior")
    rechaza(contrato.reprogramar(77, "2026-11-25", None, 3), "El evento no existe")
    rechaza(contrato.reprogramar(9, "2026-11-25", None, 8), "solo puede consultar", PermissionError)
    assert mundo.s.commits == 0 and mundo.propagados == []


def test_una_solicitud_tambien_se_reprograma_y_sigue_por_confirmar(mundo):
    e = evento(estado="propuesto")
    mundo.s.objetos[("EventoAgenda", 9)] = e
    ficha = asyncio.run(contrato.reprogramar(9, "2026-11-28 08:00", None, 3))
    assert ficha["estado"] == "propuesto" and ficha["inicio"] == "2026-11-28T08:00:00-05:00"


def test_cancelar_lo_del_calendario_y_solo_eso(mundo):
    e = evento()
    mundo.s.objetos[("EventoAgenda", 9)] = e
    ficha = asyncio.run(contrato.cancelar(9, 3))
    assert ficha["estado"] == "cancelado" and ficha["estado_nombre"] == "Cancelado" and ficha["version"] == 5
    # Los avisos del chat los pone al día Qillqa al recibir el hecho (2026-11-24).
    assert e.actualizado_por == 3 and mundo.propagados == [] and mundo.s.commits == 1
    hecho, cambio = mundo.s.del_bus()
    assert cambio.tipo == "evento.estado" and cambio.datos["datos"] == hecho.datos["datos"]
    assert hecho.tipo == "evento.cancelado" and hecho.datos["clave"] == "evento:9:cancelado:v5"
    assert hecho.datos["datos"]["tipo"] == "externa" and hecho.datos["datos"]["estado_anterior"] == "confirmado"
    mundo.s.objetos.update({("EventoAgenda", 1): evento(id=1, estado="propuesto"), ("EventoAgenda", 2): evento(id=2, estado="realizado"),
                            ("EventoAgenda", 4): evento(id=4, recurrencia={"cada": "semana"})})
    rechaza(contrato.cancelar(9, 3), "ya estaba cancelado")
    rechaza(contrato.cancelar(1, 3), "Una solicitud no se cancela: se rechaza")
    rechaza(contrato.cancelar(2, 3), "ya se realizó")
    rechaza(contrato.cancelar(4, 3), "Es una serie de la agenda")
    rechaza(contrato.cancelar(77, 3), "El evento no existe")
    rechaza(contrato.cancelar(9, 99), "no existe o no está activa", PermissionError)
    assert mundo.s.commits == 1


# --- agenda: lecturas --------------------------------------------------------------------------------------------------


def test_el_detalle_del_evento_rechaza_lo_que_no_existe(mundo):
    mundo.s.objetos[("EventoAgenda", 9)] = evento(tipo="despacho", estado="suspendido")
    ficha = asyncio.run(contrato.detalle_evento(9))
    assert (ficha["id"], ficha["tipo_nombre"], ficha["estado_nombre"]) == (9, "Reunión en el despacho", "Suspendido")
    assert mundo.s.pedidos == [("EventoAgenda", 9, False)]  # una lectura no toma el candado
    rechaza(contrato.detalle_evento(77), "El evento no existe")
    rechaza(contrato.detalle_evento("nueve"), "Falta el número de la actividad")


def test_las_solicitudes_salen_con_sus_choques_y_si_ya_pasaron(mundo, monkeypatch):
    from minka import api_agenda

    ahora = datetime.now(timezone.utc)
    futura = evento(id=1, estado="propuesto", inicio=ahora + timedelta(days=2), fin=None)
    pasada = evento(id=2, estado="propuesto", inicio=ahora - timedelta(days=1), fin=None, tipo="otro")
    mundo.s.tablas["agenda_eventos"] = [pasada, futura]
    mirados = []

    async def choques(_sesion, e, _ficha):
        mirados.append(e.id)
        return [{"titulo": "Pleno", "grave": True}]

    monkeypatch.setattr(api_agenda, "_choques_de_solicitud", choques)
    fichas = asyncio.run(contrato.solicitudes())
    assert [(f["id"], f["pasado"], f["choques"], f["tipo_nombre"]) for f in fichas] == [
        (2, True, [], "Otro"), (1, False, [{"titulo": "Pleno", "grave": True}], "Reunión o evento externo")]
    assert mirados == [1] and mundo.s.commits == 0  # lo que ya pasó no se compara con la agenda


def test_la_programacion_del_dia_es_la_del_aviso_y_no_escribe(mundo, monkeypatch):
    pedidos = []

    async def del_dia(_sesion, dia=None):
        pedidos.append(dia)
        return {"fecha": "2026-11-12", "n": 1, "resumen": "09:00 Pleno", "actividades": [], "ruta": "/agenda"}

    monkeypatch.setattr(programacion, "del_dia", del_dia)
    assert asyncio.run(contrato.programacion_del_dia("2026-11-12"))["n"] == 1
    asyncio.run(contrato.programacion_del_dia())
    assert pedidos == [date(2026, 11, 12), None]
    rechaza(contrato.programacion_del_dia("el jueves"), "No se entiende la fecha")
    assert mundo.s.commits == 0 and not mundo.s.agregados


# --- el botón «Estado» de la tarjeta (2026-11-24) -----------------------------------------------------------------------


def _estado(mundo, e, estado):
    from minka import acciones

    mundo.s.objetos[("EventoAgenda", e.id)] = e
    return asyncio.run(acciones.cambiar_estado_evento(mundo.s, e, estado, _quien()))


def test_descartar_desde_la_tarjeta_no_avisa_a_nadie_mas_que_al_tablero(mundo):
    e = evento(estado="confirmado")
    assert _estado(mundo, e, "descartado")["estado"] == "descartado"
    assert [x.tipo for x in mundo.s.del_bus()] == ["evento.descartado"] and mundo.propagados == []


def test_confirmar_de_nuevo_lo_descartado_se_cuenta_otra_vez(mundo):
    e = evento(estado="descartado", version=6)
    _estado(mundo, e, "confirmado")
    (ev,) = mundo.s.del_bus()
    assert ev.tipo == "evento.creado" and ev.datos["clave"] == "evento:9:creado:v7"


def test_volver_a_por_confirmar_la_deja_a_la_vista_en_el_calendario(mundo):
    e = evento(estado="confirmado")
    _estado(mundo, e, "propuesto")
    assert e.estado == "propuesto" and e.puesta_en_calendario is True
    assert [x.tipo for x in mundo.s.del_bus()] == ["evento.estado"]


def test_el_mismo_estado_no_hace_nada_y_una_serie_va_por_fechas(mundo):
    e = evento(estado="confirmado")
    _estado(mundo, e, "confirmado")
    assert e.version == 4 and mundo.s.commits == 0
    from minka import acciones

    with pytest.raises(acciones.Rechazo, match="cambie el estado de su fecha"):
        _estado(mundo, evento(recurrencia={"frecuencia": "semanal"}), "cancelado")
    with pytest.raises(acciones.Rechazo, match="desconocido"):
        _estado(mundo, evento(), "otro")
