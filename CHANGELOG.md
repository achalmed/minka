---
tipo: changelog
estado: activo
---
# CHANGELOG — minka

## [Unreleased]

- **«Agendar» y «Nueva tarea» reúnen todas las formas de crear** (2026-12-31, Edison): importar un `.ics`, usar una plantilla e
  importar de Super Productivity pasan de «⋮» a «¿Cómo quiere empezar?». Sin esa pieza en el anfitrión, siguen en «⋮».
- **Agendar con ayuda de la IA: el periodo entero, el documento al lado y todo corregible** (2026-12-31, Edison: «solo reconoció
  el día 25, pero el documento dice hasta el 29; no me dio opción de subir su documento ni de corregir como en Mesa de
  Partes»). El último día de un periodo sin horas se descartaba al leer el pegado (`agenda_reglas.momentos_de_pegado`); volver a
  pegar el mismo documento propone alargar lo que quedó en un día. «Revisar antes de agendar» muestra el PDF junto a las
  actividades, cada una con su formulario completo, y registra el documento en la Mesa de Partes al agendar
  (`recibidos.analizar` y `recibidos.registrar` del anfitrión; sin ellos, el documento no se ofrece). Un segundo intento no
  repite lo ya hecho, y registrar el documento no propone otra vez el mismo evento (`agenda_detectada.retirar_eco`). Un documento
  solo se da por ya recibido si su número es el mismo, no el más parecido (`mismo_documento`). Sin cambio de esquema.
  `tests/test_pegado_actualiza.py`, `web/pruebas/pegadoAgenda.test.ts`.

- **«Mis tareas de hoy» y «Agenda de hoy» usan la tarjeta lateral común** de Tiqsi (2026-12-24).

- **Plantillas de los formatos de la casa** (2026-12-22, Edison; etapa S6 de `qillqa/docs/plataforma/propuesta-std.md`,
  P1): «Evento en una sala del Congreso», «Conferencia de prensa» y «Atención protocolar en el aeropuerto». Cada una
  cuenta hacia atrás desde el día del acto y lista los datos que pide el formato del portal del Congreso (uso de salas
  para eventos, sala de conferencia de prensa, atenciones protocolares), para tenerlos antes de llenarlo; el formato
  se sigue presentando en el suyo. Prueba `test_plantillas_de_los_formatos_de_la_casa`.
- **Plantillas de pedidos administrativos y de ingreso y salida de personal** (2026-12-22, Edison; etapa S5 de
  `qillqa/docs/plataforma/propuesta-std.md` §9.3 y §9.4). «Crear desde una plantilla» suma cuatro: pedido
  administrativo (orden de trabajo o requerimiento de logística, con su número y la revisión a la semana), pedido de
  accesos, ingreso de personal y salida de personal (del requerimiento de cese a confirmar que no queda ningún acceso
  activo, con el usuario de Qillqa desactivado el último día). Solo `tareas_reglas.py`; la web las lista sola.

- **Las hojas vinculadas** (2026-12-22, Edison: «que estas hojas estén vinculadas al oficio de Gestión documental y a las normas»): en la ficha de una actividad y de una tarea; en la actividad, «Enviar con la tarjeta» manda su PDF de celular al grupo.

- **La Agenda en el teléfono, con todo lo que cabe y campo por campo** (2026-12-21, noche, Edison: «lo mismo debe suceder con el
  calendario»).
  - `/api/agenda/telefono` entrega además el tipo con su color, la modalidad, el enlace, los avisos, quiénes van y lo por confirmar
    puesto en el calendario, como provisional.
  - Recibe `antes`, lo que el teléfono tenía: aplica lo que nadie cambió en Qillqa y dice en `choques` dónde ganó Qillqa
    (`decidir`, pura). Las horas van juntas.
  - Los avisos se cambian desde el teléfono.
  - Cambiar una fecha de una serie la separa en su propia actividad, o la cambia en la ocurrencia si es solo el título o las notas.
  - Borrar lo por confirmar lo descarta.
  - Sin `antes`, una app anterior sigue como antes.

- **La Agenda en el calendario del teléfono, en los dos sentidos** (2026-12-21, Edison: «que sincronice… igual los calendarios, de
  forma automática»). `/api/agenda/telefono` (`api_agenda_telefono.py`) entrega a la app de Android lo que la cuenta ve en la Agenda,
  desplegado por fecha y con su versión, y recibe lo que se hizo en el teléfono: crear (nace reservado, tipo «otro»), cambiar una
  actividad suelta (409 si ya cambió en Qillqa o si es fecha de una serie: gana Qillqa) y borrar, que cancela (de una serie, solo esa
  fecha). Lo abre solo el token de alcance «agenda» que Qillqa emite a la app. Decisión en `qillqa/docs/decisiones.md`
  §Contactos y calendario del teléfono.

- **La imagen de la agenda sale completa, con el número de oficio, y se descarga en PDF** (2026-12-21, Edison, al compartir
  la semana en el grupo: «sale incompleto, hay letras ocultándose… quiero que salga con número de oficio… dame la opción de
  descargar en PDF»). Cada bloque medía lo que su duración y su texto se cortaba con «…»; ahora cede la rejilla: las horas con
  mucho que decir crecen (`calendarioMedidas.escalaElastica`), los días con reuniones a la misma hora se ensanchan y los vacíos
  se angostan. El título, el lugar y los feriados salen enteros en el día, los tres días, la semana y el mes, que ya no
  resume con «+n más». Bajo el lugar va el número de los documentos vinculados («Oficios N° 0280 y 0281»); si no hay uno
  propio, el del recibido; los borradores no salen (`oficiosDeEvento.ts`). «Descargar en PDF», en el menú «⋮», da la misma
  imagen en una sola página, sin dependencias (`pdfDeImagen.ts`).
- **Gestión pública, por entidad** (2026-12-21, Edison: «fechas de cada ministerio, de cada organización autónoma, de
  municipios, de gobiernos regionales… necesitamos todo completo»). El selector «Por sistema / Por entidad» cambia los ciclos
  por un carril para cada uno de los diecinueve ministerios, los poderes del Estado y organismos autónomos, los gobiernos
  regionales, las municipalidades y lo que obliga a toda entidad. Al tocar uno se abren sus fechas por proceso (año escolar,
  Programa de Incentivos, Sello Municipal, predial…), con su norma y su enlace. El filtro de la lista también elige una entidad
  y «Añadir fecha» la pone en su carril. Lo que se repite se calcula solo para cada año y dice si es estimado. En la Agenda, un
  plazo del tipo «durante el primer trimestre» marca solo su cierre (`gestion_entidades.py`, `gestion_entidades_tabla.py`). Lo
  que no tenía fecha oficial está en `docs/gestion-publica-fuentes.md`.
- **Gestión pública: los ciclos del Estado, con sus fases y sus fechas** (2026-12-21, Edison: «hay fechas importantes como la
  de proyecto de presupuesto anual, tiene sus periodos, fechas y fases; igual el ciclo de inversión de Invierte.pe… que sea
  muy elegante su visualización, sin mandar por Telegram»). Una pantalla nueva en Tareas y Agenda (`/gestion-publica`): lo
  próximo, una línea de doce meses con un carril por ciclo y la lista de lo que vence, por nivel de gobierno y por sistema.
  Al tocar un ciclo se abre su recorrido, con el responsable, la norma y su enlace; desde ahí se crea la tarea. Trae siete
  sistemas: presupuesto, inversiones, abastecimiento (SIGA), tesorería y contabilidad (SIAF), planeamiento, control y Congreso.
  Las fechas se calculan solas para cualquier año y cada una dice si está publicada, si es el plazo de la norma o si es
  estimada. Se corrigen, ocultan o añaden a mano. Las principales salen tenues en el calendario y en «Hoy» («⋮», «Qué se ve
  en la Agenda»); no van en la imagen para compartir ni avisan a nadie (`gestion_publica.py`, `api_gestion_publica.py`,
  `GestionPublica.tsx`, `LineaCiclos.tsx`, `FichaCiclo.tsx`).
- **La agenda conoce la legislatura y el receso** (2026-12-21, Edison: «tenemos que tener en cuenta los periodos de
  legislatura… las comisiones ya no van a estar hasta marzo… configurar incluso manualmente y que esté configurado
  automáticamente»). Las fechas salen solas del Reglamento del Congreso (art. 44: 27 de julio a 15 de diciembre y 1 de
  marzo a 15 de junio) para cualquier año, con la ampliación publicada (al 21 de diciembre de 2026, solo para el Pleno).
  Fuera de ellas, las series del Pleno y de las comisiones ordinarias se omiten como en la Semana de representación: nada
  se borra, se ven aparte, una fecha se reactiva con «Sí hay sesión» y vuelven solas en marzo. No se tocan la Comisión
  Permanente, las comisiones investigadoras (Reglamento de la Cámara de Diputados, art. 162) ni las sesiones sueltas.
  «Legislatura y receso», en el menú «⋮» de la Agenda, enseña los periodos, los corrige a mano y vuelve a los oficiales; el
  calendario marca los días en que empieza y termina cada uno (`legislatura.py`, `GET` y `PUT /api/agenda/legislatura`,
  `PUT` y `DELETE /legislatura/{clave}`, `DialogoLegislatura.tsx`).
- **Una sesión omitida ya no se recuerda** (2026-12-21). El calendario, el ICS y la programación del día la quitaban, pero
  su recordatorio salía igual a la campana y al chat, también en la Semana de representación. Las cuatro lecturas usan
  ahora la misma regla (`api_agenda.reglas_ordinarias`). Y un documento que anuncia la sesión de una fecha omitida la
  reactiva (`sesion_anunciada`).

