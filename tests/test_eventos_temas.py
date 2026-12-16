"""Los temas del chat que Tareas y Agenda alimenta por su bandeja (2026-11-09, Edison: «que todos los temas estén
operativos al 100 %»): `evento.solicitado` (Solicitudes de reunión), `entrada.agendada` (Atendidos · Agendados) y
`agenda.plazos` (Plazos). Sin base: la sesión es un doble que guarda lo que se anota y responde según la tabla."""
import asyncio
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from minka import agenda_detectada
from minka import programacion
from minka import tareas as svc
from minka.modelos import SalidaMinka

LIMA = ZoneInfo("America/Lima")


class Resultado:
    def __init__(self, filas):
        self.filas = filas

    def scalars(self):
        return self

    def all(self):
        return self.filas

    def first(self):
        return self.filas[0] if self.filas else None

    def limit(self, _n):
        return self


class Sesion:
    """Lo que se anota (`add`) y, por tabla, lo que devuelve una consulta."""

    def __init__(self, tablas: dict | None = None):
        self.agregados, self.tablas, self.commits = [], tablas or {}, 0

    def add(self, obj):
        if getattr(obj, "id", 0) is None:
            obj.id = 40 + len(self.agregados)
        self.agregados.append(obj)

    async def flush(self):
        for o in self.agregados:
            if hasattr(o, "id") and o.id is None:
                o.id = 40

    async def execute(self, consulta):
        return Resultado(list(self.tablas.get(consulta.get_final_froms()[0].name, [])))

    async def commit(self):
        self.commits += 1

    async def refresh(self, _obj):
        """El commit expira los objetos: quien arma una ficha después tiene que refrescar (2026-12-09)."""
        self.refrescos = getattr(self, "refrescos", 0) + 1

    def salidas(self, tipo=None):
        return [x for x in self.agregados if isinstance(x, SalidaMinka) and (tipo is None or x.tipo == tipo)]


def evento(**kw):
    base = dict(id=9, titulo="Reunión con la junta de usuarios", tipo="externa", estado="propuesto",
                inicio=datetime(2026, 11, 14, 15, 0, tzinfo=timezone.utc), lugar="Local comunal", descripcion="Convoca: la junta",
                todo_el_dia=False, responsable_id=None, recurrencia=None)
    return SimpleNamespace(**{**base, **kw})


class Recibidos:
    """El doble de «recibidos.v1» (la Mesa de Partes)."""

    def __init__(self, fichas=None, todas=None):
        self._fichas, self._todas = fichas or {}, todas or []

    async def fichas(self, ids):
        return {i: self._fichas[i] for i in ids if i in self._fichas}

    async def todas(self, archivadas=False):
        return list(self._todas)


# --- «evento.solicitado» ---------------------------------------------------------------------------------------------


def test_una_solicitud_por_confirmar_se_cuenta_con_sus_datos_y_su_clave():
    s = Sesion()
    asyncio.run(svc.anunciar_evento(s, evento(), SimpleNamespace(id=3)))
    (ev,) = s.salidas()
    assert ev.tipo == "evento.solicitado" and ev.origen == "tareas"
    assert ev.datos["entidad"] == "evento:9" and ev.datos["clave"] == "evento:9:solicitado" and ev.datos["usuario_id"] == 3
    d = ev.datos["datos"]
    assert d == {"titulo": "Reunión con la junta de usuarios", "tipo": "externa", "tipo_nombre": "Reunión o evento externo",
                 "inicio": "2026-11-14T15:00:00+00:00", "lugar": "Local comunal", "descripcion": "Convoca: la junta",
                 "todo_el_dia": False}


def test_lo_cancelado_o_descartado_no_se_cuenta():
    for estado in ("cancelado", "descartado", "suspendido"):
        s = Sesion()
        asyncio.run(svc.anunciar_evento(s, evento(estado=estado), None))
        assert not s.salidas(), estado


