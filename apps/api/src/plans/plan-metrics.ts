/**
 * Indicadores del PLAN ANUAL (CLAUDE.md 3.10). Calculo puro: entra lo que ya se conto en la
 * base, sale el indicador. Se separa a proposito para poder probar la regla de oro sin base de
 * datos.
 *
 * REGLA DE ORO 2 (Decision #4): el plan se mide SOLO con lo que nacio del plan. Quien ingreso en
 * agosto no hace la convocatoria de marzo ni aparece como incumplido: su formacion nace de la
 * regla de ingreso y se mide aparte. Las capacitaciones extraordinarias y las pildoras tampoco
 * tocan estos numeros. Por eso los hechos que entran aqui vienen filtrados por
 * `assignment.source = PLAN` y `assignment.plan_item_id` del renglon.
 */

export type PlanItemStatus = 'PLANNED' | 'EXECUTED' | 'RESCHEDULED' | 'CANCELLED';

export interface PlanItemFacts {
  itemId: string;
  plannedMonth: number;
  status: PlanItemStatus;
  /** Proyectados CONGELADOS al aprobar el plan. Null = el renglon aun no se aprobo. */
  projectedSnapshot: number | null;
  /** Obligaciones nacidas del plan para este renglon. */
  assigned: number;
  /** Cuantas de esas obligaciones llegaron a inscripcion. */
  enrolled: number;
  /** Cuantas terminaron la formacion (capacitados). */
  trained: number;
  /**
   * MISMA FORMACION, MISMA GENTE (2026-12-14, Decision #194): fechas para elegir o jornadas
   * repetidas para el mismo grupo. Comparten los proyectados, asi que el plan los cuenta UNA vez.
   * Grupos distintos (otra tajada, otra sede) se suman. Null = renglon suelto.
   */
  grupoDeFechas?: string | null;
  /** Jornada VOLUNTARIA (#211): sus proyectados son un estimado y se cuentan aparte. */
  voluntaria?: boolean;
}

export interface PlanMonthMetrics {
  month: number;
  programmed: number;
  executed: number;
  projected: number;
  trained: number;
}

export interface PlanMetrics {
  /** Convocatorias programadas (las canceladas no cuentan ni a favor ni en contra). */
  programmed: number;
  executed: number;
  cancelled: number;
  /** Cumplimiento del programa = ejecutadas / programadas. */
  compliancePct: number;
  projected: number;
  assigned: number;
  enrolled: number;
  trained: number;
  /**
   * Cobertura = capacitados / proyectados, SOLO de las jornadas obligatorias (2026-12-20). Es la que
   * mira el auditor: personas con nombre. Las voluntarias van aparte, en `voluntarias`.
   */
  coveragePct: number;
  /** Las voluntarias: asistentes contra el ESTIMADO. Null si el plan no tiene ninguna. */
  voluntarias: { projected: number; trained: number; coveragePct: number } | null;
  byMonth: PlanMonthMetrics[];
}

function percentage(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function computePlanMetrics(items: PlanItemFacts[]): PlanMetrics {
  const live = items.filter((item) => item.status !== 'CANCELLED');
  const executed = live.filter((item) => item.status === 'EXECUTED').length;
  /*
    LOS PROYECTADOS DE UN GRUPO DE FECHAS SE CUENTAN UNA VEZ. Tres fechas para elegir con el mismo
    grupo de 30 personas son 30 proyectados, no 90: sumarlos dejaria la cobertura sin poder pasar
    del 33% aunque se capacitara a todos. Se cuentan en el PRIMER renglon del grupo (por mes) y los
    demas aportan 0; si sus congelados difieren, manda el mayor.
  */
  const proyectadosDe = new Map<string, number>();
  const grupos = new Map<string, PlanItemFacts[]>();
  for (const item of live) {
    if (!item.grupoDeFechas) continue;
    grupos.set(item.grupoDeFechas, [...(grupos.get(item.grupoDeFechas) ?? []), item]);
  }
  for (const item of live) {
    if (!item.grupoDeFechas) {
      proyectadosDe.set(item.itemId, item.projectedSnapshot ?? 0);
      continue;
    }
    const delGrupo = [...(grupos.get(item.grupoDeFechas) ?? [])].sort((a, b) => a.plannedMonth - b.plannedMonth);
    const cabeza = delGrupo[0];
    const mayor = Math.max(...delGrupo.map((fila) => fila.projectedSnapshot ?? 0));
    proyectadosDe.set(item.itemId, cabeza && cabeza.itemId === item.itemId ? mayor : 0);
  }
  /*
    OBLIGATORIAS Y VOLUNTARIAS, APARTE (2026-12-20). Sumar en un mismo numero a los obligados (gente
    con nombre) y el estimado de una charla voluntaria (una expectativa) dejaba una cobertura que nadie
    podia leer. La cobertura del plan es la de las obligatorias; la de las voluntarias se dice al lado.
  */
  const obligatorias = live.filter((item) => !item.voluntaria);
  const voluntarias = live.filter((item) => item.voluntaria);
  const projected = obligatorias.reduce((sum, item) => sum + (proyectadosDe.get(item.itemId) ?? 0), 0);
  const trained = obligatorias.reduce((sum, item) => sum + item.trained, 0);
  const vProjected = voluntarias.reduce((sum, item) => sum + (proyectadosDe.get(item.itemId) ?? 0), 0);
  const vTrained = voluntarias.reduce((sum, item) => sum + item.trained, 0);

  const months = new Map<number, PlanMonthMetrics>();
  for (const item of live) {
    const month = months.get(item.plannedMonth) ?? {
      month: item.plannedMonth,
      programmed: 0,
      executed: 0,
      projected: 0,
      trained: 0,
    };
    month.programmed += 1;
    month.executed += item.status === 'EXECUTED' ? 1 : 0;
    if (!item.voluntaria) {
      month.projected += proyectadosDe.get(item.itemId) ?? 0;
      month.trained += item.trained;
    }
    months.set(item.plannedMonth, month);
  }

  return {
    programmed: live.length,
    executed,
    cancelled: items.length - live.length,
    compliancePct: percentage(executed, live.length),
    projected,
    assigned: live.reduce((sum, item) => sum + item.assigned, 0),
    enrolled: live.reduce((sum, item) => sum + item.enrolled, 0),
    trained,
    coveragePct: percentage(trained, projected),
    voluntarias: voluntarias.length > 0 ? { projected: vProjected, trained: vTrained, coveragePct: percentage(vTrained, vProjected) } : null,
    byMonth: [...months.values()].sort((a, b) => a.month - b.month),
  };
}