- **Lo reservado se ve de un vistazo** (2026-12-16, Edison: «un indicativo sutil en las tarjetas del calendario o la
  agenda… para que no se nos pase»). Un candado pequeño en tinta tenue junto al título de cada actividad reservada, en el
  mes, la semana, el día, la lista, «Hoy» y «Por confirmar»; el globo y la etiqueta accesible dicen «reservada».

- **Dentro de la Semana de representación, lo externo es de la Semana; lo detectado dice con quién** (2026-12-16, Edison
  y el diputado, por la visita del OF-0272, que salió al tema Agenda como «Visita de trabajo (OF-0272)», «Reunión o
  evento externo», con la frase del oficio y «Revíselo y confírmelo o bórrelo»: «no poner mensajes como estos donde no
  se dice nada de con quién es la reunión ni de qué se tratará»). Lo que un oficio o un recibido anuncia para un día de
  la Semana (sus periodos en «semanas.v1» o la actividad de todo el día que la marca en la Agenda; el sábado no) nace
  «Semana de representación» en vez de externo (`agenda_detectada.semana_de`, `tipo_en_su_fecha`), y va al tema de la
  Semana. Su título dice con quién: la institución destinataria, o la entidad que nombra el cargo del destinatario si el
  campo está vacío («Visita de trabajo: Instituto … «San Miguel» (OF-0272)»), que también es su lugar; las dos
  invitaciones a una misma reunión se siguen uniendo (`nombre_base`). El aviso del grupo y la imagen de la tarjeta ya no
  llevan la frase del oficio ni «Revíselo…», que son del trabajo interno (`descripcion_publica` en las `notas` de
  «agenda.v1».evento). En «Nuevo evento», el tipo nace «Semana de representación» si la fecha elegida cae en la Semana
  (y «Reunión en el despacho» si no), hasta que alguien lo elige a mano (`GET /api/agenda/semana?fecha=`). El asunto del
  documento se comparte como «Tema: …», completo, en el aviso y en la imagen.

- **«No confirmó, vamos igual»** (2026-12-16, Edison, por la reunión con SEDA y la SUNASS: «no confirmó pero vamos a
  ir»). Un cuarto estado en la respuesta de cada invitado, sin medio ni día: lo decide el despacho sin su respuesta. Cuenta
  como resuelto para que la actividad por confirmar se confirme sola (`respuestas.resumen`.decidido), nunca como «todos
  confirmaron»; la línea de la tarjeta dice «2 sin confirmar, vamos igual».

- **Sin invitados por confirmar, la actividad se confirma sola** (2026-12-16, Edison, por la visita del OF-0272: «es solo
  un invitado, no quedan invitados por confirmar: ya debió marcar confirmar automáticamente»). Cuando la respuesta de un
  invitado, puesta a mano o leída del recibido, completa la de todos con «Confirmó», la actividad por confirmar pasa al
  calendario y se anuncia, como con el botón «Confirmar» (`respuestas.confirmar_si_todos`). Con uno que pide reprogramar,
  no asistirá o no respondió, sigue esperando; lo descartado no vuelve solo.

- **La Agenda, solo el calendario; la columna de al lado se recoge entera; «Hoy» abre la tarjeta** (2026-12-16, Edison,
  sobre la semana: «el uno no está aplicando para la dos», «visualizar en modo Zen, solo ver el calendario», «cuando hago
  clic no me abre la tarjeta, me abre el formulario» y «dice 49 pero no veo 49»). La flecha de «Por confirmar» recoge
  la columna entera (el día de hoy en tinta incluido) y el calendario toma todo el ancho; sin lista debajo, la flecha va
  en la tarjeta de hoy, y la columna vuelve con la flecha de la línea del zoom. «Solo el calendario» (el botón junto al
  zoom) abre la rejilla en una ventana flotante, el vistazo de Zen del tema, sobre la página atenuada, con las fechas,
  las vistas y el zoom en su barra; se cierra con la X, con Esc o con un clic fuera, y una tarjeta abierta desde ella va
  encima. Las horas llenan el alto de la ventana (`llenar` de `Calendario.tsx`). Una actividad de «Hoy», en Tareas y en la tarjeta en tinta de
  la Agenda aunque se mire otra semana, abre su tarjeta rápida y no el formulario. Las cifras de «A mano · Automáticas ·
  Todas» cuentan lo que muestra la lista: en Mis tareas, las de su pestaña (antes sumaban las hechas de esos días a las
  pendientes). La vista «Todas» se llama «Todas las tareas»: las actividades están en «Agenda» (`Agenda.tsx`,
  `Tareas.tsx`, `PorConfirmar.tsx`, `modulo.ts`).

- **Reemplazar una reunión por otra, desde su ficha** (2026-12-15: el foro con trabajadores municipales del sábado 19
  pasó a ser una reunión magisterial y los oficios siguieron hablando del foro). «Reemplazar por otra reunión» vuelve la
  ficha el formulario de la reunión nueva (tema, convocados, hora, lugar) con el motivo y si se avisa: nace el evento
  nuevo, el de ahora queda cancelado, los dos se citan («Reemplaza a…», «Reemplazado por…») y los documentos y
  recibidos pasan al nuevo. «Documentos de…» los pone al día uno por uno según su trámite: el borrador se reescribe
  (fecha, hora o tema, con vista previa) o, si era de otro asunto, se desvincula y se archiva; el numerado sin entregar
  se corrige en él mismo y se vuelve a firmar; lo ya entregado se precisa o se deja sin efecto con un borrador de
  oficio vinculado. La ficha avisa siempre si un documento vinculado habla de otra fecha o de otro tema. Con «Avisar»
  apagado, o reservada, nada sale al chat ni a Telegram (`reemplazo.py`, `acciones.reemplazar_evento`,
  `POST /eventos/{id}/reemplazar`, `GET /eventos/{id}/documentos`, `POST /eventos/{id}/desvincular`,
  `DocumentosAlDia.tsx`, `reemplazo.ts`). `agenda_detectada.detectar` guarda además el texto tal cual de la fecha, la
  hora y el nombre de la actividad.
- **Las tareas de un documento se leen en partes** (2026-12-15, Edison, sobre «Pendientes» y el trámite: «cómo podemos
  mejorar estos también»). Una tarea que nombra un documento («Subir el cargo de recepción de Oficio N°0087-… · Solicitud…»)
  ya no va de corrido: dice qué hacer, el número en azul («Oficio 0087»), a quién va (la institución, pedida solo para las
  filas a la vista) y el asunto entero, sin «…». El vínculo con el mismo documento ya no se repite debajo, ni asoma crudo
  como «doc:297». En «Todas», cada grupo por plazo pone primero lo propio y después el trámite por paso, con su rótulo,
  sus primeros cinco y «Ver las N»; dentro de un paso la fila empieza por el número y no repite «#trámite»
  (`tituloDocumento.ts`, `FilaTarea.tsx`, `Tareas.tsx`).

- **La agenda del celular, en tarjetas y con la hora que avanza** (2026-12-15, Edison: «que los eventos sean tarjetas
  elegantes, con su indicador de hora; hoy, una línea que va avanzando con el tiempo»). Cada actividad es una tarjeta
  blanca sobre el fondo de la lista: la hora grande en el tono de su tipo y su fin debajo, en una columna fija, y a la
  derecha el título entero y el lugar. Hoy, una línea roja con la hora se pone entre lo que ya empezó y lo que viene y
  avanza cada minuto; lo que está en curso lleva «En curso · quedan 25 min» y su barra de avance, y lo que ya pasó se
  aquieta (`lineaAhora.ts`, `Calendario.tsx`). Igual en «Agenda de hoy» de Tareas → Hoy, que además ya no deja lo que
  cruza horario por delante: va lo de todo el día y después por la hora (`PanelHoy.tsx`). En la tarjeta de la actividad, cada documento vinculado ya no dice «Para»
  ni «De» (ocupaban sitio) y su número va en azul.

- **La respuesta de cada invitado** (2026-12-15, Edison, por la reunión con la DRAA, Agro Rural, el INIA y Sierra Azul:
  «solo INIA ha confirmado; confirmar por invitado, no en general»). Cada oficio del despacho vinculado a una actividad es un
  invitado, con su respuesta en su fila en lugar de «Enviado»: **Confirmó**, **Pide reprogramar** o **No asistirá**, con
  el medio (documento, WhatsApp, llamada, correo, en persona), el día y una nota. Se anota a mano desde la tarjeta
  («Respuesta» / «Cambiar») o la pone sola el recibido que contesta el oficio (por su tipo de respuesta: confirma,
  autoriza o niega). Lo que anotó una persona no lo pisa un documento. Arriba, «2 de 4 confirmaron · 1 no asistirá»; la
  confirmación general, cuando todos confirman. Con varios invitados, la respuesta de uno ya no confirma, cancela ni
  mueve la actividad entera; con uno solo, sigue como antes. Se guarda en el vínculo (`minka_vinculos.datos`), sin
  migración (`minka/respuestas.py`, `PUT /api/agenda/eventos/{id}/respuesta`, «agenda.v1».respuesta_de_invitado,
  `agenda_cambios.py`, `RespuestaInvitado.tsx`).

- **La tarjeta de una actividad, sin párrafos** (2026-12-15, Edison, desde el celular: «abrumador… no quiero textos en
  modo párrafos»). El mismo asunto salía hasta cuatro veces. Cada documento vinculado es una fila: «Oficio 0287», en qué
  va, **para quién es o de quién viene** (institución u organización, y la persona) y su asunto completo, sin «…»; el visor lleva una sola línea de pestañas con el nombre corto y el punto del estado; el
  detalle escrito se recoge con «Ver más», y de lo detectado queda el documento, con su frase al pedirla. Rige también en las tareas y en el visor del formulario. Lo guardado no cambia
  (`web/src/componentes/tareas/textoBreve.ts`, `fichaVinculo.ts`, `TarjetaRapida.tsx`, `VisorVinculos.tsx`).

