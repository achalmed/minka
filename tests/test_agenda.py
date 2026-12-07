"""Agenda: recurrencia semanal, choques e ICS de ida y vuelta (servicios/agenda_reglas.py)."""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from minka import agenda_reglas as ar

LIMA = ZoneInfo("America/Lima")


def lima(a, m, d, h=0, mi=0):
    return datetime(a, m, d, h, mi, tzinfo=LIMA)


def test_evento_unico_en_la_ventana():
    i = lima(2026, 10, 7, 15)
    assert ar.ocurrencias(i, i + timedelta(hours=2), None, [], lima(2026, 10, 7), lima(2026, 10, 8), LIMA) == [(i, i + timedelta(hours=2))]
    assert ar.ocurrencias(i, None, None, [], lima(2026, 10, 8), lima(2026, 10, 9), LIMA) == []
    # Una excepción en un evento único lo oculta.
    assert ar.ocurrencias(i, None, None, ["2026-10-07"], lima(2026, 10, 7), lima(2026, 10, 8), LIMA) == []


def test_serie_semanal_martes_y_miercoles():
    # Comisión martes y miércoles 15:00–17:00 desde el martes 6, hasta el 21.
    i = lima(2026, 10, 6, 15)
    r = {"frecuencia": "semanal", "dias": [1, 2], "hasta": "2026-10-21"}
    ocs = ar.ocurrencias(i, i + timedelta(hours=2), r, ["2026-10-14"], lima(2026, 10, 1), lima(2026, 11, 30), LIMA)
    fechas = [o[0].date().isoformat() for o in ocs]
    assert fechas == ["2026-10-06", "2026-10-07", "2026-10-13", "2026-10-20", "2026-10-21"]
    assert all(o[0].hour == 15 and o[1] - o[0] == timedelta(hours=2) for o in ocs)


def test_serie_cada_dos_semanas_y_ventana_lejana():
    i = lima(2026, 1, 3, 8)  # sábado: programa de radio
    r = {"frecuencia": "semanal", "intervalo": 2, "dias": [5]}
    ocs = ar.ocurrencias(i, i + timedelta(hours=1), r, [], lima(2026, 10, 1), lima(2026, 11, 1), LIMA)
    fechas = [o[0].date() for o in ocs]
    assert fechas and all((f - date(2026, 1, 3)).days % 14 == 0 for f in fechas)
    assert all(lima(2026, 10, 1) <= o[0] < lima(2026, 11, 1) for o in ocs)


def test_serie_sin_dias_usa_el_dia_de_inicio_y_diaria():
    i = lima(2026, 10, 6, 9)
    ocs = ar.ocurrencias(i, None, {"frecuencia": "semanal"}, [], lima(2026, 10, 1), lima(2026, 10, 25), LIMA)
    assert [o[0].day for o in ocs] == [6, 13, 20]
    ocs = ar.ocurrencias(i, None, {"frecuencia": "diaria", "hasta": "2026-10-09"}, [], lima(2026, 10, 1), lima(2026, 10, 25), LIMA)
    assert [o[0].day for o in ocs] == [6, 7, 8, 9]
    assert ar.limpiar_recurrencia({"frecuencia": "quincenal"}) is None


def oc(clave, id_, ini, fin, tipo="otro", part=(), estado="confirmado", dia=False):
    return {"clave": clave, "id": id_, "titulo": clave, "tipo": tipo, "estado": estado, "inicio": ini, "fin": fin,
            "todo_el_dia": dia, "participantes": set(part)}


