"""El calendario de la gestión pública (2026-12-21): las fechas publicadas tal cual, las de la norma para cualquier año, las
estimadas dichas como tales y lo puesto a mano, que manda. Puras."""
from datetime import date, timedelta

import pytest

from minka import gestion_entidades_tabla as tabla
from minka import gestion_publica as gp
from minka import legislatura as leg

FERIADOS = ["2026-04-02", "2026-04-03", "2026-05-01", "2026-06-29", "2026-07-28", "2026-07-29", "2026-08-06", "2026-08-30", "2026-10-08", "2026-12-08", "2026-12-09",
            "2026-12-25", "2027-01-01", "2027-03-25", "2027-03-26", "2027-05-01", "2027-06-29", "2027-07-23", "2027-07-28", "2027-07-29", "2027-08-06", "2027-08-30",
            "2027-10-08", "2027-11-01", "2027-12-08", "2027-12-09", "2028-01-01"]
H = gp.Habiles(FERIADOS)


def dia(t: str) -> date:
    return date.fromisoformat(t)


def fecha(c: gp.Ciclo, clave: str) -> gp.Fecha:
    return next(f for f in c.fechas if f.clave == f"{c.clave}.{clave}")


def todos(desde="2026-06-15", hasta="2028-12-20", ajuste=None):
    d, h = dia(desde), dia(hasta)
    return gp.ciclos(d, h, FERIADOS, leg.periodos(d - timedelta(days=730), h + timedelta(days=730)), ajuste)


def test_el_presupuesto_2027_lleva_su_cronograma_publicado():
    c = gp.presupuesto(2027, H)
    assert (fecha(c, "ingresos").desde, fecha(c, "ingresos").hasta) == (dia("2026-02-09"), dia("2026-02-17"))
    assert fecha(c, "registro-gl").hasta == dia("2026-06-22") and fecha(c, "registro-gl").certeza == gp.OFICIAL
    assert fecha(c, "mmm-consejo").hasta == dia("2026-08-20")        # 2026: elecciones generales
    assert (fecha(c, "ley").hasta, fecha(c, "ley").certeza) == (dia("2026-12-02"), gp.OFICIAL)
    assert fecha(c, "pia").hasta == dia("2026-12-31")


def test_el_presupuesto_2028_empieza_en_febrero_de_2027_y_lo_dice_estimado():
    c = gp.presupuesto(2028, H)
    assert c.desde == dia("2027-02-01")                              # el participativo de cada región y municipalidad
    assert c.fases[0].desde == dia("2027-02-09") and c.fases[0].certeza == gp.ESTIMADA
    assert all(fecha(c, k).certeza == gp.ESTIMADA for k in ("ingresos", "sustentacion", "registro-gn-gr", "registro-gl"))
    assert all(H.es(fecha(c, k).hasta) for k in ("ingresos", "sustentacion", "registro-gn-gr", "registro-gl"))
    # Lo que fija la norma no es una estimación.
    assert (fecha(c, "proyecto").hasta, fecha(c, "proyecto").certeza) == (dia("2027-08-30"), gp.NORMA)
    assert fecha(c, "mmm-consejo").hasta == dia("2027-07-31")
    assert not any(f.clave.endswith(".ley") for f in c.fechas)       # aún no hay ley


def test_las_inversiones_siguen_el_anexo_6():
    c = gp.inversion(2028, H)
    assert fecha(c, "cartera-gl").hasta == dia("2027-02-26") and fecha(c, "aprobacion").hasta == dia("2027-03-08")
    assert fecha(gp.inversion(2027, H), "ley-gn").hasta == dia("2026-12-21")
    sig = gp.inversion(2029, H)
    assert fecha(sig, "indicadores").certeza == gp.ESTIMADA and fecha(sig, "indicadores").hasta == dia("2027-06-15")
    assert all(H.es(f.hasta) for f in sig.fechas if f.hasta.year == 2027)


def test_los_plazos_en_dias_habiles():
    a = gp.abastecimiento(2027, H)
    assert fecha(a, "identificacion").hasta == dia("2026-04-09") and fecha(a, "clasificacion").hasta == dia("2026-09-30")
    assert fecha(a, "pac").hasta == dia("2027-01-22") and fecha(a, "pac-publicado").hasta == dia("2027-01-29")
    assert fecha(gp.abastecimiento(2028, H), "identificacion").hasta == dia("2027-04-09")
    t = gp.transferencia(2026, H)
    assert [fecha(t, k).hasta for k in ("inicial", "final", "acta", "remision")] == [dia("2026-10-22"), dia("2027-01-06"), dia("2027-01-08"), dia("2027-01-12")]
    # La rendición no pasa del 15 de marzo: si cae en domingo, el hábil anterior (en 2026 fue el 13).
    assert fecha(gp.contabilidad(2025, H), "rendicion").hasta == dia("2026-03-13")
    assert fecha(gp.contabilidad(2026, H), "pago").hasta == dia("2027-02-01")
    assert fecha(gp.control(2027, H), "titulares").hasta == dia("2027-04-30")
    assert fecha(gp.planeamiento(2026, H), "seguimiento").hasta == dia("2027-01-11")