- **La tarjeta de una actividad dice si está reservada, y deja publicarla ahí mismo** (2026-12-15, Edison, sobre una
  reunión que confirmó y no llegó al grupo: «¿cómo sé que está marcada como reservada?»). Confirmar no publica, y la
  pantalla no lo decía. Ahora la tarjeta trae el interruptor «Reservada», que publica (preguntando antes) o vuelve a
  reservar; y al confirmar algo reservado, desde la tarjeta, la lista «Por confirmar», el menú «Estado», el formulario o
  un documento, se pregunta si publicarlo: cerrar la pregunta lo deja confirmado y reservado. La línea «en el grupo» dice
  además en qué tema está el aviso, porque el de la solicitud no es el de la actividad confirmada
  (`web/src/componentes/tareas/reserva.ts`, `InterruptorReserva.tsx`).
- **En el celular, los documentos vinculados ya no se enciman** (2026-12-15): en la tarjeta de la actividad, un nombre de
  varias líneas se salía de su pastilla (`web/src/componentes/tareas/TarjetaRapida.tsx`).

- **La etiqueta «Por confirmar» de la lista ya no se ve desordenada** (2026-12-14, Edison: «alinear verticalmente, se
  ve desordenado»): en la lista de la agenda del celular iba pegada al final del título y, como los títulos miden
  distinto, cada etiqueta caía a una altura. Ahora va en columna fija arriba a la derecha, todas a la misma altura
  (`web/src/componentes/tareas/Calendario.tsx`).

- **Un interruptor para que el equipo vea lo reservado sin publicarlo** (2026-12-14, Edison: «la secretaria no puede
  visualizar las tarjetas en el calendario… ese filtro de visibilidad debo poder activar y desactivar manualmente»). Lo
  que uno crea en la agenda nace reservado y solo lo ve su autor; publicarlo lo anuncia a Telegram. Faltaba un punto
  medio: mostrar los borradores a todo el equipo SIN publicarlos ni confirmarlos. En el menú de la Agenda, «Mostrar las
  reservadas al equipo» prende, para todo el despacho, que las reservadas se vean en el calendario y en «Por confirmar»;
  no toca `privado`, así que nada sale a Telegram y nada se confirma. Se apaga igual de fácil. El ajuste vive en el
  servidor (`agenda_reservadas_visibles`); `visibles_para(todas=True)` lo aplica a la lectura, y `GET/PUT
  /api/agenda/reservadas-visibles` lo gobiernan. El ítem solo aparece cuando la API ya conoce la función (detección por
  `opciones.reservadas_visibles`), para no dejar un botón que falle antes del reinicio.

- **Tareas y Agenda, con su composición propia** (2026-12-13, el lenguaje del Inicio de Qillqa). En Mis tareas, la franja
  lleva el título, cuántas hay pendientes y vencidas y «Nueva tarea»; los pendientes van en una pieza en tinta que los
  reparte por plazo (cada fila filtra la lista) y prioritarias y hechas, en teselas. En la Agenda, el día de hoy va en
  tinta al costado, con lo que queda por confirmar debajo. El tablero, la matriz, el calendario y la ficha de la tarea
  toman las superficies nuevas.

- **La tarjeta de una actividad se desliza en una ventana baja** (2026-12-13, Edison, en un cuarto de la vista dividida:
  «no puedo scrolear aquí»): la tarjeta ya no pasa del alto de su ventana; sus datos y el documento que se lee al lado
  se deslizan cada uno por su cuenta (`web/src/componentes/tareas/TarjetaRapida.tsx`).
- **La tarjeta del calendario cuenta lo que se elija** (2026-12-13, Edison: «las tarjetas pueden tener varios tipos de
  presentación de información… cuántos documentos faltan enviar o firmar de un evento»). En la barra de la Agenda,
  «Tarjetas» elige qué dice la línea tenue de cada actividad en día, 3 días y semana: el lugar (lo de siempre), los
  documentos (un punto por cada uno en su tono y la cuenta: «1 por firmar · 2 por enviar»), lo que falta (confirmar,
  lugar, enlace, documentos, responsable), las personas o la nota. Se recuerda en el equipo. Con «Documentos» o «Lo que
  falta» puestos, la Agenda relee sola cada minuto y al volver a ella. En la tarjeta de la actividad, cada documento
  lleva un botón que lo abre al lado, en su módulo, para seguir su trámite (`web/src/componentes/tareas/tarjetaModo.ts`).
- **Cada documento vinculado dice en qué va** (2026-12-13, Edison: «agregar el estado de cada documento: firmado,
  enviado…, de manera elegante y sutil»). En la tarjeta de una actividad o de una tarea, cada oficio o recibido
  vinculado lleva al borde derecho un punto y una palabra en su tono (Borrador, En revisión, Por firmar, Firmado,
  Enviado, Recibido, Completo, Observado); al pasar el puntero dice lo que falta. También sale junto al nombre del
  documento que se lee al lado. Lo dice el dueño de cada cosa (`situaciones_de` de `minka/tareas.py`).
- **La actividad y la tarea muestran lo que tienen vinculado** (2026-12-13): en la vista dividida, al abrir una
  actividad o una tarea (su tarjeta o su formulario), el documento, el recibido o el contacto vinculados se ven en el
  panel de su módulo (`mostrarRelacionados` de `web/src/componentes/tareas/calendario.ts`).
- **Las tareas se leen por su plazo y el tablero responde al gesto** (2026-12-13). «Mis tareas» y «Todas» agrupan en
  Vencidas, Hoy, Próximos 7 días, Después y Sin fecha, cada grupo con su cuenta y plegable (lo plegado se recuerda en
  el equipo); el plazo se lee como en la Mesa de Partes («vence mañana», «venció hace 4 días»), con color solo en lo
  vencido y lo próximo (`plazoTarea.ts`, función pura con pruebas). Bajo la barra, una línea de contexto: pendientes,
  vencidas y para hoy. En el Tablero y la Matriz la tarjeta viaja inclinada, deja su hueco, los destinos se marcan y
  al soltar el aviso ofrece «Deshacer»; marcar hecha dibuja la marca, tacha el título y también se deshace. En la
  semana de la Agenda, hoy lleva su número en un círculo, la línea de la hora avanza sola, una actividad suspendida,
  cancelada o realizada lo dice sin abrirla y la leyenda solo nombra los tipos que hay a la vista.

- **El calendario da el espacio a lo agendado** (2026-12-13, Edison: «que las filas y columnas sin agenda sean más
  cortas»). En semana, tres días y día, una hora en la que nadie tiene nada mide la mitad (24 px) y un día sin
  actividades ni tareas pesa menos de la mitad del ancho; lo que ceden lo ganan las tarjetas. Arrastrar una tarjeta
  sigue cayendo en la hora y el día que se ven bajo el puntero.
- **Zoom del calendario** (2026-12-13, Edison: «opción de zoom solo para calendario, así reducimos el tamaño de letra y
  elementos»). En la barra de la Agenda, achicar y agrandar (50 % a 125 %; un toque en el número vuelve al 100 %): cambia
  letra, tarjetas y horas de mes, semana, tres días y día, sin tocar el resto de la pantalla. Se recuerda por separado
  en lo angosto (un panel de la vista dividida, donde nace al 80 %) y en la ventana entera.
- **La semana muestra cada tarjeta con todo su texto** (2026-12-13, Edison, con la Agenda en un cuarto de la vista
  dividida: «si no muestra todo no sirve de nada, y toma tiempo estar abriendo cada tarjeta»). En semana, tres días y
  día, la hora crece hasta que el bloque más apretado enseña título, hora y lugar completos (de 48 a 168 px por hora,
  según el ancho de la columna; `altoHoraLeible` y `lineasDeTexto` de `web/src/componentes/tareas/calendario.ts`), y el
  calendario abre desplazado a la primera actividad. Un carril de menos de 60 px no estira la semana. En «Más» queda
  «Semana compacta (tarjetas bajas)» para volver a la hora de 48 px; se recuerda en el aparato.
- **«Deshacer» desde el aviso** (2026-12-13): al cambiar una tarea desde su tarjeta, al cambiar el estado de una
  actividad (salvo una fecha de una serie) y al mover una actividad arrastrándola, el aviso de abajo trae «Deshacer»,
  que la devuelve a como estaba.
- **Por confirmar: el botón de ocultar es el común de Tiqsi** (2026-12-13), el mismo de todos los módulos
  (`web/src/componentes/tareas/PorConfirmar.tsx`).

- **Notas adhesivas en la actividad** (2026-12-13). La ventana de una actividad de la Agenda muestra los apuntes pegados
  a ella, de cada quien o compartidos, fuera de la descripción. Es la pieza común de Tiqsi (`@qillqa/tiqsi/adhesivas`)
  y las guarda el anfitrión (`DialogoEvento.tsx`). La tarea no las lleva: ya tiene sus comentarios.

- **La respuesta que concede una reunión la confirma, no propone otra** (2026-12-11, Edison: «no es solicitud, es reunión
  confirmada a nuestro documento»). Cuando el recibido contesta un documento del despacho (`responde_a`: «doc:N»), la
  Agenda reconoce la actividad que ese documento dejó por confirmar por su vínculo, aunque el título no se parezca y
  aunque esté reservada (`agenda_cambios.coincidencias`, `candidatas`). Si además la concede (`confirma`), la pasa a
  confirmada con la nota «Confirmada por la entidad con…» y sale un solo aviso, el de la actividad confirmada. Una
  reservada se confirma y sigue reservada: no se anuncia hasta publicarla. Se deshace con «Estado → por confirmar».
  Lo detectado en un documento que nombra la Semana de representación nace con ese tipo (`agenda_detectada.tipo_de`).
- **La tarea de firma sigue a quien se le encargó firmar** (2026-12-11): si el oficio aprobado cambia de manos, su tarea
  automática «Firmar y subir el firmado de…» abierta pasa a esa persona (`tareas_automaticas._tramites`). Antes se
  quedaba con quien la tuvo al crearse. Se sigue cerrando sola cuando se sube el firmado.
