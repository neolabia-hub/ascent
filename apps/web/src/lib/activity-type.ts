import { PLAZO_INDUCCION_DE_INGRESO } from '@neo-pulse/shared';

/**
 * LO QUE EL TIPO DE FORMACION DECIDE.
 *
 * `activity_types.config` se sembro desde el Sprint 1 y hasta ahora no lo leia NADIE: todos los
 * tipos preguntaban lo mismo, y por eso crear una pildora pedia instructor y crear la induccion
 * general obligaba a marcar a mano a las 116 personas de la empresa —marcarlo a mano, cuando la
 * respuesta es "todos", solo puede salir mal—.
 *
 * Este archivo es el UNICO sitio del panel que interpreta ese config. Dos implementaciones
 * acabarian discrepando, y entonces el formulario diria una cosa y el motor haria otra.
 *
 * Que gobierna, en concreto:
 *   - a quien se le exige por defecto  -> la pestana Quienes
 *   - como se dicta por defecto        -> que campos pide la convocatoria
 *   - si se repite                     -> la recurrencia del requisito
 *   - si certifica y si evalua         -> el contenido y el cierre
 */

export type AssignmentMode = 'ON_HIRE' | 'BY_JOB_TITLE' | 'MANUAL';
export type OfferingKind = 'EVENT' | 'PERMANENT' | 'HYBRID';

export interface ActivityTypeConfig {
  requiresAssessment: boolean;
  requiresSurvey: boolean;
  requiresEfficacy: boolean;
  issuesCertificate: boolean;
  requiresBeforeHire: boolean;
  defaultAssignmentMode: AssignmentMode;
  defaultOfferingKind: OfferingKind;
  defaultRecurrenceMonths: number | null;
  /** "Cada año antes del 31 de marzo" (MM-DD): la campaña anual. Manda sobre los meses. */
  defaultAnnualDate: string | null;
  /** Con los meses: desde que la completo, o desde su fecha de INGRESO (reinduccion automatica). */
  defaultRecurrenceAnchor: 'COMPLETED' | 'HIRE' | 'INDUCTION';
  participatesInPlan: boolean;
  isMicro: boolean;
  /** Formas de inscripcion que ofrece el tipo (#213). */
  permiteCitacion: boolean;
  permiteInscripcionAbierta: boolean;
  permiteVoluntaria: boolean;
  /** «Se le exige» con que empieza Quienes. `null` = al ingresar si es de ingreso, desde ahora si no. */
  defaultTrigger: 'ON_HIRE' | 'ON_JOIN' | null;
  /** Plazo por defecto en dias. `null` = el de siempre. */
  defaultDueDays: number | null;
}

const DEFAULTS: ActivityTypeConfig = {
  requiresAssessment: true,
  requiresSurvey: false,
  requiresEfficacy: false,
  issuesCertificate: true,
  requiresBeforeHire: false,
  defaultAssignmentMode: 'MANUAL',
  defaultOfferingKind: 'PERMANENT',
  defaultRecurrenceMonths: null,
  defaultAnnualDate: null,
  defaultRecurrenceAnchor: 'COMPLETED',
  participatesInPlan: false,
  isMicro: false,
  permiteCitacion: true,
  permiteInscripcionAbierta: true,
  permiteVoluntaria: false,
  defaultTrigger: null,
  defaultDueDays: null,
};

/**
 * Lee el config de un tipo con sus valores por defecto.
 *
 * Llega como JSON suelto desde la base (un tenant puede haber guardado un config parcial, o de
 * una version anterior del producto), asi que cada campo se comprueba en vez de confiar en la
 * forma. Un tipo mal configurado tiene que caer en el comportamiento mas conservador —que el
 * analista lo marque— y no en uno que obligue a media empresa sin que nadie lo pidiera.
 */