def test_choques():
    a = oc("educacion", 1, lima(2026, 10, 7, 15), lima(2026, 10, 7, 17), "comision")
    b = oc("trabajo", 2, lima(2026, 10, 7, 15), lima(2026, 10, 7, 18), "comision")
    c = oc("reunion", 3, lima(2026, 10, 7, 17), lima(2026, 10, 7, 19), "despacho", part={"u:1"})
    d = oc("bancada", 4, lima(2026, 10, 7, 18), None, "externa", part={"u:1"})
    e = oc("suspendida", 5, lima(2026, 10, 7, 15), lima(2026, 10, 7, 16), estado="suspendido")
    f = oc("sr", 6, lima(2026, 10, 7), lima(2026, 10, 8), dia=True)
    cruces = ar.choques([a, b, c, d, e, f])
    pares = {(x["a"], x["b"]): x for x in cruces}
    assert pares[("educacion", "trabajo")]["gravedad"] == "alta"  # dos comisiones a la vez
    assert pares[("trabajo", "reunion")]["gravedad"] == "media"  # 17–18 se superponen, sin nadie en común
    assert pares[("reunion", "bancada")]["comparten"] == ["u:1"]
    assert ("educacion", "reunion") not in pares  # una termina cuando empieza la otra
    assert not any("suspendida" in k or "sr" in k for k in pares)


def test_ics_ida_y_vuelta():
    ahora = datetime(2026, 10, 6, 12, tzinfo=timezone.utc)
    eventos = [
        {"uid": "evento-1", "titulo": "Sesión de comisión; agenda, PL", "descripcion": "Línea 1\nLínea 2",
         "lugar": "Sala 2", "enlace": "", "inicio": lima(2026, 10, 7, 15), "fin": lima(2026, 10, 7, 17),
         "todo_el_dia": False, "recurrencia": {"frecuencia": "semanal", "dias": [2], "hasta": "2026-12-16"},
         "excepciones": ["2026-10-14"], "estado": "confirmado", "tipo": "comision"},
        {"uid": "evento-2", "titulo": "Semana de representación " + "x" * 80, "inicio": lima(2026, 10, 19), "fin": lima(2026, 10, 23),
         "todo_el_dia": True, "estado": "propuesto"},
    ]
    texto = ar.exportar_ics(eventos, "Agenda", LIMA, ahora)
    assert texto.startswith("BEGIN:VCALENDAR\r\n") and texto.endswith("END:VCALENDAR\r\n")
    assert "DTSTART:20261007T200000Z" in texto  # 15:00 de Lima en UTC
    assert "RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=WE;WKST=MO;UNTIL=20261217T045959Z" in texto
    assert "EXDATE:20261014T200000Z" in texto
    assert r"SUMMARY:Sesión de comisión\; agenda\, PL" in texto
    assert "DTSTART;VALUE=DATE:20261019" in texto and "DTEND;VALUE=DATE:20261024" in texto
    assert "STATUS:TENTATIVE" in texto
    assert all(len(linea.encode()) <= 75 for linea in texto.split("\r\n"))

    vuelta, avisos = ar.importar_ics(texto, LIMA)
    assert avisos == []
    uno, dos = vuelta
    assert uno["externo_id"] == "evento-1@qillqa"
    assert uno["titulo"] == "Sesión de comisión; agenda, PL" and uno["descripcion"] == "Línea 1\nLínea 2"
    assert uno["inicio"] == lima(2026, 10, 7, 15) and uno["fin"] == lima(2026, 10, 7, 17)
    assert uno["recurrencia"] == {"frecuencia": "semanal", "intervalo": 1, "dias": [2], "hasta": "2026-12-16"}
    assert uno["excepciones"] == ["2026-10-14"]
    assert dos["todo_el_dia"] and dos["inicio"].date() == date(2026, 10, 19) and dos["fin"].date() == date(2026, 10, 23)
    assert dos["titulo"].endswith("x" * 80) and dos["estado"] == "propuesto"


