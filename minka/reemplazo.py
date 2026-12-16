"""Reemplazar una reunión por otra y poner al día sus documentos (2026-12-15).

El 15 de diciembre de 2026 el diputado cambió el foro con trabajadores municipales del sábado 19 por una reunión
magisterial. Los oficios vinculados siguieron hablando del foro y hubo que corregirlos a mano, uno por uno, y descubrir
por casualidad cuáles decían otra cosa. Desde la ficha del evento:

1. **Reemplazar** (`api_agenda.reemplazar`): un evento nuevo con el tema, los convocados, la hora y el lugar nuevos;
   el viejo queda cancelado. Los dos se citan (vínculo `evento:N` con `datos.reemplazo`): «Reemplaza a…» y
   «Reemplazado por…», con el motivo. Los documentos pasan al evento nuevo, donde se ponen al día.
2. **Revisar** cada documento vinculado (`revisar`): qué anuncia su texto (`agenda_detectada.detectar`) frente a la
   fecha, la hora y el tema del evento; la ficha lo muestra como alerta, sin esperar a que alguien lo descubra.
3. **Qué hacer con cada uno** (`accion_sugerida`), según su trámite: el borrador se reescribe (o, si era de otro
   asunto, se archiva: un borrador de otro asunto no se reutiliza); el numerado sin entregar se corrige en él mismo
   (se anula la firma y se vuelve a firmar); el ya entregado se precisa o se deja sin efecto con otro oficio.
   `reemplazos_sugeridos` propone el texto nuevo de la fecha, la hora y el tema; la persona lo ve antes de aplicarlo.

Todo lo de aquí es puro (probado en tests/test_reemplazo.py)."""

import re
from datetime import date, time

from minka.agenda_detectada import DIAS, MESES, Detectado, _EVENTO, _sin_tildes

NOMBRE_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
NOMBRE_MES = {n: m for m, n in MESES.items() if m != "septiembre"}

# En qué va el documento (`situacion.clave`, tramite.situacion_breve de Qillqasqa): lo que ya salió de la entidad no
# se reescribe, se precisa con otro oficio.
ENTREGADOS = frozenset({"enviado", "recibido", "completo", "archivado"})

ACCIONES = {
    "mantener": "Coincide con el evento",
    "reescribir": "Reescribir la fecha, la hora o el tema",
    "archivar": "Desvincular y archivar",
    "corregir": "Corregir en él mismo (se vuelve a firmar)",
    "precisar": "Oficio que precisa",
    "dejar_sin_efecto": "Oficio que lo deja sin efecto",
}


def tema_de(texto: str) -> str | None:
    """La clase de actividad que nombra un título o una frase («Reunión magisterial» → «reunion»; «Foro con…» →
    «foro»): la primera palabra de lo que reconoce el detector. None si no nombra ninguna."""
    m = _EVENTO.search(_sin_tildes(texto or ""))
    return m.group(1).split()[0] if m else None


def _hora_corta(h: time | None) -> str:
    return h.strftime("%H:%M") if h else ""


def revisar(detectados: list[Detectado], fecha: date, hora: time | None, tema: str | None) -> dict:
    """Lo que el documento anuncia frente al evento: {anuncia, otra_fecha, otra_hora, otro_tema, motivo}. Sin nada
    detectado en el texto no hay alerta (no se sabe qué dice): `anuncia` es None. Coincide en fecha si ALGUNA de las
    actividades que anuncia es de ese día; la hora y el tema se comparan con esa."""
    if not detectados:
        return {"anuncia": None, "otra_fecha": False, "otra_hora": False, "otro_tema": False, "motivo": ""}
    mismo_dia = [d for d in detectados if d.fecha == fecha]
    ref = mismo_dia[0] if mismo_dia else detectados[0]
    otra_fecha = not mismo_dia
    otra_hora = bool(mismo_dia and hora and ref.hora and ref.hora != hora)
    tema_doc = tema_de(ref.nombre)
    otro_tema = bool(tema and tema_doc and tema_doc != tema)
    partes = []
    if otra_fecha:
        partes.append(f"anuncia el {fecha_larga(ref.fecha, con_dia=True)}")
    elif otra_hora:
        partes.append(f"anuncia las {hora_texto(ref.hora)}")
    if otro_tema:
        partes.append(f"habla de «{ref.nombre_txt or ref.nombre}»")
    return {
        "anuncia": {"fecha": ref.fecha.isoformat(), "hora": _hora_corta(ref.hora), "nombre": ref.nombre,
                    "frase": ref.frase},
        "otra_fecha": otra_fecha, "otra_hora": otra_hora, "otro_tema": otro_tema,
        "motivo": "; ".join(partes),
    }


def alerta(r: dict) -> bool:
    return bool(r.get("otra_fecha") or r.get("otra_hora") or r.get("otro_tema"))


def accion_sugerida(numerado: bool, situacion: str | None, r: dict) -> str:
    """Lo que corresponde a un documento vinculado, por su trámite y lo que anuncia. Lo entregado se precisa (o, si era
    de otro tema, se deja sin efecto); lo numerado sin entregar se corrige en él mismo; un borrador se reescribe, salvo
    que sea de otro tema: entonces se archiva (un borrador de otro asunto no se reutiliza)."""
    if not alerta(r):
        return "mantener"
    if situacion in ENTREGADOS:
        return "dejar_sin_efecto" if r.get("otro_tema") else "precisar"
    if numerado:
        return "corregir"
    return "archivar" if r.get("otro_tema") else "reescribir"


