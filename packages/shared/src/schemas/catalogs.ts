import { z } from 'zod';
import { fixedDateSchema } from './fixed-date.js';
import { onExpirySchema } from './assignments.js';

/**
 * Contratos de los catalogos parametrizables por tenant (CLAUDE.md 3.2).
 * Zod es la fuente unica: la API valida el body con estos schemas y la UI los reutiliza.
 */

const codeSchema = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[A-Z0-9_]+$/, 'Solo mayusculas, numeros y guion bajo');

const nameSchema = z.string().min(2).max(120);

/** Base comun de todo catalogo simple. */
export const catalogBaseSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  active: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(9999).default(0),
});

/**
 * UN SOLO CAMPO PARA "EL JEFE DEL AREA" (Decision #135).
 *
 * Habia dos —`managerUserId` y `responsibleUserId`— que significaban lo mismo, y cada funcion leia
 * uno distinto: el aviso de "alguien reprobo" miraba el primero y la evaluacion de eficacia el
 * segundo. Ninguno se podia rellenar desde la interfaz, asi que las dos llevaban desde el Sprint 5
 * apuntando a un vacio, y nadie lo noto: no hay error cuando no hay a quien avisar.
 *
 * Se queda `responsibleUserId`, que es como se llama el equivalente en `processes`: quien responde
 * por esto.
 */
export const areaSchema = catalogBaseSchema.extend({
  parentId: z.string().uuid().nullable().optional(),
  responsibleUserId: z.string().uuid().nullable().optional(),
});

export const processSchema = catalogBaseSchema.extend({
  responsibleUserId: z.string().uuid().nullable().optional(),
  areaId: z.string().uuid().nullable().optional(),
});

export const jobTitleTypeSchema = catalogBaseSchema;

export const jobTitleSchema = catalogBaseSchema.extend({
  jobTitleTypeId: z.string().uuid(),
  /** Nivel del cargo: decide que modelo de desempeño responde quien lo ocupa. Opcional. */
  jobLevelId: z.string().uuid().nullable().optional(),
});

/** Nivel del cargo (directivo, gerencial, profesional, auxiliar). Ver `JobLevel` en el schema. */
export const jobLevelSchema = catalogBaseSchema;

export const serviceSchema = catalogBaseSchema;
export const regionalSchema = catalogBaseSchema;

export const normSchema = catalogBaseSchema.extend({
  annualHoursRequired: z.number().int().min(1).max(200).nullable().optional(),
});

