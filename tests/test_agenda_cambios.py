"""Lo que un documento cambia en la agenda (minka/agenda_cambios.py, 2026-11-11). Pruebas puras: qué cambio trae, de qué
órgano es, el número de la sesión, cuál actividad es (o si hay que elegir) y qué le cambia."""

import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from minka import agenda_cambios as ac  # noqa: E402
from minka import ocurrencias as oc  # noqa: E402

TZ = ZoneInfo("America/Lima")


def _c(eid, titulo, inicio, tipo="comision", estado="confirmado", ocurrencia=None, serie_id=None, lugar="", fin=None,
       todo=False, temas=None, externo="", vinculos=(), privado=False):
    i = datetime.fromisoformat(inicio).replace(tzinfo=TZ)
    f = datetime.fromisoformat(fin).replace(tzinfo=TZ) if fin else None
    return ac.Candidata(eid, titulo, tipo, estado, i, f, todo, lugar, "", ocurrencia=ocurrencia, serie_id=serie_id,
                        temas=temas or [], externo_id=externo, vinculos=tuple(vinculos), privado=privado)


# --- el cambio ------------------------------------------------------------------------------------------------------

def test_el_cambio_que_dice_el_prompt_manda():
    assert ac.cambio_de({"cambio": "suspensión"}) == "suspension"
    assert ac.cambio_de({"cambio": "cambio de lugar"}) == "cambio_lugar"
    assert ac.cambio_de({"cambio": "reprogramacion", "titulo": "Sesión"}) == "reprogramacion"


def test_el_cambio_por_el_titulo_o_el_motivo_no_por_los_temas():
    assert ac.cambio_de({"titulo": "Reprogramación de la Quinta Sesión Ordinaria"}) == "reprogramacion"
    assert ac.cambio_de({"titulo": "Sesión ordinaria", "motivo": "Se suspende por ser día no laborable"}) == "suspension"
    assert ac.cambio_de({"titulo": "Citación", "motivo": "queda sin efecto la citación"}) == "cancelacion"
    assert ac.cambio_de({"titulo": "Sesión ordinaria", "temas": ["Suspensión de la Ley 27444"]}) == "nueva"


def test_una_fecha_anterior_distinta_es_reprogramacion():
    assert ac.cambio_de({"titulo": "Sesión", "inicio": "2026-11-12 10:00", "fecha_anterior": "2026-11-11 15:00"}) == "reprogramacion"
    assert ac.cambio_de({"titulo": "Sesión", "inicio": "2026-11-11 15:00", "fecha_anterior": "2026-11-11"}) == "nueva"


# --- el órgano y el número ------------------------------------------------------------------------------------------

def test_clave_del_organo():
    assert ac.clave_organo("5ta Sesión ordinaria de Comisión de Educación, cultura y deporte") == "comision:educacion cultura deporte"
    assert ac.clave_organo("Comisión de Justicia y DD. HH. — cuarta sesión ordinaria") == "comision:justicia"
    assert ac.clave_organo("Sesion ordinaria de la Comision de Justicia") == "comision:justicia"
    assert ac.clave_organo("AGENDA DEL PLENO") == "pleno"
    assert ac.clave_organo("Sesión de la Cámara", "pleno") == "pleno"
    assert ac.clave_organo("Reunión con dirigentes de FENTRAMIP") == ""


def test_mismo_organo():
    assert ac.mismo_organo("comision:educacion", "comision:educacion cultura deporte")
    assert not ac.mismo_organo("comision:trabajo", "comision:educacion cultura deporte")
    assert not ac.mismo_organo("comision", "comision:trabajo")
    assert ac.mismo_organo("pleno", "pleno") and not ac.mismo_organo("pleno", "comision:trabajo")


