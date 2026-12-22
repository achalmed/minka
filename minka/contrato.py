"""Lo que Tareas y Agenda ofrece a los demás módulos (proyecto Minka; fase 10.2b, 2026-10-20). Cada operación abre SU
sesión (nunca la de quien llama): quien la usa no ve sus tablas ni comparte su transacción.

«vinculos.v1»: los vínculos de sus tareas y eventos que tocan un nodo (`de_nodo("doc:12")`), con la forma de una fila de
relaciones, para quien lista las relaciones de algo (Qillqa, servicios/relaciones.de_origen).
«tareas.v1»: una tarea (`tarea`) y crear una sin pasar por la pantalla (`crear`: la regla «tarea», el seguimiento),
idempotente por su clave externa.
«agenda.v1»: un evento con sus participantes (`evento`), el evento parecido (`parecido`, `reunion_parecida`), lo que un
documento anuncia (`sincronizar_documento`, tras guardarlo), las actividades pegadas en el chat (`registrar_actividades`)
y sus catálogos (`tipos`, `modalidades`). Desde el 2026-11-09, los eventos como actividades de la Semana de representación
(`del_periodo`, `actividades_de`, `cambiar_actividad`, `crear_actividad`): la Agenda es el lugar de verdad de lo que comparten.
Lo que le pasa a Qillqa (un documento numerado, cambiado de estado o eliminado; un proyecto eliminado; un recibido
registrado) le llega por el bus: `al_documento`, `al_eliminado`, `al_recibido` (servicios/minka_manifiesto.py).

Desde el 2026-11-10, lo que el bot del chat y de Telegram hace por una orden, con quién lo pide (`usuario_id`) y por los
mismos cuerpos que la pantalla (`minka/acciones.py`). Cada una devuelve la ficha actualizada y rechaza con `ValueError`
(mensaje para la persona) o `PermissionError` (la cuenta no existe, no está activa o es de invitado):

    «tareas.v1»   crear_tarea(titulo, usuario_id, responsable_id=None, vence=None, descripcion="", vinculo=None)
                  completar(tarea_id, usuario_id)           comentar(tarea_id, texto, usuario_id)   (el avance)
                  reabrir(tarea_id, usuario_id)             (lo hecho o cancelado vuelve a «Por hacer»)
                  asignar(tarea_id, responsable_id, usuario_id)      cambiar_plazo(tarea_id, fecha, usuario_id)
                  detalle_tarea(tarea_id, usuario_id=None)  (la ficha con comentarios e historial)
                  listar(vencidas=, responsable_id=, sin_responsable=, estado=, por_vencer_dias=, q=, limite=)
    «agenda.v1»   solicitar(titulo, inicio, usuario_id, fin=None, lugar="", descripcion="", tipo="otro", modalidad=, vinculo=)
                  confirmar(evento_id, usuario_id)          rechazar(evento_id, usuario_id, motivo="")
                  reprogramar(evento_id, inicio, fin, usuario_id)    cancelar(evento_id, usuario_id)
                  detalle_evento(evento_id)                 solicitudes()   (por confirmar, con sus choques)
                  programacion_del_dia(fecha=None)          (lo que arma el aviso de la mañana, como datos)
                  ficha_programacion(datos)                 (esa programación en UNA imagen PNG; 2026-11-14)

`crear` (idempotente, para las reglas) y `por_confirmar` (la lectura breve) siguen como estaban. Lo que el modelo no
tiene no se ofrece: actas y acuerdos de una reunión, avance en porcentaje,
y el motivo de un rechazo (se recibe y no se guarda). Una serie (lo que se repite) no se reprograma ni se cancela por
aquí: se hace desde la Agenda, que deja elegir la fecha.
"""
from __future__ import annotations

from minka import agenda_reglas as ar

FUNCIONES = ("de_nodo",)


async def de_nodo(nodo: str) -> list[dict]:
    from sqlalchemy import or_, select

    from minka.modelos import VinculoMinka
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        filas = (await sesion.execute(select(VinculoMinka).where(
            or_(VinculoMinka.origen == nodo, VinculoMinka.destino == nodo)).order_by(VinculoMinka.id))).scalars().all()
    return [{"id": v.id, "origen": v.origen, "destino": v.destino, "tipo": "vinculo", "contexto": "", "fuente": "manual",
             "texto": "", "datos": v.datos or {}} for v in filas]


async def tarea(tarea_id: int) -> dict | None:
    """{id, titulo, descripcion, responsable_id, vence_en, con_hora, prioridad, origen, estado, creado_por, eliminado_en}."""
    from minka.modelos import Tarea
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        t = await sesion.get(Tarea, int(tarea_id))
    if t is None:
        return None
    return {"id": t.id, "titulo": t.titulo, "descripcion": t.descripcion, "responsable_id": t.responsable_id,
            "vence_en": t.vence_en, "con_hora": bool(t.con_hora), "prioridad": t.prioridad, "origen": t.origen,
            "estado": t.estado, "creado_por": t.creado_por, "eliminado_en": getattr(t, "eliminado_en", None)}


async def crear(titulo: str, *, descripcion: str = "", responsable_id: int | None = None, plazo: str | None = None,
                origen: str, externo_id: str, creado_por: int | None = None, vinculos: list[str] | None = None) -> int:
    """Una tarea creada por otro módulo (una regla, el seguimiento de un documento). `plazo`: AAAA-MM-DD. Idempotente: si ya
    hay una con ese `origen` y `externo_id`, devuelve la suya (una entrega repetida del bus no duplica). Hace commit."""
    from sqlalchemy import select

    from minka.modelos import Tarea
    from minka import tareas as svc
    from minka import tareas_reglas as reglas
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        ya = (await sesion.execute(select(Tarea.id).where(Tarea.origen == origen, Tarea.externo_id == externo_id[:300]))).scalar()
        if ya:
            return ya
        vence, con_hora = reglas.plazo(str(plazo)[:10], None, svc.zona()) if plazo else (None, False)
        # Lo que copia un título gritado (un proyecto de ley, un asunto) se lee en tipo oración (2026-11-09).
        t = Tarea(titulo=reglas.tipo_oracion(titulo)[:300], descripcion=descripcion, estado="por_hacer", prioridad="normal",
                  responsable_id=responsable_id, vence_en=vence, con_hora=con_hora, origen=origen,
                  externo_id=externo_id[:300], creado_por=creado_por, etiquetas=[], checklist=[])
        sesion.add(t)
        await sesion.flush()
        if vinculos:
            await svc.poner_vinculos(sesion, f"tarea:{t.id}", vinculos, creado_por)
        await sesion.commit()
        return t.id


def _fecha_local(valor, tz) -> str | None:
    """«AAAA-MM-DD» del día local de `valor` (una fecha, o un ISO con hora: el `inicio` de un recordatorio). None si no
    se lee."""
    from datetime import date as _date, datetime as _dt

    if valor in (None, ""):
        return None
    if isinstance(valor, _dt):
        return (valor.astimezone(tz) if valor.tzinfo else valor).date().isoformat()
    if isinstance(valor, _date):
        return valor.isoformat()
    texto = str(valor)
    try:
        if "T" in texto or " " in texto.strip():
            d = _dt.fromisoformat(texto.replace("Z", "+00:00"))
            return (d.astimezone(tz) if d.tzinfo else d).date().isoformat()
        return _date.fromisoformat(texto[:10]).isoformat()
    except ValueError:
        return None


