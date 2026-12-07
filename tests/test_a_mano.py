"""A mano o automática, títulos en tipo oración, la vista que recuerda cada persona y el orden (2026-11-09; Edison: «la
secretaria se pierde entre las automáticas y no encuentra las suyas»). Puras: sin base."""

from minka import tareas_reglas as reglas


def test_a_mano_son_las_que_entran_por_una_persona():
    for origen in ("qillqa", "pegado", "superproductivity", "ics", ""):
        assert not reglas.es_automatica(origen), origen
    for origen in ("automatica", "inteligencia", "regla", "un_modulo_nuevo"):
        assert reglas.es_automatica(origen), origen


def test_titulo_gritado_en_tipo_oracion_respeta_siglas_y_numeros():
    t = ("Revisar: PL-2026-005: Ley que DECLARA DE NECESIDAD PÚBLICA Y PREFERENTE INTERÉS NACIONAL LA CONSTRUCCIÓN "
         "Y ASFALTADO DE LA… cita la Ley 28411, que está derogada")
    assert reglas.tipo_oracion(t) == ("Revisar: PL-2026-005: Ley que declara de necesidad pública y preferente interés "
                                      "nacional la construcción y asfaltado de la… cita la Ley 28411, que está derogada")
    assert reglas.tipo_oracion("SOLICITO INFORMACIÓN SOBRE LA UGEL HUAMANGA EN AYACUCHO") == \
        "Solicito información sobre la UGEL Huamanga en Ayacucho"
    assert reglas.tipo_oracion("Responder: REMITO INFORME DEL MTC SOBRE LA CARRETERA") == \
        "Responder: Remito informe del MTC sobre la carretera"
    assert reglas.tipo_oracion("LEY QUE MODIFICA EL ARTÍCULO 3 DE LA LEY N.° 30057, LEY DEL SERVICIO CIVIL").startswith(
        "Ley que modifica el artículo 3 de la Ley N.° 30057")


def test_tipo_oracion_no_toca_lo_que_no_grita_y_es_idempotente():
    for t in ("UGEL HUAMANGA", "Revisar: Apoyo alimentario al personal DL 276 de la UGEL Huamanga",
              "Firmar y subir el firmado de Oficio N°0088-2026-2027-ABC-CD/CRP · Solicitud", "Comisión de Justicia", ""):
        assert reglas.tipo_oracion(t) == t
    una = reglas.tipo_oracion("INFORME DE LA CR SOBRE EL CASO I Y II")
    assert una == "Informe de la CR sobre el caso I y II"
    assert reglas.tipo_oracion(una) == una


def test_preferencias_solo_lo_conocido():
    assert reglas.limpiar_preferencias(None) == {"procedencia": "manuales", "clase": "todas"}
    assert reglas.limpiar_preferencias({"procedencia": "todas", "clase": "externa", "otra": 1}) == {"procedencia": "todas", "clase": "externa"}
    assert reglas.limpiar_preferencias({"procedencia": "x"})["procedencia"] == "manuales"


def test_con_el_mismo_plazo_lo_escrito_a_mano_y_reciente_va_primero():
    tareas = [
        {"id": 1, "estado": "por_hacer", "vence_en": None, "automatica": True, "prioridad": "normal"},
        {"id": 2, "estado": "por_hacer", "vence_en": None, "automatica": False, "prioridad": "normal"},
        {"id": 9, "estado": "por_hacer", "vence_en": None, "automatica": False, "prioridad": "normal"},
    ]
    assert [t["id"] for t in sorted(tareas, key=reglas.orden_lista)] == [9, 2, 1]


def test_sugerencias_no_repiten_lo_de_la_matriz_ni_el_tablero():
    prohibidas = {"urgente", "importante", "alta", "baja", "normal", "hecha", "por-hacer", "interna", "externa"}
    todas = {e for g in reglas.ETIQUETAS_SUGERIDAS for e in g["etiquetas"]}
    assert not todas & prohibidas
    assert len({x["nombre"] for x in reglas.LISTAS_SUGERIDAS}) == len(reglas.LISTAS_SUGERIDAS)