export function readTypeConfig(raw: Record<string, unknown> | null | undefined): ActivityTypeConfig {
  if (!raw) return { ...DEFAULTS };
  const bool = (key: keyof ActivityTypeConfig, fallback: boolean): boolean =>
    typeof raw[key] === 'boolean' ? (raw[key] as boolean) : fallback;
  const mode = raw.defaultAssignmentMode;
  const kind = raw.defaultOfferingKind;
  const months = raw.defaultRecurrenceMonths;
  return {
    requiresAssessment: bool('requiresAssessment', DEFAULTS.requiresAssessment),
    requiresSurvey: bool('requiresSurvey', DEFAULTS.requiresSurvey),
    requiresEfficacy: bool('requiresEfficacy', DEFAULTS.requiresEfficacy),
    issuesCertificate: bool('issuesCertificate', DEFAULTS.issuesCertificate),
    requiresBeforeHire: bool('requiresBeforeHire', DEFAULTS.requiresBeforeHire),
    defaultAssignmentMode:
      mode === 'ON_HIRE' || mode === 'BY_JOB_TITLE' || mode === 'MANUAL' ? mode : DEFAULTS.defaultAssignmentMode,
    defaultOfferingKind:
      kind === 'EVENT' || kind === 'PERMANENT' || kind === 'HYBRID' ? kind : DEFAULTS.defaultOfferingKind,
    defaultRecurrenceMonths: typeof months === 'number' && months > 0 ? months : DEFAULTS.defaultRecurrenceMonths,
    defaultAnnualDate: typeof raw.defaultAnnualDate === 'string' ? raw.defaultAnnualDate : DEFAULTS.defaultAnnualDate,
    defaultRecurrenceAnchor:
      raw.defaultRecurrenceAnchor === 'HIRE' || raw.defaultRecurrenceAnchor === 'INDUCTION'
        ? raw.defaultRecurrenceAnchor
        : 'COMPLETED',
    participatesInPlan: bool('participatesInPlan', DEFAULTS.participatesInPlan),
    isMicro: bool('isMicro', DEFAULTS.isMicro),
    permiteCitacion: bool('permiteCitacion', DEFAULTS.permiteCitacion),
    permiteInscripcionAbierta: bool('permiteInscripcionAbierta', DEFAULTS.permiteInscripcionAbierta),
    permiteVoluntaria: bool('permiteVoluntaria', DEFAULTS.permiteVoluntaria),
    defaultTrigger: raw.defaultTrigger === 'ON_HIRE' || raw.defaultTrigger === 'ON_JOIN' ? raw.defaultTrigger : null,
    defaultDueDays: typeof raw.defaultDueDays === 'number' && raw.defaultDueDays > 0 ? raw.defaultDueDays : null,
  };
}

/**
 * CON QUE EMPIEZA «SE LE EXIGE» EN QUIENES (2026-12-14): lo que diga el tipo y, si no dice nada, lo
 * de siempre. Una sola funcion para todo lo que lo pregunta, para que no discrepen.
 */
export function exigenciaInicial(config: ActivityTypeConfig): { trigger: 'ON_HIRE' | 'ON_JOIN'; dias: number } {
  const trigger = config.defaultTrigger ?? (config.requiresBeforeHire ? 'ON_HIRE' : 'ON_JOIN');
  return { trigger, dias: config.defaultDueDays ?? (trigger === 'ON_HIRE' ? PLAZO_INDUCCION_DE_INGRESO : 30) };
}

/**
 * QUIEN decide a quien se le exige. Es la pregunta que el cliente planteo en estos terminos:
 *
 *   TODOS      la induccion general y la reinduccion: no hay nada que decidir, y dejar que
 *              alguien lo marque a mano solo abre la puerta a que falte gente.
 *   POR_CARGO  la induccion especifica: lo dice la matriz de competencia del cargo.
 *   EL_ANALISTA  el plan, la extraordinaria y la pildora: ahi si es una decision suya, y por eso
 *              es obligatorio marcarlo.
 */
export type QuienDecide = 'TODOS' | 'POR_CARGO' | 'EL_ANALISTA';

export function quienDecide(config: ActivityTypeConfig): QuienDecide {
  if (config.defaultAssignmentMode === 'ON_HIRE') return 'TODOS';
  if (config.defaultAssignmentMode === 'BY_JOB_TITLE') return 'POR_CARGO';
  return 'EL_ANALISTA';
}

/** Una jornada con fecha pide instructor, lugar, horario y cupo; lo permanente no pide nada de eso. */
export function esJornada(config: ActivityTypeConfig): boolean {
  return config.defaultOfferingKind !== 'PERMANENT';
}

/**
 * Lo que le pasa a una formacion de este tipo, en frases cortas, para ensenarlo al ELEGIR el tipo.
 *
 * Se enseña antes de crear nada porque el tipo cambia el resto del formulario: si no se dice, la
 * primera señal de que "induccion general" obliga a toda la empresa llega cuando ya obligo a toda
 * la empresa.
 */
