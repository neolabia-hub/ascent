/**
 * LA BIBLIOTECA DE COMPETENCIAS DE LA PLATAFORMA (2026-10-15).
 *
 * Es el punto de partida que ofrece ASCENT a cualquier empresa: competencias de uso comun en el
 * sector, con una descripcion que ya sirve para calificar. No es parametrizacion de nadie —vive en
 * el codigo, no en la base— y por eso no se toca al desplegar: una empresa la mira, elige y la COPIA
 * a su biblioteca propia, donde ya es suya y la edita como quiera.
 *
 * Copiar y no enlazar, a proposito: si la descripcion de la plataforma cambiara, una empresa vería
 * cambiar en silencio lo que se le pregunta a su gente.
 *
 * `grupo` es solo una sugerencia de donde suele ir; al añadirla a un modelo se pone donde se quiera.
 */
export interface CompetenciaDeBiblioteca {
  code: string;
  name: string;
  description: string;
  grupo: (typeof GRUPOS_DE_BIBLIOTECA)[number];
}

export const GRUPOS_DE_BIBLIOTECA = [
  'Valores organizacionales',
  'Competencias laborales',
  'Uso eficiente de los recursos',
  'Liderazgo',
  'Objetivos',
] as const;

export const BIBLIOTECA_DE_COMPETENCIAS: CompetenciaDeBiblioteca[] = [
  // ── Valores organizacionales ──
  { code: 'COMPROMISO', grupo: 'Valores organizacionales', name: 'Compromiso', description: 'Orienta sus intereses y su esfuerzo hacia las prioridades y los objetivos de la organización, y actúa de acuerdo con sus valores.' },
  { code: 'CONCIENCIA_ORG', grupo: 'Valores organizacionales', name: 'Conciencia organizacional', description: 'Entiende cómo funciona la organización: su estructura formal e informal, su cultura y cómo lo que ocurre fuera la afecta.' },
  { code: 'RESPETO', grupo: 'Valores organizacionales', name: 'Respeto', description: 'Reconoce los intereses y sentimientos de los demás y les ofrece un trato digno, honesto y tolerante.' },
  { code: 'INTEGRIDAD', grupo: 'Valores organizacionales', name: 'Integridad', description: 'Actúa con coherencia entre lo que dice y lo que hace, con apego a las normas y a la ética aun cuando nadie lo observa.' },
  { code: 'RESPONSABILIDAD', grupo: 'Valores organizacionales', name: 'Responsabilidad', description: 'Cumple lo que le corresponde, responde por sus resultados y asume las consecuencias de sus decisiones.' },
  { code: 'SERVICIO', grupo: 'Valores organizacionales', name: 'Vocación de servicio', description: 'Identifica y atiende las necesidades de los clientes internos y externos con oportunidad y buena disposición.' },
  { code: 'SEGURIDAD', grupo: 'Valores organizacionales', name: 'Cultura de seguridad', description: 'Cumple y promueve las normas de seguridad y salud en el trabajo, reporta condiciones inseguras y se cuida y cuida a los demás.' },
  { code: 'CONFIDENCIALIDAD', grupo: 'Valores organizacionales', name: 'Confidencialidad', description: 'Maneja con reserva la información de la empresa, de los clientes y de las personas a la que tiene acceso.' },

  // ── Competencias laborales ──
  { code: 'TRABAJO_EQUIPO', grupo: 'Competencias laborales', name: 'Trabajo en equipo', description: 'Colabora con los demás, comparte información y pone los objetivos del equipo por delante de los propios.' },
  { code: 'ADAPT_PROCEDIMIENTOS', grupo: 'Competencias laborales', name: 'Adaptación a los procedimientos', description: 'Conoce y aplica los procedimientos de su proceso, y se ajusta con rapidez cuando cambian.' },
  { code: 'ADAPT_CAMBIO', grupo: 'Competencias laborales', name: 'Adaptación al cambio', description: 'Mantiene su desempeño ante situaciones nuevas, cambios de prioridad o de forma de trabajar.' },
  { code: 'COMUNICACION', grupo: 'Competencias laborales', name: 'Comunicación efectiva', description: 'Expresa ideas con claridad, escucha con atención y se asegura de que el mensaje se entendió.' },
  { code: 'SOLUCION_PROBLEMAS', grupo: 'Competencias laborales', name: 'Solución de problemas', description: 'Identifica las causas de un problema, propone alternativas viables y actúa sobre ellas.' },
  { code: 'INICIATIVA', grupo: 'Competencias laborales', name: 'Iniciativa', description: 'Se anticipa a las situaciones y actúa sin esperar instrucciones cuando la situación lo pide.' },
  { code: 'PENSAMIENTO_ESTRAT', grupo: 'Competencias laborales', name: 'Pensamiento estratégico', description: 'Comprende el rumbo de la organización y relaciona su trabajo diario con los objetivos de largo plazo.' },
  { code: 'PERSEVERANCIA', grupo: 'Competencias laborales', name: 'Perseverancia en la consecución de objetivos', description: 'Mantiene el esfuerzo ante los obstáculos hasta lograr lo propuesto.' },
  { code: 'AUTOAPRENDIZAJE', grupo: 'Competencias laborales', name: 'Autoaprendizaje', description: 'Busca por su cuenta aprender lo que necesita para hacer mejor su trabajo y lo aplica.' },
  { code: 'ANALISIS', grupo: 'Competencias laborales', name: 'Capacidad de análisis', description: 'Descompone la información en partes, encuentra relaciones y saca conclusiones fundadas.' },
  { code: 'ATENCION_DETALLE', grupo: 'Competencias laborales', name: 'Atención al detalle', description: 'Revisa su trabajo con cuidado y entrega resultados sin errores evitables.' },
  { code: 'CONOCIMIENTO_CARGO', grupo: 'Competencias laborales', name: 'Conocimiento del cargo', description: 'Domina las funciones, herramientas y normas propias de su cargo.' },
  { code: 'NEGOCIACION', grupo: 'Competencias laborales', name: 'Negociación', description: 'Logra acuerdos beneficiosos para la organización cuidando la relación con la otra parte.' },
  { code: 'ORIENTACION_CLIENTE', grupo: 'Competencias laborales', name: 'Orientación al cliente', description: 'Entiende lo que el cliente necesita y ajusta su trabajo para responder a ello.' },

  // ── Uso eficiente de los recursos ──
  { code: 'ORIENT_RESULTADOS', grupo: 'Uso eficiente de los recursos', name: 'Orientación a resultados', description: 'Enfoca su trabajo en lograr los resultados esperados con los recursos disponibles y en el tiempo previsto.' },
  { code: 'GESTION_TIEMPO', grupo: 'Uso eficiente de los recursos', name: 'Gestión del tiempo y planificación', description: 'Organiza sus tareas por prioridad, cumple los plazos y prevé lo que necesitará.' },
  { code: 'ORIENT_CALIDAD', grupo: 'Uso eficiente de los recursos', name: 'Orientación a la calidad', description: 'Hace las cosas bien desde el principio y busca mejorar continuamente cómo trabaja.' },
  { code: 'CUIDADO_RECURSOS', grupo: 'Uso eficiente de los recursos', name: 'Cuidado de los recursos', description: 'Usa con responsabilidad los equipos, vehículos, materiales e insumos a su cargo y evita desperdicios.' },
  { code: 'USO_TECNOLOGIA', grupo: 'Uso eficiente de los recursos', name: 'Uso de herramientas tecnológicas', description: 'Aprovecha los sistemas y herramientas de la empresa para trabajar mejor y más rápido.' },
  { code: 'CUMPLIMIENTO_COSTOS', grupo: 'Uso eficiente de los recursos', name: 'Control de costos', description: 'Conoce el costo de lo que hace y toma decisiones cuidando el presupuesto.' },

  // ── Liderazgo ──
  { code: 'LIDERAZGO', grupo: 'Liderazgo', name: 'Liderazgo', description: 'Orienta, motiva y compromete a su equipo con los objetivos, y da ejemplo con su conducta.' },
  { code: 'DESARROLLO_PERSONAS', grupo: 'Liderazgo', name: 'Desarrollo de personas', description: 'Identifica lo que su equipo necesita aprender, da retroalimentación y crea oportunidades para crecer.' },
  { code: 'TOMA_DECISIONES', grupo: 'Liderazgo', name: 'Toma de decisiones', description: 'Decide con oportunidad y con la información disponible, y asume las consecuencias.' },
  { code: 'DELEGACION', grupo: 'Liderazgo', name: 'Delegación', description: 'Asigna responsabilidades a la persona adecuada, con claridad y haciendo seguimiento.' },
  { code: 'GESTION_CONFLICTOS', grupo: 'Liderazgo', name: 'Manejo de conflictos', description: 'Identifica los desacuerdos a tiempo y los resuelve de forma constructiva.' },
  { code: 'VISION', grupo: 'Liderazgo', name: 'Visión de negocio', description: 'Anticipa oportunidades y riesgos del entorno y los traduce en acciones para su área.' },

  // ── Objetivos (de la línea o rol) ──
  { code: 'OBJ_CUMPLIMIENTO', grupo: 'Objetivos', name: 'Cumplimiento de metas del cargo', description: 'Alcanza las metas definidas para su cargo en el periodo evaluado.' },
  { code: 'OBJ_PROYECTOS', grupo: 'Objetivos', name: 'Finalización de proyectos', description: 'Termina en tiempo y con la calidad acordada los proyectos que tiene a cargo.' },
  { code: 'OBJ_RENDIMIENTO', grupo: 'Objetivos', name: 'Rendimiento', description: 'Mantiene un volumen de trabajo y una productividad acordes con lo esperado para el cargo.' },
  { code: 'OBJ_INDICADORES', grupo: 'Objetivos', name: 'Indicadores del proceso', description: 'Cumple los indicadores de gestión del proceso al que pertenece.' },
  { code: 'OBJ_PLAN_MEJORA', grupo: 'Objetivos', name: 'Cumplimiento del plan de mejora', description: 'Ejecuta las acciones acordadas en la evaluación anterior.' },
];