# --- el texto nuevo --------------------------------------------------------------------------------------------------


def fecha_larga(d: date, con_dia: bool = True, con_anio: bool = False) -> str:
    """«sábado 19 de diciembre» (con `con_anio`, «… de 2026»). Pura."""
    texto = f"{d.day} de {NOMBRE_MES[d.month]}"
    if con_dia:
        texto = f"{NOMBRE_DIA[d.weekday()]} {texto}"
    return f"{texto} de {d.year}" if con_anio else texto


def hora_texto(h: time, estilo: str = "ampm") -> str:
    """«9:00 a. m.», «3:30 p. m.», «12:00 m.»; con `estilo` «horas», «09:00 horas». Pura."""
    if estilo == "horas":
        return f"{h.strftime('%H:%M')} horas"
    if h.hour == 12 and h.minute == 0:
        return "12:00 m."
    h12 = h.hour % 12 or 12
    return f"{h12}:{h.minute:02d} {'a. m.' if h.hour < 12 else 'p. m.'}"


def _como_la_fecha(original: str, nueva: date) -> str:
    """La fecha nueva escrita como estaba la vieja: numérica («19/12/2026»), con o sin día de la semana y año."""
    if m := re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", original.strip()):
        dia = f"{nueva.day:02d}" if len(m.group(1)) == 2 else str(nueva.day)
        return f"{dia}/{nueva.month:02d}/{nueva.year}"
    palabras = _sin_tildes(original).split()
    con_dia = bool(palabras) and palabras[0].strip(",") in DIAS
    con_anio = bool(re.search(r"\d{4}", original))
    texto = fecha_larga(nueva, con_dia=con_dia or not re.search(r"\d", original), con_anio=con_anio)
    return texto[:1].upper() + texto[1:] if original[:1].isupper() else texto


def _como_la_hora(original: str, inicio: time, fin: time | None) -> str:
    """La hora nueva con la preposición y el estilo de la vieja («a las 9:00 a. m.», «de 9:00 a 11:00 horas»)."""
    o = _sin_tildes(original)
    estilo = "horas" if re.search(r"\b(horas|hrs?)\b", o) else "ampm"
    if fin:
        if estilo == "horas":
            return f"de {inicio.strftime('%H:%M')} a {fin.strftime('%H:%M')} horas"
        return f"de {hora_texto(inicio)} a {hora_texto(fin)}"
    prefijo = re.match(r"^(a\s+las?|desde\s+las?|de|las)\s+", o)
    p = original[:prefijo.end()] if prefijo else "a las "
    if prefijo and p.strip().lower() == "de":
        p = "a las "
    if inicio.hour == 1 or (inicio.hour == 13 and estilo == "ampm"):
        p = re.sub(r"\blas\b", "la", p)
    elif re.search(r"\bla\b", p):
        p = re.sub(r"\bla\b", "las", p)
    return p + hora_texto(inicio, estilo)


def _como_el_tema(original: str, nuevo: str) -> str:
    return nuevo[:1].upper() + nuevo[1:] if original[:1].isupper() else nuevo[:1].lower() + nuevo[1:]


def reemplazos_sugeridos(detectados: list[Detectado], fecha: date, hora: time | None, hora_fin: time | None,
                         tema: str | None) -> list[dict]:
    """[{campo, de, a}] para que el documento diga la fecha, la hora y el tema del evento: lo que dice hoy (el texto
    tal cual) y lo que diría. Solo lo que difiere. `tema`, la palabra con que se nombra la actividad nueva («reunión»).
    La persona los ve y los puede cambiar antes de aplicarlos (la reescritura la hace Qillqasqa con vista previa)."""
    salida: list[dict] = []
    vistos: set[str] = set()

    def poner(campo: str, de: str, a: str) -> None:
        if de and a and de != a and de not in vistos:
            vistos.add(de)
            salida.append({"campo": campo, "de": de, "a": a})

    for d in detectados:
        if d.fecha != fecha and d.fecha_txt:
            poner("fecha", d.fecha_txt, _como_la_fecha(d.fecha_txt, fecha))
        if hora and d.hora_txt and (d.hora != hora or (hora_fin and d.hora_fin and d.hora_fin != hora_fin)):
            poner("hora", d.hora_txt, _como_la_hora(d.hora_txt, hora, hora_fin if d.hora_fin else None))
        if tema and d.nombre_txt and tema_de(d.nombre_txt) != tema_de(tema):
            poner("tema", d.nombre_txt, _como_el_tema(d.nombre_txt, tema))
    return salida


def nombre_de_actividad(titulo: str) -> str | None:
    """La palabra con que el título nombra la actividad, con sus tildes («Reunión magisterial» → «reunión»), o None."""
    m = _EVENTO.search(_sin_tildes(titulo or ""))
    return titulo[m.start(1):m.end(1)].lower() if m else None