def test_lo_que_un_recibido_convoca_entra_como_solicitud(monkeypatch):
    """`proponer_de_entrada` (Minka escucha «entrada.registrada»): la invitación detectada se cuenta como solicitud."""
    async def nada(*_a, **_k):
        return None

    async def vacio(*_a, **_k):
        return set()

    async def ninguno(*_a, **_k):
        return []

    async def no(*_a, **_k):
        return False

    monkeypatch.setattr(agenda_detectada, "_vinculados", ninguno)
    monkeypatch.setattr(agenda_detectada, "_descartados", vacio)
    monkeypatch.setattr(agenda_detectada, "_ya_agendado", no)
    monkeypatch.setattr(svc, "poner_vinculos", nada)
    manana = (datetime.now(LIMA) + timedelta(days=3)).date()
    ficha = {"id": 12, "fecha": date.today().isoformat(), "asunto": "Invitación",
             "texto": f"Lo invitamos a la reunión de trabajo del {manana.day:02d}/{manana.month:02d}/{manana.year} a las 10:00 horas.",
             "documento": "Carta 5", "std_numero": "", "remitente": "Junta de usuarios"}
    s = Sesion()
    n = asyncio.run(agenda_detectada.proponer_de_entrada(s, ficha, SimpleNamespace(id=4)))
    assert n == 1
    (ev,) = s.salidas("evento.solicitado")
    assert ev.datos["entidad"].startswith("evento:") and ev.datos["clave"] == f"{ev.datos['entidad']}:solicitado"
    assert ev.datos["datos"]["inicio"].startswith(manana.isoformat()) and not s.salidas("evento.creado")


# --- «entrada.agendada» ----------------------------------------------------------------------------------------------


def test_lo_confirmado_que_salio_de_un_recibido_se_cuenta_por_recibido(monkeypatch):
    monkeypatch.setattr(svc, "opcional", lambda nombre: Recibidos({12: {"asunto": "Invitación al taller", "remitente": "ANA"}})
                        if nombre == "recibidos.v1" else None)
    s = Sesion({"minka_vinculos": [("evento:9", "entrada:12"), ("evento:9", "doc:3"), ("evento:9", "entrada:12")]})
    asyncio.run(svc.anunciar_evento(s, evento(estado="confirmado"), SimpleNamespace(id=3)))
    assert [x.tipo for x in s.salidas()] == ["evento.creado", "entrada.agendada"]
    ev = s.salidas("entrada.agendada")[0]
    assert ev.datos["entidad"] == "entrada:12" and ev.datos["clave"] == "entrada:12:agendada:evento:9"
    # 15:00 UTC = 10:00 en Lima, el mismo día.
    assert ev.datos["datos"] == {"asunto": "Invitación al taller", "remitente": "ANA",
                                 "agendado": "Reunión con la junta de usuarios · 14/11/2026", "evento": "evento:9"}


def test_sin_la_mesa_de_partes_el_aviso_sale_igual(monkeypatch):
    monkeypatch.setattr(svc, "opcional", lambda nombre: None)
    s = Sesion()
    n = asyncio.run(svc.anunciar_recibidos(s, evento(estado="confirmado"), None, ["entrada:5", "tarea:2"]))
    assert n == 1 and s.salidas()[0].datos["datos"]["asunto"] == "" and s.salidas()[0].datos["entidad"] == "entrada:5"


def test_vincular_lo_que_ya_estaba_cuenta_solo_lo_que_pedia_agendar(monkeypatch):
    monkeypatch.setattr(svc, "opcional", lambda nombre: Recibidos({5: {"atencion": "agendar", "asunto": "A"},
                                                                   6: {"atencion": "responder", "asunto": "B"}}))
    s = Sesion()
    n = asyncio.run(svc.anunciar_recibidos(s, evento(estado="confirmado"), None, ["entrada:5", "entrada:6"], solo_para_agendar=True))
    assert n == 1 and [x.datos["entidad"] for x in s.salidas()] == ["entrada:5"]
    # Una solicitud aún no pasó a la agenda.
    s = Sesion()
    assert asyncio.run(svc.anunciar_recibidos(s, evento(), None, ["entrada:5"])) == 0 and not s.salidas()


