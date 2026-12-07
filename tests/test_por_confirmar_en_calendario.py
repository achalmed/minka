"""Lo por confirmar que se pone en el calendario (2026-11-24): qué choca, qué se guarda y que no cambia lo demás."""
from __future__ import annotations

import asyncio
from datetime import datetime
from types import SimpleNamespace

from sqlalchemy.dialects import postgresql

from minka import acciones
from minka import agenda_reglas as ar
from minka.db import MIGRACIONES
from minka.modelos import EventoAgenda


def _oc(clave, desde, hasta, estado="propuesto", **mas):
    return {"clave": clave, "id": int(clave.split(":")[0]), "titulo": clave, "tipo": "externa", "estado": estado,
            "inicio": f"2026-11-25T{desde}:00-05:00", "fin": f"2026-11-25T{hasta}:00-05:00" if hasta else None,
            "todo_el_dia": False, **mas}


def test_claves_en_choque_marca_solo_las_propuestas():
    confirmadas = [_oc("1:a", "10:00", "13:00", "confirmado"), _oc("2:a", "10:30", "11:00", "confirmado")]
    propuestas = [_oc("3:a", "12:30", "14:00"), _oc("4:a", "16:00", None), _oc("5:a", "16:30", "17:00"), _oc("6:a", "19:00", "20:00")]
    assert ar.claves_en_choque(propuestas, confirmadas) == {"3:a", "4:a", "5:a"}
    assert ar.claves_en_choque([], confirmadas) == set()
    # Lo suspendido no ocupa la hora.
    assert ar.claves_en_choque([_oc("3:a", "10:00", "11:00")], [_oc("1:a", "10:00", "13:00", "suspendido")]) == set()


class _Sesion:
    def __init__(self, ids):
        self.ids, self.consultas, self.commits = ids, [], 0

    async def execute(self, consulta):
        self.consultas.append(str(consulta.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True})))
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: self.ids))

    async def commit(self):
        self.commits += 1


def test_poner_en_calendario_solo_lo_por_confirmar_y_sin_tocar_la_version():
    s = _Sesion([3, 7])
    assert asyncio.run(acciones.poner_en_calendario(s, [7, 3, 7], True)) == [3, 7]
    orden = s.consultas[0]
    assert "puesta_en_calendario=true" in orden and "estado = 'propuesto'" in orden and "IN (3, 7)" in orden
    assert "version" not in orden.split("WHERE")[0]
    assert "actualizado_en=agenda_eventos.actualizado_en" in orden   # ni quién ni cuándo se tocó
    assert s.commits == 1


def test_poner_en_calendario_sin_ids_no_escribe():
    s = _Sesion([])
    assert asyncio.run(acciones.poner_en_calendario(s, [], True)) == []
    assert not s.consultas and not s.commits


def test_la_columna_nace_apagada_y_se_migra():
    col = EventoAgenda.__table__.c.puesta_en_calendario
    assert col.nullable is False and col.default.arg is False
    assert any("puesta_en_calendario boolean NOT NULL DEFAULT false" in m for m in MIGRACIONES)
