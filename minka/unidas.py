"""minka/unidas.py — el Directorio unió fichas repetidas («directorio.unidas», 2026-11-12; qillqa
backend/app/servicios/unidas.py): lo de Tareas y Agenda que apunta a una ficha unida pasa a la que quedó.

- Los participantes de un evento (`agenda_participantes.persona_id`): si la que quedó ya estaba en ese evento, la fila
  repetida se va (queda la que se agregó primero); el nombre escrito se queda como estaba.
- Los vínculos de tareas y eventos con «persona:N» o «inst:N» (`minka_vinculos.destino`), sin repetir
  (`tareas.repuntar_vinculos`, el mismo de la fusión de eventos).

Idempotente: una segunda entrega no cambia nada.
"""
from __future__ import annotations

from sqlalchemy import delete, exists, select, update
from sqlalchemy.orm import aliased

PREFIJO = {"persona": "persona", "institucion": "inst"}


def leer(datos) -> dict | None:
    """{clase, viejos, nuevo} de «directorio.unidas», o None si no trae qué hacer."""
    d = datos or {}
    try:
        nuevo = int(d.get("nuevo") or 0)
        viejos = [int(v) for v in d.get("viejos") or () if v and int(v) != nuevo]
    except (TypeError, ValueError):
        return None
    if d.get("clase") not in PREFIJO or not nuevo or not viejos:
        return None
    return {"clase": d["clase"], "viejos": viejos, "nuevo": nuevo}


def claves(d: dict) -> tuple[list[str], str]:
    """Las claves de vínculo de los viejos y la del nuevo («persona:5» → «persona:3»)."""
    p = PREFIJO[d["clase"]]
    return [f"{p}:{v}" for v in d["viejos"]], f"{p}:{d['nuevo']}"


def sentencias_participantes(d: dict) -> list:
    """Pasar los participantes a la persona que quedó y quitar la fila repetida en un mismo evento (vacío si no son
    personas)."""
    from minka.modelos import EventoParticipante as P

    if d["clase"] != "persona":
        return []
    otro = aliased(P)
    repetido = exists(select(otro.id).where(otro.evento_id == P.evento_id, otro.persona_id == d["nuevo"], otro.id < P.id))
    return [update(P).where(P.persona_id.in_(d["viejos"])).values(persona_id=d["nuevo"]),
            delete(P).where(P.persona_id == d["nuevo"], repetido)]


async def al_unidas(evento) -> None:
    d = leer(evento.datos)
    if d is None:
        return
    from minka.db import SesionMinka
    from minka.tareas import repuntar_vinculos

    viejas, nueva = claves(d)
    async with SesionMinka() as sesion:
        for s in sentencias_participantes(d):
            await sesion.execute(s)
        await repuntar_vinculos(sesion, viejas, nueva)
        await sesion.commit()
