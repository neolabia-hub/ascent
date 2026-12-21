import { decidirInscripcion } from './ronda-de-inscripcion.js';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { POINTS, type SelfEnrollInput } from '@neo-pulse/shared';
import type { AuthUser } from '../common/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { formatCalendarDate, toBogotaDate, ventanaAbierta } from '../assignments/due-date.js';
import { queSeExige } from '../offerings/cierre-de-la-jornada.js';
import { motivoSiNoLaCumplio, type MotivoNoLaCumplio } from '../offerings/quien-falta.js';
import { resolvePendingState } from './pending-state.js';

/** Obligaciones que todavia pesan sobre la persona. */
const OPEN_ASSIGNMENT: Prisma.EnumAssignmentStatusFilter = { in: ['PENDING', 'IN_PROGRESS', 'OVERDUE'] };

/**
 * LO MIO: lo que debo, lo que estoy haciendo y lo que ya hice.
 *
 * Esta es la unica pantalla que la mayoria del personal operativo va a ver, y casi siempre desde
 * el telefono. Por eso responde una sola pregunta —"que me toca ahora"— y trae ya resuelto COMO
 * hacerlo: si hay una ejecucion abierta, su id; si hay una convocatoria de autoservicio, su id;
 * y si no hay ninguna via, lo dice en vez de dejar un boton que no lleva a ninguna parte.
 */
@Injectable()
export class LearnerService {
  constructor(private readonly prisma: PrismaService) {}

