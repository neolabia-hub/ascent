import ExcelJS from 'exceljs';
import { computePlanMetrics } from './plan-metrics.js';
import { libroDelPlan, type RenglonParaExcel } from './plan-xlsx.js';

/**
 * EL PLAN EN EXCEL (2026-12-20): lo que el auditor tiene que poder leer sin la pantalla delante.
 */
const renglon = (parcial: Partial<RenglonParaExcel> & { voluntaria?: boolean; proceso?: string }): RenglonParaExcel => ({
  plannedMonth: parcial.plannedMonth ?? 3,
  status: parcial.status ?? 'PLANNED',
  projectedSnapshot: parcial.projectedSnapshot ?? 10,
  facts: parcial.facts ?? { assigned: 10, enrolled: 5, trained: 4 },
  offering: {
    code: 'CONV-1',
    kind: 'EVENT',
    scheduledDate: '2028-03-10',
    voluntaria: parcial.voluntaria ?? false,
    regional: null,
    activityVersion: { activity: { name: 'Manejo', process: { id: parcial.proceso ?? 'p1', name: parcial.proceso ?? 'SST' }, activityType: { name: 'Plan' } } },
  },
});

async function leer(buffer: Buffer) {
  const libro = new ExcelJS.Workbook();
  // Tipos de Node y de exceljs no coinciden en Buffer; el contenido es el mismo.
  await libro.xlsx.load(buffer as unknown as ArrayBuffer);
  return libro;
}

describe('libroDelPlan', () => {
  it('trae resumen, cronograma y una hoja por proceso', async () => {
    const items = [renglon({ proceso: 'SST' }), renglon({ proceso: 'PESV' })];
    const metrics = computePlanMetrics(items.map((r, i) => ({ itemId: String(i), plannedMonth: 3, status: 'PLANNED', projectedSnapshot: 10, assigned: 10, enrolled: 5, trained: 4 })));
    const libro = await leer(
      await libroDelPlan(
        { year: 2028, name: 'Plan 2028', status: 'APPROVED', goalPct: 90, metrics, items, byProcess: [{ process: { id: 'SST', name: 'SST' }, metrics }, { process: { id: 'PESV', name: 'PESV' }, metrics }] },
        'Empresa',
        new Date('2026-12-20T12:00:00Z'),
      ),
    );
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Resumen', 'Cronograma', 'SST', 'PESV']);
  });

  it('marca el proyectado de una voluntaria como ESTIMADO y separa su participacion', async () => {
    const items = [renglon({}), renglon({ voluntaria: true, projectedSnapshot: 30, facts: { assigned: 0, enrolled: 0, trained: 27 } })];
    const metrics = computePlanMetrics([
      { itemId: 'a', plannedMonth: 3, status: 'PLANNED', projectedSnapshot: 10, assigned: 10, enrolled: 5, trained: 4 },
      { itemId: 'b', plannedMonth: 3, status: 'PLANNED', projectedSnapshot: 30, assigned: 0, enrolled: 0, trained: 27, voluntaria: true },
    ]);
    const libro = await leer(
      await libroDelPlan({ year: 2028, name: 'Plan', status: 'APPROVED', goalPct: null, metrics, items, byProcess: [] }, 'Empresa', new Date()),
    );
    const cronograma = libro.getWorksheet('Cronograma')!;
    const columnaProyectadoEs = 12;
    const valores: string[] = [];
    cronograma.eachRow((fila, n) => {
      if (n > 5) valores.push(String(fila.getCell(columnaProyectadoEs).value));
    });
    expect(valores).toEqual(['Personas', 'Estimado']);
    const resumen: string[] = [];
    libro.getWorksheet('Resumen')!.eachRow((fila) => resumen.push(String(fila.getCell(1).value)));
    expect(resumen).toContain('Participación en voluntarias');
  });

  it('un nombre de proceso con caracteres que Excel no admite no rompe el archivo', async () => {
    const items = [renglon({ proceso: 'SST/PESV: [norma]' })];
    const metrics = computePlanMetrics([]);
    const libro = await leer(
      await libroDelPlan(
        { year: 2028, name: 'Plan', status: 'DRAFT', goalPct: null, metrics, items, byProcess: [{ process: { id: 'SST/PESV: [norma]', name: 'SST/PESV: [norma]' }, metrics }] },
        'Empresa',
        new Date(),
      ),
    );
    expect(libro.worksheets).toHaveLength(3);
  });
});