- **«Por confirmar» se oculta y se filtra por si está en el calendario** (2026-12-11, Edison: «opción para ocultar esto y
  un filtro para mostrar solo las que están en el calendario y solo las que no»). Junto al calendario, la flecha del
  encabezado recoge la lista y el calendario toma todo el ancho; queda la línea «N por confirmar», que la devuelve (se
  recuerda). En «Filtrar», **En el calendario**: solo las que están o solo las que no; rige también lo tenue del
  calendario (`filtrosPorConfirmar.ts`, `PorConfirmar.tsx`, `paginas/Agenda.tsx`).
- **«Por confirmar» volvía a dar error** (2026-12-10). Al filtrar la agenda por quien mira, `verificar` pasó a leer
  `usuario.id`, pero esa función es un endpoint que además se llama por DENTRO (para contar los choques de cada
  solicitud) y ahí sus dependencias llegan en `None`: toda la lista respondía 500. Ahora el visor viaja hasta el
  cálculo de choques, de modo que las actividades reservadas de uno le ocupan la hora y las de otros no.

- **Una actividad se puede reservar hasta que su dueño la publique** (2026-12-09, Edison: «que las agendas solo las
  vea yo y que no mandes mensajes a Telegram hasta que yo active a público, y ahí recién mande mensaje a Telegram»).
  `agenda_eventos.privado`: mientras está en alto, la actividad solo la ven quien la creó y su responsable, no entra
  en el ICS ni en lo que Minka le entrega a Qillqa, no recuerda, y ningún cambio suyo (crearla, confirmarla,
  reprogramarla, cancelarla) sale al chat ni al grupo de Telegram. Publicarla con `PUT /api/agenda/eventos/{id}/privado`
  la anuncia por primera vez, como si se acabara de crear; volver a reservarla no retira el aviso que ya salió.
  Reservar y publicar corresponde a su autor o a su responsable. En la ficha: el interruptor al crearla, el aviso con
  «Publicar» mientras lo esté y «Reservar» en el pie cuando ya está publicada; en la tarjeta, la etiqueta «Reservada».
  Reservada tampoco propaga: la tarjeta que ya tuviera en el grupo de Telegram se queda como estaba, y se pone al
  día al publicarla. Se vio en producción el mismo día: mover una reservada no mandaba aviso nuevo, pero sí editaba
  la leyenda de su tarjeta, así que el grupo veía el cambio igual.

- **Buscar una tarea ya no trae las que nada tienen que ver** (2026-12-09, Edison, sobre los buscadores del sistema:
  «pongo una palabra y muestra documentos que nada tienen que ver»). La búsqueda de tareas comparaba con `strpos`,
  es decir por FRAGMENTO: «mina» aparecía dentro de «determinación» y «agua», dentro de «paraguas». Ahora cada
  palabra ha de EMPEZAR una palabra del título o de la descripción (`\\m`, el principio de palabra de PostgreSQL).
  Sigue siendo prefijo, así que «reun» encuentra «reunión», y un «%» de lo buscado sigue siendo una letra más.

- **«Vinculada a» dice cómo halló lo que muestra** (2026-12-09, Edison, señalando en rojo ese campo del Nuevo
  evento: «igual este buscador no es eficiente, mejoremos su capacidad de búsqueda por favor»). El buscador es el de
  qillqasqa (`GET /api/referencias/buscar`, por «referencias.buscar» del anfitrión) y es allí donde se arregló: cada
  término vale ahora por sus formas equivalentes —sigla, nombre entero, sinónimo, raíz— y hay tres intentos en
  cascada, exacta, aproximada y parecida, así que «MINEDU» halla al «Ministerio de Educación» y «Manrrique» a
  «Manrique». De este lado, el campo **cuenta en una línea** cuál de los tres lo halló y con qué otras formas se
  buscó, en vez de dar una lista que no se entiende: la línea la redactan `notaDeBusqueda` y `avisaLaBusqueda`
  (`componentes/tareas/calendario.ts`, puras, con sus pruebas). Con un anfitrión viejo, que no manda `modo`, no se
  dice nada y todo sigue igual.

- **Volver a pegar el prompt ACTUALIZA la actividad que ya está** (2026-12-08, Edison: «cuando agendo por segunda vez
  usando el resultado del prompt, debe actualizarse la información de la agenda existente, o crear nuevo si no había,
  así funciona verdad?»). No funcionaba así: la actividad parecida se **vinculaba** y nada más, de modo que la hora
  corregida de la citación, la sala nueva o la lista de quiénes entran se quedaban en el texto pegado. Ahora
  `POST /api/agenda/pegar` devuelve, junto a la que ya existe, **su cuerpo de hoy y qué cambiaría** fila por fila
  (`agenda_reglas.cambios_de_pegado`, pura y probada): la persona destilda lo que no quiera y lo marcado se guarda con
  el `PUT` de siempre, que de paso vincula. Reglas: lo vacío del prompt **nunca borra** lo que ya está; el `tipo` y la
  `modalidad` solo se proponen si dicen algo distinto de su valor por omisión (que es lo que ponen cuando el documento
  no lo dice); sin hora de fin se conserva **lo que dura** la actividad; los participantes se unen sin repetir; y el
  **estado no se toca** —confirmar o descartar sigue siendo decisión de la persona—. Las **notas se añaden**, no se
  reemplazan: la descripción de una actividad detectada dice de qué documento salió, y lo del prompt (quién convoca,
  cómo se confirma) se pega debajo, solo si no estaba ya —volver a pegar el mismo texto no repite nada—. Sin nada que cambiar, se queda en
  vincular, como antes. Una **serie** avisa y no se marca sola: el `PUT` la reemplaza entera, así que cambiarle la
  fecha movería todas sus sesiones y no la de ese día.

- **«Desde el prompt» también en una actividad que ya existe** (2026-12-08, Edison, sobre el formulario: «aquí falta un
  botón para copiar y pegar resultado de prompt que permita actualizar la información de este formulario»). El botón
  estaba solo en el evento nuevo, donde el prompt agenda; en la ficha de algo ya agendado había que corregir campo por
  campo a mano. Ahora el mismo lector, con el cuerpo de la ficha abierta, dice qué cambiaría **en esta ficha** y
  `PegarEnFicha` vuelca lo marcado **al formulario**: no guarda nada: manda el botón de guardar de siempre, como en el
  pegado de Gestión documental. Si el texto trae varias actividades, se elige cuál es esta.

- **El PDF de lo vinculado se lee al lado de la actividad** (2026-12-08, Edison: «debe haber un visor de pdf aquí a la
  derecha para ver los pdfs vinculados de esta agenda» y «cuando haga clic aquí debe abrir una ventana a la derecha
  para ver el pdf; si un archivo de corto tiempo y se eliminó entonces debe mostrar un mensaje legible que explique»).
  Una citación llega como recibido y se agenda; para leerla había que salir de la Agenda al módulo del recibido y
  volver. Ahora, pulsar un oficio o un recibido vinculado —en la **tarjeta rápida** o en la **ficha**— abre su PDF en
  una columna al costado (`VisorVinculos` sobre el visor del anfitrión); en el celular, a pantalla completa. Lo que ya
  no está no se queda en «No se pudo abrir el PDF»: el nombre del vínculo lo dice su dueño («… (en la papelera)», «…
  (eliminado)») y la columna lo **explica en palabras**, con que de la papelera se vuelve y que la actividad conserva
  el vínculo. Solo se lee aquí lo que es **un archivo** (`pdfDeVinculo`): un informe de la Semana o un proyecto de ley
  se compilan y se siguen abriendo en su módulo.

- **La tarjeta rápida dice qué actividades siguen en el grupo de Telegram** (2026-12-07, el mismo día del borrado en
  lote). La ficha ya dejaba gobernar la copia; faltaba verlo sin abrir el formulario, que es lo que se pierde cuando
  alguien borra todos los mensajes del bot de una vez. Un calendario no tiene filas donde quepa un punto sin
  ensuciarlo, así que la marca va en la **tarjeta rápida** (`TarjetaEvento`, la que abre un clic en cualquier bloque,
  en el calendario y en las listas), con sus palabras: «en el grupo», «quitado del grupo» o «sin copia», y el tema y la
  fecha al pasar por encima. Es la marca de Tiqsi (`MarcaCopiaTelegram`), la misma de la Mesa de Partes y de Gestión
  documental; quitar y volver a enviar siguen en la ficha, donde se decide. **Una lectura por vista**:
  `_copias_de_eventos` se lo pide al anfitrión por «redaccion.v1» para todas las ocurrencias de `GET /eventos` de una
  vez. Si el chat no contesta, la clave NO viaja y la tarjeta no dice nada de la copia: «no se sabe» no es «no salió».

- **La ficha de una actividad gobierna su copia en el grupo de Telegram** (2026-12-07). El 2026-12-07, al querer borrar
  UN aviso del bot desde Telegram Desktop, «Delete all from Qillqa» borró TODOS los mensajes del bot del grupo; ese menú
  es de Telegram y no se puede cambiar, así que lo que el sistema manda al grupo se gobierna desde la ficha. En la
  ventana de una actividad hay ahora una línea tenue que dice en qué tema está su aviso y desde cuándo —o que se quitó,
  o que nunca salió— con **Quitar de Telegram** (saca la copia del grupo y no toca nada de la actividad ni del chat) y
  **Volver a enviar** (el aviso con los datos de hoy, citando el anterior, editable antes de mandarlo). La línea es la
  pieza compartida `@qillqa/tiqsi/copia-telegram`, la misma de Gestión documental y de la Mesa de Partes; los cuatro
  endpoints `…/telegram` de `api_agenda.py` piden por «redaccion.v1», que el manifiesto declara desde hoy en
  `aprovecha`. Es gobierno a mano: **el automatismo no cambia**. Una solicitud por confirmar sigue anunciándose en
  «Solicitudes de reunión» y la confirmada en «Agenda», «Pleno» o «Comisiones», y el aviso viejo se sigue retirando
  solo cuando la actividad cambia de tema; al volver a enviar, el tema lo deciden esas mismas reglas.

