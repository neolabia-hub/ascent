/** Formatos de presentacion en es-CO (skill pulse-ui, seccion 5: "25 ago 2026"). */

export const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * UNA FECHA DE CALENDARIO, no un instante (2026-12-14): columnas `@db.Date` como la fecha de una
 * jornada o la de ingreso. Llegan como medianoche UTC, y `formatDate` las pasaba a hora de Colombia:
 * la jornada del 24 se leia «23 dic». Se formatea en UTC, que es leer el dia tal cual se guardo.
 */
export function formatCalendarDate(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatNumber(value: number): string {
  return value.toLocaleString('es-CO');
}

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? String(month);
}

/**
 * Fecha limite dicha como se la diria un jefe a su gente: en dias, no en calendario.
 *
 * Se compara por DIA CIVIL y no por instante: una fecha de hoy a las 5 p. m. es "vence hoy",
 * no "vence en 0 dias", y una de ayer es "vencio hace 1 dia" aunque falten horas para las 24.
 */
export function describeDueDate(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return 'Sin fecha límite';

  const startOfDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const due = new Date(value);
  const days = Math.round((startOfDay(due) - startOfDay(now)) / (24 * 60 * 60 * 1000));

  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  if (days > 1) return `Vence en ${days} días`;
  if (days === -1) return 'Venció ayer';
  return `Venció hace ${Math.abs(days)} días`;
}

/** Dias respecto al disparador, dicho como lo diria una persona. */
export function describeDueOffset(days: number | null | undefined): string {
  if (days === null || days === undefined || days === 0) return 'el mismo día';
  if (days < 0) return `${Math.abs(days)} ${Math.abs(days) === 1 ? 'día' : 'días'} antes`;
  return `${days} ${days === 1 ? 'día' : 'días'} después`;
}
