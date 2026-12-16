import { ingresoAntesDelCorte } from './due-date.js';

/**
 * A QUIEN ALCANZA UNA REGLA (2026-12-14, pedido del cliente). Era un efecto lateral del
 * disparador: pasar a «desde ahora» quitaba el corte de «solo nuevos», y volver a «al ingresar»
 * no lo devolvia, asi que una induccion quedaba exigida a toda la empresa diciendo «al ingresar».
 * Ahora se elige aparte y en los dos sentidos:
 *
 *   NUEVOS  solo a quien ingresa (o entra al grupo) desde el corte; los antiguos no.
 *   TODOS   a toda la gente del grupo, tambien a quien ya estaba.
 */
export type Alcance = 'NUEVOS' | 'TODOS';

/**
 * ¿Esta persona queda FUERA del corte? Con una regla de ingreso manda su fecha de ingreso a la
 * empresa (sin ella no se le puede dejar fuera: no se sabe si es antigua); con las demas, cuando
 * entro al grupo. Es el mismo criterio con el que el motor decide a quien le nace.
 */
export function quedaFueraDelCorte(input: {
  trigger: string;
  corte: Date;
  hiredAt: Date | null;
  joinedAt: Date | null;
}): boolean {
  if (input.trigger === 'ON_HIRE') return ingresoAntesDelCorte(input.hiredAt, input.corte);
  return input.joinedAt !== null && input.joinedAt.getTime() < input.corte.getTime();
}
