import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { enrollOfferingSchema, tenantSettingsSchema } from '@neo-pulse/shared';
import { ClsService } from 'nestjs-cls';
import { CLS_TENANT_ID } from '../common/request-context.js';
import type { AuthUser } from '../common/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OfferingsService } from './offerings.service.js';

/**
 * «CONVOCAR TAMBIEN A QUIEN LLEGUE A DEBERLA DESPUES» (2026-12-16, Decision #202).
 *
 * En una jornada con CITACION, quien empieza a deberla despues de publicarla —ingreso nuevo, cambio
 * de cargo— no queda citado: aparece en «Faltan por convocar» y alguien tiene que pulsar el boton.
 * Si la jornada tiene la casilla encendida, lo hace esto cada hora, con EXACTAMENTE el mismo camino
 * que el boton (`enroll` con `allAssigned`): la misma cuenta de quien falta (acotamiento y sede
 * incluidos), el mismo cupo —se convoca a los que caben, por vencimiento— y el mismo aviso a la
 * persona. No inventa una regla nueva: automatiza un clic.
 *
 * Solo jornadas que todavia no son: HOY no cuenta, porque citar a alguien para dentro de unas horas
 * sin que nadie lo decida es peor que no citarlo. Nace apagada: es una decision de como trabaja cada
 * empresa, y en una jornada con cupo justo puede no quererse.
 *
 * Corre dentro del contexto de cada empresa (CLS), como una peticion: `enroll` usa el cliente
 * ambiental con su aislamiento. El autor que queda en la auditoria es quien encendio la casilla.
 */
@Injectable()
export class ConvocarANuevosWorker {
  private readonly logger = new Logger(ConvocarANuevosWorker.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly offerings: OfferingsService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const tenants = await this.prisma.tenant.findMany({ where: { active: true }, select: { id: true, slug: true, settings: true } });
      // Hora de Colombia: con «cada 6 horas» se revisa a las 0, 6, 12 y 18.
      const hora = new Date(Date.now() - 5 * 60 * 60 * 1000).getUTCHours();
      for (const tenant of tenants) {
        const cada = tenantSettingsSchema.safeParse(tenant.settings ?? {}).data?.citarNuevosCadaHoras ?? 1;
        if (hora % cada !== 0) continue;
        try {
          const convocadas = await this.runTenant(tenant.id);
          if (convocadas > 0) this.logger.log(`[${tenant.slug}] ${convocadas} convocadas a jornadas que convocan a los nuevos`);
        } catch (error) {
          this.logger.error(`Fallo convocar a los nuevos en ${tenant.slug}`, error as Error);
        }
      }
    } finally {
      this.running = false;
    }
  }

  async runTenant(tenantId: string): Promise<number> {
    return this.cls.run(async () => {
      this.cls.set(CLS_TENANT_ID, tenantId);
      // Mañana en adelante, en fecha de Colombia.
      const hoy = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const jornadas = await this.prisma.scoped.offering.findMany({
        where: {
          convocaANuevos: true,
          kind: 'EVENT',
          status: { in: ['PUBLISHED', 'IN_PROGRESS'] },
          scheduledDate: { gt: new Date(`${hoy}T00:00:00Z`) },
        },
        select: { id: true, createdBy: true, updatedBy: true },
        // La MAS CERCANA primero: si dos jornadas atienden a la misma persona, la cita la que viene
        // antes, y la siguiente ya no la cuenta como faltante (`quienesFaltan` excluye a quien ya
        // esta citado en otra jornada de la misma formacion).
        orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
      });
      let total = 0;
      for (const jornada of jornadas) {
        const autor = jornada.updatedBy ?? jornada.createdBy;
        if (!autor) continue;
        const actor = { id: autor, tenantId } as AuthUser;
        try {
          const resultado = (await this.offerings.enroll(actor, jornada.id, enrollOfferingSchema.parse({ allAssigned: true }))) as { enrolled?: number };
          total += resultado.enrolled ?? 0;
        } catch (error) {
          this.logger.warn(`No se pudo convocar a los nuevos de ${jornada.id}: ${(error as Error).message}`);
        }
      }
      return total;
    });
  }
}
