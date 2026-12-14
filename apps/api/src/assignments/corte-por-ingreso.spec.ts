import { formatCalendarDate, ingresoAntesDelCorte, toBogotaDate, vencimientoAlConvocar, ventanaAbierta } from './due-date.js';

/** `hired_at` llega como medianoche UTC (columna de solo fecha). */
const fecha = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('ingresoAntesDelCorte', () => {
  // Corte: 1 de octubre de 2026 a las 9 de la mañana en Bogota.
  const corte = new Date('2026-10-01T14:00:00.000Z');

  it('quien ingreso años antes del corte no esta ingresando, aunque se cargue hoy', () => {
    expect(ingresoAntesDelCorte(fecha('2019-03-04'), corte)).toBe(true);
  });

  it('el dia anterior al corte queda fuera', () => {
    expect(ingresoAntesDelCorte(fecha('2026-09-30'), corte)).toBe(true);
  });

  it('el mismo dia del corte cuenta como nuevo', () => {
    expect(ingresoAntesDelCorte(fecha('2026-10-01'), corte)).toBe(false);
  });

  it('quien ingresa despues del corte, o en el futuro, la debe', () => {
    expect(ingresoAntesDelCorte(fecha('2026-11-15'), corte)).toBe(false);
    expect(ingresoAntesDelCorte(fecha('2027-01-10'), corte)).toBe(false);
  });

  it('sin fecha de ingreso, en la duda se exige', () => {
    expect(ingresoAntesDelCorte(null, corte)).toBe(false);
  });

  it('el corte se lee en hora de Colombia: las 8 p. m. del 30 son todavia el 30', () => {
    // 2026-10-01T01:00Z = 30 de septiembre a las 8 p. m. en Bogota.
    const corteNocturno = new Date('2026-10-01T01:00:00.000Z');
    expect(ingresoAntesDelCorte(fecha('2026-09-30'), corteNocturno)).toBe(false);
    expect(ingresoAntesDelCorte(fecha('2026-09-29'), corteNocturno)).toBe(true);
  });
});

describe('vencimientoAlConvocar', () => {
  const hoy = new Date('2026-12-14T15:00:00.000Z');
  const civil = (date: Date | null) => (date ? formatCalendarDate(toBogotaDate(date)) : null);

  it('vence el dia de la jornada, al final del dia en Colombia', () => {
    expect(civil(vencimientoAlConvocar(fecha('2027-01-20'), null, hoy))).toBe('2027-01-20');
  });

  it('sin fecha de sesion, el fin de la ventana', () => {
    expect(civil(vencimientoAlConvocar(null, fecha('2027-02-28'), hoy))).toBe('2027-02-28');
  });

  it('una jornada de hoy todavia no ha vencido', () => {
    expect(civil(vencimientoAlConvocar(fecha('2026-12-14'), null, hoy))).toBe('2026-12-14');
  });

  it('si la jornada ya paso, no nace vencida: 30 dias de gracia', () => {
    expect(civil(vencimientoAlConvocar(fecha('2026-12-01'), null, hoy))).toBe('2027-01-13');
  });

  it('sin ninguna fecha, no vence', () => {
    expect(vencimientoAlConvocar(null, null, hoy)).toBeNull();
  });
});

describe('ventanaAbierta (convocatoria de un solo dia: 2026-12-10)', () => {
  const dia = fecha('2026-12-10');
  // Instantes en UTC; Colombia es UTC-5.
  const bogota = (iso: string) => new Date(`${iso}-05:00`);

  it('abre a las 00:00 de ese dia en Colombia, no a las 7 p. m. de la vispera', () => {
    expect(ventanaAbierta(dia, dia, bogota('2026-12-09T20:00:00'))).toBe(false);
    expect(ventanaAbierta(dia, dia, bogota('2026-12-10T00:05:00'))).toBe(true);
  });

  it('sigue abierta la noche de ese dia: antes se cerraba a las 7 p. m.', () => {
    expect(ventanaAbierta(dia, dia, bogota('2026-12-10T21:30:00'))).toBe(true);
    expect(ventanaAbierta(dia, dia, bogota('2026-12-10T23:59:00'))).toBe(true);
  });

  it('se cierra al dia siguiente', () => {
    expect(ventanaAbierta(dia, dia, bogota('2026-12-11T00:01:00'))).toBe(false);
  });

  it('sin extremos, siempre abierta', () => {
    expect(ventanaAbierta(null, null, bogota('2030-01-01T12:00:00'))).toBe(true);
  });
});
