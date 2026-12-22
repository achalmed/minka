---
tipo: doc
titulo: "Plazos de la gestión pública: qué falta y dónde buscarlo"
estado: activo
genero: referencia
---

# Plazos de la gestión pública: qué falta y dónde buscarlo

Los plazos de cada entidad están en `minka/gestion_entidades_tabla.py`, cada uno con su norma y su enlace. Aquí va lo que se
buscó y no tenía una fecha oficial al 21 de diciembre de 2026, para no volver a buscarlo a ciegas. Que no se hallara no prueba
que no exista: varios portales rechazaron la consulta.

## Cómo se pone al día

1. **Al publicarse un cronograma**, se añade su año en `publicadas` y su norma en `FUENTES`. El año siguiente se estima solo.
2. **Si la norma fija el día todos los años**, va una `regla` (`el`, `entre`, `ultimo_habil`, `habiles_desde`, `cada4`).
3. **Si es solo del despacho o urge**, se corrige o se añade desde la pantalla, sin tocar código.
4. Se corren las pruebas de `tests/test_gestion_publica.py`: exigen una fuente por plazo y que la Agenda no se llene.

## Cuándo revisar

| cuándo | qué se publica | quién |
|---|---|---|
| fines de diciembre | valor de la UIT, renta anual, retribuciones por agua, plan de turismo, prórroga de la emergencia por lluvias | MEF, Sunat, Midagri, Mincetur, PCM |
| enero | Programa de Incentivos (procedimientos y metas), valores de vehículos, Compromisos de Desempeño, año escolar por región | MEF, Minedu, direcciones regionales |
| febrero | contrato docente, índices del FONCOMUN y del FONCOR, cronograma del presupuesto siguiente | Minedu, MEF |
| marzo | FIDT, Techo Propio, Sello Municipal, RENAMU, SERUMS | MEF, MVCS, Midis, INEI, Minsa |
| mayo | estímulos a la cultura, plan de heladas y friaje | Mincul, PCM |

## Lo que no tenía fecha oficial

### Educación, salud y programas sociales

- Matrícula 2027 fuera de Lima Metropolitana: la fija cada dirección regional o UGEL.
- Nombramiento docente: inscripción y prueba nacional (lo convoca la RVM 195-2026-MINEDU).
- Evaluación de estudiantes (ENLA) y Censo Educativo de 2027.
- SIS, Susalud, INS y EsSalud: ningún plazo anual para regiones o municipalidades.
- Convenios de gestión en salud y campaña de influenza de 2027.
- FED: metas y verificación de la edición siguiente.
- Juntos y Foncodes: calendario de 2027. Sisfoh: se actualiza todo el año.
- Demuna e instancias de concertación contra la violencia: ningún plazo anual.

### Economía y transferencias

- Programa de Incentivos 2027: decreto y metas; se estima con los de 2026.
- Días de abono del FONCOMUN, el FONCOR, el canon y las regalías: la norma solo fija que son mensuales o por cuotas.
- Reglas fiscales regionales y locales (DL 1275): falta comprobar la vigencia de su informe multianual.
- Cronograma mensual de Sunat para 2027.

### Sectores productivos

- Senasa, Serfor, INIA, Agro Rural, Sierra Azul, ITP, Sanipes, Senace, Sernanp, Senamhi, Cofopri, OTASS, ANIN, Fondes y Provías Descentralizado: ningún plazo anual hallado.
- Anchoveta del norte y centro: depende del informe del Imarpe.
- Ley de pequeña minería: aprobada por el Senado, sin promulgar.
- Ferias de PromPerú.

### Poderes y organismos autónomos

- Vacaciones fiscales y receso del Tribunal Constitucional en 2027.
- Plan Nacional de Control 2027.
- Reportes de Inflación y Memoria del BCRP.
- Censos y calendario de difusión del INEI después de febrero de 2027.
- Memorias de Osiptel, Osinergmin, Ositrán y Sunass.
- Calendario académico y elección de autoridades en las universidades públicas: los fija cada una.

### Regiones y municipalidades

- Planes de desarrollo concertado (PDRC y PDLC), TUPA y Procompite: sus normas fijan duraciones, no un día del año.
- Memoria del gobernador al consejo regional: la Ley 27867 no pone fecha.
- Declaración de intereses de quienes asumen el 1 de enero de 2027: quince días hábiles, sin la fecha oficial de inicio.
- RENAMU, ENAGERD y Sello Municipal de 2027: se estiman con los de 2026.
- Días no laborables de 2027: si se declara alguno, corren los plazos en días hábiles.

### Presidencia del Consejo, orden interno y toda entidad

- Día de pago de la escolaridad y los aguinaldos: la ley fija el mes; el día sale en el cronograma de pagos del MEF.
- GORE Ejecutivo, Muni Ejecutivo, Consejo de Estado Regional e Índice de Capacidad Preventiva de 2027.
- Admisión a la Policía, llamamientos del Ejército y la Marina, Migraciones, INPE y Sunarp en 2027.
- Tránsito al régimen del servicio civil y concurso de gerentes públicos.
- Reportes de las procuradurías: el reglamento deja su plazo a la Procuraduría General del Estado.