/** Config de comportamiento de un tipo de actividad (Decision #8). */
export const activityTypeConfigSchema = z
  .object({
    requiresAssessment: z.boolean().default(true),
    requiresSurvey: z.boolean().default(false),
    requiresEfficacy: z.boolean().default(false),
    issuesCertificate: z.boolean().default(true),
    requiresBeforeHire: z.boolean().default(false),
    defaultAssignmentMode: z.enum(['ON_HIRE', 'BY_JOB_TITLE', 'MANUAL']).default('MANUAL'),
    /**
     * Como se dicta por defecto, y por tanto QUE CAMPOS pide su convocatoria.
     *
     *   EVENT     jornada con fecha: pide instructor, ejecutada por, lugar, horario y cupo.
     *   PERMANENT disponible para hacerla cuando se pueda: no pide nada de eso.
     *
     * Vive aqui y no en el codigo porque una pildora no lleva instructor y una capacitacion del
     * plan si, y donde esta la frontera la decide cada empresa, no nosotros.
     */
    defaultOfferingKind: z.enum(['EVENT', 'PERMANENT', 'HYBRID']).default('PERMANENT'),
    /**
     * EL PLAZO CON EL QUE NACE LA REGLA AUTOMATICA (2026-10-01, pedido del cliente: «que se pueda
     * elegir desde aqui, no solo 8»). Con «solo a quien ingrese» son dias DESPUES de su ingreso
     * (minimo 1, ver `PLAZO_MINIMO_DE_INGRESO`); con «toda la plantilla», dias desde que se publica.
     * `null` = lo de siempre: 8 al ingresar, 30 a la plantilla.
     */
    defaultDueDays: z.number().int().min(1).max(365).nullable().default(null),
    /**
     * «SE LE EXIGE», POR DEFECTO (2026-12-14): con que empieza marcada la pestaña Quienes en los
     * tipos donde lo decide una persona (por cargo o a mano). `ON_HIRE` = al ingresar a la empresa,
     * con el plazo contado desde la fecha de ingreso de cada quien; `ON_JOIN` = desde que se exige.
     * Cada formacion puede cambiarlo en su Quienes: esto es el punto de partida, no un candado.
     *
     * `null` = lo de siempre: al ingresar si el tipo es de ingreso, desde ahora si no. Va aparte de
     * `requiresBeforeHire` a proposito: ese dato tambien decide desde cuando cuenta la reinduccion
     * por aniversario, y cambiar el valor inicial de una pantalla no puede mover eso.
     */
    defaultTrigger: z.enum(['ON_HIRE', 'ON_JOIN']).nullable().default(null),
    /**
     * ¿PUEDE FORMAR PARTE DE UN PROGRAMA? (2026-12-14). `null` = lo de siempre: si, salvo los tipos
     * del plan. Ver `admitePrograma`.
     */
    allowsPrograms: z.boolean().nullable().default(null),
    defaultRecurrenceMonths: z.number().int().min(1).max(120).nullable().default(null),
    /**
     * "Cada año antes del 31 de marzo" (MM-DD). Es la CAMPANA anual, y es como funciona de verdad
     * una reinduccion: no es la induccion repetida a los 12 meses de que cada quien la hiciera,
     * es una obligacion de CALENDARIO que cae sobre todo el mundo el mismo dia.
     *
     * La diferencia no es cosmetica: con el modelo por persona, alguien que nunca hizo la
     * induccion no tendria de donde contar sus 12 meses. Con la campaña no hace falta anclarse a
     * nada: el 31 de marzo llega igual para todos.
     *
     * Manda sobre `defaultRecurrenceMonths` cuando las dos estan puestas.
     */
    defaultAnnualDate: fixedDateSchema.nullable().default(null),
    /**
     * DESDE DONDE SE CUENTAN `defaultRecurrenceMonths` (2026-10-06, pedido del cliente): desde que
     * cada quien la completo, o desde su FECHA DE INGRESO —la reinduccion automatica: a los 12
     * meses de ingresar (y de su induccion) la debe, sin que nazca para todos a la vez—.
     * Nace en COMPLETED: ningun tipo existente cambia hasta que alguien lo elija.
     */
    defaultRecurrenceAnchor: z.enum(['COMPLETED', 'HIRE', 'INDUCTION']).default('COMPLETED'),
    /**
     * CON CUANTOS DIAS DE ANTELACION aparece la ronda siguiente. Eran 60 fijos en el servidor y
     * no se veian en ninguna pantalla; ahora se ven y se cambian en el tipo.
     */
    defaultWindowDays: z.number().int().min(1).max(365).default(60),
    /** Dias de gracia de las formaciones de este tipo. Eran 30 fijos en el codigo. Ver `graceDays`. */
    defaultGraceDays: z.number().int().min(1).max(365).default(30),
    /**
     * QUE PASA CUANDO LLEGA LA RONDA SIGUIENTE Y LA ANTERIOR NO SE HIZO. Ver `onExpirySchema`.
     *
     * Es politica de la EMPRESA y no de cada formacion —"aqui la campaña cierra y se pasa de año"
     * o "aqui hay que ponerse al dia primero"—, por eso vive en el tipo. Llega al requisito cuando
     * se crea, y desde ahi lo lee el motor.
     */
    defaultOnExpiry: onExpirySchema.default('ESPERA'),
    /**
     * NO SE LE EXIGE A QUIEN INGRESO HACE MENOS DE N MESES (2026-09-04).
     *
     * La campaña anual alcanzaba tambien a quien entro la semana pasada y todavia esta haciendo su
     * induccion: se le encima la actualizacion del año sobre una induccion a medio hacer, y es
     * redundante — **su induccion ES su actualizacion de ese año**. Lo habitual en las empresas es
     * dejar fuera del ciclo a quien ingreso dentro de el.
     *
     * Sin esto habia que eximir a mano a cada ingreso reciente: en TRANSPRENSA son ~50 al año, cada
     * uno con su motivo escrito, para decir cincuenta veces lo mismo.
     *
     * `0` o sin poner = no se excluye a nadie, que es como se comportaba antes. Vive en el TIPO
     * porque es politica de empresa, igual que la fecha de la campaña: si cada reinduccion eligiera
     * su propio corte, no habria "la reinduccion de 2026" que ensenarle a un auditor.
     */
    exemptRecentHiresMonths: z.number().int().min(0).max(24).default(0),
    participatesInPlan: z.boolean().default(false),
    isMicro: z.boolean().default(false),
    /**
     * QUE FORMAS DE INSCRIPCION OFRECE (2026-12-20, #213): cada empresa usa las suyas. Citacion e
     * inscripcion abierta nacen ENCENDIDAS (es lo de siempre); la voluntaria nace APAGADA —lo nuevo no
     * le cambia nada a nadie— y solo aplica a los tipos del plan.
     */
    permiteCitacion: z.boolean().default(true),
    permiteInscripcionAbierta: z.boolean().default(true),
    permiteVoluntaria: z.boolean().default(false),
    /**
     * CUAL encuesta usa este tipo (Decision #116). Se engancha sola al final de cada formacion.
     *
     * Faltaba declararla aqui, y este esquema es `.strict()`: elegirla en la pantalla devolvia un
     * 422 seco, sin mas explicacion que "Unprocessable Entity". Es el precio de `.strict()` —que
     * es la opcion correcta: sin el, una clave mal escrita se guardaria en silencio y no
     * gobernaria nada— y por eso **cada campo nuevo del config hay que declararlo aqui ademas de
     * leerlo donde se use**.
     */
    surveyTemplateId: z.string().max(60).nullable().default(null),
    /**
     * ¿ESTA CLASE DE FORMACION SE ACREDITA CON EL PAPEL DE UN TERCERO? (Decision #157)
     *
     * Alturas, espacios confinados, montacargas, manipulacion de alimentos: la norma exige el
     * certificado de un organismo acreditado, y ahi la empresa es RECEPTORA, no emisora. Cuando
     * esto esta encendido, la lista de asistencia de la jornada pide ademas entidad, numero, fecha
     * y el escaneo — y la fecha del papel MANDA sobre la vigencia que calcula la recurrencia.
     *
     * Vive en el TIPO y no en cada formacion por lo mismo que `issuesCertificate` (Decision #111):
     * la pregunta es por CLASE de formacion y no cambia entre las doscientas de una empresa. Lo que
     * hay que marcar doscientas veces se olvida, y el olvido se descubre el dia de la auditoria.
     *
     * `false` por defecto a proposito: pedir un numero de certificado en una charla de quince
     * minutos llena el expediente de campos vacios y enseña a saltarselos.
     */
    tracksExternalCertificate: z.boolean().default(false),
    /**
     * ¿SE PUEDE DAR POR CUMPLIDA CON UN PAPEL DE OTRO EMPLEO? (via C, `PENDIENTES` 2.3).
     *
     * Se contrata a alguien que ya trae su certificado de alturas del empleo anterior, vigente. La
     * norma hace ese papel TRANSFERIBLE, asi que obligarla a repetir el curso es gastar dinero en
     * algo que la ley ya da por hecho.
     *
     * Pero es la EXCEPCION, y por eso arranca en `false`. Una induccion no la exime ningun papel de
     * otra empresa —por definicion: enseña los procedimientos de ESTA—, y hay empresas que aun con
     * una recertificacion legal exigen su propia sesion porque sus equipos son suyos.
     *
     * ─── POR QUE ES CONFIGURACION Y NO UNA DECISION POR PERSONA ───
     *
     * Porque no depende de la persona ni del papel que traiga: depende de la FORMACION. Alturas se
     * convalida siempre; la induccion, nunca. Dejarlo a criterio de quien registra convertiria un
     * descuido en una induccion dada por cumplida sin que nadie la diera.
     *
     * Lo que SI queda a criterio es aceptar un papel CONCRETO —¿lo expidio un organismo acreditado?
     * ¿sigue vigente? ¿cubre lo mismo?—, y eso es un acto con nombre, fecha y motivo. Las dos capas
     * hacen falta: sin la primera se convalida lo que no se debe; sin la segunda, se acepta
     * cualquier papel.
     *
     * Y convalidar NO ES EXIMIR: la obligacion queda CUMPLIDA, porque lo esta. Eximir (`WAIVED`) es
     * decir "la dejamos pasar", que es otra cosa y ya tiene su sitio.
     */
    admiteConvalidacion: z.boolean().default(false),
  })
  .strict();