def test_numero_de_la_sesion():
    assert ac.numero_sesion("Quinta Sesión Ordinaria de la Comisión de Trabajo") == 5
    assert ac.numero_sesion("Décima Segunda Sesión No Ordinaria de la Comisión Bicameral") == 12
    assert ac.numero_sesion("Comisión de Trabajo — quinta sesión ordinaria") == 5
    assert ac.numero_sesion("5ta Sesión ordinaria") == 5
    assert ac.numero_sesion("Sexta Sesión ordinaria de la Comisión de Trabajo") == 6
    assert ac.numero_sesion("Sesión ordinaria N.° 12 de la Comisión") == 12
    assert ac.numero_sesion("Vigésima sesión") == 20
    assert ac.numero_sesion("Sesión del Pleno de la Cámara de Diputados") is None
    assert ac.numero_sesion("Ley 31653 sobre la sesión") is None
    assert ac.numero_de({"sesion_numero": 7, "titulo": "Quinta sesión"}) == 7
    assert ac.numero_de({"sesion": "Octava Sesión Ordinaria"}) == 8


def test_titulo_sin_el_aviso_del_cambio():
    assert ac.titulo_de({"titulo": "Reprogramación de la Quinta Sesión Ordinaria de la Comisión de Trabajo"}) == \
        "Quinta Sesión Ordinaria de la Comisión de Trabajo"
    assert ac.titulo_de({"titulo": "Sesión del Pleno"}) == "Sesión del Pleno"


# --- cuál es -------------------------------------------------------------------------------------------------------

SERIE_EDU = _c(75, "Sesión ordinaria de Comisión de Educación, cultura y deporte", "2026-11-11T15:00", ocurrencia="2026-11-11")
SERIE_TRA = _c(76, "Sesión ordinaria de la Comisión de Trabajo", "2026-11-11T15:00", ocurrencia="2026-11-11")
PLENO = _c(153, "Sesión del Pleno de la Cámara de Diputados", "2026-11-10T15:00", tipo="externa")


def test_la_ocurrencia_de_la_serie_del_mismo_organo_y_dia():
    act = {"titulo": "Sesión Ordinaria", "organo": "Comisión de Educación, Cultura y Deporte", "inicio": "2026-11-11 15:00",
           "cambio": "suspension", "motivo": "por ser día no laborable"}
    veredicto, lista = ac.coincidencias([SERIE_EDU, SERIE_TRA, PLENO], act, TZ)
    assert veredicto == "una" and lista[0].clave == "75:2026-11-11"


def test_el_pleno_por_su_titulo_aunque_su_tipo_diga_externa():
    act = {"titulo": "Sesión del Pleno", "tipo": "pleno", "inicio": "2026-11-10 15:00", "lugar": "Hemiciclo"}
    assert ac.coincidencias([PLENO, SERIE_TRA], act, TZ)[0] == "una"


def test_el_mismo_numero_en_otro_dia_es_la_misma_sesion():
    quinta = _c(13, "Comisión de Trabajo — quinta sesión ordinaria", "2026-11-11T15:00", tipo="comision")
    act = {"titulo": "Quinta Sesión Ordinaria de la Comisión de Trabajo", "inicio": "2026-11-13 10:00",
           "cambio": "reprogramacion"}
    veredicto, lista = ac.coincidencias([quinta, SERIE_EDU], act, TZ)
    assert veredicto == "una" and lista[0].evento_id == 13


def test_otro_numero_el_mismo_dia_no_es_esa_sesion():
    cuarta = _c(12, "Comisión de Trabajo — cuarta sesión ordinaria", "2026-11-11T09:00")
    act = {"titulo": "Quinta Sesión Ordinaria", "organo": "Comisión de Trabajo", "inicio": "2026-11-11 15:00"}
    veredicto, lista = ac.coincidencias([cuarta, SERIE_TRA], act, TZ)
    assert veredicto == "una" and lista[0].evento_id == 76


