import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  activityTypeConfigSchema,
  audienceRuleSchema,
  exigenciaAlPublicarSchema,
  seHaceEnLinea,
  PLAZO_INDUCCION_DE_INGRESO,
  PLAZO_MINIMO_DE_INGRESO,
  tenantSettingsSchema,
  type PublishVersionInput,
  type UpdateVersionSettingsInput,
} from '@neo-pulse/shared';
import { AssessmentsService } from '../assessments/assessments.service.js';
import { AuditService } from '../common/audit.service.js';
import type { AuthUser } from '../common/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AssignmentsService } from '../assignments/assignments.service.js';
import { OfferingsService } from '../offerings/offerings.service.js';
import { loQueExigeElTipo } from './type-requirements.js';
import { levantarBloqueosVencidos } from '../learning/maximo-de-intentos.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { decidirConstancia, decidirEficacia } from '../certificates/certificate-policy.js';

/**
 * MOTOR DE VERSIONADO (Decision #6 — la regla de oro 4 del modelo).
 *
 * Invariantes que este servicio garantiza:
 *  1. Una actividad tiene como maximo UNA version en borrador a la vez.
 *  2. Publicar CONGELA la version: pasa a PUBLISHED, copia por valor los ajustes academicos
 *     resueltos en cascada (tenant -> actividad) y clona en profundidad el contenido editable
 *     (lecciones) para que nadie pueda alterar despues lo que una persona ya curso.
 *  3. Editar lo publicado NO modifica nada: crea la version N+1 en borrador copiando la
 *     publicada, con copias EDITABLES de las lecciones.
 *  4. Los completados quedan intactos siempre; la politica de migracion solo decide que pasa
 *     con quienes van a mitad o no han empezado.
 *
 * Sin esto, la pregunta de auditoria "que examen presento esta persona en marzo" no tiene
 * respuesta, y cambiar la nota minima reprobaria retroactivamente a gente ya aprobada.
 */