export type ActivityTypeConfig = z.infer<typeof activityTypeConfigSchema>;

export const activityTypeSchema = catalogBaseSchema.extend({
  icon: z.string().max(40).nullable().optional(),
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  config: activityTypeConfigSchema.default({}),
});

// Para actualizaciones: todos los campos opcionales (el code NO se cambia una vez creado:
// los snapshots historicos y los seeds referencian por code).
export const areaUpdateSchema = areaSchema.omit({ code: true }).partial();
export const processUpdateSchema = processSchema.omit({ code: true }).partial();
export const jobTitleTypeUpdateSchema = jobTitleTypeSchema.omit({ code: true }).partial();
export const jobTitleUpdateSchema = jobTitleSchema.omit({ code: true }).partial();
export const jobLevelUpdateSchema = jobLevelSchema.omit({ code: true }).partial();
export const serviceUpdateSchema = serviceSchema.omit({ code: true }).partial();
export const regionalUpdateSchema = regionalSchema.omit({ code: true }).partial();
export const normUpdateSchema = normSchema.omit({ code: true }).partial();
export const activityTypeUpdateSchema = activityTypeSchema.omit({ code: true }).partial();

export type AreaInput = z.infer<typeof areaSchema>;
export type ProcessInput = z.infer<typeof processSchema>;
export type JobTitleInput = z.infer<typeof jobTitleSchema>;
export type NormInput = z.infer<typeof normSchema>;
export type ActivityTypeInput = z.infer<typeof activityTypeSchema>;