- **El aviso diario de plazos dice de qué trata cada recibido** (2026-12-03, Edison, por el diputado: «esas
  notificaciones completas y con documentos»). `recibidos_por_vencer` manda ahora el `id` y el ASUNTO entero de cada
  recibido en «agenda.plazos»: sin el asunto el aviso decía qué documento es y quién lo envía, pero no qué pide, y sin
  el `id` Qillqa no podía poner debajo el documento de cada uno (lo hace con lo que vence hoy o mañana). El `documento`
  ya no cae en el asunto cuando falta: el aviso escribe «Recibido» y el asunto va en su línea, como en el resumen de
  los vencidos. Pruebas en `tests/test_eventos_temas.py`.
- **Pocos recibidos por vencer salen cada uno en su aviso** (2026-12-03, Edison, por el diputado: la misma lógica que
  los vencidos). Cuando son menos de `MINIMO_PARA_EL_RESUMEN` = 5 y todos tienen su `id`, `plazos_hoy` emite un
  «entrada.por_vencer» por recibido (clave por día) y la lista del aviso de la mañana se queda solo con las tareas; de
  cinco en adelante, todo sigue como antes. Cada aviso suelto lleva `vence_ya` («si» = hoy o mañana): el aviso se repite
  cada mañana mientras el recibido siga abierto, así que su documento sube solo cuando ya toca.

- **Las imágenes de la agenda no dicen hasta qué hora** (2026-12-02, Edison: el titular no quiere ver la hora de
  finalización en la imagen que se comparte). La ficha de una actividad y la programación del día, tanto en el servidor
  (`ficha_imagen.py`, con la huella de la ficha ya sin `fin` para que no salga una cacheada con su hora) como en la web
  (`fichaImagen.ts`, `calendarioImagen.ts`), muestran solo la hora de INICIO; `programacion.actividades` dejó de llevar
  `fin` (nada más lo usaba). Y «Hasta» nace vacío en la ficha de un evento (`DialogoEvento.tsx`): antes se rellenaba
  solo con una hora más, de modo que toda actividad acababa con una hora de fin que nadie había decidido. Sin hora de
  fin, la agenda sigue contando una hora para los choques y el ICS (`DURACION_POR_OMISION`); quien la sepa, la escribe,
  y se ve en la Agenda, no en la imagen.

- **Los plazos de la mañana cuentan como la Mesa de Partes** (2026-11-25): `recibidos_por_vencer` usa `plazo_limite` (el evento,
  por su día) y deja fuera lo que es para conocimiento.

- **Una reunión que ya pasó no está vencida** (2026-11-24, Edison). `tareas_reglas.vencida_o_pasada`: un encargo sin hacer
  vence y sigue a la vista; una actividad (reunión, foro, audiencia: `es_actividad`, por el título o lo que eligió una
  persona, nunca por un vínculo) cuya fecha pasó, ya se celebró. El mismo día se ve («ya pasó»); desde el siguiente sale de
  Hoy, del Inicio, del Tablero, la Matriz y Mis tareas, de los avisos de plazo y de «tarea.vencida». Sigue en su fecha, al
  buscarla, en Todas («Ya pasaron») y con el filtro «Reuniones que ya pasaron». La API da `pasada` y `actividad`.
- **Mostrar, agrupar, ordenar y filtrar el Tablero y la Matriz** (2026-11-24, Edison). `OpcionesVista.tsx` y lo puro en
  `vistaTareas.ts`: todo, solo tareas o solo reuniones; ocho formas de agrupar dentro de cada columna, siete órdenes y
  filtros de prioridad, plazo y etiqueta, que se quitan de un toque. Se recuerda en el equipo, por vista; en el celular, un
  solo botón «Vista». Reemplaza «Internas y externas».
- Al marcar hecha una tarea se anuncia `qillqa:logro` (lo celebra la mascota de Qillqa).
- **Tarea o reunión, de un vistazo** (2026-11-24, Edison). En el Tablero y la Matriz una tarea lleva su círculo, que la marca
  hecha sin abrirla; una reunión o un evento, el calendario, su rótulo y la fecha y hora resaltadas. Lo dice
  `organizar.esDeAgenda` (la clase «externa» o un vínculo a un evento), también en la tarjeta rápida; sale la marca tenue
  «externa».
- **El alta rápida, en la barra** (2026-11-24, Edison: «para no ocupar mucho espacio»). En Mis tareas, Hoy, Tablero, Matriz
  y Todas va junto al buscador y los filtros; lo que entendió, lo parecido y el error flotan debajo del campo mientras se
  escribe. En el celular, o si no cabe, su propia línea. Las opciones se llaman como en el menú («Matriz», «Todas»), así
  el marco ya no las repite junto a «Tareas y Agenda».
- **Mis tareas, por días** (2026-11-24, Edison). La misma barra del Tablero y la Matriz; Pendientes, Prioritarias y Hechas
  cuentan lo de esos días, «N más en otros días» es de la pestaña que se mira y lo cerrado se trae hasta donde lleguen los
  días (90 como mucho; `rangoDias.diasDeCerradas`). Lo vacío dice si hay más en otros días.
- **Las tareas, con las tarjetas de la Agenda** (2026-11-24, Edison). En el Tablero y la Matriz, una sola tarjeta
  (`FichaTarea.tsx`): pastel de su prioridad (`coloresTarea.ts`: los de la Agenda), qué hay que hacer en negrita y el asunto
  en tenue (`organizar.partesTitulo`); lo automático, más claro; las solicitudes, huecas como en el calendario. Tocarla abre
  la tarjeta rápida (`TarjetaTarea.tsx`), con Hecha, Estado, Prioridad, Plazo y sus pasos; el formulario, desde ella. El
  marco es común con la de la Agenda (`TarjetaRapida.tsx`).
- **El Tablero y la Matriz, por días** (2026-11-24, Edison: «cuando muestra todo se ve abrumador»). La barra de fechas de la
  Agenda es ahora una pieza común (`NavegarDias.tsx`, `rangoDias.ts`): Día, 3 días, Semana, Mes y Todas (`?dias=`,
  `?fecha=`); abre en la semana y recuerda la última en el equipo. El día de una tarea es el de su cierre, su plazo o, sin
  plazo (casi todas las del trámite), el día en que entró; lo vencido se ve mientras el rango incluya hoy. Las cuentas son
  las del rango, con «N más en otros días». Una búsqueda, o lo vinculado a algo, se ve de todas las fechas. Tras un cambio,
  Tareas también lee del servidor y no de la copia del equipo.
- **Lo por confirmar, sobrio; y lo que se hace se ve al instante** (2026-11-24, Edison). Hueco, con contorno y etiqueta en
  tinta (lo confirmado, lleno), en el calendario y la imagen; sin rayas ni ámbar. En la columna, los botones de antes; en la
  tarjeta, Confirmar, Descartar, Estado y Mover en una línea y con el color suave («Quitar del calendario», en Estado).
  «En el calendario» seguía puesto hasta refrescar: el anfitrión contestaba con la copia guardada. Tras un cambio se lee del
  servidor (`datos.ts::viva`), se oye la lectura nueva (`useLecturaNueva`) y lo hecho se aplica en pantalla sin esperar
  (`anunciarSolicitudes`); una respuesta vieja que llega tarde no pisa a una nueva.
- **Confirmar y descartar de un toque, y la columna por días** (2026-11-24, Edison y la secretaria). Toda tarjeta del
  calendario trae «Estado», con Confirmar (verde) y Descartar (rojo) primero; en una fecha de una serie, Cancelar, solo esa o
  las siguientes (`AccionesActividad.tsx`, `estadosDeTarjeta.ts`; `POST /eventos/{id}/estado`,
  `acciones.cambiar_estado_evento`). «Por confirmar» va agrupada por día (la casilla del día marca las suyas) y, junto al
  calendario, muestra solo los días que se ven, con «Ver todas» (`porConfirmarPorDia.ts`). Cada tarjeta: la hora resaltada,
  qué es, dónde y el documento, sin su asunto. Lo por confirmar se pinta ámbar con rayado diagonal y su etiqueta rellena, en
  el calendario y en la imagen, que dice cuántas hay de cada una y trae las dos muestras al pie.
- **Qué se cuenta al chat** (2026-11-24): `evento.estado` por cada cambio de estado (también de una fecha de una serie);
  confirmar una solicitud sigue siendo `evento.creado`; descartar no publica nada. Lo que se confirma de nuevo se cuenta
  otra vez. Con `evento.estado` y `evento.descartado` también pone al día Qillqa (`LOS_PONE_AL_DIA_EL_ANFITRION`).
- **El estado de una fecha de la serie** (2026-11-24, Edison: suspender una sesión «debe aplicar solo a esa tarjeta», salvo
  que se pida también para las siguientes). `ocurrencias` guarda `estado` (esa fecha) o `estado_desde` (ella y las
  siguientes; `ocurrencias.estado_en`, `poner_estado`); `POST /eventos/{id}/ocurrencia` los recibe (`estado`, `alcance`). Lo
  respetan el calendario, los choques, «Hoy», la programación, los recordatorios, el ICS, la ficha y lo que cambia un
  documento. En la ficha, «Estado del dd/mm» con «Solo el dd/mm» o «El dd/mm y las siguientes»; el de toda la serie solo
  se toca abriéndola sin fecha. Cancelar una fecha emite `evento.cancelado` con esa fecha.
