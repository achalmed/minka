"""La Agenda en el calendario del teléfono (2026-12-21, api_agenda_telefono.py): lo que viaja, su versión y su huella."""

from minka import api_agenda_telefono as tel


def _oc(**k):
    base = {"id": 7, "clave": "7:2026-12-21", "titulo": "Sesión", "descripcion": "", "lugar": "", "inicio": "2026-12-21T09:00:00-05:00",
            "fin": "2026-12-21T10:00:00-05:00", "todo_el_dia": False, "privado": False, "estado": "confirmado", "recurrencia": None}
    base.update(k)
    return base


def test_un_evento_unico_va_con_su_id_y_una_serie_con_su_fecha():
    unico = tel.para_el_telefono(_oc())
    serie = tel.para_el_telefono(_oc(recurrencia={"frecuencia": "semanal"}))
    assert (unico["clave"], unico["serie"]) == ("7", False)
    assert (serie["clave"], serie["serie"]) == ("7:2026-12-21", True)


def test_la_version_cambia_con_lo_que_se_ve_y_no_con_lo_demas():
    a = tel.para_el_telefono(_oc())
    assert tel.para_el_telefono(_oc(responsable="Otra persona"))["v"] == a["v"]
    assert tel.para_el_telefono(_oc(titulo="Sesión extraordinaria"))["v"] != a["v"]
    assert tel.para_el_telefono(_oc(privado=True))["v"] != a["v"]


def test_no_viaja_lo_cancelado_ni_lo_por_confirmar():
    lista = tel.visibles([_oc(), _oc(id=8, estado="cancelado"), _oc(id=9, estado="suspendido"), _oc(id=10, estado="propuesto"),
                          _oc(id=11, estado="realizado")])
    assert [e["id"] for e in lista] == [7, 11]


def test_la_reservada_se_dice():
    assert tel.para_el_telefono(_oc(privado=True))["reservada"] is True


def test_con_la_misma_huella_no_se_manda_nada():
    lista = tel.visibles([_oc(), _oc(id=8)])
    h = tel.huella(lista)
    assert tel.respuesta(lista, h) == {"huella": h, "igual": True}
    completa = tel.respuesta(lista, "otra")
    assert completa["igual"] is False and completa["total"] == 2


def test_la_huella_no_depende_del_orden():
    a, b = tel.para_el_telefono(_oc()), tel.para_el_telefono(_oc(id=8))
    assert tel.huella([a, b]) == tel.huella([b, a])


def test_el_aviso_de_reservada_no_vuelve_a_qillqa():
    assert tel._sin_aviso(f"{tel.AVISO_RESERVADA}\n\nLlevar el informe") == "Llevar el informe"


# --- todos los datos y los choques campo por campo (2026-12-21, tarde) ---------------------------------------------------


def test_baja_todo_lo_que_el_calendario_sabe_guardar():
    e = tel.para_el_telefono(_oc(tipo="comision", modalidad="virtual", enlace=" https://meet.example/abc ", recordatorios=[60, 15],
                                 participantes=[{"nombre": "Ana Pérez", "rol": "titular", "confirmado": True},
                                                {"nombre": "ana  pérez", "rol": "acompana"}, {"nombre": "Luis Quispe", "rol": "invitado"}]))
    assert (e["tipo"], e["color"], e["modalidad"], e["enlace"]) == ("comision", tel.COLOR_TIPO["comision"], "virtual", "https://meet.example/abc")
    assert e["recordatorios"] == [60, 15] and e["provisional"] is False
    assert [i["nombre"] for i in e["invitados"]] == ["Ana Pérez", "Luis Quispe"]
    assert tel.para_el_telefono(_oc(recordatorios=None))["recordatorios"] is None


def test_lo_por_confirmar_puesto_en_el_calendario_va_como_provisional():
    lista = tel.visibles([_oc()], [_oc(id=10, clave="10", estado="propuesto"), _oc(id=12, clave="12", estado="descartado")])
    assert [(e["id"], e["provisional"]) for e in lista] == [(7, False), (10, True)]


def test_el_bloque_del_telefono_no_vuelve_a_qillqa():
    texto = f"{tel.AVISO_RESERVADA}\n\nLlevar el informe\n\n{tel.MARCA_BLOQUE}\nModalidad: Virtual\nEnlace: https://x"
    assert tel._sin_aviso(texto) == "Llevar el informe"


ACTUAL = {"titulo": "Sesión", "descripcion": "Orden del día", "lugar": "Sala 1", "inicio": "2026-12-21T09:00:00-05:00",
          "fin": "2026-12-21T10:00:00-05:00", "todo_el_dia": False, "recordatorios": [15]}