/**
 * SI UNA FORMACION DE ESTE TIPO PUEDE IR DENTRO DE UN PROGRAMA (2026-12-14). Una capacitacion del
 * plan NUNCA: cuelga del plan anual, que es quien la programa y la mide, y dentro de un programa
 * contaria en dos sitios con dos maneras de cumplirla. El resto, lo que diga el tipo, y por defecto
 * si. Un solo criterio para la ficha, el armado del programa y el servidor.
 */
/**
 * ¿SE PUEDE HACER EN LINEA ESTA FORMACION? (2026-12-17, Decision #205). El tipo propone —«Disponible:
 * sin sesion» = si, «Jornada con fecha» = no— y cada formacion puede decir otra cosa: una especifica
 * de montacargas solo en practica presencial, o una extraordinaria que tambien se puede hacer en linea.
 * `null` en la formacion = lo que diga su tipo.
 */
export function seHaceEnLinea(
  config: { defaultOfferingKind?: string | null } | null | undefined,
  deLaFormacion: boolean | null | undefined,
): boolean {
  if (deLaFormacion === true || deLaFormacion === false) return deLaFormacion;
  return (config?.defaultOfferingKind ?? 'PERMANENT') === 'PERMANENT';
}

/**
 * LA FAMILIA DE UNA FORMACION, para seguimiento y analitica (2026-12-17, Decision #208). Cada familia
 * responde una pregunta distinta y no se mezclan en un mismo porcentaje: una pildora sin hacer no es
 * un incumplimiento legal, y una recertificacion se mira por su vigencia, no por «cumplio alguna vez».
 * Se deduce de la CONFIGURACION del tipo, no de su nombre: vale para cualquier empresa.
 *
 *   PLAN          participa del plan anual: cumplimiento del programa y cobertura (proyectados)
 *   HABITO        pildora (recordatorios en su horario): uso, no incumplimiento
 *   CAMPANA       vuelve en campaña anual o por aniversario de ingreso: cumplimiento del periodo
 *   VIGENCIA      vuelve contando desde que se cumplio (habilitacion que caduca): vigentes y vencidos
 *   CUMPLIMIENTO  lo demas: obligatorias por persona (inducciones, especifica, extraordinaria)
 */
export type FamiliaDeFormacion = 'CUMPLIMIENTO' | 'VIGENCIA' | 'CAMPANA' | 'PLAN' | 'HABITO';
export function familiaDeFormacion(
  config: {
    participatesInPlan?: boolean | null;
    isMicro?: boolean | null;
    defaultAnnualDate?: string | null;
    defaultRecurrenceMonths?: number | null;
    defaultRecurrenceAnchor?: string | null;
  } | null | undefined,
): FamiliaDeFormacion {
  if (config?.participatesInPlan === true) return 'PLAN';
  if (config?.isMicro === true) return 'HABITO';
  if (config?.defaultAnnualDate) return 'CAMPANA';
  if (config?.defaultRecurrenceMonths && (config.defaultRecurrenceAnchor === 'HIRE' || config.defaultRecurrenceAnchor === 'INDUCTION')) return 'CAMPANA';
  if (config?.defaultRecurrenceMonths) return 'VIGENCIA';
  return 'CUMPLIMIENTO';
}

export function admitePrograma(config: { allowsPrograms?: boolean | null; participatesInPlan?: boolean } | null | undefined): boolean {
  if (config?.participatesInPlan === true) return false;
  return config?.allowsPrograms ?? true;
}