async def evento(evento_id: int, ocurrencia=None) -> dict | None:
    """{id, titulo, tipo, inicio, fin, todo_el_dia, lugar, modalidad, enlace, descripcion, estado, responsable_id,
    creado_por, participantes: [{nombre, usuario_id}], recurrencia, repeticion, temas, notas}.

    `ocurrencia` (2026-11-11; AAAA-MM-DD o el ISO de su inicio): de una serie, lo de ESA fecha, no lo del evento madre:
    su inicio y su fin, el título sin el ordinal de la primera sesión, su responsable (vacío si nadie lo puso para ese
    día) y sus temas (`minka/ocurrencias.py`). Sin ella, lo de la primera fecha. `temas`: los puntos de la agenda de la
    sesión que trae la descripción, breves (hasta 4 y «y N más»); `notas`: la descripción sin ellos."""
    from datetime import datetime as _dt, time as _time, timedelta as _td

    from sqlalchemy import select

    from minka.modelos import EventoAgenda, EventoParticipante
    from minka import ocurrencias as oc
    from minka.agenda_detectada import descripcion_publica
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        e = await sesion.get(EventoAgenda, int(evento_id))
        if e is None:
            return None
        part = [{"nombre": p.nombre or "", "usuario_id": p.usuario_id} for p in (await sesion.execute(
            select(EventoParticipante).where(EventoParticipante.evento_id == e.id))).scalars()]
    tz = svc_zona()
    inicio, fin = e.inicio, e.fin
    fecha = _fecha_local(ocurrencia, tz) if e.recurrencia else None
    if fecha:
        from minka.api_agenda import _ocurrencias

        dia = _dt.combine(_dt.fromisoformat(fecha).date(), _time(0), tz)
        hallada = _ocurrencias(e, dia, dia + _td(days=1))
        if hallada:
            inicio, fin = hallada[0]
        else:   # no es una fecha de la serie: la hora de la serie en ese día, con su duración
            local = e.inicio.astimezone(tz)
            inicio = _dt.combine(dia.date(), local.timetz())
            fin = inicio + (e.fin - e.inicio) if e.fin else None
    datos = {"id": e.id, "titulo": e.titulo, "tipo": e.tipo, "inicio": inicio, "fin": fin, "todo_el_dia": e.todo_el_dia,
             "lugar": e.lugar, "modalidad": e.modalidad, "enlace": e.enlace, "descripcion": e.descripcion, "estado": e.estado,
             "responsable_id": e.responsable_id, "creado_por": e.creado_por, "participantes": part,
             # La repetición (2026-11-09): el recordatorio de una serie es de su ocurrencia, y la tarjeta dice cómo se repite.
             "recurrencia": e.recurrencia,
             "repeticion": ar.describir_recurrencia(e.recurrencia, e.inicio.astimezone(tz)) if e.recurrencia else ""}
    salida = oc.de_la_ocurrencia(datos, fecha, e.inicio.astimezone(tz).date().isoformat(), getattr(e, "ocurrencias", None))
    # Las notas son lo que se comparte (el aviso del grupo y la imagen de la tarjeta; 2026-12-16): sin «Detectado en …: «…»»
    # ni «Revíselo y confírmelo o bórrelo», que son del trabajo interno. `descripcion` queda entera.
    salida["notas"] = descripcion_publica(salida.get("notas") or "")
    return salida


async def ficha(evento_id: int, ocurrencia=None) -> str | None:
    """La ruta del PNG de la ficha de la actividad (2026-11-09: el aviso de la Agenda la lleva debajo en Telegram), o None
    si no existe o no se pudo dibujar (`minka/ficha_imagen.py`). `ocurrencia` (2026-11-11): de una serie, la ficha de
    esa fecha (su día, su hora, su título y su responsable), como `evento`."""
    import asyncio

    from minka import ficha_imagen
    from minka.tareas import nombres_usuarios
    from minka.db import SesionMinka

    e = await evento(evento_id, ocurrencia)
    if e is None:
        return None
    if e.get("responsable_id"):
        async with SesionMinka() as sesion:
            e["responsable"] = (await nombres_usuarios(sesion, {e["responsable_id"]})).get(e["responsable_id"], "")
    return await asyncio.to_thread(ficha_imagen.guardar_ficha, e, str(svc_zona()))


async def ficha_programacion(datos: dict) -> str | None:
    """La ruta del PNG con TODA la programación de un día (2026-11-14: el aviso de la mañana lleva una sola imagen en vez
    de la ficha de cada actividad; `minka/ficha_imagen.py`). `datos`: los de `programacion_del_dia` o los del evento
    `agenda.programacion_diaria` ({fecha, n, actividades}). None si no hay actividades o no se pudo dibujar."""
    import asyncio

    from minka import ficha_imagen

    if not (datos or {}).get("actividades"):
        return None
    return await asyncio.to_thread(ficha_imagen.guardar_programacion, dict(datos))


async def agenda_entre(desde: str, hasta: str, tipo: str | None = None) -> list[dict]:
    """Lo agendado y CONFIRMADO entre dos fechas (AAAA-MM-DD, `hasta` incluida), una fila por ocurrencia, en orden (para el
    bot de Telegram, 2026-11-09; solo lectura): {id, titulo, tipo, tipo_nombre, estado, inicio, fin, todo_el_dia, lugar,
    modalidad, enlace, responsable, participantes: [nombre], repeticion, temas}. De una serie, lo de cada fecha: el
    título sin el ordinal de otra sesión, su responsable y sus temas (2026-11-11, `minka/ocurrencias.py`)."""
    from datetime import date as _date, datetime as _dt, time as _time, timedelta as _td

    from minka.api_agenda import _eventos_en, _expandir
    from minka.db import SesionMinka

    tz = svc_zona()
    ini = _dt.combine(_date.fromisoformat(desde[:10]), _time(0), tz)
    fin = _dt.combine(_date.fromisoformat(hasta[:10]), _time(0), tz) + _td(days=1)
    async with SesionMinka() as sesion:
        ocs, _ = await _expandir(sesion, await _eventos_en(sesion, ini, fin), ini, fin)
    salida = []
    for o in ocs:
        if tipo and o.get("tipo") != tipo:
            continue
        salida.append({"id": o["id"], "titulo": o["titulo"], "tipo": o["tipo"], "tipo_nombre": ar.TIPOS.get(o["tipo"], o["tipo"]),
                       "estado": o["estado"], "inicio": o["inicio"], "fin": o.get("fin"), "todo_el_dia": o.get("todo_el_dia", False),
                       "lugar": o.get("lugar", ""), "modalidad": o.get("modalidad", ""), "enlace": o.get("enlace", ""),
                       "responsable": o.get("responsable", ""),
                       "participantes": [p.get("nombre") for p in o.get("participantes") or [] if p.get("nombre")],
                       "repeticion": o.get("repeticion", ""), "temas": list(o.get("temas") or [])})
    return sorted(salida, key=lambda o: o["inicio"])


async def por_confirmar() -> list[dict]:
    """Las solicitudes por confirmar (lo pedido o detectado que aún no sale en el calendario): {id, titulo, tipo_nombre,
    inicio, lugar}. Solo lectura."""
    from sqlalchemy import select

    from minka.modelos import EventoAgenda
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        filas = (await sesion.execute(select(EventoAgenda).where(EventoAgenda.estado == ar.POR_CONFIRMAR,
                                      EventoAgenda.privado.is_(False)).order_by(EventoAgenda.inicio))).scalars().all()
    return [{"id": e.id, "titulo": e.titulo, "tipo_nombre": ar.TIPOS.get(e.tipo, e.tipo), "inicio": e.inicio.isoformat(),
             "lugar": e.lugar} for e in filas]


async def tareas_de(usuario_id: int | None = None, limite: int = 30) -> list[dict]:
    """Las tareas ABIERTAS (de `usuario_id` si se da; si no, del equipo), primero lo vencido y lo que vence antes:
    {id, titulo, estado, prioridad, importante, vence_en, con_hora, vencida, responsable_id, automatica}. Solo lectura."""
    from sqlalchemy import select

    from minka import tareas_reglas as reglas
    from minka.modelos import Tarea
    from minka.db import SesionMinka

    tz = svc_zona()
    ahora = reglas.ahora_utc()
    consulta = select(Tarea).where(Tarea.estado.in_(reglas.ABIERTOS))
    if usuario_id:
        consulta = consulta.where(Tarea.responsable_id == usuario_id)
    async with SesionMinka() as sesion:
        filas = (await sesion.execute(consulta)).scalars().all()
    lejos = ahora.replace(year=ahora.year + 50)
    filas = sorted(filas, key=lambda t: (t.vence_en or lejos, {"urgente": 0, "alta": 1, "normal": 2, "baja": 3}.get(t.prioridad, 2), t.id))
    return [{"id": t.id, "titulo": t.titulo, "estado": t.estado, "prioridad": t.prioridad, "importante": t.importante,
             "vence_en": t.vence_en.isoformat() if t.vence_en else None, "con_hora": t.con_hora,
             "vencida": reglas.vencida_o_pasada(t, ahora, tz)[0], "responsable_id": t.responsable_id,
             "automatica": reglas.es_automatica(t.origen)} for t in filas[:limite]]


def svc_zona():
    from minka.tareas import zona

    return zona()


async def parecido(titulo: str, inicio: str, todo_el_dia: bool) -> dict | None:
    """El evento ya agendado que es la misma actividad (servicios/tareas.evento_parecido)."""
    from minka import tareas as svc
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        return await svc.evento_parecido(sesion, titulo, inicio, todo_el_dia)