def test_ics_de_otros_calendarios():
    texto = (
        "BEGIN:VCALENDAR\r\nBEGIN:VTIMEZONE\r\nTZID:America/Lima\r\nEND:VTIMEZONE\r\n"
        "BEGIN:VEVENT\r\nUID:abc\r\nDTSTART;TZID=America/Lima:20261008T090000\r\nDURATION:PT1H30M\r\n"
        "SUMMARY:Mesa de trabajo\r\nLOCATION:Auditorio\\, piso 2\r\nRRULE:FREQ=WEEKLY;COUNT=4;BYDAY=TH\r\n"
        "BEGIN:VALARM\r\nTRIGGER:-PT15M\r\nSUMMARY:no es el título\r\nEND:VALARM\r\nEND:VEVENT\r\n"
        "BEGIN:VEVENT\r\nUID:men\r\nDTSTART:20261101T150000Z\r\nSUMMARY:Mensual\r\nRRULE:FREQ=MONTHLY\r\nEND:VEVENT\r\n"
        "BEGIN:VEVENT\r\nSUMMARY:Sin fecha\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
    )
    eventos, avisos = ar.importar_ics(texto, LIMA)
    # Desde el 2026-11-09 la mensual se importa entera, y COUNT se guarda como «veces».
    assert len(eventos) == 2 and len(avisos) == 1
    mesa = eventos[0]
    assert mesa["titulo"] == "Mesa de trabajo" and mesa["lugar"] == "Auditorio, piso 2"
    assert mesa["fin"] - mesa["inicio"] == timedelta(minutes=90)
    assert mesa["recurrencia"]["dias"] == [3] and mesa["recurrencia"]["veces"] == 4
    assert eventos[1]["recurrencia"] == {"frecuencia": "mensual", "intervalo": 1, "dias": [], "hasta": None, "modo": "dia"}


# --- feriados del Perú (servicios/feriados.py) ----------------------------------------------



# --- por confirmar (2026-10-18) ------------------------------------------------------------


def test_solicitud_fuera_del_calendario():
    assert ar.ESTADOS["propuesto"] == "Por confirmar"
    assert not ar.en_calendario("propuesto") and not ar.en_calendario("descartado")
    assert ar.en_calendario("confirmado") and ar.en_calendario("cancelado") and ar.en_calendario(None)
    # Al chat solo va lo confirmado.
    assert ar.anunciable("confirmado") and ar.anunciable("realizado")
    assert not any(ar.anunciable(e) for e in ("propuesto", "descartado", "cancelado", "suspendido"))


def test_estado_de_lo_pegado():
    assert ar.estado_de_pegado("Confirmar a la secretaría de la comisión hasta el viernes") == "propuesto"
    assert ar.estado_de_pegado("") == "confirmado" and ar.estado_de_pegado(None) == "confirmado"


def test_programacion_sin_lo_por_confirmar():
    from minka import programacion

    ocs = [{"titulo": "Pleno", "inicio": "2026-10-19T09:00:00-05:00", "estado": "confirmado"},
           {"titulo": "Reunión con el gremio", "inicio": "2026-10-19T10:00:00-05:00", "estado": "propuesto"},
           {"titulo": "Visita", "inicio": "2026-10-19T11:00:00-05:00", "estado": "descartado"}]
    n, texto = programacion.resumen(ocs)
    assert n == 1 and "gremio" not in texto
    assert [a["titulo"] for a in programacion.actividades(ocs)] == ["Pleno"]


