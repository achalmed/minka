"""EL CALENDARIO DE LA GESTIÓN PÚBLICA (2026-12-21, Edison: «hay fechas importantes como la del proyecto de presupuesto anual,
tiene sus periodos, fechas y fases; igual el ciclo de inversión de Invierte.pe y otros… por ejemplo, desde cuándo comienza a
hacerse el proyecto de presupuesto de 2028»).

Qué es: los CICLOS del Estado (el presupuesto de un año, la programación de inversiones de un trienio, el abastecimiento, la
Cuenta General, el planeamiento, el control, la legislatura), cada uno con sus FASES (de una fecha a otra) y sus FECHAS (un
vencimiento). Salen solos para cualquier año; lo puesto a mano (corregir, ocultar o añadir una fecha) manda sobre lo de aquí.

Cada fecha dice de dónde sale (`fuente`) y qué tan firme es (`certeza`):
- «oficial»: publicada para ese periodo (el Anexo 6 de Invierte.pe, el cronograma del MEF, una ley ya publicada);
- «norma»: el plazo que la ley o la directiva fija igual todos los años;
- «estimada»: el cronograma de ese año aún no sale; se calcula con el del último año publicado, en día hábil.
Al publicarse un cronograma nuevo, sus fechas se ponen en las tablas `PRESUPUESTO` e `INVERSIONES`, y dejan de ser estimadas.

Los plazos propios de cada entidad (los ministerios, los organismos autónomos, las regiones y las municipalidades) están en
gestion_entidades.py: aquí cada entidad es un ciclo sin fases, con sus fechas por proceso.

No avisa a nadie: ni Telegram, ni chat, ni campana. Este archivo es puro: la base se lee en api_gestion_publica.py."""
from __future__ import annotations

import re
import secrets
from collections.abc import Iterable
from dataclasses import asdict, dataclass, replace
from datetime import date, timedelta

from minka import gestion_entidades as ent
from minka import gestion_entidades_tabla as tabla

CLAVE_AJUSTE = "agenda_gestion_publica"
LARGO_NOMBRE, LARGO_NOTA, MAXIMO_PROPIAS = 160, 300, 200
OFICIAL, NORMA, ESTIMADA, PROPIA = "oficial", "norma", "estimada", "propia"
N, R, L = "nacional", "regional", "local"
TODOS = (N, R, L)
#: Qué muestra el calendario de la agenda.
EN_CALENDARIO = ("principales", "todas", "ninguna")

SISTEMAS: dict[str, str] = {
    "presupuesto": "Presupuesto público",
    "inversion": "Inversión pública",
    "abastecimiento": "Abastecimiento",
    "contabilidad": "Tesorería y contabilidad",
    "planeamiento": "Planeamiento",
    "control": "Control y transparencia",
    "legislatura": "Congreso de la República",
    **ent.GRUPOS,
}

_ANEXO6 = "https://www.mef.gob.pe/contenidos/inv_publica/anexos/anexo6_directiva001_2019EF6301_{}.pdf"
_CAPACITA = "https://www.mef.gob.pe/contenidos/presu_publ/capacita/2026/"
#: De dónde sale cada fecha: la norma y, si está publicada en la web, su enlace.
FUENTES: dict[str, tuple[str, str]] = {
    "const": ("Constitución Política del Perú, artículos 78, 80 y 81", ""),
    "dl1440": ("Decreto Legislativo N.° 1440, Sistema Nacional de Presupuesto Público", ""),
    "dl1276": ("Decreto Legislativo N.° 1276, Marco de la Responsabilidad y Transparencia Fiscal, artículo 13", ""),
    "reglamento": ("Reglamento del Congreso de la República, artículos 70 a 76", ""),
    "legislaturas": ("Reglamento del Congreso de la República, artículos 44 y 48", ""),
    "pmp-ingresos": ("MEF, Programación multianual 2027-2029: estimación de ingresos (6 de febrero de 2026)",
                     _CAPACITA + "06022026_PMP_2027_2029_Etapa_estimacion_ingresos_para_GN_GR_GL.pdf"),
    "pmp-hitos": ("MEF, Programación multianual 2027-2029: principales hitos (22 de abril de 2026)",
                  _CAPACITA + "22042026_Modificaciones_directiva_pmp_principales_hitos_2027_2029.pdf"),
    "plazos-mef": ("MEF, Conectamef: plazos de las direcciones generales, 2026",
                   "https://www.mef.gob.pe/contenidos/servicios_web/conectamef/modulo/plazos_direcciones.php"),
    "ley32750": ("Ley N.° 32750, Ley de Presupuesto del Sector Público para el Año Fiscal 2027",
                 "https://www.gob.pe/institucion/mef/normas-legales/8891064-32750"),
    "ley28056": ("Ley N.° 28056, Ley Marco del Presupuesto Participativo", ""),
    "anexo6-2027": ("Directiva N.° 001-2019-EF/63.01, Anexo 6: plazos de la programación multianual 2027-2029", _ANEXO6.format("2027-2029")),
    "anexo6-2028": ("Directiva N.° 001-2019-EF/63.01, Anexo 6: plazos de la programación multianual 2028-2030", _ANEXO6.format("2028-2030")),
    "cmn": ("Directiva N.° 0007-2025-EF/54.01, Cuadro Multianual de Necesidades", ""),
    "pac": ("Directiva N.° 0002-2025-EF/54.01, Plan Anual de Contrataciones, artículos 8, 9 y 12", ""),
    "dl1438": ("Decreto Legislativo N.° 1438, Sistema Nacional de Contabilidad (TUO, Decreto Supremo N.° 057-2022-EF)", ""),
    "dl1441": ("Decreto Legislativo N.° 1441, Sistema Nacional de Tesorería, artículo 17", ""),
    "ceplan-poi": ("Ceplan, Comunicado N.° 002-2026: POI multianual 2027-2029",
                   "https://www.gob.pe/institucion/ceplan/noticias/1354647-comunicado-n-002-2026-ceplan"),
    "ceplan-seg": ("Ceplan, Comunicado N.° 010-2026: seguimiento del POI",
                   "https://www.gob.pe/institucion/ceplan/noticias/1483662-comunicado-n-010-2026-ceplan"),
    "cg344": ("Resolución de Contraloría N.° 344-2026-CG, rendición de cuentas y transferencia de gestión",
              "https://busquedas.elperuano.pe/dispositivo/EX/2531863-1"),
    "sci": ("Contraloría, Sistema de Control Interno (Directiva N.° 006-2019-CG/INTEG)",
            "https://apps.contraloria.gob.pe/wcm/control_interno/index.html"),
    "ley27806": ("Ley N.° 27806, Transparencia y Acceso a la Información Pública (TUO), artículos 24 a 26", ""),
    "ley27867": ("Ley N.° 27867, Ley Orgánica de Gobiernos Regionales, artículo 14", ""),
    **tabla.FUENTES,
}