async def reunion_parecida(reunion: str) -> dict | None:
    """El evento al que un documento da seguimiento: por su fecha si la trae y, si no, el más parecido por título de los
    últimos y próximos 90 días. {id, titulo, inicio} o None."""
    import re
    from datetime import datetime, timedelta

    from sqlalchemy import select

    from minka.modelos import EventoAgenda
    from minka import tareas as svc
    from minka import tareas_reglas as reglas
    from minka.db import SesionMinka

    m = re.search(r"(\d{4}-\d{2}-\d{2})", reunion)
    titulo = re.sub(r"[(\[]?\d{4}-\d{2}-\d{2}[)\]]?", "", reunion).strip(" ,;-·") or reunion
    async with SesionMinka() as sesion:
        if m:
            return await svc.evento_parecido(sesion, titulo, m.group(1), True)
        ahora = datetime.now(svc.zona())
        filas = (await sesion.execute(select(EventoAgenda).where(
            EventoAgenda.inicio >= ahora - timedelta(days=90), EventoAgenda.inicio <= ahora + timedelta(days=90),
            EventoAgenda.estado != "cancelado", EventoAgenda.privado.is_(False)))).scalars().all()
    mejor, puntaje = None, 0.0
    for e in filas:
        p = reglas.parecido(titulo, e.titulo, False)
        if p >= reglas.UMBRAL_PARECIDO and p > puntaje:
            mejor, puntaje = e, p
    return {"id": mejor.id, "titulo": mejor.titulo, "inicio": mejor.inicio.isoformat()} if mejor is not None else None


async def sincronizar_documento(ficha: dict, usuario_id: int | None) -> int:
    """Lo que un documento recién guardado anuncia, en la agenda (agenda_detectada.sincronizar_documento). Hace commit."""
    from types import SimpleNamespace

    from minka import agenda_detectada
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        n = await agenda_detectada.sincronizar_documento(sesion, ficha, SimpleNamespace(id=usuario_id) if usuario_id else None)
        await sesion.commit()
        return n


async def registrar_actividades(actividades: list[dict], usuario_id: int) -> dict:
    """Las actividades de un bloque «agenda-actividades» pegado en el chat: las que ya estaban (`existentes`, títulos) no se
    repiten; las nuevas se agendan y se cuentan como las de la Agenda. {creados: [{id, estado}], existentes, actualizados:
    [{id, titulo, cambios}], por_elegir: [títulos], sin_actividad: [títulos]}. Desde el 2026-11-11 (agenda_cambios.py), lo
    que el bloque reprograma, suspende, cancela o actualiza se aplica a la actividad que ya está (la ocurrencia de esa
    fecha, si es una serie) en vez de agendar otra; si dos pueden ser, no se toca nada (`por_elegir`: se elige en la
    Agenda o en la Mesa de Partes). Hace commit."""
    from datetime import datetime
    from types import SimpleNamespace

    from minka.api_agenda import EventoEntrada, _aplicar, _validar
    from minka.modelos import EventoAgenda
    from minka import agenda_cambios
    from minka import tareas as svc
    from minka.agenda_reglas import estado_de_pegado
    from minka.db import SesionMinka

    quien = SimpleNamespace(id=usuario_id)
    creados, existentes, actualizados, por_elegir, sin_actividad = [], [], [], [], []
    async with SesionMinka() as sesion:
        for a in actividades or []:
            inicio = a["inicio"] if "T" in a["inicio"] else f"{a['inicio']}T00:00:00"
            todo = bool(a.get("todo_el_dia")) or "T" not in a["inicio"]
            hecho = await agenda_cambios.aplicar(sesion, a, "", quien)
            titulo = a.get("titulo") or ""
            if hecho["accion"] == "actualizado":
                actualizados.append({"id": hecho["evento_id"], "titulo": titulo, "cambios": hecho["cambios"]})
                continue
            if hecho["accion"] in ("vinculado", "elegir", "sin_actividad"):
                {"vinculado": existentes, "elegir": por_elegir, "sin_actividad": sin_actividad}[hecho["accion"]].append(titulo)
                continue
            ya = await svc.evento_parecido(sesion, a.get("titulo") or "", inicio, todo)
            if ya:
                existentes.append(ya["titulo"])
                continue
            datos = EventoEntrada(titulo=a["titulo"][:300], descripcion=a.get("descripcion") or "", tipo=a.get("tipo") or "otro",
                                  inicio=datetime.fromisoformat(inicio), estado=estado_de_pegado(a.get("confirmacion")),
                                  fin=datetime.fromisoformat(a["fin"]) if a.get("fin") and "T" in a["fin"] else None, todo_el_dia=todo,
                                  lugar=(a.get("lugar") or "")[:300], modalidad=a.get("modalidad") or "presencial", enlace=a.get("enlace") or "",
                                  recordatorio_minutos=a.get("recordatorio"))
            _validar(datos)
            e = EventoAgenda(creado_por=usuario_id, actualizado_por=usuario_id, excepciones=[], origen="chat")
            _aplicar(e, datos)
            sesion.add(e)
            await sesion.flush()
            creados.append({"id": e.id, "estado": e.estado})
            # Como al agendar desde la Agenda: el tema «Agenda» lo cuenta (solo lo confirmado).
            await svc.anunciar_evento(sesion, e, quien)
        await sesion.commit()
    return {"creados": creados, "existentes": existentes, "actualizados": actualizados, "por_elegir": por_elegir,
            "sin_actividad": sin_actividad}


async def cambio_propuesto(actividad: dict) -> dict:
    """Lo que una actividad leída de un documento (el bloque `agenda` del recibido o una de `agenda-actividades`) haría en
    la agenda, SIN escribir (`agenda_cambios.proponer`): {accion: «actualizar» | «nada» | «elegir» | «crear» |
    «sin_actividad», cambio (nueva, reprogramacion, suspension, cancelacion, cambio_lugar, ampliacion_agenda,
    actualizacion), cambio_nombre, objetivo: {clave, evento_id, ocurrencia, titulo, tipo, estado, inicio, todo_el_dia,
    lugar, serie} o None, candidatos (para «elegir»), cambios (líneas para la persona), actividad}. La Mesa de Partes la
    pide al leer lo pegado (2026-11-11)."""
    from minka import agenda_cambios
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        return await agenda_cambios.proponer(sesion, dict(actividad or {}))


async def aplicar_cambio(actividad: dict, destino: str, usuario_id: int | None, eleccion: str | None = None) -> dict:
    """Aplica en la agenda lo que el documento cambia (`agenda_cambios.aplicar`) y lo vincula a `destino` («entrada:N»).
    `eleccion`: la `clave` de la candidata que eligió la persona; sin ella, solo si se sabe con seguridad cuál es. →
    {accion: «actualizado» | «vinculado» | «elegir» | «crear» | «sin_actividad», evento_id, cambios, anunciado}; «crear»
    no crea nada (lo agenda quien llama, por confirmar, como siempre). ValueError: el destino no es un vínculo válido o la
    elección ya no existe. Hace commit."""
    from types import SimpleNamespace

    from minka import agenda_cambios
    from minka import tareas_reglas as reglas
    from minka.db import SesionMinka

    destino = str(destino or "").strip()
    if destino and not reglas.vinculo_valido(destino):
        raise ValueError(f"Vínculo no válido: «{destino[:40]}» (va como entrada:7).")
    async with SesionMinka() as sesion:
        try:
            return await agenda_cambios.aplicar(sesion, dict(actividad or {}), destino,
                                                SimpleNamespace(id=usuario_id) if usuario_id else None, eleccion or None)
        except agenda_cambios.Eleccion as e:
            raise ValueError(str(e)) from None


# --- Los eventos como actividades de la Semana de representación (2026-11-09) ----------------------------------------
# La Agenda es el lugar de verdad de lo que una actividad comparte (título, día, horas, lugar, estado): la Semana y la
# rendición la referencian por su id («tareas:evento:<id>») y leen y escriben esos campos por aquí, nunca una copia.


async def _participantes(sesion, ids: list[int]) -> dict[int, list[str]]:
    from sqlalchemy import select

    from minka.modelos import EventoParticipante
    from minka import tareas as svc

    salida: dict[int, list[str]] = {}
    if not ids:
        return salida
    cuentas: dict[int, str] = {}
    for p in (await sesion.execute(select(EventoParticipante).where(EventoParticipante.evento_id.in_(ids))
                                   .order_by(EventoParticipante.id))).scalars():
        nombre = (p.nombre or "").strip()
        if not nombre and p.usuario_id:
            if p.usuario_id not in cuentas:
                c = await svc.identidad.cuenta(p.usuario_id)
                cuentas[p.usuario_id] = (c or {}).get("nombre_completo") or ""
            nombre = cuentas[p.usuario_id]
        if nombre:
            salida.setdefault(p.evento_id, []).append(nombre)
    return salida