# --- «agenda.plazos» -------------------------------------------------------------------------------------------------

HOY = date(2026, 11, 9)


def test_recibidos_por_vencer_de_hoy_a_siete_dias():
    fichas = [
        {"id": 1, "abierta": True, "plazo": "2026-11-12", "documento": "Oficio 4", "remitente": "MEF"},
        {"id": 2, "abierta": True, "plazo": "2026-11-09", "documento": "", "asunto": "Pedido", "remitente": "GORE"},
        {"id": 3, "abierta": True, "plazo": "2026-11-08", "documento": "Vencido ayer", "remitente": "X"},
        {"id": 4, "abierta": True, "plazo": "2026-11-17", "documento": "Fuera de los 7 días", "remitente": "X"},
        {"id": 5, "abierta": False, "plazo": "2026-11-10", "documento": "Respondido", "remitente": "X"},
        {"id": 6, "abierta": True, "plazo": "", "documento": "Sin plazo", "remitente": "X"},
        {"id": 7, "abierta": True, "plazo": "2026-11-05", "plazo_limite": "2026-11-14", "documento": "Invitación", "remitente": "Y"},   # el día del evento
        {"id": 8, "abierta": True, "plazo": "2026-11-10", "atencion": "conocimiento", "documento": "Para leer", "remitente": "X"},
    ]
    assert programacion.recibidos_por_vencer(fichas, HOY) == [
        {"id": 2, "documento": "", "remitente": "GORE", "asunto": "Pedido", "plazo": "2026-11-09"},
        {"id": 1, "documento": "Oficio 4", "remitente": "MEF", "asunto": "Oficio 4", "plazo": "2026-11-12"},
        {"id": 7, "documento": "Invitación", "remitente": "Y", "asunto": "Invitación", "plazo": "2026-11-14"},
    ]


def test_el_asunto_y_el_id_viajan_para_que_el_aviso_diga_de_que_trata():
    """2026-12-03 (el diputado, por Edison): el aviso diario decía el documento y quién envía, pero no de qué trata; y sin
    el `id` Qillqa no podía poner debajo el documento de cada uno."""
    asunto = "Solicitud de reunión para gestionar el apoyo a la implementación de la mejora del servicio educativo"
    fichas = [{"id": 31, "abierta": True, "plazo": "2026-11-12", "documento": "OFICIO 4", "remitente": "MEF", "asunto": asunto}]
    assert programacion.recibidos_por_vencer(fichas, HOY) == [
        {"id": 31, "documento": "OFICIO 4", "remitente": "MEF", "asunto": asunto, "plazo": "2026-11-12"}]


def tarea(id_, vence, estado="por_hacer", responsable_id=7):
    return SimpleNamespace(id=id_, titulo=f"Tarea {id_}", estado=estado, vence_en=vence, responsable_id=responsable_id)


def test_tareas_por_vencer_por_el_dia_del_despacho():
    filas = [
        tarea(1, datetime(2026, 11, 10, 4, 59, tzinfo=timezone.utc)),   # 23:59 del 9 en Lima: hoy
        tarea(2, datetime(2026, 11, 9, 4, 0, tzinfo=timezone.utc)),     # 23:00 del 8 en Lima: ayer
        tarea(3, datetime(2026, 11, 13, 15, tzinfo=timezone.utc), estado="hecha"),
        tarea(4, None),
        tarea(5, datetime(2026, 11, 16, 20, tzinfo=timezone.utc), responsable_id=None),   # el día 7
    ]
    assert programacion.tareas_por_vencer(filas, {7: "Ana Pérez"}, HOY, LIMA) == [
        {"titulo": "Tarea 1", "responsable": "Ana Pérez", "vence": "2026-11-09T23:59:00-05:00"},
        {"titulo": "Tarea 5", "responsable": "", "vence": "2026-11-16T15:00:00-05:00"},
    ]