  async pending(actor: AuthUser) {
    const assignments = await this.prisma.scoped.assignment.findMany({
      where: { userId: actor.id, status: OPEN_ASSIGNMENT, targetType: 'ACTIVITY' },
      orderBy: [{ dueAt: 'asc' }, { assignedAt: 'asc' }],
      select: {
        id: true,
        targetId: true,
        dueAt: true,
        status: true,
        cycleNumber: true,
        source: true,
      },
    });

    const activityIds = [...new Set(assignments.map((assignment) => assignment.targetId))];
    const [activities, enrollments, offerings] = await Promise.all([
      this.prisma.scoped.activity.findMany({
        where: { id: { in: activityIds } },
        select: {
          id: true,
          name: true,
          description: true,
          activityType: { select: { code: true, name: true, colorHex: true } },
          coverKey: true,
          currentVersionId: true,
          versions: {
            where: { status: 'PUBLISHED' },
            orderBy: { versionNumber: 'desc' },
            take: 1,
            select: { id: true, estimatedMinutes: true },
          },
        },
      }),
      this.prisma.scoped.enrollment.findMany({
        where: { userId: actor.id, status: { in: ['ENROLLED', 'IN_PROGRESS'] } },
        select: {
          id: true,
          status: true,
          offeringId: true,
          enrolledAt: true,
          // Para saber si la jornada ya paso sin que la cumpliera (ver `jornadaPerdida`).
          offering: { select: { status: true, kind: true, scheduledDate: true, modality: true, completionRequirement: true } },
          activityVersion: {
            select: {
              activityId: true,
              // CUANTAS PIEZAS TIENE la version que esta cursando, para el denominador. Se cuenta
              // aqui y no en la actividad: la version publicada es la que rige el intento, y una
              // version nueva puede tener mas piezas que la que esta persona empezo.
              _count: { select: { contents: true } },
            },
          },
          // Solo las TERMINADAS. El avance a medias de una pieza suelta no cuenta como progreso de
          // la formacion: para quien la esta haciendo, una leccion o esta hecha o no lo esta.
          progress: { where: { status: 'COMPLETED' }, select: { id: true } },
        },
      }),
      // Autoservicio: convocatoria permanente o mixta, publicada y dentro de su ventana.
      this.prisma.scoped.offering.findMany({
        where: {
          status: { in: ['PUBLISHED', 'IN_PROGRESS'] },
          kind: { in: ['PERMANENT', 'HYBRID'] },
          activityVersion: { activityId: { in: activityIds } },
          /*
            CADA QUIEN ELIGE SU JORNADA (2026-12-14): solo se le ofrecen las que la ATIENDEN. Con
            tajada, si es miembro; sin tajada, la sede acota (Decision #68). A una permanente no le
            afecta: no lleva ninguna de las dos.
          */
          AND: [
            {
              OR: [
                { audienceId: null },
                { audience: { members: { some: { userId: actor.id, leftAt: null } } } },
              ],
            },
            {
              OR: [
                { audienceId: { not: null } },
                { regionalId: null },
                { regionalId: (await this.regionalDe(actor.id)) ?? undefined },
              ],
            },
          ],
        },
        select: {
          id: true,
          kind: true,
          windowStart: true,
          windowEnd: true,
          scheduledDate: true,
          startTime: true,
          endTime: true,
          location: true,
          name: true,
          capacity: true,
          activityVersion: { select: { activityId: true } },
          _count: { select: { enrollments: { where: { status: { notIn: ['WITHDRAWN', 'EXPIRED'] } } } } },
        },
        // Por fecha y, el mismo dia, por hora: el turno de la mañana antes que el de la tarde.
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
      }),
    ]);

    const activityById = new Map(activities.map((activity) => [activity.id, activity]));
    const today = new Date();

    /*
      LA JORNADA QUE YA PASO SIN CUMPLIRLA (2026-12-14). Quien no asistio a una jornada que se
      cerro seguia con su inscripcion viva, y la tarjeta le ofrecia «Empezar» sobre una jornada
      cerrada. Esa inscripcion ya no lleva a ninguna parte: no viaja como inscripcion, viaja como
      `jornadaPerdida`, con el mismo criterio que usa la convocatoria para decir quien no la cumplio
      (`motivoSiNoLaCumplio`): una sola regla para las dos pantallas.
    */
    const hoyCivil = formatCalendarDate(toBogotaDate(today));
    const asistencias = await this.prisma.scoped.attendanceRecord.findMany({
      where: { userId: actor.id, offeringId: { in: enrollments.map((row) => row.offeringId) } },
      select: { offeringId: true, status: true },
    });
    const asistenciaEn = new Map(asistencias.map((fila) => [fila.offeringId, fila.status]));
    const enrollmentByActivity = new Map<string, (typeof enrollments)[number]>();
    const perdidaPorActividad = new Map<string, { motivo: MotivoNoLaCumplio; fecha: string | null }>();
    for (const row of enrollments) {
      const fecha = row.offering.scheduledDate ? row.offering.scheduledDate.toISOString().slice(0, 10) : null;
      const motivo = motivoSiNoLaCumplio(
        {
          offeringId: row.offeringId,
          status: row.status,
          offeringStatus: row.offering.status,
          offeringKind: row.offering.kind,
          fecha,
          exigeAsistencia: queSeExige(row.offering) !== 'CONTENT',
          asistencia: asistenciaEn.get(row.offeringId) ?? null,
          enrolledAt: row.enrolledAt,
        },
        hoyCivil,
      );
      const actividad = row.activityVersion.activityId;
      if (motivo) perdidaPorActividad.set(actividad, { motivo, fecha });
      else enrollmentByActivity.set(actividad, row);
    }
    const abiertas = offerings.filter((offering) => this.isOpenWindow(offering.windowStart, offering.windowEnd, today));
    // La permanente se empieza sin elegir nada; las jornadas con fecha abiertas se ELIGEN.
    const offeringByActivity = new Map(
      abiertas
        .filter((offering) => offering.kind === 'PERMANENT')
        .map((offering) => [offering.activityVersion.activityId, offering.id]),
    );
    const paraElegirPorActividad = new Map<
      string,
      Array<{
        offeringId: string;
        nombre: string | null;
        fecha: string | null;
        inicio: string | null;
        fin: string | null;
        lugar: string | null;
        cuposLibres: number | null;
      }>
    >();
    for (const offering of abiertas) {
      if (offering.kind !== 'HYBRID') continue;
      const fecha = offering.scheduledDate ? offering.scheduledDate.toISOString().slice(0, 10) : null;
      // Una jornada que ya paso no se ofrece, aunque alguien dejara su ventana abierta.
      if (fecha && fecha < hoyCivil) continue;
      const cuposLibres = offering.capacity === null ? null : Math.max(0, offering.capacity - offering._count.enrollments);
      if (cuposLibres === 0) continue;
      const lista = paraElegirPorActividad.get(offering.activityVersion.activityId) ?? [];
      lista.push({
        offeringId: offering.id,
        nombre: offering.name,
        fecha,
        inicio: offering.startTime,
        fin: offering.endTime,
        lugar: offering.location,
        cuposLibres,
      });
      paraElegirPorActividad.set(offering.activityVersion.activityId, lista);
    }

    return {
      items: assignments.map((assignment) => {
        const activity = activityById.get(assignment.targetId);
        const enrollment = enrollmentByActivity.get(assignment.targetId);
        const selfServiceOfferingId = enrollment ? null : (offeringByActivity.get(assignment.targetId) ?? null);
        const jornadasParaElegir = enrollment ? [] : (paraElegirPorActividad.get(assignment.targetId) ?? []);
        return {
          assignmentId: assignment.id,
          activityId: assignment.targetId,
          title: activity?.name ?? 'Actividad formativa',
          description: activity?.description ?? null,
          type: activity?.activityType ?? null,
          estimatedMinutes: activity?.versions[0]?.estimatedMinutes ?? null,
          coverKey: activity?.coverKey ?? null,
          /*
            LO QUE GANA AL TERMINARLA. Viaja desde el servidor y no se escribe en la pantalla
            porque la promesa y el premio tienen que salir del mismo sitio: prometer 50 y dar 30
            es peor que no prometer nada (Decision #90). Y si algun dia los puntos dependen del
            tipo de formacion, ya tiene donde vivir.
          */
          pointsOnComplete: POINTS.ACTIVITY_COMPLETED,
          dueAt: assignment.dueAt,
          overdue: assignment.status === 'OVERDUE',
          cycleNumber: assignment.cycleNumber,
          source: assignment.source,
          enrollmentId: enrollment?.id ?? null,
          started: enrollment?.status === 'IN_PROGRESS',
          /*
            CUANTO LLEVA HECHO, en porcentaje (Decision #107).

            Sale del SERVIDOR y no de una estimacion de la pantalla: "vas por la mitad" es una
            afirmacion sobre el expediente de alguien, y en un producto donde ese expediente lo
            mira un auditor no puede depender de lo que un navegador crea recordar.

            `null` cuando no hay inscripcion o no tiene piezas: es distinto de 0 —que significa
            "empezada y sin nada hecho"— y la pantalla los pinta distinto.
          */
          progressPct: porcentajeDe(enrollment),
          /** Convocatoria de autoservicio donde puede empezarla por su cuenta. */
          selfServiceOfferingId,
          /** Jornadas con fecha abiertas que puede elegir, de la mas proxima a la mas lejana. */
          jornadasParaElegir,
          /*
            EL ESTADO YA RESUELTO (Decision #101). La pantalla no reconcilia banderas: recibe UNO.

            Mandando las banderas sueltas (overdue, enrollmentId, selfServiceOfferingId), la web llego a
            decir "Vencio hace 3 dias" y "todavia no esta abierta, deben convocarte" en la misma
            tarjeta: un retraso reclamado a quien no podia empezar. Basta que un cliente se
            despiste para que vuelva, asi que se decide aqui y viaja decidido.
          */
          ...resolvePendingState(
            {
              overdue: assignment.status === 'OVERDUE',
              dueAt: assignment.dueAt,
              enrollmentId: enrollment?.id ?? null,
              started: enrollment?.status === 'IN_PROGRESS',
              selfServiceOfferingId,
              jornadaPerdida: enrollment ? null : (perdidaPorActividad.get(assignment.targetId) ?? null),
              jornadasParaElegir: jornadasParaElegir.length,
            },
            today,
          ),
        };
      }),
    };
  }