async def del_periodo(desde: str, hasta: str) -> list[dict]:
    """TODOS los eventos que tocan [desde, hasta] (AAAA-MM-DD, incluidas), en cualquier estado (también las solicitudes),
    como actividades (`agenda_reglas.ficha_actividad`): quien decide qué entra (la Semana) necesita ver también lo que deja
    fuera. Una serie sale una vez, con `serie`."""
    from datetime import date as _date, datetime as _dt, time as _time, timedelta as _td

    from minka.api_agenda import _eventos_en
    from minka.db import SesionMinka

    tz = svc_zona()
    ini = _dt.combine(_date.fromisoformat(desde[:10]), _time(0), tz)
    fin = _dt.combine(_date.fromisoformat(hasta[:10]), _time(0), tz) + _td(days=1)

    def toca(e) -> bool:
        if e.recurrencia:
            return True
        i = e.inicio.astimezone(tz)
        f = e.fin.astimezone(tz) if e.fin else i
        return i < fin and f >= ini

    async with SesionMinka() as sesion:
        filas = [e for e in await _eventos_en(sesion, ini, fin, con_solicitudes=True) if toca(e)]
        nombres = await _participantes(sesion, [e.id for e in filas])
    return [ar.ficha_actividad(e, tz, nombres.get(e.id)) for e in filas]


async def actividades_de(ids) -> dict[int, dict]:
    """{id: ficha_actividad} de los eventos que existen (los borrados no están)."""
    from sqlalchemy import select

    from minka.modelos import EventoAgenda
    from minka.db import SesionMinka

    ids = sorted({int(i) for i in ids or () if str(i).isdigit()})
    if not ids:
        return {}
    tz = svc_zona()
    async with SesionMinka() as sesion:
        filas = (await sesion.execute(select(EventoAgenda).where(EventoAgenda.id.in_(ids)))).scalars().all()
        nombres = await _participantes(sesion, [e.id for e in filas])
    return {e.id: ar.ficha_actividad(e, tz, nombres.get(e.id)) for e in filas}


async def cambiar_actividad(evento_id: int, campos: dict, usuario_id: int | None) -> dict:
    """Cambia en el evento lo que la actividad comparte (`agenda_reglas.CAMPOS_ACTIVIDAD`; lo demás se ignora) y devuelve su
    ficha. Lo mismo que guardar desde la Agenda: sube la versión, deja quién lo cambió y pone al día lo que lo nombra.
    ValueError si no existe, si es una serie (se cambia desde la Agenda) o si un dato no se lee. Hace commit."""
    from minka.modelos import EventoAgenda
    from minka import tareas as svc
    from minka.db import SesionMinka

    tz = svc_zona()
    campos = {k: v for k, v in (campos or {}).items() if k in ar.CAMPOS_ACTIVIDAD}
    async with SesionMinka() as sesion:
        e = await sesion.get(EventoAgenda, int(evento_id), with_for_update=True)
        if e is None:
            raise ValueError("El evento de la agenda ya no existe.")
        if e.recurrencia:
            raise ValueError("Es una serie de la agenda: se cambia desde la Agenda.")
        actual = ar.ficha_actividad(e, tz)
        cambio = False
        if "titulo" in campos:
            titulo = str(campos["titulo"] or "").strip()[:300]
            if not titulo:
                raise ValueError("El título no puede quedar vacío.")
            cambio |= titulo != e.titulo
            e.titulo = titulo
        if "lugar" in campos:
            lugar = str(campos["lugar"] or "").strip()[:300]
            cambio |= lugar != (e.lugar or "")
            e.lugar = lugar
        if "estado" in campos:
            if campos["estado"] not in ar.ESTADOS:
                raise ValueError(f"Estado desconocido: {campos['estado']}.")
            cambio |= campos["estado"] != e.estado
            e.estado = campos["estado"]
        if {"fecha", "hora_inicio", "hora_fin"} & campos.keys():
            inicio, fin, todo = ar.momentos_de_actividad(actual, campos, tz)
            if inicio != e.inicio:
                e.recordatorio_avisado_en, e.recordatorios_avisados = None, []
            cambio |= (inicio, fin, todo) != (e.inicio, e.fin, e.todo_el_dia)
            e.inicio, e.fin, e.todo_el_dia = inicio, fin, todo
        if cambio:
            e.version += 1
            e.actualizado_por = usuario_id
        await sesion.commit()
        await sesion.refresh(e)
        nombres = await _participantes(sesion, [e.id])
        ficha = ar.ficha_actividad(e, tz, nombres.get(e.id))
    if cambio:
        await svc.propagar(f"evento:{evento_id}")
    return ficha


async def crear_actividad(campos: dict, usuario_id: int | None, vinculos: list[str] | None = None) -> dict:
    """Agenda una actividad registrada en otro módulo (la Semana): tipo «Semana de representación», realizada si su día ya
    pasó y confirmada si no. Devuelve su ficha. ValueError si falta el título o un dato no se lee. Hace commit."""
    from datetime import datetime as _dt
    from types import SimpleNamespace

    from minka.modelos import EventoAgenda
    from minka import tareas as svc
    from minka.db import SesionMinka

    tz = svc_zona()
    campos = dict(campos or {})
    titulo = str(campos.get("titulo") or "").strip()
    if not titulo:
        raise ValueError("La actividad necesita un título para la agenda.")
    vacia = {"fecha": str(campos.get("fecha") or "")[:10], "hora_inicio": "", "hora_fin": ""}
    inicio, fin, todo = ar.momentos_de_actividad(vacia, campos, tz)
    hoy = _dt.now(tz).date()
    estado = campos.get("estado") if campos.get("estado") in ar.ESTADOS else ("realizado" if inicio.date() < hoy else "confirmado")
    async with SesionMinka() as sesion:
        e = EventoAgenda(titulo=titulo[:300], descripcion="", tipo="semana_representacion", estado=estado, inicio=inicio,
                         fin=fin, todo_el_dia=todo, lugar=str(campos.get("lugar") or "").strip()[:300], modalidad="presencial",
                         enlace="", excepciones=[], origen="semana", creado_por=usuario_id, actualizado_por=usuario_id)
        sesion.add(e)
        await sesion.flush()
        if vinculos:
            await svc.poner_vinculos(sesion, f"evento:{e.id}", vinculos, usuario_id)
        if estado == "confirmado":
            # Como al agendar desde la Agenda: el tema «Agenda» lo cuenta (lo ya realizado no se anuncia).
            await svc.anunciar_evento(sesion, e, SimpleNamespace(id=usuario_id))
        await sesion.commit()
        await sesion.refresh(e)
        return ar.ficha_actividad(e, tz)


def tipos() -> dict:
    from minka.agenda_reglas import TIPOS

    return dict(TIPOS)


def modalidades() -> dict:
    from minka.agenda_reglas import MODALIDADES

    return dict(MODALIDADES)


# --- lo que el bot del chat y de Telegram hace con una tarea o con un evento (2026-11-10) -----------------------------
# Cada función que escribe recibe quién lo pide (`usuario_id`), hace lo MISMO que la pantalla (los cuerpos viven en
# `minka/acciones.py`, que usan también `api_tareas.py` y `api_agenda.py`: la misma bitácora, los mismos avisos, los
# mismos eventos y la misma versión) y devuelve la ficha actualizada. Lo que no procede se rechaza con un `ValueError`
# cuyo mensaje es para la persona (`acciones.Rechazo` y sus hijas lo son), o con `PermissionError` si la cuenta no puede
# (no existe, no está activa o es de invitado); ninguna devuelve None en silencio. El contrato no trae la versión que
# la persona leyó: toma la fila con candado y aplica el cambio sobre lo vigente.


def _dia_y_hora(valor) -> tuple[str | None, str | None]:
    """El plazo de una tarea como (fecha «AAAA-MM-DD», hora «HH:MM» o None) desde «AAAA-MM-DD», «AAAA-MM-DD HH:MM»
    (o con T) o un date o datetime; vacío → (None, None). ValueError si no se entiende. Pura."""
    from datetime import date as _date, datetime as _dt

    if valor is None or valor == "":
        return None, None
    if isinstance(valor, _dt):
        return valor.date().isoformat(), valor.strftime("%H:%M")
    if isinstance(valor, _date):
        return valor.isoformat(), None
    texto = " ".join(str(valor).replace("T", " ").split())
    try:
        if len(texto) <= 10:
            return _date.fromisoformat(texto).isoformat(), None
        momento = _dt.fromisoformat(texto)
    except ValueError:
        raise ValueError("No se entiende la fecha del plazo: va como AAAA-MM-DD o AAAA-MM-DD HH:MM.") from None
    return momento.date().isoformat(), momento.strftime("%H:%M")


