import { clasificarParaConvocar, type InscripcionPrevia } from './quien-falta.js';

const HOY = '2026-12-14';
const ESTA = 'jornada-nueva';

function ins(parcial: Partial<InscripcionPrevia> & { offeringId: string }): InscripcionPrevia {
  return {
    status: 'ENROLLED',
    offeringStatus: 'PUBLISHED',
    offeringKind: 'EVENT',
    fecha: '2026-12-20',
    exigeAsistencia: true,
    asistencia: null,
    enrolledAt: new Date('2026-12-01T12:00:00Z'),
    ...parcial,
  };
}

describe('clasificarParaConvocar', () => {
  it('nunca citada y la debe: SIN_CITAR', () => {
    expect(clasificarParaConvocar(ESTA, true, [], HOY)).toEqual({ grupo: 'SIN_CITAR' });
  });

  it('ya inscrita aqui: AQUI, la deba o no', () => {
    expect(clasificarParaConvocar(ESTA, true, [ins({ offeringId: ESTA })], HOY).grupo).toBe('AQUI');
  });

  it('no la debe (cumplida o eximida): NADA', () => {
    expect(clasificarParaConvocar(ESTA, false, [ins({ offeringId: 'a', status: 'COMPLETED' })], HOY).grupo).toBe('NADA');
  });

  it('citada a otra jornada que todavia va a pasar: EN_OTRA, no se le ofrece', () => {
    expect(clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a' })], HOY)).toEqual({ grupo: 'EN_OTRA', jornadaId: 'a' });
  });

  it('EL CASO QUE SE PERDIA: citada, la jornada se cerro, quedo ausente y la debe', () => {
    const r = clasificarParaConvocar(
      ESTA,
      true,
      [ins({ offeringId: 'a', offeringStatus: 'COMPLETED', fecha: '2026-12-04', asistencia: 'ABSENT' })],
      HOY,
    );
    expect(r).toEqual({ grupo: 'NO_LA_CUMPLIO', jornadaId: 'a', motivo: 'AUSENTE' });
  });

  it('justifico: tambien la sigue debiendo, con su motivo propio', () => {
    const r = clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', offeringStatus: 'COMPLETED', asistencia: 'JUSTIFIED' })], HOY);
    expect(r.motivo).toBe('JUSTIFICADA');
  });

  it('la jornada ya paso y nadie la cerro ni marco: SIN_MARCAR, no «citada en otra» para siempre', () => {
    const r = clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', fecha: '2026-12-04' })], HOY);
    expect(r).toEqual({ grupo: 'NO_LA_CUMPLIO', jornadaId: 'a', motivo: 'SIN_MARCAR' });
  });

  it('la jornada paso pero la persona esta haciendo el contenido: sigue EN_OTRA', () => {
    const r = clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', fecha: '2026-12-04', status: 'IN_PROGRESS' })], HOY);
    expect(r.grupo).toBe('EN_OTRA');
  });

  it('asistio, la jornada sigue abierta y le falta el examen: sigue EN_OTRA', () => {
    const r = clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', fecha: '2026-12-04', asistencia: 'PRESENT' })], HOY);
    expect(r.grupo).toBe('EN_OTRA');
  });

  it('asistio pero la jornada se cerro y la sigue debiendo: ASISTIO_SIN_TERMINAR', () => {
    const r = clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', offeringStatus: 'COMPLETED', asistencia: 'PRESENT' })], HOY);
    expect(r.motivo).toBe('ASISTIO_SIN_TERMINAR');
  });

  it('reprobo: REPROBO', () => {
    expect(clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', status: 'FAILED' })], HOY).motivo).toBe('REPROBO');
  });

  it('le cancelaron la jornada: vuelve a faltar (#217), no fue una oportunidad', () => {
    expect(clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', offeringStatus: 'CANCELLED' })], HOY).grupo).toBe('SIN_CITAR');
  });

  it('cancelada pero antes falto a otra: cuenta lo de antes (AUSENTE)', () => {
    const r = clasificarParaConvocar(ESTA, true, [
      ins({ offeringId: 'a', offeringStatus: 'COMPLETED', asistencia: 'ABSENT', enrolledAt: new Date('2026-01-01') }),
      ins({ offeringId: 'b', offeringStatus: 'CANCELLED', enrolledAt: new Date('2026-02-01') }),
    ], HOY);
    expect(r.motivo).toBe('AUSENTE');
  });

  it('movida de una jornada a otra que va a pasar: cuenta la nueva (EN_OTRA)', () => {
    const r = clasificarParaConvocar(
      ESTA,
      true,
      [
        ins({ offeringId: 'a', status: 'WITHDRAWN', offeringStatus: 'COMPLETED', enrolledAt: new Date('2026-11-01') }),
        ins({ offeringId: 'b', enrolledAt: new Date('2026-12-10') }),
      ],
      HOY,
    );
    expect(r).toEqual({ grupo: 'EN_OTRA', jornadaId: 'b' });
  });

  it('una ronda anterior cumplida cierra la historia: la ronda nueva es SIN_CITAR aunque antes faltara', () => {
    const r = clasificarParaConvocar(
      ESTA,
      true,
      [
        ins({ offeringId: 'a', offeringStatus: 'COMPLETED', asistencia: 'ABSENT', enrolledAt: new Date('2025-01-10') }),
        ins({ offeringId: 'b', status: 'COMPLETED', offeringStatus: 'COMPLETED', enrolledAt: new Date('2025-03-10') }),
      ],
      HOY,
    );
    expect(r.grupo).toBe('SIN_CITAR');
  });

  it('jornada que se cumple con el CONTENIDO: que pase su fecha no la deja fuera mientras siga abierta', () => {
    const r = clasificarParaConvocar(
      ESTA,
      true,
      [ins({ offeringId: 'a', fecha: '2026-12-04', exigeAsistencia: false })],
      HOY,
    );
    expect(r.grupo).toBe('EN_OTRA');
  });

  it('jornada de contenido ya CERRADA: entonces si se perdio', () => {
    const r = clasificarParaConvocar(
      ESTA,
      true,
      [ins({ offeringId: 'a', offeringStatus: 'COMPLETED', fecha: '2026-12-04', exigeAsistencia: false })],
      HOY,
    );
    expect(r.grupo).toBe('NO_LA_CUMPLIO');
  });

  it('en una permanente no hay fecha que pase: sigue EN_OTRA', () => {
    const r = clasificarParaConvocar(ESTA, true, [ins({ offeringId: 'a', offeringKind: 'PERMANENT', fecha: null })], HOY);
    expect(r.grupo).toBe('EN_OTRA');
  });
});
