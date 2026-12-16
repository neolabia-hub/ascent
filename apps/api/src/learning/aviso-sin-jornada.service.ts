import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { tenantSettingsSchema } from '@neo-pulse/shared';
import { AuditService } from '../common/audit.service.js';
import type { AuthUser } from '../common/types.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * «AVISAR QUE NO TENGO JORNADA» (2026-12-16, Decision #203, pedido del cliente).
 *
 * Quien debe una formacion de jornada con fecha y no tiene ninguna que pueda hacer —no lo citaron,
 * la jornada ya paso, no hay cupo— ve la tarjeta en espera y hasta hoy no podia hacer nada: solo
 * esperar a que alguien lo notara en un informe. Ahora avisa con un boton, y el aviso le llega a
 * quien puede resolverlo —el RESPONSABLE de la formacion; si no tiene, a quien gestiona
 * convocatorias— y lo lleva DIRECTO a las convocatorias de esa formacion.
 *
 * Se comprueba en el servidor que de verdad no tiene por donde entrar (no se le avisa a nadie por
 * algo que la persona ya puede hacer), y una vez cada N dias por formacion (lo decide la empresa,
 * `avisoSinJornadaDias`, 3 por defecto): un boton que se puede
 * pulsar veinte veces llena la bandeja del responsable y deja de leerse.
 */
@Injectable()
export class AvisoSinJornadaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async avisar(actor: AuthUser, activityId: string): Promise<{ avisados: number; yaAvisadoEl?: string }> {
    const tenantId = this.prisma.currentTenantId;
    const obligacion = await this.prisma.scoped.assignment.findFirst({
      where: { userId: actor.id, targetType: 'ACTIVITY', targetId: activityId, status: { in: ['PENDING', 'IN_PROGRESS', 'OVERDUE'] } },
      select: { dueAt: true },
      orderBy: { dueAt: 'asc' },
    });
    if (!obligacion) {
      throw new NotFoundException({ code: 'SIN_OBLIGACION', message: 'Esta formación no está entre tus pendientes.' });
    }

    // ¿De verdad no tiene por donde entrar? Una inscripcion viva, una permanente abierta o una
    // jornada abierta para elegir son puertas: con cualquiera, el aviso sobra.
    const [inscripcionViva, abierta] = await Promise.all([
      this.prisma.scoped.enrollment.findFirst({
        where: {
          userId: actor.id,
          status: { in: ['ENROLLED', 'IN_PROGRESS'] },
          activityVersion: { activityId },
          offering: { status: { in: ['PUBLISHED', 'IN_PROGRESS'] } },
        },
        select: { offering: { select: { kind: true, scheduledDate: true } } },
      }),
      this.prisma.scoped.offering.findFirst({
        where: { activityVersion: { activityId }, status: { in: ['PUBLISHED', 'IN_PROGRESS'] }, kind: 'PERMANENT' },
        select: { id: true },
      }),
    ]);
    const hoy = new Date(`${new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10)}T00:00:00Z`);
    const citadaAUnaQueViene =
      inscripcionViva && (inscripcionViva.offering.kind !== 'EVENT' || !inscripcionViva.offering.scheduledDate || inscripcionViva.offering.scheduledDate >= hoy);
    if (citadaAUnaQueViene || abierta) {
      throw new ConflictException({
        code: 'YA_TIENE_JORNADA',
        message: 'Ya tienes por dónde hacerla: ábrela desde tus pendientes.',
      });
    }

    // Una vez cada N dias por persona y formacion: lo decide la empresa (`avisoSinJornadaDias`).
    const empresa = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } });
    const dias = tenantSettingsSchema.safeParse(empresa?.settings ?? {}).data?.avisoSinJornadaDias ?? 3;
    const desde = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
    const anterior = await this.prisma.scoped.auditLog.findFirst({
      where: { action: 'SIN_JORNADA_AVISADO', userId: actor.id, resourceId: activityId, createdAt: { gte: desde } },
      select: { createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    if (anterior) return { avisados: 0, yaAvisadoEl: anterior.createdAt.toISOString() };

    const [actividad, persona] = await Promise.all([
      this.prisma.scoped.activity.findUnique({
        where: { id: activityId },
        select: { name: true, responsibleUserId: true },
      }),
      this.prisma.scoped.user.findUnique({ where: { id: actor.id }, select: { fullName: true, area: { select: { name: true } } } }),
    ]);
    if (!actividad) throw new NotFoundException({ code: 'ACTIVITY_NOT_FOUND' });

    const vence = obligacion.dueAt ? `, que vence el ${obligacion.dueAt.toISOString().slice(0, 10)}` : '';
    const aviso = {
      eventType: 'SIN_JORNADA',
      subject: `${persona?.fullName ?? 'Una persona'} no tiene jornada para «${actividad.name}»`,
      body: `${persona?.fullName ?? 'Una persona'}${persona?.area ? ` (${persona.area.name})` : ''} debe «${actividad.name}»${vence}, y no tiene ninguna jornada a la que pueda ir. Convócala a una o programa otra.`,
      referenceType: 'activities',
      referenceId: activityId,
    };

    let avisados = 0;
    const responsable = actividad.responsibleUserId
      ? await this.prisma.scoped.user.findFirst({
          where: { id: actividad.responsibleUserId, active: true, deletedAt: null },
          select: { id: true, email: true },
        })
      : null;
    if (responsable) {
      await this.notifications.notify(tenantId, { ...aviso, recipientUserId: responsable.id, recipientEmail: responsable.email });
      avisados = 1;
    } else {
      await this.notifications.notifyByPermission(tenantId, 'offerings:manage', aviso);
      avisados = 1;
    }
    await this.audit.record({
      tenantId,
      userId: actor.id,
      action: 'SIN_JORNADA_AVISADO',
      resourceType: 'activities',
      resourceId: activityId,
      newValues: { a: responsable ? 'responsable' : 'quien gestiona convocatorias' },
    });
    return { avisados };
  }
}