def test_se_aplica_lo_que_solo_cambio_en_el_telefono():
    ahora = {**ACTUAL, "lugar": "Sala 2"}
    assert tel.decidir(ACTUAL, dict(ACTUAL), ahora) == ({"lugar": "Sala 2"}, [])


def test_si_los_dos_cambian_campos_distintos_se_juntan():
    qillqa = {**ACTUAL, "titulo": "Sesión extraordinaria"}   # en Qillqa cambió el título
    ahora = {**ACTUAL, "lugar": "Sala 2"}                     # en el teléfono, el lugar
    cambios, choques = tel.decidir(qillqa, dict(ACTUAL), ahora)
    assert cambios == {"lugar": "Sala 2"} and choques == []


def test_si_los_dos_cambian_lo_mismo_gana_qillqa():
    qillqa = {**ACTUAL, "lugar": "Auditorio"}
    ahora = {**ACTUAL, "lugar": "Sala 2", "titulo": "Sesión de trabajo"}
    cambios, choques = tel.decidir(qillqa, dict(ACTUAL), ahora)
    assert cambios == {"titulo": "Sesión de trabajo"} and choques == ["lugar"]


def test_si_los_dos_dejaron_lo_mismo_no_hay_choque():
    qillqa = {**ACTUAL, "lugar": "Sala 2"}
    assert tel.decidir(qillqa, dict(ACTUAL), {**ACTUAL, "lugar": "Sala 2"}) == ({}, [])


def test_las_horas_viajan_juntas_y_chocan_juntas():
    ahora = {**ACTUAL, "inicio": "2026-12-21T15:00:00Z"}   # las 10:00 en Lima
    cambios, choques = tel.decidir(ACTUAL, dict(ACTUAL), ahora)
    assert set(cambios) == {"inicio", "fin", "todo_el_dia"} and choques == []
    qillqa = {**ACTUAL, "fin": "2026-12-21T11:00:00-05:00"}
    cambios, choques = tel.decidir(qillqa, dict(ACTUAL), ahora)
    assert cambios == {} and choques == ["fin", "inicio", "todo_el_dia"]


def test_la_misma_hora_en_otra_zona_no_es_un_cambio():
    ahora = {**ACTUAL, "inicio": "2026-12-21T14:00:00Z", "fin": "2026-12-21T15:00:00Z", "descripcion": f"Orden del día\n\n{tel.MARCA_BLOQUE}\nEnlace: x"}
    assert tel.decidir(ACTUAL, dict(ACTUAL), ahora) == ({}, [])


def test_sin_fin_es_una_hora_como_en_el_telefono():
    sin_fin = {**ACTUAL, "fin": None}
    assert tel.decidir(sin_fin, dict(sin_fin), {**ACTUAL, "fin": "2026-12-21T15:00:00Z"}) == ({}, [])


def test_los_avisos_cambian_en_los_dos_sentidos():
    cambios, _ = tel.decidir(ACTUAL, dict(ACTUAL), {**ACTUAL, "recordatorios": [60, 15]})
    assert cambios == {"recordatorios": (60, 15)}
    cambios, _ = tel.decidir(ACTUAL, dict(ACTUAL), {**ACTUAL, "recordatorios": []})
    assert cambios == {"recordatorios": ()}
    sin = {**ACTUAL, "recordatorios": None}
    assert tel.decidir(sin, dict(sin), {**ACTUAL, "recordatorios": []}) == ({}, [])


def test_una_app_anterior_sin_antes_compara_con_lo_de_qillqa():
    assert tel.decidir(ACTUAL, None, {**ACTUAL, "lugar": "Sala 2"}) == ({"lugar": "Sala 2"}, [])


def test_un_dia_entero_se_compara_por_su_fecha():
    dia = {**ACTUAL, "todo_el_dia": True, "inicio": "2026-12-25T00:00:00-05:00", "fin": None}
    ahora = {**dia, "inicio": "2026-12-25T12:00:00Z", "fin": None}
    assert tel.decidir(dia, dict(dia), ahora) == ({}, [])


class _Ev:
    tipo, estado, modalidad, enlace, responsable_id, recordatorio_minutos = "comision", "confirmado", "virtual", "https://x", 3, None
    recordatorios = [30]


def test_lo_que_el_telefono_no_ve_se_conserva():
    tz = tel.svc.zona()
    base = tel.normal(ACTUAL)
    e = tel.entrada_con(_Ev(), base, {"lugar": "Sala 2"}, tz)
    assert (e.tipo, e.modalidad, e.enlace, e.responsable_id, e.recordatorios, e.lugar) == ("comision", "virtual", "https://x", 3, [30], "Sala 2")
    e = tel.entrada_con(_Ev(), base, {"recordatorios": (60,)}, tz)
    assert e.recordatorios == [60] and "recordatorios" in e.model_fields_set