#: Lo que se repite cada mes: no llena el calendario, se dice una vez.
MENSUALES: tuple[dict, ...] = (
    {"cuando": "Día 10", "nombre": "Seguimiento de metas físicas del POI en el aplicativo Ceplan V.01", "fuente": "ceplan-seg"},
    {"cuando": "Hacia el 10", "nombre": "Modificaciones presupuestarias del mes anterior, aprobadas por el titular", "fuente": "plazos-mef"},
    {"cuando": "Del 13 al 17", "nombre": "Seguimiento de la ejecución de inversiones (Formato 12-B)", "fuente": "plazos-mef"},
    {"cuando": "Último día hábil", "nombre": "Sesión del Comité de Seguimiento de Inversiones", "fuente": "plazos-mef"},
)


# --- los días hábiles -------------------------------------------------------------------------------------------------
class Habiles:
    """Los días hábiles, con los feriados que dé el anfitrión («calendario.v1»); sin ellos, de lunes a viernes."""

    def __init__(self, no_laborables: Iterable[str] = ()):
        self._no = set(no_laborables)

    def es(self, d: date) -> bool:
        return d.weekday() < 5 and d.isoformat() not in self._no

    def desde(self, d: date) -> date:
        """`d` si es hábil; si no, el hábil siguiente (DL 1440, artículo 80)."""
        while not self.es(d):
            d += timedelta(days=1)
        return d

    def hasta(self, d: date) -> date:
        """`d` si es hábil; si no, el hábil anterior."""
        while not self.es(d):
            d -= timedelta(days=1)
        return d

    def tras(self, d: date, n: int) -> date:
        """El n-ésimo día hábil después de `d`."""
        while n > 0:
            d += timedelta(days=1)
            n -= self.es(d)
        return d