export function consecuenciasDelTipo(config: ActivityTypeConfig): string[] {
  const frases: string[] = [];

  const quien = quienDecide(config);
  // La de INGRESO no alcanza a la gente que ya esta (2026-09-30): decir «toda la empresa» a secas
  // hacia esperar mil obligaciones al publicar, y no nacia ninguna.
  if (quien === 'TODOS') {
    frases.push(
      config.requiresBeforeHire
        ? 'Se exige sola a quien ingrese. A quien ya está se le puede dar desde Quiénes.'
        : 'Se le exige a toda la empresa, sin marcar a nadie.',
    );
  }
  if (quien === 'POR_CARGO') frases.push('Se le exige a los cargos que la tengan en su matriz.');
  if (quien === 'EL_ANALISTA') frases.push('Tu decides a quien se le exige, en la pestana Quienes.');

  if (config.defaultRecurrenceMonths) {
    frases.push(
      config.defaultRecurrenceMonths === 12
        ? 'Se repite cada año.'
        : `Se repite cada ${config.defaultRecurrenceMonths} meses.`,
    );
  }
  if (config.requiresBeforeHire) frases.push('Debe hacerse antes de empezar a trabajar.');

  frases.push(
    esJornada(config)
      ? 'Se dicta en jornadas con fecha, lugar e instructor.'
      : 'Queda disponible para hacerla cuando se pueda.',
  );

  if (config.participatesInPlan) frases.push('Cuenta para los indicadores del plan anual.');
  frases.push(config.issuesCertificate ? 'Emite constancia al cumplirla.' : 'No emite constancia.');

  return frases;
}

/**
 * LO QUE EL TIPO PIDE Y ESTA VERSION NO TRAE.
 *
 * Misma regla que el servidor (`api/src/activities/type-requirements.ts`), y por eso las frases
 * son las mismas: si la pantalla dijera una cosa y el registro de auditoria otra, la que se cree
 * seria la equivocada. Se duplica el CALCULO —son diez lineas— y no la DECISION: el servidor es
 * quien la deja escrita al publicar.
 *
 * `requiresAssessment` y `requiresSurvey` se sembraron en el Sprint 1 y no los leia nadie: una
 * "Capacitacion del plan" se publicaba con un video y ninguna pantalla lo mencionaba.
 *
 * ─── SI IMPIDE PUBLICAR, Y AQUI SE DECIA LO CONTRARIO (2026-09-22) ───
 *
 * Esto arrastraba la Decision #74 —«avisa, no bloquea»— de cuando el tenant no podia editar la
 * configuracion del tipo desde la interfaz. Ya puede, y el servidor **rechaza** la publicacion
 * (`TYPE_REQUIREMENTS_MISSING`). El resultado que vio el cliente: el panel decia *"Se puede
 * publicar, pero..."*, pulsaba, y le salia un error. Un aviso que se equivoca sobre si algo va a
 * funcionar es peor que no estar.
 *
 * Y la frase de la encuesta se habia quedado vieja dos veces: decia «agregala antes de publicar»
 * —cosa que ya no se hace aqui, la engancha el tipo sola (Decision #116)— y **no miraba
 * `surveyTemplateId`**, asi que salia tambien cuando el tipo SI tenia una elegida y no habia nada
 * que arreglar. Ahora dice donde se arregla de verdad: Configuracion > Tipos de formacion.
 */
export function loQueExigeElTipo(
  raw: Record<string, unknown> | null | undefined,
  contenidos: Array<{ type: string }>,
): string[] {
  const config = readTypeConfig(raw);
  const tipos = new Set(contenidos.map((c) => c.type));
  const faltan: string[] = [];
  // Se lee del crudo: `readTypeConfig` normaliza los ajustes de comportamiento, y este es un
  // puntero a otra fila. Lo unico que importa aqui es si hay alguna elegida o no.
  const encuestaDelTipo = typeof raw?.surveyTemplateId === 'string' && raw.surveyTemplateId.length > 0;

  if (config.requiresAssessment && !tipos.has('ASSESSMENT')) {
    faltan.push(
      'Este tipo de formación se evalúa: agrega una evaluación antes de publicar. Sin nota no hay nada que enseñarle a un auditor.',
    );
  }
  if (config.requiresSurvey && !tipos.has('SURVEY') && !encuestaDelTipo) {
    faltan.push(
      'Este tipo de formación pide encuesta de satisfacción y su tipo no tiene ninguna elegida. No se agrega aquí: ' +
        'entra a Configuración → Tipos de formación, elige la encuesta de este tipo, y se enganchará sola al final ' +
        'de todas las formaciones que lo usen.',
    );
  }

  return faltan;
}