def _momento(valor, que: str):
    """(datetime, ¿trae hora?) desde un datetime, un date o un texto «AAAA-MM-DD HH:MM» (o con T; solo «AAAA-MM-DD» es
    el día entero). ValueError, nombrando `que` («el inicio»), si falta o no se entiende. Pura."""
    from datetime import date as _date, datetime as _dt, time as _time

    if isinstance(valor, _dt):
        return valor, True
    if isinstance(valor, _date):
        return _dt.combine(valor, _time(0)), False
    texto = " ".join(str(valor or "").replace("T", " ").split())
    try:
        if not texto:
            raise ValueError
        if len(texto) <= 10:
            return _dt.combine(_date.fromisoformat(texto), _time(0)), False
        return _dt.fromisoformat(texto), True
    except ValueError:
        raise ValueError(f"No se entiende {que}: va como AAAA-MM-DD HH:MM (o AAAA-MM-DD si es todo el día).") from None


def _id(valor, que: str) -> int:
    try:
        return int(valor)
    except (TypeError, ValueError):
        raise ValueError(f"Falta el número de {que}.") from None


async def crear_tarea(titulo: str, usuario_id: int, responsable_id: int | None = None, vence=None, descripcion: str = "",
                      vinculo: str | None = None) -> dict:
    """Una tarea nueva, como «Nueva tarea» de la pantalla: por hacer, prioridad normal, arriba de su columna. Sin
    `responsable_id` es de quien la crea (una tarea sin responsable es la que nadie hace). `vence`: «AAAA-MM-DD» (vence
    al terminar ese día) o «AAAA-MM-DD HH:MM». `vinculo`: lo que la origina («doc:12», «entrada:7», «evento:3»…).
    Devuelve su ficha (`tareas.serializar_tareas`). Avisa en la campana al responsable si no es quien la crea y emite
    `tarea.asignada`. ValueError: falta el título o pasa de 1000 caracteres, el plazo no se entiende, el vínculo no es
    válido, el responsable no es una cuenta activa. PermissionError: la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka import tareas as svc
    from minka import tareas_reglas as reglas
    from minka.api_tareas import TareaEntrada
    from minka.db import SesionMinka

    titulo = " ".join(str(titulo or "").split())
    if not titulo:
        raise ValueError("Falta el título de la tarea (lo que hay que hacer).")
    if len(titulo) > 1000:
        raise ValueError("El título de la tarea es muy largo: 1000 caracteres como mucho.")
    vinculo = str(vinculo or "").strip()
    if vinculo and not reglas.vinculo_valido(vinculo):
        raise ValueError(f"Vínculo no válido: «{vinculo[:40]}» (va como doc:12, entrada:7 o evento:3).")
    fecha, hora = _dia_y_hora(vence)
    u = await acciones.autor(usuario_id)
    datos = TareaEntrada(titulo=titulo, descripcion=str(descripcion or ""), vence_fecha=fecha, vence_hora=hora,
                         responsable_id=_id(responsable_id, "la cuenta responsable") if responsable_id else u.id,
                         vinculos=[vinculo] if vinculo else [])
    async with SesionMinka() as sesion:
        t = await acciones.crear_tarea(sesion, datos, u)
        await sesion.commit()
        return (await svc.serializar_tareas(sesion, [t]))[0]


def _editable_por_el_contrato(t, que: str) -> None:
    """Una tarea ya cerrada (hecha o cancelada) no se asigna ni cambia de plazo por una orden: primero se reabre."""
    from minka import acciones
    from minka import tareas_reglas as reglas

    if t.estado in reglas.CERRADOS:
        estado = reglas.ETIQUETA_ESTADO[t.estado].lower()
        raise acciones.Rechazo(f"La tarea está {estado}: se reabre antes de {que}.")


async def completar(tarea_id: int, usuario_id: int) -> dict:
    """Da por hecha la tarea, como marcarla en la pantalla: deja la línea «Estado: … → Hecha» en su historial, avisa en
    la campana a quien la encargó y emite `tarea.completada` (lo mismo que la pantalla). Devuelve su ficha. ValueError:
    no existe, ya estaba hecha, está cancelada, o es automática (se cierra sola cuando su documento avanza; cerrada a
    mano, la sincronización la reabriría). PermissionError: la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka import tareas_reglas as reglas
    from minka.api_tareas import TareaCambio
    from minka.db import SesionMinka

    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        t = await acciones.tarea(sesion, _id(tarea_id, "la tarea"), bloquear=True)
        if t.estado == "hecha":
            raise acciones.Rechazo("La tarea ya estaba hecha.")
        if t.estado == "cancelada":
            raise acciones.Rechazo("La tarea está cancelada: se reabre antes de completarla.")
        if reglas.es_automatica(t.origen):
            raise acciones.Rechazo("Es una tarea automática: se cierra sola cuando su documento avanza "
                                   "(se atiende el recibido, se firma, se envía).")
        return await acciones.cambiar_tarea(sesion, t, TareaCambio(estado="hecha"), u)


async def reabrir(tarea_id: int, usuario_id: int) -> dict:
    """Vuelve a «Por hacer» una tarea hecha o cancelada, como moverla en la pantalla (2026-11-12): línea «Estado: … →
    Por hacer» en su historial, `tarea.reabierta` a las reglas. Devuelve su ficha. ValueError: no existe, sigue abierta,
    o es automática (la abre y la cierra su documento: reabierta a mano, la sincronización la volvería a cerrar).
    PermissionError: la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka import tareas_reglas as reglas
    from minka.api_tareas import TareaCambio
    from minka.db import SesionMinka

    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        t = await acciones.tarea(sesion, _id(tarea_id, "la tarea"), bloquear=True)
        if t.estado not in reglas.CERRADOS:
            raise acciones.Rechazo(f"La tarea no está cerrada: sigue «{reglas.ETIQUETA_ESTADO[t.estado]}».")
        if reglas.es_automatica(t.origen):
            raise acciones.Rechazo("Es una tarea automática: se abre y se cierra sola con su documento.")
        return await acciones.cambiar_tarea(sesion, t, TareaCambio(estado="por_hacer"), u)


async def comentar(tarea_id: int, texto: str, usuario_id: int) -> dict:
    """Un comentario en la tarea (el «avance»: el modelo no tiene porcentaje, el avance se cuenta en palabras). Lo ven en
    la campana el responsable y quien la encargó. Devuelve el detalle de la tarea (`detalle_tarea`), con el comentario ya
    en `comentarios`. Emite `tarea.comentada`. ValueError: no existe, el texto está vacío o pasa de 5000
    caracteres. PermissionError: la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka.db import SesionMinka

    texto = str(texto or "").strip()
    if not texto:
        raise ValueError("Falta el texto del avance.")
    if len(texto) > 5000:
        raise ValueError("El avance es muy largo: 5000 caracteres como mucho.")
    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        t = await acciones.tarea(sesion, _id(tarea_id, "la tarea"))
        await acciones.comentar_tarea(sesion, t, texto, u)
        return await acciones.detalle_tarea(sesion, t)


async def asignar(tarea_id: int, responsable_id: int, usuario_id: int) -> dict:
    """Pone a `responsable_id` como responsable, como elegirlo en la pantalla: línea «Responsable: …» en el historial,
    aviso en su campana y `tarea.asignada` (clave `tarea:N:asignada:<responsable>`). Devuelve la ficha. ValueError: no
    existe, está cerrada, falta el responsable, no es una cuenta activa o ya lo era. PermissionError: la cuenta que lo
    pide. Hace commit."""
    from minka import acciones
    from minka.api_tareas import TareaCambio
    from minka.db import SesionMinka

    if not responsable_id:
        raise ValueError("Falta a quién se asigna la tarea.")
    responsable_id = _id(responsable_id, "la cuenta responsable")
    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        t = await acciones.tarea(sesion, _id(tarea_id, "la tarea"), bloquear=True)
        _editable_por_el_contrato(t, "asignarla")
        if t.responsable_id == responsable_id:
            raise acciones.Rechazo("Esa persona ya es la responsable de la tarea.")
        return await acciones.cambiar_tarea(sesion, t, TareaCambio(responsable_id=responsable_id), u)