def _fin_de_mes(a: int, m: int) -> date:
    return date(a + m // 12, m % 12 + 1, 1) - timedelta(days=1)


# --- las piezas -------------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class Fase:
    clave: str
    nombre: str
    desde: date
    hasta: date
    detalle: str = ""
    certeza: str = NORMA


@dataclass(frozen=True)
class Fecha:
    clave: str           # «<ciclo>.<clave>»
    nombre: str
    hasta: date          # el vencimiento
    desde: date | None = None   # si es un periodo, desde cuándo
    responsable: str = ""
    alcance: tuple[str, ...] = ()   # los niveles de gobierno a los que obliga; vacío: ninguno en particular
    certeza: str = NORMA
    fuente: str = ""
    nota: str = ""
    principal: bool = False
    ajustada: bool = False
    proceso: str = ""    # en una entidad, a qué proceso suyo pertenece
    corto: str = ""      # el nombre que cabe en un día del calendario
    abre: bool = True    # si su inicio es un hecho (abre la inscripción); no lo es en «durante el primer trimestre», y el calendario solo marca el cierre


@dataclass(frozen=True)
class Ciclo:
    clave: str
    sistema: str
    nombre: str
    resumen: str
    fases: tuple[Fase, ...]
    fechas: tuple[Fecha, ...]

    @property
    def desde(self) -> date:
        return min([*(f.desde for f in self.fases), *(f.desde or f.hasta for f in self.fechas)])

    @property
    def hasta(self) -> date:
        return max([*(f.hasta for f in self.fases), *(f.hasta for f in self.fechas)])


def _f(ciclo: str, clave: str, nombre: str, hasta: date, desde: date | None = None, **k) -> Fecha:
    return Fecha(f"{ciclo}.{clave}", nombre, hasta, desde, **k)


# --- presupuesto público ----------------------------------------------------------------------------------------------
# El cronograma publicado de la programación y formulación, por año fiscal: lo que cambia de un año a otro.
_MD = tuple[int, int]
PRESUPUESTO: dict[int, dict[str, tuple[_MD, _MD]]] = {
    2027: {"ingresos": ((2, 9), (2, 17)), "sustentacion": ((2, 23), (3, 6)), "modificacion": ((2, 23), (3, 10)),
           "metas": ((6, 8), (6, 12)), "registro-gn-gr": ((6, 15), (6, 16)), "registro-gl": ((6, 18), (6, 22))},
}
#: Las leyes de presupuesto ya publicadas.
LEYES_PRESUPUESTO: dict[int, tuple[str, date, str]] = {2027: ("Ley N.° 32750", date(2026, 12, 2), "ley32750")}
#: Los años de elecciones generales: el Marco Macroeconómico va al Consejo Fiscal hasta el 20 de agosto y no el 31 de julio.
ELECCIONES_GENERALES = {2026, 2031, 2036}


def _modelo(tabla: dict[int, object], anio: int) -> int:
    """El año publicado con que se arma `anio`: el suyo o, si no hay, el último anterior (o el primero)."""
    if anio in tabla:
        return anio
    return max((a for a in tabla if a < anio), default=min(tabla))


def presupuesto(x: int, h: Habiles) -> Ciclo:
    a, c = x - 1, f"presupuesto-{x}"
    modelo = _modelo(PRESUPUESTO, x)
    cert = OFICIAL if modelo == x else ESTIMADA

    def tramo(clave: str) -> tuple[date, date]:
        (m1, d1), (m2, d2) = PRESUPUESTO[modelo][clave]
        ini, fin = date(a, m1, d1), date(a, m2, d2)
        return (ini, fin) if modelo == x else (h.desde(ini), h.desde(fin))

    def crono(clave: str, nombre: str, **k) -> Fecha:
        ini, fin = tramo(clave)
        return _f(c, clave, nombre, fin, ini, certeza=cert, **k)

    empieza = tramo("ingresos")[0]
    ley = LEYES_PRESUPUESTO.get(x)
    mmm = date(a, 8, 20) if a in ELECCIONES_GENERALES else date(a, 7, 31)
    setiembre = h.desde(date(a, 9, 1))
    fechas = [
        crono("ingresos", "Registro de la estimación de ingresos", responsable="Entidades", alcance=TODOS, fuente="pmp-ingresos", principal=True,
              nota="Con este registro empieza la programación multianual."),
        crono("sustentacion", "Reuniones de sustentación de ingresos con el MEF", responsable="Entidades convocadas", alcance=TODOS, fuente="pmp-ingresos"),
        crono("modificacion", "Solicitudes para modificar la estimación de ingresos", responsable="Entidades", alcance=TODOS, fuente="pmp-ingresos"),
        _f(c, "participativo", f"Presupuesto participativo {x}", h.hasta(date(a, 4, 30)), h.desde(date(a, 2, 1)), responsable="Gobiernos regionales y locales",
           alcance=(R, L), certeza=ESTIMADA, fuente="ley28056", nota="Cada gobierno regional y local aprueba su propio cronograma; estos meses son los usuales."),
        _f(c, "apm", "Asignación presupuestaria multianual ante el Consejo de Ministros", date(a, 5, 31), responsable="MEF", fuente="dl1440", nota="Artículo 26."),
        crono("metas", "Metas de los indicadores de desempeño", responsable="Entidades", alcance=TODOS, fuente="pmp-hitos"),
        crono("registro-gn-gr", "Registro de la programación y formulación: nacional y regional", responsable="Pliegos nacionales y regionales",
              alcance=(N, R), fuente="pmp-hitos", principal=True),
        crono("registro-gl", "Registro de la programación y formulación: municipalidades", responsable="Gobiernos locales", alcance=(L,), fuente="pmp-hitos",
              principal=True),
        _f(c, "mmm-consejo", "Proyecto del Marco Macroeconómico Multianual al Consejo Fiscal", mmm, responsable="MEF", fuente="dl1276",
           nota="En año de elecciones generales, el plazo es el 20 de agosto." if a in ELECCIONES_GENERALES else ""),
        _f(c, "mmm", f"Marco Macroeconómico Multianual {x}-{x + 3}", date(a, 8, 30), responsable="MEF y Consejo de Ministros", fuente="dl1276"),
        _f(c, "proyecto", f"El Ejecutivo envía al Congreso el proyecto de Ley de Presupuesto {x}", date(a, 8, 30), responsable="Presidencia de la República",
           fuente="const", principal=True, nota="Va con los proyectos de endeudamiento y de equilibrio financiero (artículo 78)."),
        _f(c, "publicacion", "Publicación de los proyectos de presupuesto, endeudamiento y equilibrio", h.tras(setiembre, 1), setiembre, responsable="MEF",
           fuente="ley27806", nota="Los dos primeros días hábiles de setiembre."),
        _f(c, "debate", "Empieza el debate del presupuesto en el Pleno", date(a, 11, 15), responsable="Congreso", fuente="reglamento", principal=True,
           nota="Con el dictamen de la Comisión Bicameral de Presupuesto."),
        _f(c, "autografa", "Vence el plazo del Congreso para aprobar el presupuesto", date(a, 11, 30), responsable="Congreso", fuente="const", principal=True,
           nota="Si no lo aprueba, rige el proyecto del Ejecutivo por decreto legislativo (artículo 80)."),
        *([_f(c, "ley", f"{ley[0]}: publicada la Ley de Presupuesto {x}", ley[1], responsable="El Peruano", certeza=OFICIAL, fuente=ley[2], principal=True)] if ley else []),
        _f(c, "empresas", "Presupuesto de empresas y organismos públicos regionales y locales", h.desde(date(a, 12, 15)), responsable="Empresas y organismos públicos",
           alcance=(R, L), fuente="dl1440", nota="Artículo 62."),
        _f(c, "pia", f"Aprobación del Presupuesto Institucional de Apertura (PIA) {x}", date(a, 12, 31), responsable="Titular; consejo regional o concejo municipal",
           alcance=TODOS, fuente="dl1440", principal=True, nota="Artículo 31; este plazo no se corre al día hábil siguiente (artículo 80)."),
        _f(c, "limites", "Límites para incorporar mayores ingresos, por decreto supremo", date(x, 1, 31), responsable="MEF", fuente="dl1440", nota="Artículo 50."),
        *(_f(c, f"pca-{m}", f"Revisión de la programación de compromisos (PCA), {n} trimestre", h.desde(_fin_de_mes(x, m)), responsable="MEF y pliegos", alcance=TODOS,
             fuente="dl1440", nota="Artículo 37.") for m, n in ((3, "primer"), (6, "segundo"), (9, "tercer"))),
        _f(c, "cierre", f"Último día para comprometer y devengar con el presupuesto {x}", date(x, 12, 31), responsable="Entidades", alcance=TODOS, fuente="dl1440",
           principal=True, nota="Artículos 33 y 36. En el SIAF, lo devengado y no pagado se gira en enero."),
    ]
    fases = (
        Fase("programacion", "Programación multianual", empieza, date(a, 5, 31), "Se estiman los ingresos y el MEF fija cuánto puede gastar cada entidad.", cert),
        Fase("formulacion", "Formulación", date(a, 6, 1), date(a, 8, 30), "Las entidades registran su presupuesto y el Ejecutivo arma el proyecto de ley.", NORMA),
        Fase("aprobacion", "Aprobación en el Congreso", date(a, 8, 31), date(a, 11, 30), "Comisión Bicameral, sustentación de los pliegos y debate en el Pleno.", NORMA),
        Fase("apertura", "Ley y PIA", date(a, 12, 1), date(a, 12, 31), "Se publica la ley y cada entidad aprueba su presupuesto de apertura.", NORMA),
        Fase("ejecucion", "Ejecución", date(x, 1, 1), date(x, 12, 31), "Certificar, comprometer, devengar y pagar.", NORMA),
    )
    return Ciclo(c, "presupuesto", f"Presupuesto {x}", "Del primer registro de ingresos al último devengado: programar, formular, aprobar y ejecutar.",
                 fases, tuple(fechas))


# --- inversión pública (Invierte.pe) ----------------------------------------------------------------------------------
# (clave, nombre, responsable, alcance, principal). Las fechas de cada trienio, en INVERSIONES, en el mismo orden de claves.
_PASOS_PMI: tuple[tuple, ...] = (
    ("indicadores", "Registro de los indicadores de brechas", "OPMI de los sectores", (N,), True),
    ("indicadores-validados", "Validación de los indicadores de brechas", "DGPMI", (), False),
    ("indicadores-aprobados", "Aprobación y publicación de los indicadores de brechas", "Sectores", (N,), False),
    ("diagnostico-gl", "Diagnóstico de brechas: municipalidades", "Gobiernos locales", (L,), False),
    ("diagnostico-gr", "Diagnóstico de brechas: gobiernos regionales", "Gobiernos regionales", (R,), False),
    ("diagnostico-gn", "Diagnóstico de brechas: sectores", "Sectores", (N,), False),
    ("articulacion-md", "Coordinación territorial: distritos y provincias", "Municipalidades distritales y provinciales", (L,), False),
    ("articulacion-gr", "Coordinación territorial: gobiernos regionales y provincias", "Gobiernos regionales y municipalidades provinciales", (R, L), False),
    ("criterios", "Registro de los criterios de priorización: sectores", "OPMI de los sectores", (N,), False),
    ("criterios-gn", "Aprobación de los criterios de priorización: sectores", "Sectores", (N,), False),
    ("criterios-gr-gl", "Aprobación de los criterios de priorización: regiones y municipalidades", "Gobiernos regionales y locales", (R, L), True),
    ("evaluacion", "Evaluación de la cartera del año anterior", "OPMI", TODOS, False),
    ("endeudamiento", "Conformidad del Tesoro Público para inversiones con endeudamiento", "DGTP", (), False),
    ("cartera-gn", "Registro de la cartera de inversiones: sectores y empresas", "Sectores y empresas públicas", (N,), True),
    ("cartera-gr", "Registro de la cartera de inversiones: gobiernos regionales", "Gobiernos regionales", (R,), True),
    ("cartera-gl", "Registro de la cartera de inversiones: municipalidades", "Gobiernos locales", (L,), True),
    ("aprobacion", "Aprobación del PMI por el titular", "Titular de cada entidad", TODOS, True),
    ("remision", "La DGPMI remite las carteras a Presupuesto Público", "DGPMI", (), False),
    ("proyecto-gn", "Consistencia del PMI con el proyecto de ley: sectores", "Sectores", (N,), False),
    ("proyecto-gr", "Consistencia del PMI con el proyecto de ley: gobiernos regionales", "Gobiernos regionales", (R,), False),
    ("proyecto-gl", "Consistencia del PMI con el proyecto de ley: municipalidades", "Gobiernos locales", (L,), False),
    ("ley-gn", "Consistencia del PMI con la Ley de Presupuesto: sectores", "Sectores", (N,), False),
    ("ley-gr", "Consistencia del PMI con la Ley de Presupuesto: gobiernos regionales", "Gobiernos regionales", (R,), False),
    ("ley-gl", "Consistencia del PMI con la Ley de Presupuesto: municipalidades", "Gobiernos locales", (L,), False),
    ("ley-empresas", "Consistencia del PMI con el presupuesto aprobado: empresas públicas", "Empresas públicas", (N,), False),
    ("pmie", "Publicación del Programa Multianual de Inversiones del Estado", "DGPMI", (), True),
)
INVERSIONES: dict[int, tuple[str, ...]] = {
    2027: ("2025-06-16", "2025-07-07", "2025-07-21", "2025-08-01", "2025-08-08", "2025-08-15", "2025-09-02", "2025-11-03", "2025-10-13", "2025-11-24",
           "2025-12-05", "2026-01-26", "2026-02-09", "2026-02-23", "2026-02-25", "2026-02-27", "2026-03-06", "2026-03-13", "2026-09-23", "2026-09-25",
           "2026-09-28", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-30", "2027-01-08"),
    2028: ("2026-06-15", "2026-07-06", "2026-07-20", "2026-08-03", "2026-08-10", "2026-08-17", "2026-09-07", "2026-11-09", "2026-10-12", "2026-11-30",
           "2026-12-07", "2027-01-25", "2027-02-08", "2027-02-22", "2027-02-24", "2027-02-26", "2027-03-08", "2027-03-15", "2027-09-24", "2027-09-27",
           "2027-09-29", "2027-12-22", "2027-12-23", "2027-12-27", "2027-12-28", "2028-01-10"),
}


def inversion(p: int, h: Habiles) -> Ciclo:
    c = f"inversion-{p}-{p + 2}"
    modelo = _modelo(INVERSIONES, p)
    cert = OFICIAL if modelo == p else ESTIMADA

    def dia(iso: str) -> date:
        d = date.fromisoformat(iso)
        return d if modelo == p else h.desde(date(d.year + p - modelo, d.month, d.day))

    d = {paso[0]: dia(iso) for paso, iso in zip(_PASOS_PMI, INVERSIONES[modelo], strict=True)}
    fechas = tuple(_f(c, clave, nombre, d[clave], responsable=quien, alcance=alcance, certeza=cert, fuente=f"anexo6-{modelo}", principal=principal)
                   for clave, nombre, quien, alcance, principal in _PASOS_PMI)
    un_dia = timedelta(days=1)
    fases = (
        Fase("brechas", "Brechas", d["indicadores"], d["diagnostico-gn"], "Qué falta: indicadores del sector y diagnóstico de cada gobierno.", cert),
        Fase("prioridades", "Coordinación y prioridades", d["diagnostico-gn"] + un_dia, d["criterios-gr-gl"], "Los gobiernos coordinan en su territorio y fijan sus criterios.", cert),
        Fase("cartera", "Cartera de inversiones", d["criterios-gr-gl"] + un_dia, d["cartera-gl"], "Cada entidad registra las inversiones que programará en el trienio.", cert),
        Fase("aprobacion", "Aprobación", d["cartera-gl"] + un_dia, d["remision"], "El titular aprueba el PMI y pasa a Presupuesto Público.", cert),
        Fase("proyecto", "Ajuste al proyecto de ley", date(p - 1, 9, 1), d["proyecto-gl"], "La cartera se cuadra con el proyecto de Ley de Presupuesto.", cert),
        Fase("ley", "Ajuste a la ley", h.desde(date(p - 1, 12, 4)), d["pmie"], "La cartera se cuadra con la ley aprobada y se publica.", cert),
    )
    return Ciclo(c, "inversion", f"Inversiones {p}-{p + 2}",
                 "La programación multianual de inversiones (PMI), primera fase del ciclo de Invierte.pe; siguen formulación y evaluación, ejecución y funcionamiento, "
                 "con el plazo propio de cada proyecto.", fases, fechas)


# --- abastecimiento (SIGA, PAC) ---------------------------------------------------------------------------------------
_ORDINAL = {4: "primer", 7: "segundo", 10: "tercer"}


def abastecimiento(x: int, h: Habiles) -> Ciclo:
    a, c = x - 1, f"abastecimiento-{x}"
    trienio = f"{x}-{x + 2}"
    # Séptimo día hábil de abril. El de 2026 se publicó como 9 de abril (el calendario del MEF no descontó la Semana Santa).
    identifica = date(2026, 4, 9) if a == 2026 else h.tras(date(a, 3, 31), 7)
    clasifica = h.hasta(date(a, 9, 30))
    aprueba = h.tras(date(a, 12, 31), 15)
    publica = h.tras(aprueba, 5)
    bien = OFICIAL if a == 2026 else NORMA
    del_mef = OFICIAL if x == 2026 else ESTIMADA
    tras_pia = "Quince días hábiles después de aprobar el PIA; aquí, contados desde el 31 de diciembre."
    fechas = (
        _f(c, "identificacion", f"Cuadro de necesidades {trienio}: identificación en el SIGA", identifica, responsable="Áreas usuarias", alcance=TODOS, certeza=bien, fuente="cmn",
           principal=True, nota="Séptimo día hábil de abril."),
        _f(c, "clasificacion", f"Cuadro de necesidades {trienio}: clasificación y priorización", clasifica, responsable="Abastecimiento y áreas usuarias", alcance=TODOS, certeza=bien,
           fuente="cmn", nota="Último día hábil de setiembre."),
        _f(c, "cmn", f"Cuadro de necesidades {trienio}: aprobación", aprueba, responsable="Titular", alcance=TODOS, fuente="cmn", principal=True, nota=tras_pia),
        _f(c, "pac", f"Aprobación del Plan Anual de Contrataciones {x}", aprueba, responsable="Titular", alcance=TODOS, fuente="pac", principal=True, nota=tras_pia),
        _f(c, "pac-publicado", f"Publicación del Plan Anual de Contrataciones {x}", publica, responsable="Entidades", alcance=TODOS, fuente="pac",
           nota="Hasta cinco días hábiles después de aprobarlo."),
        _f(c, "inventario", f"Inventario de bienes muebles patrimoniales al cierre de {a}", h.desde(date(x, 3, 15)), responsable="Entidades", alcance=TODOS, certeza=del_mef,
           fuente="plazos-mef"),
        *(_f(c, f"pac-{m}", f"Seguimiento del Plan Anual de Contrataciones, {n} trimestre", h.desde(date(x, m, 1)), responsable="Entidades", alcance=TODOS, fuente="pac",
             nota="En los primeros días hábiles del mes.") for m, n in _ORDINAL.items()),
        _f(c, "cmn-semestre", "Evaluación del cuadro de necesidades, primer semestre", h.desde(date(x, 6, 30)), responsable="Abastecimiento", alcance=TODOS, fuente="cmn"),
    )
    fases = (
        Fase("identificacion", "Identificación", date(a, 3, 1), identifica, "Cada área dice qué necesitará. La directiva fija el cierre, no el inicio.", ESTIMADA),
        Fase("clasificacion", "Clasificación y prioridad", identifica + timedelta(days=1), clasifica, "Se ordena lo pedido según la asignación multianual.", bien),
        Fase("consolidacion", "Consolidación", clasifica + timedelta(days=1), aprueba, "Se ajusta al PIA y se aprueba con el Plan Anual de Contrataciones.", NORMA),
        Fase("contratacion", "Contratación", aprueba + timedelta(days=1), date(x, 12, 31), "Se convoca y contrata lo programado.", NORMA),
    )
    return Ciclo(c, "abastecimiento", f"Abastecimiento {x}", f"El Cuadro Multianual de Necesidades {trienio}, que se lleva en el SIGA, y el Plan Anual de Contrataciones {x}.",
                 fases, fechas)


# --- tesorería y contabilidad (SIAF) ----------------------------------------------------------------------------------
_TRIMESTRES = {2026: (date(2026, 6, 30), date(2026, 9, 14), date(2026, 11, 9))}


def contabilidad(x: int, h: Habiles) -> Ciclo:
    s, c = x + 1, f"cuenta-{x}"
    modelo = _modelo(_TRIMESTRES, x)
    cert = OFICIAL if modelo == x else ESTIMADA
    tri = tuple(d if modelo == x else h.desde(d.replace(year=x)) for d in _TRIMESTRES[modelo])
    un_dia = timedelta(days=1)
    rendicion = h.hasta(date(s, 3, 15))
    pago = h.desde(date(s, 1, 31))
    fechas = (
        _f(c, "trimestre-1", f"Información financiera del primer trimestre de {x}", tri[0], responsable="Entidades", alcance=TODOS, certeza=cert, fuente="plazos-mef"),
        _f(c, "semestre-1", f"Información financiera del primer semestre de {x}", tri[1], responsable="Entidades", alcance=TODOS, certeza=cert, fuente="plazos-mef"),
        _f(c, "trimestre-3", f"Información financiera del tercer trimestre de {x}", tri[2], responsable="Entidades", alcance=TODOS, certeza=cert, fuente="plazos-mef"),
        _f(c, "pago", f"Último día para pagar lo devengado en {x}", pago, responsable="Tesorería de cada entidad", alcance=TODOS, fuente="dl1441", principal=True,
           nota="Lo devengado y registrado en el SIAF al 31 de diciembre se paga hasta el 31 de enero."),
        _f(c, "rendicion", f"Rendición de cuentas de {x} ante Contabilidad Pública", rendicion, responsable="Titulares de las entidades", alcance=TODOS, fuente="dl1438",
           principal=True, nota="No puede pasar del 15 de marzo (artículo 23)."),
        _f(c, "cuenta", f"Cuenta General {x} a la Contraloría y al Congreso", date(s, 6, 20), responsable="Contabilidad Pública", fuente="dl1438", nota="Artículo 25."),
        _f(c, "auditoria", f"Cuenta General {x} al Congreso, con el informe de auditoría", date(s, 8, 15), responsable="Presidencia de la República", fuente="const", principal=True,
           nota="Artículo 81."),
        _f(c, "dictamen", f"Dictamen de la Cuenta General {x}", date(s, 10, 15), responsable="Comisión revisora del Congreso", fuente="const", nota="Artículo 81."),
        _f(c, "pleno", f"El Pleno se pronuncia sobre la Cuenta General {x}", date(s, 10, 30), responsable="Congreso", fuente="const", principal=True,
           nota="Si no lo hace, el dictamen pasa al Ejecutivo para promulgarlo por decreto legislativo."),
    )
    fases = (
        Fase("ejercicio", "Registro del año", date(x, 1, 1), date(x, 12, 31), "Todo lo que se gasta se registra en el SIAF y se informa por trimestres.", NORMA),
        Fase("pago", "Pago", date(s, 1, 1), pago, "Se paga lo devengado al 31 de diciembre.", NORMA),
        Fase("rendicion", "Rendición", pago + un_dia, rendicion, "Cada entidad cierra sus libros y rinde cuentas.", NORMA),
        Fase("cuenta", "Cuenta General", rendicion + un_dia, date(s, 6, 20), "Contabilidad Pública integra las cuentas del Estado.", NORMA),
        Fase("auditoria", "Auditoría", date(s, 6, 21), date(s, 8, 15), "La Contraloría la audita.", NORMA),
        Fase("congreso", "Congreso", date(s, 8, 16), date(s, 10, 30), "La comisión dictamina y el Pleno se pronuncia.", NORMA),
    )
    return Ciclo(c, "contabilidad", f"Cuenta General {x}", f"Del registro en el SIAF al pronunciamiento del Congreso sobre las cuentas de {x}.", fases, fechas)


# --- planeamiento (Ceplan) --------------------------------------------------------------------------------------------
def planeamiento(x: int, h: Habiles) -> Ciclo:
    a, c = x - 1, f"poi-{x}"
    fechas = (
        _f(c, "poi", f"Registro y aprobación del POI multianual {x}-{x + 2}", date(a, 4, 30), responsable="Titular de cada entidad", alcance=TODOS,
           certeza=OFICIAL if x == 2027 else NORMA, fuente="ceplan-poi", principal=True, nota="Ceplan puede ampliar el plazo por resolución."),
        _f(c, "seguimiento", f"Seguimiento del POI, diciembre de {x}", h.desde(date(x + 1, 1, 10)), responsable="Entidades", alcance=TODOS, fuente="ceplan-seg"),
    )
    fases = (
        Fase("elaboracion", "Elaboración", date(a, 3, 1), date(a, 4, 30), "Cada unidad programa sus actividades y metas del trienio.", ESTIMADA),
        Fase("consistencia", "Ajuste al presupuesto", date(a, 5, 1), date(a, 12, 31), "Las metas se cuadran con lo formulado y, al final, con el PIA.", ESTIMADA),
        Fase("ejecucion", "Ejecución y seguimiento", date(x, 1, 1), date(x, 12, 31), "Las metas se reportan cada mes, hasta el día 10.", NORMA),
    )
    return Ciclo(c, "planeamiento", f"Plan operativo {x}", f"El Plan Operativo Institucional (POI) multianual {x}-{x + 2}, del que salen las metas del presupuesto.", fases, fechas)


# --- control y transparencia ------------------------------------------------------------------------------------------
def control(x: int, h: Habiles) -> Ciclo:
    c = f"control-{x}"
    titulares = h.hasta(date(x, 4, 30))
    fechas = (
        *(_f(c, f"transparencia-{m}", f"Publicación trimestral en el portal de transparencia: {t}", date(x, m, 30), responsable="Entidades", alcance=TODOS, fuente="ley27806",
             nota="Presupuesto, inversiones, personal y contrataciones, dentro de los 30 días de cerrado el trimestre.")
          for m, t in ((1, f"cuarto de {x - 1}"), (4, "primero"), (7, "segundo"), (10, "tercero"))),
        _f(c, "sci-anual", f"Control interno: seguimiento anual de {x - 1}", h.hasta(date(x, 1, 31)), responsable="Entidades", alcance=TODOS, fuente="sci"),
        _f(c, "sci-plan", f"Control interno: plan de acción {x}", h.hasta(date(x, 3, 31)), responsable="Entidades", alcance=TODOS, fuente="sci", principal=True,
           nota="Último día hábil de marzo."),
        _f(c, "titulares", f"Rendición de cuentas de titulares ante la Contraloría, por {x - 1}", titulares, responsable="Titulares de las entidades", alcance=TODOS, fuente="cg344",
           principal=True, nota="Último día hábil de abril."),
        _f(c, "titulares-publica", "Publicación de los informes de rendición de titulares", h.tras(titulares, 5), responsable="Entidades", alcance=TODOS, fuente="cg344"),
        _f(c, "sci-semestre", "Control interno: seguimiento del primer semestre", h.hasta(date(x, 7, 31)), responsable="Entidades", alcance=TODOS, fuente="sci"),
    )
    return Ciclo(c, "control", f"Rendición y control {x}", "Lo que toda entidad informa a la Contraloría y publica para la ciudadanía.", (), fechas)


#: Los años en que se eligen gobiernos regionales y municipales; asumen el 1 de enero siguiente.
def _es_eleccion_regional(a: int) -> bool:
    return a % 4 == 2


def transferencia(a: int, h: Habiles) -> Ciclo:
    s, c = a + 1, f"transferencia-{a}"
    inicial, cierre = h.tras(date(a, 9, 30), 15), date(a, 12, 31)
    acta = h.tras(cierre, 5)
    ambos = {"alcance": (R, L), "fuente": "cg344"}
    fechas = (
        _f(c, "corte-inicial", "Corte del informe inicial de transferencia", date(a, 9, 30), responsable="Autoridades salientes", **ambos),
        _f(c, "inicial", "Informe inicial de transferencia a la Contraloría", inicial, responsable="Autoridades salientes", nota="Quince días hábiles después del corte.", **ambos),
        _f(c, "corte-final", "Fin del mandato y corte del informe final", cierre, responsable="Autoridades salientes", **ambos),
        _f(c, "asumen", "Asumen las nuevas autoridades regionales y municipales", date(s, 1, 1), responsable="Gobernadores, alcaldes, consejeros y regidores", alcance=(R, L),
           fuente="ley27867", principal=True),
        _f(c, "final", "Informe final de transferencia a la Contraloría", h.tras(cierre, 3), responsable="Autoridades salientes", nota="Tres días hábiles después del 31 de diciembre.",
           **ambos),
        _f(c, "acta", "Firma del acta de transferencia de gestión", acta, responsable="Autoridades salientes y entrantes", principal=True,
           nota="Hasta cinco días hábiles después del 31 de diciembre.", **ambos),
        _f(c, "remision", "Envío del acta de transferencia a la Contraloría", h.tras(acta, 2), responsable="Autoridades entrantes", nota="Dos días hábiles después de la firma.", **ambos),
    )
    fases = (
        Fase("inicial", "Informe inicial", date(a, 10, 1), inicial, "La gestión saliente informa cómo va la entidad.", NORMA),
        Fase("comision", "Comisión de transferencia", inicial + timedelta(days=1), cierre, "Salientes y entrantes revisan la información.", NORMA),
        Fase("acta", "Informe final y acta", date(s, 1, 1), h.tras(acta, 2), "Asumen las nuevas autoridades y se firma el acta.", NORMA),
    )
    return Ciclo(c, "control", f"Transferencia regional y municipal {a}", "El cambio de autoridades en los gobiernos regionales y las municipalidades.", fases, fechas)


# --- el Congreso ------------------------------------------------------------------------------------------------------
def congreso(a: int, periodos: list) -> Ciclo | None:
    """El año legislativo, con los periodos de legislatura.py (su ampliación y lo corregido a mano incluidos)."""
    propios = [p for p in periodos if p.clave.startswith(f"{a}-")]
    if len(propios) != 2:
        return None
    primera, segunda = propios
    c, un_dia = f"legislatura-{a}-{a + 1}", timedelta(days=1)
    siguiente = min((p.desde for p in periodos if p.desde > segunda.fin), default=date(a + 1, 7, 27))
    fases, fechas = [], []
    for p, n, vuelve in ((primera, "Primera legislatura", segunda.desde), (segunda, "Segunda legislatura", siguiente)):
        k = p.clave[-1]
        cert = OFICIAL if p.ajustado or p.ampliada_hasta else NORMA
        fases.append(Fase(f"legislatura-{k}", n, p.desde, p.fin, p.nota or "Sesionan el Pleno y las comisiones.", cert))
        if p.fin + un_dia < vuelve:
            fases.append(Fase(f"receso-{k}", "Receso", p.fin + un_dia, vuelve - un_dia, "Funciona la Comisión Permanente.", cert))
        base = {"responsable": "Congreso", "certeza": cert, "fuente": "legislaturas"}
        fechas += [_f(c, f"inicio-{k}", f"Empieza la {n.lower()} {a}-{a + 1}", p.desde, principal=True, **base),
                   _f(c, f"fin-{k}", f"Termina la {n.lower()} {a}-{a + 1}", p.fin, principal=True, **base)]
    return Ciclo(c, "legislatura", f"Año legislativo {a}-{a + 1}", "Las dos legislaturas y sus recesos. Las fechas se corrigen en «Legislatura y receso».",
                 tuple(fases), tuple(fechas))


# --- cada entidad -----------------------------------------------------------------------------------------------------
def entidades(anios: Iterable[int], h: Habiles) -> list[Ciclo]:
    """Un ciclo por entidad, con las fechas de esos años. La clave de una fecha lleva su año: lo corregido en uno no toca al otro."""
    fechas: dict[str, list[Fecha]] = {c: [] for c in tabla.ENTIDADES}
    for p in tabla.PLAZOS:
        for a in anios:
            dado = p.en(a, h)
            if dado is not None:
                desde, hasta, certeza = dado
                fechas[p.entidad].append(_f(p.entidad, f"{p.clave}-{a}", ent.con_anio(p.nombre, a), hasta, desde, responsable=p.responsable,
                                            alcance=p.alcance, certeza=certeza, fuente=p.fuente, nota=p.nota, principal=p.principal, proceso=p.proceso, corto=ent.con_anio(p.corto, a),
                                            abre=p.regla is None and not p.certeza))
    return [Ciclo(c, e.grupo, e.nombre, e.resumen, (), tuple(fechas[c])) for c, e in tabla.ENTIDADES.items()]


# --- el ajuste a mano -------------------------------------------------------------------------------------------------
_CLAVE = re.compile(r"^[a-z0-9-]{1,60}\.[a-z0-9-]{1,60}$")


def _dia(valor, vacio: str) -> date:
    try:
        return date.fromisoformat(str(valor or "")[:10])
    except ValueError:
        raise ValueError(vacio) from None


def limpiar_cambio(datos: dict) -> dict:
    """Lo que se corrige de una fecha: {oculta} o {desde, hasta, nota}. ValueError, en palabras."""
    if datos.get("oculta"):
        return {"oculta": True}
    hasta = _dia(datos.get("hasta"), "Escriba la fecha.")
    desde = _dia(datos["desde"], "La fecha de inicio no es válida.") if datos.get("desde") else None
    if desde is not None and desde > hasta:
        raise ValueError("El inicio debe ser anterior al vencimiento.")
    return {"desde": desde.isoformat() if desde and desde != hasta else None, "hasta": hasta.isoformat(), "nota": str(datos.get("nota") or "").strip()[:LARGO_NOTA]}


def limpiar_propia(datos: dict) -> dict:
    """Una fecha añadida a mano: {sistema, nombre, desde, hasta, nota, principal}."""
    nombre = " ".join(str(datos.get("nombre") or "").split())[:LARGO_NOMBRE]
    if not nombre:
        raise ValueError("Escriba el nombre de la fecha.")
    if datos.get("sistema") not in SISTEMAS and datos.get("sistema") not in tabla.ENTIDADES:
        raise ValueError("Elija a qué sistema o entidad pertenece.")
    cambio = limpiar_cambio({**datos, "oculta": False})
    return {**cambio, "sistema": datos["sistema"], "nombre": nombre, "principal": datos.get("principal") is not False}


def limpiar_ajuste(valor) -> dict:
    """{en_calendario, fechas: {clave: cambio}, propias: {clave: datos}}. Lo mal guardado se ignora (rige lo de fábrica)."""
    v = valor if isinstance(valor, dict) else {}

    def sanas(campo: str, limpiar) -> dict:
        salida = {}
        for clave, datos in (v.get(campo) if isinstance(v.get(campo), dict) else {}).items():
            try:
                if _CLAVE.match(str(clave)):
                    salida[clave] = limpiar(datos if isinstance(datos, dict) else {})
            except ValueError:
                continue
        return salida
    modo = v.get("en_calendario")
    return {"en_calendario": modo if modo in EN_CALENDARIO else EN_CALENDARIO[0], "fechas": sanas("fechas", limpiar_cambio), "propias": sanas("propias", limpiar_propia)}


def clave_propia(datos: dict) -> str:
    return f"propias-{datos['sistema']}.{secrets.token_hex(4)}"


def es_propia(clave: str) -> bool:
    return clave.startswith("propias-")


def _con_ajuste(c: Ciclo, cambios: dict) -> Ciclo:
    if not any(f.clave in cambios for f in c.fechas):
        return c
    fechas = []
    for f in c.fechas:
        x = cambios.get(f.clave)
        if x is None:
            fechas.append(f)
        elif not x.get("oculta"):
            fechas.append(replace(f, desde=date.fromisoformat(x["desde"]) if x["desde"] else None, hasta=date.fromisoformat(x["hasta"]),
                                  nota=x["nota"] or f.nota, certeza=PROPIA, ajustada=True))
    return replace(c, fechas=tuple(fechas))


# --- todo junto -------------------------------------------------------------------------------------------------------
def ciclos(desde: date, hasta: date, no_laborables: Iterable[str] = (), periodos: list | None = None, ajuste: dict | None = None) -> list[Ciclo]:
    """Los ciclos que tocan la ventana, por sistema y en orden, con lo puesto a mano."""
    aj, h = ajuste or limpiar_ajuste(None), Habiles(no_laborables)
    anios = range(desde.year - 1, hasta.year + 3)
    todos: list[Ciclo] = []
    for x in anios:
        todos += [presupuesto(x, h), inversion(x, h), abastecimiento(x, h), contabilidad(x - 1, h), planeamiento(x, h), control(x, h)]
        if _es_eleccion_regional(x - 1):
            todos.append(transferencia(x - 1, h))
        legislativo = congreso(x - 1, periodos or [])
        if legislativo is not None:
            todos.append(legislativo)
    todos += entidades(range(desde.year, hasta.year + 1), h)
    todos = [_con_ajuste(c, aj["fechas"]) for c in todos]
    por_sistema: dict[str, list[Fecha]] = {}
    for clave, d in aj["propias"].items():
        por_sistema.setdefault(d["sistema"], []).append(
            Fecha(clave, d["nombre"], date.fromisoformat(d["hasta"]), date.fromisoformat(d["desde"]) if d["desde"] else None, certeza=PROPIA, nota=d["nota"], principal=d["principal"]))
    # Lo añadido a una entidad va con lo suyo; lo de un sistema, en un carril aparte.
    todos = [replace(c, fechas=c.fechas + tuple(por_sistema.pop(c.clave, ()))) if c.clave in tabla.ENTIDADES else c for c in todos]
    todos += [Ciclo(f"propias-{s}", s, "Fechas añadidas", "Lo que el equipo puso a mano.", (), tuple(fs)) for s, fs in por_sistema.items()]
    orden = list(SISTEMAS)
    vivos = [c for c in todos if (c.fechas or c.fases) and c.desde <= hasta and c.hasta >= desde]
    de_casa = list(tabla.ENTIDADES)     # las entidades, en su orden y no por fecha
    return sorted(vivos, key=lambda c: (orden.index(c.sistema), de_casa.index(c.clave) if c.clave in tabla.ENTIDADES else 0, c.desde, c.clave))


def _iso(d: date | None) -> str | None:
    return d.isoformat() if d else None


def datos_fecha(f: Fecha) -> dict:
    return {**asdict(f), "desde": _iso(f.desde), "hasta": f.hasta.isoformat(), "alcance": list(f.alcance)}


def datos_ciclo(c: Ciclo) -> dict:
    return {"clave": c.clave, "sistema": c.sistema, "nombre": c.nombre, "resumen": c.resumen, "desde": c.desde.isoformat(), "hasta": c.hasta.isoformat(),
            "fases": [{**asdict(f), "desde": f.desde.isoformat(), "hasta": f.hasta.isoformat()} for f in c.fases],
            "fechas": [datos_fecha(f) for f in sorted(c.fechas, key=lambda f: (f.hasta, f.clave))]}


#: El nombre que cabe en un día del calendario, por «<ciclo sin años>.<fecha>»; `{a}` es el año del ciclo. Lo demás va entero.
CORTOS: dict[str, str] = {
    "presupuesto.ingresos": "Ingresos {a}", "presupuesto.registro-gn-gr": "Formulación {a}: GN y GR", "presupuesto.registro-gl": "Formulación {a}: municipios",
    "presupuesto.proyecto": "Proyecto de Presupuesto {a}", "presupuesto.debate": "Debate del presupuesto", "presupuesto.autografa": "Plazo del presupuesto {a}",
    "presupuesto.ley": "Ley de Presupuesto {a}", "presupuesto.pia": "PIA {a}", "presupuesto.cierre": "Cierre del gasto {a}",
    "inversion.indicadores": "Brechas de inversión", "inversion.criterios-gr-gl": "Criterios de prioridad", "inversion.cartera-gn": "Cartera: sectores",
    "inversion.cartera-gr": "Cartera: regiones", "inversion.cartera-gl": "Cartera: municipios", "inversion.aprobacion": "Aprobación del PMI", "inversion.pmie": "Programa de inversiones",
    "abastecimiento.identificacion": "Necesidades en el SIGA", "abastecimiento.cmn": "Cuadro de necesidades", "abastecimiento.pac": "Plan de contrataciones",
    "cuenta.pago": "Pago de lo devengado", "cuenta.rendicion": "Rendición contable", "cuenta.auditoria": "Cuenta General {a}", "cuenta.pleno": "Pleno: Cuenta General",
    "poi.poi": "POI multianual", "control.sci-plan": "Plan de control interno", "control.titulares": "Rendición de titulares",
    "transferencia.asumen": "Nuevas autoridades", "transferencia.acta": "Acta de transferencia",
}


def nombre_corto(c: Ciclo, f: Fecha) -> str:
    if f.corto:
        return f.corto
    familia, _, anios = c.clave.partition("-")
    return CORTOS.get(f"{familia}.{f.clave.partition('.')[2]}", f.nombre).replace("{a}", anios[:4])


def en_ventana(lista: list[Ciclo], desde: date, hasta: date, *, solo_principales: bool = True, con_congreso: bool = False) -> list[dict]:
    """Las fechas que caen en [desde, hasta], para el calendario y la vista «Hoy»: un periodo marca su inicio y su cierre. El
    Congreso no va por omisión: la agenda ya marca sus legislaturas."""
    salida = []
    for c in lista:
        if c.sistema == "legislatura" and not con_congreso:
            continue
        for f in c.fechas:
            if solo_principales and not f.principal:
                continue
            marcas = [("empieza", f.desde), ("cierra", f.hasta)] if f.desde and f.abre else [("", f.hasta)]
            salida += [{"clave": f.clave, "ciclo": c.clave, "ciclo_nombre": c.nombre, "fecha": d.isoformat(), "marca": m, "nombre": f.nombre, "corto": nombre_corto(c, f), "certeza": f.certeza}
                       for m, d in marcas if desde <= d <= hasta]
    return sorted(salida, key=lambda x: (x["fecha"], x["clave"]))
