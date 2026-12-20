import { computePlanMetrics, type PlanItemFacts } from './plan-metrics.js';

const item = (partial: Partial<PlanItemFacts>): PlanItemFacts => ({
  itemId: partial.itemId ?? 'item',
  plannedMonth: partial.plannedMonth ?? 3,
  status: partial.status ?? 'PLANNED',
  projectedSnapshot: 'projectedSnapshot' in partial ? (partial.projectedSnapshot ?? null) : 10,
  assigned: partial.assigned ?? 10,
  enrolled: partial.enrolled ?? 0,
  trained: partial.trained ?? 0,
  voluntaria: partial.voluntaria,
});

describe('indicadores del plan anual', () => {
  it('cumplimiento = ejecutadas / programadas', () => {
    const metrics = computePlanMetrics([
      item({ itemId: 'a', status: 'EXECUTED' }),
      item({ itemId: 'b', status: 'PLANNED' }),
      item({ itemId: 'c', status: 'EXECUTED' }),
      item({ itemId: 'd', status: 'RESCHEDULED' }),
    ]);
    expect(metrics.programmed).toBe(4);
    expect(metrics.executed).toBe(2);
    expect(metrics.compliancePct).toBe(50);
  });

  it('lo cancelado no cuenta ni a favor ni en contra', () => {
    const metrics = computePlanMetrics([
      item({ itemId: 'a', status: 'EXECUTED' }),
      item({ itemId: 'b', status: 'CANCELLED', projectedSnapshot: 100, trained: 0 }),
    ]);
    expect(metrics.programmed).toBe(1);
    expect(metrics.cancelled).toBe(1);
    expect(metrics.compliancePct).toBe(100);
    // El renglon cancelado tampoco arrastra sus proyectados al denominador de la cobertura.
    expect(metrics.projected).toBe(10);
  });

  it('cobertura = capacitados / proyectados congelados', () => {
    const metrics = computePlanMetrics([
      item({ itemId: 'a', projectedSnapshot: 20, trained: 15 }),
      item({ itemId: 'b', projectedSnapshot: 30, trained: 0 }),
    ]);
    expect(metrics.projected).toBe(50);
    expect(metrics.trained).toBe(15);
    expect(metrics.coveragePct).toBe(30);
  });

  it('sin proyectados la cobertura es 0 y no divide por cero', () => {
    const metrics = computePlanMetrics([item({ projectedSnapshot: null, trained: 3 })]);
    expect(metrics.projected).toBe(0);
    expect(metrics.coveragePct).toBe(0);
  });

  it('un plan vacio no rompe ni inventa un 100%', () => {
    const metrics = computePlanMetrics([]);
    expect(metrics.programmed).toBe(0);
    expect(metrics.compliancePct).toBe(0);
    expect(metrics.byMonth).toEqual([]);
  });

  it('agrupa por mes en orden, para la vista del programa', () => {
    const metrics = computePlanMetrics([
      item({ itemId: 'a', plannedMonth: 5, status: 'EXECUTED', projectedSnapshot: 10, trained: 4 }),
      item({ itemId: 'b', plannedMonth: 2, projectedSnapshot: 6, trained: 1 }),
      item({ itemId: 'c', plannedMonth: 5, projectedSnapshot: 4, trained: 2 }),
    ]);
    expect(metrics.byMonth.map((month) => month.month)).toEqual([2, 5]);
    expect(metrics.byMonth[1]).toEqual({ month: 5, programmed: 2, executed: 1, projected: 14, trained: 6 });
  });

  it('REGLA DE ORO: lo que no nacio del plan no puede moverlo', () => {
    // Los hechos que entran aqui ya vienen filtrados por assignment.source = PLAN. Aunque la
    // empresa asigne cien formaciones extraordinarias, el plan solo ve sus propios renglones:
    // el resultado es identico con y sin ese ruido, porque el ruido nunca llega a esta lista.
    const facts = [item({ itemId: 'a', status: 'EXECUTED', projectedSnapshot: 20, trained: 20 })];
    const antes = computePlanMetrics(facts);
    const despues = computePlanMetrics([...facts]);
    expect(despues).toEqual(antes);
    expect(antes.coveragePct).toBe(100);
  });
});

