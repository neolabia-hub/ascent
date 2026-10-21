import { z } from 'zod';

/**
 * EVALUACION DE DESEMPENO (Decision #134). Ver `docs/modulos/desempeno.md`.
 *
 * Los contratos viven aqui y no en la API por la regla de siempre: una sola fuente para el
 * servidor y la pantalla. Si el minimo de un campo cambia en un sitio y no en el otro, el error
 * llega como un 422 que la pantalla no supo evitar.
 */

export const performanceScales = ['ONE_TO_FIVE', 'ONE_TO_TEN', 'YES_NO', 'TEXT_ONLY'] as const;
export type PerformanceScaleCode = (typeof performanceScales)[number];

/** Cuanto vale como maximo cada escala. Lo necesitan la pantalla y el calculo de la nota. */
export const TOPE_DE_ESCALA: Record<PerformanceScaleCode, number | null> = {
  ONE_TO_FIVE: 5,
  ONE_TO_TEN: 10,
  YES_NO: 1,
  TEXT_ONLY: null,
};

export const competencySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Z0-9_-]+$/, 'Solo mayusculas, numeros, guion y guion bajo'),
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  scale: z.enum(performanceScales).default('ONE_TO_FIVE'),
  active: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(999).default(0),
  /** Que formacion fortalece esta competencia. Es la costura hacia el plan; hoy no la lee nadie. */
  suggestedActivityId: z.string().uuid().nullable().optional(),
});
export type CompetencyInput = z.infer<typeof competencySchema>;

export const competencyUpdateSchema = competencySchema.partial().omit({ code: true });

// ─────────────────────  PERSPECTIVAS: QUIEN CALIFICA (2026-10-15)  ─────────────────────

/**
 * Las cinco perspectivas de una evaluacion. Hoy la campaña genera sola las dos primeras —180°— y
 * las otras tres se asignan a mano: el modelo ya es 360 y no hay que migrar nada para encenderlo.
 */
export const perspectivas = ['SELF', 'MANAGER', 'PEER', 'DIRECT_REPORT', 'CLIENT'] as const;
export type Perspectiva = (typeof perspectivas)[number];

export const PERSPECTIVAS: Record<Perspectiva, { label: string; pregunta: string; anonima: boolean }> = {
  SELF: { label: 'Autoevaluación', pregunta: 'La persona se evalúa a sí misma', anonima: false },
  MANAGER: { label: 'Jefe inmediato', pregunta: 'Su jefe la evalúa', anonima: false },
  PEER: { label: 'Par', pregunta: 'Un compañero del mismo nivel la evalúa', anonima: true },
  DIRECT_REPORT: { label: 'Colaborador', pregunta: 'Alguien a su cargo la evalúa', anonima: true },
  CLIENT: { label: 'Cliente interno', pregunta: 'Alguien a quien presta servicio la evalúa', anonima: true },
};

// ─────────────────────  LOS GRADOS DE UN GRUPO (2026-10-15)  ─────────────────────

/**
 * Un grado de la escala grafica: su titulo y su puntaje de 0 a 100. `value: null` es «No aplica»:
 * se puede marcar y no cuenta en la nota, que es distinto de dejarlo sin responder.
 */
export const gradoSchema = z.object({
  label: z.string().trim().min(1).max(40),
  value: z.number().int().min(0).max(100).nullable(),
});
export type Grado = z.infer<typeof gradoSchema>;

/** La escala que propone la plataforma al crear un grupo. Es una sugerencia: se cambia por grupo. */
export const GRADOS_POR_DEFECTO: Grado[] = [
  { label: 'Insuficiente', value: 0 },
  { label: 'Regular', value: 40 },
  { label: 'Bueno', value: 70 },
  { label: 'Excelente', value: 100 },
];

export const modosDeComentario = ['OFF', 'OPTIONAL', 'REQUIRED'] as const;
export type ModoDeComentario = (typeof modosDeComentario)[number];

