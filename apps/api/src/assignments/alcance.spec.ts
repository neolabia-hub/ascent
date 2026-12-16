import { quedaFueraDelCorte } from './alcance';

describe('quedaFueraDelCorte', () => {
  const corte = new Date('2026-10-01T15:00:00Z');

  it('regla de ingreso: quien ingreso antes del corte queda fuera', () => {
    expect(quedaFueraDelCorte({ trigger: 'ON_HIRE', corte, hiredAt: new Date('2019-03-01T00:00:00Z'), joinedAt: null })).toBe(true);
  });

  it('regla de ingreso: quien ingreso despues del corte entra, aunque lo cargaran antes', () => {
    expect(
      quedaFueraDelCorte({ trigger: 'ON_HIRE', corte, hiredAt: new Date('2026-11-03T00:00:00Z'), joinedAt: new Date('2026-09-01T00:00:00Z') }),
    ).toBe(false);
  });

  it('regla de ingreso sin fecha de ingreso: no se deja fuera (no se sabe si es antigua)', () => {
    expect(quedaFueraDelCorte({ trigger: 'ON_HIRE', corte, hiredAt: null, joinedAt: new Date('2020-01-01T00:00:00Z') })).toBe(false);
  });

  it('regla de grupo: quien estaba en el grupo antes del corte queda fuera', () => {
    expect(quedaFueraDelCorte({ trigger: 'ON_JOIN', corte, hiredAt: null, joinedAt: new Date('2026-09-30T00:00:00Z') })).toBe(true);
  });

  it('regla de grupo: quien entro al grupo despues del corte entra', () => {
    expect(quedaFueraDelCorte({ trigger: 'ON_JOIN', corte, hiredAt: null, joinedAt: new Date('2026-10-02T00:00:00Z') })).toBe(false);
  });
});
