import { resolvePendingState, venceEnDosDias, type PendingStateInput } from './pending-state.js';

const AHORA = new Date('2026-09-01T12:00:00Z');
const hace = (dias: number) => new Date(AHORA.getTime() - dias * 86_400_000);
const dentroDe = (dias: number) => new Date(AHORA.getTime() + dias * 86_400_000);

function entrada(parcial: Partial<PendingStateInput> = {}): PendingStateInput {
  return { overdue: false, dueAt: null, enrollmentId: null, started: false, selfServiceOfferingId: null, ...parcial };
}

describe('resolvePendingState', () => {
  it('NO reclama un retraso a quien nunca pudo empezar', () => {
    // El fallo original: "Vencio hace 3 dias" y debajo "Todavia no esta abierta, deben
    // convocarte". Dos verdades sueltas que juntas acusan a quien no causo el retraso.
    const resultado = resolvePendingState(entrada({ overdue: true, dueAt: hace(3) }), AHORA);

    expect(resultado.state).toBe('ESPERANDO');
    expect(resultado.actionable).toBe(false);
    expect(resultado.stateLabel).toBe('Pendiente de que la abran');
  });

  it('sin retraso y sin convocatoria, dice a quien se espera', () => {
    const resultado = resolvePendingState(entrada(), AHORA);

    expect(resultado.state).toBe('ESPERANDO');
    expect(resultado.stateLabel).toBe('Esperando convocatoria');
  });

  it('si esta atrasada y SI podia entrar, lo dice con el numero de dias', () => {
    const resultado = resolvePendingState(entrada({ overdue: true, dueAt: hace(3), enrollmentId: 'e1' }), AHORA);

    expect(resultado.state).toBe('ATRASADA');
    expect(resultado.actionable).toBe(true);
    expect(resultado.stateLabel).toBe('Se paso 3 dias');
  });

  it('una convocatoria de autoservicio tambien es poder actuar', () => {
    // Sin inscripcion previa, pero con la puerta abierta: el retraso si es reclamable.
    const resultado = resolvePendingState(
      entrada({ overdue: true, dueAt: hace(3), selfServiceOfferingId: 'o1' }),
      AHORA,
    );

    expect(resultado.state).toBe('ATRASADA');
  });

  it('lo empezado manda sobre vence-pronto y sobre atrasada', () => {
    const empezadaYUrgente = resolvePendingState(
      entrada({ started: true, enrollmentId: 'e1', dueAt: dentroDe(1) }),
      AHORA,
    );
    const empezadaYAtrasada = resolvePendingState(
      entrada({ started: true, enrollmentId: 'e1', overdue: true, dueAt: hace(5) }),
      AHORA,
    );

    expect(empezadaYUrgente.state).toBe('EN_CURSO');
    expect(empezadaYAtrasada.state).toBe('EN_CURSO');
  });

  it('escala el retraso a meses cuando ya no se cuenta en dias', () => {
    const conRetraso = (dias: number) =>
      resolvePendingState(entrada({ overdue: true, enrollmentId: 'e1', dueAt: hace(dias) }), AHORA).stateLabel;

    expect(conRetraso(1)).toBe('Se paso 1 dia');
    expect(conRetraso(29)).toBe('Se paso 29 dias');
    expect(conRetraso(45)).toBe('Se paso 1 mes');
    expect(conRetraso(70)).toBe('Se paso 2 meses');
  });

  it('atrasada sin fecha no inventa un numero', () => {
    const resultado = resolvePendingState(entrada({ overdue: true, enrollmentId: 'e1', dueAt: null }), AHORA);

    expect(resultado.stateLabel).toBe('Fuera de plazo');
  });
});

describe('venceEnDosDias', () => {
  it('dos dias aprieta, tres ya no', () => {
    expect(venceEnDosDias(dentroDe(2), AHORA)).toBe(true);
    expect(venceEnDosDias(dentroDe(3), AHORA)).toBe(false);
  });

  it('lo ya pasado NO es "vence pronto"', () => {
    // Antes lo vencido y lo que esta por vencer caian en la misma fila y se leian igual.
    expect(venceEnDosDias(hace(1), AHORA)).toBe(false);
  });

  it('sin fecha no hay urgencia que calcular', () => {
    expect(venceEnDosDias(null, AHORA)).toBe(false);
  });
});

describe('la jornada que ya paso sin cumplirla', () => {
  const base = { overdue: true, dueAt: '2026-12-04T23:59:59Z', enrollmentId: null, started: false, selfServiceOfferingId: null };

  it('no asistio: lo dice con la fecha, no es accionable y explica que sigue debiendola', () => {
    const r = resolvePendingState({ ...base, jornadaPerdida: { motivo: 'AUSENTE', fecha: '2026-12-04' } });
    expect(r.state).toBe('ESPERANDO');
    expect(r.actionable).toBe(false);
    expect(r.stateLabel).toMatch(/^No asististe el 4/);
    expect(r.aviso).toMatch(/sigues debiendo/);
  });

  it('se la cancelaron: no le dice que falto', () => {
    const r = resolvePendingState({ ...base, jornadaPerdida: { motivo: 'CANCELADA', fecha: '2026-12-04' } });
    expect(r.stateLabel).toBe('Se canceló tu jornada');
  });

  it('cerrada sin marcarla: no la acusa de faltar, dice que la jornada paso', () => {
    const r = resolvePendingState({ ...base, jornadaPerdida: { motivo: 'SIN_MARCAR', fecha: '2026-12-04' } });
    expect(r.stateLabel).toMatch(/^Tu jornada del 4 .* ya pasó$/);
  });

  it('si hay una convocatoria abierta donde hacerla, puede actuar: la jornada perdida no la bloquea', () => {
    const r = resolvePendingState({ ...base, selfServiceOfferingId: 'perm', jornadaPerdida: { motivo: 'AUSENTE', fecha: '2026-12-04' } });
    expect(r.actionable).toBe(true);
  });
});

describe('cada quien elige su jornada', () => {
  const base = { overdue: false, dueAt: null, enrollmentId: null, started: false, selfServiceOfferingId: null };

  it('con jornadas para elegir puede actuar y se le dice que elija', () => {
    const r = resolvePendingState({ ...base, jornadasParaElegir: 2 });
    expect(r.actionable).toBe(true);
    expect(r.stateLabel).toBe('Elige tu jornada');
  });

  it('vencida y con jornadas para elegir: el retraso se dice, porque si puede hacer algo', () => {
    const r = resolvePendingState({ ...base, overdue: true, dueAt: '2026-12-01', jornadasParaElegir: 1 }, new Date('2026-12-14T15:00:00Z'));
    expect(r.state).toBe('ATRASADA');
    expect(r.actionable).toBe(true);
  });

  it('si falto a una jornada y hay otras, elige otra y se le recuerda por que', () => {
    const r = resolvePendingState({ ...base, jornadasParaElegir: 1, jornadaPerdida: { motivo: 'AUSENTE', fecha: '2026-12-04' } });
    expect(r.stateLabel).toBe('Elige otra jornada');
    expect(r.aviso).toMatch(/Apúntate a otra/);
  });

  it('sin jornadas para elegir sigue esperando convocatoria', () => {
    const r = resolvePendingState({ ...base, jornadasParaElegir: 0 });
    expect(r.state).toBe('ESPERANDO');
  });
});