  /** Mi historial: lo que ya hice, con su nota. Es la hoja de vida formativa de la persona. */
  async history(actor: AuthUser) {
    const enrollments = await this.prisma.scoped.enrollment.findMany({
      // Sin lo de la papelera (2026-09-30): una formacion de prueba eliminada no es historia de nadie.
      where: {
        userId: actor.id,
        status: { in: ['COMPLETED', 'PASSED', 'FAILED'] },
        activityVersion: { activity: { deletedAt: null } },
      },
      orderBy: { completedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        status: true,
        completedAt: true,
        finalScore: true,
        scoreSnapshot: true,
        offering: {
          select: {
            code: true,
            scheduledDate: true,
            activityVersion: {
              select: {
                versionNumber: true,
                // El tipo viaja para que la portada del historial sea la misma que la del
                // catalogo: la identidad visual de una formacion no puede cambiar de pantalla.
                activity: {
                  select: {
                    id: true,
                    name: true,
                    activityType: { select: { code: true, name: true, colorHex: true } },
          coverKey: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    return { items: enrollments };
  }

  /**
   * Empezar por cuenta propia una convocatoria de autoservicio. La inscripcion nace ENLAZADA a
   * la obligacion que va a satisfacer (Decision #2) y con el cargo y area de HOY congelados
   * (Decision #33): el certificado debe decir el cargo que tenia el dia que la hizo.
   */
  async selfEnroll(actor: AuthUser, input: SelfEnrollInput) {
    const tenantId = this.prisma.currentTenantId;
    const offering = await this.prisma.scoped.offering.findUnique({
      where: { id: input.offeringId },
      select: {
        id: true,
        kind: true,
        status: true,
        capacity: true,
        windowStart: true,
        windowEnd: true,
        scheduledDate: true,
        audienceId: true,
        regionalId: true,
        voluntaria: true,
        activityVersionId: true,
        activityVersion: {
          select: {
            activityId: true,
            versionNumber: true,
            passingScore: true,
            activity: { select: { name: true, active: true, deletedAt: true } },
          },
        },
        _count: { select: { enrollments: true } },
      },
    });
    if (!offering) throw new NotFoundException({ code: 'OFFERING_NOT_FOUND' });
    // DESACTIVADA = nadie NUEVO entra (2026-09-30). Quien ya estaba inscrito sigue y termina.
    if (!offering.activityVersion.activity.active || offering.activityVersion.activity.deletedAt) {
      throw new ConflictException({ code: 'ACTIVITY_INACTIVE', message: 'Esta formación ya no recibe inscripciones nuevas.' });
    }
    if (offering.status !== 'PUBLISHED' && offering.status !== 'IN_PROGRESS') {
      throw new ConflictException({ code: 'OFFERING_NOT_OPEN' });
    }
    if (offering.kind === 'EVENT') {
      throw new ConflictException({
        code: 'OFFERING_NOT_SELF_SERVICE',
        message: 'Esta convocatoria tiene fecha y cupo: te inscribe quien la programa.',
      });
    }
    if (!this.isOpenWindow(offering.windowStart, offering.windowEnd, new Date())) {
      throw new ConflictException({ code: 'OFFERING_WINDOW_CLOSED', message: 'Esta formación no esta disponible hoy.' });
    }
    /*
      ELEGIR UNA JORNADA CON FECHA (2026-12-14): la misma regla con la que se le ofrecen. Una que ya
      paso no se elige, y una que no la atiende (otra tajada u otra sede) tampoco: la lista del
      aprendiz no las muestra, y una llamada directa no puede saltarselo.
    */
    if (offering.kind === 'HYBRID') {
      const hoy = formatCalendarDate(toBogotaDate(new Date()));
      if (offering.scheduledDate && offering.scheduledDate.toISOString().slice(0, 10) < hoy) {
        throw new ConflictException({ code: 'OFFERING_WINDOW_CLOSED', message: 'Esa jornada ya pasó. Elige otra.' });
      }
      const atiende = offering.audienceId
        ? (await this.prisma.scoped.audienceMember.count({ where: { audienceId: offering.audienceId, userId: actor.id, leftAt: null } })) > 0
        : !offering.regionalId || offering.regionalId === (await this.regionalDe(actor.id));
      if (!atiende) {
        throw new ConflictException({ code: 'OFFERING_NOT_FOR_YOU', message: 'Esta jornada es para otro grupo o sede. Elige una de las que te aparecen.' });
      }
    }

    /*
      UNA INSCRIPCION VIVA POR FORMACION, no por convocatoria (2026-09-04).

      Se miraba solo `offeringId`, asi que con DOS convocatorias permanentes publicadas del mismo
      contenido —que el sistema permite: salen de "creo otra por si acaso" o de un doble clic— la
      misma persona acababa con DOS inscripciones de la misma formacion. Medido en el recorrido de
      varias convocatorias.

      El daño no es cosmetico: la obligacion es UNA, asi que al terminar una se cierra la obligacion
      y **la otra inscripcion se queda viva para siempre**; y los numeros de ejecucion cuentan dos
      inscritos donde hay una persona, lo que infla la asistencia y la cobertura de la jornada.

      Se mira lo VIVO y no todo el historial a proposito: una formacion que se repite —la
      reinduccion del año que viene— necesita inscripcion nueva, y la anterior ya esta terminada.
    */
    const [previas, obligacionAbierta] = await Promise.all([
      this.prisma.scoped.enrollment.findMany({
        where: {
          userId: actor.id,
          OR: [
            { offeringId: offering.id },
            {
              status: { in: ['ENROLLED', 'IN_PROGRESS'] },
              activityVersion: { activityId: offering.activityVersion.activityId },
            },
          ],
        },
        orderBy: { enrolledAt: 'asc' },
        select: {
          id: true,
          offeringId: true,
          status: true,
          round: true,
          assignmentId: true,
          enrolledAt: true,
          offering: { select: { status: true, kind: true, scheduledDate: true, modality: true, completionRequirement: true } },
        },
      }),
      this.prisma.scoped.assignment.findFirst({
        where: {
          userId: actor.id,
          targetType: 'ACTIVITY',
          targetId: offering.activityVersion.activityId,
          status: OPEN_ASSIGNMENT,
        },
        orderBy: { dueAt: 'asc' },
        select: { id: true },
      }),
    ]);
    // Viva en OTRA convocatoria de la misma formacion: se sigue en esa (lo de arriba).
    //
    // Salvo si esa otra es una JORNADA QUE YA PASO sin cumplirla (2026-12-14): esa no lleva a ninguna
    // parte, y devolverla dejaba a la persona atada a una jornada cerrada aunque hubiera una
    // permanente abierta. Se retira al crear la nueva, igual que cuando la convoca un administrador.
    const hoyCivil = formatCalendarDate(toBogotaDate(new Date()));
    const perdida = (fila: (typeof previas)[number]) =>
      motivoSiNoLaCumplio(
        {
          offeringId: fila.offeringId,
          status: fila.status,
          offeringStatus: fila.offering.status,
          offeringKind: fila.offering.kind,
          fecha: fila.offering.scheduledDate ? fila.offering.scheduledDate.toISOString().slice(0, 10) : null,
          exigeAsistencia: queSeExige(fila.offering) !== 'CONTENT',
          // Sin la lista: para decidir si la jornada sigue sirviendo basta con saber si paso.
          asistencia: null,
          enrolledAt: fila.enrolledAt,
        },
        hoyCivil,
      ) !== null;
    const vivas = (fila: (typeof previas)[number]) =>
      fila.offeringId !== offering.id && (fila.status === 'ENROLLED' || fila.status === 'IN_PROGRESS');
    const vivaEnOtra = previas.find((fila) => vivas(fila) && !perdida(fila));
    const perdidasEnOtra = previas.filter((fila) => vivas(fila) && perdida(fila));
    if (vivaEnOtra) return { enrollmentId: vivaEnOtra.id, created: false as const };

    /*
      Y EN ESTA CONVOCATORIA, UNA INSCRIPCION POR RONDA (2026-10-06). Si ya la hizo y vuelve a
      deberla —la reinduccion del año siguiente—, abre la ronda nueva en vez de caer en la terminada,
      donde no podia presentar el examen otra vez. La regla y el porque, en `ronda-de-inscripcion.ts`.
    */
    const decision = decidirInscripcion(
      previas.filter((fila) => fila.offeringId === offering.id),
      obligacionAbierta?.id ?? null,
    );
    if ('reusar' in decision) return { enrollmentId: decision.reusar, created: false as const };

    if (offering.capacity !== null && offering._count.enrollments >= offering.capacity) {
      throw new ConflictException({ code: 'OFFERING_CAPACITY_EXCEEDED' });
    }

    const [person, assignment] = await Promise.all([
      this.prisma.scoped.user.findUniqueOrThrow({
        where: { id: actor.id },
        select: { employmentType: true, jobTitle: { select: { name: true } }, area: { select: { name: true } } },
      }),
      this.prisma.scoped.assignment.findFirst({
        where: {
          userId: actor.id,
          targetType: 'ACTIVITY',
          targetId: offering.activityVersion.activityId,
          status: OPEN_ASSIGNMENT,
        },
        orderBy: { dueAt: 'asc' },
        select: { id: true },
      }),
    ]);

    /*
      APUNTARSE A UNA VOLUNTARIA ES LO QUE CREA LA OBLIGACION (2026-12-20, #211). Nadie la debia;
      quien se apunta se compromete, y su obligacion nace colgada del renglon del plan para que cuente
      en la cobertura (asistentes / estimado). Si ya la debia por otra regla, se ADOPTA, como hace el
      plan al aprobar (#73): una obligacion por persona y formacion.
    */
    let obligacionDeLaVoluntaria: string | null = null;
    if (offering.voluntaria) {
      const renglon = await this.prisma.scoped.planItem.findFirst({
        where: { offeringId: offering.id, status: { not: 'CANCELLED' }, plan: { status: { not: 'DRAFT' } } },
        select: { id: true },
      });
      if (assignment) {
        if (renglon) await this.prisma.scoped.assignment.updateMany({ where: { id: assignment.id, planItemId: null }, data: { planItemId: renglon.id } });
      } else {
        // Vence al final del dia de la jornada, en hora de Colombia.
        const dia = (offering.scheduledDate ?? offering.windowEnd)?.toISOString().slice(0, 10);
        const vence = dia ? new Date(`${dia}T23:59:59.999-05:00`) : new Date(Date.now() + 30 * 86400000);
        const nueva = await this.prisma.scoped.assignment.create({
          data: {
            tenantId,
            userId: actor.id,
            targetType: 'ACTIVITY',
            targetId: offering.activityVersion.activityId,
            source: 'PLAN',
            planItemId: renglon?.id ?? null,
            assignedBy: actor.id,
            cycleNumber: 1,
            dueAt: vence,
            status: 'PENDING',
          },
          select: { id: true },
        });
        obligacionDeLaVoluntaria = nueva.id;
      }
    }

    if (perdidasEnOtra.length > 0) {
      await this.prisma.scoped.enrollment.updateMany({
        where: { id: { in: perdidasEnOtra.map((fila) => fila.id) } },
        data: { status: 'WITHDRAWN' },
      });
    }

    // Vuelve a una jornada de la que la habian movido: se reactiva esa inscripcion (#222).
    if ('reactivar' in decision) {
      await this.prisma.scoped.enrollment.update({
        where: { id: decision.reactivar },
        data: { status: 'ENROLLED', enrolledAt: new Date(), assignmentId: assignment?.id ?? obligacionDeLaVoluntaria },
      });
      return { enrollmentId: decision.reactivar, created: true as const };
    }

    const enrollment = await this.prisma.scoped.enrollment.create({
      data: {
        tenantId,
        offeringId: offering.id,
        userId: actor.id,
        activityVersionId: offering.activityVersionId,
        assignmentId: assignment?.id ?? obligacionDeLaVoluntaria,
        round: decision.crear,
        status: 'ENROLLED',
        scoreSnapshot: {
          activityName: offering.activityVersion.activity.name,
          versionNumber: offering.activityVersion.versionNumber,
          passingScore: offering.activityVersion.passingScore,
          jobTitle: person.jobTitle.name,
          area: person.area.name,
          employmentType: person.employmentType,
        } as Prisma.InputJsonValue,
      },
      select: { id: true },
    });

    await this.prisma.scoped.learningEvent.create({
      data: {
        tenantId,
        userId: actor.id,
        enrollmentId: enrollment.id,
        verb: 'LAUNCHED',
        objectType: 'offerings',
        objectId: offering.id,
        result: { selfService: true } as Prisma.InputJsonValue,
      },
    });
    return { enrollmentId: enrollment.id, created: true as const };
  }

  /** Una ventana vacia significa "siempre disponible". */
  /** Dia contra dia en hora de Colombia, ambos extremos incluidos. Ver `ventanaAbierta`. */
  /**
   * «PUEDES APUNTARTE» (2026-12-20, #211): las jornadas voluntarias del plan que le corresponden
   * —de su grupo, o de su sede si no tienen grupo—, con fecha por venir, de un plan ya aprobado, y a
   * las que todavia no esta apuntado. Nadie las debe: por eso no salen en pendientes.
   */
  async voluntariasParaMi(actor: AuthUser) {
    const hoy = new Date(`${formatCalendarDate(toBogotaDate(new Date()))}T00:00:00Z`);
    const candidatas = await this.prisma.scoped.offering.findMany({
      where: {
        voluntaria: true,
        status: { in: ['PUBLISHED', 'IN_PROGRESS'] },
        scheduledDate: { gte: hoy },
        planItems: { some: { status: { not: 'CANCELLED' }, plan: { status: { not: 'DRAFT' } } } },
        activityVersion: { activity: { active: true, deletedAt: null } },
      },
      orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
      select: {
        id: true, name: true, scheduledDate: true, startTime: true, endTime: true, location: true, capacity: true,
        audienceId: true, regionalId: true,
        activityVersion: { select: { activityId: true, activity: { select: { name: true, activityType: { select: { name: true, colorHex: true } } } } } },
        _count: { select: { enrollments: { where: { status: { in: ['ENROLLED', 'IN_PROGRESS', 'COMPLETED', 'PASSED'] } } } } },
      },
    });
    if (candidatas.length === 0) return [];
    const regional = await this.regionalDe(actor.id);
    const grupos = new Set(
      (await this.prisma.scoped.audienceMember.findMany({
        where: { userId: actor.id, leftAt: null, audienceId: { in: candidatas.map((c) => c.audienceId).filter((x): x is string => !!x) } },
        select: { audienceId: true },
      })).map((m) => m.audienceId),
    );
    const yaApuntado = new Set(
      (await this.prisma.scoped.enrollment.findMany({
        where: { userId: actor.id, status: { in: ['ENROLLED', 'IN_PROGRESS', 'COMPLETED', 'PASSED'] }, offeringId: { in: candidatas.map((c) => c.id) } },
        select: { offeringId: true },
      })).map((x) => x.offeringId),
    );
    return candidatas
      .filter((c) => (c.audienceId ? grupos.has(c.audienceId) : !c.regionalId || c.regionalId === regional))
      .filter((c) => !yaApuntado.has(c.id))
      .map((c) => ({
        offeringId: c.id,
        titulo: c.activityVersion.activity.name,
        nombre: c.name,
        tipo: c.activityVersion.activity.activityType?.name ?? null,
        color: c.activityVersion.activity.activityType?.colorHex ?? null,
        fecha: c.scheduledDate ? c.scheduledDate.toISOString().slice(0, 10) : null,
        inicio: c.startTime,
        fin: c.endTime,
        lugar: c.location,
        cuposLibres: c.capacity === null ? null : Math.max(0, c.capacity - c._count.enrollments),
      }))
      .filter((c) => c.cuposLibres === null || c.cuposLibres > 0);
  }

  private async regionalDe(userId: string): Promise<string | null> {
    const persona = await this.prisma.scoped.user.findUnique({ where: { id: userId }, select: { regionalId: true } });
    return persona?.regionalId ?? null;
  }

  private isOpenWindow(start: Date | null, end: Date | null, today: Date): boolean {
    return ventanaAbierta(start, end, today);
  }
}

/**
 * QUE PARTE DE LA FORMACION LLEVA HECHA, de 0 a 100.
 *
 * Cuenta PIEZAS TERMINADAS sobre piezas de la version, no minutos ni tiempo dentro: el tiempo
 * dice cuanto estuvo la pantalla abierta, y eso no es lo mismo que haber avanzado. Piezas hechas
 * sobre piezas totales es lo unico que significa lo que la barra promete.
 *
 * Devuelve `null` —y no 0— si no hay inscripcion o la version no tiene piezas. Cero significa
 * "esta empezada y no lleva nada", que es una informacion util y distinta de "no aplica".
 */
function porcentajeDe(
  enrollment: { activityVersion: { _count: { contents: number } }; progress: { id: string }[] } | undefined,
): number | null {
  if (!enrollment) return null;
  const total = enrollment.activityVersion._count.contents;
  if (total === 0) return null;
  // Se acota a 100: si alguna vez hubiera mas filas de progreso que piezas —una pieza retirada de
  // la version despues de hacerla— la barra no puede salirse de su carril.
  return Math.min(100, Math.round((enrollment.progress.length / total) * 100));
}