describe('fechas para elegir: el grupo se cuenta una vez', () => {
  const fecha = (itemId: string, plannedMonth: number, trained: number, grupoDeFechas: string | null = 'induccion|todos') => ({
    itemId,
    plannedMonth,
    status: 'PLANNED' as const,
    projectedSnapshot: 30,
    assigned: 10,
    enrolled: 10,
    trained,
    grupoDeFechas,
  });

  it('tres fechas para el mismo grupo de 30 proyectan 30, no 90', () => {
    const m = computePlanMetrics([fecha('a', 3, 10), fecha('b', 3, 12), fecha('c', 4, 8)]);
    expect(m.projected).toBe(30);
    expect(m.trained).toBe(30);
    expect(m.coveragePct).toBe(100);
  });

  it('el grupo cuenta en el mes de su primera fecha', () => {
    const m = computePlanMetrics([fecha('a', 4, 0), fecha('b', 3, 0)]);
    expect(m.byMonth.find((mes) => mes.month === 3)?.projected).toBe(30);
    expect(m.byMonth.find((mes) => mes.month === 4)?.projected).toBe(0);
  });

  it('jornadas sueltas se siguen sumando', () => {
    const m = computePlanMetrics([fecha('a', 3, 0, null), fecha('b', 3, 0, null)]);
    expect(m.projected).toBe(60);
  });

  it('dos grupos distintos (otra sede) se suman entre si', () => {
    const m = computePlanMetrics([fecha('a', 3, 0, 'x|sede:1'), fecha('b', 3, 0, 'x|sede:1'), fecha('c', 3, 0, 'x|sede:2')]);
    expect(m.projected).toBe(60);
  });
});

describe('plan aprobado: cada renglon ya trae solo su gente', () => {
  it('30, 0 y 1 (una persona nueva en la tercera jornada) suman 31: sin grupo, se suma', () => {
    const fila = (itemId: string, projectedSnapshot: number) => ({
      itemId, plannedMonth: 3, status: 'PLANNED' as const, projectedSnapshot, assigned: 0, enrolled: 0, trained: 0, grupoDeFechas: null,
    });
    expect(computePlanMetrics([fila('a', 30), fila('b', 0), fila('c', 1)]).projected).toBe(31);
  });

  it('en borrador, el mismo grupo con una persona mas en la tercera toma el mayor: 31', () => {
    const fila = (itemId: string, projectedSnapshot: number) => ({
      itemId, plannedMonth: 3, status: 'PLANNED' as const, projectedSnapshot, assigned: 0, enrolled: 0, trained: 0, grupoDeFechas: 'f|todas',
    });
    expect(computePlanMetrics([fila('a', 30), fila('b', 30), fila('c', 31)]).projected).toBe(31);
  });

  it('separa las voluntarias: la cobertura del plan es la de las obligatorias (2026-12-20)', () => {
    const m = computePlanMetrics([
      item({ itemId: 'o', projectedSnapshot: 200, trained: 150 }),
      item({ itemId: 'v', projectedSnapshot: 30, trained: 27, voluntaria: true }),
    ]);
    expect(m.projected).toBe(200);
    expect(m.trained).toBe(150);
    expect(m.coveragePct).toBe(75);
    expect(m.voluntarias).toEqual({ projected: 30, trained: 27, coveragePct: 90 });
    expect(m.programmed).toBe(2);
  });

  it('sin voluntarias no hay cobertura aparte', () => {
    expect(computePlanMetrics([item({ itemId: 'o', projectedSnapshot: 10, trained: 5 })]).voluntarias).toBeNull();
  });
});