- **Reprogramar no edita el aviso que se retira** (2026-11-24): con `evento.reprogramado`, lo que nombra la actividad en el
  chat lo pone al día Qillqa tras publicar el aviso nuevo. Confirmar moviendo la fecha es confirmar (`evento.creado`), y lo que
  un documento mueve en una actividad única también emite `evento.reprogramado`.
- **Lo por confirmar, dentro del calendario** (2026-11-24, idea de la secretaria). En la lista se marcan varias y se ponen
  en el calendario (`POST /api/agenda/por-confirmar/calendario`, `{ids, puesta}`; `agenda_eventos.puesta_en_calendario`, sin
  subir la versión) o se quitan; la que está, lo dice. `GET /api/agenda/eventos` las da aparte, en `propuestas` (con su
  `choque`): choques, «Hoy», programación, recordatorios e ICS siguen con lo confirmado. En el calendario y en su imagen van
  tenues, punteadas y con «Por confirmar»; se arrastran, y la tarjeta rápida trae Confirmar, Mover, Descartar y Quitar del
  calendario (`AccionesSolicitud.tsx`, la misma pieza de la lista). Los filtros son de la página: rigen en las dos. La
  imagen pone el lugar tras la hora en las actividades de una hora. Lo puro, en `solicitudesEnCalendario.ts`.
- **Filtros en «Por confirmar»** (2026-11-23, Edison: «filtros que la secretaria pueda usar»). «Filtrar» abre las listas de
  origen (Mesa de partes, Gestión documental, solicitud de reunión, manual), organización o remitente, tipo de actividad,
  desde y hasta, y choques; cada filtro puesto es una pastilla que se quita de un toque. `GET /api/agenda/por-confirmar` da
  de cada solicitud `origen_solicitud` (`agenda_reglas.origen_de_solicitud`) y `remitente` (el del recibido vinculado, por
  «recibidos.v1»). Lo puro, en `web/src/componentes/tareas/filtrosPorConfirmar.ts`, con sus pruebas.

- **Agenda sin letras ocultas** (2026-11-16, Edison: «revisa en todo Qillqa las letras ocultas y alineaciones»): en un bloque alto el lugar toma hasta dos líneas y la hora puede pasar de línea en una columna angosta («Sala de sesiones Miguel Grau…» y «15:00–18:00» se cortaban aunque sobraba espacio); en «Por confirmar», la procedencia en dos líneas; en «Mis tareas de hoy» y la agenda del Inicio, el título en hasta dos.

- **«Yachay» en el rótulo de las tareas que creó el sistema** (2026-11-15, fase H de `yachay/docs/propuesta-escritura-en-qillqa.md` §6): «Las que creó el sistema: trámite, Yachay, reglas». El origen guardado sigue siendo `inteligencia`.
### 2026-11-14 · El Inicio vuelve a marcar hecha una tarea de un toque

- Revisión de lo de la noche (Edison: «revisa los cambios de uso de la bandeja y el inicio»): la versión compacta de
  «Mis tareas de hoy» (columna derecha del Inicio) había perdido el círculo de hecha; había que abrir cada tarea. Vuelve,
  el mismo de Tareas: `useHecha` y `CirculoHecha` salen de `FilaTarea.tsx` y los usan la fila y el Inicio
  (`PanelHoy.tsx::TareaLateral`). El círculo es de 24 px y redondo también con el dedo (el tema sube los botones de icono
  a 36 px con esquinas de 8); el toque crece a 44 px por fuera. Probado en la instancia de prueba (1440 y 375 px).

### 2026-11-14 · La programación del día en una sola imagen

- Edison (captura del 13/11): «en vez de mandar varias imágenes, podemos mandar solo una con toda la programación del día».
  `ficha_imagen.programacion_png` y `guardar_programacion` dibujan el día en UN PNG de 1080 px, en el estilo de la ficha
  (la cabecera con el día como en un calendario; una fila por actividad con la hora y su fin en una columna fija, el tipo,
  el título y el lugar); el alto crece con las actividades. «agenda.v1» ofrece `ficha_programacion(datos)` y Qillqa la
  adjunta al aviso de la mañana en lugar de la ficha de cada actividad (las fichas sueltas siguen para una actividad nueva
  y sus recordatorios). `programacion.actividades` da también `fin` y `tipo`.

- **La ventana de la programación se fija sin tocar el entorno** (2026-11-14). El ajuste «programacion_ventana» de
  `minka_ajustes` ({desde, hasta}, horas locales) manda sobre `MINKA_PROGRAMACION_DESDE`/`HASTA`; sin él, rige el
  entorno. Lo fija el centro de control del bot de Qillqa por «agenda.v1» (`ventana_programacion`, que también dice cómo se
  avisan los recordatorios, y `fijar_ventana_programacion`; None, None la quita). El bucle lee la vigente en cada vuelta.

### 2026-11-14 · «Hoy» del Inicio en la columna lateral

- `PanelHoy compacto` (solo lo usa el Inicio de Qillqa) pone la Agenda y Mis tareas una bajo otra para la columna
  derecha: encabezado de 44 px (ícono 20, título 14/600, cifra a la derecha y «›»), filas de una línea con «…» y la hora
  o el plazo en una columna fija de 76 px (lo vencido, en rojo); el lugar y la hora de fin, al pasar. La vista «Hoy»
  del módulo no cambia.

### 2026-11-14 · Diseño medido en la agenda

- Las vistas (mes, semana, 3 días, día, por confirmar, Mis tareas, Hoy, Tablero, Matriz, Todas) ya salían en 0 en la
  auditoría a 1280 y 375 px; lo que faltaba estaba en los diálogos, que el recorrido de rutas no abre:
  - el formulario de actividad y el de tarea pasan a cuatro columnas desde `md` (900 px), no desde `sm`: entre 600 y
    900 px cada campo quedaba en ~120 px y cortaba la fecha («11/05/20»), la hora bajo su icono y el tipo («Semana…»);
    «Quién va» igual, con tres columnas;
  - la tarjeta de una actividad ya no muestra el icono del lugar con la fila vacía (presencial sin lugar), y lo
    vinculado mide 24 px de alto como mínimo (tenía 22; WCAG 2.5.8).

### 2026-11-13 · Tareas y Agenda en el celular

- **Buscar**: en «Mis tareas» del celular, una lupa despliega el campo; la búsqueda queda en la dirección (`?q=`, con
  replace). En el servidor, sin tildes y palabra por palabra (todas, en cualquier orden, en el título o la descripción):
  `strpos(translate(lower(col), …))` con el término normalizado en Python (`tareas_reglas.terminos_busqueda`,
  `acciones.condiciones_busqueda`).
- **Mover con el dedo**: la Matriz tiene «⋮ Mover a…» con los cuatro cuadrantes (el mismo camino que soltar); Tablero y
  Matriz se arrastran solo con puntero fino (la pulsación larga de Android no inicia un arrastre); el vacío de una
  columna dice «Use ⋮ para mover una tarea aquí»; al llegar al final de una columna, el dedo sigue desplazando la página.
- **Lo que decía un globo, escrito**: el responsable (nombre de pila) en la Matriz, el Tablero y la lista; «Hacer ahora» y
  «externa» en el Tablero; en las tarjetas del calendario, el lugar, «por confirmar», el cruce o el tipo.
- **Calendario**: letra de 13 y 12 px en las tarjetas y 12 en la columna de horas; el panel de horas en `dvh`; una celda
  abre «Agendar» solo con un toque sin movimiento (`esToque`, umbral de 10 px).
- **Al volver a la PWA**, Tareas y Agenda releen sin la barra de carga, como mucho una vez por minuto (`useAlCambiar`).
- **Las fichas caben en el celular**: la del evento, la de la plantilla, importar y suscribirse tienen la cuadrícula en
  `minmax(0, 1fr)` (con la columna `auto`, una chip larga de «Vinculada a» la ensanchaba y los campos salían por la
  derecha a 375 px); la chip del vínculo se corta con elipsis al ancho del campo (su `maxWidth: 280` nunca regía: lo
  pisaba la regla de MUI) y «Se repite», los días y «Responsable» no pasan del ancho.
- **El título se ve entero**: «Qué hay que hacer» de la tarea, «Qué» del evento y cada paso de la lista crecen hacia
  abajo con el texto (hasta seis renglones) sin guardar saltos (`sinSaltos`, `sinIntro` y `UNA_LINEA_QUE_CRECE` de
  `apoyo.ts`): Intro no inserta un salto y, en el paso nuevo, lo agrega como antes.

### 2026-11-12 · Escala de diseño de Qillqa

- Tamaños y pesos escritos a mano llevados a la escala de `qillqa/frontend/src/diseno.ts` (letra 11 a 24 px; pesos
  400, 600 y 700; el 500 pasa a 400); colores fijos y controles de menos de 24 px corregidos donde la medición los
  encontró (qillqa/docs/plataforma/rediseno-macos.md §Tercera fase).

- **Lo que se hace con una tarea o un evento, contado a las reglas** (2026-11-12, «funciones que faltan en los contratos»
  de Qillqa): `tarea.completada`, `tarea.reabierta` y `tarea.comentada` desde `acciones.cambiar_tarea` y
  `acciones.comentar_tarea`, y `evento.reprogramado`, `evento.descartado` y `evento.cancelado` desde las acciones de la
  agenda y desde el `PUT` de la ficha (`tareas.emitir_cambio_evento`): la web y el bot cuentan lo mismo. La clave lleva la
  versión o el comentario (completar, reabrir y volver a completar son tres hechos). Sin regla de fábrica: el aviso del
  chat que ya presenta la tarea o el evento lo pone al día `propagar`. Y `tareas.v1`.`reabrir(tarea_id, usuario_id)`:
  lo hecho o cancelado vuelve a «Por hacer» (no lo automático).

