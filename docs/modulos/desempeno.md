# Evaluación de desempeño

> **Estado: completo de punta a punta.** Servidor, pantallas de administración y la de la persona
> evaluada. El cliente lo pidió en el Bloque 4
> del brief (2026-08-25), se aplazó —«puede esperar, lo dijo él»— y el 2026-09-01 pasó a requisito
> de producción. Ese mismo día se construyó: permisos, siete tablas con RLS, las dos reglas con
> pruebas, y la API completa —competencias, formularios, ciclos, evaluar, firmar y consolidado—,
> verificada de punta a punta contra la base real.
>
> **Lo que falta:** las cuatro preguntas al cliente de la sección 6 —que no bloquean el código, todo
> es parametrizable, pero sí sembrar su contenido real—. Lo de **varios formularios por campaña**
> quedó cerrado el 2026-09-02 (sección 6 septies).
>
> **2026-10-15: REESTRUCTURADO A EVALUACIÓN POR COMPETENCIAS (sección 10).** Modelos por NIVEL de
> cargo, grupos con escala gráfica, 180° hoy y el modelo ya preparado para 360°, nota final por
> perspectiva, campañas de prueba con asignación manual y resultados a pantalla completa. Lo que
> dicen las secciones anteriores sobre «formulario por cargo» y «360 no entra» queda matizado ahí.

Lo que dijo el cliente, literal (`docs/00-brief-crudo.md`, Bloque 4):

- Se realiza **cada año o cierto tiempo**.
- Evalúa **al usuario en su cargo o como persona** («no sé», dijo).
- **Muy parametrizable**: tipos de pregunta y más. Creable desde la interfaz.
- **Por tenant**, como todo.
- **NO debe afectar ni mezclarse con capacitaciones o inducciones.**
- La hace **quien tenga los permisos**.

---

## 1. Qué es esto, y qué NO es

Una evaluación de desempeño responde *«¿cómo lo está haciendo esta persona en su cargo?»*. Se parece
a tres cosas que ya existen en el producto y **no es ninguna**:

| Se parece a | Y sin embargo |
|---|---|
| El **examen** de una formación | El examen se aprueba o se reprueba, lo responde uno mismo y mide si aprendió algo concreto. El desempeño no se aprueba: se **califica por otra persona**, y no hay respuesta correcta |
| La **encuesta** de satisfacción | La encuesta es anónima en la práctica y sobre una jornada. El desempeño lleva **nombre y apellido**, se guarda años y **se firma** |
| La **evaluación de eficacia** (Sprint 5) | Aquella pregunta si una formación concreta sirvió. Esta no habla de formación: habla de la persona |

**La confusión que hay que evitar desde el primer día:** que una nota baja de desempeño entre en los
indicadores de cumplimiento del plan. Son universos distintos y el cliente lo dijo explícitamente.
El aislamiento no es una preferencia de diseño, es un requisito.

---

## 2. Cómo lo hacen los demás (y qué tomar)

Lo que traen los módulos serios —SAP SuccessFactors, Workday, Cornerstone, Lattice, Culture Amp— y
lo que de verdad hace falta aquí:

| Pieza | Qué es | ¿Entra? |
|---|---|---|
| **Ciclo** | La campaña: «Desempeño 2026», con sus fechas de apertura y cierre | **Sí.** Sin ciclo no hay «cada año» |
| **Modelo de competencias** | El catálogo de lo que se evalúa (comunicación, seguridad, cumplimiento) con su escala | **Sí**, y por tenant: es lo que lo hace parametrizable |
| **Formulario por cargo** | Qué competencias aplican a un conductor y cuáles a un analista | **Sí.** Es la diferencia entre una plantilla y una evaluación real |
| **Autoevaluación + jefe** (90°/180°) | La persona se califica, el jefe la califica, se comparan | **Sí.** Es el estándar mínimo y el que sostiene la conversación |
| **360°** (pares, reportes, clientes) | Muchos evaluadores | **No en la primera versión.** Multiplica la complejidad —anonimato, pesos, mínimo de respuestas— y el cliente no lo pidió |
| **Calibración** | Los jefes se reúnen a ajustar notas entre áreas | **No.** Es lo que se añade cuando hay cientos de evaluadores y sesgo comparable |
| **9-box** (desempeño × potencial) | La matriz de talento | **No.** Es una lectura, no un dato; se puede añadir después sobre lo mismo |
| **Objetivos / OKR** | Metas individuales medibles | **No en la primera versión**, pero **el modelo debe dejar sitio**: es lo primero que se pide después |
| **Firma** | La persona reconoce que la conversación ocurrió | **Sí.** Es lo que convierte esto en evidencia (misma lógica que D2364 art. 5, ya usada en formación) |

---

## 3. La decisión que estaba abierta: ¿motor propio o compartido?

El brief lo dejó por decidir. **Motor propio, reusando el patrón de las encuestas, no el de los
exámenes.** Tres razones, en orden de peso:

1. **Un examen lo responde el dueño de la nota; una evaluación de desempeño, no.** Todo el motor de
   exámenes está construido sobre `enrollments` y `attempts` —intentos, bloqueo, nota mínima,
   recalificación—, y nada de eso significa algo aquí. Encajarlo obligaría a inventar una
   inscripción falsa para cada persona evaluada, y esa inscripción entraría en las métricas de
   formación: exactamente lo que el cliente prohibió.
2. **La confidencialidad es distinta.** Lo que un jefe escribe sobre alguien no lo puede leer quien
   administra el catálogo formativo. Los permisos de formación no sirven; hacen falta propios.
3. **Los tipos de pregunta sí se comparten**, y ahí está la reutilización que vale: escala de
   caras/estrellas/números, opción única, texto libre. Eso ya existe en encuestas y se extrae a una
   pieza común en vez de copiarse.

> **La regla que evita el desastre:** una evaluación de desempeño **nunca** escribe en
> `enrollments`, `assignments` ni `certification_grants`. Si algún día alimenta el plan del año
> siguiente —que es la idea del cliente— lo hará **generando una necesidad de formación**, no
> tocando el cumplimiento.

---

## 4. El modelo (ocho tablas, ya migradas)

```
performance_competencies      El catalogo del tenant: nombre, descripcion, escala
  |                           (+ suggested_activity_id: que formacion la fortalece)
performance_forms             La plantilla
performance_form_items        Que competencias lleva y con que peso
performance_form_job_titles   A que cargos aplica (vacio = es el general)
  |
performance_cycles            Desempeno 2026: fechas y reglas de la campaña
performance_cycle_forms       QUE FORMULARIOS lleva la campaña, cada uno CONGELADO al abrir
  |
performance_reviews           UNA evaluacion: ciclo + formulario + persona + evaluador + rol
  |                           (SELF | MANAGER), estado, nota, y la firma (signed_at / signed_ip)
performance_answers           Respuesta por competencia: valor + comentario
```

