import { CLS_TENANT_ID } from '../common/request-context.js';
import { ConvocarANuevosWorker } from './convocar-a-nuevos.worker.js';

/**
 * La tarea de «Convocar tambien a quien llegue a deberla despues» (Decision #202). Lo que se prueba
 * aqui es el CABLEADO —que busca solo las jornadas correctas y que convoca por el mismo camino que
 * el boton—; la cuenta de quien falta y el cupo ya los prueban los recorridos de convocar.
 */
function armar(jornadas: Array<{ id: string; createdBy: string | null; updatedBy: string | null }>, enroll: jest.Mock) {
  const findMany = jest.fn().mockResolvedValue(jornadas);
  const sets: Array<[string, unknown]> = [];
  const prisma = {
    tenant: { findMany: jest.fn().mockResolvedValue([{ id: 't1', slug: 'transprensa' }]) },
    scoped: { offering: { findMany } },
  };
  const cls = {
    run: (fn: () => Promise<number>) => fn(),
    set: (clave: string, valor: unknown) => sets.push([clave, valor]),
  };
  const worker = new ConvocarANuevosWorker(prisma as never, cls as never, { enroll } as never);
  return { worker, findMany, sets };
}

describe('ConvocarANuevosWorker', () => {
  it('busca solo jornadas con citacion, con la casilla, abiertas y que todavia no son', async () => {
    const enroll = jest.fn();
    const { worker, findMany } = armar([], enroll);
    await worker.runTenant('t1');
    const where = findMany.mock.calls[0][0].where;
    expect(where.convocaANuevos).toBe(true);
    expect(where.kind).toBe('EVENT');
    expect(where.status).toEqual({ in: ['PUBLISHED', 'IN_PROGRESS'] });
    // Estrictamente despues de hoy: hoy no cuenta.
    expect(where.scheduledDate.gt).toBeInstanceOf(Date);
    expect(enroll).not.toHaveBeenCalled();
  });

  it('trabaja dentro del contexto de la empresa', async () => {
    const { worker, sets } = armar([], jest.fn());
    await worker.runTenant('t1');
    expect(sets).toContainEqual([CLS_TENANT_ID, 't1']);
  });

  it('convoca por el mismo camino que el boton, a nombre de quien encendio la casilla, y suma', async () => {
    const enroll = jest.fn().mockResolvedValueOnce({ enrolled: 2 }).mockResolvedValueOnce({ enrolled: 1 });
    const { worker } = armar(
      [
        { id: 'o1', createdBy: 'creo', updatedBy: 'cambio' },
        { id: 'o2', createdBy: 'creo2', updatedBy: null },
      ],
      enroll,
    );
    const total = await worker.runTenant('t1');
    expect(total).toBe(3);
    expect(enroll).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: 'cambio' }), 'o1', expect.objectContaining({ allAssigned: true }));
    expect(enroll).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'creo2' }), 'o2', expect.objectContaining({ allAssigned: true }));
  });

  it('una jornada que falla no tumba a las demas, y sin autor no se convoca', async () => {
    const enroll = jest.fn().mockRejectedValueOnce(new Error('sin cupo')).mockResolvedValueOnce({ enrolled: 1 });
    const { worker } = armar(
      [
        { id: 'o1', createdBy: 'a', updatedBy: null },
        { id: 'o2', createdBy: null, updatedBy: null },
        { id: 'o3', createdBy: 'b', updatedBy: null },
      ],
      enroll,
    );
    expect(await worker.runTenant('t1')).toBe(1);
    expect(enroll).toHaveBeenCalledTimes(2);
  });
});