def test_dos_candidatas_la_misma_hora_desempata_y_si_no_se_elige():
    manana = _c(30, "Sesión extraordinaria de la Comisión de Trabajo", "2026-11-11T09:00")
    act = {"titulo": "Sesión", "organo": "Comisión de Trabajo", "inicio": "2026-11-11 15:00"}
    assert ac.coincidencias([manana, SERIE_TRA], act, TZ) == ("una", [SERIE_TRA])
    sin_hora = {"titulo": "Sesión", "organo": "Comisión de Trabajo", "inicio": "2026-11-11", "todo_el_dia": True}
    assert ac.coincidencias([manana, SERIE_TRA], sin_hora, TZ)[0] == "varias"


def test_reprogramacion_sin_fecha_anterior_ni_numero_siempre_se_elige():
    act = {"titulo": "Sesión ordinaria", "organo": "Comisión de Trabajo", "inicio": "2026-11-12 10:00", "cambio": "reprogramacion"}
    pasada = _c(13, "Comisión de Trabajo — quinta sesión ordinaria", "2026-11-04T15:00")
    veredicto, lista = ac.coincidencias([pasada, SERIE_TRA], act, TZ, hoy=datetime(2026, 11, 10).date())
    assert veredicto == "varias" and lista == [SERIE_TRA]   # lo ya pasado no se ofrece


def test_la_ocurrencia_separada_se_encuentra_por_su_fecha_original_y_la_nueva():
    separada = _c(200, "Sesión ordinaria de la Comisión de Trabajo", "2026-11-12T10:00", ocurrencia="2026-11-11", serie_id=76,
                  externo="serie:76:2026-11-11")
    por_original = {"titulo": "Sesión", "organo": "Comisión de Trabajo", "inicio": "2026-11-11 15:00", "cambio": "cancelacion"}
    por_nueva = {"titulo": "Sesión", "organo": "Comisión de Trabajo", "fecha_anterior": "2026-11-12 10:00",
                 "inicio": "2026-11-13 10:00"}
    assert ac.coincidencias([separada], por_original, TZ) == ("una", [separada])
    assert ac.coincidencias([separada], por_nueva, TZ) == ("una", [separada])


def test_fuera_de_los_organos_por_titulo_parecido_y_sin_el_eco_del_mismo_documento():
    foro = _c(143, "Foro Acciones urgentes ante el fenómeno del niño", "2026-11-18T15:00", tipo="despacho")
    eco = _c(160, "Foro Acciones urgentes ante el fenómeno del niño", "2026-11-18T15:00", estado="propuesto",
             externo="entrada:130:2026-11-18T15:00")
    act = {"titulo": "Foro «Acciones urgentes ante el fenómeno del niño»", "inicio": "2026-11-18 16:00", "cambio": "reprogramacion",
           "fecha_anterior": "2026-11-18 15:00"}
    assert ac.coincidencias([foro, eco], act, TZ, excluir="entrada:130") == ("una", [foro])
    otro = {"titulo": "Audiencia pública sobre minería", "inicio": "2026-11-18 15:00"}
    assert ac.coincidencias([foro], otro, TZ)[0] == "ninguna"


def test_lo_descartado_no_cuenta():
    descartado = _c(139, "Foro fenómeno del niño acciones urgentes", "2026-11-18T15:00", estado="descartado")
    assert ac.coincidencias([descartado], {"titulo": "Foro fenómeno del niño acciones urgentes", "inicio": "2026-11-18 15:00"},
                            TZ)[0] == "ninguna"


# --- qué cambia ----------------------------------------------------------------------------------------------------

def test_reprogramar_con_y_sin_hora():
    c = _c(76, "Sesión ordinaria de la Comisión de Trabajo", "2026-11-11T15:00", fin="2026-11-11T17:00", ocurrencia="2026-11-11")
    con = ac.cambios_para(c, {"cambio": "reprogramacion", "inicio": "2026-11-12 10:00", "motivo": "día no laborable",
                              "documento": "Oficio Circular N.° 12"}, TZ)
    assert con["inicio"] == datetime(2026, 11, 12, 10, 0, tzinfo=TZ) and con["fin"] == datetime(2026, 11, 12, 12, 0, tzinfo=TZ)
    assert con["nota"] == "Reprogramada por Oficio Circular N.° 12: día no laborable."
    sin = ac.cambios_para(c, {"cambio": "reprogramacion", "inicio": "2026-11-13", "todo_el_dia": True}, TZ)
    assert sin["inicio"] == datetime(2026, 11, 13, 15, 0, tzinfo=TZ) and sin["todo_el_dia"] is False
    assert ac.resumen_de(c, con, TZ) == ["Fecha: mié 11/11 15:00 → jue 12/11 10:00"]