**El formulario congelado vive en `performance_cycle_forms` y no en el ciclo** (Decisión #139).
En la misma campaña conviven varios: si el conductor responde el suyo y el analista el suyo, una
sola copia por ciclo obligaría a adivinar cuál le tocaba a cada quien al leer una evaluación de hace
tres años. Por eso `performance_reviews` guarda **con qué formulario** se evaluó a esa persona.

**La firma va como dos columnas de `performance_reviews`, no como tabla aparte.** Una evaluación se
firma una vez, por una sola persona: una tabla con una fila por evaluación es una junta más en cada
consulta a cambio de nada. El día que haya varias firmas —la del jefe del jefe, por ejemplo— sí es
una tabla.

**Los objetivos individuales no están**, ni como tabla vacía. Una tabla sin uso es una promesa que
alguien lee como funcionalidad; cuando entren, entran con su diseño.

**Decisiones dentro del modelo:**

- **La plantilla se congela al abrir el ciclo**, igual que las versiones de formación. Cambiar una
  competencia a mitad de campaña haría incomparables las evaluaciones del mismo año.
- **Una fila por evaluador**, no una por persona con dos columnas. Con dos columnas, añadir pares o
  el jefe del jefe obliga a migrar la tabla; con una fila por evaluador, es un valor más en el enum.
- **La escala vive en la competencia**, no en la respuesta: es lo que permite tener «1 a 5» y
  «cumple / no cumple» en el mismo formulario sin campos nulos por todas partes.
- **El jefe sale de `areas.responsible_user_id`**, que ya existe desde el Sprint 5 (se añadió para la
  eficacia). No hace falta una jerarquía nueva.

---

## 5. Permisos nuevos

| Permiso | Quién | Para qué |
|---|---|---|
| `performance:manage` | Gestión Humana | Crear ciclos, competencias y formularios |
| `performance:read_own` | Todos | Ver lo suyo y firmarlo |
| `performance:read_all` | Gestión Humana / dirección | Ver el consolidado |

---

## 5 bis. Los avisos que manda el módulo (2026-09-02)

| Cuándo | A quién | Qué dice |
|---|---|---|
| **Al abrir el ciclo** | Cada evaluador, **una vez** —no una por evaluación— | «Tienes N evaluaciones por responder» |
| **Faltando 3 días para el cierre** | Solo a quien **aún no ha respondido** | «X cierra en 3 días: te faltan N» |
| **Al entregar el jefe** | La persona evaluada, si el ciclo permite que la vea | «Tu evaluación ya está lista» |

**El recordatorio va una sola vez por ciclo y por persona.** Quien ya entregó todo no recibe nada
—un recordatorio de algo que ya hiciste es la forma más rápida de que dejen de leerse los avisos— y
antes de enviar se comprueba si esa persona ya tiene el aviso de *ese* ciclo, así que no llega un
día tras otro. Un ciclo ya vencido no recuerda nada: decirle a alguien que corra por algo que ya
cerró solo confirma que el sistema no se entera.

La regla de **cuándo** avisar vive en `performance-reminder.ts`, con sus pruebas, para poder
cambiarla —¿tres días o una semana?— mirando una línea. El disparo, en
`workers/performance-reminder.worker.ts`: una vez al día a las 8, no cada hora como el aviso de
píldoras (aquello se envía en la franja en que cada quien estudia; esto es trabajo de oficina).

**Lo que NO hay, y es deliberado:** aviso al firmar (nadie espera esa confirmación) y aviso al
cerrar el ciclo (el consolidado ya está, y quien lo gestiona sabe que lo cerró él).

**Los días de aviso los pone el tenant**, no el código: `performanceReminderDays` en los ajustes
(Configuración → Preferencias), por defecto 3 y **0 lo apaga**. No es una constante técnica — en una
campaña de seis semanas, tres días de aviso llegan tarde; en una de dos, avisar con diez es avisar
el primer día. Es la misma clase de decisión que `efficacyDaysDefault`, y la toma quien conoce a su
gente.

---

## 5 ter. El consolidado en Excel (2026-09-02)

La pantalla se queda en **100 filas** porque nadie lee 900 en una ventana. El archivo va **entero**,
y es lo que se guarda como evidencia del año: `GET /desempeno/ciclos/:id/consolidado/xlsx`, con
`performance:read_all`.

**Dos hojas, y no una.** «Por formulario» y «persona por persona» responden preguntas distintas: la
primera es la única que sirve para comparar conductores con analistas —promedios de poblaciones
distintas— y la segunda es la evidencia nominal. Mezcladas, ninguna se puede filtrar sin romper la
otra.

**La nota va como NÚMERO** en fracción con formato de porcentaje, no como texto «80 %»: así se puede
promediar la columna, ordenarla y graficarla. Y **sin nota la celda queda vacía, no en cero** — un
cero es una calificación pésima; no haber respondido es otra cosa.

Las filas salen del **mismo método que pinta la pantalla** (`cycleSummary`), no de una consulta
paralela: un informe que no cuadra con lo que se acaba de mirar destruye la confianza en los dos a
la vez. El formato común de cabecera y tabla —fecha, empresa, títulos congelados, autofiltro— se
sacó a `common/xlsx.ts` al aparecer este segundo libro; lo comparte con el export de Seguimiento.

**Son tres y no cuatro: no existe `performance:evaluate`, y es deliberado.** Calificar no se autoriza por permiso sino por
**identidad**: solo el evaluador asignado a esa evaluación puede abrirla. Un permiso global de
«evaluar» dejaría a cualquiera con el rol calificando a cualquiera.

**`reports:read_all` NO alcanza aquí.** Quien ve los indicadores de formación no tiene por qué leer
lo que un jefe escribió sobre una persona.

---

## 6. Qué hace falta para llevarlo a producción

Por orden, y con lo que hay que preguntarle al cliente antes de empezar:

1. **Preguntas para Transprensa** (bloquean el diseño, no el código):
   - ¿Qué competencias evalúan hoy, y con qué escala? Si ya tienen un formato en papel o Excel, ese
     formato **es** la especificación.
   - ¿Evalúa solo el jefe, o también la persona a sí misma? (Recomendación: las dos; es lo que
     sostiene la conversación.)
   - ¿El resultado se le muestra a la persona? ¿Lo firma?
   - ¿Cada cuánto: anual, semestral?
2. **Construcción** (estimado, con las respuestas en mano): catálogo de competencias y formularios
   (2-3 días) · apertura de ciclo y generación de las evaluaciones (2 días) · pantalla del evaluador
   y de la persona (3 días) · consolidado y firma (2 días).
3. **Lo que NO entra en la primera versión**, dicho ahora para que no se descubra tarde: 360°,
   calibración, 9-box y objetivos individuales.

---

## 6 bis. Cómo quedó construido

| Pieza | Dónde |
|---|---|
| Las tres reglas puras (la nota, quién evalúa a quién y **el reparto por cargo**), con 16 pruebas | `apps/api/src/performance/performance-scoring.ts` |
| El servicio: catálogo, ciclos, evaluar, firmar, consolidado | `apps/api/src/performance/performance.service.ts` |
| Los contratos | `packages/shared/src/schemas/performance.ts` |
| La pantalla: tres pestañas | `apps/web/src/app/(admin)/desempeno/page.tsx` |
| El formulario del evaluador | `apps/web/src/components/modules/desempeno/evaluar-desempeno.tsx` |
| Lo que ve la persona evaluada | `apps/web/src/components/modules/desempeno/mi-desempeno.tsx` |

**La pantalla, y por qué está así:**

- **Sección propia en la barra lateral**, no dentro de Formaciones. El cliente pidió que no se
  mezcle, y la navegación es donde primero se mezclan las cosas.
- **«Evaluar» es la primera pestaña** aunque sea la última en construirse: es la que abre más gente
  y la única con algo que hacer hoy. «Ciclos» y «Qué se evalúa» solo aparecen con
  `performance:manage`.
- **No hay autoguardado al calificar.** Es un texto que se piensa y se corrige mientras se escribe;
  guardar cada tecla dejaría en el servidor versiones a medias de un juicio sobre alguien. Se
  entrega entera, con una confirmación que dice que no se puede deshacer.
- **Al abrir un ciclo se dice a quién no se le pudo asignar jefe**, agrupado por motivo, con el
  camino para arreglarlo (Configuración → Áreas). Abrir en silencio dejando gente fuera es como se
  descubre en diciembre que media empresa no fue evaluada.
- **El peso de una competencia se muestra al calificar.** Si una vale el triple, quien califica
  tiene derecho a saberlo antes de marcar.

**Tres decisiones que se tomaron al construir y conviene no revertir sin pensarlo:**

- **La escala de una competencia no se cambia si ya tiene respuestas.** Un 4 sobre 5 y un 4 sobre 10
  son notas distintas: cambiarla reescribiría en silencio lo que significan las respuestas
  guardadas, y los números seguirían ahí sin querer decir lo mismo.
- **Un formulario que ya usó un ciclo no se reescribe**: se duplica. El ciclo guarda su copia
  congelada, así que lo abierto no se rompe, pero editar el original haría que el ciclo del año
  pasado y el del que viene se llamen igual y no lo sean.
- **Lo que no se respondió no cuenta como cero.** Un cero es una calificación pésima; no contestar
  es no contestar. Y un formulario de solo texto no tiene nota: decir «0» sería acusar a alguien de
  algo que nadie evaluó.

**Verificado contra la base real** el 2026-09-01: crear competencias (y el 409 del código
repetido), formulario con pesos, ciclo, apertura —723 evaluaciones generadas—, entrega con nota
ponderada correcta, el 409 al entregar dos veces, firma, consolidado y cierre.

> **El hallazgo de esa prueba, y lo que destapó:** las 723 personas salieron *sin evaluador* con
> motivo `SIN_RESPONSABLE`. La causa no era la base de desarrollo: **no había forma de asignar el
> responsable de un área desde ninguna pantalla**. El campo existía en el modelo desde el Sprint 5
> y nadie podía rellenarlo, así que la evaluación de eficacia y el aviso de «alguien reprobó»
> llevaban meses apuntando a un vacío sin dar error — porque no falla nada cuando simplemente no hay
> a quién avisar.
>
> Corregido el 2026-09-02 (Decisión #135): **un solo campo** —había dos con el mismo significado— y
> expuesto en Configuración → Áreas. Verificado después: al asignar responsable, el ciclo genera las
> evaluaciones de jefe, y quien dirige el área sale como `ES_SU_PROPIO_JEFE` en vez de autoasignarse.
>
> Sigue siendo **lo primero que hay que configurar en producción**: sin responsable de área solo hay
> autoevaluación.

---

## 6 ter. Lo que ve la persona evaluada

Va en **su perfil**, debajo de sus constancias, y no en una entrada propia de la navegación: se mira
una o dos veces al año, siempre justo después de la conversación con el jefe. Una entrada permanente
para eso sería un recordatorio doce meses de algo que ocurre dos veces. Si no hay evaluaciones, la
sección no se pinta: una tarjeta vacía en el perfil solo dice «aquí falta algo».

**La autoevaluación y la del jefe se ven juntas.** Es lo único que hace útil una autoevaluación: por
separado son dos opiniones sueltas; juntas, la diferencia entre las dos **es** la conversación —
donde la persona se puso 5 y su jefe 3 hay algo que hablar, y donde coinciden no hace falta gastar
la reunión.

**Se muestra «4 de 5», no «80%»:** es como se respondió y es como se recuerda. El porcentaje solo
aparece arriba, como resumen.

**Y la firma se explica con palabras:** «firmar no es estar de acuerdo, es dejar constancia de que
leíste tu evaluación y de que la conversación ocurrió». Sin esa frase, alguien que cree que firmar
es aceptar una nota injusta no firma — y la empresa se queda sin la evidencia que necesita.

---

## 6 quater. La guía para el cliente

`docs/guias/guia-desempeno.html`, escrita para quien lo usa y no para quien lo construye: el paso a paso
completo, qué significa cada opción del ciclo, **qué es firmar y cómo**, el cálculo de la nota con un
ejemplo numérico, lo que el sistema no deja hacer y por qué, y qué se hace con el resultado. Los
ejemplos usan usuarios genéricos a propósito.

Se mantiene a mano: si cambia lo que significa una opción, se corrige en el mismo cambio. Una guía
desactualizada hace más daño que no tenerla, porque se cita.

---

## 6 quinquies. Dónde entra cada quien (Decisiones #138 y #140)

Un jefe de área **normalmente no tiene acceso a administración**: entra por la superficie del
aprendiz como todo el mundo. Mientras «Evaluar» vivió solo en el panel, la mitad de los evaluadores
recibía el aviso de que tenía veinte evaluaciones y no tenía por dónde abrirlas.

> **Revisado el 2026-09-02 (Decisión #140): UN SOLO SITIO.** Lo de arriba resolvió el hueco de los
> jefes y dejó otro: había **tres puertas** para un mismo asunto —administración para configurar,
> «Evaluaciones» para calificar, «Perfil» para leer lo tuyo— y cuál te tocaba dependía de quién
> eras. Ahora:

| Quién | Dónde | Qué hace |
|---|---|---|
| **Todo el mundo** | Menú → **Desempeño** | Lo tuyo arriba (leer y firmar) y, si calificas a alguien, tu lista debajo |
| Gestión Humana | Administración → **Desempeño** | Solo lo que **es** administración: las campañas y el catálogo de lo que se pregunta |

**Se quitó la pestaña «Evaluar» de administración.** Eran las mismas evaluaciones en dos sitios: dos
puertas a la misma tarea no son una comodidad, son una duda cada vez que alguien vuelve. Y decía algo
falso del producto — **calificar a tu equipo no es administrar la plataforma**, lo hace también quien
no administra nada. Quien entre a la pantalla de administración sin el permiso ve un estado vacío que
le dice dónde están sus evaluaciones.

**Lo tuyo salió del perfil.** El razonamiento original era bueno (se mira dos veces al año, no merece
una entrada permanente) y el resultado no: nadie busca su evaluación de desempeño entre sus
constancias. Ahora está en la misma pantalla, arriba, **con el color secundario de la empresa** para
que se distinga de un vistazo de la lista de trabajo, que va en el principal.

**El ítem del menú sigue sin ser fijo**, y esa parte de la Decisión #138 se mantiene: aparece cuando
hay **algo** —algo que responder, o algo tuyo que leer— y desaparece cuando no queda nada. Lo único
que cambió es que antes solo miraba lo que hay que calificar, y por eso a la mayoría no le salía
nunca.

---

## 6 sexies. Un formulario en uso: se duplica, y se dice cómo

La regla no cambió —lo que ya usó un ciclo no se reescribe, porque cambiaría la pregunta debajo de
respuestas ya dadas— pero **el botón «Editar» ya no está deshabilitado**. Deshabilitarlo dejaba sin
salida: quien quería cambiar el formulario del año pasado veía un botón apagado y ningún camino.

Ahora se abre, se explica por qué no se puede cambiar, y se ofrece **Duplicar y editar**: se crea uno
nuevo con «(copia)» en el nombre, el original no se toca y los ciclos viejos siguen diciendo lo que
decían.

---

## 6 septies. Cómo lo usan las empresas, y el reparto por cargo (Decisión #139)

**Un ciclo por año para toda la empresa** es lo normal: una campaña anual, abierta unas semanas,
con **formularios distintos según el cargo** dentro de la misma campaña. Semestral solo donde hay
mucha rotación. Un ciclo por área es la excepción, y solo cuando los calendarios de verdad difieren.

**Cerrado el 2026-09-02 (Decisión #139): un ciclo acepta VARIOS formularios** y reparte a cada
persona al que le corresponde por su cargo. El de conductores y el de analistas son la misma
campaña, con un consolidado que se lee entero y también formulario a formulario.

**Las tres reglas del reparto**, que son las que hacen que no haya que elegir nada a mano:

1. **El cargo manda.** El formulario que declara cargos se lleva a las personas de esos cargos.
2. **El que no declara ninguno es el general**, y recoge a quien no encaje en otro. Es exactamente
   lo que ya significaba «sin cargos = a toda la empresa», así que una campaña de un solo
   formulario se comporta igual que antes.
3. **Lo ambiguo no se abre.** Dos formularios que se reparten el mismo cargo, o dos generales,
   dejarían a quien le toca cuál en manos del orden de la consulta: se rechaza al crear el ciclo y
   otra vez al abrirlo, diciendo cuál es el choque. Y **abrir una campaña que no genera ninguna
   evaluación tampoco se permite**: abrir es irreversible, y una campaña vacía ya no se corrige.

**Al abrir se mira a toda la empresa**, no solo a los cargos declarados: quien no queda cubierto por
ningún formulario se cuenta y se dice. Filtrar de entrada sería más corto y dejaría fuera en
silencio a los conductores porque nadie hizo su formulario — que es justo lo que se descubre en
diciembre. Si la campaña era a propósito solo para unos cargos, el aviso sobra y no estorba.

---
## 6 octies. ¿Por CARGO o por ÁREA? (2026-09-02)

La pregunta salió al construir el reparto y merece respuesta escrita, porque parece de detalle y no
lo es: decide qué se le pregunta a cada persona.

**El formulario va por CARGO, y el área ya tiene su papel.** Los dos ejes existen y hacen cosas
distintas:

| Eje | Qué decide | Por qué ese |
|---|---|---|
| **Cargo** | **QUÉ** se pregunta | Se evalúa cómo hace alguien SU TRABAJO. A un conductor se le mide conducción segura, cumplimiento de ruta y cuidado del vehículo; a un analista, calidad del análisis y plazos. Eso es el cargo, no el departamento |
| **Área** | **QUIÉN** califica, y **cómo se corta el resultado** | El jefe sale de `areas.responsible_user_id`, y el consolidado se lee por área. Ahí el área es insustituible |

**Por qué no al revés.** Dentro de un área conviven cargos muy distintos —en Bodega hay auxiliares,
un supervisor y un coordinador— y preguntarles lo mismo obliga a escribir competencias tan genéricas
(«compromiso», «actitud») que dejan de medir nada. El área, en cambio, es homogénea en otra cosa: en
quién manda. Por eso cada eje se usa para lo que sí distingue.

**Es lo que hacen las plataformas del sector.** SuccessFactors, Cornerstone y Workday atan el modelo
de competencias al **puesto o familia de puestos**, y usan la estructura organizativa para la
jerarquía de evaluación y para los cortes del reporte. El patrón habitual son **dos capas**:

1. **Competencias organizacionales** — las mismas para todos: seguridad, trabajo en equipo, los
   valores de la empresa.
2. **Competencias del cargo** — las específicas de ese puesto.

**Las dos capas están construidas** desde el 2026-09-02 (Decisión #141, sección 6 nonies): un
formulario hereda las comunes de otro y añade las suyas. Se hizo justo por lo que decía el párrafo
anterior — que con cuarenta cargos repetirlas dolía — al confirmarse que el catálogo de cargos
cargado hoy es parcial y el real es mucho mayor.

**Si algún día hiciera falta el área**, la forma correcta no es sustituir el cargo sino añadirlo como
segundo criterio con precedencia clara: cargo primero, área después, general al final. No se
construye ahora: **TRANSPRENSA tiene cinco cargos**, el reparto por cargo los cubre, y una regla con
dos ejes es el doble de difícil de explicar a quien la configura una vez al año.

---

## 6 nonies. Las dos capas: comunes de la empresa + del cargo (Decisión #141)

**El problema, que aparece con muchos cargos.** Cada persona responde **un** formulario. Las
competencias comunes a toda la empresa —seguridad, trabajo en equipo, los valores— había que
repetirlas dentro de cada formulario de cargo. Con cinco cargos da igual; con cuarenta, cambiar
«trabajo en equipo» obliga a editar cuarenta formularios, y **el que se olvide se evalúa distinto
sin que nadie lo note**.

**La solución: un formulario puede HEREDAR de otro.** Uno se marca como base —las organizacionales—
y los de cargo dicen «hereda de ese» y añaden las suyas.

```
Formulario «Comunes de la empresa»   Seguridad (x3), Trabajo en equipo
        ▲                    ▲
        │ hereda             │ hereda
«Conductores» + Conducción   «Analistas» + Calidad, Plazos
   (cargo: Conductor)           (cargo: Analista SST)
```

**Lo que NO cambia, y es la razón de elegir esta forma sobre las otras:** cada persona sigue
respondiendo **un** formulario, con **una** evaluación y **una** nota. Al abrir el ciclo, la copia
congelada junta las dos listas —primero las comunes, después las del cargo— y a partir de ahí el
módulo entero trabaja con una sola lista: el cálculo, el congelado, la pantalla del evaluador y el
consolidado no saben que hubo dos capas. Por eso nada más tuvo que cambiar.

**Por qué esto y no marcar competencias como «organizacionales».** Una marca en la competencia sería
menos clicks, pero el contenido de un formulario dejaría de ser explícito: marcas una competencia y
cambias en silencio el significado de cuarenta formularios. Y sobre todo, **una marca solo admite un
juego de comunes**; con formularios base puedes tener «Comunes operativos» y «Comunes
administrativos», que es lo que pide una empresa con dos realidades distintas.

**Las tres reglas, y por qué:**

| Regla | Por qué |
|---|---|
| **Un solo nivel de herencia** | Una cadena de plantillas heredando de plantillas es imposible de leer en pantalla y de explicar a quien la configura una vez al año. Solo se ofrecen como base los que no heredan de nadie, y un formulario del que ya cuelgan otros no puede colgar de ninguno |
| **No se repite una competencia que ya viene de la base** | Se preguntaría dos veces lo mismo en la misma evaluación, y contaría doble en la nota. La pantalla ni las ofrece; el servidor además lo rechaza (`COMPETENCY_IN_BASE`) |
| **Editar la base cambia el PRÓXIMO ciclo, no los pasados** | Es justo el objetivo —cambiar en un sitio— y es seguro porque la copia se congela al abrir: lo que preguntó la campaña del año pasado sigue diciendo lo que decía |

**Y lo que hace esto usable con cuarenta cargos:** **Duplicar** está siempre disponible (armar el
formulario 12 desde cero cuando se parece al 11 es media hora tirada) y el selector de formularios
del ciclo tiene **buscador** a partir de ocho.

---

## 7. Dónde vive esto en el producto

Sección **propia** en la barra lateral (`Desempeño`), no dentro de Formaciones ni de Seguimiento. El
cliente pidió que no se mezcle, y la navegación es donde primero se mezclan las cosas: un módulo
metido bajo «Formaciones» acaba compartiendo filtros, indicadores y, tarde o temprano, tablas.

---

## 8. El análisis del ciclo (2026-09-09): de «cuántas van» a «qué formación pido»

Lo que el consolidado contestaba hasta hoy era **seguimiento de la campaña**: cuántas evaluaciones se
generaron, cuántas se entregaron y con qué promedio. El cliente lo dijo en dos frases seguidas:
*«ya se ejecutó, pero dónde se ve seguimiento, datos, métricas»* y, al ver las cifras,
*«no dice un resultado por competencia ni nada de ese tipo de análisis... por cargo, área, los
diferentes análisis que se puedan sacar, que la información le sirva para tomar decisiones... para el
plan»*.

Las dos frases dicen cosas distintas y las dos eran ciertas:

1. **Los resultados existían y no se encontraban.** Vivían detrás de un botón fantasma llamado
   «Ver como va», entre dos botones llenos. Se llama **«Ver resultados»**, va resaltado, y las cifras
   básicas —entregadas de total, promedio, firmadas— salen ahora **en la fila de la campaña**, sin
   abrir nada. Para quien mira, un dato que hay que ir a buscar es un dato que no está.
2. **Y lo que había dentro no servía para decidir.** Una lista de 900 notas no es un diagnóstico:
   nadie saca un patrón de ahí.

### Los tres cortes, y qué pregunta contesta cada uno

| Corte | Pregunta | Decisión que habilita |
|---|---|---|
| `porCompetencia` | ¿En **qué** estamos flojos? | Qué formación hace falta |
| `porArea` | ¿**Dónde**? | A qué área llevarla primero |
| `porCargo` | ¿A **quién**? | Con qué formulario y a qué cargo |

Y **dentro de cada competencia**, su propio corte por área y por cargo: la media de la empresa
esconde justo lo que se necesita saber. *«Seguridad vial: 71 %»* no dice nada; *«71 %, y en Logística
52 %»* dice a quién formar primero.

### Las reglas del cálculo, que no son neutrales

- Cada respuesta se lleva a **su porcentaje de escala** antes de promediar (`notaDeRespuesta`, la
  misma función que usa `calcularNota`): un 4 de 5 vale 80 y un «cumple» vale 100. Promediar los
  números crudos haría que una competencia de sí/no hundiera a las de 1 a 5. **Las dos cuentas
  comparten función a propósito**: si divergieran, la nota de una persona y el promedio de su
  competencia dirían cosas distintas sobre los mismos números.
- **Solo cuentan las entregadas.** Una a medio llenar todavía no es una opinión.
- **Lo que dijo el jefe y lo que dijo la persona van separados**, y su diferencia se enseña en
  puntos. Es el dato que más se usa en la reunión: si el jefe puntúa por debajo hay una conversación
  pendiente; si por encima, alguien que se subestima. Mezclarlos borra las dos.
- Las competencias de **solo texto no tienen nota**: `promedio: null`, no cero.
- Todo se ordena **de lo más flojo a lo más fuerte**, porque la lista se lee para decidir en qué
  reforzar. Lo que no tiene nota va al final: no compite en un orden que no tiene.

### Y aquí se cierra el círculo con el plan

`PerformanceCompetency.suggestedActivityId` —«qué formación fortalece esta competencia»— existía en
el catálogo desde el primer día **y no lo leía nadie**. Ahora sale al desplegar una competencia, con
su nota baja delante y enlace a la ficha. Es la frase que convierte un diagnóstico en un renglón del
plan del año siguiente, que era la razón de haber añadido esa columna.

### Lo que NO se hizo, y por qué

- **La matriz completa competencia × área** (una tabla de 12 × 10). Se enseñan las **tres peores** de
  cada corte: la matriz entera se lee celda a celda y esto se abre para decidir, no para estudiar.
  El Excel lleva el detalle si alguien lo necesita.
- **Comparar contra el ciclo anterior.** Es el análisis que sigue —«¿mejoramos en seguridad vial tras
  la formación?»— y necesita dos ciclos cerrados. Cuando exista el segundo.

---

## 9. Sub-áreas, y las dos lecturas nuevas (2026-09-21)

### Evaluar por JEFATURAS

Lo pidió el cliente así: *«se necesita saber por jefaturas, con sub-áreas, para que cada jefe de
sub-área sepa a quién evaluar, y no un área grande que tiene muchas jefaturas»*.

**No hizo falta ningún campo nuevo en la persona.** La regla que ya existía lo resuelve entero:

```
persona.areaId  →  area.responsibleUserId  =  quien la evalúa
```

Basta con que cada quien esté en su sub-área y que la sub-área tenga su responsable. Lo que faltaba
era poder declarar la jerarquía: `Area.parentId` existía desde el primer día y ninguna pantalla lo
dejaba usar. Ahora se declara en *Configuración → Áreas* con el campo **«Área padre»**.

**El organigrama admite DOS niveles y el servidor rechaza el tercero** (`AREA_DEPTH`). No es un
capricho: la faceta de área de una audiencia resuelve «el área y sus hijas» con un filtro de relación
de un solo salto, así que una sub-sub-área se caería de las reglas del área grande **en silencio**, y
el motor le retiraría las obligaciones vivas. Se podría hacer recursivo —`withDescendants` ya lo es
para el alcance del analista— y se eligió lo contrario: una regla que el sistema impide romper vale
más que una que aguanta más casos y hay que recordar.

### La decisión de fondo: UN árbol, no un campo aparte (2026-09-21)

La pregunta que hizo el cliente al cerrar, y que merece quedar escrita porque es la que se vuelve a
hacer dentro de seis meses: *«¿es mejor así, o que área y sub-área estén todo combinado en el mismo
lugar?»*.

**Ya están en el mismo lugar, y eso es exactamente lo que lo hace barato.** «Sub-área» no es una
tabla nueva, ni un catálogo paralelo, ni un campo nuevo en la persona: es **una fila más de
`areas`** que tiene `parentId`. La persona sigue teniendo **un solo `areaId`**, y apunta al nodo más
hondo donde esté.

Las tres formas que había, y por qué esta:

| Forma | Qué costaba |
|---|---|
| **Plano** — subir «Nómina» como área general, que es lo que el cliente iba a hacer | La jefatura de Gestión Humana deja de ver a su gente; una regla que apunte al área grande **no alcanza** a los de Nómina y el motor les retira obligaciones vivas; los informes se parten en cuarenta filas sin total |
| **Campo aparte** — `areaId` **y** `subAreaId` en la persona | Cada sitio que hoy lee `areaId` —audiencias, planificación de evaluaciones, alcance del analista, informes, importación, encuestas de eficacia, seis pantallas— tendría que **decidir cuál de los dos usa**, y cada decisión es un fallo silencioso esperando. Dos desplegables en cada formulario. Y el archivo del cliente, que ya trae la sub-área, seguiría sin encajar |
| **Un árbol (lo que se hizo)** | Un campo, un catálogo, un desplegable. Todo lo que leía `areaId` **sigue leyéndolo sin enterarse**. El precio es la profundidad máxima de dos, y es un precio que el servidor cobra en la cara (`AREA_DEPTH`) en vez de dejarlo fallar callado |

Lo único que hubo que tocar fue **donde el significado se habría desplazado solo**: la faceta de
audiencia (que ahora alcanza «el área y sus hijas») y la dimensión `area` de los informes (que sube
a la madre). Dos sitios, no veinte, y los dos porque no tocarlos habría **cambiado el resultado de
algo que ya funcionaba**.

Para quien administra, el resumen cabe en una línea: *una sub-área es un área a la que se le puso
«Área padre»*. No hay concepto nuevo que aprender, y quien no las use no se entera de que existen.

### «Área» sigue siendo la grande; «Sub-área» es un corte nuevo

El riesgo que esto tenía era silencioso: la dimensión `area` de los informes sale del área de la
persona, que ahora es la sub-área. Sin tocar nada, «Gestión Humana» habría **desaparecido de todos
los informes** —Seguimiento, Inicio y el consolidado de desempeño— sin que nadie lo pidiera, y quien
comparara con el mes anterior no cuadraría los números.

| | Qué agrupa |
|---|---|
| **Área** | Siempre la grande: la madre, o ella misma si no cuelga de nada |
| **Sub-área** | El corte fino, y el accionable |

Se **añade** información en vez de cambiarle el significado a la que ya existía. Y el corte fino no
es detalle por detalle: en cumplimiento **quien persigue a la gente es la jefatura de sub-área** —
«Gestión Humana 78 %» no dice a quién llamar, «Nómina 40 %» sí. Mismo razonamiento que la columna
«Lo que más frena» del informe de programas.

En desempeño, «Por sub-área» solo aparece cuando la empresa de verdad las usa: donde no las hay sería
una copia de «Por área», y dos listas idénticas lado a lado se leen como un error.

### Lo que NO cambia: en qué se evalúa

Los formularios se reparten **por cargo**, no por área, y así se queda. Un analista de Nómina y uno
de Selección hacen el mismo trabajo: se les evalúan las mismas competencias. Lo que cambia entre
ellos no es *qué* se les pregunta, sino *quién* se lo pregunta. Atar las competencias a la sub-área
obligaría a mantener decenas de formularios casi idénticos que se desincronizan solos; si alguna
necesita algo propio, la vía correcta ya existe: un formulario con su cargo declarado, heredando las
comunes de un formulario base (Decisión #141).

### Contra la campaña anterior

Una nota de 3,8 no significa nada sola. «3,8, y la anterior 3,2» ya es una decisión: lo que se hizo
funcionó. Va pegado a las cifras de cabecera y no en una sección aparte, porque no es otro dato — es
lo que hace que el promedio signifique algo.

Se compara con el ciclo **CERRADO inmediatamente anterior**, no con «el del año pasado» por fecha: una
empresa puede hacer dos campañas en un año o saltarse uno, y anclar en el calendario mentiría en los
dos casos. En la primera campaña no se enseña nada: decir «sin cambio» inventaría una comparación.

### La brecha entre la autoevaluación y la del jefe

Los datos ya estaban —cada persona tiene dos filas, la suya y la de su jefe— y nadie los cruzaba. Es
la lectura más usada de una campaña, y señala las conversaciones que hay que tener:

- diferencia grande y **positiva** → alguien que se ve mucho mejor de lo que lo ven;
- grande y **negativa** → alguien que se infravalora, que suele ser quien se quema;
- y leyendo la columna entera: un jefe cuyas diferencias son todas enormes en el mismo sentido
  probablemente no está calificando, está poniendo la misma nota a todos.

**Solo cuenta quien tiene las DOS entregadas.** Con una sola la diferencia no existe, y rellenarla
con un cero diría que coinciden — que es lo contrario de lo que pasa. Se enseñan las seis más
separadas: es un diagnóstico, no un listado.

### Cómo se prueba

| Qué | Dónde |
|---|---|
| La brecha, como función pura | `performance-scoring.spec.ts` — 5 casos, incluido «con una sola no aparece» |
| «Área» frente a «Sub-área» en informes | `analytics.spec.ts` — 3 casos, incluido «Sin sub-área» no desaparece |
| **El camino entero, por HTTP** | `node scripts/recorridos/desempeno.mjs` — 9 pasos: dos jefaturas de sub-área que reciben **exactamente a los suyos**, las guardas del árbol, el formulario congelado, calificar, firmar, el consolidado con la misma nota, y el xlsx |

---

## 10. Evaluación por competencias: niveles, grupos, 180° hacia 360° y pruebas (2026-10-15)

Lo pidió la coordinación de formación en una reunión con NEO IO. Resumen de lo acordado:

- Se evalúa por **competencias** —valores organizacionales, competencias laborales, uso de recursos y
  objetivos—, no por las funciones de cada puesto.
- Los formularios van por **líneas o roles** (directivos, gerentes, profesionales, auxiliares), no
  uno por cada uno de los ~200 cargos.
- En esta etapa la evaluación es de **180°** (autoevaluación y jefe inmediato), con la plataforma
  **preparada para 360°**.
- Hay que parametrizar **antes** las áreas, los roles y los jefes.
- Hace falta una biblioteca de competencias, pesos y una **escala gráfica** (Insuficiente, Regular,
  Bueno, Excelente), además de poder **duplicar** desde bibliotecas anteriores.
- Hay que poder **probar asignando a mano** a personas concretas.

Referencias visuales del cliente: `docs/referencias/` (se tomó la estructura, no la interfaz).

### 10.1 ¿Qué modelo responde cada persona? Por NIVEL, no por cargo

Son dos preguntas distintas, y cada una tiene su dato:

| Pregunta | Se responde con | Dónde se configura |
|---|---|---|
| **QUÉ** se le pregunta (qué modelo) | El **nivel de su cargo** | Configuración → Niveles de cargo, y en cada Cargo su «Nivel del cargo» |
| **QUIÉN** la califica | Su **jefe inmediato**, o si no tiene, el **responsable de su área o sub-área** | Ficha de la persona («Jefe inmediato») · Configuración → Áreas |

El reparto va de lo específico a lo general: **1)** el modelo que nombra SU CARGO (la excepción),
**2)** el que nombra SU NIVEL (lo normal), **3)** el general (sin cargos ni niveles). Con 200 cargos
se clasifica cada cargo UNA vez y se mantienen cuatro modelos, no doscientos.

**El nivel es un catálogo nuevo (`job_levels`)** y no el «Tipo de cargo» existente: el tipo
(administrativo, operativo, comercial) clasifica por la naturaleza del trabajo y lo usan las
audiencias de formación; el nivel clasifica por responsabilidad, que es lo que cambia lo que se
evalúa. Mezclarlos habría roto una de las dos cosas.

**El jefe, en orden:** (1) el **jefe inmediato** de la ficha (`users.manager_user_id`, nuevo y
opcional), para el supervisor que lleva a seis personas dentro de un área de cuarenta; (2) el
**responsable del área o sub-área**; (3) si la persona ES ese responsable, el **responsable del área
madre**. Antes se quedaba sin evaluador (`ES_SU_PROPIO_JEFE`) aunque la respuesta estuviera en el
árbol.

### 10.2 El modelo: grupos con escala gráfica

Un modelo (`performance_forms`, en pantalla «Modelo») tiene **grupos** (`performance_form_groups`):

| Campo | Para qué |
|---|---|
| Nombre, descripción, posición | Lo que lee quien califica, en franjas del color de la empresa |
| **Grados** (`grades`, JSON) | La escala gráfica: título y puntaje 0-100 de cada grado; `null` = «No aplica» (se marca y no cuenta). En pantalla se escribe NA |
| **Peso** | Cuánto pesa el grupo en la nota; 0 = se pregunta y no suma |
| **Comentario** | Visible opcional, visible obligatorio o no visible |
| **Visibilidad** (`perspectives`) | Quién califica ese grupo. Los objetivos suelen ser solo del jefe |

**La escala vive en el GRUPO** y no en cada competencia: todo el grupo se lee con las mismas
columnas. Las preguntas abiertas son competencias con escala `TEXT_ONLY`: se responden escribiendo
y no suman.

**La nota:** promedio ponderado dentro de cada grupo (por el peso de la competencia) y entre grupos
(por el peso del grupo). Lo no respondido y «No aplica» no cuentan como cero
(`calcularNotaPorGrupos`). El servidor recibe el **índice del grado** y no el puntaje: no se puede
mandar un valor que la escala no tiene. Cada respuesta guarda su porcentaje (`score_pct`) y el título
del grado (`grade_label`), que es como se lee dentro de cinco años.

**Los modelos de antes siguen funcionando:** una copia congelada sin grupos se lee como UN grupo sin
grados, con la escala propia de cada competencia (`gruposDelSnapshot`). No se migró ningún dato.

**Biblioteca:** la de la plataforma vive en código (`BIBLIOTECA_DE_COMPETENCIAS`, 39 competencias en
cinco grupos) y se **copia** a la propia al usarla; desde ahí la empresa la edita como quiera. Se trae
también «de otro modelo», un grupo entero o competencia a competencia, y las propias se duplican.

### 10.3 Perspectivas: 180° hoy, 360° sin migrar

`PerformanceReviewerRole` tiene ahora `SELF`, `MANAGER`, `PEER`, `DIRECT_REPORT` y `CLIENT`, y la
unicidad pasó a ciclo + persona + **evaluador** + perspectiva (varios pares por persona). La campaña
**genera sola** la autoevaluación y la del jefe; pares, colaboradores y clientes se **asignan a mano**
por ahora. Para la persona evaluada son **anónimos**.

**La nota final de cada persona:** se promedia dentro de cada perspectiva (tres pares son una voz) y
se pondera con los pesos de la campaña (`perspective_weights`, p. ej. jefe 70, autoevaluación 30).
Si a alguien le falta una perspectiva, su peso se reparte entre las que tiene. Las campañas de antes
no tienen pesos: su nota final es la del jefe.

### 10.4 Campañas de prueba, asignación manual y borrado

- **Campaña de prueba** (`is_test`): abre **sin generar nada ni avisar a nadie**; las evaluaciones se
  asignan a mano. No entra en la comparación con la campaña anterior y se elimina entera, aunque
  tenga firmas.
- **Asignar a mano** (`POST /desempeno/ciclos/:id/asignar`): persona, evaluador, perspectiva y,
  opcionalmente, modelo. Sirve también en campañas reales (quien entró después de abrir, quien
  dirige un área sin madre) y para el 360.
- **Revisar antes de abrir** (`GET /desempeno/ciclos/:id/vista-previa`): la misma cuenta que la
  apertura sin escribir nada, con nombres de quien se queda sin modelo o sin jefe.
- **Eliminar campañas** (pedido del cliente): la de prueba y la de borrador, sin más; una **real
  abierta o cerrada**, escribiendo su nombre (`?confirmar=`), porque son evaluaciones firmadas. La
  auditoría guarda cuántas había y cuántas firmadas.

### 10.5 Los resultados: una pantalla propia, dentro de Desempeño

«Ver resultados» abre una **capa a pantalla completa** con cuatro pestañas, cada una para una
pregunta: **Resumen** (nota final promedio, avance, distribución de notas finales, por grupo, área,
sub-área, cargo y modelo), **Competencias** (de la más floja a la más fuerte, dónde está peor, qué
formación la refuerza, y la brecha entre autoevaluación y jefe), **Personas** (nota final y de dónde
sale) y **Seguimiento** (qué evaluador tiene pendientes, autoevaluaciones pendientes, avance por área
y la evidencia evaluación por evaluación).

**Por qué aquí y no en Seguimiento de formación:** el cliente pidió que no se mezclen; quien lo lee es
otra persona (Gestión Humana, con `performance:read_all`) y los permisos son distintos. Un tablero
común obligaría a decidir en cada cifra quién la puede ver.

**Dentro de la aplicación, no encima** (corregido el mismo día por el cliente: *«por qué resultados
salen aparte sin barras laterales y top bar»*). Los resultados y el constructor de modelos ocupan el
área de contenido con la barra lateral y la superior visibles, y un botón «Volver». La capa a pantalla
completa queda para proyectar o ampliar algo puntual, no para pantallas de trabajo.

**Y una pestaña «Seguimiento» de TODO el desempeño** (pedido del cliente), al lado de «Mi
biblioteca»: campañas abiertas, evaluaciones por entregar, firmas pendientes, nota final de la última
campaña frente a la anterior, evolución de la nota final de las seis últimas, quién debe evaluaciones
sumando todas las abiertas, las cinco competencias más flojas con la formación que las refuerza, y la
tabla de todas las campañas con «Ver resultados». Las de prueba no cuentan salvo que se marque
«Incluir campañas de prueba».

### 10.5 bis Lo que se añadió el mismo día, mirando la pantalla con el cliente

| Qué | Por qué |
|---|---|
| **Perfil de competencias** de cada persona: en su Perfil («Tus competencias») y en su ficha de administración («Competencias», con `performance:read_all`). Nota final, fortalezas, para desarrollar (con la formación que la refuerza), por grupo y competencia a competencia con lo que dijo cada perspectiva y el cambio frente a la campaña anterior | Lo que traen Zoho People y Bizneo: el perfil de habilidades de la persona, no solo el resultado de una campaña. La nota de cada competencia se forma con la MISMA regla que la nota final (`perfilDeCompetencias`) |
| **Modelos: buscador, filtros** (nivel, estado, uso) **y tres vistas**: tarjetas, lista y «Por nivel» (una columna por nivel; una vacía es una línea sin modelo) | Con veinte modelos hace falta encontrarlos. Las «categorías» son los niveles: no se creó un catálogo aparte que duplicara lo mismo |
| **Clasificar cargos en lote** (Modelos → «Clasificar cargos»), con el aviso de cuántos no tienen nivel, y **«Sugerir por el nombre»**: la primera palabra del cargo contra la raíz de cada nivel («Analista de gestión humana» → «Analistas»), marcado para revisar antes de aplicar | Con 200 cargos, abrirlos de uno en uno no es razonable. El nivel de cada PERSONA no se sube: sale de su cargo |
| **Constructor**: importancia de cada indicador como cinco puntos con su efecto («cuenta 3 veces más»), subir y bajar, la escala de cada fila como vista previa que se puede marcar (no se guarda), «Cargos con modelo propio» plegado | Lo pidió el cliente mirando la pantalla: los cuadros vacíos no hacían nada y no se entendía para qué estaban |
| **El jefe ve la autoevaluación al calificar**, opción de la campaña APAGADA por defecto (`manager_sees_self`, segunda migración) | Ayuda a preparar la conversación pero arrastra la nota del jefe (sesgo de anclaje): lo decide quien abre la campaña. Solo el jefe, y solo si ya está entregada |
| **Competencia sin código ni escala**: el código se genera del nombre y no se ve; la competencia solo dice si es indicador o pregunta abierta | La escala la pone el grupo. El código lo usa el sistema por dentro para no duplicar al traer de la biblioteca |
| **Eliminar competencias** si nadie las usa; si un modelo las usa o tienen respuestas, se explica y se ofrece desactivarlas | Una competencia respondida es evidencia de lo que se preguntó |
| **Excel**: hojas «Nota final» (por persona, con cada perspectiva) y «Por grupo», y la perspectiva real en la evidencia | Lo pendiente del primer corte |
| **Datos del grupo**: comentario con tres botones con ícono, y el peso con su efecto a la vista («este grupo vale 30 % de la nota») y un cuadro arriba del modelo para repartirlos todos | El cliente preguntó «¿quién decide el 50 % y desde dónde?» y «¿para qué es el peso?» |

**Jefe inmediato o responsable del área, ¿hace falta el primero?** Casi nunca. Lo normal es que el
jefe salga del responsable del área o sub-área, y no hay que tocar nada. El campo de la ficha existe
para la excepción: un supervisor que lleva a unas pocas personas dentro de un área grande sin ser su
responsable. La alternativa sería crear una sub-área por cada supervisor, que ensucia el organigrama y
los informes. Vacío = el del área, que es lo que verá casi toda la empresa.

### 10.6 Cómo se prueba

| Qué | Dónde |
|---|---|
| Reparto cargo > nivel > general, jefe inmediato y área madre, nota por grupos, nota final, copias viejas | `performance-competencias.spec.ts` (22 casos) |
| El camino entero: nivel, biblioteca, modelo, campaña de prueba, asignación manual, comentario obligatorio, grado fuera de escala, autoevaluación, anonimato del par, nota final, **firma**, consolidado y borrado | `node scripts/recorridos/desempeno-competencias.mjs` (45 comprobaciones) |
| Una demostración que se QUEDA, alrededor del administrador: autoevaluarse, calificar como jefe, leer y firmar lo suyo | `node scripts/recorridos/desempeno-demo.mjs` |

### 10.7 Lo que no se hizo, y queda propuesto

- **Objetivos individuales con evidencias** (la referencia «Cronograma de capacitación» con pestaña
  de evidencias y comentarios): **APLAZADO por decisión del usuario el 2026-10-19, para una fase
  posterior; no es un pendiente de esta etapa.** Hoy «Objetivos» es un grupo con objetivos **del rol**.
- **PARES AUTOMÁTICOS: HECHO el 2026-10-19** (tercera migración, `peer_count` en la campaña, 0 = apagado).
  Regla fija acordada con el cliente, sin opciones: **mismo nivel de cargo y misma sub-área, o área si
  la persona no tiene sub-área**; si el cargo no tiene nivel, el mismo cargo; y solo entre quienes
  responden el mismo modelo. Como `areaId` es siempre el nodo más hondo, «sub-área y si no, área» es
  simplemente «el mismo `areaId`». Se reparten rotando (`planificarPares`): cada persona recibe hasta N
  y nadie califica a más de N. No se generan sobre un modelo sin ningún grupo con «Par» en
  Visibilidad, y la revisión previa lo dice. En las campañas de prueba no se generan (se asigna a mano).
- **Colaboradores y clientes internos: HECHO el 2026-10-20**, ver la sección 11.
- **Carga por Excel** del jefe inmediato: HECHO (columna `documento_jefe`, solo para quien lo necesite).
- **9-box** (desempeño × potencial) y **calibración** entre jefes: siguen fuera, como se decidió en la
  sección 2.

## 11. El 360° completo, con opciones (2026-10-20)

Pedido del usuario: *«no depender de decisiones, porque los clientes pueden tener varias opciones de
cómo lo usan: déjalo que se pueda usar con opciones»*. Cada campaña elige quién evalúa; nada queda
fijo en el código salvo las reglas que no tienen alternativa razonable (de dónde sale el jefe, quién
es par).

### 11.1 Los grados, como los usa el mercado

| Alcance | Quién califica a la persona | Cómo se enciende en la campaña |
|---|---|---|
| **90°** | Su jefe | Siempre (no se puede apagar) |
| **180°** | Jefe + pares | «Pares · 180°»: de 1 a 5 por persona |
| **270°** | Jefe + pares + colaboradores (la gente a su cargo) | «Colaboradores · 270°»: hasta 1..10, o todos |
| **360°** | Lo anterior + clientes internos | «Clientes internos · 360°»: a mano o por nominación |

La **autoevaluación** se suma aparte en cualquiera de ellos. Algunas empresas llaman «180°» a jefe +
autoevaluación; la pantalla muestra el alcance con la tabla de arriba y añade «+ autoevaluación».

### 11.2 Dos piezas distintas: el MODELO dice qué responde cada uno, la CAMPAÑA dice quién evalúa

- **Visibilidad del grupo** (en el modelo): qué grupos responde cada perspectiva. Marcar «Par» en un
  grupo **no genera pares**: solo dice que, si hay pares, ese grupo es para ellos.
- **Quién evalúa** (en la campaña): qué evaluaciones se generan. Pedir pares en la campaña sobre un
  modelo sin ningún grupo con «Par» no genera nada, y la revisión previa lo avisa.

Se necesitan las dos. Por eso un mismo modelo sirve para una campaña 90° y para otra 360°.

### 11.3 La nota final: pesos que se reparten entre los que respondieron

Cada perspectiva lleva un peso; **no tienen que sumar 100**. Se promedia dentro de cada perspectiva
(tres pares son una voz) y se pondera solo entre las que de verdad tienen respuestas entregadas. La
pantalla muestra el porcentaje real que resulta. Ejemplo: jefe 50, autoevaluación 20, colaboradores
15, clientes 15. A quien no tiene gente a cargo le falta la de colaboradores: sus 15 se reparten y
queda jefe 59 %, autoevaluación 24 %, clientes 18 %.

### 11.4 Colaboradores (270°)

Salen de la MISMA regla que decide quién califica a quién (`jefeDe`): si A es el jefe de B, B califica
a A. Sin dato nuevo. `direct_report_count`: 0 ninguno, 1..10 hasta ese número (orden estable por id,
repetir la cuenta da los mismos), 100 todos. El colaborador responde **el modelo de su jefe**, solo
los grupos con «Colaborador» en Visibilidad (`planificarColaboradores`).

### 11.5 Clientes internos (360°): tres opciones

`client_mode`:

- `NONE`: no hay.
- `MANUAL`: quien administra los asigna con «Asignar a mano», perspectiva Cliente interno.
- `NOMINATION`: **la persona propone y su jefe aprueba**, como hacen las herramientas de 360°. El
  sistema no sabe a quién atiende cada persona; nadie lo sabe mejor que ella, y el jefe filtra a quien
  no conoce su trabajo. La campaña fija mínimo y máximo (`client_min`, `client_max`).

Lo propuesto es una evaluación en estado **`PROPOSED`**: no le aparece al evaluador, no se le avisa, no
se recuerda y no cuenta en ninguna cifra (lista, consolidado, comparación, recordatorios) hasta que el
jefe la aprueba (pasa a `PENDING` y se avisa al evaluador). Rechazar la borra y la persona puede
proponer a otra. Rutas por identidad, sin permiso propio: `GET nominaciones/mias`,
`GET nominaciones/personas` (solo nombre, cargo y área; solo si tienes una campaña que te pide
proponer), `POST ciclos/:id/nominar`, `DELETE nominaciones/:id`, `GET nominaciones/por-aprobar`,
`POST nominaciones/:id/aprobar|rechazar` (el jefe de la persona en esa campaña, o `performance:manage`).
En la web: dos bloques en «Desempeño» que solo aparecen si hay algo, y el aviso
`PERFORMANCE_NOMINATION_PENDING` lleva ahí.

### 11.6 El anonimato con mínimo

Con una sola respuesta de un colaborador, «colaborador: 40» dice quién fue aunque diga anónimo.
`anonymity_min` (de serie 3 en campañas nuevas; 1 en las de antes, que se comportan igual que
siempre): por debajo de ese número de respuestas entregadas, la persona **no ve esa perspectiva por
separado** ni en «Lo tuyo» ni en su perfil (`perspectivasVisibles`). **Su nota final la incluye
igual**: ocultar no es descontar. Jefe y autoevaluación se ven siempre; quien administra ve todo.

### 11.7 Informe 360° en el perfil

«Puntos ciegos» (la persona se puso 15 puntos o más que el promedio de las demás perspectivas) y
«Fortalezas ocultas» (al revés), por competencia, en el perfil de competencias.

### 11.8 Un fallo de fondo que destapó la prueba

`performance_reviews.score` era `DECIMAL(4,2)`: máximo 99,99. Con grados, «Excelente» en todo da 100
y **la entrega fallaba con error 500**. Ninguna prueba sacaba 100. Migración
`20261020130000_desempeno_nota_cien` lo amplía a `(5,2)` sin reescribir nada.

### 11.9 Migraciones y pruebas

- `20261020120000_desempeno_360`: `PROPOSED`, `direct_report_count`, `client_mode`, `client_min`,
  `client_max`, `anonymity_min`, con CHECK de rangos. Todo con valores por defecto que dejan las
  campañas existentes exactamente como estaban (ninguno, anonimato 1). Sin UPDATE/INSERT/DELETE.
- `20261020130000_desempeno_nota_cien`: la nota 100.
- Unitarias: `planificarColaboradores`, `perspectivasVisibles` en `performance-competencias.spec.ts`.
- Recorrido: `node scripts/recorridos/desempeno-360.mjs` — opciones guardadas, rango mal rechazado,
  colaboradores en la revisión previa, proponer, pasar del máximo (409), lo propuesto invisible y sin
  contar, aprobar y rechazar, la propia persona no se aprueba (403), entrega con nota 100, anonimato
  con mínimo 2 que oculta una y muestra dos, nota final que incluye lo oculto, perfil.

## 12. Que no se confunda quien lo usa: «Tu evaluación», áreas, filtros y años (2026-10-21)

Al recorrer la prueba 360° de punta a punta, el cliente pidió que nadie se confunda: el colaborador veía
tres bloques que decían lo mismo, y quien administra no podía mirar un área ni filtrar la evidencia.

### 12.1 «Tu evaluación»: un solo bloque por campaña

«Quién te evalúa», «Lo tuyo» y «Tus clientes internos» se unieron. En Desempeño (aprendiz), arriba va
LO TUYO y abajo LO QUE HACES POR OTROS:

- **Tu evaluación** (`mi-desempeno.tsx`): nota final arriba; una fila por quien evalúa. El jefe con
  nombre («Aún no te evalúa», o la nota para leer y firmar). La autoevaluación («Pendiente: la respondes
  abajo»). Pares, colaboradores y clientes, **anónimos y solo contados** («1 de 2 respondieron»); las que
  pasan el mínimo salen como «Par 1», «Par 2». Si la campaña pide nominación, los clientes se proponen
  **en esa misma fila** (`ProponerClientesDe`). Dentro y no como bloque suelto: es parte de la propia
  evaluación y así no se confunde con «por aprobar», que es del jefe. Para que no se pase por alto, si
  faltan por proponer la cabecera lo dice en naranja y la fila se resalta.
- Abajo: **Clientes internos por aprobar** (tarea de jefe) y **Lo que te toca calificar**.
- Endpoint nuevo `GET /desempeno/quien-me-evalua` (permiso `performance:read_own`): por campaña
  abierta, los jefes con nombre y si entregaron, la autoevaluación, y de PEER, DIRECT_REPORT y CLIENT
  solo `asignadas` y `respondidas`. Nunca nombres de anónimos. Lo `PROPOSED` no cuenta.
- Arreglo: la lista del buscador de clientes se cortaba (la tarjeta tenía `overflow-hidden`).

### 12.2 Lo que te toca calificar, por relación

La lista se agrupa por el papel en que se califica: Tu autoevaluación, Tu equipo, Tus compañeros
(pares), Tu jefe, Personas a las que atiendes. Con más de 8 en «Tu equipo» repartidos en varias
sub-áreas, se parte por sub-área. Siempre con título, aunque haya un solo grupo: dice en qué papel
calificas. Las pendientes primero; las entregadas en su pestaña; buscador con más de 8.

### 12.3 Resultados por área o sub-área

`GET /desempeno/ciclos/:id/consolidado?area=<id>` (y el Excel) recorta por el área de la persona
EVALUADA; un área incluye sus sub-áreas. El recorte es en el servidor: cifras, Resumen, Competencias,
Personas, Seguimiento y la comparación con la campaña anterior (de esa misma área) salen del mismo
recorte. El consolidado devuelve `areas` (las de la gente de la campaña entera, con cuántas personas)
para el selector. Un `area` que no es un id se ignora.

### 12.4 Filtros en «Evaluación por evaluación»

Botón «Filtros» (como en Modelos y Campañas): estado (pendientes, entregadas, entregadas sin firmar,
firmadas), quién califica (solo las perspectivas presentes) y nota (por debajo de 60, de 60 a 79, 80
o más). Etiquetas para quitarlos y «se ven X de Y».

### 12.5 Modelos por año

El modelo se reutiliza entre años; el año es de la campaña. Campañas ya filtraba por año. Modelos
ahora filtra por **año en que se creó o se usó** (`listForms` trae `cycleForms.cycle.startsAt`), y en
la vista Lista la columna Campañas dice los años de uso.

### 12.6 Sugerir el nivel por el nombre del cargo

Antes solo encajaba si una palabra empezaba por la otra: «Jefe» no encajaba con «Jefaturas». Ahora
encajan también si comparten las 5 primeras letras («Directora»/«Directivos», «Gerente»/«Gerencial»)
o son de una familia conocida aunque sea corta (`jef`, `lider`, `supervis`, `coordin`, `geren`,
`direct`, `auxiliar`, `asistent`, `operari`, `operativ`, `analist`, `tecnic`...). Con menos de 5 en común
y sin familia no se sugiere («Profesional» y «Programador» comparten 3). Sigue siendo propuesta: dice
por qué palabra, nunca toca un cargo con nivel y lo que no reconoce queda sin marcar.

### 12.7 El mínimo de anonimato, para qué sirve

Protege el anonimato en grupos pequeños: con un solo colaborador que respondió, el jefe sabría quién
fue. Por debajo del mínimo la perspectiva no se ve aparte pero cuenta en la nota final. Por defecto 3
en campañas nuevas; la empresa lo baja a 1 si prefiere ver todo.

### 12.8 Plan anual: la cabecera aprobada es de quien aprueba

Fuera de desempeño, en la misma sesión: `PATCH /plans/:id` sobre un plan ya aprobado (meta, objetivo,
alcance) exige además `plans:approve` (403 `PLAN_HEADER_NEEDS_APPROVER`). El analista (`plans:manage`)
la edita solo en borrador; la pantalla esconde «Editar» cuando no puede.

### 12.9 Pruebas

- Recorrido `desempeno-360.mjs`: además, `quien-me-evalua` (jefe con nombre, clientes 1 de 1 sin
  nombres, mínimo 2) y el consolidado por área (área ajena da 0; la suya, el total).
- Datos de prueba en dev: equipo «Operaciones (demostración)» (jefe 900000101; colaboradores
  900000102 a 900000104; cliente DEMO001), modelos «Modelo 360 - Jefatura» y «Modelo 360 - Operativo»,
  campaña «Evaluación 360 de prueba».
