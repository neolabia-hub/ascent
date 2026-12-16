import type { OfferingKind } from '@/lib/delivery-api';
import { formatCalendarDate } from '@/lib/format';

/**
 * COMO SE HACE UNA CONVOCATORIA, CON UN SOLO VOCABULARIO (2026-12-14).
 *
 * Habia tres: el formulario decia «Disponible siempre / Sesión con fecha / Sesión + disponible», la
 * pestaña Programacion «Disponible: la hace cuando pueda / Sesion con fecha / Sesion + disponible» y
 * la lista de Convocatorias «Disponible… / Sesión programada / Mixta». Los administradores no sabian
 * la diferencia, y la tercera opcion se uso con una ventana de un solo dia creyendo que «disponible»
 * era el dia de la sesion: en produccion dejo a 52 personas sin poder entrar.
 *
 * Aqui viven el nombre corto (listas) y la explicacion (el formulario). Nadie mas los escribe.
 * Nunca «autoservicio» a secas: suena a opcional, y la obligacion sigue existiendo y venciendo.
 */
export const NOMBRE_DE_LA_FORMA: Record<OfferingKind, string> = {
  PERMANENT: 'Disponible: sin sesión',
  EVENT: 'Jornada con fecha: citación',
  HYBRID: 'Jornada con fecha: inscripción abierta',
};

/*
  LA DIFERENCIA DE FONDO ES SI HAY SESION (2026-12-14, pedido del cliente). «Cada quien cuando pueda»
  se confundia con «varias jornadas donde cada uno elige». Una no tiene dia ni lugar: se hace en la
  plataforma. La otra si: es una sesion, y lo unico que cambia es quien inscribe a la gente. Las
  tarjetas de «Como se hace» son dos (con o sin sesion); quien inscribe se elige dentro de la sesion.
*/
export const AYUDA_DE_LA_FORMA: Record<'EVENT' | 'PERMANENT', { titulo: string; cuando: string; pide: string }> = {
  EVENT: {
    titulo: 'Jornada con fecha',
    cuando: 'Hay una o varias jornadas con día, hora y lugar (o en vivo). Se cita a la gente, o cada uno se apunta (inscripción abierta).',
    pide: 'Fecha, lugar, quién la dicta, horas y cupo.',
  },
  PERMANENT: {
    titulo: 'Disponible: sin sesión',
    cuando: 'No hay día ni lugar: cada persona la hace en la plataforma cuando pueda, antes de su vencimiento. Inducciones y píldoras.',
    pide: 'Solo, si se quiere, desde y hasta cuándo está abierta.',
  },
};

/**
 * CUANDO ES UNA CONVOCATORIA, en una linea (2026-12-16, pedido del cliente). La «sin sesion» decia
 * «Permanente» y no ensenaba su periodo: «abierta siempre» o «del 1 oct. al 31 oct.». La jornada
 * con fecha, su dia y sus horas.
 */
export function cuandoEsLaConvocatoria(o: {
  kind: OfferingKind;
  scheduledDate: string | null;
  startTime?: string | null;
  endTime?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
}): string {
  if (o.kind === 'PERMANENT' || !o.scheduledDate) {
    const desde = o.windowStart ? formatCalendarDate(o.windowStart) : null;
    const hasta = o.windowEnd ? formatCalendarDate(o.windowEnd) : null;
    if (desde && hasta) return `Sin sesión · del ${desde} al ${hasta}`;
    if (desde) return `Sin sesión · desde el ${desde}`;
    if (hasta) return `Sin sesión · hasta el ${hasta}`;
    return 'Sin sesión · abierta siempre';
  }
  const horas = o.startTime ? ` · ${o.startTime}${o.endTime ? ` a ${o.endTime}` : ''}` : '';
  return `${formatCalendarDate(o.scheduledDate)}${horas}`;
}
