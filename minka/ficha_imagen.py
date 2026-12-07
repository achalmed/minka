"""La FICHA de una actividad como imagen, en el servidor (2026-11-09, Edison: «en el caso de las agendas, sería conveniente
adjuntar la imagen de cada ficha, como la que ya se genera y comparte en Telegram»).

Es la misma ficha que la web dibuja en un lienzo (`web/src/componentes/tareas/fichaImagen.ts`) y que el equipo copiaba a
mano: 1080 px de ancho, en claro, con el tipo y el estado, el título, el día como en un calendario, la hora, el lugar, la
modalidad o el enlace, el responsable, quiénes participan, los temas de la sesión (2026-11-11), la descripción y, al pie,
la fecha completa. La hora es solo la de INICIO (2026-12-02): el titular no quiere la hora de fin en lo que se comparte. Aquí sale con
Pillow para que el aviso de la Agenda la lleve debajo en el grupo de Telegram sin que nadie la copie.

`ficha_png(evento)` → bytes del PNG (o None sin Pillow); `guardar_ficha(evento)` → la ruta del PNG en la caché
(`FICHAS_DIR` o `$XDG_CACHE_HOME/qillqa/fichas`), con el nombre por su contenido: la misma ficha no se rehace y una
ficha cambiada (otra hora, otro lugar) tiene otro archivo. Lo de más de 60 días se borra al guardar.

La PROGRAMACIÓN DEL DÍA en una sola imagen (2026-11-14, Edison: «en vez de mandar varias imágenes, podemos mandar solo
una con toda la programación del día»): `programacion_png(datos)` y `guardar_programacion(datos)`, con los datos de
`programacion.del_dia` (la fecha y sus actividades con hora, título, lugar y tipo), en el estilo de la ficha: la
cabecera con el día como en un calendario y una fila por actividad, con la hora en una columna fija; el alto crece con
las actividades.
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

log = logging.getLogger("minka.ficha")

ANCHO, MARGEN = 1080, 72
TINTA, SECUNDARIO, TENUE, LINEA = "#1D1D1F", "#515154", "#86868B", "#E5E5EA"
COLOR_TIPO = {"pleno": "#8A6F4E", "comision": "#5E6B7A", "despacho": "#5F7362", "externa": "#7D6A60",
              "semana_representacion": "#8F7038", "medio": "#5D5D62", "otro": "#6F6F74"}
FONDO_TIPO = {"pleno": "#EFE7D8", "comision": "#E4E7EC", "despacho": "#E5EAE3", "externa": "#EBE4DE",
              "semana_representacion": "#EEE3CC", "medio": "#E6E6E8", "otro": "#ECECEE"}
NOMBRE_TIPO = {"pleno": "Pleno", "comision": "Comisión", "despacho": "Reunión en el despacho",
               "externa": "Reunión o evento externo", "semana_representacion": "Semana de representación",
               "medio": "Medio o entrevista", "otro": "Otro"}
ESTADO = {"propuesto": "POR CONFIRMAR", "cancelado": "CANCELADO", "suspendido": "SUSPENDIDO", "realizado": "REALIZADO"}
DIAS = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre",
         "diciembre")
# Inter (la letra de la web); sin ella, DejaVu; sin ninguna, la de Pillow.
_FUENTES = {
    "regular": ("/usr/share/fonts/opentype/inter/Inter-Regular.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    "media": ("/usr/share/fonts/opentype/inter/Inter-SemiBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    "negrita": ("/usr/share/fonts/opentype/inter/Inter-Bold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
}
VIGENCIA_DIAS = 60


def _fuente(peso: str, tam: int):
    from PIL import ImageFont

    for ruta in _FUENTES[peso]:
        if Path(ruta).is_file():
            return ImageFont.truetype(ruta, tam)
    return ImageFont.load_default(size=tam)


def _local(valor, zona: str) -> datetime | None:
    if valor in (None, ""):
        return None
    d = valor if isinstance(valor, datetime) else datetime.fromisoformat(str(valor).replace("Z", "+00:00"))
    return d.astimezone(ZoneInfo(zona)) if d.tzinfo else d


def lineas(medir, texto: str, ancho: int, maximo: int = 99) -> list[str]:
    """Parte `texto` en líneas que caben en `ancho` según `medir(texto) -> px` (puro); a lo más `maximo`, con «…»."""
    salida: list[str] = []
    for parrafo in (texto or "").split("\n"):
        actual = ""
        for palabra in parrafo.split():
            prueba = f"{actual} {palabra}" if actual else palabra
            if medir(prueba) <= ancho or not actual:
                actual = prueba
            else:
                salida.append(actual)
                actual = palabra
        salida.append(actual)
    if len(salida) > maximo:
        salida = salida[:maximo]
        salida[-1] = salida[-1].rsplit(" ", 1)[0] + "…"
    return salida


def renglones(e: dict, zona: str) -> list[tuple[str, str, bool]]:
    """(etiqueta, texto, fuerte) de cada dato de la ficha, en orden de lectura (puro)."""
    inicio = _local(e.get("inicio"), zona)
    # Solo la hora de inicio (2026-12-02, Edison: el titular no quiere ver la hora de fin en las imágenes que se
    # comparten). La hora de fin se sigue guardando y se ve en la Agenda; de ella salen los choques y el ICS.
    r = [("Hora", "Todo el día" if e.get("todo_el_dia") or inicio is None else inicio.strftime("%H:%M"), True)]
    if e.get("lugar"):
        r.append(("Lugar", e["lugar"], False))
    if e.get("modalidad") and e["modalidad"] != "presencial":
        r.append(("Modalidad", e["modalidad"].capitalize(), False))
    if e.get("enlace"):
        r.append(("Enlace", str(e["enlace"]).removeprefix("https://").removeprefix("http://"), False))
    if e.get("responsable"):
        r.append(("Responsable", e["responsable"], False))
    participantes = [p.get("nombre") if isinstance(p, dict) else str(p) for p in e.get("participantes") or []]
    if [p for p in participantes if p]:
        r.append(("Participan", ", ".join(p for p in participantes if p), False))
    if e.get("repeticion"):
        r.append(("Se repite", e["repeticion"], False))
    return r


def ficha_png(e: dict, zona: str = "America/Lima") -> bytes | None:
    """La ficha de la actividad `e` (lo que da «agenda.v1».evento, con `responsable` ya resuelto a su nombre) en PNG. De
    una serie, `e` es su ocurrencia (`evento(id, ocurrencia)`): el día del calendario y el pie salen de su `inicio`."""
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        log.warning("Ficha de la agenda: falta Pillow; el aviso sale sin su imagen.")
        return None
    from minka.tareas_reglas import tipo_oracion

    tipo = e.get("tipo") or "otro"
    color, fondo = COLOR_TIPO.get(tipo, SECUNDARIO), FONDO_TIPO.get(tipo, "#F5F5F7")
    dia = _local(e.get("inicio"), zona) or datetime.now(ZoneInfo(zona))
    dia_semana = DIAS[dia.weekday()]
    util = ANCHO - MARGEN * 2
    f_titulo, f_dato, f_desc = _fuente("media", 58), _fuente("regular", 34), _fuente("regular", 32)
    f_dato_fuerte, f_etiqueta = _fuente("media", 34), _fuente("media", 26)

    # Se mide primero (el alto depende del texto) y luego se dibuja.
    titulo = lineas(lambda t: f_titulo.getlength(t), tipo_oracion(e.get("titulo") or "Actividad"), util - 220, 4)
    filas = renglones(e, zona)
    medidas = [lineas(lambda t, f=(f_dato_fuerte if fuerte else f_dato): f.getlength(t), texto, util - 250, 4)
               for _, texto, fuerte in filas]
    # Los temas de la sesión, breves (2026-11-11: hasta 4 y «y N más», `minka/ocurrencias.py`), y debajo las notas (la
    # descripción sin ellos). Quien no trae `temas` (otra versión del contrato) dibuja la descripción como antes.
    temas = [lineas(lambda t: f_desc.getlength(t), t, util - 40, 3) for t in e.get("temas") or []]
    texto = (e.get("notas") if "temas" in e else e.get("descripcion")) or ""
    descripcion = lineas(lambda t: f_desc.getlength(t), texto.strip(), util, 6 if temas else 8) if texto.strip() else []
    alto_cabecera = 120 + max(len(titulo) * 70, 200) + 56
    alto_temas = (40 + 46 + 22 + sum(len(t) * 44 + 12 for t in temas)) if temas else 0
    alto = (alto_cabecera + 48 + sum(len(m) * 46 + 30 for m in medidas) + alto_temas
            + (40 + len(descripcion) * 46 if descripcion else 0) + 110)

    img = Image.new("RGB", (ANCHO, alto), "#FFFFFF")
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, ANCHO, alto_cabecera), fill=fondo)
    nombre_tipo = NOMBRE_TIPO.get(tipo, tipo).upper()
    f_tipo = _fuente("negrita", 28)
    d.text((MARGEN, 110), nombre_tipo, font=f_tipo, fill=color, anchor="ls")
    if ESTADO.get(e.get("estado") or ""):
        x = MARGEN + f_tipo.getlength(nombre_tipo) + 24
        d.text((x, 110), f"· {ESTADO[e['estado']]}", font=f_tipo, fill="#9A6700" if e["estado"] == "propuesto" else SECUNDARIO, anchor="ls")
    for i, linea in enumerate(titulo):
        d.text((MARGEN, 190 + i * 70), linea, font=f_titulo, fill=TINTA, anchor="ls")

    # El día, como en un calendario: el mes, el número grande y el día de la semana.
    x_dia = ANCHO - MARGEN - 170
    d.rounded_rectangle((x_dia, 76, x_dia + 170, 276), radius=28, fill="#FFFFFF")
    d.text((x_dia + 85, 124), MESES[dia.month - 1].upper(), font=_fuente("negrita", 26), fill=color, anchor="ms")
    d.text((x_dia + 85, 222), str(dia.day), font=_fuente("negrita", 92), fill=TINTA, anchor="ms")
    d.text((x_dia + 85, 258), dia_semana, font=_fuente("regular", 26), fill=SECUNDARIO, anchor="ms")

    # Los datos en dos columnas: la etiqueta tenue y el valor.
    y = alto_cabecera + 70
    for (etiqueta, _texto, fuerte), medida in zip(filas, medidas):
        d.text((MARGEN, y), etiqueta.upper(), font=f_etiqueta, fill=TENUE, anchor="ls")
        for j, linea in enumerate(medida):
            d.text((MARGEN + 250, y + j * 46), linea, font=f_dato_fuerte if fuerte else f_dato, fill=TINTA, anchor="ls")
        y += len(medida) * 46 + 30
    if temas:
        d.rectangle((MARGEN, y - 12, MARGEN + util, y - 10), fill=LINEA)
        y += 40
        d.text((MARGEN, y), "TEMAS", font=f_etiqueta, fill=TENUE, anchor="ls")
        y += 46
        for tema in temas:
            for j, linea in enumerate(tema):
                if j == 0:
                    d.text((MARGEN, y), "•", font=f_desc, fill=color, anchor="ls")
                d.text((MARGEN + 40, y + j * 44), linea, font=f_desc, fill=TINTA, anchor="ls")
            y += len(tema) * 44 + 12
        y += 22
    if descripcion:
        d.rectangle((MARGEN, y - 12, MARGEN + util, y - 10), fill=LINEA)
        y += 40
        for j, linea in enumerate(descripcion):
            d.text((MARGEN, y + j * 46), linea, font=f_desc, fill=SECUNDARIO, anchor="ls")

    # Pie: la fecha completa, para que la imagen se entienda sola reenviada días después.
    d.text((MARGEN, alto - 52), f"{dia_semana.capitalize()} {dia.day} de {MESES[dia.month - 1]} de {dia.year} · Agenda",
           font=_fuente("regular", 24), fill=TENUE, anchor="ls")
    salida = io.BytesIO()
    img.save(salida, "PNG", optimize=True)
    return salida.getvalue()


def filas_programacion(actividades: list[dict]) -> list[dict]:
    """Las filas de la imagen de la programación: {hora, titulo, lugar, tipo, nombre_tipo, color} en el orden en que
    vienen (`programacion.actividades` ya las ordena: primero las de todo el día). Lo que no tiene título no se dibuja.
    Pura."""
    from minka.tareas_reglas import tipo_oracion

    filas = []
    for a in actividades or []:
        titulo = str(a.get("titulo") or "").strip()
        if not titulo:
            continue
        tipo = str(a.get("tipo") or "")
        filas.append({"hora": str(a.get("hora") or "") or "Todo el día",
                      "titulo": tipo_oracion(titulo), "lugar": str(a.get("lugar") or "").strip(), "tipo": tipo,
                      "nombre_tipo": NOMBRE_TIPO.get(tipo, "") if tipo not in ("", "otro") else "",
                      "color": COLOR_TIPO.get(tipo, SECUNDARIO)})
    return filas


def programacion_png(datos: dict) -> bytes | None:
    """La programación de un día (`programacion.del_dia`: {fecha, n, actividades}) en UN PNG de 1080 px de ancho y el alto
    que pidan sus actividades. None sin Pillow, sin fecha válida o sin actividades."""
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        log.warning("Programación del día: falta Pillow; el aviso sale sin su imagen.")
        return None
    from datetime import date as _date

    try:
        dia = _date.fromisoformat(str(datos.get("fecha") or "")[:10])
    except ValueError:
        return None
    filas = filas_programacion(datos.get("actividades") or [])
    if not filas:
        return None
    n = int(datos.get("n") or len(filas))
    util = ANCHO - MARGEN * 2
    col_hora = 190   # la columna de la hora, de ancho fijo: todas las filas quedan alineadas
    f_titulo, f_hora, f_todo = _fuente("media", 58), _fuente("negrita", 38), _fuente("regular", 26)
    f_tipo, f_fila, f_lugar = _fuente("negrita", 22), _fuente("media", 36), _fuente("regular", 30)
    ancho_texto = util - col_hora

    # Se mide primero (el alto depende del texto) y luego se dibuja.
    medidas = []
    for fila in filas:
        titulo = lineas(lambda t: f_fila.getlength(t), fila["titulo"], ancho_texto, 3)
        lugar = lineas(lambda t: f_lugar.getlength(t), fila["lugar"], ancho_texto - 40, 2) if fila["lugar"] else []
        alto = (34 if fila["nombre_tipo"] else 0) + len(titulo) * 48 + len(lugar) * 42 + 8
        medidas.append((titulo, lugar, max(alto, 56)))
    alto_cabecera = 330
    alto = alto_cabecera + 56 + sum(m[2] + 64 for m in medidas) + 96
    if len(filas) < n:
        alto += 60

    color, fondo = COLOR_TIPO["otro"], FONDO_TIPO["otro"]
    img = Image.new("RGB", (ANCHO, alto), "#FFFFFF")
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, ANCHO, alto_cabecera), fill=fondo)
    d.text((MARGEN, 110), "PROGRAMACIÓN DEL DÍA", font=_fuente("negrita", 28), fill=color, anchor="ls")
    d.text((MARGEN, 190), f"{DIAS[dia.weekday()].capitalize()} {dia.day}", font=f_titulo, fill=TINTA, anchor="ls")
    d.text((MARGEN, 260), f"de {MESES[dia.month - 1]} de {dia.year}", font=f_titulo, fill=TINTA, anchor="ls")
    d.text((MARGEN, 306), f"{n} actividad{'es' if n != 1 else ''}", font=_fuente("regular", 28), fill=SECUNDARIO, anchor="ls")
    # El día, como en un calendario (el mismo recuadro de la ficha de cada actividad).
    x_dia = ANCHO - MARGEN - 170
    d.rounded_rectangle((x_dia, 76, x_dia + 170, 276), radius=28, fill="#FFFFFF")
    d.text((x_dia + 85, 124), MESES[dia.month - 1].upper(), font=_fuente("negrita", 26), fill=color, anchor="ms")
    d.text((x_dia + 85, 222), str(dia.day), font=_fuente("negrita", 92), fill=TINTA, anchor="ms")
    d.text((x_dia + 85, 258), DIAS[dia.weekday()], font=_fuente("regular", 26), fill=SECUNDARIO, anchor="ms")

    y = alto_cabecera + 56
    for i, (fila, (titulo, lugar, alto_fila)) in enumerate(zip(filas, medidas)):
        if i:
            d.rectangle((MARGEN, y - 34, MARGEN + util, y - 32), fill=LINEA)
        base = y + 30
        todo = fila["hora"] == "Todo el día"
        d.text((MARGEN, base), "Todo el día" if todo else fila["hora"], font=f_todo if todo else f_hora, fill=TINTA, anchor="ls")
        x = MARGEN + col_hora
        if fila["nombre_tipo"]:
            d.text((x, base - 6), fila["nombre_tipo"].upper(), font=f_tipo, fill=fila["color"], anchor="ls")
            base += 34
        for j, linea in enumerate(titulo):
            d.text((x, base + j * 48), linea, font=f_fila, fill=TINTA, anchor="ls")
        base += len(titulo) * 48
        for j, linea in enumerate(lugar):
            if j == 0:
                d.text((x, base), "Lugar:", font=_fuente("regular", 24), fill=TENUE, anchor="ls")
            d.text((x + 80, base + j * 42), linea, font=f_lugar, fill=SECUNDARIO, anchor="ls")
        y += alto_fila + 64
    if len(filas) < n:
        d.text((MARGEN, y), f"y {n - len(filas)} más en la Agenda", font=f_lugar, fill=SECUNDARIO, anchor="ls")

    # Pie: la fecha completa, para que la imagen se entienda sola reenviada días después.
    d.text((MARGEN, alto - 52), f"{DIAS[dia.weekday()].capitalize()} {dia.day} de {MESES[dia.month - 1]} de {dia.year} · Agenda",
           font=_fuente("regular", 24), fill=TENUE, anchor="ls")
    salida = io.BytesIO()
    img.save(salida, "PNG", optimize=True)
    return salida.getvalue()


def guardar_programacion(datos: dict) -> str | None:
    """La ruta del PNG de la programación del día (la crea si no está; el nombre, por su contenido). None si no se pudo."""
    filas = filas_programacion(datos.get("actividades") or [])
    huella = hashlib.sha256(json.dumps({"fecha": datos.get("fecha"), "n": datos.get("n"), "filas": filas},
                                       default=str, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]
    dir_ = carpeta()
    ruta = dir_ / f"programacion-{str(datos.get('fecha') or '')[:10]}-{huella}.png"
    if ruta.is_file():
        return str(ruta)
    png = programacion_png(datos)
    if png is None:
        return None
    try:
        dir_.mkdir(parents=True, exist_ok=True)
        _limpiar(dir_)
        temporal = ruta.with_suffix(".tmp")
        temporal.write_bytes(png)
        temporal.replace(ruta)
    except OSError as x:
        log.warning("Programación del día: no se pudo guardar en %s (%s).", dir_, type(x).__name__)
        return None
    return str(ruta)


def carpeta() -> Path:
    base = os.environ.get("FICHAS_DIR") or str(Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "qillqa" / "fichas")
    return Path(base)


def _limpiar(dir_: Path) -> None:
    limite = time.time() - VIGENCIA_DIAS * 86400
    for viejo in [*dir_.glob("evento-*.png"), *dir_.glob("programacion-*.png")]:
        try:
            if viejo.stat().st_mtime < limite:
                viejo.unlink()
        except OSError:
            pass


def guardar_ficha(e: dict, zona: str = "America/Lima") -> str | None:
    """La ruta del PNG de la ficha (la crea si no está). None si no se pudo dibujar."""
    huella = hashlib.sha256(json.dumps({k: e.get(k) for k in ("titulo", "tipo", "inicio", "todo_el_dia", "lugar",
                                                              "modalidad", "enlace", "responsable", "participantes",
                                                              "descripcion", "estado", "repeticion", "temas", "notas")},
                                       default=str, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]
    dir_ = carpeta()
    ruta = dir_ / f"evento-{e.get('id', 0)}-{huella}.png"
    if ruta.is_file():
        return str(ruta)
    datos = ficha_png(e, zona)
    if datos is None:
        return None
    try:
        dir_.mkdir(parents=True, exist_ok=True)
        _limpiar(dir_)
        temporal = ruta.with_suffix(".tmp")
        temporal.write_bytes(datos)
        temporal.replace(ruta)
    except OSError as x:
        log.warning("Ficha de la agenda: no se pudo guardar en %s (%s).", dir_, type(x).__name__)
        return None
    return str(ruta)
