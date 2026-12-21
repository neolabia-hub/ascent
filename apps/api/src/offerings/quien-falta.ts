/**
 * QUIEN FALTA POR CONVOCAR, Y POR QUE (2026-12-14).
 *
 * Antes se restaba a cualquiera que hubiera tenido ALGUNA inscripcion de la formacion, en cualquier
 * estado. Asi, quien fue citado a una jornada, no asistio y quedo vencido desaparecia de «Faltan por
 * convocar» en la jornada siguiente —medido en dev: obligacion VENCIDA y «faltan 0»—, y el boton de
 * convocar a todos tampoco lo citaba. Desaparecia justo la gente que mas importa.
 *
 * Ahora cada persona de la tajada cae en UNO de estos grupos, y la pantalla los enseña separados:
 *
 *   AQUI           ya esta inscrita en esta jornada.
 *   EN_OTRA        esta citada en otra jornada que todavia va a pasar: no se le ofrece aqui, porque
 *                  citarla la sacaria de la otra.
 *   NO_LA_CUMPLIO  la sigue debiendo y ya tuvo su oportunidad: no asistio, justifico, la jornada se
 *                  cerro sin marcarla, reprobo, o se la cancelaron. Citarla otra vez es una DECISION,
 *                  por eso va aparte y con su propio boton.
 *   SIN_CITAR      la debe y nunca se le cito (o lo que hizo fue de una ronda anterior ya cumplida).
 *   NADA           no la debe: la cumplio, o la eximieron.
 *
 * Logica pura, sin base: la decision cambia segun estados de tres tablas y tiene que poder probarse
 * caso por caso (`quien-falta.spec.ts`).
 */

export type GrupoParaConvocar = 'AQUI' | 'EN_OTRA' | 'NO_LA_CUMPLIO' | 'SIN_CITAR' | 'NADA';

export type MotivoNoLaCumplio = 'AUSENTE' | 'JUSTIFICADA' | 'SIN_MARCAR' | 'ASISTIO_SIN_TERMINAR' | 'REPROBO' | 'CANCELADA';

export interface InscripcionPrevia {
  offeringId: string;
  /** Estado de la inscripcion: ENROLLED, IN_PROGRESS, COMPLETED, PASSED, FAILED, WITHDRAWN, EXPIRED. */
  status: string;
  /** Estado de la convocatoria: DRAFT, PUBLISHED, IN_PROGRESS, COMPLETED, CANCELLED. */
  offeringStatus: string;
  offeringKind: string;
  /** AAAA-MM-DD de la jornada, o null si no tiene fecha. */
  fecha: string | null;
  /**
   * Si para cumplirla hay que ESTAR el dia de la jornada (lista de asistencia, sola o con el
   * contenido). En una jornada que se cumple con el contenido, la fecha es logistica: que pase no
   * deja a nadie fuera mientras la convocatoria siga abierta. Sale de `queSeExige`.
   */
  exigeAsistencia: boolean;
  /** Lo que dice la lista de asistencia de esa jornada para esta persona. */
  asistencia: 'PRESENT' | 'ABSENT' | 'JUSTIFIED' | null;
  enrolledAt: Date;
}

export interface Clasificacion {
  grupo: GrupoParaConvocar;
  /** Solo en NO_LA_CUMPLIO y EN_OTRA: la jornada que lo explica. */
  jornadaId?: string;
  motivo?: MotivoNoLaCumplio;
}

const VIVA = new Set(['ENROLLED', 'IN_PROGRESS']);
const ABIERTA = new Set(['PUBLISHED', 'IN_PROGRESS']);

/**
 * @param debe  si tiene la formacion abierta (pendiente, en curso o vencida).
 * @param hoy   AAAA-MM-DD en hora de Colombia.
 */
export function clasificarParaConvocar(
  estaJornada: string,
  debe: boolean,
  inscripciones: InscripcionPrevia[],
  hoy: string,
): Clasificacion {
  if (inscripciones.some((i) => i.offeringId === estaJornada && VIVA.has(i.status))) return { grupo: 'AQUI' };
  if (!debe) return { grupo: 'NADA' };

  // La mas reciente primero: lo que explica su situacion es lo ultimo que le paso.
  const ordenadas = [...inscripciones]
    .filter((i) => i.offeringId !== estaJornada || !VIVA.has(i.status))
    .sort((a, b) => b.enrolledAt.getTime() - a.enrolledAt.getTime());

  for (const i of ordenadas) {
    // Una ronda ya CUMPLIDA cierra la historia: lo anterior a ella es de rondas pasadas, y lo que
    // debe hoy es una ronda nueva que nadie le ha citado.
    if (i.status === 'COMPLETED' || i.status === 'PASSED') break;
    const motivo = motivoSiNoLaCumplio(i, hoy);
    /*
      UNA JORNADA CANCELADA NO FUE UNA OPORTUNIDAD (2026-12-20, #217). No se dicto: la persona no
      tuvo donde cumplir, asi que vuelve a «Faltan por convocar» y «Convocar a los que faltan» la
      cita en la jornada nueva. Lo que le paso antes de esa jornada sigue contando.
    */
    if (motivo === 'CANCELADA') continue;
    if (motivo === null) {
      if (VIVA.has(i.status) && ABIERTA.has(i.offeringStatus)) return { grupo: 'EN_OTRA', jornadaId: i.offeringId };
      continue;
    }
    return { grupo: 'NO_LA_CUMPLIO', jornadaId: i.offeringId, motivo };
  }
  return { grupo: 'SIN_CITAR' };
}

/**
 * Si ESTA inscripcion fue una oportunidad que no la cumplio, por que. `null` si no lo fue: sigue
 * viva en una jornada por venir, o es de una ronda anterior ya terminada, o se retiro al moverla.
 */
export function motivoSiNoLaCumplio(i: InscripcionPrevia, hoy: string): MotivoNoLaCumplio | null {
  if (i.status === 'FAILED') return 'REPROBO';
  // Terminada o retirada: de una ronda anterior, o movida a otra jornada. No cuenta aqui.
  if (!VIVA.has(i.status)) return null;
  if (i.offeringStatus === 'CANCELLED') return 'CANCELADA';

  const cerrada = i.offeringStatus === 'COMPLETED';
  // Una jornada con fecha que ya paso cuenta igual que cerrada, aunque nadie la haya cerrado: si no,
  // quien no fue se quedaria «citado en otra» para siempre. Salvo quien la EMPEZO en la plataforma:
  // esa persona esta haciendo el contenido y la jornada, para ella, sigue viva.
  // Y solo si para cumplirla habia que ESTAR ese dia: una jornada virtual que se cumple con el
  // contenido sigue sirviendo aunque su fecha haya pasado, mientras siga abierta.
  const yaPaso =
    i.offeringKind === 'EVENT' && i.exigeAsistencia && i.fecha !== null && i.fecha < hoy && i.status !== 'IN_PROGRESS';
  if (!cerrada && !yaPaso) return null;
  if (i.asistencia === 'ABSENT') return 'AUSENTE';
  if (i.asistencia === 'JUSTIFIED') return 'JUSTIFICADA';
  // Asistio y aun la debe: le falta algo mas (el examen). Mientras la jornada siga abierta sigue en
  // proceso; cerrada, ya no hay donde terminarla.
  if (i.asistencia === 'PRESENT') return cerrada ? 'ASISTIO_SIN_TERMINAR' : null;
  return 'SIN_MARCAR';
}