def test_todo_ciclo_cuadra_y_toda_fecha_dice_su_fuente():
    claves = set()
    for c in todos():
        assert c.sistema in gp.SISTEMAS
        for f in c.fases:
            assert f.desde <= f.hasta, (c.clave, f.clave)
        for a, b in zip(c.fases, c.fases[1:]):
            assert a.hasta < b.desde, (c.clave, a.clave, b.clave)       # las fases no se pisan
        for f in c.fechas:
            assert f.fuente in gp.FUENTES and f.certeza in (gp.OFICIAL, gp.NORMA, gp.ESTIMADA), f.clave
            assert f.desde is None or f.desde <= f.hasta
            assert set(f.alcance) <= set(gp.TODOS)
            assert gp._CLAVE.match(f.clave) and f.clave not in claves
            claves.add(f.clave)
    assert {c.sistema for c in todos()} == set(gp.SISTEMAS)
    assert all(m["fuente"] in gp.FUENTES for m in gp.MENSUALES)


def test_el_anio_legislativo_sale_de_la_legislatura():
    c = next(x for x in todos() if x.clave == "legislatura-2026-2027")
    assert [(f.nombre, f.desde.isoformat(), f.hasta.isoformat()) for f in c.fases] == [
        ("Primera legislatura", "2026-07-27", "2026-12-21"), ("Receso", "2026-12-22", "2027-02-28"),
        ("Segunda legislatura", "2027-03-01", "2027-06-15"), ("Receso", "2027-06-16", "2027-07-26")]


def test_lo_puesto_a_mano_manda_y_se_puede_ocultar():
    aj = gp.limpiar_ajuste({"fechas": {
        "presupuesto-2028.ingresos": {"desde": "2027-02-10", "hasta": "2027-02-19", "nota": "Comunicado del MEF"},
        "presupuesto-2028.apm": {"oculta": True}, "presupuesto-2028.metas": {"hasta": "ayer"}, "mala clave": {"hasta": "2027-01-01"}},
        "propias": {"propias-inversion.ab12": {"sistema": "inversion", "nombre": "  Taller   regional ", "hasta": "2027-03-02"},
                    "propias-otra.x": {"sistema": "otra", "nombre": "x", "hasta": "2027-03-02"}}, "en_calendario": "raro"})
    assert aj["en_calendario"] == "principales" and set(aj["fechas"]) == {"presupuesto-2028.ingresos", "presupuesto-2028.apm"}
    lista = todos(ajuste=aj)
    c = next(x for x in lista if x.clave == "presupuesto-2028")
    f = fecha(c, "ingresos")
    assert (f.desde, f.hasta, f.certeza, f.ajustada, f.nota) == (dia("2027-02-10"), dia("2027-02-19"), gp.PROPIA, True, "Comunicado del MEF")
    assert not any(x.clave.endswith(".apm") for x in c.fechas)
    assert next(x for x in lista if x.clave == "propias-inversion").fechas[0].nombre == "Taller regional"
    assert gp.limpiar_ajuste(aj) == aj                                # lo guardado se vuelve a leer igual
    with pytest.raises(ValueError):
        gp.limpiar_cambio({"desde": "2027-03-02", "hasta": "2027-03-01"})
    with pytest.raises(ValueError):
        gp.limpiar_propia({"sistema": "inversion", "nombre": " ", "hasta": "2027-03-01"})


def test_en_el_calendario_solo_lo_principal_y_sin_repetir_el_congreso():
    lista = todos()
    dic = gp.en_ventana(lista, dia("2026-12-21"), dia("2027-01-31"))
    assert [(x["fecha"], x["clave"]) for x in dic if x["ciclo"] not in tabla.ENTIDADES] == [
        ("2026-12-31", "presupuesto-2026.cierre"), ("2026-12-31", "presupuesto-2027.pia"), ("2027-01-01", "transferencia-2026.asumen"),
        ("2027-01-08", "inversion-2027-2029.pmie"), ("2027-01-08", "transferencia-2026.acta"), ("2027-01-22", "abastecimiento-2027.cmn"),
        ("2027-01-22", "abastecimiento-2027.pac")]
    assert len(gp.en_ventana(lista, dia("2026-12-21"), dia("2027-01-31"), solo_principales=False)) > len(dic)
    feb = [x for x in gp.en_ventana(lista, dia("2027-02-01"), dia("2027-02-28")) if x["clave"] == "presupuesto-2028.ingresos"]
    assert [(x["marca"], x["fecha"]) for x in feb] == [("empieza", "2027-02-09"), ("cierra", "2027-02-17")]
    assert not any(x["ciclo"].startswith("legislatura") for x in gp.en_ventana(lista, dia("2026-12-01"), dia("2027-07-31")))


