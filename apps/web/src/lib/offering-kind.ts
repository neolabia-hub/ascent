import type { OfferingKind } from '@/lib/delivery-api';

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
  PERMANENT: 'Cada quien cuando pueda',
  EVENT: 'Jornada con fecha',
  HYBRID: 'Jornada con fecha y abierta',
};

export const AYUDA_DE_LA_FORMA: Record<OfferingKind, { cuando: string; pide: string }> = {
  PERMANENT: {
    cuando: 'Nadie cita a nadie: cada persona la hace desde sus pendientes cuando pueda. Para inducciones virtuales y píldoras.',
    pide: 'Solo, si se quiere, desde y hasta cuándo está abierta.',
  },
  EVENT: {
    cuando: 'Se cita a la gente a un día, hora y lugar, y se toma lista. Para capacitaciones presenciales o en vivo.',
    pide: 'Fecha, lugar, quién la imparte, horas y cupo.',
  },
  HYBRID: {
    cuando: 'Una jornada con fecha que además queda abierta en la plataforma para quien no fue citado.',
    pide: 'Lo de la jornada y hasta cuándo queda abierta. No la cierres el mismo día de la jornada.',
  },
};
