import ExcelJS from 'exceljs';
import { encabezadoDeTabla, escribirCabecera } from '../common/xlsx.js';
import type { PlanMetrics } from './plan-metrics.js';

/**
 * EL PLAN ANUAL EN EXCEL (2026-12-20). Es lo que pide el auditor de la Res. 0312 (item 1.2.1:
 * programa anual con sus soportes) y no se podia sacar: habia que copiar la pantalla a mano.
 *
 *   Resumen      el plan, su meta, el cumplimiento del programa y las coberturas.
 *   Cronograma   un renglon por jornada: mes, capacitacion, proceso, forma, estado, proyectados
 *                (marcando el ESTIMADO de las voluntarias), capacitados y cobertura.
 *   Una hoja por proceso, con sus propios numeros: el plan SST, el PESV y el BASC son vistas del
 *   mismo plan (Decision #71), y cada auditor pide el suyo.
 *
 * Logica pura sobre lo que ya devuelve el detalle del plan: no recalcula nada por su cuenta.
 */
export interface RenglonParaExcel {
  plannedMonth: number;
  status: string;
  projectedSnapshot: number | null;
  facts: { assigned: number; enrolled: number; trained: number } | null;
  offering: {
    code: string;
    name?: string | null;
    kind: string;
    scheduledDate: Date | string | null;
    voluntaria?: boolean;
    regional: { name: string } | null;
    activityVersion: { activity: { name: string; process: { id: string; name: string }; activityType: { name: string } | null } };
  };
}

export interface PlanParaExcel {
  year: number;
  name: string;
  status: string;
  goalPct: number | null;
  metrics: PlanMetrics;
  items: RenglonParaExcel[];
  byProcess: Array<{ process: { id: string; name: string }; metrics: PlanMetrics }>;
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const ESTADO_PLAN: Record<string, string> = { DRAFT: 'Borrador', APPROVED: 'Aprobado', ACTIVE: 'En ejecución', CLOSED: 'Cerrado' };
const ESTADO_RENGLON: Record<string, string> = { PLANNED: 'Programada', EXECUTED: 'Ejecutada', RESCHEDULED: 'Reprogramada', CANCELLED: 'Cancelada' };

function forma(r: RenglonParaExcel): string {
  if (r.offering.voluntaria) return 'Voluntaria';
  if (r.offering.kind === 'PERMANENT') return 'Sin sesión (en línea)';
  if (r.offering.kind === 'HYBRID') return 'Obligatoria · inscripción abierta';
  return 'Obligatoria · citación';
}

function fecha(valor: Date | string | null): Date | null {
  if (!valor) return null;
  const texto = typeof valor === 'string' ? valor : valor.toISOString();
  return new Date(`${texto.slice(0, 10)}T12:00:00Z`);
}

const COLUMNAS = ['Mes', 'Capacitación', 'Proceso', 'Tipo', 'Convocatoria', 'Jornada', 'Fecha', 'Regional', 'Forma', 'Estado', 'Proyectados', 'Proyectado es', 'Obligaciones', 'Inscritos', 'Capacitados', 'Cobertura %'];
const ANCHOS = [11, 34, 22, 20, 18, 22, 12, 16, 28, 13, 12, 14, 13, 11, 12, 12];

function hojaDeRenglones(libro: ExcelJS.Workbook, nombre: string, titulo: string, empresa: string, contexto: string[], renglones: RenglonParaExcel[]) {
  // Excel no admite :  / ? * [ ] en el nombre de una hoja, ni mas de 31 caracteres.
  const hoja = libro.addWorksheet(nombre.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31));
  escribirCabecera(hoja, { empresa, titulo, contexto }, COLUMNAS.length);
  encabezadoDeTabla(hoja, COLUMNAS, ANCHOS);
  for (const r of [...renglones].sort((a, b) => a.plannedMonth - b.plannedMonth)) {
    const proyectados = r.projectedSnapshot ?? 0;
    const capacitados = r.facts?.trained ?? 0;
    const fila = hoja.addRow([
      MESES[r.plannedMonth - 1] ?? r.plannedMonth,
      r.offering.activityVersion.activity.name,
      r.offering.activityVersion.activity.process.name,
      r.offering.activityVersion.activity.activityType?.name ?? '',
      r.offering.code,
      r.offering.name ?? '',
      fecha(r.offering.scheduledDate),
      r.offering.regional?.name ?? 'Todas',
      forma(r),
      ESTADO_RENGLON[r.status] ?? r.status,
      proyectados,
      // Lo que lee el auditor al lado del numero: si son personas o una expectativa.
      r.offering.voluntaria ? 'Estimado' : 'Personas',
      r.facts?.assigned ?? 0,
      r.facts?.enrolled ?? 0,
      capacitados,
      proyectados > 0 ? Math.round((capacitados / proyectados) * 1000) / 10 : 0,
    ]);
    fila.getCell(7).numFmt = 'dd/mm/yyyy';
  }
}

function filasDeResumen(hoja: ExcelJS.Worksheet, m: PlanMetrics, meta: number | null) {
  hoja.addRow(['Cumplimiento del programa', `${m.compliancePct}%`, `${m.executed} ejecutadas de ${m.programmed} programadas${meta !== null ? ` · meta ${meta}%` : ''}`]);
  hoja.addRow(['Cobertura de las obligatorias', `${m.coveragePct}%`, `${m.trained} capacitados de ${m.projected} proyectados (personas)`]);
  if (m.voluntarias) {
    hoja.addRow(['Participación en voluntarias', `${m.voluntarias.coveragePct}%`, `${m.voluntarias.trained} asistentes de ${m.voluntarias.projected} esperados (estimado)`]);
  }
  hoja.addRow(['Canceladas', m.cancelled, 'No cuentan ni a favor ni en contra']);
}

export async function libroDelPlan(plan: PlanParaExcel, empresa: string, generadoEn: Date): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'ASCENT';
  libro.created = generadoEn;
  const generado = `Generado el ${generadoEn.toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`;
  const contexto = [`Plan ${plan.year}`, ESTADO_PLAN[plan.status] ?? plan.status, generado];

  const resumen = libro.addWorksheet('Resumen');
  escribirCabecera(resumen, { empresa, titulo: plan.name, contexto }, 3);
  resumen.getColumn(1).width = 32;
  resumen.getColumn(2).width = 12;
  resumen.getColumn(3).width = 60;
  filasDeResumen(resumen, plan.metrics, plan.goalPct);
  resumen.addRow([]);
  resumen.addRow(['Por proceso']).font = { bold: true };
  for (const grupo of plan.byProcess) {
    resumen.addRow([grupo.process.name]).font = { bold: true };
    filasDeResumen(resumen, grupo.metrics, null);
  }
  resumen.addRow([]);
  resumen.addRow([
    'Cómo se lee',
    '',
    'La cobertura del plan es la de las jornadas obligatorias: personas con nombre. Las voluntarias se miden aparte, contra cuántas personas se esperaban (columna «Proyectado es: Estimado»).',
  ]);

  hojaDeRenglones(libro, 'Cronograma', `${plan.name} · cronograma`, empresa, contexto, plan.items);
  for (const grupo of plan.byProcess) {
    const suyos = plan.items.filter((r) => r.offering.activityVersion.activity.process.id === grupo.process.id);
    hojaDeRenglones(libro, grupo.process.name, `${plan.name} · ${grupo.process.name}`, empresa, contexto, suyos);
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}