def test_pocos_por_vencer_van_sueltos_y_muchos_en_la_lista():
    """2026-12-03 (Edison, por el diputado): la misma lógica que los vencidos. Menos de cinco, cada uno en su aviso."""
    pocos = [{"id": i, "documento": f"OFICIO {i}", "remitente": "MEF", "asunto": "X", "plazo": "2026-11-12"} for i in range(1, 5)]
    assert programacion.separados(pocos) is True and programacion.MINIMO_PARA_EL_RESUMEN == 5
    assert programacion.separados(pocos + [dict(pocos[0], id=9)]) is False   # cinco ya es lista
    assert programacion.separados([]) is False
    # Sin `id` no se puede abrir el recibido ni adjuntar su documento: ese día van juntos.
    assert programacion.separados([{"documento": "OFICIO", "plazo": "2026-11-12"}]) is False


def test_el_aviso_suelto_lleva_su_documento_solo_cuando_ya_toca():
    """Sale cada mañana mientras el recibido siga abierto: el PDF, cuando vence hoy o mañana (2026-12-03)."""
    def vence_ya(plazo):
        return programacion.datos_por_vencer({"id": 1, "asunto": "X", "plazo": plazo}, HOY)["vence_ya"]

    assert vence_ya("2026-11-09") == "si" and vence_ya("2026-11-10") == "si"   # hoy y mañana
    assert vence_ya("2026-11-11") == "no" and vence_ya("") == "no"


class Identidad:
    async def cuentas(self):
        return [{"id": 7, "nombre_completo": "Ana Pérez", "activo": True}]


def test_los_plazos_del_dia_se_emiten_una_vez_con_su_clave(monkeypatch):
    monkeypatch.setattr(svc, "identidad", Identidad())
    monkeypatch.setattr(programacion, "opcional", lambda nombre: Recibidos(todas=[
        {"id": 1, "abierta": True, "plazo": "2026-11-12", "documento": "Oficio 4", "remitente": "MEF"}]))
    s = Sesion({"tareas": [tarea(1, datetime(2026, 11, 11, 17, tzinfo=timezone.utc))]})
    assert asyncio.run(programacion.plazos_hoy(s, HOY))
    # Un solo recibido es menos de cinco: sale en su propio aviso y la lista del día se queda con las tareas (2026-12-03).
    suelto, ev = s.salidas()
    assert suelto.tipo == "entrada.por_vencer" and suelto.datos["entidad"] == "entrada:1"
    assert suelto.datos["clave"] == "entrada:1:por_vencer:2026-11-09"
    assert suelto.datos["datos"] == {"asunto": "Oficio 4", "documento": "Oficio 4", "remitente": "MEF",
                                     "plazo": "2026-11-12", "vence_ya": "no"}   # vence el 12: su PDF no sube todavía
    assert ev.tipo == "agenda.plazos" and ev.datos["entidad"] == "" and ev.datos["clave"] == "agenda:2026-11-09:plazos"
    assert ev.datos["datos"] == {"fecha": "2026-11-09", "recibidos": [],
                                 "tareas": [{"titulo": "Tarea 1", "responsable": "Ana Pérez", "vence": "2026-11-11T12:00:00-05:00"}]}
    assert s.commits == 1
    # Ya contado hoy (su bandeja tiene la clave): no se repite.
    s = Sesion({"minka_bandeja": [(1,)], "tareas": [tarea(1, datetime(2026, 11, 11, 17, tzinfo=timezone.utc))]})
    assert not asyncio.run(programacion.plazos_hoy(s, HOY)) and not s.salidas()


def test_sin_nada_que_venza_ni_mesa_de_partes_no_se_publica(monkeypatch):
    monkeypatch.setattr(svc, "identidad", Identidad())
    monkeypatch.setattr(programacion, "opcional", lambda nombre: None)
    s = Sesion()
    assert not asyncio.run(programacion.plazos_hoy(s, HOY)) and not s.salidas() and s.commits == 0


