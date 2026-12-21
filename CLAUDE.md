# ASCENT — Plataforma SaaS de Formación Corporativa (LMS Multi-tenant)
**Desarrollado por:** AION | **Cliente piloto:** TRANSPRENSA | **En producción desde:** 2026-09-09

> **El producto se llamaba NEO PULSE y desde el 2026-09-09 se llama ASCENT** (`ascentio.app`).
> Cambió lo que ve una persona y el repositorio (`neolabia-hub/ascent`). **NO cambió lo interno**:
> los paquetes siguen siendo `@neo-pulse/*`, el proyecto de Compose `neo-pulse` y los roles de
> Postgres `neopulse*` — porque los volúmenes y los roles **son datos**: renombrar el proyecto de
> Compose en producción crearía volúmenes nuevos y vacíos, y la plataforma arrancaría sin nada.
> Ver `docs/HANDOFF.md` (2026-09-09 noche) §1.

---

> ## FUENTES DE ESTE DOCUMENTO — NO BORRAR ENTRE SESIONES
>
> ### Cómo mantener todo esto
> - `docs/COMO-DOCUMENTAR.md` — **la regla vinculante**: qué documento se actualiza ante cada
>   tipo de cambio. Se documenta por CONCEPTO de negocio, no por módulo. Consúltala antes de
>   cerrar cualquier cambio.
>
> ### Documentación viva (se corrige; NO envejece con los sprints)
> - `docs/glosario.md` — **EL diccionario del dominio.** Qué es una actividad formativa, una
>   convocatoria, una asignación, el plan y sus métricas. Léelo ANTES de discutir cualquier
>   funcionalidad: si dos personas usan la misma palabra distinto, el sistema sale mal.
> - `docs/arquitectura.md` — cómo está construido HOY: aislamiento entre empresas, las tres
>   reglas de inmutabilidad, dónde vive cada cosa, seguridad, calidad y deuda técnica.
>
> ### Por decidir
> - `docs/ideas-producto.md` — ideas de producto NO comprometidas, con veredicto honesto de cada
>   una (incluido "no lo haría" y por qué). Consúltalo antes de proponer funcionalidad nueva:
>   varias ya están modeladas sin construir, y otras están descartadas con razón.
>
> ### Producción — LEER ANTES DE TOCAR EL SERVIDOR DEL CLIENTE
> - `docs/05-reglas-de-despliegue.md` — **qué NO se hace nunca.** Los seis comandos que borran datos,
>   lo que deja a la gente sin acceso sin que se note (la semilla, las llaves, los secretos), el
>   despliegue paso a paso, cómo se restaura una copia y qué se vigila.
> - `docs/04-despliegue-piloto.md` — el procedimiento y la máquina tal como quedó.
> - `docs/03-infraestructura-produccion.md` — qué se compró y por qué.
>
> ### Histórico
> - `docs/HANDOFF.md` — **DIARIO DE SESIONES.** En qué iba esto, qué quedó a medias y con qué
>   continuar. Se anexa por arriba (lo más reciente primero). Léelo al empezar una sesión.
> - `docs/sprints/` — BITÁCORA por sprint: qué se construyó, por qué, cómo se
>   verificó y qué quedó pendiente. Es historia: envejece a propósito.
> - `docs/00-brief-crudo.md` — transcripción LITERAL de lo que dictó el cliente. Solo se ANEXA.
> - `docs/01-decisiones-preliminares.md` — acta de decisiones de la sesión de descubrimiento.
> - `docs/research/02-microlearning-y-tendencias.md` — investigación de producto (microlearning,
>   editor de tarjetas, gamificación, PWA, IA) con fuentes.
> - `docs/research/03-modelado-dominio-lms.md` — cómo modelan el dominio SAP SuccessFactors,
>   Docebo, Cornerstone, Absorb, Moodle, Open edX; 42 tablas de referencia.
> - `docs/research/04-normativa-colombiana.md` — qué exige la norma colombiana (SST, PESV,
>   SARLAFT, BASC, ISO, BPM, Habeas Data, firma electrónica) al registro de capacitación.
>
> Este CLAUDE.md es la síntesis gobernante. Ante conflicto, rige este documento; ante duda de
> POR QUÉ se decidió algo, consultar las fuentes de arriba.
>
> Proyecto INDEPENDIENTE de SAC-NEO (repo, despliegue y ciclo de vida propios). Comparte
> filosofía, stack y convenciones, no código.
>
> EN CONSTRUCCION: `docs/modulos/desempeno.md` — evaluacion de desempeno. El servidor esta hecho
> (siete tablas, permisos, API completa y probada); faltan las pantallas y las cuatro preguntas al
> cliente para sembrar su contenido real.
>
> COMO SE DESPLIEGA: `docs/04-despliegue-piloto.md` — el procedimiento del piloto a costo cero
> (una maquina, un `docker compose`, portable a cualquier proveedor) y que cambia al pasar al VPS
> de pago. La decision de fondo y los precios, en `docs/03-infraestructura-produccion.md`.
>
> ANTES de tocar Docker o puertos: `docs/02-aislamiento-proyectos.md` — tabla de recursos
> reservados por proyecto (compose `name:`, contenedores, volúmenes, puertos, roles de DB) para
> que SAC-NEO y NEO PULSE nunca se pisen en la máquina de desarrollo.

---

## 0. Estado del Proyecto

**Fase actual:** Construcción. Sprints 0 a 4 terminados; entre el 4 y el 5 se están cerrando
huecos del contenido y la entrega (medios por URL firmada, medición de YouTube, actualizar una
convocatoria a la versión nueva, presentaciones convertidas a diapositivas). Ver `docs/HANDOFF.md`.

**Completado:**
- [x] Brief del cliente capturado (3 bloques)
- [x] Investigación de producto, dominio y normativa (3 informes con fuentes)
- [x] Modelo conceptual del dominio adoptado y ratificado por el cliente
- [x] Decisiones estructurales confirmadas (este documento, secciones 2 y 10)
- [x] Documento maestro v1.0
- [x] Decisiones #31-#34 cerradas (nombres, subdominio por tenant, cargo único, español único)
- [x] **Sprint 0** — fundaciones: monorepo, schema (58 modelos), RLS verificado, auth por subdominio
- [x] **Sprint 1** — administración: catálogos, personas + carga masiva, aprobaciones, notificaciones,
      sistema de diseño Pulso (`.claude/skills/pulse-ui`)
- [x] **Sprint 2** — catálogo formativo: versionado copy-on-publish inmutable, lecciones en tarjetas
      con editor y vista previa móvil, banco de preguntas versionado, constructor de exámenes,
      almacenamiento con validación por firma binaria. Infraestructura de producción decidida
      (`docs/03-infraestructura-produccion.md`)
- [x] **Sprint 3** — entrega de la formación: audiencias dinámicas con historia, requisitos y motor
      de obligaciones por rondas (ON_HIRE previo al ingreso, recurrencia, vencidas, retiro al salir
      de la audiencia), matriz cargo × actividad, convocatorias con proyectados derivados y
      congelados, y plan anual con cumplimiento y cobertura aislados (`docs/sprints/03-*.md`)
- [x] **Sprint 4** — experiencia del aprendiz: superficie propia móvil-first (grupo `(learner)`),
      reproductor de tarjetas a pantalla completa con telemetría tolerante a señal intermitente,
      exámenes con intentos y bloqueo, repetición espaciada + sesión de repaso diaria, racha
      privada y puntos, PWA instalable con service worker propio (cache + cola de reenvío en
      IndexedDB), cadencia de píldoras con tope semanal, y cierre del ciclo ejecución → obligación
      → cobertura del plan (`docs/sprints/04-*.md`)
- [x] **Entre el 4 y el 5** — archivos servidos por URL firmada, medición real de los videos de
      YouTube, la convocatoria puede apuntar a la versión vigente, la **presentación** como tipo
      de contenido propio, y el **reproductor con chrome propio** (carril plegable, índice de la
      formación e información de la pieza). Decisiones #43 a #51; diario en `docs/HANDOFF.md`

**Pendiente de confirmar con el cliente:**
- [ ] Validar con Transprensa: contenido exacto de la constancia/certificado y firmantes
- [ ] Confirmar si Transprensa compra contenido SCORM hoy (decide si el runtime entra en F2)
- [ ] Confirmar umbral SARLAFT aplicable (Res. 4607/2026) contra la Circular Única
- [ ] Event Storming + PRD + OpenAPI + ADRs formales (mismo pipeline SDD de SAC-NEO)

---

## 1. Visión del Producto

Plataforma SaaS multi-tenant de formación corporativa que centraliza y digitaliza inducciones,
reinducciones, plan anual de capacitación, capacitaciones extraordinarias y microlearning
(píldoras), con evaluaciones, encuestas, certificados verificables, reportes de cumplimiento y
evidencia que resiste auditoría (SG-SST, PESV, BASC, SARLAFT, BPM, ISO).

**Dos experiencias, un motor:**
- **Administración (escritorio):** catálogo formativo, plan anual, convocatorias, asignaciones
  por regla, banco de preguntas, certificados, reportes e indicadores de cumplimiento.
- **Usuario final (móvil primero):** PWA instalable; lecciones en tarjetas tipo stories de 3-7
  minutos; repetición espaciada de lo que falló; racha personal privada; sus pendientes,
  vencimientos y certificados. Funciona con cobertura intermitente (conductores en carretera).

**Principios de producto (derivados de la investigación):**
1. La unidad de contenido es la TARJETA; una lección es una pila de 5-15 tarjetas. No existe
   "subir un curso": existe crear una lección.
2. Un PDF nunca es una lección. Es fuente para generar tarjetas (IA + revisión humana) o
   material de consulta adjunto.
3. La completitud NO es la métrica: se mide conocimiento por tema/área, retención a 7/30 días y
   tiempo-en-pieza (con detección de "click siguiente" anómalo).
4. Todo registro de formación es EVIDENCIA legal: inmutable, versionado, firmado
   electrónicamente, retenido 20 años tras el retiro (SST) y exportable para el auditor.
5. Nada hardcodeado por cliente: toda diferencia entre tenants es dato (catálogos, settings,
   rótulos, branding), nunca `if (tenant === 'X')`.

**Usuarios del sistema:**

| Rol | Función |
|---|---|
| **Superadmin** (NEO IO) | Operación de la plataforma: tenants, planes, soporte. No ve datos de negocio salvo soporte autorizado |
| **Admin** | Control total del tenant: configuración, catálogos, usuarios, todo el contenido y reportes |
| **Analista** | Gestiona la formación de SU área/proceso. Sus cambios sobre contenido publicado requieren aprobación del Admin con justificación (flujo de aprobaciones + notificaciones) |
| **Instructor** | Dicta convocatorias: toma asistencia, firma actas, califica preguntas manuales de sus sesiones (es un permiso, no exige rol aparte) |
| **Usuario final** | Consulta y realiza lo asignado: inducciones, capacitaciones, píldoras; ve sus certificados y vencimientos |

---

## 2. Modelo Conceptual del Dominio (LA decisión estructural)

Cinco capas + dos entidades transversales. Cada capa responde UNA pregunta distinta. Este es el
patrón de SAP SuccessFactors / Docebo / Cornerstone, ratificado por el cliente.

```
ACTIVIDAD FORMATIVA (activities)          ¿QUÉ se aprende?
  Catálogo reutilizable por años. Tipo parametrizable por tenant.
  │
  └── VERSIÓN (activity_versions)         ¿Qué vio EXACTAMENTE la persona?
      Contenido + evaluación congelados al publicar (copy-on-publish, INMUTABLE).
      │
      └── CONVOCATORIA (offerings)        ¿CUÁNDO, dónde, cómo, con quién?
          Evento con fecha/instructor/lugar/proyectados, o permanente (autoservicio),
          o híbrida (ambas condiciones).
          │
          ├── ASIGNACIÓN (assignments)    ¿QUIÉN tiene la OBLIGACIÓN y por qué regla?
          │   Existe sin participación. Estado clave: "obligado sin inscribir".
          │   Fuentes: manual | regla de audiencia | plan | requisito recurrente.
          │
          └── EJECUCIÓN (enrollments)     ¿Qué OCURRIÓ con Usuario 1 en esa convocatoria?
              inscrito → asistió → progresó → terminó → aprobó/reprobó. Nota final.
              │
              └── INTENTOS (attempts)     ¿Qué ocurrió en CADA evaluación?
                  Qué preguntas cayeron, en qué orden, qué respondió, qué sacó.

PLAN DE CAPACITACIÓN (training_plans)     ¿Qué se PLANEÓ para el año?
  Entidad empresarial PROPIA (no un tipo de actividad). Sus renglones REFERENCIAN
  convocatorias planificadas; el plan no posee la actividad.

REQUISITO RECURRENTE (assignment_rules)   ¿Qué obligación está VIGENTE en el tiempo?
  "Reinducción cada 12 meses", "todo ingreso hace la inducción general", "el carné de
  manipulación vence al año". Un motor las evalúa y GENERA asignaciones.
```

### Reglas de oro del modelo (irrompibles)

1. **Asignación ≠ Inscripción.** Se enlazan (`assignment.completed_enrollment_id`) cuando la
   ejecución satisface la obligación; jamás se fusionan.
2. **Métricas del plan CONGELADAS.** Se calculan exclusivamente de ejecuciones nacidas del plan
   (`assignment.source = PLAN`). El que ingresó en agosto no hace la convocatoria de marzo ni
   aparece como incumplido del plan: su formación nace de la regla de ingreso (asignación
   individual, medida aparte). Capacitaciones extraordinarias y píldoras tampoco tocan el plan.
3. **Proyectados se DERIVA y se congela.** Al publicar la convocatoria, el sistema calcula los
   proyectados desde la regla de asignación (cargos/áreas/regionales destino) y los congela.
   Ajuste manual solo con justificación auditada.
4. **Versiones publicadas son INMUTABLES.** Editar = nueva versión (borrador → publicar). La
   ejecución histórica apunta a la versión que la persona realmente cursó. Política de migración
   al publicar: completados intactos (siempre); en progreso terminan en la vieja o reinician en
   la nueva; no iniciados pasan a la nueva (configurable).
5. **Historia, nunca borrado.** `audience_members` guarda joined_at/left_at; las asignaciones
   retiradas se marcan (WITHDRAWN_LEFT_AUDIENCE), no se borran; las concesiones de certificación
   son una fila por ronda. Las cuatro preguntas letales de auditoría — qué vio, qué respondió,
   qué se le exigía y si estaba vigente en una fecha — se responden con un SELECT.
6. **El motor es COMÚN a todos los tipos.** Inducción general, específica, reinducción,
   capacitación del plan, extraordinaria y píldora comparten contenido, progreso, evaluación,
   encuesta, certificado y auditoría. Lo que cambia por tipo es configuración.

### Tipos de actividad (parametrizables por tenant, tabla `activity_types`)

Seed Transprensa (otro tenant crea los suyos sin código):