def test_suspender_solo_cambia_el_estado():
    cambios = ac.cambios_para(SERIE_EDU, {"cambio": "suspension", "inicio": "2026-11-11 15:00", "lugar": "Sala 2"}, TZ)
    assert set(cambios) == {"estado", "nota"} and cambios["estado"] == "suspendido"
    ya = _c(5, "Sesión", "2026-11-11T15:00", estado="suspendido")
    assert ac.cambios_para(ya, {"cambio": "suspension", "inicio": "2026-11-11 15:00"}, TZ) == {}


def test_la_misma_citacion_dos_veces_no_cambia_nada():
    c = _c(76, "Sesión ordinaria de la Comisión de Trabajo", "2026-11-11T15:00", lugar="Sala Miguel Grau")
    assert ac.cambios_para(c, {"titulo": "Sesión ordinaria", "inicio": "2026-11-11 15:00", "lugar": "Sala Miguel Grau"}, TZ) == {}


def test_lugar_temas_y_numero_de_la_sesion():
    c = _c(76, "Sesión ordinaria de la Comisión de Trabajo", "2026-11-18T15:00", lugar="Sala Grau", ocurrencia="2026-11-18",
           temas=["Aprobación del acta"])
    cambios = ac.cambios_para(c, {"titulo": "Séptima Sesión Ordinaria de la Comisión de Trabajo", "sesion_numero": 7,
                                  "inicio": "2026-11-18 15:00", "lugar": "Sala Bolognesi",
                                  "temas": ["1. Aprobación del acta", "2. Dictamen del PL 1234/2025"]}, TZ)
    assert cambios["lugar"] == "Sala Bolognesi"
    assert cambios["titulo"] == "Séptima Sesión Ordinaria de la Comisión de Trabajo"
    assert cambios["temas"] == ["Aprobación del acta", "Dictamen del PL 1234/2025"]
    assert "nota" not in cambios   # una citación nueva no lleva la línea del cambio
    amplia = ac.cambios_para(c, {"cambio": "ampliacion_agenda", "inicio": "2026-11-18 15:00",
                                 "temas": ["Informe del ministro"]}, TZ)
    assert amplia["temas"] == ["Aprobación del acta", "Informe del ministro"]


def test_la_descripcion_con_los_temas_que_lee_ocurrencias():
    base = "Convoca: Comisión de Trabajo\n- Aprobación del acta"
    nueva = ac.descripcion_con(base, {"temas": ["Dictamen del PL 1234/2025", "Informes"], "nota": "Agenda ampliada."}, oc.partes)
    temas, notas = oc.partes(nueva)
    assert temas == ["Dictamen del PL 1234/2025", "Informes"]
    assert "Convoca: Comisión de Trabajo" in notas and "Agenda ampliada." in notas
    assert ac.descripcion_con("Convoca: X", {"nota": "Suspendida."}, oc.partes) == "Convoca: X\n\nSuspendida."


# --- la respuesta a un documento nuestro (2026-12-11) ----------------------------------------------------------------

_RESPUESTA = {"titulo": "Reunión de trabajo solicitada por el despacho (Oficio N° 0282-2026-2027)", "tipo": "externa",
              "inicio": "2026-12-14 11:00", "lugar": "Despacho de la Dirección de la UGEL", "convoca": "UGEL",
              "responde_a": "doc:602", "confirma": True, "documento": "Oficio N° 002729-2026"}