@Injectable()
export class VersioningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    // Publicar una induccion general la EXIGE sola (Decision #69): el requisito lo crea quien
    // sabe hacerlo, no una copia de su logica aqui.
    private readonly assignments: AssignmentsService,
    // Publicar pone al dia las convocatorias permanentes (ver `ponerAlDiaLasPermanentes`).
    private readonly offerings: OfferingsService,
    // Publicar CONGELA una copia de cada evaluacion (Decision #87), igual que hace con las
    // lecciones. Lo hace quien sabe: aqui solo se pide la copia.
    private readonly assessments: AssessmentsService,
    // Avisar a quien la publicacion le devolvio intentos (ver `desbloquearPorMaximoNuevo`).
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * SUBIR EL MAXIMO DE INTENTOS LE LLEGA A QUIEN YA LOS AGOTO (2026-10-01, pedido del cliente).
   *
   * Al publicar, quien estaba BLOQUEADO por intentos agotados en esta formacion y ahora tiene
   * intentos disponibles —porque el maximo publicado subio— queda desbloqueado y vuelve a «en
   * curso», con aviso. Como en Moodle. Las cuentas son las de `maximoDeIntentos`, las mismas que
   * usa el examen: no pueden discrepar. Quien sigue sin intentos sigue bloqueado.
   */
  private async desbloquearPorMaximoNuevo(actor: AuthUser, activityId: string): Promise<number> {
    const levantadas = await levantarBloqueosVencidos(this.prisma.scoped, { activityId });
    for (const fila of levantadas) {
      await this.audit.record({
        tenantId: this.prisma.currentTenantId,
        userId: actor.id,
        action: 'ENROLLMENT_UNBLOCKED_BY_NEW_MAX',
        resourceType: 'enrollments',
        resourceId: fila.enrollmentId,
        newValues: { usados: fila.usados, maximo: fila.maximo },
      });
      await this.notifications.notify(this.prisma.currentTenantId, {
        eventType: 'EXTRA_ATTEMPT_GRANTED',
        recipientUserId: fila.userId,
        subject: 'Tienes más intentos',
        body: `Se ampliaron los intentos de ${fila.activityName}: puedes volver a presentar la evaluación.`,
        referenceType: 'activities',
        referenceId: fila.activityId,
        channels: ['IN_APP'],
      });
    }
    return levantadas.length;
  }


  /** Version en borrador de una actividad (si existe). */
  async findDraft(activityId: string) {
    return this.prisma.scoped.activityVersion.findFirst({
      where: { activityId, status: 'DRAFT' },
      include: { contents: { orderBy: { displayOrder: 'asc' } } },
    });
  }

  async getVersion(versionId: string) {
    const version = await this.prisma.scoped.activityVersion.findUnique({
      where: { id: versionId },
      include: {
        contents: {
          orderBy: { displayOrder: 'asc' },
          include: {
            lesson: { select: { id: true, title: true, estimatedMinutes: true, status: true, _count: { select: { cards: true } } } },
            contentPackage: { select: { id: true, kind: true, originalName: true, sizeBytes: true, storageKey: true } },
            assessment: {
              select: {
                id: true,
                title: true,
                status: true,
                passingScore: true,
                maxAttempts: true,
                sourceId: true,
                _count: { select: { sections: true } },
              },
            },
          },
        },
      },
    });
    if (!version) throw new NotFoundException({ code: 'VERSION_NOT_FOUND' });
    return version;
  }

  /**
   * Crea la version 1 en borrador. Se llama al crear la actividad; los ajustes academicos
   * arrancan con el default del tenant y quedan editables hasta publicar.
   */
  async createInitialDraft(tx: Prisma.TransactionClient, tenantId: string, activityId: string) {
    const defaults = await this.tenantDefaults(tx, tenantId);
    const version = await tx.activityVersion.create({
      data: {
        tenantId,
        activityId,
        versionNumber: 1,
        status: 'DRAFT',
        passingScore: defaults.passingScore,
        maxAttempts: defaults.maxAttempts,
        retryWaitHours: defaults.retryWaitHours,
      },
    });

    await this.sembrarEncuestaDelTipo(tx, tenantId, activityId, version.id);
    return version;
  }

  /**
   * SI EL TIPO PIDE ENCUESTA, LA PONE EN EL CONTENIDO DESDE EL PRIMER DIA (Decision #121).
   *
   * ─── POR QUE AL CREAR Y NO SOLO AL PUBLICAR ───
   *
   * Se engancha tambien al publicar, y con eso bastaba para que funcionara. Pero era INVISIBLE
   * hasta ese momento: quien armaba una formacion de un tipo que pide encuesta veia su lista de
   * contenido sin ella y no tenia forma de saber que iba a aparecer. Lo dijo el cliente: *"cuando
   * se cree una de ese tipo se debe crear en contenido la encuesta como paso, para que sea
   * evidente que esta ahi"*. Tiene razon — una pieza que se anade sola sin avisar es una sorpresa,
   * aunque sea una sorpresa correcta.
   *
   * Ahora se ve en la lista, se puede mover de sitio y se puede quitar si esta formacion es la
   * excepcion. **El enganche al publicar se queda como red**: cubre los borradores creados antes
   * de que existiera esto y aquellos a los que alguien la quito por error.
   *
   * ─── LA EVALUACION NO SE SIEMBRA, Y ES DELIBERADO ───
   *
   * Se penso hacer lo mismo con `requiresAssessment` y es peor: una encuesta es UN instrumento de
   * la empresa, identico en todas partes, asi que sembrarla es poner algo terminado. Una evaluacion
   * tiene sus propias preguntas en cada formacion, asi que sembrarla dejaria un cascaron vacio que
   * alguien tiene que rellenar — y una evaluacion vacia publicada es peor que no tener ninguna. La
   * regla de publicacion ya avisa de que falta.
   */
  private async sembrarEncuestaDelTipo(
    tx: Prisma.TransactionClient,
    tenantId: string,
    activityId: string,
    versionId: string,
  ): Promise<void> {
    const actividad = await tx.activity.findUnique({
      where: { id: activityId },
      select: { activityType: { select: { config: true } } },
    });
    const config = (actividad?.activityType?.config ?? {}) as Record<string, unknown>;
    if (config.requiresSurvey !== true || typeof config.surveyTemplateId !== 'string') return;

    // Se comprueba que siga viva: el tipo puede apuntar a una encuesta que despues desactivaron.
    const encuesta = await tx.surveyTemplate.findFirst({
      where: { id: config.surveyTemplateId, active: true },
      select: { id: true, name: true },
    });
    if (!encuesta) return;

    await tx.activityContent.create({
      data: {
        tenantId,
        activityVersionId: versionId,
        type: 'SURVEY',
        title: encuesta.name,
        // La ultima, siempre: se responde despues de haber visto todo. Con `0` aqui y el resto del
        // contenido anadiendose despues, quedaria la primera — preguntando por algo que aun no pasa.
        displayOrder: 999,
        // NO requerida: si lo fuera, quien no opina se queda sin terminar la formacion y sin
        // constancia. Se pide y se agradece; no se cobra.
        isRequired: false,
        surveyTemplateId: encuesta.id,
      },
    });
  }

  /** Ajustes academicos del borrador (solo mientras esta en borrador). */
  async updateDraftSettings(actor: AuthUser, versionId: string, input: UpdateVersionSettingsInput) {
    const version = await this.assertDraft(versionId);
    const updated = await this.prisma.scoped.activityVersion.update({
      where: { id: version.id },
      data: {
        passingScore: input.passingScore,
        maxAttempts: input.maxAttempts,
        retryWaitHours: input.retryWaitHours,
        estimatedMinutes: input.estimatedMinutes,
      },
    });
    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: actor.id,
      action: 'VERSION_SETTINGS_UPDATED',
      resourceType: 'activity_versions',
      resourceId: versionId,
      oldValues: { passingScore: version.passingScore, maxAttempts: version.maxAttempts },
      newValues: input,
    });
    return updated;
  }

  /**
   * PUBLICA el borrador. Operacion irreversible y transaccional:
   *  - clona las lecciones referenciadas (copias PUBLISHED e inmutables),
   *  - publica las versiones de evaluacion en borrador que use,
   *  - congela el temario (para constancias) y los ajustes academicos,
   *  - retira la version publicada anterior y apunta la actividad a la nueva.
   */
  /**
   * ¿ESTA VERSION ESTA LISTA PARA SALIR? Las tres compuertas, sin escribir nada (2026-09-22).
   *
   * Vive aparte porque ahora la usan DOS caminos: publicar, y **enviar a revision** —el analista
   * que termina su formacion y se la pasa al administrador—. Tienen que ser exactamente las mismas
   * comprobaciones: si «enviar a revision» fuera mas permisivo, el administrador recibiria
   * formaciones que no se pueden publicar y lo descubriria al intentarlo, con quien las mando ya
   * en otra cosa.
   */
  async comprobarQueEstaLista(versionId: string) {
    // `paraEditar: false`: comprobar no edita, y publicar una que esta en revision es aprobarla.
    const draft = await this.assertDraft(versionId, { paraEditar: false });

    const contents = await this.prisma.scoped.activityContent.findMany({
      where: { activityVersionId: draft.id },
      orderBy: { displayOrder: 'asc' },
    });
    if (contents.length === 0) {
      throw new BadRequestException({ code: 'VERSION_EMPTY', message: 'La versión necesita al menos un contenido.' });
    }
    const incomplete = contents.filter((c) => !this.isContentComplete(c));
    if (incomplete.length > 0) {
      throw new BadRequestException({
        code: 'CONTENT_INCOMPLETE',
        message: 'Hay contenidos sin material asignado.',
        items: incomplete.map((c) => ({ id: c.id, title: c.title, type: c.type })),
      });
    }

    const conTipo = await this.prisma.scoped.activityVersion.findUniqueOrThrow({
      where: { id: draft.id },
      select: { activity: { select: { activityType: { select: { config: true } } } } },
    });
    const configDelTipo = (conTipo.activity.activityType.config ?? {}) as Record<string, unknown>;
    const avisosDelTipo = loQueExigeElTipo(configDelTipo, contents);
    if (avisosDelTipo.length > 0) {
      throw new ConflictException({
        code: 'TYPE_REQUIREMENTS_MISSING',
        message: avisosDelTipo[0],
        items: avisosDelTipo,
      });
    }

    return { draft, contents, configDelTipo };
  }

  async publish(actor: AuthUser, versionId: string, input: PublishVersionInput) {
    const tenantId = this.prisma.currentTenantId;
    const listo = await this.comprobarQueEstaLista(versionId);
    const draft = listo.draft;

    // `let` y no `const`: al publicar puede engancharse la encuesta del tipo, y el temario y el
    // congelado de mas abajo tienen que verla (Decision #116).
    let contents = listo.contents;

    /**
     * LO QUE EL TIPO EXIGE: ahora es COMPUERTA, no aviso (Decision #74, cerrada el 2026-09-04).
     *
     * ─── LO QUE DECIA ANTES, Y POR QUE CAMBIA ───
     *
     * Esto avisaba y dejaba pasar, con dos razones escritas: que el tenant no podia cambiar el
     * config desde la interfaz, y que ninguna prueba de punta a punta anadia evaluacion. Se cerraba
     * con una condicion explicita: *"se convierte en compuerta el dia que el config del tipo se
     * edite desde la interfaz"*.
     *
     * Ese dia llego. El config se edita en Configuracion -> Tipos de formacion —el cliente ya lo
     * usa— y los recorridos anaden evaluacion donde el tipo la pide. Las dos razones caducaron, y
     * la que queda es la de siempre: **un registro de capacitacion sin nota no sirve para una
     * auditoria**, y el momento de impedirlo es antes de publicar, no cuando el auditor pregunta.
     *
     * ─── POR QUE NO HACE FALTA UNA SALIDA DE EMERGENCIA ───
     *
     * La salida ya existe y es la buena: **apagar "Se evalua" en el tipo**. Una empresa que no
     * quiere evaluar sus pildoras —o sus extraordinarias— lo dice una vez, en su sitio, y queda
     * dicho para todas. Anadir ademas un "publicar igualmente" por formacion volveria a dejar la
     * regla en una sugerencia, y seria la tercera vez que este config no significa nada.
     *
     * Lo que NO cambia: el aviso sigue yendo a la auditoria cuando algo pasa, y el mensaje explica
     * la consecuencia —"sin nota no hay nada que ensenarle a un auditor"— y no la regla.
     */
    const configDelTipo = listo.configDelTipo;

    /*
      LA ENCUESTA SE ENGANCHA SOLA (Decision #116).

      Si el tipo pide encuesta, tiene una elegida y esta version todavia no la lleva, se anade como
      ULTIMA pieza. Al final porque se responde despues de haber visto todo: una encuesta de
      satisfaccion en mitad del contenido pregunta por algo que aun no ha pasado.

      NO ES REQUERIDA (`isRequired: false`) y esa decision importa: si lo fuera, quien no la
      responde se queda con la formacion sin terminar y **sin constancia**. Se le estaria negando la
      evidencia de una capacitacion que si hizo por no haber opinado sobre ella. La encuesta se pide
      y se agradece; no se cobra.
    */
    const encuestaDelTipo = typeof configDelTipo.surveyTemplateId === 'string' ? configDelTipo.surveyTemplateId : null;
    const pideEncuesta = configDelTipo.requiresSurvey === true;
    const yaLaTiene = contents.some((content) => content.type === 'SURVEY');

    const published = await this.prisma.tx(async (tx) => {
      if (pideEncuesta && encuestaDelTipo && !yaLaTiene) {
        // Se comprueba que siga existiendo y activa: el tipo puede apuntar a una que borraron.
        const viva = await tx.surveyTemplate.findFirst({
          where: { id: encuestaDelTipo, active: true },
          select: { id: true, name: true },
        });
        if (viva) {
          const ultima = await tx.activityContent.aggregate({
            where: { activityVersionId: draft.id },
            _max: { displayOrder: true },
          });
          await tx.activityContent.create({
            data: {
              tenantId,
              activityVersionId: draft.id,
              type: 'SURVEY',
              title: viva.name,
              displayOrder: (ultima._max.displayOrder ?? 0) + 1,
              isRequired: false,
              surveyTemplateId: viva.id,
            },
          });
          // Se relee: el temario y el congelado de abajo tienen que incluirla.
          contents = await tx.activityContent.findMany({
            where: { activityVersionId: draft.id },
            orderBy: { displayOrder: 'asc' },
          });
        }
      }

      // 1. Congelar el contenido editable: la version publicada apunta a copias inmutables.
      for (const content of contents) {
        if (content.type === 'LESSON' && content.lessonId) {
          const frozenLessonId = await this.cloneLesson(tx, tenantId, content.lessonId, 'PUBLISHED');
          await tx.activityContent.update({ where: { id: content.id }, data: { lessonId: frozenLessonId } });
        }
        /*
          LA EVALUACION SE CONGELA EN UNA COPIA (Decision #87), igual que la leccion de arriba.

          Antes esto PROMOVIA la version borrador de la evaluacion a publicada. Eso ataba dos
          escaleras de versiones que nadie mantenia sincronizadas: publicar despues una version
          nueva de la evaluacion retiraba esta, el contenido seguia apuntandole, y el examen
          dejaba de poder abrirse para todo el mundo.
        */
        if (content.type === 'ASSESSMENT' && content.assessmentId) {
          const congelada = await this.assessments.clonarParaPublicar(tx, tenantId, content.assessmentId);
          await tx.activityContent.update({ where: { id: content.id }, data: { assessmentId: congelada } });
        }
      }

      // 2. Temario por VALOR para las constancias (renombrar la actividad no altera el historico).
      //
      // Y con el, LO QUE LA CONSTANCIA IMPRIME de la ficha: el nombre, el proceso y la NORMA que
      // aplicaba el dia que se publico. La ficha no esta versionada —cambiar un nombre no puede
      // costar una version— pero eso deja un hueco que solo se ve tarde: alguien se capacita en
      // enero, en marzo cambia la norma aplicable, y la constancia de enero saldria citando una
      // norma que ese dia no aplicaba. Es el mismo patron con el que ya se congela quien responde
      // (Decision #64): no se versiona la ficha, se copia por valor lo que la evidencia necesita.
      const ficha = await tx.activity.findUniqueOrThrow({
        where: { id: draft.activityId },
        select: {
          name: true,
          process: { select: { code: true, name: true } },
          norms: { select: { norm: { select: { code: true, name: true } } } },
        },
      });
      const frozenContents = await tx.activityContent.findMany({
        where: { activityVersionId: draft.id },
        orderBy: { displayOrder: 'asc' },
        include: { lesson: { select: { title: true, estimatedMinutes: true } } },
      });
      const syllabus = {
        publishedAt: new Date().toISOString(),
        activityName: ficha.name,
        process: ficha.process,
        norms: ficha.norms.map((row) => row.norm),
        items: frozenContents.map((c) => ({
          order: c.displayOrder,
          type: c.type,
          title: c.title,
          isRequired: c.isRequired,
          estimatedMinutes: c.lesson?.estimatedMinutes ?? null,
        })),
      };

      // 3. Publicar y retirar la anterior.
      const previous = await tx.activityVersion.findFirst({
        where: { activityId: draft.activityId, status: 'PUBLISHED' },
      });
      if (previous) {
        await tx.activityVersion.update({ where: { id: previous.id }, data: { status: 'RETIRED' } });
      }
      // 4. QUIEN RESPONDE, congelado igual que el temario (Decision #64). La actividad sigue
      //    teniendo su responsable vigente —es a quien hay que avisar hoy—, pero la version
      //    publicada guarda el de ESTE momento: la constancia y el auditor preguntan por el de
      //    entonces, y cambiar el responsable mañana no puede reescribir lo que ya se dicto.
      const owner = await tx.activity.findUnique({
        where: { id: draft.activityId },
        select: {
          responsibleUserId: true,
          issuesCertificate: true,
          certificateHours: true,
          requiresEfficacy: true,
          activityType: { select: { config: true } },
        },
      });

      /*
        5. LA CONSTANCIA, RESUELTA Y CONGELADA (Decision #111).

        La cascada TIPO -> ACTIVIDAD se resuelve AQUI, una sola vez, y lo que se guarda en la
        version es el RESULTADO. Resolverla al emitir seria leerla meses despues, cuando el tipo o
        la actividad ya pueden decir otra cosa — y entonces dos personas que cursaron la misma
        version podrian acabar una con papel y otra sin el.

        Es la misma regla que gobierna la nota minima y quien responde: la version publicada
        congela lo que regia el intento (Decision #27).
      */
      const constancia = decidirConstancia(owner?.activityType ?? null, {
        issuesCertificate: owner?.issuesCertificate ?? null,
        // La vigencia sale de la recurrencia del requisito, no de un campo aparte. Todavia no se
        // resuelve aqui —vive en las reglas de asignacion— y por eso va null: sin recurrencia, la
        // constancia no vence, que es la respuesta correcta para una induccion de una sola vez.
        recurrenceMonths: null,
      });
      const result = await tx.activityVersion.update({
        where: { id: draft.id },
        data: {
          status: 'PUBLISHED',
          publishedAt: new Date(),
          publishedBy: actor.id,
          migrationPolicy: input.migrationPolicy,
          syllabusSnapshot: syllabus,
          responsibleUserId: owner?.responsibleUserId ?? null,
          issuesCertificate: constancia.emite,
          certificateHours: owner?.certificateHours ?? null,
          // Misma cascada que la constancia, congelada por el mismo motivo (Decision #118).
          requiresEfficacy: decidirEficacia(owner?.activityType ?? null, {
            requiresEfficacy: owner?.requiresEfficacy ?? null,
          }),
        },
      });
      await tx.activity.update({ where: { id: draft.activityId }, data: { currentVersionId: result.id } });
      return { result, previousId: previous?.id ?? null };
    });

    await this.audit.record({
      tenantId,
      userId: actor.id,
      action: 'VERSION_PUBLISHED',
      resourceType: 'activity_versions',
      resourceId: versionId,
      newValues: {
        versionNumber: draft.versionNumber,
        migrationPolicy: input.migrationPolicy,
        retiredVersionId: published.previousId,
        responsibleUserId: published.result.responsibleUserId,
        // Ya no hay nada que anotar aqui: desde el 2026-09-04 publicar sin lo que el tipo pide se
        // RECHAZA mas arriba, asi que si se llego a este punto es que no faltaba nada.
      },
    });

    // SE EXIGE SOLA, y se decide AQUI y no en la pantalla (Decision #69).
    //
    // El primer intento lo hacia el navegador al abrir la pestana Quienes, y eso dejaba el mismo
    // agujero que queria tapar: si alguien publica y se va, no pasa nada. Una induccion general
    // que no se le exige a nadie no la nota NADIE hasta la auditoria, y depender de que alguien
    // visite una pantalla es depender de que se acuerde.
    //
    // Publicar es el momento correcto: antes, el contenido no existe y obligar a 116 personas a
    // algo que nadie puede hacer es peor que no obligarlas.
    await this.aplicarExigenciaAutomatica(actor, draft.activityId);

    // Y las convocatorias PERMANENTES pasan a esta version: no hay nadie citado a quien mover
    // por sorpresa, y dejarlas ancladas hace que quien entre mañana curse lo viejo. Las de FECHA
    // no se tocan: ahi si hay gente citada y actualizarlas es un acto aparte.
    await this.offerings.ponerAlDiaLasPermanentes(actor, draft.activityId, versionId);

    // Y si el tipo dice que se hace "disponible siempre", se ABRE sola: sin convocatoria nadie
    // puede empezarla, y en una permanente no hay fecha, lugar, instructor ni cupo que decidir.
    // Era el ultimo paso del ciclo que seguia dependiendo de que alguien se acordara.
    await this.abrirlaSiElTipoLoDice(actor, draft.activityId, versionId);

    // Y si esta version da MAS intentos, quien estaba bloqueado los recibe (2026-10-01).
    await this.desbloquearPorMaximoNuevo(actor, draft.activityId);

    return published.result;
  }

  /**
   * Cuando el TIPO dice que la audiencia es toda la empresa —induccion general, reinduccion— no
   * hay ninguna decision que tomar, asi que el requisito se crea solo. Con el plazo que dice el
   * propio tipo: si exige estar hecha antes de empezar a trabajar, ancla en el ingreso; si no,
   * cuenta desde ahora.
   *

  /**
   * Abre la formacion si su tipo se hace "disponible siempre". Mira el config aqui y no arriba
   * para no arrastrar variables de la transaccion de publicar: esto pasa DESPUES y no puede
   * tumbarla.
   */
  private async abrirlaSiElTipoLoDice(actor: AuthUser, activityId: string, versionId: string): Promise<void> {
    const activity = await this.prisma.scoped.activity.findUnique({
      where: { id: activityId },
      select: { modality: true, seHaceEnLinea: true, activityType: { select: { config: true } } },
    });
    if (!activity) return;
    // Lo que diga la FORMACION, y si no dice nada, su tipo (Decision #205).
    if (!seHaceEnLinea(activity.activityType.config as { defaultOfferingKind?: string } | null, activity.seHaceEnLinea)) return;
    await this.offerings.abrirlaSiEsDisponible(actor, activityId, versionId, activity.modality);
  }

  /**
   * Cuando el TIPO dice que la audiencia es toda la empresa —induccion general, reinduccion— no
   * hay ninguna decision que tomar, asi que el requisito se crea solo. Con el plazo que dice el
   * propio tipo: si exige estar hecha antes de empezar a trabajar, ancla en el ingreso; si no,
   * cuenta desde ahora.
   *
   * Es seguro por la GRACIA de `due-date.ts` (Decision #70): a quien lleva años en la empresa la
   * obligacion no le nace vencida, le nace con 30 dias. Sin eso, esto habria estrenado cada
   * induccion con la plantilla entera en rojo.
   *
   * No pisa nada: si ya hay un requisito activo para esa formacion, no toca nada. Y si falla, no
   * tumba la publicacion —el contenido ya esta congelado, que es lo importante— pero deja rastro
   * en la auditoria, que es donde se buscan las cosas raras.
   */
  private async aplicarExigenciaAutomatica(actor: AuthUser, activityId: string): Promise<void> {
    try {
      const activity = await this.prisma.scoped.activity.findUnique({
        where: { id: activityId },
        select: { exigenciaAlPublicar: true, activityType: { select: { config: true } } },
      });
      const config = activityTypeConfigSchema.partial().safeParse(activity?.activityType.config ?? {});
      if (!config.success || config.data.defaultAssignmentMode !== 'ON_HIRE') return;

      const yaExige = await this.prisma.scoped.assignmentRule.findFirst({
        where: { targetType: 'ACTIVITY', targetId: activityId, active: true },
        select: { id: true },
      });
      if (yaExige) return;

      // A QUIEN ALCANZA, y por que NO se pregunta.
      //
      // Una INDUCCION es parte del ingreso: quien lleva siete años en la empresa no esta
      // ingresando, asi que no se le exige —y si se le exigiera, se le pediria repetir algo que
      // ya hizo el dia que entro—. Una REINDUCCION es al reves: es la obligacion anual de todos,
      // y dejar fuera a la plantilla actual la vaciaria de sentido.
      //
      // Las dos respuestas las da el propio tipo. Preguntarlo al publicar era pedirle al usuario
      // que decidiera algo que el sistema ya sabe, y cada pregunta que sobra es una en la que se
      // puede acertar mal.
      const esInduccionDeIngreso = config.data.requiresBeforeHire === true;

      /*
        LO AJUSTADO PARA ESTA FORMACION, si alguien lo ajusto antes de publicar (Decision #199): manda
        sobre lo del tipo, que es solo el defecto. Se vacia al aplicarlo; desde ahi, lo que se ajusta
        es la regla viva.
      */
      const propia = exigenciaAlPublicarSchema.safeParse(activity?.exigenciaAlPublicar ?? null);
      if (propia.success) {
        await this.assignments.setActivityRequirement(actor, {
          activityId,
          scope: audienceRuleSchema.parse({}),
          trigger: propia.data.trigger,
          dueDaysAfterTrigger: propia.data.dueDaysAfterTrigger,
          everyMonths: propia.data.fixedDate ? null : propia.data.everyMonths,
          fixedDate: propia.data.fixedDate,
          recurrenceAnchor: propia.data.recurrenceAnchor ?? 'COMPLETED',
          soloNuevos: propia.data.alcance === 'NUEVOS',
          alcance: propia.data.alcance,
        });
        await this.prisma.scoped.activity.update({ where: { id: activityId }, data: { exigenciaAlPublicar: Prisma.DbNull } });
        return;
      }

      await this.assignments.setActivityRequirement(actor, {
        activityId,
        scope: audienceRuleSchema.parse({}),
        trigger: esInduccionDeIngreso ? 'ON_HIRE' : 'ON_JOIN',
        // El plazo lo decide el TIPO (2026-10-01); sin decidir, 8 dias desde el ingreso o 30 desde
        // ahora. Al ingresar nunca menos de 1 dia: ver `PLAZO_MINIMO_DE_INGRESO`.
        dueDaysAfterTrigger: esInduccionDeIngreso
          ? Math.max(PLAZO_MINIMO_DE_INGRESO, config.data.defaultDueDays ?? PLAZO_INDUCCION_DE_INGRESO)
          : (config.data.defaultDueDays ?? 30),
        // La campaña anual manda: es una obligacion de calendario, no un aniversario por persona.
        everyMonths: config.data.defaultAnnualDate ? null : (config.data.defaultRecurrenceMonths ?? null),
        fixedDate: config.data.defaultAnnualDate ?? null,
        recurrenceAnchor: config.data.defaultRecurrenceAnchor ?? 'COMPLETED',
        soloNuevos: esInduccionDeIngreso,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await this.audit
        .record({
          tenantId: this.prisma.currentTenantId,
          userId: actor.id,
          action: 'AUTO_REQUIREMENT_FAILED',
          resourceType: 'activities',
          resourceId: activityId,
          newValues: { reason },
        })
        .catch(() => undefined);
    }
  }

  /**
   * Crea la version N+1 en BORRADOR a partir de la publicada (copy-on-edit). La publicada NO
   * se toca: sigue siendo lo que vieron quienes ya la cursaron.
   */
  async createNextDraft(actor: AuthUser, activityId: string) {
    const tenantId = this.prisma.currentTenantId;

    const existingDraft = await this.prisma.scoped.activityVersion.findFirst({
      where: { activityId, status: 'DRAFT' },
      select: { id: true, versionNumber: true },
    });
    if (existingDraft) {
      throw new ConflictException({
        code: 'DRAFT_ALREADY_EXISTS',
        message: 'Ya hay una versión en borrador. Edítala o descártala antes de crear otra.',
        versionId: existingDraft.id,
        versionNumber: existingDraft.versionNumber,
      });
    }

    const source = await this.prisma.scoped.activityVersion.findFirst({
      where: { activityId, status: 'PUBLISHED' },
      include: {
        contents: {
          orderBy: { displayOrder: 'asc' },
          // `sourceId` dice si la evaluacion del contenido es la COPIA congelada: la version nueva
          // tiene que volver a apuntar a la EDITABLE para poder tocarse (Decision #87).
          include: { assessment: { select: { sourceId: true } } },
        },
      },
    });
    if (!source) throw new NotFoundException({ code: 'NO_PUBLISHED_VERSION' });

    const last = await this.prisma.scoped.activityVersion.findFirst({
      where: { activityId },
      orderBy: { versionNumber: 'desc' },
      select: { versionNumber: true },
    });

    const draft = await this.prisma.tx(async (tx) => {
      const created = await tx.activityVersion.create({
        data: {
          tenantId,
          activityId,
          versionNumber: (last?.versionNumber ?? source.versionNumber) + 1,
          status: 'DRAFT',
          passingScore: source.passingScore,
          maxAttempts: source.maxAttempts,
          retryWaitHours: source.retryWaitHours,
          estimatedMinutes: source.estimatedMinutes,
          migrationPolicy: source.migrationPolicy,
        },
      });

      for (const content of source.contents) {
        // Las lecciones de la version publicada son inmutables: se clonan como EDITABLES.
        const lessonId =
          content.type === 'LESSON' && content.lessonId
            ? await this.cloneLesson(tx, tenantId, content.lessonId, 'DRAFT')
            : content.lessonId;

        await tx.activityContent.create({
          data: {
            tenantId,
            activityVersionId: created.id,
            type: content.type,
            title: content.title,
            description: content.description,
            displayOrder: content.displayOrder,
            isRequired: content.isRequired,
            config: content.config as Prisma.InputJsonValue,
            lessonId,
            contentPackageId: content.contentPackageId, // los paquetes ya son inmutables
            // La evaluacion vuelve a ser la EDITABLE: una version en borrador tiene que poder
            // tocarse, y la copia congelada de la publicada no se toca (`sourceId` la delata).
            assessmentId: content.assessment?.sourceId ?? content.assessmentId,
            surveyTemplateId: content.surveyTemplateId,
          },
        });
      }
      return created;
    });

    await this.audit.record({
      tenantId,
      userId: actor.id,
      action: 'VERSION_DRAFT_CREATED',
      resourceType: 'activity_versions',
      resourceId: draft.id,
      newValues: { fromVersionId: source.id, versionNumber: draft.versionNumber },
    });
    return draft;
  }

  /** Descarta un borrador (nunca una version publicada). */
  async discardDraft(actor: AuthUser, versionId: string) {
    const draft = await this.assertDraft(versionId);
    const count = await this.prisma.scoped.activityVersion.count({ where: { activityId: draft.activityId } });
    if (count === 1) {
      throw new ConflictException({
        code: 'LAST_VERSION',
        message: 'No se puede descartar la única versión. Elimina o desactiva la actividad.',
      });
    }
    await this.prisma.tx(async (tx) => {
      await tx.activityContent.deleteMany({ where: { activityVersionId: draft.id } });
      await tx.activityVersion.delete({ where: { id: draft.id } });
    });
    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: actor.id,
      action: 'VERSION_DRAFT_DISCARDED',
      resourceType: 'activity_versions',
      resourceId: versionId,
      oldValues: { versionNumber: draft.versionNumber },
    });
    return { ok: true as const };
  }

  /** Lanza si la version no existe o no esta en borrador (protege la inmutabilidad). */
  /**
   * `paraEditar: false` cuando lo que viene detras NO es una edicion (2026-09-22).
   *
   * Esta es la puerta unica por la que pasa todo lo que toca un borrador —los contenidos, el
   * orden, los ajustes de la version— y por eso es el sitio donde se bloquea la edicion **mientras
   * la formacion esta en revision**: puesto aqui no hay forma de olvidarlo en una ruta nueva.
   *
   * Publicar tambien pasa por aqui y NO debe bloquearse: quien publica tiene `catalog:publish`, y
   * publicar algo que estaba en revision es, de hecho, aprobarlo. Por eso el parametro.
   */
  async assertDraft(versionId: string, opciones: { paraEditar?: boolean } = {}) {
    const paraEditar = opciones.paraEditar !== false;
    const version = await this.prisma.scoped.activityVersion.findUnique({ where: { id: versionId } });
    if (!version) throw new NotFoundException({ code: 'VERSION_NOT_FOUND' });
    if (version.status !== 'DRAFT') {
      throw new ConflictException({
        code: 'VERSION_NOT_EDITABLE',
        message: 'Esta versión esta publicada y no se puede modificar. Crea una versión nueva.',
        status: version.status,
      });
    }
    /*
      EN REVISION NO SE TOCA. Sin esto, el traspaso no seria tal: quien la mando podria seguir
      cambiandola mientras el administrador la lee, y lo aprobado no seria lo revisado. Se sale
      pidiendo que la devuelvan —con motivo— o esperando la respuesta.
    */
    if (paraEditar && version.reviewStatus === 'EN_REVISION') {
      throw new ConflictException({
        code: 'VERSION_EN_REVISION',
        message:
          'Esta formación está esperando revisión y no se puede editar. Si hay que cambiarle algo, pide que la devuelvan.',
      });
    }
    /*
      TOCAR UNA APROBADA LA DESAPRUEBA.

      Sin esto, «aprobada» acabaria significando «aprobada hace tres versiones»: se aprueba, se le
      cambia el examen entero, y sigue diciendo que alguien la reviso. El sello tiene que valer por
      lo que se reviso, no por el nombre de la formacion.

      Se hace AQUI, en la puerta unica de edicion, y no en cada ruta que edita algo: repartido por
      diez sitios, el primero que se olvide deja el sello mintiendo. Es la unica escritura de esta
      funcion y por eso queda dicha en voz alta.
    */
    if (paraEditar && version.reviewStatus === 'APROBADA') {
      await this.prisma.scoped.activityVersion.update({
        where: { id: version.id },
        data: { reviewStatus: 'SIN_ENVIAR', reviewedBy: null, reviewedAt: null },
      });
      return { ...version, reviewStatus: 'SIN_ENVIAR' as const, reviewedBy: null, reviewedAt: null };
    }
    return version;
  }

  /** Copia profunda de una leccion (con sus tarjetas) en el estado pedido. */
  private async cloneLesson(
    tx: Prisma.TransactionClient,
    tenantId: string,
    lessonId: string,
    status: 'DRAFT' | 'PUBLISHED',
  ): Promise<string> {
    const source = await tx.lesson.findUniqueOrThrow({
      where: { id: lessonId },
      include: { cards: { orderBy: { displayOrder: 'asc' } } },
    });
    const clone = await tx.lesson.create({
      data: {
        tenantId,
        title: source.title,
        estimatedMinutes: source.estimatedMinutes,
        status,
        createdBy: source.createdBy,
      },
    });
    if (source.cards.length > 0) {
      await tx.lessonCard.createMany({
        data: source.cards.map((card) => ({
          tenantId,
          lessonId: clone.id,
          cardType: card.cardType,
          displayOrder: card.displayOrder,
          payload: card.payload as Prisma.InputJsonValue,
          mediaKey: card.mediaKey,
        })),
      });
    }
    return clone.id;
  }

  /** Un contenido esta completo cuando tiene asignado el material que su tipo exige. */
  private isContentComplete(content: {
    type: string;
    lessonId: string | null;
    contentPackageId: string | null;
    assessmentId: string | null;
    surveyTemplateId: string | null;
    config: Prisma.JsonValue;
  }): boolean {
    const config = (content.config ?? {}) as { externalUrl?: string; href?: string };
    switch (content.type) {
      case 'LESSON':
        return Boolean(content.lessonId);
      case 'VIDEO':
        return Boolean(content.contentPackageId) || Boolean(config.externalUrl);
      case 'PRESENTATION':
      case 'DOCUMENT':
      case 'SCORM':
        return Boolean(content.contentPackageId);
      case 'ASSESSMENT':
        return Boolean(content.assessmentId);
      case 'SURVEY':
        return Boolean(content.surveyTemplateId);
      case 'LINK':
        return Boolean(config.href);
      default:
        return false;
    }
  }

  /** Defaults academicos del tenant (cascada nivel 1). */
  private async tenantDefaults(tx: Prisma.TransactionClient, tenantId: string) {
    const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { settings: true } });
    const settings = tenantSettingsSchema.parse(tenant.settings ?? {});
    return {
      passingScore: settings.passingScoreDefault,
      maxAttempts: settings.maxAttemptsDefault,
      retryWaitHours: settings.retryWaitHours,
    };
  }
}