async def cambiar_plazo(tarea_id: int, fecha, usuario_id: int) -> dict:
    """Cambia el plazo: «AAAA-MM-DD» (vence al terminar ese día) o «AAAA-MM-DD HH:MM»; vacío o None lo quita. Devuelve
    la ficha. Como en la pantalla, no deja línea en el historial ni emite eventos. ValueError: no existe, está cerrada o
    la fecha no se entiende. PermissionError: la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka.api_tareas import TareaCambio
    from minka.db import SesionMinka

    dia, hora = _dia_y_hora(fecha)
    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        t = await acciones.tarea(sesion, _id(tarea_id, "la tarea"), bloquear=True)
        _editable_por_el_contrato(t, "cambiarle el plazo")
        cambio = TareaCambio(vence_fecha=dia, vence_hora=hora) if dia else TareaCambio(quitar_plazo=True)
        return await acciones.cambiar_tarea(sesion, t, cambio, u)


async def detalle_tarea(tarea_id: int, usuario_id: int | None = None) -> dict:
    """La ficha completa de la tarea (la de la pantalla) con `comentarios`, en orden: [{id, texto, sistema, usuario_id,
    usuario, creado_en}]; los de `sistema` son su historial (cambios de estado y de responsable) y los demás, los
    avances. Con `usuario_id`, comprueba que la cuenta exista y esté activa (un invitado sí puede consultar). ValueError
    si la tarea no existe; PermissionError por la cuenta. Solo lectura."""
    from minka import acciones
    from minka.db import SesionMinka

    if usuario_id is not None:
        await acciones.autor(usuario_id, escribe=False)
    async with SesionMinka() as sesion:
        return await acciones.detalle_tarea(sesion, await acciones.tarea(sesion, _id(tarea_id, "la tarea")))


async def listar(*, vencidas: bool = False, responsable_id: int | None = None, sin_responsable: bool = False,
                 estado: str | None = None, por_vencer_dias: int | None = None, q: str | None = None,
                 limite: int = 50) -> list[dict]:
    """Las fichas de las tareas del equipo que pasan los filtros (se combinan), primero lo vencido y lo que vence antes
    (el orden de la pantalla). Sin `estado` solo salen las abiertas. `vencidas`: las de plazo ya cumplido.
    `responsable_id`: las de esa cuenta; `sin_responsable`: las que nadie tiene. `estado`: uno o varios separados por
    coma (por_hacer, en_curso, en_espera, hecha, cancelada); lo «bloqueado» es `en_espera`. `por_vencer_dias`: las que
    vencen de hoy a N días (0 = hoy). `q`: texto en el título o la descripción. `limite`: de 1 a 500. Como la pantalla,
    antes pone al día las tareas automáticas (como mucho una vez cada 30 s). ValueError: un estado desconocido, días
    negativos, `vencidas` junto a `por_vencer_dias`, o `responsable_id` junto a `sin_responsable`."""
    from minka import acciones
    from minka import tareas_reglas as reglas
    from minka.db import SesionMinka

    if vencidas and por_vencer_dias is not None:
        raise ValueError("Se piden las vencidas o las que están por vencer, no las dos a la vez.")
    if sin_responsable and responsable_id:
        raise ValueError("Se piden las tareas de una persona o las que no tienen responsable, no las dos a la vez.")
    if por_vencer_dias is not None and not 0 <= int(por_vencer_dias) <= 366:
        raise ValueError("Los días por vencer van de 0 (hoy) a 366.")
    estados = [e.strip() for e in str(estado or "").split(",") if e.strip()]
    desconocidos = [e for e in estados if e not in reglas.ESTADOS]
    if desconocidos:
        raise ValueError(f"Estado desconocido: {', '.join(desconocidos)} (los que hay: {', '.join(reglas.ESTADOS)}).")
    async with SesionMinka() as sesion:
        return await acciones.listar_tareas(
            sesion, vista="vencidas" if vencidas else "todas", propias_de=None,
            responsable_id=0 if sin_responsable else (_id(responsable_id, "la cuenta responsable") if responsable_id else None),
            estado=",".join(estados) or None, q=(q or "").strip() or None,
            por_vencer_dias=int(por_vencer_dias) if por_vencer_dias is not None else None,
            limite=max(1, min(int(limite or 50), 500)))


def _serie_no(e, que: str) -> None:
    from minka import acciones

    if e.recurrencia:
        raise acciones.Rechazo(f"Es una serie de la agenda (se repite): se {que} desde la Agenda, "
                               "que deja elegir la fecha o toda la serie.")


def _con_nombres(ficha: dict) -> dict:
    """La ficha de un evento con el tipo y el estado también en palabras (lo que el bot escribe)."""
    return {**ficha, "tipo_nombre": ar.TIPOS.get(ficha["tipo"], ficha["tipo"]),
            "estado_nombre": ar.ESTADOS.get(ficha["estado"], ficha["estado"])}


async def solicitar(titulo: str, inicio, usuario_id: int, fin=None, lugar: str = "", descripcion: str = "", tipo: str = "otro",
                    modalidad: str = "presencial", vinculo: str | None = None) -> dict:
    """Una reunión o actividad POR CONFIRMAR: entra a la lista «Por confirmar» (no al calendario) hasta que alguien la
    confirme o la rechace. `inicio` y `fin`: «AAAA-MM-DD HH:MM» (o datetime, en la hora de la entidad si no trae zona); un
    `inicio` «AAAA-MM-DD» es todo el día. `tipo`: una clave de `tipos()`; `modalidad`: de `modalidades()`. Devuelve su
    ficha (`tareas.serializar_eventos`, más `tipo_nombre` y `estado_nombre`). Queda con origen «chat» y emite
    `evento.solicitado` (clave `evento:N:solicitado`). No mira si ya hay una parecida: para eso está `parecido`.
    ValueError: falta el título o pasa de 300 caracteres, una fecha no se entiende, el fin es anterior al inicio, el tipo
    o la modalidad no existen, el vínculo no es válido. PermissionError: la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka import tareas_reglas as reglas
    from minka.api_agenda import EventoEntrada
    from minka.db import SesionMinka

    titulo = " ".join(str(titulo or "").split())
    if not titulo:
        raise ValueError("Falta el título de la reunión (qué se solicita).")
    if len(titulo) > 300:
        raise ValueError("El título es muy largo: 300 caracteres como mucho.")
    vinculo = str(vinculo or "").strip()
    if vinculo and not reglas.vinculo_valido(vinculo):
        raise ValueError(f"Vínculo no válido: «{vinculo[:40]}» (va como doc:12, entrada:7 o pl:3).")
    comienza, con_hora = _momento(inicio, "el inicio")
    termina = _momento(fin, "el fin")[0] if fin else None
    u = await acciones.autor(usuario_id)
    datos = EventoEntrada(titulo=titulo, descripcion=str(descripcion or ""), tipo=tipo or "otro", estado=ar.POR_CONFIRMAR,
                          inicio=comienza, fin=termina, todo_el_dia=not con_hora, lugar=str(lugar or ""),
                          modalidad=modalidad or "presencial", vinculos=[vinculo] if vinculo else [])
    async with SesionMinka() as sesion:
        return _con_nombres(await acciones.crear_evento(sesion, datos, u, origen="chat"))