def test_vincular_un_recibido_a_lo_ya_agendado_por_la_api(monkeypatch):
    from minka import api_agenda

    e = evento(estado="confirmado")

    class SesionApi(Sesion):
        async def get(self, _modelo, eid):
            return e if eid == 9 else None

    async def vinculos(_s, origenes):
        return {o: ["doc:3"] for o in origenes}

    async def poner(*_a, **_k):
        return None

    async def serializar(_s, eventos):
        return {x.id: {"id": x.id} for x in eventos}

    monkeypatch.setattr(svc, "vinculos_de", vinculos)
    monkeypatch.setattr(svc, "poner_vinculos", poner)
    monkeypatch.setattr(svc, "serializar_eventos", serializar)
    monkeypatch.setattr(svc, "opcional", lambda nombre: Recibidos({12: {"atencion": "agendar", "asunto": "Invitación", "remitente": "ANA"}}))
    s, u = SesionApi(), SimpleNamespace(id=3, rol="asesor")
    asyncio.run(api_agenda.vincular(9, api_agenda.VincularEntrada(destino="entrada:12"), u, s))
    (ev,) = s.salidas()
    assert ev.tipo == "entrada.agendada" and ev.datos["clave"] == "entrada:12:agendada:evento:9" and s.commits == 1
    # Vincular lo que ya estaba vinculado no es un hecho nuevo.
    s = SesionApi()
    asyncio.run(api_agenda.vincular(9, api_agenda.VincularEntrada(destino="doc:3"), u, s))
    assert not s.salidas()


def test_un_oficio_a_la_hora_de_un_evento_puesto_a_mano_se_vincula_a_el(monkeypatch):
    """2026-12-15 (Edison: «el oficio múltiple no está en la tarjeta de APAFAS»): el documento que anuncia la reunión a la
    misma hora que un evento agendado a mano se vincula a ese evento, sin proponer otro."""
    from minka import tareas as svc_tareas
    from minka import tareas_automaticas

    manana = (datetime.now(LIMA) + timedelta(days=3)).date()
    a_mano = SimpleNamespace(id=268, titulo="Reunión con los padres de familia")
    puestos = []

    async def ninguno(*_a, **_k):
        return []

    async def vacio(*_a, **_k):
        return set()

    async def nada(*_a, **_k):
        return None

    async def ese(*_a, **_k):
        return a_mano

    async def vinculos(_s, claves):
        return {c: ["doc:618"] for c in claves}

    async def poner(_s, entidad, destinos, _u):
        puestos.append((entidad, destinos))

    monkeypatch.setattr(agenda_detectada, "_vinculados", ninguno)
    monkeypatch.setattr(agenda_detectada, "_descartados", vacio)
    monkeypatch.setattr(agenda_detectada, "_actividad_de_otro", nada)
    monkeypatch.setattr(agenda_detectada, "_agendado_a_la_hora", ese)
    monkeypatch.setattr(agenda_detectada, "recomponer_de_documento", nada)
    monkeypatch.setattr(tareas_automaticas, "recomponer_de_documento", nada)
    monkeypatch.setattr(svc_tareas, "vinculos_de", vinculos)
    monkeypatch.setattr(svc_tareas, "poner_vinculos", poner)
    ficha = {"id": 642, "fecha_campo": date.today().isoformat(), "asunto_campo": "Invitación", "numero": "OM-0020",
             "etiqueta": "OM-0020", "destinatario_institucion": "APAFA",
             "texto": f"Los invitamos a la reunión con los padres de familia del {manana.day:02d}/{manana.month:02d}/{manana.year} a las 16:00 horas."}
    monkeypatch.setattr(agenda_detectada, "_etiquetas_doc", lambda _f: ("OM-0020", "OM-0020"))
    s = Sesion()
    n = asyncio.run(agenda_detectada.sincronizar_documento(s, ficha, SimpleNamespace(id=4)))
    assert n == 0
    assert puestos == [("evento:268", ["doc:618", "doc:642"])]