def test_a_que_documento_nuestro_responde_y_si_lo_confirma():
    assert ac.responde_a_de({"responde_a": "doc:602"}) == "doc:602" and ac.responde_a_de({"responde_a": " DOC:7 "}) == "doc:7"
    assert ac.responde_a_de({}) == "" and ac.responde_a_de({"responde_a": "entrada:7"}) == "" and ac.responde_a_de({"responde_a": "doc:x"}) == ""
    assert ac.confirma_de(_RESPUESTA)
    assert not ac.confirma_de({**_RESPUESTA, "responde_a": ""})          # no contesta nada nuestro: nadie concedió nada
    assert not ac.confirma_de({**_RESPUESTA, "confirma": False})
    assert not ac.confirma_de({**_RESPUESTA, "cambio": "cancelacion"})  # la respuesta que cancela no confirma


def test_la_respuesta_a_nuestro_oficio_es_la_actividad_vinculada_a_el_aunque_se_llame_distinto():
    """El caso real: parecido 0,34 entre los títulos; sin el vínculo se daba por nueva y se duplicaba."""
    la_del_oficio = _c(254, "Reunión con la UGEL", "2026-12-14T11:00", tipo="semana_representacion", estado="propuesto",
                       fin="2026-12-14T12:00", lugar="UGEL", vinculos=["doc:602"], privado=True)
    otra = _c(260, "Entrevista en radio", "2026-12-14T08:00", tipo="medio")
    assert ac.coincidencias([la_del_oficio, otra], {**_RESPUESTA, "responde_a": ""}, TZ)[0] == "ninguna"
    veredicto, lista = ac.coincidencias([la_del_oficio, otra], _RESPUESTA, TZ)
    assert veredicto == "una" and lista[0].evento_id == 254
    # Otro día no es esa; y la vinculada a OTRO documento, tampoco.
    assert ac.coincidencias([_c(254, "Reunión con la UGEL", "2026-12-15T11:00", vinculos=["doc:602"])], _RESPUESTA, TZ)[0] == "ninguna"
    assert ac.coincidencias([_c(254, "Reunión con la UGEL", "2026-12-14T11:00", vinculos=["doc:9"])], _RESPUESTA, TZ)[0] == "ninguna"


def test_lo_reservado_solo_entra_por_la_respuesta_a_su_documento():
    reservada = _c(254, "Reunión de trabajo solicitada por el despacho", "2026-12-14T11:00", tipo="externa", privado=True)
    assert ac.coincidencias([reservada], {**_RESPUESTA, "responde_a": "", "confirma": False}, TZ)[0] == "ninguna"


def test_la_respuesta_que_concede_deja_confirmado_lo_que_estaba_por_confirmar():
    c = _c(254, "Reunión con la UGEL", "2026-12-14T11:00", tipo="semana_representacion", estado="propuesto",
           fin="2026-12-14T12:00", lugar="UGEL", vinculos=["doc:602"], privado=True)
    cambios = ac.cambios_para(c, _RESPUESTA, TZ)
    assert cambios == {"estado": "confirmado", "lugar": "Despacho de la Dirección de la UGEL",
                       "nota": "Confirmada por la entidad con Oficio N° 002729-2026."}
    assert ac.resumen_de(c, cambios, TZ) == ["Estado: por confirmar → confirmado", "Lugar: Despacho de la Dirección de la UGEL",
                                             "Está reservada: no se anuncia hasta publicarla"]
    # Sin `confirma` (acusa recibo, pide datos) no se confirma nada; y lo ya confirmado no cambia de estado.
    assert "estado" not in ac.cambios_para(c, {**_RESPUESTA, "confirma": False}, TZ)
    ya = _c(254, "Reunión con la UGEL", "2026-12-14T11:00", estado="confirmado", lugar="Despacho de la Dirección de la UGEL",
            vinculos=["doc:602"])
    assert ac.cambios_para(ya, _RESPUESTA, TZ) == {}
