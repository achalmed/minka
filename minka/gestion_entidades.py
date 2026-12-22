"""LOS PLAZOS DE CADA ENTIDAD (2026-12-21, Edison: «fechas de cada ministerio, de cada organización autónoma, de municipios, de
gobiernos regionales… necesitamos todo completo»). La otra mitad del calendario de la gestión pública: gestion_publica.py trae los
sistemas que obligan a todos (presupuesto, inversiones, abastecimiento…) y este archivo, lo propio de cada entidad.

Cada `Plazo` dice cuándo cae de una de dos maneras:
- `regla`: la norma lo fija igual todos los años (certeza «norma»);
- `publicadas`: las fechas que la entidad publicó, por año (certeza «oficial»). Si el plazo `repite`, los años siguientes se
  calculan con las del último publicado, en día hábil, y quedan como «estimada»; si no, solo existe en los años publicados.
Con las dos, lo publicado manda en su año y la regla rige los demás.

Aquí, cómo se calcula; los datos, en gestion_entidades_tabla.py. Lo que no tiene fuente oficial no entra. Puro."""
from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, timedelta

N, R, L = "nacional", "regional", "local"
TODOS = (N, R, L)

GRUPOS: dict[str, str] = {
    "ministerios": "Ministerios",
    "autonomos": "Poderes del Estado y organismos autónomos",
    "territorio": "Regiones y municipalidades",
    "comunes": "Toda entidad pública",
}


@dataclass(frozen=True)
class Entidad:
    grupo: str
    nombre: str
    resumen: str


@dataclass(frozen=True)
class Plazo:
    entidad: str
    clave: str
    proceso: str
    nombre: str              # «{a}» es el año de la fecha; «{a-1}» y «{a+1}», el anterior y el siguiente. También en `corto`
    corto: str               # el que cabe en un día del calendario (30 letras)
    fuente: str
    responsable: str = ""
    alcance: tuple[str, ...] = ()
    regla: Callable | None = None
    publicadas: dict[int, tuple[str, str] | str] = field(default_factory=dict)
    repite: bool = True
    mismo_dia: bool = False  # al estimar, cae en el mismo día de la semana (un examen en domingo) y no en el hábil siguiente
    nota: str = ""
    principal: bool = False
    certeza: str = ""        # la de la regla, si no es la norma: «estimada» cuando ninguna norma fija el día y se marca el usual

    def en(self, a: int, h) -> tuple[date | None, date, str] | None:
        """(desde, hasta, certeza) del año `a`, o None si ese año no existe."""
        if a in self.publicadas:
            return (*_tramo(self.publicadas[a]), self.certeza or "oficial")
        if self.regla is not None:
            dado = self.regla(a, h)
            if dado is None:
                return None
            return (*(dado if isinstance(dado, tuple) else (None, dado)), self.certeza or "norma")
        modelo = max((x for x in self.publicadas if x < a), default=None)
        if modelo is None or not self.repite:
            return None
        desde, hasta = _tramo(self.publicadas[modelo])
        def corre(d: date) -> date:
            return _mismo_dia(d, a - modelo) if self.mismo_dia else _corrido(d, a - modelo, h)
        return corre(desde) if desde else None, corre(hasta), "estimada"


def con_anio(texto: str, a: int) -> str:
    """«Beca 18-{a+1}» en 2026 es «Beca 18-2027»."""
    return re.sub(r"\{a([+-]\d)?\}", lambda m: str(a + int(m[1] or 0)), texto)


def _tramo(v: tuple[str, str] | str) -> tuple[date | None, date]:
    return (None, date.fromisoformat(v)) if isinstance(v, str) else (date.fromisoformat(v[0]), date.fromisoformat(v[1]))


def _corrido(d: date, anios: int, h) -> date:
    dia = min(d.day, 28) if d.month == 2 else d.day
    return h.desde(date(d.year + anios, d.month, dia))


def _mismo_dia(d: date, anios: int) -> date:
    """El día más cercano a esa fecha, años después, que cae en el mismo día de la semana."""
    alla = date(d.year + anios, d.month, min(d.day, 28) if d.month == 2 else d.day)
    corre = (d.weekday() - alla.weekday()) % 7
    return alla + timedelta(days=corre if corre <= 3 else corre - 7)


# --- las reglas que se repiten --------------------------------------------------------------------------------------------
def el(mes: int, dia: int) -> Callable:
    """Ese día, tal cual."""
    return lambda a, h: date(a, mes, dia)


def entre(m1: int, d1: int, m2: int, d2: int) -> Callable:
    return lambda a, h: (date(a, m1, d1), date(a, m2, d2))


def ultimo_habil(mes: int) -> Callable:
    return lambda a, h: h.hasta(date(a + mes // 12, mes % 12 + 1, 1) - timedelta(days=1))


def habiles_desde(mes: int, dia: int, n: int) -> Callable:
    """El n-ésimo día hábil contado desde ese día (inclusive)."""
    return lambda a, h: h.tras(date(a, mes, dia) - timedelta(days=1), n)


def habiles_tras(mes: int, dia: int, n: int) -> Callable:
    """El n-ésimo día hábil después de ese día (sin contarlo)."""
    return lambda a, h: h.tras(date(a, mes, dia), n)


def naturales_desde(mes: int, dia: int, n: int) -> Callable:
    """Del día dado al n-ésimo día natural, contándolo."""
    return lambda a, h: (date(a, mes, dia), date(a, mes, dia) + timedelta(days=n - 1))


def desde_habil(m1: int, d1: int, m2: int, d2: int) -> Callable:
    """Del primer día hábil desde el primero, al segundo tal cual."""
    return lambda a, h: (h.desde(date(a, m1, d1)), date(a, m2, d2))


def desde_anio_previo(m1: int, d1: int, m2: int, d2: int) -> Callable:
    """Un periodo que empieza el año anterior: del 1 de noviembre al 30 de enero."""
    return lambda a, h: (date(a - 1, m1, d1), date(a, m2, d2))


def cada4(resto: int, regla: Callable) -> Callable:
    """Solo en los años cuyo resto entre cuatro es ese: 3, el primero de cada gestión regional y municipal (2027, 2031)."""
    return lambda a, h: regla(a, h) if a % 4 == resto else None