def test_semana_de_representacion_sin_ordinarias():
    # Dentro de la Semana de representación no hay sesión ordinaria (Edison, 2026-10-31).
    dias = ar.dias_de_semanas(
        [{"inicio": "2026-11-09", "fin": "2026-11-13", "rotulo": "Semana de representación SR-02"},
         {"inicio": "2026-11-12", "fin": "2026-11-14", "rotulo": "Semana de representación"},
         {"inicio": "no es fecha"}],
        date(2026, 11, 10), date(2026, 11, 30))
    assert sorted(dias) == ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14"]
    assert dias["2026-11-12"] == "Semana de representación SR-02"   # la primera manda
    serie = {"frecuencia": "semanal", "dias": [1]}
    ajuste = ar.ajuste_sr(None)
    assert ajuste == {"omitir": True, "reactivadas": []}
    # La serie de una comisión se omite; la del Pleno también; un evento único o una reunión, no.
    assert ar.en_semana(7, "comision", serie, "2026-11-10", dias, ajuste) == ("Semana de representación SR-02", True)
    assert ar.en_semana(8, "pleno", serie, "2026-11-14", dias, ajuste) == ("Semana de representación", True)
    assert ar.en_semana(9, "comision", None, "2026-11-10", dias, ajuste) == ("", False)
    assert ar.en_semana(10, "despacho", serie, "2026-11-10", dias, ajuste) == ("", False)
    # Una serie del Pleno cargada con otro tipo se reconoce por el título (2026-11-01); un evento único, no.
    assert ar.en_semana(11, "despacho", serie, "2026-11-12", dias, ajuste, "PLENO DE SESIÓN") == ("Semana de representación SR-02", True)
    assert ar.en_semana(12, "otro", serie, "2026-11-12", dias, ajuste, "Sesión Ordinaria de la Comisión de Trabajo")[1] is True
    assert ar.en_semana(13, "despacho", None, "2026-11-12", dias, ajuste, "Pleno extraordinario") == ("", False)
    assert ar.en_semana(14, "despacho", serie, "2026-11-12", dias, ajuste, "Reunión con el equipo") == ("", False)
    assert ar.en_semana(7, "comision", serie, "2026-11-17", dias, ajuste) == ("", False)
    # Una ocurrencia reactivada sí va; con la regla apagada, ninguna se omite (pero se sabe que cae en la Semana).
    reactivada = ar.ajuste_sr({"reactivadas": ["7:2026-11-10", "basura"]})
    assert reactivada["reactivadas"] == ["7:2026-11-10"]
    assert ar.en_semana(7, "comision", serie, "2026-11-10", dias, reactivada) == ("Semana de representación SR-02", False)
    apagada = ar.ajuste_sr({"omitir": False})
    assert ar.en_semana(8, "pleno", serie, "2026-11-12", dias, apagada) == ("Semana de representación SR-02", False)


# --- más formas de repetir (2026-11-09) -----------------------------------------------------


def _dias(ocs):
    return [o[0].date().isoformat() for o in ocs]


def test_cada_n_dias_y_veces():
    i = lima(2026, 11, 2, 9)
    ocs = ar.ocurrencias(i, None, {"frecuencia": "diaria", "intervalo": 3}, [], lima(2026, 11, 1), lima(2026, 11, 15), LIMA)
    assert _dias(ocs) == ["2026-11-02", "2026-11-05", "2026-11-08", "2026-11-11", "2026-11-14"]
    # Tras 3 veces termina, aunque la ventana empiece después (cuenta desde el inicio, y la omitida también cuenta).
    ocs = ar.ocurrencias(i, None, {"frecuencia": "diaria", "veces": 3}, ["2026-11-03"], lima(2026, 11, 1), lima(2026, 11, 30), LIMA)
    assert _dias(ocs) == ["2026-11-02", "2026-11-04"]
    ocs = ar.ocurrencias(i, None, {"frecuencia": "semanal", "dias": [0, 2], "veces": 3}, [], lima(2026, 11, 4), lima(2026, 12, 30), LIMA)
    assert _dias(ocs) == ["2026-11-04", "2026-11-09"]


def test_laborables():
    r = ar.limpiar_recurrencia({"frecuencia": "laborables"})
    assert r == {"frecuencia": "semanal", "intervalo": 1, "dias": [0, 1, 2, 3, 4], "hasta": None}
    ocs = ar.ocurrencias(lima(2026, 11, 6, 8), None, r, [], lima(2026, 11, 6), lima(2026, 11, 12), LIMA)
    assert _dias(ocs) == ["2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11"]


def test_mensual_por_dia_y_por_posicion():
    # El 31: cae el último día de los meses cortos.
    i = lima(2026, 1, 31, 10)
    ocs = ar.ocurrencias(i, None, {"frecuencia": "mensual"}, [], lima(2026, 1, 1), lima(2026, 5, 1), LIMA)
    assert _dias(ocs) == ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]
    # El segundo martes (10/11/2026 es el 2.º martes de noviembre).
    i = lima(2026, 11, 10, 15)
    r = {"frecuencia": "mensual", "modo": "posicion", "posicion": 2}
    ocs = ar.ocurrencias(i, None, r, [], lima(2027, 1, 1), lima(2027, 4, 1), LIMA)
    assert _dias(ocs) == ["2027-01-12", "2027-02-09", "2027-03-09"]
    # El último viernes, cada dos meses.
    i = lima(2026, 11, 27, 9)
    assert ar.posicion_en_el_mes(i.date()) == -1
    r = {"frecuencia": "mensual", "intervalo": 2, "modo": "posicion", "posicion": -1}
    ocs = ar.ocurrencias(i, None, r, [], lima(2026, 11, 1), lima(2027, 4, 1), LIMA)
    assert _dias(ocs) == ["2026-11-27", "2027-01-29", "2027-03-26"]