export const grupoDeModeloSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    /** Peso del grupo en la nota. 0 = se pregunta y no cuenta. */
    weight: z.number().int().min(0).max(100).default(1),
    grades: z.array(gradoSchema).min(2, 'Una escala necesita al menos dos grados').max(10),
    commentMode: z.enum(modosDeComentario).default('OPTIONAL'),
    perspectives: z.array(z.enum(perspectivas)).min(1, 'Alguien tiene que poder calificar este grupo'),
    items: z.array(
      z.object({
        competencyId: z.string().uuid(),
        weight: z.number().int().min(1).max(10).default(1),
      }),
    ),
  })
  .refine((grupo) => grupo.grades.some((grado) => grado.value !== null), {
    message: 'La escala necesita al menos un grado con puntaje',
    path: ['grades'],
  })
  .refine(
    (grupo) => new Set(grupo.grades.map((grado) => grado.label.toLowerCase())).size === grupo.grades.length,
    { message: 'Dos grados con el mismo titulo no se distinguen al calificar', path: ['grades'] },
  );
export type GrupoDeModeloInput = z.infer<typeof grupoDeModeloSchema>;

export const formSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  /** Lo que lee quien califica antes de empezar. */
  instructions: z.string().trim().max(2000).nullable().optional(),
  active: z.boolean().default(true),
  /**
   * LOS GRUPOS DEL MODELO, EN ORDEN (2026-10-15). Es la forma de ahora: valores, competencias
   * laborales, uso de recursos, objetivos. Con grupos, `items` se ignora: sale de los grupos.
   */
  groups: z.array(grupoDeModeloSchema).default([]),
  /**
   * Las competencias que se preguntan, EN ORDEN, en los formularios SIN grupos (los de antes). Se
   * manda la lista entera y no un parche, como en el constructor de examenes.
   */
  items: z
    .array(
      z.object({
        competencyId: z.string().uuid(),
        weight: z.number().int().min(1).max(10).default(1),
      }),
    )
    .default([]),
  /** Cargos a los que aplica. El cargo manda sobre el nivel. */
  jobTitleIds: z.array(z.string().uuid()).default([]),
  /** Niveles de cargo a los que aplica. Sin cargos ni niveles = el general de la campaña. */
  jobLevelIds: z.array(z.string().uuid()).default([]),
  /**
   * DE QUE FORMULARIO HEREDA LAS COMPETENCIAS COMUNES (Decision #141).
   *
   * `null` = no hereda de nadie. Las heredadas van PRIMERO en la copia congelada, y las de este
   * formulario despues: quien califica lee las de toda la empresa y luego las de su cargo.
   */
  baseFormId: z.string().uuid().nullable().default(null),
})
  .refine((form) => form.groups.length > 0 || form.items.length > 0, {
    message: 'Un modelo sin competencias no evalua nada',
    path: ['groups'],
  })
  .refine(
    (form) => {
      const ids = form.groups.flatMap((grupo) => grupo.items.map((item) => item.competencyId));
      return new Set(ids).size === ids.length;
    },
    // Una competencia en dos grupos se preguntaria dos veces y contaria doble.
    { message: 'Una competencia no puede estar en dos grupos del mismo modelo', path: ['groups'] },
  );
export type FormInput = z.infer<typeof formSchema>;