def test_ninguna_ruta_avisa_a_nadie():
    """Edison: «sin mandar por Telegram por ahora». Ni el calendario ni su API tocan avisos, bandeja ni redacción."""
    from pathlib import Path
    raiz = Path(gp.__file__).parent
    for n in ("gestion_publica.py", "api_gestion_publica.py"):
        codigo = (raiz / n).read_text(encoding="utf-8").split('"""', 2)[2]
        for palabra in ("avisos.v1", "redaccion.v1", "BANDEJA", "minka_eventos", "elegram"):
            assert palabra not in codigo, (n, palabra)


def test_todo_nombre_corto_es_de_una_fecha_que_existe():
    lista = gp.ciclos(date(2026, 1, 1), date(2028, 12, 31))
    usadas = {f"{c.clave.partition('-')[0]}.{f.clave.partition('.')[2]}" for c in lista for f in c.fechas}
    assert set(gp.CORTOS) <= usadas
    marcas = {m["clave"]: m["corto"] for m in gp.en_ventana(lista, date(2026, 12, 1), date(2027, 11, 30))}
    assert marcas["presupuesto-2028.proyecto"] == "Proyecto de Presupuesto 2028"
    assert marcas["presupuesto-2027.pia"] == "PIA 2027"
    assert all(len(c) <= 30 for c in marcas.values()), [c for c in marcas.values() if len(c) > 30]


# --- los plazos de cada entidad ------------------------------------------------------------------------------------------
def plazo(clave, anio, lista=None):
    entidad = clave.partition(".")[0]
    c = next(x for x in (lista or gp.ciclos(date(2026, 1, 1), date(2031, 12, 31), FERIADOS)) if x.clave == entidad)
    return next((f for f in c.fechas if f.clave == f"{clave}-{anio}"), None)


def test_cada_ministerio_y_cada_organismo_tiene_sus_fechas():
    ministerios = {c for c, e in tabla.ENTIDADES.items() if e.grupo == "ministerios"}
    assert len(ministerios) == 19
    assert {p.entidad for p in tabla.PLAZOS} == set(tabla.ENTIDADES)
    assert {p.fuente for p in tabla.PLAZOS} == set(tabla.FUENTES)      # ni una fuente sin plazo ni un plazo sin fuente
    assert all(url.startswith("https://") for _, url in tabla.FUENTES.values())
    assert len({(p.entidad, p.clave) for p in tabla.PLAZOS}) == len(tabla.PLAZOS)
    assert all(p.regla or p.publicadas for p in tabla.PLAZOS)
    assert not any("{a" in f.nombre + f.corto for c in todos() for f in c.fechas)


def test_lo_publicado_es_oficial_y_el_anio_siguiente_se_estima():
    clases = plazo("minedu.clases-inicio", 2027)
    assert clases.certeza == gp.OFICIAL and clases.nombre == "Inicio de clases del año escolar 2027"
    despues = plazo("minedu.clases-inicio", 2028)
    assert despues.certeza == gp.ESTIMADA and despues.hasta.weekday() == clases.hasta.weekday() == 0      # las clases empiezan un lunes
    assert plazo("jne.emc-eleccion", 2027).hasta == dia("2027-07-04") and plazo("jne.emc-eleccion", 2028) is None      # de una sola vez


def test_los_plazos_de_la_norma_caen_en_dia_habil():
    assert plazo("municipalidades.predial", 2027).hasta == dia("2027-02-26")
    assert plazo("municipalidades.vaso-1", 2027).hasta == dia("2027-01-22")
    assert plazo("municipalidades.predial", 2027).certeza == gp.NORMA


def test_lo_que_toca_al_empezar_una_gestion_solo_sale_cada_cuatro_anios():
    assert [a for a in range(2026, 2032) if plazo("municipalidades.remuneracion", a)] == [2027, 2031]


def test_una_ventana_marca_solo_su_cierre_y_una_inscripcion_las_dos_puntas():
    lista = todos()
    marcas = {(x["clave"], x["marca"]) for x in gp.en_ventana(lista, dia("2027-01-01"), dia("2027-12-31"))}
    assert ("municipalidades.memoria-2027", "") in marcas and ("municipalidades.memoria-2027", "empieza") not in marcas
    assert {("minedu.beca18-postulacion-1-2027", "empieza"), ("minedu.beca18-postulacion-1-2027", "cierra")} <= marcas
    por_dia = {}
    for x in gp.en_ventana(lista, dia("2027-01-01"), dia("2027-12-31")):
        por_dia[x["fecha"]] = por_dia.get(x["fecha"], 0) + 1
    assert max(por_dia.values()) <= 8, sorted(por_dia.items(), key=lambda x: -x[1])[:3]      # la Agenda no se llena


def test_una_fecha_a_mano_entra_en_el_carril_de_su_entidad():
    aj = gp.limpiar_ajuste({"propias": {"propias-minedu.ab12": {"sistema": "minedu", "nombre": "Juegos escolares", "hasta": "2027-06-02"}}})
    c = next(x for x in todos(ajuste=aj) if x.clave == "minedu")
    assert any(f.nombre == "Juegos escolares" and f.certeza == gp.PROPIA for f in c.fechas)
    assert not any(x.clave.startswith("propias-") for x in todos(ajuste=aj))