async def confirmar(evento_id: int, usuario_id: int) -> dict:
    """Da por buena una solicitud (por confirmar, o rechazada que se recupera): pasa al calendario como confirmada.
    Devuelve su ficha. Emite `evento.creado` (el tema «Agenda») y, si salió de un recibido, `entrada.agendada`.
    ValueError: no existe, o ya está en el calendario (confirmada, suspendida, realizada o cancelada). PermissionError:
    la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka.db import SesionMinka

    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        e = await acciones.evento(sesion, _id(evento_id, "la reunión"), bloquear=True)
        if ar.en_calendario(e.estado):
            estado = ar.ESTADOS.get(e.estado, e.estado).lower()
            raise acciones.Rechazo(f"Ya está en el calendario ({estado}): no hay nada que confirmar.")
        return _con_nombres(await acciones.confirmar_evento(sesion, e, u))


async def rechazar(evento_id: int, usuario_id: int, motivo: str = "") -> dict:
    """«No se hará» para una solicitud: queda descartada, con su historia y sus vínculos, fuera de la lista y del
    calendario (lo detectado en un documento no vuelve a proponerse). Devuelve su ficha. El `motivo` se recibe pero NO
    se guarda: el evento no tiene dónde (pendiente). Emite `evento.descartado` y pone al día lo que la nombra en el chat.
    ValueError: no existe, o no está por confirmar (lo confirmado se cancela). PermissionError: la cuenta que lo pide.
    Hace commit."""
    from minka import acciones
    from minka.db import SesionMinka

    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        e = await acciones.evento(sesion, _id(evento_id, "la reunión"), bloquear=True)
        return _con_nombres(await acciones.descartar_evento(sesion, e, u))


def _reprogramacion(e, inicio, fin, tz):
    """(inicio, fin, todo_el_dia) con que se mueve el evento `e` (pura). Un `inicio` que solo trae el día conserva la
    hora que el evento tenía (mover una reunión de las 10:00 a otro día la deja a las 10:00); si era de todo el día,
    sigue siéndolo. Un `fin` vacío conserva la duración (lo resuelve `acciones.reprogramar_evento`)."""
    from datetime import datetime as _dt

    comienza, con_hora = _momento(inicio, "la nueva fecha")
    termina = _momento(fin, "el nuevo fin")[0] if fin else None
    if con_hora:
        return comienza, termina, False
    if e.todo_el_dia:
        return comienza, termina, True
    return _dt.combine(comienza.date(), e.inicio.astimezone(tz).time().replace(tzinfo=None)), termina, False


async def reprogramar(evento_id: int, inicio, fin, usuario_id: int) -> dict:
    """Cambia SOLO la fecha y la hora, como arrastrar el evento en el calendario: lo demás no se toca, los
    recordatorios vuelven a avisar y lo que lo nombra en el chat se pone al día. `inicio`: «AAAA-MM-DD HH:MM», o
    «AAAA-MM-DD» para moverlo de día con la hora que tenía. `fin`: igual, o None para conservar la duración. Devuelve su
    ficha. Emite `evento.reprogramado`. ValueError: no existe, es una serie, está cancelado, descartado o realizado, una
    fecha no se entiende o el fin es anterior al inicio. PermissionError: la cuenta que lo pide. Hace commit."""
    from types import SimpleNamespace

    from minka import acciones
    from minka.db import SesionMinka

    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        e = await acciones.evento(sesion, _id(evento_id, "la actividad"), bloquear=True)
        _serie_no(e, "reprograma")
        if e.estado in ("cancelado", "descartado", "realizado"):
            estado = ar.ESTADOS.get(e.estado, e.estado).lower()
            raise acciones.Rechazo(f"La actividad está como «{estado}»: no se reprograma (se reactiva desde la Agenda).")
        comienza, termina, todo = _reprogramacion(e, inicio, fin, svc_zona())
        cambio = SimpleNamespace(inicio=comienza, fin=termina, todo_el_dia=todo, version=None)
        return _con_nombres(await acciones.reprogramar_evento(sesion, e, cambio, u))


async def cancelar(evento_id: int, usuario_id: int) -> dict:
    """Cancela lo que está en el calendario (confirmado o suspendido), como guardar el estado «Cancelado» en su ficha:
    queda con su historia, fuera de la programación del día y de los recordatorios. Devuelve su ficha. Emite
    `evento.cancelado` y pone al día lo que lo nombra en el chat. ValueError: no existe, es una serie, es una solicitud (se
    rechaza), ya estaba cancelado o ya se realizó. PermissionError: la cuenta que lo pide. Hace commit."""
    from minka import acciones
    from minka.db import SesionMinka

    u = await acciones.autor(usuario_id)
    async with SesionMinka() as sesion:
        e = await acciones.evento(sesion, _id(evento_id, "la actividad"), bloquear=True)
        _serie_no(e, "cancela")
        return _con_nombres(await acciones.cancelar_evento(sesion, e, u))


async def detalle_evento(evento_id: int) -> dict:
    """La ficha completa del evento, la de la pantalla (`tareas.serializar_eventos`: horas, lugar, modalidad, enlace,
    responsable, participantes con su rol, vínculos con su texto, quién lo creó y lo cambió, recordatorios, cómo se
    repite), más `tipo_nombre` y `estado_nombre`. ValueError si no existe (`evento`, en cambio, devuelve None). Solo
    lectura."""
    from minka import acciones
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        e = await acciones.evento(sesion, _id(evento_id, "la actividad"))
        return _con_nombres(await acciones.ficha_evento(sesion, e))


async def solicitudes() -> list[dict]:
    """La lista «Por confirmar» de la pantalla: las fichas de lo solicitado que aún no está en el calendario (hasta una
    semana después de su fecha), por fecha, cada una con `tipo_nombre`, `pasado` (su fecha ya pasó) y `choques` (lo que
    ya ocupa esa hora en la agenda confirmada: la misma lista de `POST /agenda/verificar`). `por_confirmar`, la lectura
    breve de antes, sigue igual. Solo lectura."""
    from minka import acciones
    from minka.api_agenda import _choques_de_solicitud
    from minka.db import SesionMinka

    async with SesionMinka() as sesion:
        fichas = await acciones.por_confirmar(sesion, False, lambda e, d: _choques_de_solicitud(sesion, e, d))
    return [{**f, "tipo_nombre": ar.TIPOS.get(f["tipo"], f["tipo"])} for f in fichas]


async def programacion_del_dia(fecha: str | None = None) -> dict:
    """La programación de un día como datos, los mismos que arma el aviso de cada mañana (`programacion.del_dia`):
    {fecha, n, resumen, actividades: [{hora, titulo, lugar}], ruta}. `fecha`: «AAAA-MM-DD»; sin ella, hoy (el día del
    despacho). Solo lo confirmado, con las series desplegadas; un día sin actividades da n = 0 y la lista vacía. No
    emite ni escribe nada. ValueError si la fecha no se entiende."""
    from datetime import date as _date

    from minka import programacion
    from minka.db import SesionMinka

    dia = None
    if fecha:
        try:
            dia = _date.fromisoformat(str(fecha).strip()[:10])
        except ValueError:
            raise ValueError("No se entiende la fecha: va como AAAA-MM-DD.") from None
    async with SesionMinka() as sesion:
        return await programacion.del_dia(sesion, dia)


# --- lo que le pasa a Qillqa, por el bus (después de su commit) -------------------------------------------------------


def _id_de(evento, prefijo: str) -> int | None:
    entidad = str((evento.datos or {}).get("entidad") or "")
    return int(entidad.split(":", 1)[1]) if entidad.startswith(f"{prefijo}:") and entidad.split(":", 1)[1].isdigit() else None


async def al_documento(evento) -> None:
    """«documento.numerado» o «documento.estado»: sus eventos detectados y sus tareas automáticas con la etiqueta vigente."""
    from tiqsi.modulo import opcional

    from minka import agenda_detectada
    from minka import tareas_automaticas
    from minka.db import SesionMinka

    doc_id, docs = _id_de(evento, "doc"), opcional("documentos.v1")
    if doc_id is None or docs is None:
        return
    ficha = (await docs.fichas([doc_id])).get(doc_id)
    if ficha is None:
        return
    async with SesionMinka() as sesion:
        await agenda_detectada.recomponer_de_documento(sesion, ficha)
        await tareas_automaticas.recomponer_de_documento(sesion, ficha)
        await sesion.commit()


async def al_eliminado(evento) -> None:
    """«documento.eliminado», «proyecto.eliminado» o «entrada.eliminada» (un recibido a la papelera, 2026-11-12): lo que el
    documento anunciaba y nadie tocó se va con él (los recibidos, por la conciliación de la Agenda), y los vínculos
    que apuntaban a lo eliminado quedan marcados (como en las relaciones de Qillqa: el texto de quien vinculaba sigue)."""
    from datetime import datetime

    from sqlalchemy import select

    from minka.modelos import VinculoMinka
    from minka import agenda_detectada
    from minka.db import SesionMinka

    nodo = str((evento.datos or {}).get("entidad") or "")
    if ":" not in nodo:
        return
    etiqueta = etiqueta_de_eliminado(evento.datos)
    async with SesionMinka() as sesion:
        if nodo.startswith("doc:"):
            await agenda_detectada.al_eliminar_origen(sesion, nodo)
        ahora = datetime.now().astimezone().isoformat(timespec="seconds")
        for v in (await sesion.execute(select(VinculoMinka).where(VinculoMinka.destino == nodo))).scalars().all():
            if not (v.datos or {}).get("destino_eliminado"):
                v.datos = {**(v.datos or {}), "destino_eliminado": {"etiqueta": etiqueta, "fecha": ahora}}
        await sesion.commit()


def etiqueta_de_eliminado(sobre: dict | None) -> str:
    """Cómo se llamaba lo eliminado: la `etiqueta` de Qillqasqa (arriba del sobre) o, de un recibido de la Mesa de Partes
    («entrada.eliminada», 2026-11-12), su asunto (dentro de `datos`). Pura."""
    s = sobre or {}
    d = s.get("datos") if isinstance(s.get("datos"), dict) else {}
    return str(s.get("etiqueta") or d.get("etiqueta") or d.get("asunto") or "")[:200]


def sin_marca_de_eliminado(datos: dict | None) -> dict | None:
    """Los datos de un vínculo sin `destino_eliminado`, o None si no la tenía (no hay que tocarlo). Pura."""
    if not (datos or {}).get("destino_eliminado"):
        return None
    return {k: v for k, v in (datos or {}).items() if k != "destino_eliminado"}


async def al_restaurado(evento) -> None:
    """«entrada.restaurada» (2026-11-12): el recibido volvió de la papelera con su número; los vínculos que lo marcaban
    como eliminado dejan de hacerlo."""
    from sqlalchemy import select

    from minka.modelos import VinculoMinka
    from minka.db import SesionMinka

    nodo = str((evento.datos or {}).get("entidad") or "")
    if ":" not in nodo:
        return
    async with SesionMinka() as sesion:
        for v in (await sesion.execute(select(VinculoMinka).where(VinculoMinka.destino == nodo))).scalars().all():
            limpio = sin_marca_de_eliminado(v.datos)
            if limpio is not None:
                v.datos = limpio
        await sesion.commit()


async def al_recibido(evento) -> None:
    """«entrada.registrada»: lo que el recibido anuncia (reunión, citación…), propuesto en la agenda."""
    from types import SimpleNamespace

    from tiqsi.modulo import opcional

    from minka import agenda_detectada
    from minka.db import SesionMinka

    entrada_id, recibidos = _id_de(evento, "entrada"), opcional("recibidos.v1")
    if entrada_id is None or recibidos is None:
        return
    ficha = await recibidos.ficha(entrada_id)
    if ficha is None:
        return
    quien = (evento.datos or {}).get("emitido_por")
    async with SesionMinka() as sesion:
        await agenda_detectada.proponer_de_entrada(sesion, ficha, SimpleNamespace(id=quien) if quien else None)
        await sesion.commit()
    await respuesta_de_invitado(ficha.get("responde_a_documento_id"), entrada_id, ficha.get("respuesta_tipo"), quien)


async def respuesta_de_invitado(doc_id: int | None, entrada_id: int | None, respuesta_tipo: str | None,
                                usuario_id: int | None = None, cambio: str | None = None) -> list[int]:
    """Un recibido contesta el oficio `doc_id` de la entidad (2026-12-15, minka/respuestas.py): si dice que confirma, que
    no asistirá o que pide reprogramar, eso queda como la respuesta de ese invitado en cada actividad próxima vinculada al
    oficio, con el recibido como fuente. Lo que puso una persona no se pisa. Nunca falla: → los ids de las actividades."""
    import logging

    from minka import respuestas as rs
    from minka.db import SesionMinka

    estado = rs.de_documento(respuesta_tipo, cambio)
    if not doc_id or not estado:
        return []
    try:
        async with SesionMinka() as sesion:
            ids = await rs.al_responder(sesion, int(doc_id), entrada_id, estado, usuario_id)
            await sesion.commit()
            # El recibido que confirma al último invitado que faltaba confirma la actividad (2026-12-16).
            from minka.modelos import EventoAgenda

            for i in ids:
                await rs.confirmar_si_todos(sesion, await sesion.get(EventoAgenda, i), usuario_id)
        return ids
    except Exception:  # noqa: BLE001: la respuesta es un dato más; el registro del recibido no depende de ella
        logging.getLogger("qillqa.tareas").exception("No se pudo anotar la respuesta del recibido %s al oficio %s", entrada_id, doc_id)
        return []


async def resolver_tarea(ident: str) -> dict | None:
    """«tareas:tarea:<id>» → {titulo («Tarea: …»), estado, enlace}."""
    t = await tarea(int(ident)) if ident.isdigit() else None
    return {"titulo": f"Tarea: {t['titulo'][:90]}", "estado": t["estado"], "enlace": f"/tareas?tarea={t['id']}"} if t else None


async def resolver_evento(ident: str) -> dict | None:
    """«tareas:evento:<id>» → {titulo («Evento: …»), estado, enlace}."""
    e = await evento(int(ident)) if ident.isdigit() else None
    return {"titulo": f"Evento: {e['titulo'][:90]}", "estado": e["estado"], "enlace": f"/agenda?evento={e['id']}"} if e else None


# --- los horarios de lo que sale solo (2026-11-14, el centro de control del bot de Qillqa) ---------------------------


async def ventana_programacion() -> dict:
    """La ventana de la mañana en que salen la programación del día y los plazos, de dónde viene y la de fábrica, y cómo
    se avisan los recordatorios (de solo lectura) → {desde, hasta, origen, de_fabrica, recordatorios}."""
    from minka import agenda_reglas as ar, programacion

    (desde, hasta), origen = await programacion.ventana_vigente()
    return {"desde": desde, "hasta": hasta, "origen": origen, "de_fabrica": {"desde": programacion.HORA, "hasta": programacion.HORA_HASTA},
            "entorno": dict(zip(("desde", "hasta"), programacion.ventana())),
            "recordatorios": {"minutos_por_tipo": dict(ar.MINUTOS_RECORDATORIO), "todo_el_dia_vispera": ar.HORA_AVISO_TODO_EL_DIA,
                              "dia_completo_desde": ar.HORA_DEL_DIA_COMPLETO}}


async def fijar_ventana_programacion(desde: int | None, hasta: int | None) -> dict:
    """Fija la ventana (None, None: vuelve la del entorno). `ValueError` con el motivo si no forma una ventana."""
    from minka import programacion

    await programacion.fijar_ventana(desde, hasta)
    return await ventana_programacion()


class _Superficie:
    """Resuelve cada nombre al usarlo y rechaza lo que no está en la lista (el contrato se cumple)."""

    def __init__(self, nombre: str, funciones: tuple[str, ...], propias: dict | None = None) -> None:
        # `propias`: las funciones que llevan el mismo nombre en dos capacidades (las `fuentes` de consolidados de
        # «tareas.v1» y «agenda.v1», 2026-11-12), con la suya cada una.
        self._nombre, self._funciones, self._propias = nombre, funciones, dict(propias or {})

    def __getattr__(self, nombre: str):
        if nombre in self._propias:
            return self._propias[nombre]
        if nombre in self._funciones:
            return globals()[nombre]
        raise AttributeError(f"«{nombre}» no es parte de «{self._nombre}» (servicios/minka_contrato.py)")

    def __dir__(self):
        return sorted({*self._funciones, *self._propias})


# --- el motor de consolidados de Qillqa (2026-11-12, auditoría de integraciones, pendiente 11; minka/consolidados.py) ----


async def _fuentes_tareas() -> list[dict]:
    from minka import consolidados

    return await consolidados.fuentes("tareas.v1")


async def _fuentes_agenda() -> list[dict]:
    from minka import consolidados

    return await consolidados.fuentes("agenda.v1")


async def _consolidado(clave: str, filtros: list[dict] | None = None) -> list[dict]:
    from minka import consolidados

    return await consolidados.consolidado(clave, filtros)


async def _mapa() -> dict:
    """Las tareas y los eventos que vinculan algo, para el Mapa de relaciones (pendiente del 2026-10-06)."""
    from minka import consolidados

    return await consolidados.mapa()


TAREAS_V1 = _Superficie("tareas.v1", ("tarea", "crear", "tareas_de",
                                      # lo que hace el bot (2026-11-10)
                                      "crear_tarea", "completar", "comentar", "asignar", "cambiar_plazo", "detalle_tarea",
                                      "listar",
                                      # 2026-11-12
                                      "reabrir"),
                        propias={"fuentes": _fuentes_tareas, "consolidado": _consolidado, "mapa": _mapa})
AGENDA_V1 = _Superficie("agenda.v1", ("evento", "parecido", "reunion_parecida", "sincronizar_documento",
                                      "registrar_actividades", "tipos", "modalidades", "agenda_entre", "por_confirmar",
                                      "del_periodo", "actividades_de", "cambiar_actividad", "crear_actividad", "ficha",
                                      # lo que un documento cambia en la agenda (2026-11-11)
                                      "cambio_propuesto", "aplicar_cambio",
                                      # la respuesta de un invitado, por el recibido que contesta su oficio (2026-12-15)
                                      "respuesta_de_invitado",
                                      # lo que hace el bot (2026-11-10)
                                      "solicitar", "confirmar", "rechazar", "reprogramar", "cancelar", "detalle_evento",
                                      "solicitudes", "programacion_del_dia",
                                      # la programación del día en una sola imagen (2026-11-14)
                                      "ficha_programacion",
                                      # los horarios de lo que sale solo (2026-11-14)
                                      "ventana_programacion", "fijar_ventana_programacion"),
                        propias={"fuentes": _fuentes_agenda, "consolidado": _consolidado})


class _VinculosV1:
    """Resuelve cada nombre al usarlo y rechaza lo que no está en la lista (el contrato se cumple)."""

    def __getattr__(self, nombre: str):
        if nombre in FUNCIONES:
            return globals()[nombre]
        raise AttributeError(f"«{nombre}» no es parte de «vinculos.v1» (servicios/minka_contrato.py)")

    def __dir__(self):
        return sorted(FUNCIONES)


VINCULOS_V1 = _VinculosV1()