- **Las tareas de un recibido, vigentes** (2026-11-12, «Todo vinculado, lo que falta» de Qillqa): el título automático
  «<atención>: <asunto>» se recompone en cada sincronización con la atención y el asunto de hoy (`recomponer_titulo_entrada`;
  sin subir `version`) solo mientras sea EXACTAMENTE el último que escribió el sistema (columna nueva `tareas.titulo_auto`,
  migración idempotente en `db.py`): si una persona lo tocó, aunque conserve «Responder: », queda; las tareas de antes no
  se recomponen salvo que su título ya sea el de hoy. Y crear una tarea o un evento desde un recibido ya no
  precarga su asunto como título: queda el vínculo, que se muestra vigente.

- **Lo vinculado a algo borrado no cuenta** (2026-11-12, el pendiente del 2026-10-06 de Qillqa): los vínculos marcados
  `destino_eliminado` siguen guardando su nombre para quien vinculaba, pero no van al Mapa ni a los consolidados
  (`consolidados.vigentes`).

- **Tareas y Agenda en Consolidados y en el Mapa** (2026-11-12, auditoría de integraciones de Qillqa, pendiente 11):
  `consolidados.py` aporta las fuentes «tareas» y «agenda» (la comisión con su nombre oficial de «catalogos.v1») y
  `tareas.v1.mapa` las tareas y eventos que vinculan algo. La `_Superficie` admite funciones `propias` por capacidad.

- **Casar un participante pegado con el criterio común** (2026-11-12, auditoría de integraciones de Qillqa, pendiente
  10): si las reglas de siempre no casan a nadie, `tiqsi.nombres_de_persona.casar` (otro orden, alguna palabra de menos),
  solo si es uno.

- **La tabla de rutas de la plataforma suma lo que no tenía destino** (2026-11-12, auditoría de integraciones de Qillqa,
  pendiente 9): `rutaVinculo` lleva `pieza:N` a `/prensa?pieza=N`, `norma:<clave>` a la norma en Inteligencia Legislativa
  y `fototeca:foto:N` a la Mediateca.

- **Un recibido a la papelera y de vuelta** (2026-11-12, auditoría de integraciones de Qillqa, pendiente 8): oye
  «entrada.eliminada» (marca como eliminados los vínculos con «entrada:N», con su asunto) y «entrada.restaurada» (los
  desmarca).

- **«tarea.vencida»** (2026-11-12, auditoría de integraciones de Qillqa, pendiente 7): la vuelta de recordatorios lo
  emite una vez por tarea y vencimiento, solo lo vencido en las últimas 48 horas (`tareas_reglas.vencidas_por_contar`,
  `eventos.claves_emitidas`).

- **Sin «Cerrar» abajo donde está la X** (2026-11-12, Edison: «quita el botón Cerrar de abajo donde ya está la X»): las ventanas con título ya no repiten el cierre abajo; la X de la barra de arriba (Tiqsi web, `ventanaZen`) hace lo mismo. Donde el botón decía «Cerrar» o «Cancelar» según el caso, queda solo «Cancelar».

- **Lo que un documento cambia en la agenda se aplica a la actividad que ya está, sin duplicarla** (2026-11-11, Edison:
  «las agendas a veces son reprogramadas, canceladas o suspendidas [...] no duplicar sino actualizar»). `minka/agenda_cambios.py`
  decide sin IA cuál es (mismo órgano y día, la ocurrencia de esa fecha de una serie o la ya separada, o el mismo número
  de sesión; fuera de los órganos, mismo día y título parecido; con dos candidatas, la persona elige) y qué cambia
  (fecha y hora, estado, lugar, temas, el título con el número de la sesión). En una serie toca solo esa fecha: título y
  temas en `ocurrencias`; fecha, hora, lugar o estado la separan (excepción + evento único `serie:<id>:<fecha>`).
  Queda vinculado al recibido, en la bitácora (`eventos.bitacora`) y con su aviso al día. `agenda.v1` suma
  `cambio_propuesto` y `aplicar_cambio`; `POST /api/agenda/cambios/proponer` y `/aplicar`; `registrar_actividades`
  devuelve además `actualizados`, `por_elegir` y `sin_actividad`. El detector de fechas ya no propone otra actividad junto
  a la ocurrencia de una serie ni el día de lo que el mismo recibido actualizó.

- **Una ocurrencia de una serie no hereda el ordinal, el responsable ni los temas de la primera fecha** (2026-11-11,
  Edison, tras la programación del 11/11). `minka/ocurrencias.py`: `sin_ordinal` («5ta Sesión ordinaria…» → «Sesión
  ordinaria…»; solo junto a «sesión», «reunión», «audiencia», «asamblea» o «jornada»), `partes`/`temas` (los puntos de la
  agenda que trae la descripción, como vienen) y `de_la_ocurrencia`. Lo aplican el calendario (`_expandir`), la
  programación del día, `agenda_entre`, los recordatorios (título y campana) y `agenda.v1.evento(id, ocurrencia)` y
  `ficha(id, ocurrencia)`: la ficha en imagen de una fecha lleva su día y su hora, y los temas en un bloque breve (hasta
  4 y «y N más»). Lo de una fecha se guarda en `agenda_eventos.ocurrencias` (columna nueva, migración ligera) por
  `POST /api/agenda/eventos/{id}/ocurrencia` (la ficha de una fecha de la serie pone «Responsable del DD/MM») o por quien
  agenda desde un documento (`ocurrencias.poner`). Nada guardado se borra; la programación lleva `ocurrencia` y `temas`.

- **La programación lleva el id de cada actividad** (2026-11-10): `actividades()` suma `evento_id`, para que el aviso
  lleve debajo la ficha en imagen de cada una.

### Añadido

- **Lo que el bot hace con una tarea o con una reunión, por el contrato** (2026-11-10; las órdenes del chat y de
  Telegram). `tareas.v1` suma `crear_tarea(titulo, usuario_id, responsable_id, vence, descripcion, vinculo)`,
  `completar`, `comentar` (el avance), `asignar`, `cambiar_plazo`, `detalle_tarea` (con sus avances y su historial) y
  `listar` (vencidas, de una persona, sin responsable, por estado, por vencer en N días, por texto). `agenda.v1` suma
  `solicitar` (una reunión por confirmar), `confirmar`, `rechazar`, `reprogramar`, `cancelar`, `detalle_evento`,
  `solicitudes` (lo por confirmar con sus choques) y `programacion_del_dia` (la del aviso de la mañana, como datos).
  Cada una hace lo mismo que la pantalla, con sus avisos y sus eventos, y rechaza con `ValueError` (o `PermissionError`
  si la cuenta no puede) y un mensaje para la persona; las escrituras toman el candado de la fila. No se ofrece lo que
  el modelo no guarda: actas y acuerdos, avance en porcentaje, confirmar asistencia ni el motivo de un rechazo (se
  recibe y no se guarda); una serie no se reprograma ni se cancela por aquí.
- **`minka/acciones.py`, un solo cuerpo para la pantalla y para el contrato** (2026-11-10): lo que hacían por dentro
  los puntos de entrada de `api_tareas.py` y `api_agenda.py` (crear, cambiar, comentar y listar tareas; crear,
  confirmar, reprogramar, descartar y cancelar eventos; lo por confirmar) vive ahora ahí, y las dos API lo llaman con
  `como_http()`, que traduce sus rechazos (`Rechazo` 422, `NoExiste` 404, `Modificado` 409, `SinPermiso` 403). Las
  respuestas de la API no cambian.
- **`programacion.del_dia(sesion, hoy)`** (2026-11-10): la programación de un día como datos (`fecha`, `n`, `resumen`,
  `actividades`, `ruta`), sin emitir; la usan el aviso de la mañana y el contrato.

- **Tres temas más del chat, por la bandeja** (2026-11-09; Edison: «que todos los temas estén operativos al 100 %»):
  `evento.solicitado` (una solicitud por confirmar, al crearla en la Agenda, pegarla en el chat o detectarla en un
  recibido; clave `evento:N:solicitado`), `entrada.agendada` (lo confirmado que salió de un recibido, o el recibido que
  pedía agendar y se vincula a lo que ya estaba; clave `entrada:N:agendada:evento:M`, con el asunto y el remitente de
  «recibidos.v1» si está) y `agenda.plazos` (cada mañana, junto a la programación del día: los recibidos abiertos y las
  tareas abiertas que vencen de hoy a 7 días; clave `agenda:AAAA-MM-DD:plazos`; un día sin nada no publica). Lo
  detectado en un documento propio no se cuenta como solicitud.
- **Los eventos como actividades de la Semana de representación** (2026-11-09; Edison: «un solo lugar de verdad para
  cada actividad»): `agenda.v1.del_periodo(desde, hasta)` (todos los eventos del periodo, en cualquier estado, como
  actividades: título, día, horas, lugar, tipo, estado, participantes, si se repite y cuántos días ocupa),
  `actividades_de(ids)`, `cambiar_actividad(id, campos, usuario_id)` (escribe título, día, horas, lugar o estado como
  guardar desde la Agenda: versión, autoría y lo que lo nombra al día) y `crear_actividad(...)` (lo registrado en la
  Semana se agenda: realizado si ya pasó). Reglas puras en `agenda_reglas.ficha_actividad` y `momentos_de_actividad`.
- **Lecturas para el bot de Telegram** (2026-11-09): `agenda.v1.agenda_entre(desde, hasta, tipo)` (lo confirmado, una fila
  por ocurrencia), `agenda.v1.por_confirmar()` y `tareas.v1.tareas_de(usuario_id, limite)` (lo abierto, primero lo que
  vence). Solo lectura.

