"""minka/consolidados.py — lo que Tareas y Agenda APORTA al motor de consolidados de Qillqa (2026-11-12, auditoría de
integraciones de Qillqa, pendiente 11; el contrato vive en `tiqsi/consolidados.py` y el anfitrión reúne toda capacidad
que ofrezca `fuentes`).

Dos fuentes, con sus campos declarados y sus filas con `_id`, `_procedencia` y `_enlace`:

- `tareas` («tareas.v1»): cada tarea con su estado, prioridad, responsable, plazo, si venció, lista, etiquetas, origen y
  lo que vincula («doc:12», «entrada:5»…);
- `agenda` («agenda.v1»): cada evento (una fila por evento: una serie es una fila, con su primera fecha) con su tipo,
  estado, inicio, lugar, modalidad, la COMISIÓN con su nombre oficial del catálogo legislativo («catalogos.v1»: la que
  casa con el título por el mismo criterio con que la Agenda reconoce el órgano, `agenda_cambios.mismo_organo`), sus
  participantes y lo que vincula.

Nada se inventa: lo que falta viaja como None. Lo puro (las fuentes, las filas, la comisión oficial) lo prueba
tests/test_consolidados.py.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from tiqsi.consolidados import Campo, Fuente

from minka import agenda_reglas as ar
from minka import tareas_reglas as reglas

FUENTE_TAREAS = Fuente(
    clave="tareas", nombre="Tareas", modulo="tareas", objeto="tarea", ruta="/tareas?abrir={_id}",
    descripcion="Las tareas del equipo: estado, prioridad, responsable, plazo, si venció, su lista, sus etiquetas y lo que vinculan.",
    campos=(
        Campo("id", "N.º", "numero", agrupable=False), Campo("titulo", "Tarea", agrupable=False),
        Campo("estado", "Estado", orden=tuple(reglas.ETIQUETA_ESTADO[e] for e in reglas.ESTADOS)),
        Campo("prioridad", "Prioridad"), Campo("importante", "Importante", "booleano"),
        Campo("responsable_id", "Responsable", "usuario"), Campo("vence", "Vence", "fecha"),
        Campo("vencida", "Vencida", "booleano"), Campo("lista", "Lista"), Campo("etiquetas", "Etiquetas", "lista"),
        Campo("origen", "De dónde vino"), Campo("vinculos", "Vinculada a", "lista", agrupable=False),
        Campo("creada", "Creada", "fecha"),
    ),
    predeterminadas=("titulo", "estado", "prioridad", "responsable_id", "vence", "vencida", "lista"),
    orden="vence",
)
FUENTE_AGENDA = Fuente(
    clave="agenda", nombre="Agenda", modulo="tareas", objeto="evento", ruta="/agenda?abrir={_id}",
    descripcion="Los eventos de la Agenda: tipo, estado, fecha, lugar, modalidad, la comisión (con su nombre oficial), "
                "los participantes y lo que vinculan. Una serie es una fila, con su primera fecha.",
    campos=(
        Campo("id", "N.º", "numero", agrupable=False), Campo("titulo", "Evento", agrupable=False),
        Campo("tipo", "Tipo", orden=tuple(ar.TIPOS.values())), Campo("estado", "Estado", orden=tuple(ar.ESTADOS.values())),
        Campo("inicio", "Fecha", "fecha"), Campo("hora", "Hora", agrupable=False), Campo("lugar", "Lugar"),
        Campo("modalidad", "Modalidad"), Campo("comision", "Comisión", procedencia="catálogo legislativo"),
        Campo("serie", "Se repite", "booleano"), Campo("responsable_id", "Responsable", "usuario"),
        Campo("participantes", "Participantes", "lista", agrupable=False), Campo("n_participantes", "Participantes (n.º)", "numero"),
        Campo("origen", "De dónde vino"), Campo("vinculos", "Vinculado a", "lista", agrupable=False),
    ),
    predeterminadas=("inicio", "hora", "titulo", "tipo", "estado", "lugar", "comision"),
    orden="-inicio",
)
POR_CAPACIDAD = {"tareas.v1": (FUENTE_TAREAS,), "agenda.v1": (FUENTE_AGENDA,)}


def vigentes(filas) -> list[tuple[str, str]]:
    """(origen, destino) de los vínculos cuyo destino sigue existiendo: los que quedaron marcados `destino_eliminado`
    (un documento, un proyecto o un recibido que se borró; `contrato.al_eliminado`) guardan su nombre para quien
    vinculaba, pero no cuentan en el Mapa ni en los consolidados (2026-11-12, el pendiente del 2026-10-06). Puro."""
    return [(o, d) for o, d, datos in filas if not (datos or {}).get("destino_eliminado")]


def _nulo(v):
    return v if v not in ("", None, [], {}) else None


def comision_oficial(titulo: str, tipo: str, comisiones: list[str]) -> str | None:
    """El nombre oficial de la comisión de un evento: la ÚNICA del catálogo que es el mismo órgano que su título
    (`agenda_cambios.clave_organo` y `mismo_organo`); None si no es de una comisión, si ninguna casa o si casan varias.
    Puro."""
    from minka.agenda_cambios import clave_organo, mismo_organo

    clave = clave_organo(titulo or "", tipo)
    if not clave.startswith("comision"):
        return None
    casan = [c for c in comisiones if mismo_organo(clave, clave_organo(f"Comisión de {c}" if "comision" not in c.lower() else c))]
    return casan[0] if len(casan) == 1 else None


def fila_de_tarea(t, lista: str | None, vinculos: list[str], ahora: datetime, tz) -> dict:
    return {
        "id": t.id, "titulo": t.titulo, "estado": reglas.ETIQUETA_ESTADO.get(t.estado, t.estado),
        "prioridad": reglas.ETIQUETA_PRIORIDAD.get(t.prioridad, t.prioridad), "importante": bool(t.importante),
        "responsable_id": t.responsable_id, "vence": t.vence_en.astimezone(tz).date().isoformat() if t.vence_en else None,
        "vencida": reglas.vencida_o_pasada(t, ahora, tz)[0],
        "lista": _nulo(lista), "etiquetas": _nulo(list(t.etiquetas or [])), "origen": _nulo(t.origen),
        "vinculos": _nulo(sorted(vinculos)), "creada": t.creado_en.astimezone(tz).date().isoformat() if getattr(t, "creado_en", None) else None,
        "_id": t.id, "_procedencia": f"tarea {t.id} (Tareas y Agenda)", "_enlace": f"/tareas?abrir={t.id}",
    }


def fila_de_evento(e, participantes: list[str], vinculos: list[str], comisiones: list[str], tz) -> dict:
    inicio = e.inicio.astimezone(tz) if e.inicio else None
    return {
        "id": e.id, "titulo": e.titulo, "tipo": ar.TIPOS.get(e.tipo, e.tipo), "estado": ar.ESTADOS.get(e.estado, e.estado),
        "inicio": inicio.date().isoformat() if inicio else None,
        "hora": None if e.todo_el_dia or inicio is None else inicio.strftime("%H:%M"),
        "lugar": _nulo(e.lugar), "modalidad": ar.MODALIDADES.get(e.modalidad, _nulo(e.modalidad)),
        "comision": comision_oficial(e.titulo, e.tipo, comisiones), "serie": bool(e.recurrencia),
        "responsable_id": e.responsable_id, "participantes": _nulo(participantes), "n_participantes": len(participantes),
        "origen": _nulo(e.origen), "vinculos": _nulo(sorted(vinculos)),
        "_id": e.id, "_procedencia": f"evento {e.id} de la Agenda (Tareas y Agenda)", "_enlace": f"/agenda?abrir={e.id}",
    }


def para_el_mapa(tareas, eventos, vinculos: list[tuple[str, str]]) -> dict:
    """Las tareas y los eventos que vinculan algo, y sus vínculos, para el Mapa de relaciones de Qillqa (2026-11-12): una
    tarea o un evento sin vínculos no se dibuja. `tareas`/`eventos`: filas con id, titulo y estado. Puro."""
    con = {o for o, _ in vinculos}
    return {
        "tareas": [{"id": t.id, "titulo": t.titulo, "estado": reglas.ETIQUETA_ESTADO.get(t.estado, t.estado)} for t in tareas if f"tarea:{t.id}" in con],
        "eventos": [{"id": e.id, "titulo": e.titulo, "estado": ar.ESTADOS.get(e.estado, e.estado)} for e in eventos if f"evento:{e.id}" in con],
        "vinculos": [{"origen": o, "destino": d} for o, d in vinculos],
    }


async def mapa() -> dict:
    from minka.db import SesionMinka
    from minka.modelos import EventoAgenda, Tarea, VinculoMinka

    async with SesionMinka() as sesion:
        vinculos = vigentes((await sesion.execute(select(VinculoMinka.origen, VinculoMinka.destino, VinculoMinka.datos))).all())
        if not vinculos:
            return {"tareas": [], "eventos": [], "vinculos": []}
        tareas = (await sesion.execute(select(Tarea.id, Tarea.titulo, Tarea.estado))).all()
        eventos = (await sesion.execute(select(EventoAgenda.id, EventoAgenda.titulo, EventoAgenda.estado))).all()
    return para_el_mapa(tareas, eventos, vinculos)


async def fuentes(capacidad: str) -> list[dict]:
    return [f.como_dict() for f in POR_CAPACIDAD.get(capacidad, ())]


async def consolidado(clave: str, filtros: list[dict] | None = None) -> list[dict]:
    """Las filas de una fuente (todas: el motor aplica los filtros)."""
    from tiqsi.modulo import opcional

    from minka.db import SesionMinka
    from minka.modelos import EventoAgenda, EventoParticipante, ListaTareas, Tarea, VinculoMinka
    from minka.tareas import zona

    tz = zona()
    async with SesionMinka() as sesion:
        vinculos: dict[str, list[str]] = {}
        for origen, destino in vigentes((await sesion.execute(select(VinculoMinka.origen, VinculoMinka.destino, VinculoMinka.datos))).all()):
            vinculos.setdefault(origen, []).append(destino)
        if clave == "tareas":
            listas = {i: n for i, n in (await sesion.execute(select(ListaTareas.id, ListaTareas.nombre))).all()}
            ahora = reglas.ahora_utc()
            return [fila_de_tarea(t, listas.get(t.lista_id), vinculos.get(f"tarea:{t.id}", []), ahora, tz)
                    for t in (await sesion.execute(select(Tarea).order_by(Tarea.id))).scalars()]
        if clave == "agenda":
            catalogos = opcional("catalogos.v1")
            comisiones = list(catalogos.comisiones()) if catalogos is not None else []
            gente: dict[int, list[str]] = {}
            for eid, nombre in (await sesion.execute(select(EventoParticipante.evento_id, EventoParticipante.nombre))).all():
                if nombre:
                    gente.setdefault(eid, []).append(nombre)
            return [fila_de_evento(e, gente.get(e.id, []), vinculos.get(f"evento:{e.id}", []), comisiones, tz)
                    for e in (await sesion.execute(select(EventoAgenda).order_by(EventoAgenda.id))).scalars()]
    return []
