import { familiaDeFormacion } from '@neo-pulse/shared';

/**
 * LA FAMILIA DE CADA TIPO (Decision #208), con la configuracion de los siete tipos de TRANSPRENSA.
 * Se deduce de la configuracion y no del nombre: si una empresa cambia su reinduccion a «cada 12
 * meses desde que la cumplio», pasa a medirse por vigencia sin tocar codigo.
 */
describe('familiaDeFormacion', () => {
  it('induccion general, especifica y extraordinaria: cumplimiento por persona', () => {
    expect(familiaDeFormacion({ defaultRecurrenceMonths: null })).toBe('CUMPLIMIENTO');
    expect(familiaDeFormacion({ defaultRecurrenceMonths: null, defaultRecurrenceAnchor: 'COMPLETED' })).toBe('CUMPLIMIENTO');
    expect(familiaDeFormacion(null)).toBe('CUMPLIMIENTO');
  });

  it('reinduccion por aniversario de ingreso o por fecha fija: campaña', () => {
    expect(familiaDeFormacion({ defaultRecurrenceMonths: 12, defaultRecurrenceAnchor: 'HIRE' })).toBe('CAMPANA');
    expect(familiaDeFormacion({ defaultRecurrenceMonths: 12, defaultRecurrenceAnchor: 'INDUCTION' })).toBe('CAMPANA');
    expect(familiaDeFormacion({ defaultAnnualDate: '03-31' })).toBe('CAMPANA');
  });

  it('recertificacion: vuelve desde que se cumplio, se mira por vigencia', () => {
    expect(familiaDeFormacion({ defaultRecurrenceMonths: 12, defaultRecurrenceAnchor: 'COMPLETED' })).toBe('VIGENCIA');
  });

  it('capacitacion del plan: plan, aunque tenga repeticion configurada', () => {
    expect(familiaDeFormacion({ participatesInPlan: true, defaultRecurrenceMonths: 12 })).toBe('PLAN');
  });

  it('pildora: habito', () => {
    expect(familiaDeFormacion({ isMicro: true })).toBe('HABITO');
  });
});