- **Más formas de repetir y varios recordatorios** (2026-11-09; Edison: «“Se repite” debe darme más opciones… el
  recordatorio debe ser de selección múltiple»). La recurrencia admite cada N días, de lunes a viernes, mensual (el mismo
  día, con el 31 en el último día de los meses cortos, o «el segundo martes», «el último viernes»), anual (el 29 de
  febrero, el 28 en los años comunes) y termina en una fecha o tras unas veces (`veces`, que cuentan como en RFC 5545);
  el ICS las exporta e importa (MONTHLY con BYDAY o BYMONTHDAY, YEARLY, COUNT). La ficha ofrece las comunes y
  «Personalizada…». `recordatorios` (lista de minutos; 0 = a la hora) reemplaza al único: a la hora, 5, 10, 15 y 30 min,
  1, 2 y 3 h, uno y dos días y una semana antes; vale también para las SERIES, por ocurrencia (antes no se recordaban).
  Si varios vencieron juntos, solo sale el más reciente (`recordatorio_que_toca`). «evento.recordatorio» lleva la fecha
  de la ocurrencia, los minutos y la repetición en palabras (`describir_recurrencia`), que el chat muestra con 🔁; en el
  chat, cada recordatorio reemplaza al aviso anterior del mismo evento (Rimay).

- **A mano frente a automáticas** (2026-11-09, la secretaria: «no encuentro las mías entre las automáticas»; Edison).
  Cada tarea dice si la creó el sistema (`automatica`, de `tareas_reglas.es_automatica`: todo origen que no sea la
  ficha o el alta rápida, el pegado o una importación). Mis tareas, Tablero, Matriz y Todas abren en «A mano», con
  «Automáticas» y «Todas» en un control segmentado; la elección se guarda por persona (`GET/PUT
  /api/tareas/preferencias`, en `minka_ajustes`). «Creadas por mí» en el equipo (`creado_por`). Lo nuevo nace arriba
  de su columna; en listas y matriz, lo escrito a mano y reciente primero.
- **Títulos en tipo oración** (2026-11-09): lo que copia un título gritado («Ley que DECLARA DE NECESIDAD PÚBLICA…»)
  se lee en tipo oración al crearse por «tareas.v1» o como automática, y una vez por proceso en las automáticas
  abiertas; siglas (PL, CUI, UGEL, DL, CR…), cifras, romanos y lugares quedan intactos (`tareas_reglas.tipo_oracion`).
- **Listas y etiquetas sugeridas** (2026-11-09): ocho listas genéricas del trabajo parlamentario que se crean al
  elegirlas en la ficha, y etiquetas de acción y de tema (`/api/tareas/opciones`: `listas_sugeridas`,
  `etiquetas_sugeridas`).

- **El calendario como imagen** (2026-11-01, Edison: «descargar como imagen todo el calendario de una semana, un mes
  o de tres días»). En el menú «⋮» de la Agenda, «Descargar como imagen» y «Copiar como imagen» dibujan la vista que se
  está viendo (día, tres días, semana o mes) en un lienzo, en claro y al doble de resolución: columnas con su franja de
  horas (de 8 a 20 o lo que pida lo agendado), barras de varios días, carriles y feriados; el mes, como cuadrícula con
  la hora y el título de cada evento. Archivo `Agenda_<desde>_a_<hasta>.png`. Dibujo en `calendarioImagen.ts`; la cuenta
  pura `franjaHoras` en `calendario.ts`, probada en `web/pruebas/calendario.test.ts`.
- **El Pleno se reconoce también por su título en la Semana de representación** (2026-11-01, Edison: «sigue el
  Pleno de Sesión dentro de la Semana; debe retirarse automáticamente»). Una serie cuyo título dice «Pleno» o «sesión
  ordinaria» es ordinaria aunque se haya cargado con otro tipo (como «PLENO DE SESIÓN», reunión en el despacho), y se
  omite sola en los días de una Semana. `es_ordinaria` y `en_semana` reciben el título; probado en `tests/test_agenda.py`.
- **Arrastrar una tarjeta de la Agenda a otra hora u otro día** (2026-11-01, Edison: «reubicar una tarjeta de agenda
  a otro horario o día solamente jalando la tarjeta»). En día, tres días y semana (escritorio), la tarjeta de un evento
  único con hora se toma con el ratón y se corre de 15 en 15 minutos o de columna en columna; mientras se arrastra, su
  hora dice adónde va a quedar, y al soltarla se guarda con `POST /api/agenda/eventos/{id}/reprogramar` (solo fecha y
  hora, con la versión; la duración se conserva) y un aviso breve. Un clic sin moverse abre la tarjeta como antes; Esc
  cancela. Las series y los de todo el día no se arrastran (una serie se mueve desde su formulario). Cuenta pura
  `moverEvento` en `calendario.ts`, probada en `web/pruebas/calendario.test.ts`.
- **Sin sesiones ordinarias en la Semana de representación** (2026-10-31, Edison: «dentro de la semana de
  representación no hay sesión ordinaria»). La ocurrencia de una serie del Pleno o de una comisión en un día de una
  Semana (las de «semanas.v1», que ahora aprovecha, con su código, y los eventos «Semana de representación» de la
  Agenda) no va al calendario, a «Hoy», a la programación del día, a los choques ni al `.ics`. Lo omitido se muestra:
  una línea tenue en la Agenda lleva a su lista, donde cada fecha se marca «Sí hay sesión» y la regla entera se apaga
  (ajuste `agenda_ordinarias_en_sr`; `PUT /api/agenda/ordinarias-en-sr`, `POST /api/agenda/eventos/{id}/en-sr`).
  Reglas puras en `agenda_reglas.py` (`es_ordinaria`, `dias_de_semanas`, `ajuste_sr`, `en_semana`), probadas en
  `tests/test_agenda.py`; la pantalla, `web/src/componentes/tareas/OrdinariasEnSemana.tsx`.
- **«Agendar» desde el documento** (2026-10-31, Edison: «otro botón igual para agendar una reunión o un evento»): al lado
  del icono de tareas del visor, un icono de calendario abre la ficha de evento nuevo ya vinculada al documento, o el
  resultado del prompt de agenda con ese vínculo (`BotonAgendaDocumento.tsx`). Lo agendado así es la reunión que nombra
  el mensaje de envío del documento.
- **«Mis tareas» en JSON para un programa de fuera** (2026-10-26): `GET /api/tareas/mias.json`, sin sesión y de solo
  lectura, con la dirección secreta del calendario en la cabecera `X-Minka-Token`. Trae las tareas abiertas de la
  persona y las cerradas en los últimos 30 días (`cerradas_dias`), con su estado y su plazo; no trae la descripción, los
  comentarios ni los vínculos (`tareas_reglas.tarea_externa`). La lee la suite del autor que las lleva a Super
  Productivity por la API REST de este; Minka sigue sin escribir allá (`meta/docs/decisiones.md` §5.2). El token del
  calendario se comprueba en un solo lugar (`tareas.cuenta_por_token`), que usan también el `.ics` y esta ruta. Pruebas:
  `tests/test_mis_tareas_externo.py`.
- **La ficha de un evento como imagen** (2026-10-22, Edison: «copiar como imagen o descargar; se envía al diputado o por
  Telegram»): «Copiar imagen» y «Descargar» en la tarjeta del evento, que muestra además el día como en un calendario
  (`web/src/componentes/tareas/fichaImagen.ts`). La matriz de prioridades, con columnas y tarjetas como las del tablero y
  sin la franja de color.
- **Minka nace** (2026-10-22, fase 10.3 de Qillqa): Tareas y Agenda sale de Qillqa (commit `2d109a9`) con su backend
  (`minka/`: sus dos API, sus servicios y reglas, su base propia, su contrato «tareas.v1», «agenda.v1» y «vinculos.v1»,
  sus eventos y el arranque solo), sus pruebas, su paquete web `@qillqa/minka` (con su superficie pública) y las pruebas
  de su lógica, su página sola y la receta de su demo (`demo/`, sobre `tiqsi.demo`); su prueba de fronteras exige que
  no importe nada de Qillqa.

### Cambiado

- **Tablero y matriz con desplazamiento propio** (2026-11-09; «solo se mueve si se suelta arriba», «desaparecen los
  encabezados»): ocupan la ventana y cada columna o cuadrante se desplaza por su cuenta con su encabezado fijo
  (`Desplazable` de Tiqsi); toda la columna recibe la tarjeta y soltarla la deja arriba. La matriz muestra el avance
  de la lista de verificación.
- **«En espera» se llama «Esperando a otros»** y explica en una línea tenue cuándo se usa.
- **La ficha en el idioma de la matriz** (2026-11-09): prioridad e «Importante» se vuelven un selector de los cuatro
  cuadrantes en 2 × 2 que avisa si el plazo la vuelve urgente; «Lista», «Etiquetas» y «Lista de verificación» se
  explican en una línea tenue (con un ejemplo en el marcador); la fila de listas de arriba es un desplegable.

- **Nada de nubes de pastillas** (2026-11-08, Edison; `../qillqa/docs/decisiones.md` §Nada de nubes de pastillas): en el alta rápida, lo que se entendió (fecha, responsable, etiquetas, prioridad) va en una línea de texto.

### Corregido

- **Un reinicio por la tarde ya no publica la programación ni los plazos** (2026-11-10): `programacion.bucle()` los
  publicaba 45 s después de arrancar a cualquier hora desde las 7:00, así que cada reinicio de la tarde volvía a contar
  el día en el chat. Ahora solo dentro de una ventana, de 7:00 a 12:00 (hora del despacho) y movible por entorno con
  `MINKA_PROGRAMACION_DESDE` y `MINKA_PROGRAMACION_HASTA` (horas enteras, la última sin incluir; se leen como texto,
  así que un valor como «7:00» o vacío no impide arrancar: esa hora, o una ventana mal puesta, vuelve a la de fábrica y
  lo deja en el registro). Reglas puras: `programacion.en_ventana` y `programacion.ventana`.

- **La ficha ya no sale cortada a la derecha** (2026-11-09): un vínculo largo ensanchaba la cuadrícula del diálogo;
  ahora es `minmax(0, 1fr)` y el vínculo se corta con «…».
