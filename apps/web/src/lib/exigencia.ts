import { PLAZO_INDUCCION_DE_INGRESO } from '@neo-pulse/shared';
import type { ActivityTypeConfig } from './activity-type';

/**
 * COMO SE EXIGIRA AL PUBLICAR, en los tipos que se exigen solos (Decision #199).
 *
 * Un solo sitio para las dos preguntas que se hacen antes de publicar —que pone el tipo y como se
 * dice en una linea—, porque las leen dos pantallas (Quienes y el cajon de publicar) y tienen que
 * decir lo mismo que hace el servidor (`versioning.aplicarExigenciaAutomatica`).
 */
export type Exigencia = {
  trigger: 'ON_HIRE' | 'ON_JOIN';
  dueDaysAfterTrigger: number;
  everyMonths: number | null;
  fixedDate: string | null;
  recurrenceAnchor?: 'COMPLETED' | 'HIRE' | 'INDUCTION';
  alcance: 'NUEVOS' | 'TODOS';
};

/** Lo que aplica el servidor al publicar si la formacion no tiene ajuste propio. */
export function exigenciaDelTipo(config: ActivityTypeConfig): Exigencia {
  const ingreso = config.requiresBeforeHire === true;
  return {
    trigger: ingreso ? 'ON_HIRE' : 'ON_JOIN',
    dueDaysAfterTrigger: ingreso
      ? Math.max(1, config.defaultDueDays ?? PLAZO_INDUCCION_DE_INGRESO)
      : (config.defaultDueDays ?? 30),
    everyMonths: config.defaultAnnualDate ? null : (config.defaultRecurrenceMonths ?? null),
    fixedDate: config.defaultAnnualDate ?? null,
    recurrenceAnchor: config.defaultRecurrenceAnchor ?? 'COMPLETED',
    alcance: ingreso ? 'NUEVOS' : 'TODOS',
  };
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «Solo a quien ingrese desde entonces · vence a los 8 días de su ingreso», en una linea. */
export function resumenDeLaExigencia(e: Exigencia): string {
  const porAniversario = e.everyMonths !== null && (e.recurrenceAnchor === 'HIRE' || e.recurrenceAnchor === 'INDUCTION');
  if (porAniversario) {
    const desde = e.recurrenceAnchor === 'INDUCTION' ? 'su inducción de ingreso' : 'su ingreso';
    return e.everyMonths === 12
      ? `A toda la plantilla · vuelve cada año desde ${desde}`
      : `A toda la plantilla · vuelve cada ${e.everyMonths} meses desde ${desde}`;
  }
  const quien = e.alcance === 'NUEVOS' ? 'Solo a quien ingrese desde entonces' : 'A todos, también a quienes ya están';
  let cuando: string;
  if (e.fixedDate) {
    const [mes, dia] = e.fixedDate.split('-').map(Number);
    cuando = `vence cada año antes del ${dia} de ${MESES[(mes ?? 1) - 1]}`;
  } else {
    cuando =
      e.trigger === 'ON_HIRE'
        ? `vence a los ${e.dueDaysAfterTrigger} días de su ingreso`
        : `vence a los ${e.dueDaysAfterTrigger} días`;
    if (e.everyMonths) cuando += e.everyMonths === 12 ? ' · se repite cada año' : ` · se repite cada ${e.everyMonths} meses`;
  }
  const antiguos = e.alcance === 'TODOS' && e.trigger === 'ON_HIRE' && !e.fixedDate ? ' (a quien ya está, 30 días)' : '';
  return `${quien} · ${cuando}${antiguos}`;
}