def test_anual_y_29_de_febrero():
    i = lima(2028, 2, 29, 9)
    ocs = ar.ocurrencias(i, None, {"frecuencia": "anual"}, [], lima(2028, 1, 1), lima(2032, 3, 1), LIMA)
    assert _dias(ocs) == ["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]


def test_describir_recurrencia():
    i = lima(2026, 11, 10, 15)
    assert ar.describir_recurrencia({"frecuencia": "laborables"}, i) == "De lunes a viernes"
    assert ar.describir_recurrencia({"frecuencia": "semanal", "dias": [0, 2], "hasta": "2026-12-15"}, i) == "Cada semana: lun y mié, hasta el 15/12/2026"
    assert ar.describir_recurrencia({"frecuencia": "mensual", "modo": "posicion", "posicion": 2}, i) == "Cada mes, el segundo martes"
    assert ar.describir_recurrencia({"frecuencia": "diaria", "intervalo": 3, "veces": 5}, i) == "Cada 3 días, 5 veces"
    assert ar.describir_recurrencia({"frecuencia": "anual"}, i) == "Cada año, el 10 de noviembre"


def test_ics_de_ida_y_vuelta_de_las_nuevas_formas():
    tz = LIMA
    for r in ({"frecuencia": "diaria", "intervalo": 2, "veces": 4},
              {"frecuencia": "mensual", "modo": "posicion", "posicion": -1, "hasta": "2027-06-30"},
              {"frecuencia": "mensual", "modo": "dia"},
              {"frecuencia": "anual", "intervalo": 1}):
        i = lima(2026, 11, 27, 9)
        regla = ar._rrule(ar.limpiar_recurrencia(r), i.astimezone(tz), tz)
        vuelta, aviso = ar._rrule_a_recurrencia(regla, i.astimezone(tz), tz)
        assert not aviso and vuelta == ar.limpiar_recurrencia(r), (regla, vuelta)


# --- varios recordatorios (2026-11-09) -------------------------------------------------------


def test_recordatorios_limpios_y_heredados():
    assert ar.limpiar_recordatorios([60, "1440", 60, -5, "x", 0]) == [1440, 60, 0]
    assert ar.limpiar_recordatorios(None) is None
    assert ar.recordatorios_de(None, None) is None          # los del tipo
    assert ar.recordatorios_de(None, 0) == []               # el campo viejo: sin recordatorio
    assert ar.recordatorios_de(None, 30) == [30]
    assert ar.recordatorios_de([], 30) == []                # la lista manda


def test_momentos_y_el_que_toca():
    inicio = lima(2026, 11, 12, 10)
    momentos = ar.momentos_de_aviso(inicio, False, "pleno", [1440, 60, 0], LIMA)
    assert [m for m, _ in momentos] == [1440, 60, 0]
    # A las 9:10 vencieron el de un día y el de una hora sin avisarse: solo se manda el de una hora; ambos quedan avisados.
    toca, claves = ar.recordatorio_que_toca(momentos, inicio, set(), lima(2026, 11, 12, 9, 10))
    assert toca[0] == 60 and len(claves) == 2
    avisados = set(claves)
    assert ar.recordatorio_que_toca(momentos, inicio, avisados, lima(2026, 11, 12, 9, 30)) == (None, [])
    toca, claves = ar.recordatorio_que_toca(momentos, inicio, avisados, lima(2026, 11, 12, 10, 5))
    assert toca[0] == 0 and claves == [f"{inicio.isoformat()}|0"]
    # Empezó hace más de una hora: nada.
    assert ar.recordatorio_que_toca(momentos, inicio, set(), lima(2026, 11, 12, 11, 30)) == (None, [])
    # Del tipo: pleno, 2 h antes; todo el día, la víspera a las 18:00; propios en todo el día, desde las 08:00.
    assert ar.momentos_de_aviso(inicio, False, "pleno", None, LIMA) == [(120, lima(2026, 11, 12, 8))]
    assert ar.momentos_de_aviso(lima(2026, 11, 12), True, "otro", None, LIMA) == [(-1, lima(2026, 11, 11, 18))]
    assert ar.momentos_de_aviso(lima(2026, 11, 12), True, "otro", [1440], LIMA) == [(1440, lima(2026, 11, 11, 8))]
    assert ar.describir_recordatorio(10080) == "1 semana antes" and ar.describir_recordatorio(120) == "2 h antes"


# --- El evento como actividad de la Semana (2026-11-09) -----------------------------------------------------------

class _E:
    def __init__(self, inicio, fin=None, todo=False, recurrencia=None, tipo="semana_representacion", estado="confirmado"):
        self.id, self.titulo, self.tipo, self.estado, self.lugar = 7, "Visita a la UGEL", tipo, estado, "UGEL Huamanga"
        self.inicio, self.fin, self.todo_el_dia, self.recurrencia, self.version = inicio, fin, todo, recurrencia, 3


def test_ficha_actividad_con_horas_y_marca_de_semana():
    f = ar.ficha_actividad(_E(lima(2026, 11, 4, 8, 40), lima(2026, 11, 4, 10)), LIMA, ["Ana"])
    assert (f["fecha"], f["hora_inicio"], f["hora_fin"], f["dias"], f["serie"]) == ("2026-11-04", "08:40", "10:00", 1, False)
    assert f["tipo_nombre"] == "Semana de representación" and f["participantes"] == ["Ana"]
    # Todo el día del lunes al viernes: la marca de la semana (ocupa cinco días), no una actividad.
    marca = ar.ficha_actividad(_E(lima(2026, 11, 2), lima(2026, 11, 6), todo=True), LIMA)
    assert (marca["hora_inicio"], marca["dias"]) == ("", 5)


def test_momentos_de_actividad():
    actual = ar.ficha_actividad(_E(lima(2026, 11, 4, 8, 40), lima(2026, 11, 4, 10)), LIMA)
    # Solo cambia el día: las horas se conservan.
    assert ar.momentos_de_actividad(actual, {"fecha": "2026-11-05"}, LIMA) == (lima(2026, 11, 5, 8, 40), lima(2026, 11, 5, 10), False)
    # Sin hora de inicio: todo el día.
    assert ar.momentos_de_actividad(actual, {"hora_inicio": ""}, LIMA) == (lima(2026, 11, 4), None, True)
    # Sin hora de fin.
    assert ar.momentos_de_actividad(actual, {"hora_fin": None}, LIMA)[1] is None
    for malo in ({"hora_fin": "07:00"}, {"fecha": "4/11"}, {"hora_inicio": "8.40"}):
        try:
            ar.momentos_de_actividad(actual, malo, LIMA)
        except ValueError:
            continue
        raise AssertionError(malo)


def test_la_programacion_dice_de_que_tipo_es_cada_actividad_y_no_su_hora_de_fin():
    """2026-11-14: la imagen única de la programación del día lleva el tipo de cada actividad. Desde el 2026-12-02 no
    lleva la hora de fin (el titular no la quiere en lo que se comparte)."""
    from minka import programacion

    ocs = [{"id": 1, "titulo": "Reunión", "tipo": "despacho", "estado": "confirmado", "todo_el_dia": False,
            "inicio": "2026-11-13T16:00:00-05:00", "fin": "2026-11-13T17:00:00-05:00", "lugar": "Despacho"},
           {"id": 2, "titulo": "Semana", "tipo": "otro", "estado": "confirmado", "todo_el_dia": True,
            "inicio": "2026-11-13T00:00:00-05:00", "fin": "2026-11-14T00:00:00-05:00"}]
    a = programacion.actividades(ocs)
    assert [(x["hora"], x["tipo"]) for x in a] == [("Todo el día", "otro"), ("16:00", "despacho")]
    assert all("fin" not in x for x in a)
