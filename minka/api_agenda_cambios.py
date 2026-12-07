"""Lo que un documento cambia en la agenda, por HTTP (2026-11-11, agenda_cambios.py): la Mesa de Partes lo pide al registrar
el recibido que reprograma, suspende, cancela o actualiza una actividad que ya está (por el anfitrión web,
«agenda.aplicar_cambio»).

    POST /api/agenda/cambios/proponer   {actividad}                       → lo que haría, sin escribir
    POST /api/agenda/cambios/aplicar    {actividad, destino, eleccion?}   → lo aplica y vincula el recibido
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from tiqsi.puertos import Usuario, usuario_actual

from minka import acciones
from minka import agenda_cambios
from minka import tareas_reglas as reglas
from minka.db import obtener_sesion_minka

router = APIRouter(prefix="/api/agenda/cambios", tags=["agenda"])


class CambioEntrada(BaseModel):
    actividad: dict
    destino: str = Field("", max_length=40)     # «entrada:12»: el recibido que trae el cambio
    eleccion: str | None = Field(None, max_length=40)   # la `clave` de la candidata que eligió la persona


@router.post("/proponer")
async def proponer(datos: CambioEntrada, usuario: Usuario = Depends(usuario_actual),
                   sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    with acciones.como_http():
        acciones.puede_escribir(usuario)
    return await agenda_cambios.proponer(sesion, datos.actividad)


@router.post("/aplicar")
async def aplicar(datos: CambioEntrada, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion_minka)) -> dict:
    """Aplica el cambio en la actividad que ya está y vincula el recibido. «crear» no crea nada: la web agenda la
    actividad nueva por confirmar, como siempre; «elegir», sin `eleccion`, tampoco escribe."""
    with acciones.como_http():
        acciones.puede_escribir(usuario)
    destino = datos.destino.strip()
    if destino and not reglas.vinculo_valido(destino):
        raise HTTPException(422, "El recibido va como entrada:N.")
    try:
        return await agenda_cambios.aplicar(sesion, datos.actividad, destino, usuario, datos.eleccion)
    except agenda_cambios.Eleccion as e:
        raise HTTPException(409, str(e)) from None