export const cycleSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    /**
     * LOS FORMULARIOS DE LA CAMPANA (Decision #139). Varios, y el reparto sale de los cargos que
     * cada uno declara: el de conductores para los conductores, el de analistas para los analistas,
     * y el que no declara ninguno recoge al resto. Un solo formulario sigue siendo una lista de uno.
     */
    formIds: z.array(z.string().uuid()).min(1, 'Un ciclo sin formulario no pregunta nada'),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    selfEvaluation: z.boolean().default(true),
    visibleToEmployee: z.boolean().default(true),
    requiresSignature: z.boolean().default(true),
    /**
     * CUANTO PESA CADA PERSPECTIVA EN LA NOTA FINAL (2026-10-15). Se reparte entre las que la persona
     * tenga entregadas: si falta la autoevaluacion, la nota final es la del jefe y no un 70 % de ella.
     */
    perspectiveWeights: z
      .record(z.enum(perspectivas), z.number().int().min(0).max(100))
      .default({ MANAGER: 70, SELF: 30 }),
    /** Campaña de prueba: evaluaciones asignadas a mano, fuera del historico, borrable. */
    isTest: z.boolean().default(false),
    /** El jefe ve la autoevaluacion entregada al calificar. Apagado por defecto (sesgo de anclaje). */
    managerSeesSelf: z.boolean().default(false),
    /** Pares automaticos: cuantos compañeros califican a cada persona. 0 = apagado. */
    peerCount: z.number().int().min(0).max(5).default(0),
    /** Colaboradores (270°): 0 = ninguno, 1-10 = hasta ese numero, 100 = todos. */
    directReportCount: z.number().int().refine((n) => (n >= 0 && n <= 10) || n === 100, 'Entre 0 y 10, o 100 para todos').default(0),
    /** Clientes internos (360°): ninguno, a mano o por nominacion (la persona propone, su jefe aprueba). */
    clientMode: z.enum(['NONE', 'MANUAL', 'NOMINATION']).default('NONE'),
    clientMin: z.number().int().min(1).max(10).default(3),
    clientMax: z.number().int().min(1).max(10).default(5),
    /** Respuestas minimas de pares, colaboradores o clientes para mostrarselas a la persona evaluada. */
    anonymityMin: z.number().int().min(1).max(10).default(3),
  })
  .refine((valor) => new Date(valor.endsAt) > new Date(valor.startsAt), {
    message: 'El cierre tiene que ser posterior a la apertura',
    path: ['endsAt'],
  })
  .refine((valor) => Object.values(valor.perspectiveWeights).some((peso) => peso > 0), {
    message: 'Alguna perspectiva tiene que pesar en la nota final',
    path: ['perspectiveWeights'],
  })
  .refine((valor) => valor.clientMax >= valor.clientMin, {
    message: 'El maximo de clientes no puede ser menor que el minimo',
    path: ['clientMax'],
  });

/** La persona propone a sus clientes internos (2026-10-20). Su jefe aprueba cada uno. */
export const nominacionSchema = z.object({
  evaluatorUserIds: z.array(z.string().uuid()).min(1).max(10),
});
export type CycleInput = z.infer<typeof cycleSchema>;

/**
 * ASIGNAR UNA EVALUACION A MANO (2026-10-15): para las pruebas, para las excepciones de una campaña
 * real —quien entro despues de abrir— y para los pares y clientes del 360.
 */
export const asignacionManualSchema = z
  .object({
    subjectUserId: z.string().uuid(),
    evaluatorUserId: z.string().uuid(),
    reviewerRole: z.enum(perspectivas),
    /** Con que modelo de la campaña. Sin el, el que le toca por cargo o nivel. */
    cycleFormId: z.string().uuid().nullable().optional(),
  })
  .refine((valor) => (valor.reviewerRole === 'SELF') === (valor.subjectUserId === valor.evaluatorUserId), {
    message: 'En la autoevaluacion la persona y quien califica son la misma; en las demas, no',
    path: ['evaluatorUserId'],
  });
export type AsignacionManualInput = z.infer<typeof asignacionManualSchema>;

/** Traer competencias de la biblioteca de la plataforma a la propia. */
export const importarBibliotecaSchema = z.object({
  codes: z.array(z.string().min(2).max(30)).min(1).max(100),
});

/**
 * Lo que entrega un evaluador. Se manda TODO junto y no respuesta a respuesta: una evaluacion a
 * medias guardada en el servidor invita a que otro la vea antes de tiempo, y quien califica quiere
 * poder cambiar de opinion mientras escribe.
 */
export const reviewSubmitSchema = z.object({
  answers: z
    .array(
      z.object({
        competencyId: z.string().uuid(),
        /**
         * En los modelos de antes, el valor de la escala de la competencia (1 a 5, 1 a 10, 0/1).
         * `null` en las de solo texto, o si se deja sin responder.
         */
        value: z.number().int().min(0).max(100).nullable(),
        /**
         * En los modelos con grupos, QUE GRADO se marco (su posicion en la escala del grupo). El
         * servidor saca de ahi el puntaje y el titulo: el cliente no puede mandar un puntaje que la
         * escala no tiene.
         */
        gradeIndex: z.number().int().min(0).max(9).nullable().optional(),
        comment: z.string().trim().max(1000).nullable().optional(),
      }),
    )
    .min(1),
  comment: z.string().trim().max(2000).nullable().optional(),
});
export type ReviewSubmitInput = z.infer<typeof reviewSubmitSchema>;