| Código | Rótulo UI | Comportamiento configurado |
|---|---|---|
| INDUCCION_GENERAL | Inducción general | Obligatoria a todo ingreso, previa al inicio de labores (D1072), autoservicio |
| INDUCCION_ESPECIFICA | Inducción específica | Asignada por CARGO (matriz cargo → actividades) |
| REINDUCCION | Reinducción | Recurrente (cada N meses, parametrizable) |
| PLAN | Capacitación del plan | Solo vive dentro de un plan anual; métricas de plan |
| EXTRA | Capacitación extraordinaria | Fuera del plan; asignable a usuario/cargo/área/regional; métricas propias |
| MICROLEARNING | Píldora | 3-7 min, tarjetas; se le recuerda en su horario a quien la deja pendiente («Recordarla en su horario», `isMicro`). El repaso espaciado NO depende del tipo: se alimenta de las preguntas falladas en cualquier evaluación |
| RECERTIFICACION | Recertificación | Por cargo, jornada con fecha, vuelve cada 12 meses desde que se cumplió; registra el certificado del tercero que la dicta (Decisión #154) |

Cada tipo configura: icono/color, obligatoriedad, forma de asignación por defecto, si genera
certificado, si exige evaluación y/o encuesta, recurrencia por defecto, si participa del plan.

---

## 3. Reglas de Negocio Fundamentales

### 3.1 Multi-tenant y parametrización total

```
Todo por tenant, configurable desde UI, sin deploy:
  - Identidad: nombre, NIT, logo, colores (tema de marca), textos institucionales.
  - Reglas de negocio: nota mínima de aprobación (Transprensa: 90%), intentos máximos por
    defecto, espera entre intentos, vigencias, cadencia de píldoras, tope de notificaciones.
  - Rótulos de UI: fijos en español en F1 ("Actividad formativa", "Convocatoria", "Plan de
    capacitación"); el rótulo por tenant queda previsto en settings SIN UI (Decisión #31).
  - Catálogos propios (3.2). Plantillas de certificado propias. Templates de notificación.
Resolución en cascada con snapshot: default plataforma → override tenant → override actividad →
SNAPSHOT en la versión publicada. Cambiar el setting NO reinterpreta exámenes ya rendidos.
```

### 3.2 Catálogos por tenant (todos CRUD desde UI, `UNIQUE(tenant_id, code)`)

**Área vs. Proceso** (Decisión #57), porque se parecen y no son lo mismo:

| | Área | Proceso |
|---|---|---|
| Responde | ¿Dónde trabaja esta PERSONA? | ¿De qué trata esta CAPACITACIÓN? |
| Cuelga de | `users.area_id` | `activities.process_id` |
| Ejemplo | Logística, Comercial, SGI | SST, PESV, SARLAFT, BASC |
| Anida | sí (`areas.parent_id`) | vía su área (`processes.area_id`) |

Un proceso pertenece a un área: SARLAFT y SST cuelgan de SGI y siguen teniendo responsables
distintos. Por eso el alcance sobre un ÁREA alcanza todos sus procesos (la jefatura de SGI ve cómo
va todo lo suyo) y el alcance sobre un PROCESO alcanza solo ese (el de SARLAFT no ve SST).

```
areas          Unidad organizacional de PERSONAS (Logística, Comercial, Gestión Humana...).
processes      Sistema de gestión / proceso que ORIGINA la formación. Seed Transprensa:
               SGI | LOGISTICA | SST | PESV | SEGURIDAD | GESTION HUMANA | SAC | COMERCIAL |
               CONTABILIDAD | CONTROL INTERNO | SARLAFT | COMPRAS | EXCELENCIA DEL SERVICIO.
               Cada proceso tiene responsable (jefe) y área a cargo. PERSONA pertenece a ÁREA;
               ACTIVIDAD pertenece a PROCESO. Son catálogos DISTINTOS.
job_titles     Cargos (Conductor, Auxiliar de bodega, Analista SST...).
job_title_types Tipos de cargo (Administrativo, Operativo, Comercial...).
services       Servicios del negocio (Almacenamiento, Masivo, Paqueteo).
regionals      Regionales/sedes.
norms          Normas aplicables (BASC, Res. 2674/2013 BPM-HACCP, Trinorma, RES-PESV, N/A).
               Una actividad puede tributar a VARIAS normas (activity_norms N:M).
activity_types Tipos de actividad formativa (sección 2).
executed_by    Ejecutada por: PROPIOS | TEMPORALES | ARL | EPS | OTROS (+ texto libre si OTROS).
```

### 3.3 Usuarios y acceso

```
IDENTIDAD Y LOGIN
  - Login por CÉDULA o correo, indistinto. La cédula es la llave estable; el correo (personal al
    inicio, corporativo después) es canal de notificación y recuperación. Cambiarlo (admin o el
    propio usuario en su perfil) NO rompe cuenta ni histórico.
  - Alta con: nombre, tipo+número de documento, teléfono, correo (personal o corporativo),
    cargo, área, regional, FECHA DE INGRESO (hired_at — dispara inducción previa al inicio),
    forma de vinculación (DIRECTO | CONTRATISTA | TEMPORAL | EN_MISION — la inducción SST cubre
    a todos, D1072 art. 2.2.4.6.11) y actor vial opcional (PESV Paso 10).
  - Contraseña inicial generada automática segura (patrón cédula + caracteres aleatorios).
    Cambio OBLIGATORIO en primer ingreso. El admin puede forzar cambio a petición.
  - Carga masiva desde archivo (XLSX/CSV): plantilla descargable, validación por fila, reporte
    de errores, sin bloquear las filas buenas.
  - Al activar la cuenta el usuario acepta: (a) autorización de tratamiento de datos (Habeas
    Data, versión de política registrada) y (b) ACUERDO DE USO DE FIRMA ELECTRÓNICA
    (D2364/2012 art. 5) — esto blinda probatoriamente asistencias y evaluaciones.

ROLES (autorización SIEMPRE por permisos, nunca por nombre de rol en el código)
  - Superadmin: plataforma (tenants, planes). Fuera del RBAC del tenant.
  - Admin: control total del tenant.
  - Analista: gestión de formación de su(s) área(s)/proceso(s) asignados. Sus EDICIONES sobre
    contenido publicado o convocatorias generan una SOLICITUD DE APROBACIÓN al Admin con
    justificación (approval_requests + notificaciones). Crear borradores no requiere aprobación;
    publicar/modificar lo publicado sí.
  - Usuario final: realiza lo asignado, consulta su historial y certificados.
```

### 3.4 Contenido formativo

```
Una VERSIÓN de actividad se compone de ÍTEMS ordenados (activity_contents):
  LESSON     Lección de tarjetas (el formato principal; editor propio, sección 3.5)
  PRESENTATION Presentación (PDF/PPT/PPTX/ODP) CONVERTIDA a una imagen por diapositiva y
             reproducida dentro del producto: se registra qué diapositiva vio y cuánto tiempo.
             Se completa viéndolas TODAS (decisión #47)
  VIDEO      Subido (R2) o embebido YouTube/Vimeo; registra % visto; puede exigirse completo
  DOCUMENT   Material de APOYO (manual, política, instructivo) en visor, con la confirmación de
             lectura de la persona y nada más. NUNCA publicable como lección
  ASSESSMENT Evaluación (sección 3.6). Se rinde APARTE, a pantalla completa (decisión #50)
  SURVEY     Encuesta (sección 3.8)
  SCORM      Paquete de terceros — schema-ready desde F1, runtime en F2 (solo SCORM 1.2
             single-SCO, con librería tipo scorm-again; jamás SCORM como formato de autoría)
  LINK       Recurso externo
Cada ítem: is_required, display_order, config JSONB (p. ej. min_watch_pct).
Completar la actividad = criterio configurable (todos los requeridos + aprobar evaluación).
```

### 3.5 Editor de lecciones (tarjetas) y píldoras

```
Lección = pila de 5-15 tarjetas swipeables (patrón 7taps / SC Training). Editor con vista previa
de celular SIEMPRE visible. Bloques Fase 1:
  TEXTO+IMAGEN | VIDEO CORTO (tope 3 min, advertencia a los 90 s) | QUIZ (refuerzo, no nota) |
  FLIP CARD (frente/reverso) | ENCUESTA rápida | PALABRA FALTANTE (arrastrar)
Fase 2: HOTSPOT sobre imagen, EMPAREJAR. Fase 3+: role-play IA.

PÍLDORA (MICROLEARNING): actividad de tipo MICROLEARNING cuyo contenido es UNA lección de 3-7
minutos + 3-5 preguntas. Asignable a usuario/cargo/área/regional. Alimenta:
  - REPETICIÓN ESPACIADA (motor determinista 2-7-14-30 días): las preguntas falladas reingresan
    a la cola de repaso del usuario con mayor frecuencia; las dominadas salen (test out). La
    "sesión de repaso" del día se arma automáticamente (3-5 min).
  - CADENCIA gobernada por el sistema: 2-3 píldoras/semana por defecto (configurable por
    tenant); diaria solo en la primera semana de onboarding; tope duro de notificaciones.
  - RACHA personal PRIVADA (unidad = lección completada; 1-2 protectores de racha) y puntos por
    logro real. PROHIBIDO: ranking individual público, badges por login, moneda virtual.
  - F2: retos COLECTIVOS por área con metas de equipo.

IA (F1, con humano en el circuito SIEMPRE):
  - Generar borrador de tarjetas y banco de preguntas desde un documento subido (política,
    procedimiento, manual). El admin/analista edita y aprueba; NUNCA se publica sin revisión.
  - Generación de distractores plausibles para preguntas.
  - F3+: tutor conversacional (la evidencia 2026 dice que aún rinde mejor en demo que en
    producción; no antes de pilotar).
```

### 3.6 Evaluaciones

```
- BANCO DE PREGUNTAS por tenant, en categorías, con VERSIONADO de pregunta (editar = versión
  nueva; los intentos históricos referencian la versión servida).
- Tipos F1: selección única, múltiple, verdadero/falso, abierta con calificación manual.
- El examen define secciones FIJAS y/o ALEATORIAS ("toma N de la categoría X"); baraja preguntas
  y opciones POR INTENTO. Cada intento MATERIALIZA su selección (attempt_questions): permite
  recalificar si una pregunta resulta defectuosa y defender impugnaciones.
- Nota mínima: cascada tenant → actividad → snapshot en versión (Transprensa: 90%).
- INTENTOS LIMITADOS configurables (tenant/actividad) con espera opcional entre intentos.
  Política de nota con múltiples intentos: MÁS ALTA (default) | ÚLTIMO | PRIMERO | PROMEDIO.
- Al agotar intentos: la ejecución queda BLOQUEADA (estado FAILED), se notifica al analista del
  proceso y al jefe del área para refuerzo, y queda visible como no conforme en el reporte de
  cumplimiento. El refuerzo/rehabilitación es una acción explícita auditada.
- Calificación manual: intento en PENDING_MANUAL; se registra quién calificó y cuándo.
- Política de revisión configurable: qué ve el usuario tras el intento (crítico con banco
  reutilizado).
- Anti "click siguiente": tiempo mínimo por tarjeta/pregunta y detección de completitud en
  tiempo anómalo (marca para revisión, no bloquea).
```

### 3.7 Convocatorias, asistencia y firma

```
CONVOCATORIA (offering) de una versión publicada:
  - PRESENCIAL: evento con fecha, hora inicio/fin, INTENSIDAD desglosada teórica/práctica
    (exigencia PESV; suma para las 10 h/año de BPM), lugar, instructor (filtrado por usuarios
    del área del proceso), ejecutada_por, cupo, PROYECTADOS (derivados y congelados al
    publicar), observaciones.
  - VIRTUAL AUTOSERVICIO: convocatoria permanente (ventana de fechas opcional, sin asistencia
    física). Métricas: asignados → iniciaron → completaron → aprobaron.
  - JORNADA CON FECHA · INSCRIPCIÓN ABIERTA (`HYBRID`, Decisión #198): una o varias jornadas y cada
    persona elige la suya; la citación es `EVENT`. El sentido original de HYBRID («parte presencial +
    parte virtual») ya no se usa.
  - En los tipos «Disponible: sin sesión» la convocatoria la crea la plataforma al publicar; su
    periodo (desde / hasta) es opcional y se define en la tarjeta «Disponibilidad» (Decisión #199).

ASISTENCIA (evidencia de auditoría), tres mecanismos combinables por convocatoria:
  1. Lista digital del instructor: presente / ausente / justificado sobre los asignados. CONSTRUIDO
     el 2026-09-05 (Decisión #157): `attendance_records` con `method: INSTRUCTOR`.
  2. Código QR de sesión (rotativo, con vencimiento): el asistente lo escanea desde su celular;
     queda usuario autenticado + sello de tiempo exacto. CONSTRUIDO el 2026-09-08
     (`asistencia-en-sala.service.ts`, `method: QR`). **Rota cada 90 segundos** — un código fijo se
     fotografía y se manda al grupo, y quien está en su casa marca asistencia a una jornada a la que
     no fue— y se puede **dictar en voz alta**: seis caracteres sin parecidos (nada de 0/O ni 1/I/L),
     porque siempre hay alguien con la cámara rota y ese es justo el que se queda sin constar.
  3. Firma en pantalla del asistente: se captura y almacena como imagen; el sistema genera el
     ACTA de la sesión (PDF) con la lista, firmas y metadatos. CONSTRUIDO el 2026-09-08
     (`acta-de-sesion.service.ts`, `method: SIGNATURE`). La **huella del acta** es SHA-256 de lo que
     el acta AFIRMA —quién, cuándo, quién asistió con qué estado y firma— y no de los bytes del PDF,
     que cambian con la fecha de generación: así dos copias del mismo contenido tienen la misma
     huella. Volver a generarla NO pisa la anterior, porque un acta es un documento con fecha.
     Con ellos llegó `attendance:sign`, que es de TODO usuario autenticado y solo sobre lo SUYO.
  Los tres escriben en la MISMA tabla y solo cambian de `method`, que es lo que permite construir
  el segundo y el tercero sin tocar lo que ya funciona.

  NI POR EL `kind` NI POR LA MODALIDAD: SE PREGUNTA (2026-09-06, Decisión #158). Aquí ponía
  "asistencia PRESENCIAL". Se ató al `kind` y lo rompió una capacitación del plan con fecha pero
  virtual y con contenido; se ató a la modalidad y lo rompió una capacitación que dicta la ARL por
  videollamada en vivo. La respuesta depende de cómo se dictó ESA sesión, así que la convocatoria lo
  dice (`closes_by_attendance`) con el defecto puesto por su modalidad: presencial e híbrida por
  lista, virtual por plataforma. Una `PERMANENT` nunca lleva lista, se marque lo que se marque.
  Validez legal (Ley 527/1999 + D2364/2012): login individual + sello de tiempo + registro
  inmutable + acuerdo de firma electrónica aceptado en el alta. La firma manuscrita digitalizada
  se trata como dato biométrico (autorización explícita, Habeas Data).
  El acta física escaneada puede adjuntarse como documento complementario.
```

### 3.8 Encuestas y evaluación de eficacia (Kirkpatrick en producto)

```
Nivel 1 REACCIÓN: encuesta de satisfacción al terminar (plantillas por tenant).
Nivel 2 APRENDIZAJE: la evaluación (3.6); pre-test opcional para comparar.
Nivel 3 COMPORTAMIENTO: EVALUACIÓN DE EFICACIA DIFERIDA — a N días de completar (configurable),
  el JEFE del participante recibe un instrumento corto (¿aplica lo aprendido?); resultado
  registrado con evaluador y fecha; si es negativa dispara acción de refuerzo (asignación).
Nivel 4 RESULTADOS: vía indicadores (accidentalidad, siniestralidad) — fuera del producto F1.
Cada actividad configura: ninguna | satisfacción | eficacia | ambas.
```

### 3.9 Certificados y constancias

```
- El certificado es un REGISTRO, no un PDF: a quién, qué (actividad + versión), nota, fecha,
  vigencia, plantilla usada, número de serie. El PDF se renderiza UNA vez (HTML → PDF con
  Playwright) y se guarda como artefacto INMUTABLE en R2 (cambiar la plantilla después no
  altera lo emitido).
- Numeración por serie tenant/año: CERT-2026-000123 (sequence_counters con FOR UPDATE).
- CÓDIGO DE VERIFICACIÓN público aleatorio NO adivinable (nunca el consecutivo) + QR en el PDF
  → página pública /verificar/{codigo}: VÁLIDO | REVOCADO | VENCIDO + datos mínimos.
- REVOCACIÓN con motivo (emitido por error, fraude); la página pública refleja el estado actual.
- Plantilla por tenant: HTML con placeholders, logo, colores, 1-2 firmantes (imagen de firma +
  nombre + cargo), VERSIONADA; el certificado registra qué versión usó.
- CONTENIDO MÍNIMO (consenso de auditoría CO): identificación completa del participante (con
  cargo, área y vinculación), tema y temario (snapshot), tipo de actividad, fecha, intensidad
  horaria (teórica/práctica), modalidad, lugar, capacitador con perfil/idoneidad, resultado de
  evaluación, consecutivo, y vínculo al programa anual que la origina.
- CONSTANCIA DE SESIÓN (acta): lista de participantes con firmas y metadatos, exportable.
- Certificaciones con VIGENCIA (certifications + grants por ronda): "manipulación de alimentos
  vence al año", "reinducción cada 12 meses". Estados vigente | por vencer | vencido CALCULADOS
  de valid_until. El worker dispara la renovación (nueva asignación) al entrar en ventana, con
  avisos a 60/30/7 días al empleado y su jefe. Anclaje por finalización (+N meses) O fecha fija
  anual — ambos.
```

### 3.10 Plan de capacitación anual

```
training_plans: año, nombre, objetivo, META (% de cumplimiento), alcance, estado (BORRADOR → APROBADO → ACTIVO →
CERRADO), aprobado por/fecha. ENTIDAD EMPRESARIAL PROPIA.
UNO POR AÑO (Decisión #71): UNIQUE(tenant, año). El AÑO identifica el plan; el nombre es rótulo
corregible. Los planes SST/PESV/BASC son la VISTA POR PROCESO del mismo plan, no planes aparte.
Un tipo con participates_in_plan NO entra solo al plan: la ficha de la formación dice si está o no
en el plan del año y ofrece programarla (crea convocatoria + renglón en un acto). El MES lo decide
el analista, así que no se automatiza; lo que no puede pasar es que el paso sea mudo.
LA META es un PORCENTAJE (goal_pct, 1..100), no texto: se mide contra el cumplimiento y por eso el
indicador puede decir "faltan 28 puntos" en vez de dejar un 62% sin referencia.
El plan CERRADO que nunca obligó a nadie SÍ se borra (no es evidencia, es un ensayo, y con un plan
por año bloquearía el año entero). El que sí obligó no se borra: se REABRE (CERRADO → EN EJECUCIÓN)
con motivo auditado. Reabrir deja rastro; borrar no.
CANCELAR un renglón RETIRA sus obligaciones abiertas (WITHDRAWN_PLAN_ITEM_CANCELLED): se retiran,
no se borran, porque a esa gente se le anunció la formación. Lo ya empezado no se toca.
plan_items: renglones que REFERENCIAN convocatorias planificadas (mes programado, proyectados
congelados). El plan no posee actividades; reprogramar o partir una convocatoria en dos sedes no
reescribe el plan.
EDICIÓN DEL PLAN VIVO (Decisión #55): en BORRADOR se agrega y se quita libremente. APROBADO/ACTIVO
admite AGREGAR jornadas con justificación (nacen obligando) y REPROGRAMAR el mes (marca
RESCHEDULED); no admite BORRAR renglones —eso es CANCELAR—. CERRADO no admite nada.
Los proyectados congelados se AJUSTAN con motivo auditado (Decisión #56), nunca en línea.
MÉTRICAS DEL PLAN (independientes por definición):
  - Cumplimiento del programa = convocatorias ejecutadas / programadas x 100.
  - Cobertura = capacitados / proyectados x 100 (por convocatoria, por proceso, por mes).
  - Congeladas frente a: ingresos tardíos, extraordinarias, píldoras, inducciones (regla de
    oro 2 de la sección 2). Es el indicador que verifica el ítem 1.2.1 de la Res. 0312.
El plan filtra por proceso/sistema de gestión: el plan SST, el plan PESV y el plan BASC son
vistas del mismo plan anual etiquetadas por proceso, exportables por separado para cada auditor.
```

### 3.11 Cumplimiento normativo (qué debe evidenciar el producto)

| Norma | Exigencia | Respuesta del producto |
|---|---|---|
| D1072/2015 art. 2.2.4.6.11 | Inducción PREVIA al inicio de labores, a todos (cualquier vinculación); reinducción periódica | `hired_at` + regla de ingreso; alerta si la inducción no está completa antes de la fecha; recurrencia de reinducción |
| D1072/2015 art. 2.2.4.6.13 | Registros de capacitación SST retenidos 20 AÑOS tras el retiro; se admite electrónico | Retención por tipo de registro con base legal; sin borrado físico; anonimización selectiva que PRESERVA el registro formativo |
| Res. 0312/2019 ítems 1.2.1-1.2.2 | Programa anual + soportes; lista de participantes de inducción/reinducción | Plan anual + indicadores ejecutadas/programadas y cobertura + actas exportables |
| PESV Res. 40595/2022 Paso 10 | Plan anual de formación por ACTOR VIAL, intensidad teórica/práctica, competencia documentada de 9 roles | Campo actor vial en usuario; intensidad desglosada; matriz de competencia cargo vs formación real |
| SARLAFT (Res. 2328/2025, 4607/2026) | Capacitación anual, constancias con asistentes/fechas/temas | Actividad recurrente anual etiquetada SARLAFT + constancias |
| BASC V6:2022 | Programa anual documentado + evaluación anual de eficacia | Plan etiquetado BASC + flujo de eficacia (3.8) |
| ISO 9001/45001/14001 cl. 7.2-7.3 | Competencia, evaluación de eficacia, información documentada | Matriz de competencia + eficacia diferida + historial por persona |
| Res. 2674/2013 art. 12 (BPM) | 10 horas/año por manipulador; plan continuo; idoneidad del capacitador | Acumulador de horas por persona/norma/año + vigencia anual del carné + perfil del capacitador adjuntable |
| Ley 1581/2012 + D1377/2013 | Autorización, política, derechos del titular, datos sensibles | Consentimiento versionado en el alta; firma digitalizada como biométrico; flujo de consultas/reclamos; contrato Responsable-Encargado |
| Ley 527/1999 + D2364/2012 | Validez de firma electrónica | Acuerdo de firma en el alta + sello de tiempo + hash + log inmutable |

### 3.12 Notificaciones

```
Fase 1: EMAIL (Resend) + in-app (WebSocket). Outbox transaccional (notifications con status
PENDING escrito en la MISMA transacción del cambio de dominio).
Eventos: asignación nueva, recordatorio de vencimiento (60/30/7 días), inducción incompleta
antes del ingreso, intentos agotados (a analista + jefe), solicitud de aprobación (a admin),
resultado de aprobación (a analista), convocatoria próxima (a proyectados e instructor),
eficacia pendiente (a jefe), certificado emitido.
Nudges de píldoras: adaptativos por comportamiento (solo a inactivos, en su franja horaria
histórica), con TOPE semanal por usuario. Jamás calendario fijo masivo.
Fase 2: WhatsApp Business (canal natural del personal operativo; la investigación LATAM muestra
completitud altísima entregando por WhatsApp).
```

---

## 4. Metodología de Desarrollo

La misma que probó SAC-NEO — **SDD + DDD-lite + Vertical Slice + ADR + API-first**:

```
SDD gobierna: especificación antes que código (este documento → Event Storming → PRD → OpenAPI → ADRs).
DDD-lite: bounded contexts = Identidad y Acceso | Catálogo Formativo | Ejecución y Asignación |
          Evaluaciones | Cumplimiento y Certificación | Plan Anual | Engagement (píldoras,
          repetición, racha) | Notificaciones | Auditoría | Plataforma (tenants).
Vertical Slice: cada caso de uso es un slice autónomo (command + handler + query + spec).
Zod = FUENTE ÚNICA de tipos (packages/shared); OpenAPI se GENERA (zod-to-openapi). Sin DTOs duplicados.
ADRs para toda decisión estructural. Conventional Commits. main siempre deployable.
```

Sin microservicios (equipo pequeño; módulos NestJS desacoplados extraíbles después). Sin Event
Sourcing (audit JSONB + learning_events dan el beneficio). Sin Clean Architecture ceremonial.

---

## 5. Stack Tecnológico

Heredado de SAC-NEO (probado en producción por este equipo), con las adiciones propias de un LMS:

### Frontend
| Tecnología | Razón |
|---|---|
| Next.js 14+ App Router | SSR, layouts, auth server-side |
| TypeScript 5+ strict | Sin `any`, end-to-end |
| TailwindCSS + shadcn/ui | Sistema de diseño; tema de marca POR TENANT (CSS variables) |
| TanStack Query 5 + Zustand | Server state + client state |
| React Hook Form + Zod | Formularios y validación compartida |
| Recharts | Dashboard de indicadores |
| **PWA (next-pwa / service worker propio)** | Instalable, offline-first: cachea lecciones asignadas, cola de sincronización de resultados al reconectar |
| **Player de tarjetas propio** | Swipe, mobile-first, telemetría de tiempo-en-tarjeta |

### Backend
| Tecnología | Razón |
|---|---|
| NestJS 10+ | DI, Guards, módulos |
| Prisma 5+ + PostgreSQL 15+ | ORM type-safe; RLS; JSONB para settings/reglas |
| Redis 7+ + BullMQ 5+ | Cache, colas: RequirementWorker (recurrencia/vencimientos), AudienceWorker (reevaluación de audiencias), ReviewWorker (repetición espaciada), NotifyWorker, RetentionWorker |
| Passport.js (JWT RS256) | Access 15 min + refresh httpOnly con rotación |
| Multer + Sharp | Media de tarjetas (imágenes optimizadas) |
| **Playwright (server)** | Render de certificados y actas HTML → PDF |
| Handlebars + Resend | Templates y envío de email |
| **API Claude (AIAdapter)** | Generación de borradores de tarjetas/preguntas desde documentos (humano aprueba) |

### Infraestructura
| Componente | Tecnología |
|---|---|
| Storage | Cloudflare R2 (videos, media, PDFs de certificados, firmas) |
| Monorepo | Turborepo (`apps/web`, `apps/api`, `packages/shared`) |
| CI/CD | GitHub Actions |
| Hosting | **VPS dedicado propio** (NO comparte nada con el entorno de SAC-NEO, que es piloto/demo). Todo el stack en Docker Compose sobre un VPS. Análisis y recomendación: `docs/03-infraestructura-produccion.md` — resumen: R2 obligatorio por el egress cero del video; VPS en Vultr/DigitalOcean Miami (mejor latencia a Colombia) o Hetzner Ashburn (mejor precio/potencia); AWS descartado por sobreprecio y egress |
| Monitoreo | Sentry + Betterstack |
| Video embebido | YouTube/Vimeo (F1); subido a R2 con streaming simple; transcoding en F2 si hace falta |

### Multi-tenancy: defensa en profundidad (idéntica a SAC-NEO, Decisión AR-01)
```
Capa 1 — Prisma Client Extension: fuerza where.tenant_id en toda lectura y lo setea en toda
         escritura. Un handler no puede "olvidar" el filtro.
Capa 2 — PostgreSQL RLS: políticas por tabla USING (tenant_id = current_setting('app.tenant_id')::uuid);
         el TenantInterceptor ejecuta SET LOCAL por request. Desde Fase 1, ANTES del riesgo.
Acceso por SUBDOMINIO por tenant (Decisión #32): transprensa.ascentio.app identifica el tenant
ANTES del login (necesario porque el login es por cédula, única solo dentro del tenant); el
branding carga desde la pantalla de login; cookies aisladas por subdominio. DNS wildcard.
```

---

## 6. Modelo de Datos Completo

Convenciones globales: toda tabla de datos lleva `tenant_id NOT NULL` (RLS) salvo las de
plataforma; `id UUID PK`, `created_at`; mutables agregan `version INT` (optimistic lock),
`updated_at`, `updated_by`; todo `code` es `UNIQUE(tenant_id, code)`; baja lógica (`active` /
`deleted_at`); históricos INMUTABLES (solo INSERT). En la UI nunca aparecen estos nombres:
aparecen los rótulos en español parametrizables.

### 6.1 Plataforma y tenants

```sql
tenants
  id, name, slug (unique), nit, timezone (America/Bogota), plan, active
  branding JSONB      -- logo_key, colores, textos institucionales
  settings JSONB      -- validado con Zod versionado: passing_score_default (Transprensa: 90),
                      -- max_attempts_default, retry_wait_hours, pill_cadence_per_week,
                      -- notification_weekly_cap, labels {activity: "Actividad formativa", ...},
                      -- efficacy_days_default, feature flags
```

### 6.2 Organización (catálogos)

```sql
areas               id, tenant_id, name, code, parent_id NULL, manager_user_id NULL, active
processes           id, tenant_id, name, code, responsible_user_id, area_id NULL, active
                    -- SGI | LOGISTICA | SST | PESV | ... (persona→área; actividad→proceso)
job_titles          id, tenant_id, name, code, job_title_type_id, active
job_title_types     id, tenant_id, name, code, active   -- Administrativo|Operativo|Comercial
services            id, tenant_id, name, code, active    -- Almacenamiento|Masivo|Paqueteo
regionals           id, tenant_id, name, code, active
norms               id, tenant_id, name, code, active    -- BASC|RES_2674|TRINORMA|RES_PESV|NA
                    -- + annual_hours_required INT NULL (BPM: 10 h/año)
```

### 6.3 Usuarios y acceso

```sql
users
  id, tenant_id, document_type (CEDULA|CE|PASAPORTE|NIT), document_number  -- UNIQUE(tenant, doc)
  full_name, phone
  email, email_kind (PERSONAL|CORPORATE)   -- login por documento O email; email = canal
  password_hash, must_change_password BOOLEAN, last_login, refresh_token_hash
  job_title_id, area_id, regional_id NULL
  hired_at DATE                    -- dispara inducción previa al inicio (D1072)
  employment_type                  -- DIRECTO | CONTRATISTA | TEMPORAL | EN_MISION
  road_actor NULL                  -- CONDUCTOR | MOTOCICLISTA | CICLISTA | PEATON | PASAJERO (PESV)
  terminated_at DATE NULL          -- ancla de la retención de 20 años (SST)
  habeas_data_consent_at, habeas_data_version
  esign_agreement_accepted_at, esign_agreement_version   -- acuerdo de firma electrónica (D2364)
  role_id, active, created_by, created_at, deleted_at

roles                    id, tenant_id, name, is_system    -- Admin, Analista, Usuario (seed)
permissions              id, code UNIQUE, category, description
role_permissions         role_id, permission_id
user_permission_overrides user_id, permission_id, granted BOOLEAN, set_by, set_at
analyst_scopes           user_id, process_id NULL, area_id NULL
                         -- qué procesos/áreas gestiona cada analista

user_import_batches      id, tenant_id, filename, storage_key, status, total/ok/failed, created_by
user_import_rows         batch_id, row_number, raw JSONB, status (OK|ERROR), error_detail, user_id NULL
```

### 6.4 Catálogo formativo

```sql
activity_types
  id, tenant_id, name, code, icon, color_hex, is_system, active, display_order
  config JSONB   -- requires_assessment, requires_survey, requires_efficacy, issues_certificate,
                 -- default_assignment_mode, default_recurrence_months NULL, is_micro,
                 -- participates_in_plan, requires_before_hire (inducción general)

activities                      -- "Actividad formativa" en UI
  id, tenant_id, code, name, description
  activity_type_id, process_id, responsible_user_id     -- responsable del proceso
  modality (PRESENCIAL|VIRTUAL|HIBRIDA)                 -- default; la convocatoria puede precisar
  current_version_id NULL, tags TEXT[]
  exigencia_al_publicar JSONB NULL   -- «Quiénes» ajustado ANTES de publicar en los tipos que se exigen
                                     -- solos; se aplica al publicar y se vacía (Decisión #199)
  active, version, updated_at, updated_by, deleted_at

activity_norms       activity_id, norm_id              -- N:M (tributa a varias normas)
activity_services    activity_id, service_id           -- alcance
activity_regionals   activity_id, regional_id
activity_job_titles  activity_id, job_title_id         -- "dirigido a (cargos)" por defecto

activity_versions               -- INMUTABLE al publicar (copy-on-publish)
  id, activity_id, version_number
  status (DRAFT|PUBLISHED|RETIRED), published_at, published_by
  passing_score INT              -- SNAPSHOT resuelto de la cascada (tenant→actividad)
  max_attempts INT, retry_wait_hours INT NULL
  completion_criteria JSONB, syllabus_snapshot JSONB   -- temario para constancias
  migration_policy (FINISH_OLD|RESTART_NEW|MOVE_NOT_STARTED) -- qué pasa con inscritos al publicar N+1
  estimated_minutes INT

activity_contents               -- ítems ordenados de la versión
  id, activity_version_id, type (LESSON|PRESENTATION|VIDEO|DOCUMENT|ASSESSMENT|SURVEY|SCORM|LINK)
  title, description NULL, display_order, is_required, config JSONB   -- min_watch_pct, min_seconds...
                                                       -- description: editorial, la lee quien cursa
  lesson_id NULL, content_package_id NULL, assessment_version_id NULL, survey_template_id NULL

lessons              id, tenant_id, title, estimated_minutes, status (DRAFT|PUBLISHED)
lesson_cards         id, lesson_id, card_type (TEXT_IMAGE|VIDEO_SHORT|QUIZ|FLIP|POLL|FILL_GAP)
                     display_order, payload JSONB, media_key NULL
                     -- F2: HOTSPOT | MATCH

content_packages     -- archivos y video; SCORM schema-ready (runtime F2)
  id, tenant_id, kind (FILE|VIDEO|PRESENTATION|SCORM_12|SCORM_2004), storage_key, original_name,
  mime_type, size_bytes, checksum, manifest JSONB NULL  -- inmutable; re-subir = paquete nuevo
                                                        -- PRESENTATION: manifest lista las diapositivas

activity_templates   id, tenant_id NULL (NULL = biblioteca NEO global), name, payload JSONB
                     -- "crear actividad desde plantilla"
```

### 6.5 Convocatorias y ejecución

```sql
offerings                        -- "Convocatoria" en UI
  id, tenant_id, activity_version_id, code
  kind (EVENT|PERMANENT|HYBRID)
  modality (PRESENCIAL|VIRTUAL|HIBRIDA)
  scheduled_date DATE NULL, start_time, end_time
  window_start DATE NULL, window_end DATE NULL          -- autoservicio / parte virtual
  intensity_theory_hours NUMERIC, intensity_practice_hours NUMERIC   -- desglose PESV/BPM
  instructor_user_id NULL, instructor_external_name NULL
  instructor_credential_key NULL                        -- idoneidad adjuntable (licencia SST...)
  executed_by (PROPIOS|TEMPORALES|ARL|EPS|OTROS), executed_by_other NULL
  location, regional_id NULL, capacity NULL
  projected_count INT, projected_frozen_at, projected_adjust_reason NULL  -- derivado y congelado
  session_code NULL, session_code_expires_at            -- QR de asistencia (rotativo)
  status (DRAFT|PUBLISHED|IN_PROGRESS|COMPLETED|CANCELLED), cancelled_reason
  observations, version, updated_at, updated_by
  convoca_a_nuevos BOOLEAN DEFAULT false   -- citacion: convoca cada hora a quien llegue a deberla (#202)

enrollments                      -- "Ejecución/Inscripción": qué ocurrió con la persona
  id, tenant_id, offering_id, user_id, activity_version_id   -- SNAPSHOT de versión
  assignment_id NULL
  status (ENROLLED|IN_PROGRESS|COMPLETED|PASSED|FAILED|WITHDRAWN|EXPIRED)
  enrolled_at, started_at, completed_at, final_score NUMERIC NULL
  score_snapshot JSONB           -- por VALOR: título, versión, nota mínima exigida, temario ref,
                                 -- y cargo/área/vinculación del usuario AL MOMENTO (Decisión #33)
  blocked_at NULL, blocked_reason NULL, unblocked_by NULL     -- intentos agotados → refuerzo
  UNIQUE(offering_id, user_id)

activity_progress    enrollment_id, activity_content_id, status, pct, time_spent_s,
                     first_at, last_at, data JSONB      -- suspend_data SCORM futuro

attendance_records               -- evidencia presencial
  id, tenant_id, offering_id, user_id
  status (PRESENT|ABSENT|JUSTIFIED), justification NULL
  method (INSTRUCTOR|QR|SIGNATURE), checked_at, marked_by NULL
  signature_key NULL             -- imagen de firma en R2 (dato biométrico: consentimiento)
  UNIQUE(offering_id, user_id)

session_acts                     -- acta de la sesión generada (PDF inmutable)
  id, tenant_id, offering_id, pdf_storage_key, generated_at, generated_by, content_hash

learning_events                  -- append-only; costura xAPI
  id, tenant_id, user_id, enrollment_id NULL
  verb (LAUNCHED|PROGRESSED|COMPLETED|PASSED|FAILED|ATTENDED|SIGNED|CARD_VIEWED|REVIEW_ANSWERED)
  object_type, object_id, result JSONB, occurred_at
```

### 6.6 Asignación por regla y requisitos recurrentes

```sql
audiences            id, tenant_id, name, rule JSONB, is_dynamic, active
                     -- condiciones sobre job_title/job_title_type/area/regional/employment_type
audience_members     audience_id, user_id, joined_at, left_at NULL   -- proyección; nunca DELETE

assignment_rules                 -- el "Requisito": obligación viva en el tiempo
  id, tenant_id, audience_id, target_type (ACTIVITY|PATH|CERTIFICATION), target_id
  trigger (ON_JOIN|ON_HIRE|SCHEDULED)      -- ON_HIRE: inducción, due ANTES de hired_at
  due_days_after_trigger INT, recurrence JSONB NULL   -- {every_months} | {fixed_date "01-31"}
  active, created_by

assignments                      -- la OBLIGACIÓN individual
  id, tenant_id, user_id, target_type, target_id
  source (MANUAL|RULE|PLAN|STATIC_SNAPSHOT), rule_id NULL, plan_item_id NULL, assigned_by NULL
  cycle_number INT DEFAULT 1     -- ronda de recurrencia
  due_at, status (PENDING|IN_PROGRESS|COMPLETED|OVERDUE|WITHDRAWN_LEFT_AUDIENCE|WAIVED)
  waived_by NULL, waived_reason NULL
  completed_enrollment_id NULL   -- el enlace asignación → ejecución que la satisfizo
  assigned_at
```

### 6.7 Plan de capacitación anual

```sql
training_plans
  id, tenant_id, year, name, objective, goals TEXT, scope TEXT
  status (DRAFT|APPROVED|ACTIVE|CLOSED), approved_by NULL, approved_at NULL
  version, updated_at, updated_by

plan_items                       -- renglón del plan: REFERENCIA la convocatoria, no la posee
  id, tenant_plan... (tenant_id, plan_id), offering_id
  planned_month INT, projected_snapshot INT      -- congelado al aprobar el plan
  status (PLANNED|EXECUTED|RESCHEDULED|CANCELLED), rescheduled_to_item_id NULL
  notes
-- MÉTRICAS DEL PLAN: exclusivamente sobre enrollments cuyo assignment.source = PLAN y
-- assignment.plan_item_id pertenece al plan. Nada externo las altera (regla de oro 2).
```

### 6.8 Rutas de aprendizaje (F1 lineal; DAG schema-ready)

```sql
learning_paths       id, tenant_id, code, name, status, active
path_items           id, path_id, section_name, item_type (ACTIVITY|PATH), item_id,
                     display_order, is_required, min_required_in_section NULL,
                     prerequisite_item_ids UUID[]        -- guard SIEMPRE en servidor
path_enrollments     id, tenant_id, path_id, user_id, status, progress_pct, completed_at
                     -- reconoce finalizaciones previas vigentes (equivalencia por actividad)
```

### 6.9 Evaluaciones

```sql
question_categories  id, tenant_id, parent_id NULL, name       -- banco por tenant, jerárquico
questions            id, tenant_id, category_id, current_version_id, active
question_versions    -- INMUTABLE
  id, question_id, version_number
  qtype (SINGLE|MULTI|TRUE_FALSE|ESSAY), stem, options JSONB, correct JSONB,
  feedback JSONB, points NUMERIC, created_by, created_at

assessments          id, tenant_id, title, current_version_id
assessment_versions  -- INMUTABLE al publicar
  id, assessment_id, version_number, status (DRAFT|PUBLISHED)
  time_limit_min NULL, max_attempts NULL     -- NULL = hereda de activity_version
  grading_policy (HIGHEST|LAST|FIRST|AVERAGE) DEFAULT HIGHEST
  passing_score NULL, shuffle_questions BOOLEAN, shuffle_options BOOLEAN
  review_policy JSONB            -- qué ve el usuario tras el intento

assessment_sections  id, assessment_version_id, mode (FIXED|RANDOM_FROM_POOL)
                     category_id NULL, pick_count NULL, fixed_question_version_ids UUID[]

attempts
  id, tenant_id, enrollment_id, assessment_version_id, user_id, attempt_number
  status (IN_PROGRESS|SUBMITTED|GRADED|PENDING_MANUAL), started_at, submitted_at
  score NUMERIC NULL, passed BOOLEAN NULL
  anomaly_flags JSONB NULL       -- completitud en tiempo anómalo, etc.

attempt_questions               -- SNAPSHOT de lo servido: la defensa ante impugnaciones
  id, attempt_id, question_version_id, display_order, options_order JSONB
  answer JSONB NULL, points_possible, points_awarded NULL
  graded_by NULL, graded_at NULL, invalidated BOOLEAN DEFAULT false  -- anular y recalificar
```

### 6.10 Encuestas y eficacia

```sql
survey_templates     id, tenant_id, kind (SATISFACTION|EFFICACY), name,
                     questions JSONB, scheduled_days_after NULL (eficacia), active, version
survey_responses     id, tenant_id, survey_template_id (+version), enrollment_id
                     respondent_user_id      -- participante (satisfacción) o JEFE (eficacia)
                     answers JSONB, result (POSITIVE|NEGATIVE|NA) NULL,
                     follow_up_assignment_id NULL   -- refuerzo disparado si eficacia negativa
                     responded_at
efficacy_schedules   id, tenant_id, enrollment_id, due_at, evaluator_user_id (jefe),
                     status (PENDING|SENT|RESPONDED|EXPIRED)
```

### 6.11 Certificación y certificados

```sql
certifications                   -- requisito certificable con vigencia
  id, tenant_id, name, code, awarded_by_type (ACTIVITY|PATH), awarded_by_id
  renewal_target_id NULL         -- actividad de renovación (puede ser distinta)
  validity_months NULL, fixed_expiry_rule JSONB NULL   -- ambos anclajes
  renewal_window_days INT DEFAULT 60, active

certification_grants             -- UNA FILA POR RONDA, inmutable
  id, tenant_id, certification_id, user_id, cycle_number
  granted_at, valid_until NULL
  status (ACTIVE|SUPERSEDED|REVOKED)     -- por vencer/vencido se CALCULAN de valid_until
  source_enrollment_id

certificate_templates
  id, tenant_id, name, version_number, html_template, signers JSONB   -- [{name,title,image_key}]
  active

certificates                     -- el registro; el PDF es artefacto congelado
  id, tenant_id, user_id, enrollment_id NULL, grant_id NULL
  serial_number                  -- CERT-2026-000123 (serie por tenant/año)
  verification_code              -- aleatorio, UNIQUE, indexado, NO adivinable
  template_id, template_version, render_snapshot JSONB   -- todos los datos por VALOR
  pdf_storage_key, issued_at, valid_until NULL
  revoked_at NULL, revoked_by NULL, revoked_reason NULL

sequence_counters    tenant_id, entity_type (CERTIFICATE|OFFERING|PLAN|...), year, last_value
                     PRIMARY KEY (tenant_id, entity_type, year)   -- FOR UPDATE
```

### 6.12 Engagement: repetición espaciada, racha, puntos

```sql
review_queue                     -- motor determinista 2-7-14-30 (tipo Leitner)
  id, tenant_id, user_id, question_version_id, source_enrollment_id
  stage INT (0..4), due_at, lapses INT, last_result (PASS|FAIL) NULL, retired BOOLEAN
  -- fallada → stage baja y due_at se acerca; dominada (stage 4 aprobado) → retired (test out)

user_streaks         user_id (PK), tenant_id, current_streak, longest_streak,
                     last_activity_date, freezes_available INT DEFAULT 2
                     -- PRIVADA: solo la ve el usuario. Unidad = lección completada
points_ledger        id, tenant_id, user_id, points, reason_code, ref_type/ref_id, created_at
```

### 6.13 Aprobaciones (flujo del Analista) e IA

```sql
approval_requests
  id, tenant_id, requested_by, entity_type, entity_id
  action (PUBLISH|EDIT_PUBLISHED|CANCEL_OFFERING|...), payload JSONB (el cambio propuesto)
  justification TEXT NOT NULL
  status (PENDING|APPROVED|REJECTED), decided_by NULL, decided_at NULL, decision_note NULL
  -- Notifica al Admin al crear y al Analista al decidir. El cambio se APLICA solo al aprobar.

ai_generation_jobs
  id, tenant_id, source_document_key, target (LESSON_CARDS|QUESTIONS|BOTH)
  status (QUEUED|RUNNING|DRAFT_READY|APPROVED|DISCARDED)
  draft JSONB                    -- tarjetas/preguntas propuestas; NUNCA se publica sin revisión
  requested_by, reviewed_by NULL, created_at
```

### 6.14 Transversales

```sql
documents            id, tenant_id, entity_type, entity_id, storage_key, original_name,
                     mime_type, size_bytes, uploaded_by, created_at
                     -- pre-signed URLs, magic bytes, límites por archivo

notifications        -- outbox transaccional
  id, tenant_id, event_type, channel (EMAIL|IN_APP), recipient_user_id NULL, recipient_email,
  status (PENDING|SENT|FAILED|READ), subject, body, reference_type/id,
  sent_at, read_at, failed_reason, retry_count
notification_templates id, tenant_id, event_type, channel, subject_template, body_template, active

audit_logs           id BIGSERIAL, tenant_id, user_id, action, resource_type, resource_id,
                     old_values JSONB, new_values JSONB, ip_address, user_agent, created_at
                     -- inmutable

retention_policies   id, tenant_id, record_class (SST_TRAINING|GENERAL_TRAINING|AUDIT|PII),
                     retention_years INT, legal_basis TEXT, action_on_expiry (ANONYMIZE|DELETE)
                     -- SST_TRAINING: 20 años desde users.terminated_at (D1072 art. 2.2.4.6.13),
                     -- ANONYMIZE selectivo: se scrubea PII de contacto pero el REGISTRO
                     -- formativo (quién, qué, cuándo, nota, firma) SE PRESERVA por mandato legal
```

---

## 7. Sistema de Permisos

Dos preguntas distintas, y hacen falta las dos:

- **QUÉ puede hacer** — permisos efectivos = rol + overrides individuales (conceder / retirar).
  Guards solo por PERMISOS, nunca por nombre de rol. Cache Redis TTL 5 min (pendiente).
- **SOBRE QUÉ PARTE de la empresa** — `analyst_scopes`. Se aplica en las consultas de catálogo,
  convocatorias y plan (`api/src/common/analyst-scope.ts`, Decisión #54). **Tener alcance es lo que
  restringe**: sin filas se ve todo el tenant; con filas, solo esos procesos. Las filas que traen
  solo área acotan personas, no el catálogo.

Ambas se editan en el mismo sitio —el cajón de permisos de la persona— porque juzgar una sin la
otra lleva a errores caros: conceder "publicar" no significa lo mismo en toda la empresa que en SST.

```
-- Catálogo y contenido
catalog:read | catalog:manage_draft | catalog:publish        -- publicar = Admin o aprobación
lessons:manage | ai:generate
-- Convocatorias y ejecución
offerings:read | offerings:manage | offerings:publish
attendance:take (instructor) | attendance:sign (todo usuario autenticado sobre SU asistencia)
enrollments:read_all | enrollments:read_scope | enrollments:read_own
enrollments:unblock          -- rehabilitar tras intentos agotados (refuerzo)
-- Asignación y plan
assignments:manage | audiences:manage | plans:manage | plans:approve
-- Evaluaciones
questions:manage | attempts:grade_manual | attempts:invalidate_question
-- Certificados
certificates:issue | certificates:revoke | certificate_templates:manage
-- Cumplimiento
reports:read_all | reports:read_scope | reports:export | audit:read
-- Administración
users:manage | users:import | roles:manage | users:manage_permissions
config:manage_catalogs | config:manage_tenant | approvals:decide
-- Reglas del flujo Analista: tiene *:manage_draft y offerings:manage sobre su scope, pero
-- catalog:publish y EDIT de lo publicado pasan por approval_requests (justificación obligatoria).
```

---

## 8. Estructura del Monorepo

```
neo-pulse/
├── apps/
│   ├── web/                    # Next.js 14 (PWA)
│   │   └── src/app/
│   │       ├── (auth)/
│   │       ├── (admin)/        # escritorio: catálogo, plan, convocatorias, reportes, config
│   │       │   ├── contenido/          # "Contenido formativo"
│   │       │   ├── plan/
│   │       │   ├── convocatorias/
│   │       │   ├── personas/
│   │       │   ├── reportes/
│   │       │   ├── aprobaciones/
│   │       │   └── configuracion/      # catálogos, branding, plantillas, roles
│   │       ├── (learner)/      # móvil-first: mis pendientes, player de tarjetas, repaso,
│   │       │                   # racha, certificados, perfil
│   │       └── verificar/[codigo]/     # página PÚBLICA de verificación de certificados
│   └── api/                    # NestJS — vertical slices por bounded context
│       └── src/modules/
│           ├── auth/  tenants/  users/  org/          # identidad y organización
│           ├── catalog/  lessons/  content/           # catálogo formativo
│           ├── offerings/  enrollments/  attendance/  # ejecución
│           ├── assignments/  audiences/  plans/       # obligación y plan
│           ├── assessments/  surveys/                 # evaluación y eficacia
│           ├── certifications/  certificates/         # cumplimiento
│           ├── engagement/                            # repetición espaciada, racha, puntos
│           ├── approvals/  ai/  notifications/  audit/  analytics/
│           └── workers/       # Requirement, Audience, Review, Notify, Retention (BullMQ)
├── packages/shared/            # Zod = fuente única; OpenAPI generado
└── docs/                       # brief, decisiones, research, adr/, prd/, api/
```

---

## 9. Decisiones Irreversibles — Registro

> **La numeración salta de la #84 a la #142.** Las decisiones #85 a #141 se tomaron y se explicaron
> —en `docs/HANDOFF.md` y en los comentarios del código, que las citan por número— pero nunca
> llegaron a esta tabla. Es deuda documental, anotada aquí para que nadie reutilice esos números y
> para que quien la busque sepa dónde está.

| # | Decisión | Razón |
|---|---|---|
| 1 | Modelo de 5 capas: `activities → activity_versions → offerings → assignments/enrollments → attempts` | Patrón SAP/Docebo/Cornerstone; ratificado por el cliente. Fusionar capas rompe métricas y auditoría |
| 2 | Asignación ≠ Inscripción; se enlazan, no se fusionan | "Obligado sin inscribir" es el estado clave de cumplimiento |
| 3 | Plan anual = ENTIDAD PROPIA que referencia convocatorias; jamás un tipo de actividad | El Plan es objeto empresarial con metas, aprobación e indicadores propios |
| 4 | Métricas del plan congeladas (solo `assignment.source = PLAN`) | Ingresos tardíos, extras y píldoras no reescriben el histórico del plan |
| 5 | Proyectados DERIVADOS de la regla y congelados al publicar; ajuste manual auditado | El indicador de cumplimiento debe ser dato, no opinión |
| 6 | Versiones de contenido y pregunta INMUTABLES (copy-on-publish) + snapshot por valor en registros | "¿Qué examen presentó en marzo?" debe responderse siempre |
| 7 | Intento materializa su selección (`attempt_questions`) | Recalificación e impugnaciones |
| 8 | Tipos de actividad como TABLA por tenant (`activity_types`), no enum | Otro tenant crea ONBOARDING/RECERTIFICACION sin código |
| 9 | Área ≠ Proceso: catálogos distintos (persona→área, actividad→proceso) | SARLAFT no tiene personas; los reportes por área saldrían sucios |
| 10 | Login por cédula o correo; el correo es canal, no llave | Operativos sin correo corporativo; cambio de correo no rompe cuenta |
| 11 | Audiencias con historia (`joined_at/left_at`); asignaciones se retiran, nunca se borran | Cumplimiento histórico reproducible; borrar evidencia = hallazgo |
| 12 | Requisitos recurrentes como motor (reglas → worker → asignaciones por ronda `cycle_number`) | Reinducción anual y vencimientos sin intervención manual |
| 13 | Certificación por rondas (`certification_grants`, una fila por ciclo); estados calculados de `valid_until` | "¿Estaba certificado el 12 de mayo?" es LA pregunta legal |
| 14 | Certificado = registro + PDF congelado + código de verificación aleatorio público + revocación | Estándar Accredible/Credly; el consecutivo jamás es el código público |
| 15 | Firma electrónica: acuerdo en el alta (D2364 art. 5) + login individual + sello de tiempo + registro inmutable | Validez probatoria de asistencia y evaluación digital |
| 16 | Retención SST: 20 años tras retiro; anonimización selectiva que PRESERVA el registro formativo | D1072 art. 2.2.4.6.13 prima sobre temporalidad de Habeas Data |
| 17 | Multi-tenant: Prisma Client Extension + RLS Postgres desde Fase 1 | Igual que SAC-NEO (AR-01); la red antes del riesgo |
| 18 | Toda diferencia entre tenants es DATO (catálogos, settings Zod-validados, rótulos, branding); nunca `if (tenant)` | Cliente nuevo = configuración, no desarrollo |
| 19 | Guards solo por permisos, nunca nombres de rol; Analista con scope + flujo de aprobación con justificación | Regla de oro heredada de SAC-NEO |
| 20 | Unidad de contenido = TARJETA; lección = pila de 5-15; un PDF nunca es una lección | Antipatrón número 1 de los LMS fallidos, bloqueado por diseño |
| 21 | PWA offline-first para el usuario final; distribución por link/QR sin tienda | Deskless workers con cobertura intermitente |
| 22 | Repetición espaciada determinista 2-7-14-30 con refuerzo por fallo y test-out | El motor de retención; no necesita LLM |
| 23 | Gamificación: racha privada + puntos por logro; retos por área en F2; JAMÁS ranking individual público | Evidencia: la comparación pública expulsa a los de abajo |
| 24 | IA solo con humano en el circuito (borradores de tarjetas/preguntas); nada se publica sin revisión | Lo maduro de la IA en LMS 2026; el tutor conversacional espera a F3 |
| 25 | SCORM: schema-ready en F1; runtime 1.2 single-SCO en F2 solo si un tenant lo necesita; jamás autoría SCORM | 3-6 semanas de trampas que el MVP no necesita |
| 26 | BD/código en inglés estándar (activities/offerings/enrollments); UI 100% español con rótulos por tenant | Vocabulario de industria + producto local |
| 27 | Nota mínima y reglas académicas en cascada con SNAPSHOT en la versión publicada | Cambiar el setting no reinterpreta exámenes rendidos |
| 28 | `learning_events` append-only con vocabulario tipo xAPI desde F1 | xAPI/cmi5 futuro = exportador, no migración |
| 29 | Intentos limitados; agotados → bloqueo + notificación a analista/jefe + rehabilitación auditada | La evaluación mide; el indicador no se infla solo |
| 30 | Intensidad horaria SIEMPRE desglosada teórica/práctica; actividad tributa a N normas | PESV Paso 10 y acumulador BPM 10 h/año |
| 31 | BD/código en inglés; UI en español FIJO en F1 (rótulo por tenant previsto en settings, sin UI) | Cerrado con el cliente 2026-08-25; los rótulos son datos, no riesgo |
| 32 | Acceso por SUBDOMINIO por tenant (transprensa.ascentio.app): el tenant se identifica ANTES del login | El login por cédula es ambiguo sin contexto de tenant; branding desde la pantalla de login; cookies aisladas |
| 33 | Un colaborador tiene UN cargo y UN área vigentes; cambio de cargo reevalúa audiencias; ejecuciones y certificados guardan SNAPSHOT de cargo/área del momento | El histórico no se reescribe; auditoría exige el cargo que tenía al capacitarse |
| 34 | Español único en F1: sin tablas de traducción de UI ni de contenido | i18n hoy es sobreingeniería para el mercado objetivo; se agrega cuando exista el cliente que lo pida |
| 35 | **Motor de obligaciones idempotente**: índice único (requisito, persona, ronda) + `skipDuplicates`. Corre en caliente al alta/cambio de cargo y en frío cada hora | El alta y el cron pueden dispararlo a la vez; duplicar obligaciones corrompe todo indicador de cumplimiento |
| 36 | **La recurrencia se ancla en la finalización** (`assignments.completed_at`), no en el vencimiento, y la ronda siguiente abre con ventana (60 días por defecto) | Anclar al vencimiento castiga a quien se adelanta; sin ventana, la reinducción anual nacería ya vencida |
| 37 | **Regla de audiencia con una sola definición y dos derivaciones** (filtro de base + predicado en memoria) | Dos implementaciones separadas discreparían, y la lista que ve el analista dejaría de coincidir con las obligaciones que nacen |
| 38 | **Proyectados e inscripción masiva se acotan a la regional de la convocatoria** | Una jornada en Neiva no le promete nada a Barranquilla: numerador y denominador de la cobertura deben hablar de la misma gente |
| 39 | **Fechas de calendario ≠ instantes**: `fromDateOnly` para columnas `@db.Date`, `toBogotaDate` para timestamps | Leer `hired_at` como instante corría un día TODOS los vencimientos anclados al ingreso (fallo real, Sprint 3) |
| 40 | **El plan aprobado no se edita**; reprogramar un renglón lo marca como RESCHEDULED | Sus renglones ya obligan a personas reales; editarlo en silencio reescribiría el pasado |
| 41 | **Un envío encolado sin señal devuelve 503, nunca un éxito fingido.** El service worker guarda el avance y lo reintenta, pero la pantalla dice la verdad ("lo guardaremos al recuperar señal") | Devolver un 202 con la forma que espera la interfaz le mentiría al usuario sobre su propio registro formativo y rompería el código que lee la respuesta. Solo se encola el AVANCE (acumulativo e idempotente): la entrega de un examen y el repaso devuelven nota y mueven estado, y hacerlos a espaldas de la persona es peor que pedirle señal |
| 42 | **A dónde entra cada persona se decide por PERMISOS, no por nombre de rol ni por dispositivo**: quien solo tiene `enrollments:read_own` entra a la superficie del aprendiz | Los roles son configurables por empresa; los permisos no. Mandar al panel a quien tiene un solo permiso es mandarlo a una pantalla donde todo está prohibido |
| 43 | **Los archivos se sirven por URL FIRMADA, no con el token de sesión.** Una ruta pide la firma (con sesión, comprobando el tenant); otra sirve el archivo validando HMAC + caducidad | Una etiqueta `<img>`, `<video>` o `<iframe>` no puede enviar la cabecera de autorización. Exigirla hacía que NINGÚN archivo subido se viera (401). La alternativa —abrir el endpoint— dejaría los archivos de una empresa al alcance de quien adivine una clave |
| 44 | **Solo se EXIGE ver un video cuando se puede MEDIR.** Del archivo propio —y desde 2026-08-27 también del enlace de YouTube, vía su API de reproductor— se miden los segundos distintos reproducidos y el avance se bloquea hasta el mínimo; donde no se puede medir se registra como DECLARACIÓN de la persona, y se dice en pantalla | La plataforma no controla el reproductor de un tercero, pero YouTube sí expone posición y duración: donde hay forma de comprobarlo, se comprueba. Donde no la hay, fingirlo es peor que reconocerlo, porque este registro tiene que sostenerse ante un auditor. Se miden segundos distintos y no la posición máxima, porque arrastrar la barra al final daría el video por visto en dos segundos |
| 45 | **Publicar una versión nueva NO reapunta las convocatorias: hay que hacerlo a propósito.** La convocatoria avisa que hay una versión más nueva, muestra a cuántos inscritos movería y a cuántos no, y al actualizar aplica la política de migración que se eligió AL PUBLICAR esa versión. La versión destino viaja explícita: si se publicó otra mientras se decidía, se rechaza (`VERSION_SUPERSEDED`) | Mover a gente ya citada de contenido es un acto con consecuencias, no un efecto colateral de publicar. Antes la política de migración se guardaba y no la leía nadie, y el administrador creía haber actualizado la formación mientras el aprendiz seguía cursando la anterior. Dos frenos que ninguna política levanta: una ejecución cerrada nunca cambia de versión (es evidencia), y quien ya tiene otra ejecución abierta de la versión destino se queda donde está —dos ejecuciones suyas de la misma versión dejarían el avance sin saber a cuál ir—. El avance del que se mueve no se borra: deja de contar solo, y sigue ahí para auditoría |
| 46 | **El avance registra CÓMO se supo** (`MEASURED` / `DECLARED`), y se conserva en su peor forma: una declaración no asciende a medición porque un envío posterior venga medido | El auditor no pregunta solo el porcentaje, pregunta de dónde salió. Y si una pieza se dio por cumplida con la palabra de la persona, eso es lo que hay que poder decir dentro de dos años |
| 47 | **Una presentación no se sirve: se CONVIERTE en una imagen por diapositiva** y se reproduce con el reproductor del producto. Es un tipo de contenido propio (`PRESENTATION`), no una variante de `DOCUMENT`, y se completa viéndolas todas. El original se guarda igual, pero no es lo que se reproduce | Un PDF embebido en un visor no permite registrar nada: la persona hace scroll y lo único honesto que se puede afirmar es que confirmó haberlo abierto. Convertida, sí se puede decir qué diapositiva vio y cuánto tiempo, y eso es lo que la vuelve evidencia. Además se ve igual en cualquier teléfono, sin depender del Office de nadie. Se pierden animaciones, videos incrustados e hipervínculos, y se avisa al subir: es la misma limitación que tiene el conversor de Docebo, por la misma razón. Umbral por debajo del 100% no aplica —no hay barra que arrastrar: cada diapositiva se pasa a mano—, así que saltarse la mitad es no haberla visto |
| 48 | **PowerPoint exige LibreOffice en el servidor y eso se dice ANTES de subir**, no al fallar. El PDF se convierte siempre, sin binarios del sistema | Enterarse de que el servidor no puede convertir un `.pptx` después de esperar la subida entera es la peor forma de enterarse. La pantalla pregunta al abrir el cajón y ofrece la salida real: exportar a PDF desde PowerPoint, que es un clic y da el mismo resultado |
| 49 | **El reproductor lleva chrome propio en escritorio**: carril de la aplicación plegado a iconos, barra superior con el nombre de la FORMACIÓN y el avance total, e índice de la formación a la DERECHA. En móvil no aparece ninguno de los dos. Solo se desplaza el escenario | La regla anterior —ningún elemento de navegación mientras se cursa, para no invitar a irse— era buena y costaba más de lo que ahorraba: en una formación de siete partes, quien cursa necesita saber dónde está y cuánto le falta, y sin barra la única forma era salirse a mirarlo. Se conserva la intención reduciendo el chrome a lo justo: el carril nace plegado y no se despliega solo, y la barra lleva un título, no un menú. El índice va a la derecha porque al plegarlo el escenario crece hacia ese lado y su borde izquierdo NO se mueve; a la izquierda, mostrarlo u ocultarlo desplazaría el video entero de sitio a mitad de una lección |
| 50 | **La evaluación se rinde APARTE, a pantalla completa; la encuesta de satisfacción irá bajo el contenido** | No es una diferencia estética: el examen MIDE, y dejar el video o las diapositivas a la vista mientras se responde lo convierte en un examen a libro abierto, que es exactamente lo que no puede ser un registro con nota mínima del 90% que se presenta ante un auditor. Además tiene intentos limitados, bloqueo al agotarlos y cronómetro: es otro modo, y la pantalla debe decirlo. La encuesta de satisfacción no mide a nadie —califica la capacitación y al capacitador—, así que ahí sí es correcto que aparezca debajo del contenido, con la pieza a la vista |
| 51 | **Una pieza de contenido tiene DESCRIPCIÓN propia**, distinta de la de la actividad, y se muestra junto al contenido en el reproductor | Quien entra a la parte 4 de 7 no quiere saber de qué iba la inducción entera: quiere saber qué va a ver ahora y por qué se lo exigen. Va como columna y no dentro de `config` porque `config` guarda AJUSTES (mínimo de reproducción, segundos mínimos, url externa) y esto es contenido editorial que una persona lee: el día que haya que buscarlo, exportarlo o limitarlo, no debería haber que hurgar dentro de un JSON |
| 52 | **Cuánto hay que ver de un video lo decide la EMPRESA** (`minWatchPctDefault` en los ajustes del tenant), y una formación concreta puede pedir otra cosa. La cascada es formación → empresa → plataforma, y la resuelve el servidor, que devuelve el número ya resuelto a la pantalla | Estaba clavado en 90 en dos sitios distintos —la regla del servidor y el reproductor—, así que una empresa que capacita en SST y quiere exigir el video entero no tenía forma de pedirlo. Lo resuelve el servidor y no el cliente porque si la pantalla dijera 90 y la regla exigiera 100, la persona vería abrirse el botón y el servidor no le daría la pieza por vista |
| 53 | **La evaluación tiene ANTESALA dentro del reproductor**, aunque se rinda aparte: allí se dice la nota mínima, los intentos usados y que al agotarlos la formación se bloquea, antes de gastar uno | Una evaluación no es un medio y caía en el reproductor de archivos: terminaba diciendo "este contenido no tiene material cargado" con un botón de "Ya lo leí". Además un examen se empieza a propósito, nunca por inercia: la antesala es donde se dice lo que cuesta |
| 54 | **El alcance del Analista se APLICA en las consultas, y TENER alcance es lo que restringe.** Un usuario sin filas en `analyst_scopes` ve todo el tenant; uno con filas ve solo esos procesos en catálogo, convocatorias y plan —y las métricas del plan se calculan sobre lo que ve—. En lectura de una ficha ajena se responde 404; al crear o MOVER algo a un proceso ajeno, 403 (`PROCESS_OUT_OF_SCOPE`) | `analyst_scopes` existía desde Sprint 1, se guardaba y no la leía ninguna consulta: un analista de SST abría el catálogo y veía las 52 capacitaciones de toda la empresa. Se resuelve con un dato del usuario y no con un permiso nuevo por módulo (`catalog:read_all`/`read_scope`) porque el alcance no es una capacidad sino un ámbito: fundirlos obliga a duplicar cada permiso de lectura del producto y a mantenerlos sincronizados a mano. Sigue respetando la Decisión #19 —aquí no se mira el nombre del rol en ningún sitio—. El 404 en lectura evita confirmar que un id ajeno existe; el 403 en escritura sí explica, porque el proceso lo eligió quien llama en un desplegable que ya vio. Se cierra también MOVER: sin esa comprobación, el analista de SST cambiaba el proceso de su capacitación a PESV y le dejaba al de PESV un renglón que no pidió |
| 55 | **Un plan aprobado admite AGREGAR jornadas, con justificación; lo que no admite es BORRAR.** En BORRADOR se agrega sin motivo; en APROBADO/EN EJECUCIÓN el motivo es obligatorio y el renglón nace ya materializado (proyectados congelados + obligaciones creadas); CERRADO no admite nada. Quitar un renglón sigue siendo solo de borrador: después se CANCELA | La Decisión #40 —"el plan aprobado no se edita"— tenía razón en la intención y era demasiado apretada en la práctica: si en agosto abren una regional, esa jornada tiene que entrar en el plan del año. Prohibirlo no evitaba el cambio, lo sacaba del sistema, que es justo lo que el plan existe para impedir. La distinción que importa es otra: AGREGAR no reescribe el pasado, BORRAR sí. Y el renglón nuevo obliga desde que entra, porque un renglón que no genera obligaciones es un adorno en una pantalla que nadie va a cumplir. La convocatoria puede entrar en borrador —el camino natural es crearla desde el propio plan— y al publicarla se sincroniza el `projected_snapshot` del renglón con el número que se acaba de congelar |
| 56 | **Los proyectados de una convocatoria publicada se AJUSTAN con motivo obligatorio**, desde el propio plan (`POST /offerings/:id/adjust-projected`). Actualiza el número de la convocatoria Y el `projected_snapshot` de sus renglones no ejecutados en planes no cerrados. Pasa por la misma compuerta que publicar: quien no tiene `offerings:publish` lo propone | La regla de oro 3 siempre previó la válvula ("ajuste manual solo con justificación auditada") pero solo existía al publicar, y el caso real es posterior: se congelaron 45 y entraron siete personas en marzo, así que el 100% de cobertura sería mentira. Toca los dos números a propósito: corregir solo el de la convocatoria dejaría la ficha diciendo 52 y el indicador dividiendo por 45, que es peor que no corregir nada porque el error queda escondido. No toca lo EJECUTADO ni los planes CERRADOS: eso es historia (regla de oro 5) |
| 57 | **ÁREA y PROCESO son cosas distintas y se quedan separadas; lo que se añade es que el proceso CUELGA de un área** (`processes.area_id`, ya en el modelo). El alcance se da sobre un área —y alcanza todos sus procesos, y los de sus subáreas— o sobre un proceso suelto | La duda era razonable porque los dos catálogos se parecen (Logística está en ambos), pero responden preguntas distintas: el **área** es dónde trabaja una PERSONA, el **proceso** es de qué trata una CAPACITACIÓN. Unificarlos rompe el caso más común: una formación de SARLAFT se le exige a comercial, cartera y logística a la vez, así que "SARLAFT" como área sería el par de personas que lo llevan, no su audiencia. Con la jerarquía se resuelve lo que preocupaba sin fusionar nada: la jefatura de SGI recibe alcance sobre el ÁREA SGI y ve SARLAFT, SST y PESV; el responsable de SARLAFT recibe alcance sobre ese PROCESO y no ve los otros, aunque compartan área |
| 58 | **Lo que la pantalla ofrece se decide por PERMISO, no por rol** (`useCan` sobre los permisos efectivos del perfil). Esconder un botón NO es la seguridad —esa vive en los guards del servidor— sino decir la verdad | El AppShell ya pedía el perfil y se lo guardaba, así que las pantallas enseñaban todos los botones a todo el mundo: el Analista veía "Aprobar plan", un permiso (`plans:approve`) que su rol no tiene, y se enteraba al pulsarlo con un 403 seco. Ofrecer una acción prohibida es prometer algo que no se va a cumplir |
| 59 | **A quién se le exige se decide en UN solo sitio: la pestaña Quiénes.** De la ficha de la actividad salen los cargos, servicios y regionales; queda solo la NORMA, que es clasificación para indicadores. Y los PROYECTADOS se derivan de quienes ya están obligados, no de un campo aparte | Había que elegir los cargos dos veces —en la ficha para que salieran los proyectados y en Quiénes para crear la obligación— y las dos listas se separaban en cuanto alguien tocaba una: el denominador de la cobertura dejaba de hablar de la misma gente que el numerador. Servicios y regionales de la ficha no decidían nada en absoluto, solo se guardaban. Derivando de las obligaciones, proyectado y obligado son la misma gente por construcción y no pueden discrepar. Los datos viejos NO se borran: el update es parcial y las tablas siguen ahí |
| 60 | **Los criterios de una asignación se CRUZAN (Y); las personas sueltas se SUMAN (O).** "Auxiliares Y de Antioquia" alcanza solo a los auxiliares de Antioquia. Se reutiliza `buildAudienceWhere`, la misma función que resuelve las audiencias | `createManual` metía todo en un único `OR`, así que "cargo Auxiliar + regional Antioquia" obligaba a todos los auxiliares del país MÁS a todo el mundo de Antioquia. La formación le caía a cientos de personas que nadie quiso obligar, y quien la creó no tenía forma de notarlo hasta que llegaran las quejas. Las audiencias ya lo hacían bien con `match: ALL`: el arreglo es usar esa, no escribir una segunda (Decisión #37) |
| 61 | **La persona tiene SERVICIO, opcional** (`users.service_id`), y es un criterio más de audiencia y de asignación. Quien no lo tenga puesto no entra por ese criterio: no se adivina | Sin él, "dirigido a almacenamiento" no tenía forma de resolverse a personas. Opcional porque hay clientes que no organizan así a su gente, y una columna obligatoria bloquearía su carga masiva entera por un dato que no usan: quien lo deje vacío simplemente no usa ese criterio y todo lo demás le funciona igual. Va también en la plantilla de carga masiva, junto a `fecha_nacimiento` |
| 62 | **Borrar un plan: la frontera no es su ESTADO, es si alguien EMPEZÓ** (matizado por la #71 para el plan CERRADO). Borrador → se borra. Aprobado o en ejecución sin que nadie haya abierto ninguna formación suya → se borra REVOCANDO sus obligaciones, con motivo auditado y diciendo cuántas. Con alguien que ya empezó → NO. Cerrado → nunca | La regla anterior ("un plan aprobado no se toca") protegía lo correcto aplicándolo a todo, incluido el plan que nadie llegó a abrir: cada ensayo quedaba de por vida en el listado y ensuciaba el cumplimiento de la empresa. Lo que hay que proteger no es el plan, es lo que la GENTE hizo contra él: ese avance es de una persona y borrarlo sería borrárselo. Un plan aprobado por error el viernes y detectado el lunes es un error, no historia. Cerrar es exactamente lo que lo convierte en evidencia, y por eso el plan cerrado no se borra ni se reabre. La regla vive pura en `plans/plan-deletion.ts`; borrar exige `plans:approve`, no `plans:manage` |
| 63 | **La CABECERA del plan (nombre, objetivo, meta, alcance) se corrige aunque esté aprobado, con motivo. El AÑO solo en borrador** | Son texto descriptivo: lo que obliga a la gente son los renglones, así que congelarlos no defendía ninguna obligación — solo dejaba puesto todo el año un nombre mal escrito, y el endpoint existía sin que ninguna pantalla lo llamara. El año es otra cosa: identifica al plan junto al nombre y ancla el vencimiento de cada renglón al último día de su mes, así que cambiarlo después de aprobar movería la fecha límite de gente que ya tiene la obligación encima |
| 64 | **El responsable se CONGELA en la version al publicar** (`activity_versions.responsible_user_id`), y solo se puede cambiar **con un borrador de version abierto**: al crear la formación desde cero o tras abrir una versión nueva. Las notificaciones siguen yendo al responsable **vigente** | Ya se copiaba por valor del proceso a la actividad, así que cambiar al líder de SARLAFT no reescribía las capacitaciones existentes; faltaba el nivel de la VERSIÓN. Sin él, editar la ficha cambiaba en silencio quién figuraba como responsable de la v1 publicada en marzo — y esa versión es evidencia ante un auditor. El responsable no es un dato de contacto: es quien firma que la formación se hizo como dice que se hizo, así que se comporta como el temario y la nota mínima. El rechazo (`RESPONSIBLE_LOCKED`) explica la salida —crear una versión nueva—, que es la operación que el usuario tiene que hacer y probablemente no sabe que existe |
| 65 | **Toda persona es aprendiz: UNA sola cuenta, y un conmutador entre las dos superficies.** `enrollments:read_own` se concede a TODOS en el servidor, después de los overrides (no se puede retirar). En la barra superior, un control lleva del panel a la formación propia y al revés; el de vuelta solo aparece para quien administra algo, decidido por permisos y nunca por el nombre del rol | Las formaciones son para todos, también para quien las administra, pero las dos superficies estaban incomunicadas: ni un enlace, y el rol Analista ni siquiera tenía el permiso — no podía hacer su propia reinducción. **Dos cuentas por persona era imposible y además dañino**: la tabla de personas es única por (tenant, documento), así que exigiría un documento inventado, y con él la matriz de competencia cuenta dos veces a la misma persona, el denominador de cobertura del plan se infla y la constancia sale con un documento que no existe. **Preguntar el rol en el login** interroga en el momento en que la persona menos sabe y rompe los enlaces de correo, que apuntan directo al reproductor. El conmutador NO cambia permisos: cambia de sitio. Su contador cuenta **pendientes por hacer**, no avisos: un aviso se apaga al leerlo y una formación pendiente no, así que contar avisos llevaría el número a cero sin que nadie se capacitara |
| 66 | **El TIPO de formación gobierna el formulario, y se pregunta PRIMERO.** `activity_types.config` decide quién elige la audiencia (`defaultAssignmentMode`), cómo se dicta y por tanto qué campos pide la convocatoria (`defaultOfferingKind`, nuevo), la recurrencia propuesta y el anclaje del vencimiento. Lo lee UN solo sitio en el panel (`lib/activity-type.ts`), y al elegir el tipo la pantalla ENUMERA lo que implica antes de crear nada | Ese config se sembró en el Sprint 1 y no lo leía nadie: todos los tipos preguntaban lo mismo. Crear una píldora pedía instructor, y la inducción general —que es para TODOS— obligaba a marcar a mano a 116 personas, que es la vía directa a que falte gente. El tipo iba al final del formulario, después de rellenar campos que él mismo cambia |
| 67 | **A quién se le exige se dice DESDE la formación, en una sola operación** (`POST /activities/:id/requirements`): el servidor busca o crea la audiencia por su FORMA (`sameAudienceRule`) y crea o pone al día el requisito. La palabra "audiencia" no aparece en la pantalla | Decirlo antes exigía tres pantallas y dos palabras que no son del negocio: ir a Asignaciones, crear una audiencia con nombre, volver y crear el requisito eligiéndola de una lista. Reconocerla por la forma —y no por el nombre— hace que exigirlo desde la ficha y marcarlo en la matriz por cargo produzcan LA MISMA fila, en vez de dos audiencias gemelas que después nadie sabe cuál mirar. El módulo Asignaciones queda como tablero de lectura, que es lo único que cruza todas las formaciones |
| 68 | **La obligación vive en la FORMACIÓN; la jornada declara la TAJADA que atiende** (`offerings.audience_id`, con los mismos criterios de Quiénes). **Proyectados = obligados ∩ tajada**, congelado al publicar. La regional se queda como SEDE y solo acota cuando no hay tajada declarada; al elegirla, la tajada se propone con ella | Acotar solo por regional no basta: una jornada puede ser "Gestión Humana de Antioquia" o un cargo concreto de esa área. Sin tajada, dos jornadas de la misma formación proyectan a los MISMOS obligados y el plan los SUMA: 40 obligados repartidos en dos jornadas salían como 80 proyectados, y la cobertura no podía pasar del 50% aunque se capacitara a todo el mundo. Se descartó "proyectado = sus convocados": si el denominador fueran los convocados, a quien nunca se convocó no contaría en contra y la cobertura saldría perfecta escondiendo justo el fallo. Es una audiencia y no un JSON suelto porque es exactamente eso —un grupo por reglas— y así reutiliza el selector, el cálculo de miembros y la deduplicación por forma de Quiénes |
| 69 | **Lo que no es una decisión no se pregunta: la inducción general y la reinducción se exigen SOLAS al publicar el contenido**, y lo hace el SERVIDOR (`versioning.publish`), no la pantalla. El botón de confirmar desaparece; queda "Ajustar" (plazo y recurrencia, sin retirar) y "Retirar". Las personas sueltas no se ofrecen ahí: no hay a quién añadir. Dos reglas "para toda la empresa" sobre la misma formación se rechazan | Pedir un clic para confirmar lo único posible solo abre la puerta a que se olvide, y una inducción que no se le exige a nadie es el fallo más caro y más silencioso del producto: nadie lo ve hasta la auditoría. Se aplica al **publicar** y no al crear, porque obligar a 116 personas a una formación sin contenido es peor que no obligarlas |
| 70 | **La GRACIA: una obligación nunca nace vencida** (`DIAS_DE_GRACIA = 30` en `due-date.ts`). Si la fecha calculada cae antes del momento en que la obligación nace, se sustituye por "desde hoy, 30 días" | Sin esto, exigir una inducción anclada al ingreso condena de entrada a la plantilla actual: a quien entró en 2019 le nace **vencida desde 2019**, y estrenar el requisito produce 116 vencidas el primer día. Y no es cierto: la empresa no estaba incumpliendo, es que el sistema no existía — inventar un incumplimiento es peor que no medirlo. A quien entra mañana no le afecta: su ancla de ingreso es posterior a su entrada a la audiencia, así que la fecha de D1072 se respeta intacta. **Es lo que hace seguro precargar la exigencia** (Decisión #69) |

| 71 | **HAY UN PLAN POR AÑO, y solo uno** (`UNIQUE(tenant_id, year)`): el AÑO identifica el plan y el nombre pasa a ser un rótulo corregible. Los planes SST, PESV y BASC son la **vista por proceso** del mismo plan anual, no planes aparte. Y **una formación de tipo "del plan" no entra sola al plan**: su ficha DICE si está o no en el plan del año y ofrece programarla ahí mismo, creando convocatoria y renglón en un acto. Cancelar un renglón **retira** sus obligaciones abiertas (`WITHDRAWN_PLAN_ITEM_CANCELLED`) | La clave incluía el NOMBRE, así que "Plan 2026", "Plan anual 2026" y "Plan SST 2026" convivían con tres cumplimientos distintos: a la pregunta del auditor —"enséñeme el plan de 2026"— había tres respuestas y ninguna forma de saber cuál valía. Además contradecía la sección 3.10, que ya decía que los planes por sistema de gestión son vistas del mismo plan. Lo segundo lo destapó el cliente preguntando qué se crea al elegir el tipo "Capacitación del plan": se crea una formación suelta, y `participates_in_plan` —que existía desde el Sprint 1— solo servía para pintar en pantalla "Cuenta para los indicadores del plan anual", **que era falso**: los indicadores solo miran obligaciones nacidas de un renglón (regla de oro 2), así que una capacitación del plan que nadie programa no cuenta para nada y en el listado se ve igual que una que sí. No se automatiza porque el MES es una decisión del analista y no hay forma de adivinarlo; lo que no puede seguir es que el paso sea mudo, que es el mismo agujero que tapó "Dejarla disponible". Cancelar un renglón, por su parte, solo lo sacaba del indicador y dejaba a su gente con una obligación viva de una jornada que ya no se iba a dictar: se retira y no se borra porque a esas personas se les anunció la formación y el aviso sigue en su bandeja |
| 72 | **La META del plan es un PORCENTAJE, no un párrafo** (`goal_pct`, 1..100), y se mide contra el cumplimiento del programa. Y el ciclo del plan gana su SALIDA: el plan CERRADO que nunca obligó a nadie **sí se borra**, y el que sí obligó **se REABRE** (CERRADO → EN EJECUCIÓN) con motivo auditado | `goals` era texto libre, así que el plan enseñaba "62% de cumplimiento" sin nada contra qué compararlo: un indicador sin meta deja al lector sin saber si eso está bien, y es justo lo que el auditor viene a preguntar. Lo de reabrir lo destapó el cliente en una frase —"el real está cerrado"—: la regla "cerrado no se borra ni se reabre" era correcta cuando podían convivir varios planes del mismo año, y con la #71 se convirtió en una TRAMPA. Un plan de ensayo que alguien cerró probando el botón se queda con 2026 para siempre: no se puede planear el año, no se puede programar nada, y la única salida real era entrar a la base de datos. La respuesta no es un permiso de "control total" que se salte las reglas —eso solo mueve el problema— sino que **la operación exista y deje rastro**: reabrir queda en la auditoría con quién, cuándo y por qué; borrar no dejaría nada, y por eso borrar se reserva al plan sin una sola obligación, donde no hay registro de personas que proteger. Vuelve a EN EJECUCIÓN y no a BORRADOR: sus renglones ya obligaron a gente real, y decir que el año está sin aprobar sería falso |
| 73 | **El plan ADOPTA la obligación que ya existe en vez de crear una segunda.** `materialize()` estampa `plan_item_id` sobre la obligación abierta (o cumplida) que la persona ya tiene con esa formación; solo crea una nueva a quien no tenga ninguna. Los indicadores del plan pasan a filtrar por `plan_item_id` y **ya no por `source = PLAN`** | Una capacitación del plan obliga a marcar Quiénes, y el plan deriva a quién obligar **de los ya obligados** (`projected.resolve`): el solape no era un caso raro, era el 100% de las veces. Cada persona acababa con DOS obligaciones de la misma formación, y de ahí salían tres daños — aparecía dos veces en sus pendientes con dos vencimientos; terminarla cerraba UNA (`closeAssignment` cierra la de vencimiento más cercano) y la otra quedaba viva hasta VENCER, así que figuraba incumplida quien había cumplido; y la peor, la inscripción se ataba a esa misma obligación más cercana —normalmente la del requisito—, de modo que la cobertura del plan podía marcar **0% con toda la empresa capacitada**. La obligación de una persona con una formación es UNA: lo que el plan necesita no es una fila propia sino saber CUÁL cuenta para él. `source` dice quién la creó; `plan_item_id`, qué renglón la mide. La regla de oro 2 no se debilita, porque lo que la sostiene es el ESTAMPADO y no la columna `source`: solo entra en los números lo que el plan marcó al aprobar o al agregar el renglón, y quien ingrese después no lleva ese sello. Al borrar el plan o cancelar un renglón, lo adoptado NO se borra ni se retira: solo pierde el sello, porque lo creó un requisito que sigue vigente |
| 74 | **`requiresAssessment` y `requiresSurvey` se DICEN y quedan en la auditoría, pero NO bloquean publicar** (`activities/type-requirements.ts`). El diálogo de publicar lo avisa antes de pulsar; el servidor lo escribe en `VERSION_PUBLISHED` como `publicadaSinLoQuePideElTipo` | Los dos campos se sembraron en el Sprint 1 y **no los leía nadie**: una "Capacitación del plan" —que los tiene los dos en `true`— se publicaba con un video y nada más, sin que ninguna pantalla lo mencionara. Lo roto no era que se pudiera publicar sin examen: era el SILENCIO, y el precio se paga en la auditoría, donde sin examen no hay nota que enseñar y sin encuesta no hay nivel 1 de Kirkpatrick. No se convierte en muro por dos razones concretas: (1) el tenant **todavía no puede editar el `config` del tipo desde la interfaz**, así que bloquear una regla que nadie puede ajustar deja encerrado a quien no la comparta; y (2) **ni una sola de las 19 pruebas de punta a punta añade evaluación** y ocho publican tipos que la piden — eso no es un descuido de las pruebas, es la señal de que la regla no está acordada con el cliente. Se convierte en compuerta el día que el config del tipo se edite desde la interfaz |
| 75 | **Programar una jornada de una capacitación del plan ES ponerla en el plan.** Al crear la convocatoria, el servidor le crea el renglón en el plan de su año —el mes sale de la fecha— **si ese plan está en BORRADOR** | Había tres caminos para crear una jornada —el plan, la pestaña Programación de la ficha y el módulo Convocatorias— y **solo el primero creaba el renglón**. Lo reportó el cliente haciendo lo natural: llenó ficha, contenido, Quiénes y programación, publicó la convocatoria, y el plan seguía vacío con la ficha diciendo "esta capacitación no está en el plan de 2026" al lado de un botón para programarla otra vez. Su lectura fue la correcta: *"no sé si es redundante, porque se supone que si se programa se debe crear en el plan"*. Por los otros dos caminos la jornada quedaba huérfana: se dicta, la gente asiste, y no cuenta para el cumplimiento de nadie. Se hace en el SERVIDOR y no en la pantalla por lo mismo que la Decisión #69: depender de que alguien pase por una pantalla es depender de que se acuerde. **Solo en plan BORRADOR** porque un renglón en un plan vivo nace obligando a gente real y la Decisión #55 exige decir POR QUÉ — y un motivo no se inventa por detrás, así que ahí sigue preguntándolo la ficha. Y `addPlanItem` deja de dar 409 si el renglón ya existe: pone al día el mes y devuelve el plan, porque lo que la persona quiso hacer ya está hecho |
| 76 | **La obligación de una capacitación del plan la dispara EL PLAN**, no un requisito: `RuleTrigger` gana el valor `PLAN`, el motor de requisitos NO materializa esas reglas, y la pestaña Quiénes deja de preguntar disparador, plazo y recurrencia para ese tipo | Un requisito es, por definición, *"una obligación viva en el tiempo"*: nace al ingresar, al entrar a un grupo o por calendario, y **sigue captando a quien llegue después**. Una capacitación del plan no es eso — pasa el mes que diga el plan, a la gente que el plan congeló al aprobarse—. Usar un requisito normal producía dos daños a la vez: cada persona acababa con **dos obligaciones** de la misma formación con dos vencimientos que competían (la del requisito y la del plan), y el requisito seguía obligando a quien ingresara en septiembre a la jornada de marzo, que es exactamente lo que la regla de oro 2 existe para impedir. La regla sigue guardando A QUIÉNES —es una decisión del analista y hay que poder consultarla antes de aprobar— pero no genera nada por su cuenta. Y los tres campos salen de la interfaz, no se ocultan: un campo que se ve y no hace nada es peor que no tenerlo, porque quien lo rellena cree que decidió algo. En su lugar la pantalla dice de dónde sale la fecha. Lo fuerza el SERVIDOR ignorando lo que mande el cliente: no es una preferencia de la pantalla, es una consecuencia del tipo, y por una llamada directa a la API volvería a colarse el requisito que dispara solo |
| 77 | **Se puede PROGRAMAR una convocatoria con el contenido en borrador; lo que no se puede es PUBLICARLA.** Se quita la validación de `offerings.create` y se deja la de `publish`, que ya existía | Lo preguntó el cliente: *"¿por qué hay que publicar para poder programar? Esto hace más lento el proceso, ¿es lo correcto o es hueco?"*. Era hueco: para planear el año en enero —"Manejo defensivo, marzo, Cali"— el contenido de marzo todavía no existe, así que o se publicaba una capacitación vacía o no se podía planear. Y **no protegía nada**, porque la compuerta de verdad ya estaba en `publish()`: una convocatoria no se publica si su versión no lo está. El invariante no cambia ni un milímetro —**nadie queda citado a contenido que todavía puede cambiar**— porque una convocatoria en borrador no cita a nadie, no congela proyectados, no abre el candado y no deja aprobar el plan (`PLAN_OFFERINGS_NOT_PUBLISHED`). Lo único que hace es reservar el sitio en el calendario, que es exactamente lo que se hace al planear un año. La pantalla lo dice mientras tanto, y el desplegable marca las versiones en borrador: ofrecerlas sin decirlo sería peor que no ofrecerlas |
| 78 | **"Agregar convocatoria existente" se QUEDA, pero solo ofrece capacitaciones del plan** | Se planteó quitarlo —desde la #75 una convocatoria de una capacitación del plan entra sola— y hay un caso donde es la ÚNICA vía: el plan ya **APROBADO**. Ahí nada entra solo, porque un renglón nuevo obliga a gente real y exige motivo (#55); sin este botón, una convocatoria ya creada no tendría forma de entrar y sería un callejón sin salida. También sirve para volver a enganchar un renglón quitado por error. Lo que sí estaba mal es QUÉ ofrecía: todas, incluidas inducciones y extraordinarias, cuyo tipo dice `participatesInPlan: false`. Engancharlas movía el cumplimiento del plan con algo que por la regla de oro 2 no debe tocarlo, y era fácil de hacer sin darse cuenta porque la lista no distinguía |
| 79 | **Un renglón del plan tiene DOS acciones, no una: "Quitar del plan" y "Cancelar la jornada".** Cancelar la jornada cancela la CONVOCATORIA —que es donde vive el hecho— y eso arrastra el renglón, **retira las obligaciones abiertas que nacieron del plan** y **avisa a quien estaba citado** | Solo existía "Quitar", que no decía qué quitaba, no pedía nada y dejaba la convocatoria publicada: la gente seguía esperando una sesión que nadie iba a dictar. Y "cancelar el renglón" —que el modelo soportaba y es lo que pasa de verdad cuando una jornada no se da— **no existía en pantalla**. Son dos intenciones distintas y merecen dos nombres: *quitar* es "esto no va en el plan" (solo en borrador, no obliga a nadie); *cancelar* es "esto no se va a dictar", un hecho del mundo que pide motivo. Además `offerings.cancel` ponía el renglón en CANCELADA por su cuenta, saltándose la retirada de obligaciones de la #73: cancelar desde la convocatoria dejaba viva la obligación de gente que ya no tenía jornada. Cancelar tiene que llegar hasta las personas o no es cancelar |
| 80 | **Lo que no cabe en una línea de texto no se elige en un `<select>`**: `components/ui/pick-list.tsx`, un grupo de radios con filas que muestran código, formación, tipo, estado y fecha. Y el vacío se EXPLICA | Una convocatoria no es "CONV-2026-000420": es esa formación, de ese tipo, en ese estado y en esa fecha, y un desplegable nativo solo sabe enseñar lo primero, en gris, sin poder comparar dos. Peor con una lista FILTRADA: el cliente reportó *"buscar la convocatoria no funciona"* y la búsqueda funcionaba perfectamente —202 resultados para "Capacitacion"—; lo que pasaba es que el filtro por tipo vaciaba la lista **en silencio**. Un `<select>` vacío no puede decir si es que no existe o que no se ofrece, así que un filtro silencioso se lee siempre como un fallo. El vacío ahora tiene título y explica el porqué, que es lo único que convierte un filtro en ayuda. Es un `radiogroup` de verdad, no `div`s con `onClick`: quien navega con teclado elige igual |
| 81 | **Una evaluación se arma ENTERA desde su propia pantalla** (`/evaluaciones/[id]`), con tres formas de poner preguntas que conviven en el mismo examen: **escribirla ahí mismo** (se crea en el banco y entra), **traerla del banco**, y **bloques al azar** de una categoría | El constructor era un cajón lateral que solo sabía hacer una cosa: "N preguntas al azar de la categoría X". Escribir las preguntas era otra pestaña, con otro vocabulario (categoría, banco, versión), y armar un examen de diez preguntas CONCRETAS —que es lo que pide una inducción— era **imposible desde la interfaz**, aunque la API soportara `mode: FIXED` desde el Sprint 2: el `getById` devolvía `fixedQuestionVersionIds` (uuids de VERSIÓN) sin enunciados y sin el id de la pregunta, así que ni se podían mostrar ni volver a guardar. Se enriquece el servidor con `fixedQuestions` resueltas y EN ORDEN —el orden es una decisión de quien arma el examen y `findMany` no lo respeta—. Los bloques al azar se quedan y se explican, porque resuelven algo real que las preguntas fijas no: con 116 personas rindiendo lo mismo, un cuestionario fijo se comparte entero el primer día |
| 82 | **El examen en escritorio no es el de móvil estirado**: en `lg` aparece un PANEL con la cuadrícula de preguntas —cada número dice si está respondida y lleva a ella de un clic— y la barra de segmentos se queda solo en móvil | Ya se había ensanchado la columna (448 → 672 px) y no bastaba: seguía siendo una pantalla de teléfono centrada en un monitor. Lo que falta en escritorio no es ANCHO sino un sitio donde mirar: quien rinde veinte preguntas necesita saber todo el rato cuánto lleva, cuánto le queda de tiempo y **cuáles dejó en blanco**, y en móvil eso solo cabe como una barra de segmentos que no dice cuál es cuál. Volver a revisar la 7 pasa de seis pulsaciones a una. La columna de la pregunta mantiene su tope aunque haya sitio: una línea de 1400 px no se lee, se recorre |
| 83 | **Una evaluación tiene las mismas acciones y en el mismo sitio que una formación**: descartar el borrador (`DELETE /assessments/versions/:id`) y eliminarla (`DELETE /assessments/:id`), que no existían | La acción opuesta a publicar tiene que estar al lado de publicar. No estaba, así que abrir una versión nueva "a ver qué tal" te dejaba atrapado: la única salida era publicarla. Eliminar tampoco existía. Las dos con la frontera de siempre —no se borra lo que ya es EVIDENCIA—: no se descarta la ÚNICA versión (dejaría la evaluación vacía, un estado que el resto del producto no sabe leer) y no se elimina una que alguien ya respondió (esa nota es suya) ni una que está dentro de una formación. El mensaje dice CUÁL de las dos cosas lo impide y con el número delante: "no se puede" a secas obliga a adivinar. Y desde el contenido de una formación se entra a **Armar preguntas**: faltaba ese enlace y era lo que dejaba invisible el constructor entero |
| 84 | **Un `<select>` no es el selector del producto**: `components/ui/combo.tsx` — buscador que aparece solo cuando hace falta (≥8 opciones, o siempre que se pregunte al servidor), filas con código, tipo, estado y una línea de apoyo, y teclado completo | El nativo tenía tres problemas y ninguno era estético: no se puede buscar (con 250 convocatorias elegir es girar la rueda), solo pinta una línea de texto gris (una convocatoria es su código, su formación, su tipo, su estado y su fecha), y **miente cuando la lista viene filtrada**. Con pocas opciones el buscador es ruido y no aparece; con muchas es lo único que hace la lista usable. `onSearchChange` deja que el padre pregunte al SERVIDOR, que es la cuarta vez que este proyecto se topa con lo mismo: filtrar en el cliente sobre las 100 que quepan hace que la recién creada no exista nunca (ver RUNBOOK). Dos trampas que costaron una corrida cada una: el `combobox` **no se deshabilita** cuando aún no llegaron las opciones —apagado medio segundo se lee como roto—, y `options` **no puede estar** en las dependencias del efecto de apertura: cada respuesta del servidor borraba lo que se estaba escribiendo |
| 142 | **Qué pasa cuando llega la ronda siguiente y la anterior no se hizo lo decide la EMPRESA, no el código**: `config.defaultOnExpiry` con tres valores —`ESPERA`, `ACUMULA`, `CIERRA`— y un estado terminal nuevo, `EXPIRED_NOT_DONE` ("NO REALIZADA") | Lo preguntó el cliente sobre la reinducción: *"cuando se vence no aparece la otra porque no la ha terminado; ¿qué debe pasar?"*. Lo que pasaba —no abrir nada hasta que la anterior quedara CUMPLIDA— tiene un efecto que casi nadie quiere: **quien nunca la hace desaparece del denominador de todos los años siguientes**, así que el peor incumplidor sale de la cuenta y la cobertura del año siguiente se ve mejor de lo que es. Un indicador que mejora cuando alguien incumple está roto. `CIERRA` es lo que hace el cumplimiento por CALENDARIO —cada campaña es su periodo y el periodo cierra, que es como lo pregunta el auditor año por año— y necesita estado propio porque ninguno de los que había sirve: RETIRADA y EXIMIDA **no** cuentan como incumplimiento y esto **sí**. Lo cumplido nunca se cierra, y una eximida o una retirada no se pisan: ya tienen su explicación escrita. Vive en el TIPO y no en cada formación porque es política de empresa. La semilla lo pone en `CIERRA` solo para Reinducción y deja `ESPERA` en el resto, para no cambiarle el comportamiento a nada existente. La decisión es lógica pura en `next-cycle.ts`, probada sin base |
| 143 | **Una obligación no puede vencer antes de que existiera la regla que la crea**: `computeFirstDueAt` ancla en el máximo entre la creación del requisito y la entrada a la audiencia | Las audiencias se REUTILIZAN entre formaciones (y está bien que así sea: si no, "los conductores" acabarían siendo cinco audiencias gemelas), así que "toda la empresa" puede llevar meses creada. El ancla era `joinedAt`, de modo que al estrenar un requisito nuevo la gente ya llevaba meses *dentro del grupo* y su plazo se contaba desde entonces. Con una audiencia lo bastante vieja la fecha cae en el PASADO, y la gracia de 30 días —que existe justo para no inventar incumplimientos— no se disparaba nunca porque comparaba contra el mismo `joinedAt` viejo. **Medido**: audiencia de 60 días, requisito de 30, **7 de 7 obligaciones nacidas vencidas** con fecha de hacía un mes. En producción son 600 personas en rojo el día que se publique la reinducción. Lo encontró el recorrido de punta a punta de la reinducción |
| 144 | **Un informe de cumplimiento no cuenta lo que ya no se le exige a nadie**: los tres informes filtran por `ESTADOS_RETIRADOS` (`WITHDRAWN_LEFT_AUDIENCE`, `WITHDRAWN_PLAN_ITEM_CANCELLED`), y `resolverEstadoEjecucion` recibe el estado de la OBLIGACIÓN además del de la inscripción, con dos estados de lectura nuevos: **No realizada** y **Eximida** | Es la mitad que le faltaba a la #142. El motor escribía `EXPIRED_NOT_DONE` y el informe lo leía como **"sin empezar"**, que dice justo lo contrario: una campaña cerrada sin hacer no es trabajo por empezar, es el incumplimiento de un periodo que ya cerró. Y debajo había algo peor: los informes **no filtraban por estado ninguno**, así que toda obligación retirada seguía contando. `00-el-motor.md` §7 afirmaba que la lista blanca protegía —cierto para las consultas de lo abierto, falso para los informes—, y esa frase es la que hizo que nadie mirara. **Medido**: 96.246 retiradas contra 24.477 vivas; el avance global salía 224/121.819 = **0,18%** cuando lo real es 224/25.164 = **0,89%**, cinco veces peor de lo que era, y el informe pasó de 121.819 renglones a 25.208 — sobraba el 79%. La EXIMIDA sale del denominador (dejarla dentro pone techo al indicador y castiga una decisión legítima y escrita); la NO REALIZADA se queda, porque es exactamente lo que hay que ver. Es el mismo argumento que ya estaba escrito para quien deja la empresa, sin aplicar al estado de la obligación. Lo encontró `reinduccion-ciclos.mjs`, el primer recorrido que miró qué enseña el informe de una ronda cerrada |
| 145 | **Dos condiciones variables se combinan con `AND`, nunca esparciendo un objeto sobre otro**: en `projected-audience.service.ts`, la tajada de la jornada y la pertenencia a las audiencias de los requisitos van en `AND: [eligible, {...}]` | Las dos usaban la clave `audienceMembers` y la segunda pisaba a la primera **en silencio**: la jornada acotada proyectaba a TODOS. **Medido** en las cinco facetas con datos: area 405 y 405 donde son 198 y 207; cargo 345 y 345 donde son 288 y 57; tipo de cargo 904 y 904 donde son 345 y 559. Y una tajada sobre un grupo sin obligados devolvia el total entero en vez de cero. El acotamiento se guardaba bien y hasta se nombraba en el texto ("...de «SGI»") con el numero sin acotar al lado: la frase decia que estaba cortado y el numero no. Publicar CONGELA los proyectados, asi que dos jornadas de 405 para 405 personas dejan el denominador del ano en 810 y la cobertura sin poder pasar del 50% — que es exactamente lo que la cabecera de ese archivo dice que la tajada existe para impedir, descrito arriba y reintroducido una rama mas abajo. No se vio porque el escalon de los YA OBLIGADOS usa la clave `assignments`, que no choca: **el reparto funcionaba despues de aprobar el plan y fallaba antes**, que es cuando se decide como partir las jornadas. Lo pregunto el cliente ("¿se suman bien?") y lo encontro `plan-tajadas.mjs`, que prueba las siete facetas |
| 146 | **Ajustar los proyectados se ofrece DESPUES de publicar, no dentro del cajon de publicar**: publicar congela lo derivado y punto; corregir es otra decision, con su boton en la tarjeta de Proyectados y su propio cajon | Lo pregunto el cliente ("¿es util o es redundante?"). Es util —la Regla de oro 3 existe porque la realidad se mueve despues de congelar— pero estaba en el momento equivocado: al publicar, el numero acaba de derivarse de los obligados de hoy y no ha tenido tiempo de quedarse viejo. Ofrecer corregirlo ahi invita a teclear encima de un dato exacto, y el motivo —que es la evidencia que lee quien audita— acaba diciendo "ajuste inicial", que no explica nada. Separadas, cada motivo dice algo: "ingresaron 7 conductores despues de congelar". La regla no cambia (se deriva, se congela, se corrige con motivo de 10 caracteres minimo); cambia CUANDO se ofrece. `proyectados-ajuste.mjs` prueba la situacion entera: congela 97 exactamente lo derivado y sin motivo, entran 2 personas, hoy se derivarian 99 y **el congelado no se mueve solo**, ajustar sin motivo o con "ok" o con -1 da 422, y ajustar bien deja 99 con el motivo escrito y **sigue congelado** |
| 147 | **Las pruebas de punta a punta son DOS capas: una estandar derivada de la configuracion, y una por tipo escrita a mano** (`estandar.mjs` + `<tipo>.mjs`) | Lo pidio el cliente: "pruebas estandarizadas para cada tipo, para cuando se agreguen cambios". Ocho recorridos escritos a mano prueban muy bien lo propio de cada tipo y tienen dos grietas que crecen: cambiar algo COMUN obliga a acordarse de ocho archivos —y el que se olvide sigue en verde probando lo de antes—, y un tipo NUEVO creado por el cliente desde Configuracion no lo mira nadie. La estandar recorre **los tipos que existan** y deriva las expectativas de `activity_types.config` en vez de llevar una tabla escrita aparte, porque una tabla escrita aparte es exactamente lo que se desincroniza: asi, cambiar el tipo desde la pantalla cambia lo que se espera y la prueba sigue siendo cierta sin tocarla. Lo que comprueba no es "la induccion general hace X" —que envejece— sino **que el sistema honra su propia configuracion**. Lo primero que encontro fue una afirmacion FALSA en la documentacion de los recorridos ("publicar sin evaluacion se rechaza"): no se rechaza, la Decision #74 lo dejo en aviso a la auditoria, y sus dos motivos escritos han dejado de ser ciertos |
| 148 | **La fecha de una campana anual se valida en UN sitio, y el dia tiene que existir en ese mes**: `fixedDateSchema` en `packages/shared/src/schemas/fixed-date.ts`, y `nextFixedDate` acota el dia al ultimo del mes en vez de desbordarlo | El patron estaba copiado a mano en tres sitios —requisito, matriz por cargo y tipo de formacion— y los tres aceptaban `3[01]` en CUALQUIER mes. Con el dia desbordado no falla nada: `Date.UTC` se lo lleva al mes siguiente en silencio. **El tenant tenia la reinduccion en `09-31`**, asi que la campana vencia el 1 de octubre mientras la pantalla decia 09-31 — y el auditor leeria una fecha distinta de la que usa el sistema. Medido tambien: `04-31` -> 1 de mayo, `02-30` -> 2 de marzo. Se valida contra un ano BISIESTO para que `02-29` siga siendo elegible, y se acota ademas en el calculo porque la base ya tiene fechas escritas con el patron viejo y no se arreglan solas. No lo encontro ninguna prueba: lo encontro leer la configuracion real del cliente al escribir la guia de usuario |
| 149 | **Publicar sin lo que el tipo pide se RECHAZA** (409 `TYPE_REQUIREMENTS_MISSING`), y la salida es apagar la regla en el TIPO, no un "publicar igualmente" por formacion | Cierra la #74, que lo dejo en aviso por dos razones explicitas —el config del tipo no se editaba desde la interfaz, y ninguna prueba de punta a punta anadia evaluacion— y con una condicion escrita: *"se convierte en compuerta el dia que el config del tipo se edite desde la interfaz"*. Las dos caducaron. La razon de fondo no cambio: **un registro de capacitacion sin nota no sirve para una auditoria**, y el momento de impedirlo es antes de publicar. No se anade escape por formacion porque el escape bueno ya existe y es mejor: una empresa que no quiere evaluar sus pildoras lo dice UNA vez en el tipo y vale para todas; un "publicar igualmente" devolveria la regla a sugerencia, que es de donde venimos. Costo poner al dia tres pruebas de punta a punta, que era exactamente lo que la #74 predijo |
| 150 | **La primera ronda de una campana cae en la FECHA de la campana si falta mas que la ventana; si no, en los dias de gracia** | La pantalla decia "cada ano antes del 31 de marzo" y la primera vencia siempre a los 30 dias de publicarla: lo que el auditor lee y lo que el sistema hace no coincidian el primer ano. Pero anclarla siempre en la fecha tampoco valia —estrenarla el 15 de marzo daria dos semanas para que 1.060 personas la hagan—. La regla no es elegir una de las dos sino mirar cuanto falta, y el umbral es la **ventana de la propia recurrencia** (60 dias) y no un numero suelto: es la misma antelacion con la que el motor abre las rondas siguientes, asi que la primera se comporta como las demas en vez de tener su propia excepcion. Medido: publicada el 2026-09-04, vence el 31 de marzo de 2027 |
| 151 | **Quien ingreso hace menos de N meses no entra a la campana anual** (`exemptRecentHiresMonths` en el tipo; 6 para TRANSPRENSA) | Su induccion ES su actualizacion de ese ano: encimarle la reinduccion sobre una induccion a medio hacer es pedirle dos veces lo mismo, y lo habitual en las empresas es dejar fuera del ciclo a quien ingreso dentro de el. Sin esto habia que eximir a mano a cada ingreso reciente —unos cincuenta al ano en TRANSPRENSA— escribiendo cincuenta veces el mismo motivo, y un campo que siempre dice lo mismo deja de informar. Vive en el TIPO porque es politica de empresa, igual que la fecha de la campana. Solo afecta a la PRIMERA ronda de cada quien: a quien ya tiene historia con la regla la campana anterior si le toco. Medido: de 1.071 personas obliga a 747 |
| 152 | **Convocar a todos inscribe a los que CABEN, por orden de vencimiento**, en vez de fallar entero | Antes daba `OFFERING_CAPACITY_EXCEEDED`, cero inscritos y un mensaje que solo decia el cupo. Fallar era defendible —nadie quiere que el sistema elija 30 de 40 al azar— pero el problema no era elegir, era hacerlo **al azar**. Con un criterio que se explica en una frase y se defiende delante de un auditor —primero quien esta mas cerca de incumplir— convocar a los que caben es mejor que no convocar a nadie: quien queda fuera sigue obligado y sin inscribir, que es justo lo que la cobertura tiene que ensenar. La respuesta trae `sinCupo` para que la pantalla pueda decir lo unico util: "30 inscritas de 47 obligadas · faltan 17, programa otra jornada" |
| 153 | **Una condicion construida a partir de una lista de filas se escribe con `IN`, no con un `OR` por fila** | `withdrawLeavers` marcaba los avisos de lo retirado con un `OR` de un par (persona, formacion) **por obligacion**: mil clausulas en una sola condicion. **Medido con 1.116 personas: crear el requisito 1,0 s, retirarlo 61,1 s** — sesenta veces mas lento deshacer que hacer, y en pantalla un boton apagado un minuto. El `OR` ni siquiera hacia falta: el bucle va por regla y todas sus obligaciones apuntan a la misma formacion, asi que dos `IN` dan **el mismo conjunto exacto**. 61,1 s -> 1,3 s. Es la TERCERA vez que este patron muerde (antes: `syncPerson` con un INSERT por audiencia, 9,0 s -> 0,4 s; y `withdrawLeavers` recorriendo 569 reglas). Y lo destapo una prueba FUNCIONAL que empezo a agotar su tiempo: un test que se vuelve lento esta diciendo algo, y subirle el tiempo sin mirar lo habria enterrado |
| 154 | **Un tipo de formacion nuevo no cuesta codigo: cuesta una fila.** Se creo **RECERTIFICACION** (la competencia del puesto que caduca: montacargas, alturas, manipulacion de alimentos) sin tocar una sola linea de logica — una fila en `activity_types`, un bloque en el seed y un recorrido. Su `config` es: `BY_JOB_TITLE` + `EVENT` + `defaultRecurrenceMonths: 12` **sin** `defaultAnnualDate` + `defaultOnExpiry: ESPERA` + `exemptRecentHiresMonths: 0` + **`participatesInPlan: false`** | Es la comprobacion de la **#8**, que llevaba desde el diseno afirmando que `activity_types` es una tabla por tenant precisamente para que "otro tenant cree ONBOARDING/RECERTIFICACION sin codigo". Era una afirmacion, no un hecho medido; ahora esta medida. La **suite estandar `estandar.mjs` lo cubrio sola**, sin tocarla: es el primer tipo creado despues de la suite, y prueba que el contrato se deriva de `config` y no de una lista de tipos escrita a mano. Sobre por que un tipo y no una induccion especifica que se repite: las dos cuelgan del cargo y usan el mismo motor, pero **el tipo es lo que lee el auditor** — la especifica pregunta "¿se la hicieron cuando llego?" (hecho pasado) y la recertificacion "¿esta vigente HOY?" (estado que caduca); una especifica vencida es una tarea pendiente, una recertificacion vencida es **alguien que no puede hacer su trabajo**. Tres valores de la config son obligatorios, no preferencias: (a) **aniversario y no fecha fija**, porque un certificado vence el dia de cada persona — con campana, quien se certifico en agosto figuraria al dia hasta marzo con la habilitacion caducada, y el indicador mentiria donde mas importa; (b) **`participatesInPlan: false`**, porque el servidor fuerza recurrencia NULA a lo que participa del plan, asi que un `true` matarian el aniversario **en silencio** y el tipo dejaria de servir sin dar error; (c) **`ESPERA` y no `CIERRA`**, al reves que la reinduccion, porque una habilitacion vencida sigue siendo la que hay que renovar — no se pasa pagina. Y `exemptRecentHiresMonths: 0`, tambien al reves que la reinduccion: a quien lleva un mes se le puede perdonar la charla anual, no la habilitacion para operar un montacargas. Verificado por `recertificacion.mjs` (11 pasos, seguimiento incluido) y `estandar.mjs`. Detalle en `docs/modulos/formaciones/07-recertificacion.md` |
| 155 | **Lo que una persona ya CUMPLIO no se le vuelve a exigir porque cambie de cargo.** Al generar la ronda 1 de una regla para quien no tiene historia con ella, se mira si ya completo **esa misma formacion** por otra: si no se repite, no le nace nunca; si su constancia sigue vigente, no le nace hasta la ventana de esa vigencia y **con SU vencimiento**; si caduco, le nace como a cualquiera con sus dias de gracia. Solo cuenta lo **CUMPLIDO**, nunca lo eximido ni lo retirado | La deduplicacion del motor es POR REGLA (indice unico regla+persona+ronda), que es correcto mientras cada formacion cuelgue de un solo cargo y deja de serlo en cuanto la matriz repite una formacion en varios puestos — que es lo normal en transporte: la induccion de bodega vale para auxiliar, montacarguista y coordinador. Sin esto, a quien la completo y lo ascienden le nace la ronda 1 de algo que acabo el mes pasado, con constancia emitida, y no hay nada en su pantalla que se lo explique. **Heredar el vencimiento y no reiniciarlo** es la mitad que importa en una habilitacion: el certificado es de la PERSONA, no del cargo, y cambiar de puesto no puede ni adelantar ni retrasar su caducidad. **Nunca se hereda una fecha ya pasada**: una obligacion no puede nacer vencida (la guardia de `computeFirstDueAt`), y quien entra a un cargo con la habilitacion caducada esta en la misma situacion que un ingreso nuevo. Y solo lo cumplido cuenta porque una eximida o una retirada no son evidencia de que la persona sepa hacer el trabajo: son la explicacion de por que no se le exigio, y esa explicacion pertenece al cargo donde se escribio. `decidirPrimeraRonda` en `next-cycle.ts` (logica pura, 6 unitarias) y paso 14 de `induccion-especifica.mjs`. **Lo que NO cubre, dicho:** una formacion exigida por dos reglas VIVAS a la vez —cargo y area, solo posible en tipos de alcance `MANUAL`— sigue naciendo dos veces |
| 156 | **Una campana se satisface por PERIODO; un aniversario, por fecha de cumplimiento.** El ancla de la ronda siguiente la elige `cycleAnchor`: con `fixedDate` se ancla en el **vencimiento** de la ronda que se cumplio, con `everyMonths` en su `completedAt` | El ancla era `completedAt` para las dos, y con una campana eso **acusaba de incumplir exactamente a quien cumplia**. Quien hacia la reinduccion el 20 de marzo dejaba el ancla en el dia 20; `nextFixedDate` devuelve la ocurrencia siguiente al ancla, que es el **31 de marzo del mismo ano**; la ventana de 60 dias ya estaba abierta, y al dia siguiente de cumplir le nacia la ronda 2 con el mismo vencimiento que acababa de satisfacer — vencida el 1 de abril y cerrada como **NO REALIZADA** diez meses despues. Al que la hacia tarde o no la hacia no le pasaba: su ancla caia despues del 31 y su siguiente era la del ano que viene. **Un indicador que solo castiga a quien cumple esta al reves**, y de la forma mas dificil de ver. No lo cazo ningun recorrido y sigue sin cazarlo: `reinduccion-ciclos.mjs` comprime la recurrencia a un mes para no esperar un ano, y una campana **no se puede comprimir** — su periodo es el ano. Probado con 5 unitarias sobre las funciones reales de fecha (`due-date.spec.ts`), incluidas las dos esquinas: adelantarse no adelanta la campana y hacerla tarde no la corre. **La leccion:** el truco de comprimir la recurrencia solo prueba lo que se puede comprimir; lo que depende de una FECHA DEL CALENDARIO —campana anual, ultimo dia del mes del plan— se prueba en la logica pura |
| 157 | **Una formacion se puede dar por cumplida por TRES vias, no por una: la plataforma, la LISTA DE ASISTENCIA de una jornada, y el PAPEL de un tercero.** La asistencia va con el `kind` (`EVENT`, la dicte como la dicte) y **no con la modalidad**; cerrar por asistencia no pasa por `evaluate` y deja la evidencia en `attendance_records` (los tres estados PRESENT/ABSENT/JUSTIFIED, el metodo y quien marco); quien no vino la SIGUE debiendo; con papel de tercero NO se emite constancia propia y sin papel SI; y **el papel manda** sobre la vigencia que calcula la recurrencia (`assignments.valid_until_override`, leido por `proximoVencimiento`). Lo que decide la empresa es una sola cosa: `activity_types.config.tracksExternalCertificate` | Hasta el 2026-09-05 **no habia forma de registrar una formacion presencial**: `CompletionService.evaluate` solo lo llamaban el reproductor y los intentos —los dos del lado del aprendiz— y `POST /offerings/:id/complete` cerraba la jornada sin tocar a ninguna persona. En una empresa bajo SG-SST la mayor parte del plan anual se dicta en salon, y encima de esa capa esta construido TODO lo demas (los siete tipos, el plan con proyectados y tajadas, la cobertura, las constancias, el Seguimiento): **el indicador de cumplimiento enseñaba cero de todo lo que de verdad se hizo**. Se generalizo a "¿como consta que cumplio?" en vez de anadir un campo a un tipo, porque la respuesta cambia por formacion y no por clase de formacion — una capacitacion del plan que dicta la ARL se acredita por asistencia sola, una recertificacion de montacargas por asistencia MAS papel, y una induccion virtual por la plataforma. **`kind` y no modalidad** porque un webinar en vivo de la ARL tampoco deja contenido completado y si tiene lista de asistentes. **No pasa por `evaluate`** porque para una jornada de salon los contenidos vistos y los examenes aprobados no existen ni van a existir; no es un atajo alrededor de la regla, es que la evidencia es otra — pero salta la evaluacion que el tipo exige, que es justo lo que un auditor cuestionaria, y por eso queda escrito quien respondio por ella. **Sin constancia propia cuando hay papel** porque dos documentos con dos numeros para un mismo hecho es peor en auditoria que ninguno. Y **el papel manda** contradiciendo a proposito la #111 (*"la vigencia sale de la recurrencia"*): la fecha de un certificado de un organismo acreditado no la pone la empresa, y si la ARL certifica por tres anos, reclamarla al ano inventa un incumplimiento sobre alguien con su habilitacion vigente. Lo decidio el cliente. `asistencia.mjs`, 12 pasos con seguimiento, midiendo "el papel manda" con un certificado a 30 dias sobre una recurrencia de 12 meses — la ventana de 60 dias lo hace medible hoy, sin tocar el reloj. **Y una correccion del mismo dia, dentro de la misma decision:** la primera version le puso columnas de asistencia a `enrollments` sin ver que **`attendance_records` ya estaba en el esquema desde el Sprint 5** —con los tres estados, el metodo (INSTRUCTOR/QR/SIGNATURE), la justificacion, la firma y quien marco— y vacia porque nadie la escribia; al lado, `session_acts` para el acta. Dos casas para el mismo hecho es el problema que este proyecto ya conoce por el otro lado (el informe de Vencimientos leyendo `certification_grants`, que tampoco escribe nadie), asi que se corrigio con la tabla todavia vacia. La leccion es de metodo y vale mas que el caso: **antes de anadir una columna, mirar si el modelo ya la tiene** — este esquema se diseno entero en el Sprint 0 y lleva partes esperando. **Y una ampliacion del 2026-09-06, que cazo el cliente:** lo de acreditar con papel de un tercero vivia solo en el TIPO, y no basta — *"el plan puede que haya capacitaciones de ARL o externo que emitan o no certificados oficiales, o extraordinaria"*. Dentro de la MISMA clase de formacion conviven la charla de seguridad vial que dicta la ARL y no certifica nada, y el curso de alturas que dicta la ARL y si; preguntarlo solo por tipo obliga a elegir mal en la mitad de los casos. Se bajo a la formacion con la MISMA cascada que la constancia y la eficacia (`decidirCertificadoExterno`, junto a sus dos hermanas): **el tipo pone el punto de partida y la ficha puede desviarse**, `null` = lo que diga su tipo. NO se congela en la version, al reves que `issuesCertificate`: aquello queda estampado en un papel que hay que poder explicar dentro de dos anos, y esto solo decide que campos pide la lista el dia de la jornada. En la misma revision: **el EMISOR sale de la jornada** (`executedByOther`) y no se teclea por persona —lo unico propio de cada una es su numero—, y la lista **desaparece de las jornadas en BORRADOR y CANCELADAS**, donde el servidor ya la rechazaba pero la pantalla seguia ofreciendo el boton. Cubierto por `asistencia-matriz.mjs`: los siete tipos x tres modalidades, las cinco facetas del acotamiento medidas por DELTA sobre gente que crea la propia prueba, y la correccion de una lista ya tomada. Detalle en `docs/modulos/formaciones/08-evidencia.md` |
| 158 | **Como se cierra una jornada —por lista de asistencia o por lo que cada quien haga en la plataforma— NO se deduce: se pregunta, con un defecto sensato.** `offerings.closes_by_attendance`, `NULL` = lo que diga su modalidad (presencial e hibrida por lista, virtual por plataforma). Lo unico que no se negocia: una convocatoria PERMANENTE nunca lleva lista, se marque lo que se marque | La regla derivada se rompio **dos veces en dos dias**, y las dos con un caso real del cliente. Primero se ato al `kind` —toda jornada `EVENT` lleva lista— y la rompio una **capacitacion del plan con fecha pero VIRTUAL y con contenido**: se convoca, si, pero la persona hace el temario en la plataforma y pedir lista ahi es pedir la evidencia equivocada. Se cambio a la MODALIDAD —presencial e hibrida por lista— y la rompio una **capacitacion que dicta la ARL por videollamada en vivo**: es virtual y SI tiene lista de quien se conecto. La leccion no era que faltara una tercera regla mejor: **la respuesta depende de como se dicto ESA sesion, y eso solo lo sabe quien la programa**. Cualquier regla que lo deduzca acierta para unos tenants y falla para otros, y el cliente lo dijo con todas las letras: *"hay que crear el software parametrizable, no por como lo hace un cliente"* — TRANSPRENSA casi no usa presencial en el plan, pero sus inducciones especificas son todas presenciales, y otro cliente lo tendra al reves. **Y la leccion de metodo, que vale mas que el caso:** cuando una regla derivada se rompe dos veces seguidas, el problema no es la regla sino que se esta deduciendo algo que hay que preguntar — y la senal de alarma es tener que justificarla con un caso INVENTADO. La version 1 se defendio con "el webinar en vivo", que este cliente no tenia, y ese mismo caso acabo siendo el que rompio la version 2. La logica vive en `cierre-de-la-jornada.ts` (pura, sin base, 11 unitarias) y la pantalla NO la reimplementa: el detalle de la jornada trae `admiteAsistencia` resuelto, porque una condicion que ya cambio dos veces es justo la que no puede vivir en dos sitios. En la misma decision: **si la jornada la dicta la empresa (`executedBy: PROPIOS`) no se pide certificado de un tercero** —no hay tercero— pero eso es un DEFECTO de pantalla y no una compuerta: la API lo sigue aceptando si la formacion lo lleva, porque hay tenants (un centro de entrenamiento acreditado) para los que "propios" y "certificado oficial" conviven, y convertir nuestra suposicion en un rechazo seria decidir por ellos. Verificado por `asistencia.mjs` (pasos 18-19) y `asistencia-matriz.mjs`. **AMPLIADA el 2026-09-21 (`PENDIENTES` 2.7): la pregunta era UNA y tenian que ser DOS.** `closes_by_attendance` respondia a la vez QUE ACREDITA y SI SE TOMA LISTA, asi que elegir una descartaba la otra — y el cliente dio con el hueco: *"la formacion tiene evaluacion y se cierra por contenido, pero se quiere el QR, la firma o el acta como constancia de que estuvo presente"*. Se sustituye por `offerings.completion_requirement` (`ATTENDANCE` · `CONTENT` · `BOTH`, `NULL` = lo que diga la modalidad) **y** `offerings.takes_attendance` (`NULL` = se toma si la lista acredita). Lo que cambia de fondo: **la evidencia documental deja de ser una compuerta** —con `CONTENT` + lista, el QR, la firma y el acta van al expediente sin cerrar nada— y aparece **«asistio Y aprobo»**, que es lo que pide un auditor en una presencial con examen; quien asiste pero reprueba **sigue debiendola**. Dos invariantes que el codigo impide romper: si la lista acredita, la lista se toma (o la jornada no podria cerrarse nunca), y una PERMANENTE sigue sin lista pase lo que pase. La migracion `20260921160000` es total y sin perdida (`true`→`ATTENDANCE`, `false`→`CONTENT`, `null`→`null`): **ninguna jornada ya dictada cambia de significado**. La leccion de metodo, que es la de #158 una vuelta mas: cuando una opcion «no cabe», antes de añadir un valor hay que mirar si el campo esta respondiendo dos preguntas. 459 unitarias (matriz de 108 combinaciones) y `exigencia-y-lista.mjs` de punta a punta |
| 159 | **Lo que dependa de como trabaja una empresa se CONFIGURA; lo que no, se deduce del modelo. Ninguna regla nuestra puede tapar una decision que el tenant ya podia tomar.** Se aplico quitando una excepcion cableada: al cerrar por asistencia, con papel de un tercero NO se emitia la constancia propia | La razon que la justificaba sonaba bien —*"dos documentos con dos numeros para un mismo hecho confunden en una auditoria"*— y era nuestra, no del cliente, que la cazo: *"que un externo genere certificacion no quiere decir que no deba generarse la interna; la constancia interna la decide el TIPO"*. Estaba mal por dos motivos y el segundo pesa mas que el primero. **(a) No son el mismo hecho:** la constancia de la empresa dice "esta persona asistio a esta formacion el dia X" —es SU registro— y el papel de la ARL dice "esta habilitada hasta Y" —es la habilitacion legal—; un auditor puede pedir cualquiera de los dos, y no tener el propio deja un hueco en el expediente que no tapa el ajeno. **(b) Era una excepcion que nadie podia apagar:** si una empresa no quiere las dos, ya tenia donde decirlo (`issuesCertificate`, con su cascada de tipo y ficha, Decision #111), y meter una regla encima le anulaba esa configuracion sin que se viera en ninguna pantalla. Es el mismo principio que ordena la #158 —la casilla de como se cierra una jornada— y el que hace que `tracksExternalCertificate` viva en el tipo Y en la ficha: **este producto es multi-tenant, y una regla razonable para un cliente es una decision tomada en nombre de todos los demas**. La senal para detectarlas: una regla que no tiene interruptor y que se defiende con un argumento de sentido comun en vez de con una configuracion. Verificado en el paso 10 de `asistencia.mjs` y en la parte A de `asistencia-matriz.mjs`, que ahora derivan la expectativa de `issuesCertificate` y no de si hay papel |
| 160 | **La VIA C —quien llega ya certificado de otro empleo— vive en la OBLIGACION, no en una inscripcion. Y CONVALIDAR NO ES EXIMIR.** Migracion `20260908120000`: cinco columnas en `assignments` (`ext_cert_issuer`, `ext_cert_number`, `ext_cert_file_key`, `convalidated_by`, `convalidated_reason`), reutilizando `valid_until_override` para la vigencia | **Donde vive.** El papel de un tercero vivia en `enrollments`, y `enrollments.offering_id` es OBLIGATORIO: quien nunca fue a una jornada no tiene inscripcion donde colgarlo. Se evaluo `certification_grants` —que parecia el sitio— y exige `source_enrollment_id`: el mismo problema. La OBLIGACION es la unica fila que existe sin jornada, y ademas es la que el auditor rastrea y la que el motor lee para saber cuando vuelve a deberse. **Por que columnas propias y no `waived_reason`.** Porque son dos hechos distintos: `WAIVED` le dice al auditor *"la dejamos pasar"* y convalidar dice *"la hizo, en otro sitio, y aqui esta el papel"*. La primera es una excepcion y la segunda es CUMPLIMIENTO. Meterlas en la misma columna obligaria a leer un texto libre para distinguirlas, y ningun informe puede hacer eso. Por eso la obligacion convalidada queda `COMPLETED`, sin `completed_enrollment_id` —enlazar una ejecucion inventada falsearia el rastro—. **La vigencia no se duplica:** `valid_until_override` ya significaba "hasta cuando vale de verdad cuando lo dice un papel" (#157), y un papel de otro empleo es exactamente eso, asi que el motor no aprende ningun caso nuevo. Probado en `convalidar-papel-ajeno.mjs` |
| 161 | **Aceptar una certificacion previa se decide en DOS capas: la formacion declara si su papel es transferible (por defecto NO), y aceptar cada papel concreto es un acto con nombre, fecha y motivo.** Bandera `admiteConvalidacion` con cascada tipo -> ficha (migracion `20260908160000`) | Lo pregunto el cliente y su intuicion fijo el diseño: *"¿y si la empresa cree que debe hacerlo igual porque son procesos propios? ¿no seria mejor que no le valga el certificado y lo obligue a tomarlo?"*. **Su caso no es la excepcion, es la mayoria:** una induccion no la exime ningun papel de otra empresa —por definicion enseña los procedimientos de ESTA— y hay empresas que aun con una recertificacion legal exigen su propia sesion. Por eso el defecto es NO. **Y por eso es configuracion y no un motivo libre por persona:** si dependiera de quien registra, un descuido daria por cumplida una induccion con un papel ajeno. Lo que SI queda a criterio es aceptar un papel CONCRETO —¿organismo acreditado? ¿vigente? ¿mismo alcance?—, y eso ningun sistema lo lee de un PDF. **Las dos capas hacen falta:** sin la primera se convalida lo que no se debe; sin la segunda, se acepta cualquier papel. La cascada tipo -> ficha se añadio el mismo dia y no dos despues, porque a `tracksExternalCertificate` le habia pasado exactamente eso 48 horas antes: nacio por tipo, aparecio el caso que no encajaba (dentro de "Recertificacion" conviven una de alturas, transferible por norma, y una interna sobre un equipo propio, que no lo es) y hubo que migrar. Es la cuarta bandera que sigue el patron de la #111 |
| 162 | **El informe de Vencimientos se parte por el TRABAJO que genera cada fila —REPROGRAMAR o PERSEGUIR—, no por la tabla de la que salio el dato. Y cada persona y formacion aparece UNA vez** | Nacio partiendo por el origen: «Certificacion» leia `certification_grants` y «Obligacion» leia `assignments`. Eso es una division del esquema, no del trabajo, y costaba dos cosas. **(a)** `certification_grants` no la escribe ningun modulo, asi que esa serie salia siempre en CERO mientras las fechas de caducidad existian de verdad en `assignments.valid_until_override` (#157) y `certificates.valid_until` (#111): la serie no estaba vacia por falta de dato, estaba leyendo la tabla equivocada. **(b)** Y a quien esta en su ventana de 60 dias —el papel le caduca en marzo y la ronda siguiente ya le nacio— se le contaba en las DOS series: el mismo trabajo, dos veces, y justo en lo que esta a punto de pasar, que es la unica parte que alguien mira. El eje bueno es el que decide que se hace: reprogramar ocupa un salon y un dia del año que viene; perseguir es llamar a alguien esta semana. Al consolidar manda la **obligacion abierta** —es la que tiene plazo de verdad y la que se cierra al tomar la lista— y, sin ella, la caducidad mas proxima. Cada fila dice ademas **segun que** vence, porque quien lee "vence en marzo" pregunta siempre "¿segun que?". Recorrido: `vencimientos.mjs` |
| 163 | **Una obligacion VIVA por persona y formacion, venga de la regla que venga. Y un criterio de pantalla compartido por dos puertas vive en un solo sitio y se importa** | Dos caras del mismo principio —una sola implementacion de una sola regla— y las dos se pagaron el mismo dia. **La obligacion:** una formacion exigida por dos reglas vivas le nacia dos veces a la misma persona; la asignacion manual ya se protegia de eso (*"no pisa lo que ya esta vivo"*) y el motor no. Se creia raro —«solo en alcance MANUAL, no se ha visto en la practica»— y era comun: publicar una induccion **crea sola** su regla de "toda la empresa", asi que cualquier induccion publicada y ademas exigida a un cargo ya tenia dos. Lo que se veia no era un error visible sino un denominador inflado: el cumplimiento bajaba sin que nadie dejara de hacer nada. **El criterio:** «si la dicta la empresa, no hay tercero que certifique» vivia dentro de la lista de asistencia, y la segunda puerta —*Papeles de un tercero*, en la ficha— no se entero: enseñaba filas que decian *"la dicto PROPIOS"* al lado del campo para el numero del certificado externo. Ahora vive en `certificate-policy.ts` y las dos lo importan. Un criterio copiado se separa; uno importado, no. Recorridos: `dos-reglas-una-obligacion.mjs` y `dos-puertas-del-papel.mjs` |
| 164 | **Un rotulo de pantalla y un nombre de catalogo no son la misma clase de cosa, y solo uno de los dos se arregla con codigo.** Las tildes de la interfaz se corrigen en el repositorio; «Gestion Humana», «Capacitacion del plan» o «Director de Gestion Humana» son **datos del tenant** y se escriben desde Configuracion | Salio corrigiendo la ortografia de todo el sistema a peticion del cliente. La tentacion era acentuar tambien `apps/api/prisma/seed.ts` y dejarlo «todo bien escrito», y habria sido peor que no hacer nada: la semilla no toca ninguna base que ya exista —ni la de desarrollo, contra la que corre la suite sin volver a sembrarla, ni la de ningun cliente—, asi que el unico efecto real habria sido **romper los selectores** de las pruebas que piden esos nombres tal como estan guardados. Y hay un motivo de producto encima del tecnico: el nombre de un area o de un tipo es de la empresa, no del producto; otro tenant llamara a eso «Talento Humano». La regla practica: **si el texto cambia de empresa a empresa, no se arregla en el codigo — se arregla donde se escribio**. En la misma pasada, la frontera dentro del propio codigo: una cadena con espacio o detras de `label:` es una PALABRA y se acentua; `key: 'quienes'` es un NOMBRE, viaja en `?tab=` y acentuarla rompe los enlaces guardados |
| 165 | **La forma de un selector dice si lo que separa lleva ORDEN. Pestañas para vistas sueltas; recorrido con paradas para etapas que van una detras de otra** | `ViewTabs` gano `forma`, con `pastillas` por defecto y `etapas` en la ficha de una formacion (Ficha · Contenido · Quienes · Convocatorias · Versiones), que **si** es un recorrido: no se publica sin contenido ni se convoca sin publicar. Se llego por eliminacion, con el cliente tumbando las dos primeras formas mirando la pantalla: **subrayadas** —*"el boton se parece a esos selectores"*, con los botones de accion al lado un trazo de 2 px no distingue *donde estoy* de *que puedo hacer*— y **pastilla rellena** —*"no me gusta cuadrado cuando esta en el medio"*, un bloque de color en mitad de la fila parte el recorrido en dos en vez de señalar un punto dentro de el—. La forma buena es la de cualquier envio: una **linea** que cruza la fila, de color hasta donde estas y gris despues, con **paradas** encima (visto las pasadas, anillo la actual, numero las que faltan); el avance se lee sin contar nada y la etapa activa es un punto, no un bloque. **El movimiento tiene que significar algo:** lo unico que se anima es la linea al cambiar de etapa y un pulso corto en la parada nueva — en un registro que va a auditoria, una animacion decorativa es ruido sobre una evidencia. Y **no se generaliza**: el resto del sistema sigue con `pastillas`, porque una lista de vistas que no llevan orden dibujada como recorrido afirma una secuencia que no existe **Y la forma de la parada la fijo una referencia que trajo el cliente:** cuadrado redondeado y no circulo —un `rounded-[12px]` de 36 px tiene la forma de un icono de aplicacion y se reconoce como algo que se pulsa; el circulo perfecto se lee como el punto de un mapa—, con **el icono de la pestaña dentro** en vez de un numero: *"que la seleccion actual tenga icono y nombre"*. El numero solo repetia el orden, que la linea ya cuenta; el icono dice QUE hay dentro, y lo ya recorrido conserva el visto porque ahi no importa que habia sino que no hay que volver. Las paradas van `aria-hidden`: sin ocultarlas el nombre accesible del boton pasa a ser "2 Contenido" y quien navegue con lector de pantalla oiria el adorno antes que el sitio. Y adoptar el componente compartido cambio el rol de esos botones de `button` a `tab` —lo correcto, hay un tablist— sin que lo dijera ningun typecheck: once selectores de las pruebas hubo que pasarlos a `getByRole('tab')`. |
| 166 | **La empresa configura DOS colores y cada uno tiene un trabajo. El primario es la ESTRUCTURA —donde estas—; el acento es lo que AVANZA** | `tenants.branding` guarda `primaryColor` y `accentColor` desde el Sprint 1, y hasta hoy el segundo solo vivia en el lado del aprendiz: la barra de una leccion, la cobertura del plan, el boton de continuar. Siempre diciendo lo mismo sin que nadie lo hubiera escrito — **algo avanza**. En la administracion no aparecia nunca, y el cliente lo noto: *"tienes que usar el color secundario del tenant, algunos botones podrian ser de ese color... sin tener muchos colores"*. La variante `acento` del boton extiende esa idea con una regla y no con un gusto: **pinta la accion que lleva el trabajo a su siguiente estado**, una por pantalla —Publicar cambios en la ficha, Dar por cumplida a N en la lista de asistencia—. Lo que NO se hizo, que es la mitad de la decision: repintar los botones primarios. Si el acento pinta un "Guardar" cualquiera, deja de significar *avance* y pasa a significar *boton*, que es lo que ya dice ser un boton; la frase del cliente —*"sin tener muchos colores"*— es exactamente ese limite. El criterio vive en el propio `button.tsx` y no en un documento aparte, porque la pregunta se hace al escribir el boton. Detalle de aplicacion: cuando lleva halo, el halo se pinta del MISMO color que el relleno — uno naranja con resplandor azul se lee como un error de pintura, no como un realce |
| 167 | **La semilla APORTA DEFECTOS, NO VERDADES: crea lo que falta y nunca corrige lo que existe** | El `update` de un `upsert` es una escritura sobre datos vivos, y `prisma/seed.ts` estaba lleno de ellos. Cada ejecución con `RUN_SEED=true` devolvía el logo y el color secundario de un cliente a los de fábrica y su nota mínima de 90 al 75 por defecto; el `deleteMany` de permisos por rol borraba de paso **las excepciones dadas a mano** a personas concretas. El cliente lo venía diciendo desde dev —*«a veces borraba el logo y el color secundario, no sé por qué»*— y no era «a veces»: era cada vez. Ahora los ajustes editables se **mezclan** (`{ ...porDefecto, ...existente }`, lo del cliente gana), los catálogos y roles llevan `update: {}` literal, y los permisos se añaden con `createMany({ skipDuplicates: true })`. Es una decisión irreversible porque la alternativa no es un fallo que se arregla: son datos de un cliente que ya no están. La pregunta antes de tocar `seed.ts` es una sola — *¿esta línea puede pisar algo que decidió un cliente?* |
| 168 | **Toda migración se prueba desde una base VACÍA, y toda migración de datos se escribe idempotente** | `migrate dev` aplica lo nuevo sobre una base con meses de historia, así que una migración puede depender de algo que otra creó **después** sin que nadie lo note. El primer despliegue a producción murió en `column "responsible_user_id" does not exist`: la cadena solo funcionaba sobre una base con pasado. Y recuperarla no fue editar el `.sql` —las migraciones viajan **dentro** de la imagen de la API—, sino `migrate resolve --rolled-back` más reconstruir la imagen. De ahí las dos mitades de la regla: se prueba contra un Postgres de usar y tirar antes de subir, y se escribe con `IF NOT EXISTS` y restricciones dentro de un `DO` que consulte `pg_constraint`, para que aplicarla dos veces sea inofensivo |
| 169 | **La primera cuenta de PLATAFORMA se crea a mano, con un script, y su contraseña se enseña una sola vez. Nunca se siembra** | El módulo de plataforma sabía autenticar, refrescar sesiones y bloquear cuentas, pero `platform_users` estaba vacía en producción y no había forma de crear la primera: ni semilla, ni script, ni endpoint. Se descubrió por un camino largo —el cliente vació el contacto de soporte de su empresa esperando ver el de la plataforma, que se configura precisamente en `/plataforma`—. La salida obvia (sembrarla) es la mala: una cuenta con acceso a **todas** las empresas y contraseña conocida sería una puerta abierta en cada instalación del producto. `apps/api/scripts/crear-admin-plataforma.ts` la crea con nombre y correo de una persona real, genera 24 caracteres aleatorios, los imprime una vez y no los vuelve a mostrar |
| 170 | **Lo de una persona es una PÁGINA, no una ventana. Y en una fila conviven cuatro acciones: las tres de todos los días y una puerta a lo excepcional** | Fueron cuatro formas y el cliente tumbó tres. Siete iconos por fila eran ciento cuarenta objetos pulsables en pantalla y ninguno se leía; desplegarlos *en* la fila cambiaba el gesto y no el problema (*«hace lo mismo que antes»*); un menú con palabras metía una tarjeta encima de la tabla. Quedan **editar, estado y perfil** siempre visibles —el estado fuera del menú porque entra y sale gente todos los días— y los tres puntos abriendo **círculos que flotan sin tarjeta ni fondo**, escalonados, con su palabra en el globo. Y el expediente pasó a ser `/usuarios/[id]`: *«página completa, es tipo perfil con todo lo importante»*. Una ventana obliga a cerrarla para seguir; una página se comparte por enlace, se abre en otra pestaña y se imprime — y lo que se mira de una persona (trayectoria, cifras, constancias) es justo lo que alguien quiere enviar a otro |
| 171 | **Un PROGRAMA agrupa formaciones y certifica por el conjunto, y para eso NO se construyó un motor nuevo**: se reusó el esquema `LearningPath`/`PathItem`/`PathEnrollment`, que llevaba desde el Sprint 0 en Prisma sin usar, y asignar un programa **delega en el motor de siempre** — una llamada a `setActivityRequirement` por módulo, misma audiencia. Un programa **no tiene tipo** (`ActivityType`) ni recurrencia propia | El cliente lo pidió con un caso concreto: *«Gestión Humana», «Comercial»… se certifican como un solo «Programa de Inducción General», con reglas por tenant («7 de 9, con alguno obligatorio sí o sí»)*. La tentación era un brazo `PATH` paralelo en el motor de obligaciones, y habría duplicado **todo** lo que ya está probado: plazos, rondas, retiradas, exenciones, el informe. Delegando, un programa no es un mecanismo nuevo sino una **vista sobre obligaciones normales**, y por eso funciona sin tocarlo nada de lo que ya existía — incluida la regla PLAN. Lo mismo con el tipo: el tipo decide si algo certifica, cada cuánto se repite y cuándo vence, y todo eso ya vive en los MÓDULOS. Dárselo también al programa sería la misma verdad en dos sitios, y el día que discrepen no hay forma de saber cuál manda. Un programa certifica siempre al completarse, sin casilla que lo decida. Y si es módulo de un programa PUBLICADO, la formación **deja de emitir constancia individual**: la evidencia que vale es la del conjunto |
| 172 | **NADA PUEDE QUEDAR SIN HACER: un cupo perdona lo REPROBADO, nunca lo no intentado.** `evaluarPrograma` exige tres cosas —obligatorios aprobados, cupos cubiertos y **cero módulos con obligación viva** (`PENDING`, `IN_PROGRESS`, `OVERDUE`)—. Para resolver lo que no se hizo están **eximir** (resuelve, NO aprueba) y **convalidar** (cierra como cumplido) | Lo dijo el cliente en plano: *«no se puede aceptar nada que esté sin hacer; si no hace 1 no puede aprobar aunque diga 6 de 7»*. Con solo las dos primeras condiciones, un programa de «5 de 7» se completaba **ignorando dos módulos**: la persona no se presentaba, el cupo daba, y el sistema emitía una constancia que afirma una formación que nadie cursó. Es el único fallo de todo el módulo que producía **evidencia falsa**, que es la clase que no se negocia. La diferencia con el cupo es de intención: reprobar es haberse presentado y no alcanzar —eso el cupo lo puede absorber—; no presentarse no es un resultado, es una tarea abierta. Y cuando hay un motivo real (incapacidad, ya lo traía de otro empleo) existe un acto **con nombre, fecha y motivo escrito**, que es justo lo que el auditor necesita leer y lo que un cupo silencioso destruía |
| 173 | **Un programa publicado solo lo ve QUIEN ESTÁ OBLIGADO**, no toda la plantilla: `misProgramas` cruza los publicados contra las obligaciones vivas de sus módulos y las inscripciones existentes, y las retiradas (`WITHDRAWN*`) no cuentan | Publicar era **la única** condición para que un programa apareciera en «Mi aprendizaje» de todo el mundo. Un Programa de Inducción General dirigido a quien ingresa le salía al conductor con quince años en la empresa, en su lista de cosas por hacer. El cliente lo cortó en seco: *«no puede pasar que un programa quede visible a todos; solo los obligados deben verlo»*. Y tiene un efecto peor que el ruido: una lista que mezcla lo que me toca con lo que no **deja de ser una lista de lo que me toca**, y entonces no se mira. La visibilidad se deriva de la obligación en vez de guardarse aparte por lo de siempre: un segundo sitio donde apuntar quién ve qué es un segundo sitio que se queda viejo |
| 174 | **La cobertura de un programa se lee POR MÓDULO —a quién alcanza cada uno— y no como un agregado con la cifra entre paréntesis.** Y **no se bloquea** agregar un módulo sin publicar ni sin obligaciones: se avisa | La ficha decía a quién se le exigía colgando de cada audiencia un **«(solo 2 de 5)»**: avisa de que faltan tres y **no dice cuáles**, así que había que abrir formaciones hasta dar con las que fallan. El cliente lo pidió del derecho —*«lo importante es saber por módulo: inducción general cubre toda la empresa o lo que seleccionaron»*— y la pregunta que se hace de verdad no es «¿a cuántos módulos llega esta audiencia?» sino, mirando una fila, **«¿y este, a quién?»**. Las dos vistas salen de **una sola lectura** de las reglas, invertida de dos maneras, así que no pueden discrepar. Los bloqueos se descartaron porque **invierten el orden natural del trabajo**: un programa se arma *antes* de decidir a quién se le exige —el botón de asignar existe justo para exigir los cinco módulos de una vez— y mientras sus formaciones aún se escriben. Se bloquea lo que produce evidencia falsa (#172); lo que solo está a medias, se avisa |
| 175 | **El corte de «solo nuevos» de una regla de INGRESO se mide con la FECHA DE INGRESO a la empresa, no con la fecha de carga**: con `trigger = ON_HIRE` y corte, a quien ingresó antes del día del corte (hora de Colombia) no le nace la primera ronda, se cargue cuando se cargue. Sin fecha de ingreso se exige. Lógica pura en `ingresoAntesDelCorte` (`due-date.ts`) | El corte se aplicaba sobre `audience_members.joined_at`, que es cuándo la persona entró al GRUPO en el sistema. Eso solo coincide con la verdad para quien ya estaba cargado el día del corte: a la persona antigua que no entró en la carga inicial y se sube después, el grupo la recibe HOY, pasaba el corte y le nacían todas las inducciones de ingreso. **Medido en producción el 2026-12-14:** 51 eximidas a mano, con la cédula escrita como motivo, y 22 pendientes. La pestaña Quiénes ya prometía lo correcto (*«a quien ya lleva tiempo no se le exige, porque no está ingresando»*): el arreglo hace que el motor cumpla lo que la pantalla dice. Se mide con la fecha de ingreso y no con una casilla «es antigua» en el alta porque ese dato ya existe, lo llena RR. HH. en la carga masiva y es exactamente la pregunta; una casilla aparte es una segunda respuesta que algún día no coincide. Solo la PRIMERA ronda y solo reglas `ON_HIRE` con corte: la inducción específica de TRANSPRENSA va sin corte (la deben nuevos y antiguos) y no cambia. A quien siendo antiguo sí deba hacerla se le asigna a mano. Lo ya creado NO se retira solo: las 22 pendientes de producción se deciden aparte |
| 176 | **A una jornada se puede convocar a CUALQUIER persona, y si no tiene la formación exigida se le exige en el mismo acto** (`exigirSiFalta` en `POST /offerings/:id/enroll`; botón «Convocar a otra persona»). La obligación nace con origen MANUAL, vence el día de la jornada (con la gracia si ya pasó) y **sin renglón de plan** | Solo se podía citar a quien salía en «Faltan por convocar», que trae a los obligados de la tajada. El ingreso de la semana pasada a una jornada del plan no sale ahí —el plan obliga a quienes congeló al aprobarse (regla de oro 2)— y la única salida era ir a Quiénes, añadirlo como persona suelta y volver: dos pantallas para un solo propósito, y el cliente lo reportó como «no se puede». Se le EXIGE en vez de inscribirlo sin obligación porque así, si no viene, la sigue debiendo (#157) y aparece en Quiénes como persona suelta. Sin renglón de plan, así que no mueve el cumplimiento del año: el plan sigue midiendo lo que marcó al aprobarse (#73). Se descartaron las otras puertas que se plantearon: elegir la jornada desde Quiénes mezcla la política (a quién se le exige) con la logística (cuándo y dónde), y elegir formaciones o jornadas en el alta de la persona duplica el motor —que ya le asigna sola lo automático—, no existe en la carga masiva y deja dos sitios donde se decide lo mismo |
| 177 | **«Faltan por convocar» separa a quien NUNCA se citó de quien ya tuvo su oportunidad y NO LA CUMPLIÓ** (no asistió, justificó, la jornada pasó sin marcarlo, reprobó o se la cancelaron), y dice aparte cuántos están citados a otra jornada próxima. Lógica pura en `offerings/quien-falta.ts`; «Convocar a los que faltan» solo se lleva a los sin citar, y volver a citar a los otros es un botón aparte. **El aprendiz ve la misma regla**: si su jornada pasó sin cumplirla, la tarjeta dice «No asististe el 4 dic. La sigues debiendo…» y no ofrece «Empezar» | Contaba como citada a cualquiera con alguna inscripción, en cualquier estado. **Medido en dev:** persona vencida tras faltar, jornada nueva con los mismos cargos, «faltan 0». Desaparecía justo la gente que más importa. Citarla otra vez es una decisión —por eso no entra en el botón de todos— y si se decide no hacerlo, la salida es **eximirla** con motivo desde la misma fila: si no, le sale para siempre como pendiente. La fecha de vencimiento NO se mueve al volver a citarla: el atraso es lo que lee el auditor. Una jornada que se cumple con el CONTENIDO no se da por perdida porque pase su fecha, solo si se cierra: la fecha ahí es logística |
| 178 | **Las fechas de calendario se comparan y se muestran como DÍA, nunca como instante.** En el servidor la ventana de una convocatoria se compara día contra día en hora de Colombia (`ventanaAbierta`); en la web, `formatCalendarDate` para `scheduled_date`, `window_*` y `hired_at` | Llegan como medianoche UTC, que en Colombia son las 7 p. m. del día anterior. La ventana se abría a las 7 p. m. de la víspera y **se cerraba a las 7 p. m. de su último día**: en una convocatoria de un solo día, quien entraba esa noche la encontraba cerrada. Encaja con un reporte real: en producción había dos convocatorias mixtas de un día (14 y 38 personas sin poder entrar). En pantalla, la jornada del 24 se leía «23 dic» en cinco pantallas. Es la Decisión #39 aplicada a lo que faltaba |
| 179 | **Una convocatoria publicada se REPROGRAMA (logística, con motivo y aviso a los citados); se DUPLICA en borrador sin el acotamiento; y solo se ELIMINA en borrador.** Lo que cambia QUÉ es o A QUIÉN atiende no se reprograma: se duplica y se cancela la anterior | Antes la única salida a mover una sala o ampliar una ventana era cancelar y crear otra, que desconvoca a todos. Es lo que hacen las sesiones presenciales de Docebo, Cornerstone y el Seminario de Moodle: la misma sesión se reprograma y se avisa. Pasa por la compuerta de aprobación como cancelar. El cupo no baja de los ya citados, y cambiar de MES una jornada del plan se hace desde el plan (#55). Duplicar no hereda la tajada porque la copia es casi siempre «la misma jornada para otro grupo» y heredarla haría que las dos proyectaran a la misma gente (#68). Eliminar una publicada borraría evidencia: se cancela |
| 180 | **El código QR de asistencia es ROTATIVO (90 s) o FIJO (todo el día), se elige al abrir la sesión, y la empresa pone el defecto en Preferencias.** El fijo trae su enlace para copiar. No va por tipo ni por formación | Lo que decide el modo es la SALA —¿hay proyector, o el código va impreso en la puerta?— y eso cambia entre jornadas de la misma formación. Lo que protege no depende del modo: solo se marca quien está citado a esa jornada y queda la hora exacta. El modo se lee de la caducidad (los fijos caducan exactamente a las 23:59:59 de su día), así que no hace falta otra columna que pueda contradecirla. Por defecto el rotativo de siempre |
| 181 | **«Se le exige» por defecto se configura en el TIPO** (`defaultTrigger` + `defaultDueDays`) para los tipos por cargo o a mano, y cada formación lo cambia en su Quiénes | Era fijo en el código. Va en un campo propio y no en `requiresBeforeHire` porque ese también decide desde cuándo cuenta la reinducción por aniversario. `null` = lo de siempre. No sale en la capacitación del plan (la fecha la pone el mes) ni en los tipos de ingreso (ya tenían su campo) |
| 182 | **El código FIJO vale hasta el final del DÍA DE LA JORNADA —no de hoy, ni de toda la convocatoria—, no marca antes de ese día, y cerrar o cancelar la convocatoria lo apaga en el acto.** El enlace abre la misma pantalla que el QR: marcar asistencia y firmar si la jornada lo pide | Se abría «hasta el final de hoy», y abrirlo la víspera para repartir el enlace lo dejaba caducado antes de la jornada. «Toda la convocatoria» se descartó: una convocatoria que alguien olvida cerrar dejaría marcar asistencia semanas después, y la asistencia es de un día concreto. Repartir el enlace antes sí se puede; marcar, solo ese día. Y una convocatoria cerrada o cancelada no admitía marcas solo por casualidad —el rotativo caduca en 90 s—: con el fijo hacía falta apagarlo de verdad. El enlace NO es un enlace al QR ni otro distinto para la firma: es la misma puerta que el QR, como el autorregistro del módulo de Asistencia de Moodle. Probado en `convocatoria-reprogramar.mjs` (vencido, antes del día, cambio de modo, cerrar y cancelar) |
| 183 | **El cupo de una jornada se cuenta sobre la JORNADA, no sobre cada clic; y convocar a un grupo entero se CONFIRMA antes**, diciendo a cuántas, cuántas sillas quedan y cuántas se quedan fuera. «Faltan por convocar» nace plegado por grupos | Las sillas libres se calculaban restando solo a los ya inscritos de entre los que se citaban en ese momento, así que cada «Convocar a todos» metía otro cupo entero: **medido en dev, una jornada de cupo 10 con 73 inscritas**. Y el aviso contaba dos veces a los que no cupieron («485 ya estaban inscritas · faltan 485 por cupo»). Citar a cientos manda un aviso a cada una y no se deshace con un clic: por eso se confirma. Plegado, se lee cuántos y qué hacer, y la lista se abre solo para buscar a alguien |
| 184 | **En la convocatoria, cada cifra abre a las personas que cuenta, y cada dato se corrige donde se lee.** «Proyectados» y «Faltan por convocar» abren LA MISMA ventana, «A quiénes atiende esta jornada»: filtros con su número arriba (Faltan por convocar, Sin citar, No la cumplieron, En otra jornada, Citadas aquí, Ya la cumplieron, Todas), una sola lista con la etiqueta de la situación de cada persona, sus acciones (convocar, eximir) y la acción masiva del filtro; buscador cuando son muchas. «Inscritos» baja a la lista. «Reprogramar» y, en borrador, «Editar» están en «Datos de la jornada» y también en el menú de tres puntos, que tiene TODAS las acciones igual que el menú por jornada de la pestaña Programación. El editor es UNO, `OfferingForm`, que se abre en la pestaña de la formación y en una ventana de la convocatoria; duplicar abre el editor de la copia | Un número que no se puede abrir obliga a buscar en otra parte a quiénes son. Es la forma en que Docebo, Cornerstone y Moodle enseñan a los inscritos de una sesión: filtrar, no abrir y cerrar grupos. El cupo no se ajusta desde Proyectados porque son cosas distintas: las sillas de la sala frente al denominador de la cobertura. Un solo editor reutilizado y un solo cajón por acción, para que dos puertas no acaben pidiendo cosas distintas; el menú completo en los dos sitios para que las acciones se encuentren siempre donde se buscan |
| 185 | **Si un tipo de formación puede ir dentro de un PROGRAMA lo dice el tipo** (`allowsPrograms`, casilla en Configuración); **los del plan, nunca**. Un solo criterio, `admitePrograma` en `packages/shared`, para la ficha (la pregunta «¿es parte de un programa?» no sale), el armado del programa (no se ofrece) y el servidor (409 `ACTIVITY_NOT_PROGRAMMABLE`) | Una capacitación del plan cuelga del plan anual, que la programa y la mide; dentro de un programa contaría en dos sitios con dos maneras de cumplirla. Lo vio el cliente en la ficha de una del plan. `null` = lo de siempre (sí, salvo las del plan), así que desplegarlo no cambia nada configurado. En producción ninguna del plan estaba en un programa |
| 186 | **El plan al que entra una jornada lo decide el AÑO DE SU FECHA, y el formulario lo dice antes de guardar**: «entra al plan 2027, en borrador», el motivo si el plan ya está aprobado, o «no hay un plan de 2026 abierto: no contará para ninguno». Duplicar no copia una fecha ya pasada | La pestaña Programación y el cajón del módulo Convocatorias usaban el plan del año EN CURSO: con 2026 en ejecución, una jornada de 2027 entraba al plan 2026 mientras el servidor la metía además en el 2027. Hay un plan por año (#71), así que la fecha ya dice a cuál entra y no hay nada que elegir a mano. En producción el plan 2026 está cerrado y dos jornadas de 2026 no entraron a ninguno, sin que nada lo dijera. El código de la convocatoria lleva el año de su fecha: la copia de una jornada de 2024 salía «CONV-2024-…» |
| 187 | **La convocatoria tiene NOMBRE OPCIONAL** (`offerings.name`, migración `20261214120000`): «Regional Antioquia, turno mañana». Se pone en el editor único y en «Reprogramar», se ve en su cabecera, en la lista de Convocatorias y en la pestaña Programación. Vacío, se ve el código como hoy. Duplicar NO lo copia | Varias jornadas de la misma formación no se distinguían: el código no dice cuál es cuál, y el acotamiento, que es lo que las separa, no se ve en las listas. Es el *session name* de Docebo. Opcional porque la mayoría de las jornadas no lo necesitan. No se copia al duplicar por lo mismo que el acotamiento: casi siempre nombra al grupo, y el grupo no se copia |
| 188 | **Usuarios se filtra también por cargo, regional e INICIO DE SESIÓN** (nunca han entrado, ya entraron, sin entrar hace más de 30 días), y cada fila dice cuándo entró por última vez. Distinto del filtro por fecha de INGRESO a la empresa, que se queda | La pregunta del día a día es a quién hay que llamar para que entre; la de la fecha de ingreso es qué dato falta completar, y ahora pesa más porque de ella dependen la inducción de ingreso (#175) y la reinducción por aniversario. Con mil personas, el área sola no bastaba para encontrar a nadie |
| 189 | **Los filtros de Usuarios van en UN botón «Filtros», con la cuenta de los puestos; fuera solo el buscador, el área y el inicio de sesión.** Hay un filtro por cada dato de la ficha: cargo, regional, servicio, tipo de cargo, vinculación, rol, estado, jefe inmediato, correo y fecha de ingreso (sin fecha, o entre dos fechas) | Lo pidió el cliente dato por dato. Diez desplegables a la vista llenan dos filas antes de la tabla, y el cliente lo dijo: *«un solo botón para los filtros, solo deja fuera lo más importante»*. El botón dice cuántos hay puestos —«Filtros (2)»— y aparece «Limpiar filtros», porque un filtro escondido que deja la lista corta sin decirlo se lee como datos perdidos. Con filtros puestos y cero resultados, el vacío dice «nadie coincide», no «sin personas todavía». El rango de ingreso compara contra medianoche UTC, que es como se guarda una columna de solo fecha (#39) |
| 190 | **«Cómo se hace» una convocatoria tiene UN vocabulario, en `lib/offering-kind.ts`: «Cada quien cuando pueda», «Jornada con fecha», «Jornada con fecha y abierta».** En el formulario se elige con tarjetas que dicen cuándo usar cada una y qué campos pide | Había tres vocabularios para lo mismo —el formulario («Disponible siempre / Sesión con fecha / Sesión + disponible»), la pestaña Programación y la lista («Sesión programada / Mixta»)— y los administradores no distinguían las opciones. La tercera se usó en producción con una ventana de UN día creyendo que «disponible» era el día de la sesión, y dejó a 52 personas sin poder entrar. Un desplegable solo enseña el nombre; la tarjeta dice además qué cambia, y la de la tercera avisa de no cerrarla el mismo día de la jornada. Ninguna otra pieza escribe estos rótulos |
| 191 | **El corte de «solo nuevos» se DICE con su fecha y se compara con la FECHA DE INGRESO; y lo que nace a un ingreso que ya la hizo por fuera se EXIME en bloque desde su ficha, nunca con un «subir como antiguo»** | Lo preguntó el cliente con un caso real: una persona cargada hoy con ingreso del 3 de noviembre, después del corte del 1 de octubre, a la que le nacieron las ocho inducciones. Era lo correcto —para la regla es un ingreso nuevo y la norma se la exige—, pero «Quiénes» decía «solo a quien entre desde ahora» sin fecha ni criterio, así que nadie podía saber por qué. Ahora dice el día del corte, que cuenta la fecha de ingreso y no el día de carga, y lo explica con ejemplos detrás de un ícono. Se descartó un check «subir como antiguo, no cargarle nada»: el antiguo de verdad (ingreso antes del corte) ya no recibe nada, así que el check solo serviría para saltarse una inducción que la norma exige, y sin dejar quién ni por qué. Eximir sí lo deja; lo que faltaba era no tener que escribir ocho veces el mismo motivo |
| 192 | **«Quiénes» y la convocatoria se MANTIENEN separadas; lo que se quita son los pasos repetidos.** Publicar trae «Convocar ya a quienes la deben» (marcado en jornada con fecha): publicar y convocar es un solo botón. Informe para administradores en `docs/informes/2026-12-14-quienes-y-convocatorias.pdf` | Los administradores propusieron quitar «Quiénes», teclear los proyectados y convocar desde cada jornada. Se perdería quién la debe con nombre, los vencimientos, la carga automática a los nuevos, quién no asistió y la respuesta al auditor; y un número tecleado no se puede comprobar (Regla de oro 3). Los LMS del mercado (SuccessFactors, Cornerstone, Docebo, Absorb) separan las mismas dos capas. Lo que sí era cierto es el doble trabajo, y estaba en los pasos de después del formulario (guardar, publicar y confirmar, convocar y confirmar), no en «Quiénes» |
| 193 | **[La forma de preguntarlo la CORRIGIÓ la #198: ya no es una casilla sino «Cómo se inscribe la gente: Citación / Inscripción abierta»; lo demás sigue vigente]** **«Jornada con fecha y abierta» pasa a ser «Que cada persona elija esta jornada»: una casilla de la jornada con fecha** (se guarda como `HYBRID` sin «desde» y con «hasta» = el día de la jornada). El aprendiz recibe `jornadasParaElegir` —solo las que lo atienden (tajada o sede), sin pasar y con cupo— y se apunta a una; el servidor lo vuelve a comprobar (`OFFERING_NOT_FOR_YOU`) | La tercera forma nadie la distinguía y en producción se creó con una ventana de un día, bloqueando a 52 personas. Lo útil que tenía —que la gente se apunte sola— es lo que hacen Docebo y Absorb con varias sesiones, y resuelve el reclamo de producción de que «quien no puede ir ese día por la operación queda por fuera». Antes la permanente y la mixta salían por el mismo `selfServiceOfferingId` y con dos mixtas se ofrecía una cualquiera; ahora la permanente se empieza y las jornadas se ELIGEN. Las HYBRID existentes siguen funcionando |
| 194 | **El plan cuenta UNA vez los proyectados de las jornadas con la misma formación y la misma gente** (`grupoDeFechas` en `plan-metrics.ts`: misma tajada, o misma sede si no hay tajada; fechas para elegir o una segunda jornada meses después). Se aplica SOLO con el plan en BORRADOR, donde cada jornada publicada trae el grupo entero y se toma el mayor. Aprobado no hace falta y sería un error: `congelarProyectados` ya dejó en cada renglón solo su gente (30, 0 y 1 si la tercera jornada trajo a una persona nueva) y hay que sumar. Cuentan en el renglón del primer mes y los demás aportan 0 | Con tres fechas para elegir y un grupo de 30, cada renglón congela 30 y el plan sumaba 90: la cobertura no podía pasar del 33% aunque se capacitara a todos. Es el mismo error que la #68 evitó para jornadas que parten a la gente, en el caso contrario: aquí varias fechas atienden a la MISMA gente. Los LMS (Docebo, Cornerstone) miden el cumplimiento por persona y curso, no por sesión. Ejecutadas/programadas sigue contando cada fecha, porque cada una es una jornada que se dicta. Seguimiento y Analítica ya contaban por persona (una fila por obligación) y no cambian |
| 195 | **Al crear una convocatoria, un ASISTENTE en vez de recuadros sueltos** (`AsistenteDeConvocatoria` en `offering-form.tsx`): una lista de pasos que se marca sola, cambia con «Cómo se hace», lleva al campo al pulsar y separa lo que impide GUARDAR, lo que impide PUBLICAR y lo RECOMENDADO. Botones «Crear y guardar» / «Crear y publicar» en los tres lugares donde se crea | Pedido del cliente: asistir y evitar errores, sin colores fuertes. Había un recuadro ámbar por campo, uno azul fijo sobre los proyectados y otro de «Para publicar falta»: tres estilos para lo mismo. La fecha pasada y las horas son recomendación y no bloqueo: registrar una jornada que ya se dictó para tomar la lista es un caso real, y hay jornadas sin horas cargadas todavía |
| 196 | **«Cómo va esta formación» arriba de sus convocatorias**: la deben, ya cumplieron, con jornada sin terminar y sin jornada, POR PERSONA y sumando todas las convocatorias (el mismo dato de Seguimiento). Y el buscador del aprendiz encuentra todo lo pendiente, no solo lo empezado | Pedido del cliente: saber cómo va sin entrar a Seguimiento. Con varias jornadas cada una dice sus propios números, y sumarlas a ojo engaña: con fechas para elegir, todas muestran al mismo grupo como proyectados. El buscador filtraba por inscripción y una formación por elegir o sin abrir no se encontraba |
| 197 | **[CORREGIDA por la #198 en dos puntos: más jornadas solo con «Inscripción abierta» (con una sola jornada también se puede elegir inscripción abierta, y no se vuelve sola a citación), y cada jornada se agrega y edita en una VENTANA dentro de la aplicación, con un resumen de todas en el formulario]** **Varias jornadas para elegir se crean en UN paso** con «+ Agregar otra jornada», AL FINAL del formulario («¿Más jornadas?», antes de Observaciones): primero se configura la jornada entera y la nueva trae todo de la anterior (fecha, horas, cupo, lugar, quién la dicta) menos el nombre. No hay casilla que decidir antes: con una jornada se cita, con varias cada persona elige; quitar las agregadas vuelve a citación. En la misma pantalla y no en una ventana, para verlas todas juntas, y en la pestaña Convocatorias se ven AGRUPADAS. «Quién la dicta» se propone con quien dictó la última jornada de la formación. Cada fecha lleva lo que cambia entre turnos —fecha, hora, cupo, lugar, quién la dicta, nombre («Turno noche»)— y hereda lo demás; sede y alcance son siempre los de la principal. El grupo de la vista es misma tajada (o sede) y fechas a menos de 30 días entre sí | Duplicar tres veces era lento y dejaba que una fecha quedara con otro alcance por error, que es justo lo que rompe «el mismo grupo» en el plan (#194). La agrupación es solo vista —sin entidad nueva— y dice cuántos se apuntaron y cuántos faltan por elegir en vez de tres filas que repiten «30 proyectados». Los 30 días separan campañas: la de agosto y la de octubre no son la misma oferta |
| 198 | **«Cómo se hace» pregunta si hay SESIÓN: «Jornada con fecha» o «Disponible: sin sesión» (sin sesión no se pregunta «qué se exige» ni lista: consta por el contenido, y la convocatoria se abre sola al publicar si el tipo es «sin sesión»), y dentro de la jornada se elige «Cómo se inscribe la gente»: «Citación» (se cita a quienes la deben) o «Inscripción abierta» (cada uno se apunta, el término de los LMS). Más jornadas solo con inscripción abierta: con citación no hay a cuál mandar a cada quien, y para repartir se crea otra convocatoria con su alcance. Guía para administradores: `docs/informes/2026-12-15-guia-como-se-hace-una-convocatoria.pdf`. Vuelve la jornada única en la que cada uno se apunta (HYBRID con una sola fecha); con varias jornadas siempre se apunta cada uno. Junto a «Cómo se hace», un ícono abre «¿Cuál elijo?» con las cuatro situaciones y un ejemplo de cada una (`guia-como-se-hace.tsx`) | «Cada quien cuando pueda» se confundía con «varias jornadas donde cada uno elige»: la diferencia de fondo es si hay día y lugar, y los nombres no lo decían. La jornada única en que cada uno se apunta sí pasa («primeros auxilios, 20 cupos para 80 personas: entran los primeros 20»); se había quitado porque como tercera forma confundió en producción, y vuelve como una elección dentro de la sesión, con su explicación al lado |
| 199 | **En los tipos que se exigen solos, lo del tipo es el DEFECTO y cada formación lo puede AJUSTAR antes de publicar**: `activities.exigencia_al_publicar` (JSONB, NULL = lo del tipo), `GET/PUT /activities/:id/requirements/al-publicar`, y `versioning.aplicarExigenciaAutomatica` aplica el ajuste en vez de lo del tipo y lo vacía. Las POLÍTICAS (gracia, aviso antes de vencer, qué pasa si no hizo la anterior, exentos por ingreso reciente) se quedan en el tipo. En la misma pasada: «Quiénes» y el cajón de publicar dicen lo que pasará en UNA línea (`lib/exigencia.ts`) con el porqué detrás del ícono; Tipos de formación usa los nombres de la convocatoria y deja dos formas («Disponible: sin sesión» / «Jornada con fecha»); la formación «sin sesión» muestra su DISPONIBILIDAD (periodo, reabrir) en vez de «Programar» | Lo pidió el cliente: si una inducción necesita otra cosa que su tipo —a todos y no solo a los nuevos, otro plazo— había que publicarla con lo del tipo y corregir después, y en ese rato ya se exigía de una forma que nadie quería. **No se crea la regla antes de publicar** porque el motor obliga en el acto y eso es lo que prohíbe la #69 (obligar a algo sin contenido); por eso hace falta un sitio donde guardar el ajuste hasta publicar, y no puede ser el tipo (lo comparten todas sus formaciones). Va por `assignments:manage` y no por el guardado de la ficha porque a quién se le exige es de Asignaciones, no del catálogo (que pasa por aprobación del analista). **Las políticas no se bajan a la formación** porque son reglas de cumplimiento que el auditor espera iguales en toda una clase de formación —dos reinducciones con distinta gracia harían un indicador anual con reglas mezcladas—, igual que en Cornerstone y Docebo, donde la ventana de renovación vive en la política de recertificación que agrupa cursos; quien necesite otra para un grupo crea otro tipo (#154). Se rechaza con 409 si ya hay una regla viva (`YA_SE_EXIGE`, se ajusta esa) o si el tipo no se exige solo (`EXIGENCIA_NO_AUTOMATICA`). El cajón de publicar anunciaba la exigencia también en la versión 2 —cuando no pasa nada— y con un plazo escrito a mano que no era el real («vencerá el día antes del ingreso»): ahora la mira. Y un error silencioso corregido en el mismo camino: una convocatoria permanente creada en BORRADOR antes de publicar el contenido bloqueaba la apertura automática y la formación quedaba cerrada sin aviso; ahora `abrirlaSiEsDisponible` publica ESA (apuntándola a la versión nueva) en vez de rendirse. Segunda variante, cazada el 2026-12-16 en dev: una JORNADA CON FECHA en borrador también la bloqueaba (la regla contaba cualquier convocatoria viva); ahora solo cuenta otra «sin sesión», porque las jornadas con fecha conviven con ella (`sin-sesion-con-jornada.mjs`). Recorrido: `exigencia-al-publicar.mjs` (siete situaciones) |
| 200 | **La configuración del tipo se ordena como se hace una formación** —qué lleva, certificados de afuera, plan anual y programas, a quién se le exige, cada cuánto vuelve, cómo se convoca— y **ofrece solo lo que decide algo**. «Cuenta para el plan anual» (`participatesInPlan`) gana pantalla, pero **solo se cambia en un tipo sin historia** —ninguna formación suya obligó a nadie ni está en un plan; una de prueba que nunca obligó a nadie, activa o desactivada, no cuenta— (409 `PLAN_TIPO_EN_USO`; el listado trae `conHistoria`). Varios tipos pueden contar para el plan, con el nombre que quiera la empresa, y todos van al MISMO plan anual (#71); «Microaprendizaje» (`isMicro`) se muestra como lo que hace: «Recordarla en su horario». En un tipo del plan no se ofrece «Cada cuánto vuelve» ni un selector apagado. La convocatoria «sin sesión» enseña su periodo («Sin sesión · del 1 oct. al 31 oct.», `cuandoEsLaConvocatoria`) en vez de «Permanente» | Sin «Cuenta para el plan» en pantalla, otra empresa no podía crear su propio tipo del plan («Plan SST», «Plan PESV») sin tocar la base, contra la regla de oro de parametrizar. Se protege porque cambia cómo nacen las obligaciones (#76) y si se repite: en un tipo con formaciones mezclaría reglas que ya obligaron a gente con la lógica del plan. Se decide por la CASILLA, no por el nombre. `isMicro` solo enciende `pill-nudge.worker`; el repaso espaciado no depende de él, y el nombre viejo prometía eso. En el plan, el servidor ignora la repetición, así que ofrecerla dejaba elegir «cada 12 meses» sin efecto. `asistencia-matriz.mjs` pasa a recorrer solo los tipos del sistema: dev acumulaba 327 tipos de prueba y el recorrido agotaba su tiempo. Recorrido: `tipo-del-plan.mjs` |
| 201 | **«A quién alcanza» y «Desde cuándo cuenta el plazo» son DOS preguntas en «Quiénes»**, y cambiar el alcance de una regla viva funciona en los dos sentidos: `setActivityRequirement` recibe `alcance: NUEVOS | TODOS`; NUEVOS pone el corte (el de su creación) y retira lo PENDIENTE de quien queda fuera; TODOS lo quita y se la vuelve a exigir a quien sigue en la audiencia y no la debe por otro lado. Audita `ACTIVITY_REQUIREMENT_SCOPE_CHANGED`. Quién queda fuera del corte lo decide `alcance.ts` (`quedaFueraDelCorte`: por FECHA DE INGRESO en las reglas de ingreso, por entrada al grupo en las demás) | «Se le exige: desde ahora / al ingresar» mezclaba a quién con desde cuándo: cambiar una cambiaba la otra sin decirlo, y una inducción quedaba para toda la empresa diciendo «al ingresar». Además había un error SILENCIOSO: volver a mandar la misma regla con otro alcance se tomaba como «no hay cambio» y no hacía nada (lo cazó `alcance-de-la-regla.mjs`, 6 MAL; el alcance entra ahora en la comparación). Lo cumplido nunca se toca: se retira lo pendiente, y se devuelve lo retirado solo a quien sigue en la audiencia. Recorrido: `alcance-de-la-regla.mjs`; unitarias: `alcance.spec.ts` |
| 202 | **«Citar automáticamente» (a quien llegue a deberla después): una casilla de la jornada con CITACIÓN** (`offerings.convoca_a_nuevos`, apagada por defecto y en todas las que existían). Cada N horas (`citarNuevosCadaHoras` de la empresa, 1 por defecto) `ConvocarANuevosWorker` convoca —la jornada MÁS CERCANA primero, así que si dos atienden a la misma persona la cita la que viene antes— a quien aparezca en «Faltan por convocar», por el MISMO camino que el botón (`enroll` con `allAssigned`: misma cuenta de quién falta con acotamiento y sede, mismo cupo por vencimiento, mismo aviso a la persona), solo si la jornada es de mañana en adelante. Se cambia también con la jornada publicada (`PATCH /offerings/:id/convoca-a-nuevos`); en inscripción abierta o sin sesión no aplica (409 `SOLO_EN_CITACION`) | Con «Quiénes» por criterio, al ingreso nuevo la obligación le nace sola; lo que no pasaba solo era quedar CITADO a la jornada que ya estaba publicada, y eso era el «doble trabajo» real que quedaba. Se automatiza un clic, no se inventa una regla: si mañana cambia cómo se cuenta quién falta, la casilla cambia con el botón. Nace apagada porque es una decisión de cómo trabaja cada empresa —con cupo justo o una jornada muy cercana puede no quererse— y HOY no cuenta: citar a alguien para dentro de unas horas sin que nadie lo decida es peor que no citarlo. En inscripción abierta no hace falta: la persona nueva se apunta sola. Unitarias: `convocar-a-nuevos.worker.spec.ts`; recorrido: `jornada-y-quien-llega-despues.mjs` |
| 203 | **«Avisar que no tengo jornada»: un botón del aprendiz** en la tarjeta en espera (`POST /me/pendientes/:activityId/avisar-sin-jornada`). Le llega al RESPONSABLE de la formación —si no tiene, a quien gestiona convocatorias— como `SIN_JORNADA`, y lo lleva a las convocatorias de esa formación. El servidor comprueba que de verdad no tiene por dónde entrar (409 `YA_TIENE_JORNADA`) y deja un aviso cada N días por persona y formación (`avisoSinJornadaDias` de la empresa, 3 por defecto). Y en la ficha de la convocatoria, «Faltan por convocar · la jornada ya pasó» con la salida («Duplicar») | Quien la debía y no tenía jornada —no lo citaron, ya pasó, no hubo cupo— solo podía esperar a que alguien lo notara en un informe; la pantalla ya le decía que no era su culpa (#101), pero no le daba nada que hacer. Avisar a quien puede resolverlo, en el sitio donde se resuelve, es lo que cierra el círculo. Se descartó un aviso automático al administrador por cada ingreso sin jornada: con cien ingresos al mes llenaría la bandeja y dejaría de leerse; el botón avisa solo cuando a alguien le importa. El límite de tres días es por lo mismo |
| 204 | **«A quién va» en la convocatoria: UNA sección con DOS líneas que se guardan aparte.** «La deben» resume «Quiénes» y lo abre EN UNA VENTANA (`QuienesEnVentana`, la misma pestaña, con todo lo que pide el tipo); «Esta jornada atiende a» es el acotamiento de siempre. Lo mismo en la tarjeta «Disponibilidad» de una formación sin sesión cuando nadie la debe | Pedido del cliente: quien empezaba por la convocatoria veía «0 obligados» y tenía que ir a «Quiénes» y volver. Se descartó un campo «A quién va» propio de la convocatoria porque se confundía con el acotamiento y, si escribía la obligación, la hacía seguir a la logística: partir en Antioquia y Cundinamarca dejaría sin obligación a un conductor del Valle. Los LMS (Cornerstone, Docebo) separan igual las reglas de asignación de las sesiones. Abrir la MISMA pestaña en una ventana da un solo sitio de verdad sin ir y volver |
| 205 | **¿Se puede hacer EN LÍNEA? se decide por FORMACIÓN, con lo del tipo como defecto** (`activities.se_hace_en_linea`, NULL = lo del tipo; `seHaceEnLinea()` en el paquete compartido). Con «no», al publicar no se abre la convocatoria sin sesión; «Permitir también en línea» la abre en el acto; volver a «no» con una abierta NO la cierra sola (puede haber gente a mitad) y lo dice. Si al publicar ya hay jornadas con fecha y aún no hay sin sesión, el cajón de publicar PREGUNTA. Y el aprendiz con sin sesión abierta y turnos para elegir ve las DOS cosas: «Empezar en línea» y «o apúntate a una jornada» | Lo destapó el cliente con una específica de ejemplo: la sin sesión no se abría (error ya corregido) y, abierta, dejaba invisibles los turnos para elegir. «Cómo se hace» y «quién la debe» eran una sola decisión del TIPO, y no lo son: dentro de las específicas conviven la que se hace en línea y la de montacargas que solo se hace en práctica. Cambiar el tipo para eso arrastraba examen, constancia y plan. Se pregunta al publicar porque es cuando importa; una opción escondida se olvida. Recorrido: `como-se-hace-y-solo-en.mjs` |
| 206 | **«Quiénes» por cargo admite «solo en una parte del cargo»**: regionales, áreas o servicios que se CRUZAN con el cargo, plegado y opcional. La matriz muestra esas reglas en la casilla de su cargo con la nota «Solo para una parte del cargo» y de solo lectura (se cambian en Quiénes) | La consulta de corporativo: «solo los auxiliares de bodega de Bucaramanga». Acotar la JORNADA no basta cuando los de las otras regionales no la deben, y cambiar el tipo sacaba la formación de la matriz. La matriz sigue siendo por cargo; esto es un filtro que no usa quien no lo necesita. Antes esas reglas se contaban como «más amplias», sin decir de qué cargo eran |
| 207 | **Los proyectados CONGELADOS solo se muestran en el plan.** En una jornada del plan (su tipo es del plan o tiene renglón) se ven los congelados y se ajustan con motivo; en las demás la ficha dice «Atiende hoy», el número vivo, y la lista no dice «de N proyectados». El dato congelado se sigue guardando en todas | La foto del día de publicación es el denominador de la cobertura que pide el auditor (Regla de oro 3): en el plan es lo correcto. Fuera del plan no la mira nadie y confundía: «4 proyectados, 5 inscritos» al convocar a alguien después. Los LMS no muestran proyectados en una sesión: cupo, inscritos, asistentes y quién falta |
| 208 | **Seguimiento y Analítica se miran por FAMILIA de formación, deducida de la configuración del tipo** (`familiaDeFormacion`: PLAN, HÁBITO, CAMPAÑA, VIGENCIA, CUMPLIMIENTO). «Qué mirar» abre en «Obligatorias (sin píldoras)»; cada familia dice dónde está lo suyo (la vigencia en Vencimientos, la cobertura en el Plan anual). Y las jornadas creadas con el contenido en borrador se publican AL PUBLICAR EL CONTENIDO, si se deja marcado: el formulario ya no ofrece «Crear y publicar» sin contenido publicado, sino «Crear (se publica con el contenido)» | Cada familia responde una pregunta distinta y sumarlas en un porcentaje engañaba: una píldora sin hacer no es un incumplimiento legal, y una recertificación se mira por si está vigente hoy, no por «cumplió alguna vez». Se deduce del TIPO y no del nombre, así que sirve a cualquier empresa. Lo de los borradores lo pidió el cliente: crear las jornadas antes de publicar estaba bien, pero después había que publicarlas una a una. Unitarias: `familia.spec.ts` |
| 209 | **Convocar, cerrado (2026-12-17).** (a) «A quién va» dice primero **lo que pasa al publicar** —«Al publicar cita a 22: las que aún no tienen jornada»; con cupo menor, a cuántos y cuántos quedan; en inscripción abierta, cuántos podrán apuntarse; en el plan, los proyectados que se congelan— y debajo el desglose (obligadas según Quiénes · ya citadas o cumplidas). Sale de `quienesFaltan`, la misma cuenta del botón. (b) Una jornada publicada no se edita con el formulario: **Reprogramar** cubre lo que cambia de verdad —fecha, lugar, cupo, **quién la dicta** (se le avisa), **horas** (solo si nadie la ha cumplido: van en la constancia) y **observaciones**—; a quién atiende no, porque ya citó a gente. (c) «Solo en jornadas» con la sin sesión ya abierta la **cierra a nuevos** en el mismo paso (periodo hasta ayer; quien ya entró la termina) y «también en línea» la reabre. (d) Botón «Crear borrador» con el contenido sin publicar, y en el cajón de publicar lo que falta va primero y «Cómo se va a hacer» junta en línea y jornadas en borrador | El cliente leyó «La deben 191 · Atiende hoy a 191» con 173 ya citados y no sabía si iba a citar a 191 o a 18: el número que importa a quien convoca es el que pasa al pulsar. Lo demás eran medias acciones: un cambio que dejaba la convocatoria en línea abierta con un aviso de «ciérrala tú», y un instructor enfermo sin forma de cambiarse en pantalla |
| 210 | **En una capacitación del plan, a quién va se dice UNA vez: en la jornada.** El formulario pregunta «Para quiénes es esta jornada» (toda la empresa o cargos, áreas, regionales, servicios) y al guardarla el servidor escribe ese grupo en «Quiénes» como regla PLAN (`quienesDesdeLaJornada`), que no genera nada sola: las obligaciones siguen naciendo al aprobar el plan (#76). Proyectados = las personas del grupo, calculadas, nunca escritas; la pantalla dice de dónde salen (grupo elegido / los grupos que ya tiene / toda la empresa). **Sin grupo** = «los de Quiénes» si ya los hay —no se pisa el sentido de lo existente— y toda la empresa solo si «Quiénes» está vacío. En el plan, «Quiénes» queda de **solo lectura** (sin editor ni personas sueltas, que no cuentan para el plan), y en el plan desaparece «Citar automáticamente»: **al aprobar el plan, las jornadas de citación citan solas** a su grupo (el mismo `enroll` de «Convocar a todos», la más cercana primero), con una ventana de confirmación que dice lo que pasa. **Cancelar o borrar una jornada suelta su grupo** de «Quiénes» si ninguna otra viva lo usa. Y la #62 se corrige: para impedir borrar un plan cuenta lo que la persona HIZO (abrirla, terminarla, reprobarla, asistencia), no estar citada; al borrar, las citaciones vacías se retiran. Guía: `docs/informes/2026-12-17-plan-un-solo-paso.pdf` | El cliente: «toca decir en Quiénes y luego convocar, doble trabajo». Se descartó el número de proyectados escrito a mano: un número sin base mueve la cobertura a gusto, y lo que el auditor de la Res. 0312 pregunta es de dónde sale. Con el grupo en la jornada el trabajo es uno y el número sigue siendo de personas con nombre. Pendiente, a decidir con el cliente: un «proyectado estimado» (congelado, con base escrita y aprobación del administrador para cambiarlo) solo para charlas voluntarias tipo ARL. Recorrido: `plan-un-solo-paso.mjs` |
| 211 | **Una jornada del plan puede ser VOLUNTARIA** (`offerings.voluntaria`, migración `20261220120000` solo de columna). En «Para quiénes es esta jornada»: **Obligatoria para el grupo** (lo de #210) o **Voluntaria** con un solo dato, «¿Cuántas personas esperas?». Voluntaria = siempre inscripción abierta y con fecha; no escribe nada en «Quiénes»; al publicar congela el **estimado**; al aprobar el plan no crea obligaciones ni cita; el grupo la ve en Inicio en **«Puedes apuntarte»** (`GET /me/voluntarias`), no en pendientes; **al apuntarse nace su obligación**, colgada del renglón (o se adopta la que ya tuviera), así que cuenta en la cobertura = asistentes ÷ estimado. Cambiar el estimado después es «Ajustar proyectados» (motivo + aprobación si no publica). El plan lo marca «estimados · voluntaria» | La charla de la ARL: medirla contra el grupo entero marcaba como incumplidos a quienes nunca se esperó que fueran. «Inscripción abierta» NO servía: esa la debe el grupo y solo deja elegir cuándo. El estimado es un número escrito, y por eso es lo único que se escribe, se congela y deja rastro al cambiarse. Recorrido: `plan-voluntaria.mjs`; ejemplo en dev: `ejemplo-plan-dos-formas.mjs` (plan 2028) |
| 212 | **Ajustes del plan del 2026-12-20.** (a) **Reprogramar o editar una jornada a otro año la pone en el plan de ese año** si está en borrador y la jornada no está en ningún plan (`entraSolaSiCambioDeAno`, la misma regla #75 que al crear); si no entra, «Reprogramar» dice por qué: plan aprobado (se agrega desde el plan con motivo), cerrado (no admite) o inexistente. (b) **En una capacitación del plan no hay pestaña «Quiénes»**: ya no configuraba nada (plazo y recurrencia los pone el plan, «ajustar» y «parte del cargo» no aplican, una obligación suelta no cuenta para el plan). (c) El aprendiz ve **«Apuntarme»** cuando hay una sola jornada y «Elegir jornada» solo con varias. (d) La guía del ícono de «Cómo se inscribe» tiene **«Úsala cuando»** en cada forma y el caso voluntaria | (a) Lo encontró el cliente en producción: «Prueba PAC» creada para diciembre 2026 (plan cerrado) y reprogramada a enero 2027 (plan en borrador) no entró. (b) y (c) los pidió el cliente: una pestaña sin nada que hacer y «elegir» con una sola opción confunden. Recorrido: `plan-reprogramar-de-ano.mjs` |
| 213 | **Cada TIPO dice qué formas de inscripción ofrece** (`permiteCitacion`, `permiteInscripcionAbierta`, `permiteVoluntaria` en `activity_types.config`). Citación e inscripción abierta nacen **encendidas** (lo de siempre); **la voluntaria nace APAGADA** y solo se ofrece en tipos del plan. La jornada muestra solo las encendidas: si queda una, la dice sin preguntar; con varias fechas, solo inscripción abierta, sin la citación apagada; la guía del ícono («¿Cuál elijo?») enseña solo los casos que sirven ahí (`claves`). El servidor rechaza un modo apagado (409 `MODO_NO_PERMITIDO`) | El cliente: «algunos no usan voluntario» y «en uno no se usa algún modo». Una opción que la empresa no usa, a la vista, confunde; y por la regla de despliegue (lo nuevo no le cambia nada a nadie) la voluntaria no puede aparecer sola en producción. Para usarla en dev o producción: Configuración → Tipos de formación → «Formas de inscripción que se ofrecen» |
| 214 | **El seguimiento del plan vive en el Plan anual, con dos coberturas y en Excel.** (a) La cobertura del plan es la de las **obligatorias** (personas con nombre); las **voluntarias** se miden aparte, asistentes ÷ esperados (`PlanMetrics.voluntarias`). (b) **«Exportar a Excel»** en el plan (`GET /plans/:id/xlsx`, `plan-xlsx.ts`): Resumen, Cronograma y una hoja por proceso, con «Proyectado es: Personas / Estimado». (c) Seguimiento no tiene sección del plan: al elegir «Qué mirar: Capacitación del plan» enlaza al Plan anual. (d) En un tipo «sin sesión», las formas de inscripción dicen que solo aplican a las jornadas con fecha | Sumar obligados y estimados en un número dejaba una cobertura que nadie podía leer. Y el plan, que es lo que pide el auditor de la Res. 0312 (ítem 1.2.1), no se podía exportar. Una sección del plan en Seguimiento repetiría los números del Plan anual en dos sitios. Pruebas: `plan-metrics.spec.ts`, `plan-xlsx.spec.ts` |
| 215 | **Un programa se le muestra a quien le debe algo de él o ya hizo algo en él; nada más.** Cuentan las obligaciones vivas o cumplidas de sus módulos; **una eximida o retirada no**. Una inscripción al programa solo lo mantiene a la vista si la persona lo terminó o aprobó algún módulo (su historial). Dentro del programa, un módulo retirado o eximido sale **atenuado con «Ya no se te exige»**, no abre nada y no cuenta en «X de Y». La página de una formación que no está entre sus pendientes ya no adivina la causa. Además: «Avisar que no tengo jornada» va **dentro** de la tarjeta (en Mi aprendizaje y en Inicio), y agregar o editar un módulo de un programa se hace en una **ventana** | Lo encontró el cliente en producción: le aparecía «Inducción Corporativa» por un único módulo que le habían EXIMIDO, y al entrar leía «dejaste de pertenecer a la audiencia», que era falso. Y 11 personas tenían el programa como pendiente con todos sus módulos retirados (se fueron de la empresa). Una jornada cancelada NO quita la obligación (se cayó la fecha, no la exigencia); solo la del plan se retira, porque la creó el plan (#79) |
| 216 | **Cancelar una jornada dice ANTES qué pasa con la gente, y deja eximirla en el mismo paso.** La ventana de cancelar cuenta (`GET /offerings/:id/al-cancelar`): cuántas citadas reciben el aviso, a cuántas se les retira la obligación (las del plan para esa jornada, y la voluntaria aunque no tenga renglón) y cuántas **la siguen debiendo** por Quiénes o a mano, y si hay otra jornada abierta. La casilla «Eximirlas con este motivo» (`eximirQuienesQuedan`) las exime con el motivo de la cancelación. Por defecto no se exime: cancelar quita la fecha, no la exigencia | Lo preguntó el cliente: *«una convocatoria cancelada que no se va a hacer más, ¿siempre le va a salir en pendiente?»*. Sí, y es correcto que salga (esconderla inflaría el cumplimiento), pero se hacía en silencio: el responsable solo se enteraba si alguien pulsaba «Avisar que no tengo jornada». Y había un fallo: la obligación de una **voluntaria** apuntada con el plan en borrador nacía sin renglón y cancelar no la retiraba, así que quedaba debiendo para siempre algo voluntario. Recorrido: `cancelar-y-quien-queda.mjs` |
| 217 | **Una jornada cancelada no cuenta como oportunidad: quien estaba citado vuelve a «Faltan por convocar».** `clasificarParaConvocar` salta la inscripción de una jornada cancelada y mira lo anterior (si antes faltó a otra, sigue contando eso) | Antes quedaba en «Ya tuvieron su oportunidad», junto a quien faltó o reprobó, y «Convocar a los que faltan» en la jornada nueva no la citaba: había que hacerlo a mano. Pero una jornada que no se dictó no le dio a nadie dónde cumplir; tratarla como si hubiera faltado era culparla de algo que hizo la empresa. Lo aprobó el usuario. Eximir sigue siendo de la FORMACIÓN, no de la jornada: la casilla de cancelar lo dice («Ya no la deberán: ni esta jornada ni ninguna otra») |
| 218 | **Seguimiento deja actuar sobre cada persona dentro de una formación**: menú por fila con «Citar a una jornada» (sin empezar, esperando, atrasada), «Dar un intento más» (reprobada), «Eximir» (mientras la deba) y «Ver su ficha»; y marcar a varias para eximirlas con un solo motivo. Cada acción reutiliza la pieza y la llamada de la ficha de la persona (misma auditoría) y se ofrece solo con su permiso. Convalidar y lo demás siguen en la ficha | Lo pidió el usuario: Seguimiento es donde se ve a quién le falta y no dejaba hacer nada; había que abrir la ficha de cada persona. Se limitó a las tres acciones que responden a lo que la fila dice, para no convertir la tabla en una segunda ficha. Prueba: `e2e/seguimiento-acciones.spec.ts` |
| 219 | **Seguimiento dice qué le pasó a cada persona en su jornada y deja citarla a otra, también a varias y creando la jornada ahí mismo.** Bajo el estado sale «No asistió el 4 dic», «Justificó su falta», «No consta su asistencia», «Asistió, le falta terminar» o «Se canceló su jornada» (misma regla que la pantalla de convocar, `motivoSiNoLaCumplio`). La selección se enciende con «Seleccionar» y solo llevan casilla las filas con algo que hacer; con varias marcadas, la barra dice a quién no le llega cada acción y por qué. «Citar a otra jornada» ofrece las abiertas o **crear una nueva** con fecha, horas, lugar y cupo, heredando de la última quién la dicta y la modalidad | Lo pidió el usuario: *«reprogramar es lo mismo que citar a otra a todos los que seleccione»*, y que el administrador sepa todo sin adivinar. Antes Seguimiento decía «Atrasada» sin el porqué, la columna de casillas estaba siempre a la vista, y «Citar a una jornada» se quedaba en «Buscando...» (cargaba al cerrar, no al abrir). Eximir no se ata al tipo: es una circunstancia de la persona (incapacidad, cambio de funciones) que pasa en cualquier tipo. En el plan, eximir no baja los proyectados congelados; si hace falta, se ajustan con motivo (#56) |
| 220 | **A quien la sigue debiendo se le puede citar a otra jornada en cualquier estado abierto, y lo eximido se puede volver a exigir.** «Citar a otra jornada» se ofrece también a quien está EN CURSO (se cambia de jornada: su inscripción anterior se retira y queda registrada, y empieza de nuevo en la nueva; la ventana lo dice) y a quien REPROBÓ (repite la jornada; «Dar un intento más» sigue aparte). A una EXIMIDA no se la cita: primero **«Volver a exigir»** (`POST /assignments/:id/volver-a-exigir`, con motivo, permiso `assignments:manage`), que la deja PENDIENTE —con 30 días si su plazo ya pasó (#70)— y deja en la auditoría (`ASSIGNMENT_UNWAIVED`) la exención que se quita. En Seguimiento, «Seleccionar» es un icono y se sale de la selección con una X | Lo preguntó el usuario: *«¿por qué una eximida no se puede citar otra vez? ¿es por tipo?»*. No era por tipo: era una regla de pantalla que dejaba fuera casos reales (cambiar de jornada a quien va en curso, repetir la presencial a quien reprobó, la eximida por error o que volvió de una incapacidad). Citar a una eximida sin deshacer la exención no serviría: no tiene obligación abierta, así que asistir no le contaría. Verificado el 2026-12-21: `e2e/seguimiento-acciones.spec.ts` (eximir, volver a exigir, crear jornada y citar), 1148 unitarias, recorridos en verde |
| 221 | **Seguimiento muestra lo que pide atención sin filtrar.** La tabla de una formación va por defecto ordenada por lo que pide acción (reprobada con intentos agotados, atrasada, esperando, sin empezar, en curso, terminada SIN la constancia que debía tener, y al final lo cerrado), y cada título (Nombre, Estado, Vence, Intentos, Nota, Constancia) se pulsa para ordenar por él. «Intentos» dice «3 de 3 · agotados» en rojo con el máximo real (`maximoDeIntentos`, la misma cuenta que la ficha). «Constancia» distingue tres casos en palabras: descargar, **«No entrega»** (la formación no acredita) y **«Falta»** en ámbar (su versión emite, no es módulo de un programa publicado y no hay constancia vigente). «Citar a otra jornada» → «Crear una jornada nueva» abre **el mismo cajón de Convocatorias** con la formación fija y `citarSolo`: al publicar cita solo a las marcadas | Lo pidió el usuario: ver quién necesita más intentos, a quién le falta la constancia, la nota, *«pero oculto»* — sin más filtros a la vista; por eso es orden por columna y no un filtro nuevo (el chip «Reprobada» ya filtra a quien se quedó sin intentos). El icono gris de «sin constancia» decía «no entrega» también cuando SÍ debía entregar y el papel no salió (por ejemplo, sin plantilla activa): escondía justo el caso que importa. Y el formulario corto de jornada dentro de la ventana de citar era una segunda forma de crear jornadas que se saltaba quién la dicta y cómo se cumple; se quitó el mismo día en favor del cajón de siempre |
| 222 | **Cada acción sobre una obligación se protege en el SERVIDOR, y se prueba en los casos donde no debe pasar.** Eximir: solo lo que se debe (PENDIENTE, EN CURSO, VENCIDA); ni cumplida, ni ya eximida, ni retirada, ni no realizada (409 `ASSIGNMENT_NOT_OPEN`). Volver a exigir: solo la eximida, y no si la persona está inactiva (`USER_NOT_ACTIVE`), si ya tiene otra abierta o una ronda más reciente de esa formación (`ASSIGNMENT_SUPERSEDED`), si el grupo o la regla que la exigía ya no le aplican (`RULE_NO_LONGER_APPLIES`) o si su jornada del plan se canceló (`PLAN_ITEM_CANCELLED`). Inscribir: volver a una jornada de la que la habían movido **reactiva** su inscripción de esa ronda (`decidirInscripcion` → `{ reactivar }`), en el convocar del administrador y en el autoservicio. La carga masiva recalcula los grupos **solo de las personas del archivo** (`AudiencesService.syncPeople`), no de toda la empresa | Pedido del usuario: *«todo debe ser seguro en cada acción ... no quiero problemas de asignación ... prueba cada posible cosa»*. `acciones-seguras.mjs` intenta cada acción en cada caso, también los prohibidos, y comprueba que nadie queda con dos obligaciones abiertas ni dos inscripciones vivas. **Encontró un fallo real**: citar de vuelta a quien se había movido de jornada reusaba su inscripción RETIRADA sin reactivarla; la cita parecía hecha y la persona no quedaba citada (igual al apuntarse sola). Antes, eximir solo rechazaba lo cumplido: una retirada pasaba a contar como exención y una no realizada salía del incumplimiento del periodo. La carga masiva tardaba 16,8 s con dos personas (recalculaba todos los grupos del tenant) y ahora 3,1 s, con las mismas obligaciones nacidas |

---

## 10. Plan de Sprints — Fase 1 (8 semanas)

### Sprint 0 — Fundaciones (Semana 1)
Monorepo Turborepo + Docker Compose (PG+Redis); Prisma schema completo (todas las tablas §6);
RLS + Prisma Extension; NestJS base (filters, pipes, interceptors, TenantInterceptor); Auth
completo (login cédula/email, JWT RS256, refresh httpOnly, cambio forzado primer ingreso,
acuerdos Habeas Data + firma electrónica en activación); seed Transprensa (tenant, catálogos
§3.2, roles/permisos, settings con nota 90); Next.js base con tema por tenant; CI verde.
**DoD:** Admin de Transprensa se loguea; branding del tenant aplicado; RLS verificado con test.

### Sprint 1 — Organización, usuarios y configuración (Semana 2)
CRUD de todos los catálogos (áreas, procesos, cargos, tipos, servicios, regionales, normas,
tipos de actividad); CRUD usuarios + carga masiva XLSX con reporte por fila; generador de
contraseñas; roles y overrides; scopes de analista; flujo de aprobaciones (approval_requests +
notificaciones in-app/email); branding y settings del tenant por UI.
**DoD:** carga masiva de 100 usuarios en minutos; analista intenta editar y se genera solicitud.

### Sprint 2 — Catálogo formativo y evaluaciones (Semana 3)
CRUD actividades + versionado draft/publish con política de migración; editor de lecciones
(6 bloques, vista previa móvil); video con control de avance; documentos en visor; banco de
preguntas versionado; constructor de exámenes (secciones fijas/aleatorias, barajado, intentos,
política de nota); plantillas de actividad.
**DoD:** se crea "Inducción General Corporativa" v1 con lección + video + examen de banco
aleatorio y se publica; editarla crea v2 sin tocar v1.

### Sprint 3 — Convocatorias, asignaciones, plan (Semana 4)
Convocatorias (evento/permanente/híbrida) con proyectados derivados y congelados; audiencias
dinámicas + workers de reevaluación; reglas de asignación (ON_HIRE con due antes de hired_at,
recurrencia); asignación manual (usuario/cargo/área/regional); plan anual (crear, aprobar,
renglones-referencia, métricas congeladas); matriz cargo → inducciones específicas.
**DoD:** entra un usuario nuevo por carga masiva y le nacen automáticamente su inducción general
(due antes de su fecha de ingreso) y las específicas de su cargo; el plan 2026 muestra
cumplimiento y cobertura que no se mueven al asignarle nada extra a nadie.

### Sprint 4 — Experiencia del usuario final (Semana 5)
PWA instalable con offline básico (cachear lecciones asignadas, sincronizar resultados); player
de tarjetas con telemetría; flujo completo: pendientes → lección → examen (intentos, bloqueo,
notificación de refuerzo) → resultado; motor de repetición espaciada + sesión de repaso diaria;
racha privada + puntos; píldoras con cadencia y tope de notificaciones.
**DoD:** un auxiliar de bodega completa una píldora desde el celular sin señal estable; sus
preguntas falladas reaparecen a los 2 días; su racha avanza.

### Sprint 5 — Asistencia, certificados, encuestas, cumplimiento (Semana 6)
Asistencia presencial (lista instructor + QR de sesión + firma en pantalla) y acta PDF; motor de
certificaciones con vigencia y renovación (worker + avisos 60/30/7); certificados (plantillas por
tenant, serie, PDF congelado, página pública de verificación con QR, revocación); encuestas de
satisfacción y eficacia diferida con refuerzo; acumulador de horas por norma (BPM 10 h/año).
**DoD:** una sesión presencial queda con acta firmada exportable; un certificado se verifica
públicamente por QR y se puede revocar; el jefe recibe la eficacia a los 30 días.

### Sprint 6 — Reportes, IA, auditoría y salida (Semanas 7-8)
Dashboard de indicadores (cumplimiento del plan por proceso, cobertura, vencimientos, matriz de
competencia cargo vs formación, historial por persona, conocimiento por tema/área, retención
7/30 días); exportaciones para auditor (constancias, actas, historiales); generación IA de
borradores de tarjetas/preguntas desde PDF con flujo de aprobación; audit log completo con
visor; retención y anonimización selectiva; hardening (rate limit por cuenta, magic bytes,
pre-signed URLs); E2E Playwright del flujo completo; deploy a producción; capacitación de
administradores; cursos piloto cargados.
**DoD:** el auditor simulado obtiene, para una persona cualquiera, su historial completo con
soportes en menos de un minuto. Piloto en producción.

---

## 10.5 Estrategia de Calidad, Pruebas y Monitoreo (MANDATORIA)

```
PRUEBAS (piramide por sprint):
  - Unitarias (Jest): cada handler de negocio lleva su .spec (logica de dominio: gating de
    intentos, congelado de proyectados, calculo de vigencias, motor de repeticion espaciada).
  - Integracion: verify-rls (aislamiento multi-tenant) corre en CI contra Postgres de servicio;
    cualquier PR que rompa el aislamiento NO se mergea.
  - E2E (Playwright): al cierre de cada sprint funcional se agrega el flujo completo del sprint.
    Flujo maestro (crece sprint a sprint): login -> crear actividad -> publicar version ->
    convocatoria -> asignacion -> usuario final completa leccion + examen -> certificado ->
    verificacion publica. Los e2e NO corren desde /mnt/c (leccion SAC-NEO); corren nativos.
  - Datos de prueba: seed idempotente + factories por test; nunca depender de datos manuales.

MONITOREO Y PREVENCION (deteccion ANTES del incidente):
  - Sentry (API + Web) desde Sprint 1: todo 5xx y toda excepcion de frontend reportada.
  - Health checks: /v1/health (API), y por worker BullMQ (heartbeat) cuando existan colas.
  - Uptime externo (Betterstack) sobre health + login sintetico en produccion.
  - Metricas operativas minimas: latencia p95 por endpoint, errores por minuto, profundidad de
    colas, jobs fallidos (dead letter) con alerta por correo al equipo.
  - Auditoria inmutable (audit_logs) + learning_events append-only: reconstruir cualquier
    incidente sin adivinar.
  - Backups: pg_dump diario + retencion 14 dias + copia offsite R2 (mismo patron SAC-NEO)
    DESDE el primer dia de produccion. Un piloto sin backup no es un piloto.
  - Presupuesto de error: si un despliegue produce errores nuevos en Sentry, se revierte
    primero y se diagnostica despues (main siempre deployable).

ENTORNO DE DESARROLLO (leccion 2026-08-25):
  - Los comandos corren con Node NATIVO de Windows (PowerShell) sobre el repo en Documents.
    WSL solo para utilidades shell. RAZON: WSL accede a /mnt/c por el puente 9P, que degrada
    10-30x los builds con node_modules grandes (fue la lentitud cronica de SAC-NEO).
  - Docker/puertos: respetar docs/02-aislamiento-proyectos.md.
```

## 11. Seguridad

```
Autenticación: JWT RS256, access 15 min, refresh 7 días httpOnly con rotación y hash en DB.
  Rate limit de /auth por CUENTA (documento/email) + IP combinados (NAT corporativo).
Autorización: PermissionGuard + scopes de analista; visibilidad filtrada a nivel de query.
Tenant: Prisma Extension + RLS (SET LOCAL app.tenant_id). Tests de aislamiento en CI.
Página pública de verificación: sin auth, rate-limited, datos mínimos, sin enumeración
  (código aleatorio, respuestas homogéneas).
Archivos: magic bytes, pre-signed URLs (1 h), límites de tamaño; firmas manuscritas y
  credenciales de instructores en claves privadas de R2.
Evaluaciones: correct JSONB nunca viaja al cliente; corrección solo en servidor; desbloqueos de
  secuencia validados en servidor.
Datos: PII cifrable en reposo (Postgres + disco cifrado); auditoría inmutable; sanitización
  HTML; ValidationPipe whitelist + forbidNonWhitelisted; Helmet + CORS whitelist.
Habeas Data: consentimiento y versión registrados; firma digitalizada = dato biométrico con
  autorización explícita; flujo de consultas (10 días) y reclamos (15 días); contrato
  Responsable-Encargado por tenant.
```

---

## 12. Convenciones de Código

Idénticas a SAC-NEO (estándar del equipo):
- **Calidad ante todo**; sin atajos sin justificación documentada.
- **SIN emojis ni símbolos decorativos en NINGUNA parte** (código, UI, docs, commits, logs).
  Etiquetas de texto: "OK", "PENDIENTE", "VENCIDO", "CRÍTICO".
- TypeScript `strict`, sin `any` (usar `unknown` + type guards), sin código muerto.
- Zod fuente única en `packages/shared`; OpenAPI generado; sin DTOs duplicados.
- Vertical Slice: `features/<caso-de-uso>/` con command/handler/spec; handlers usan Prisma
  directo; controllers solo HTTP.
- Archivos `kebab-case.ts`; Conventional Commits; branches `feat/...`; `main` deployable.
- UI: TODO en español; los nombres técnicos (activities, offerings) jamás se muestran.

---

## 13. Variables de Entorno Críticas

En producción viven en `/opt/ascent/.env.prod` (permisos 600) y **no están respaldadas en ningún
otro sitio** salvo las copias automáticas de la máquina. Qué pasa si se pierde cada secreto, en
`ASCENT - CREDENCIALES Y ACCESOS.md` §4.

```env
DATABASE_URL=postgresql://...
REDIS_URL=redis://...
JWT_PRIVATE_KEY_PATH=./keys/private.pem
JWT_PUBLIC_KEY_PATH=./keys/public.pem
REFRESH_TOKEN_SECRET=...
MEDIA_URL_SECRET=...              # firma de las URL de archivos (si falta, reusa el pepper de refresco)
R2_ACCOUNT_ID=... / R2_ACCESS_KEY_ID=... / R2_SECRET_ACCESS_KEY=... / R2_BUCKET_NAME=ascent-media
RESEND_API_KEY=... / RESEND_FROM_EMAIL=noreply@ascentio.app
ANTHROPIC_API_KEY=...            # generación de borradores (AIAdapter)
PUBLIC_VERIFY_BASE_URL=https://ascentio.app/verificar
NEXT_PUBLIC_API_URL=            # VACÍA EN PRODUCCIÓN, y no es un olvido. Se hornea en el JavaScript
                                 # del navegador al construir; con un valor puesto, el navegador de
                                 # transprensa.ascentio.app pedía a ascentio.app, el CORS lo paraba y
                                 # la pantalla decía "No pudimos conectar con el servidor". Vacía, la
                                 # web llama a rutas relativas y cada subdominio habla consigo mismo
NEXT_PUBLIC_ROOT_HOST=ascentio.app  # dominio raiz: de el cuelga el subdominio por empresa.
                                 # VACIO en un host de tercer nivel (duckdns.org, vercel.app):
                                 # ahi no hay subdominio por empresa y se entra con ?tenant=
RUN_SEED=false                   # SE QUEDA ASÍ. Desde la Decisión #167 la semilla ya no pisa datos
                                 # del cliente, pero no tiene nada que hacer en una base que existe
NODE_ENV / PORT=3002 / FRONTEND_URL / APP_TIMEZONE=America/Bogota
TRUSTED_PROXY_HOPS=2             # proxies propios delante (Cloudflare + proxy inverso). 0 en local.
                                 # De menos: la empresa entera comparte el limite por IP.
                                 # De mas: cualquiera se inventa su IP en X-Forwarded-For.
```

---

## 14. Pendientes por Confirmar

| # | Pregunta | Impacto | Estado |
|---|---|---|---|
| P1 | Contenido y firmantes exactos de la constancia/certificado de Transprensa | certificate_templates seed | Validar con cliente |
| P2 | ¿Transprensa compra contenido SCORM hoy? | Runtime SCORM en F2 sí/no | Validar con cliente |
| P3 | Umbral SARLAFT aplicable (Res. 4607/2026, régimen completo vs simplificado) | Etiquetado y periodicidad del plan SARLAFT | Validar contra Circular Única |
| P4 | Lista definitiva de cargos y matriz cargo → inducciones específicas | Seed Sprint 3 | Levantar con Gestión Humana |
| P5 | Parametrización real del plan 2026 (actividades, meses, proyectados) | Piloto Sprint 6 | Levantar con cliente |
| P6 | WhatsApp Business como canal (F2): proveedor y presupuesto | NotifyWorker F2 | No bloquea F1 |

---

*Documento maestro v1.0 — generado desde el brief del cliente (docs/00), las decisiones de
descubrimiento (docs/01) y tres investigaciones con fuentes (docs/research/02-04).*
*Fuente de verdad del proyecto — actualizar ante cualquier cambio de decisión.*
*Última actualización: 2026-08-25.*
