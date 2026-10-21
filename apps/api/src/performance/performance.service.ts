import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  BIBLIOTECA_DE_COMPETENCIAS,
  PERSPECTIVAS,
  asignacionManualSchema,
  competencySchema,
  competencyUpdateSchema,
  cycleSchema,
  formSchema,
  importarBibliotecaSchema,
  nominacionSchema,
  reviewSubmitSchema,
} from '@neo-pulse/shared';
import { Prisma } from '@prisma/client';
import { AuditService } from '../common/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from '../common/types.js';
import { libroDeConsolidado } from './performance-xlsx.js';
import {
  PESOS_DE_ANTES,
  calcularNotaPorGrupos,
  esPreguntaAbierta,
  gruposDelSnapshot,
  gruposParaPerspectiva,
  notaDeRespuesta,
  notaFinal,
  planificarEvaluaciones,
  planificarPares,
  planificarColaboradores,
  perspectivasVisibles,
  jefeDe,
  problemasDeReparto,
  repartirFormularios,
  brechaDeAutoevaluacion,
  type EscalaCompetencia,
  type FormularioDelCiclo,
  type GrupoCongelado,
  type Perspectiva,
} from './performance-scoring.js';

/**
 * EVALUACION DE DESEMPENO (Decision #134). Ver `docs/modulos/desempeno.md`.
 *
 * Tres cosas que este servicio NO hace, y son las que definen el modulo:
 *
 *   1. No toca `enrollments`, `assignments` ni `certification_grants`. El cliente pidio que el
 *      desempeno no se mezcle con la capacitacion, y la forma de garantizarlo no es tener cuidado:
 *      es que este archivo no conozca esas tablas.
 *   2. No decide a quien se forma el año que viene. Una competencia puede APUNTAR a la formacion
 *      que la fortalece, y ahi se queda: convertir una nota baja en una obligacion automatica seria
 *      que el sistema decida algo que decide una persona.
 *   3. No deja leer una evaluacion a quien no le toca. La autorizacion es por IDENTIDAD —el
 *      evaluador asignado, o la persona evaluada— y no solo por permiso.
 */
@Injectable()
export class PerformanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─────────────────────────────  COMPETENCIAS  ─────────────────────────────

  listCompetencies() {
    // Se devuelven TAMBIEN las inactivas: la pantalla las filtra. Una competencia retirada tiene
    // que poder verse para reactivarla, y sigue apareciendo en las evaluaciones ya respondidas.
    return this.prisma.scoped.performanceCompetency.findMany({
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async createCompetency(body: unknown, user: AuthUser) {
    const data = competencySchema.parse(body);
    const created = await this.prisma.scoped.performanceCompetency
      .create({
        data: {
          tenantId: this.prisma.currentTenantId,
          code: data.code,
          name: data.name,
          description: data.description ?? null,
          scale: data.scale,
          active: data.active,
          displayOrder: data.displayOrder,
          suggestedActivityId: data.suggestedActivityId ?? null,
        },
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException({ code: 'DUPLICATE_CODE' });
        }
        throw error;
      });

    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_COMPETENCY_CREATED',
      resourceType: 'performance_competencies',
      resourceId: created.id,
      newValues: { code: created.code, name: created.name, scale: created.scale },
    });
    return created;
  }

  async updateCompetency(id: string, body: unknown, user: AuthUser) {
    const data = competencyUpdateSchema.parse(body);
    const existing = await this.prisma.scoped.performanceCompetency.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException({ code: 'COMPETENCY_NOT_FOUND' });

    /*
      LA ESCALA NO SE CAMBIA SI YA SE RESPONDIO.

      Un 4 sobre 5 y un 4 sobre 10 son notas distintas. Cambiar la escala de una competencia con
      respuestas guardadas reescribiria en silencio lo que significan esas respuestas, y nadie lo
      notaria: los numeros siguen ahi, pero ya no quieren decir lo mismo.
    */
    if (data.scale !== undefined && data.scale !== existing.scale) {
      const respondidas = await this.prisma.scoped.performanceAnswer.count({ where: { competencyId: id } });
      if (respondidas > 0) {
        throw new ConflictException({ code: 'SCALE_LOCKED', answers: respondidas });
      }
    }

    const updated = await this.prisma.scoped.performanceCompetency.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.scale !== undefined && { scale: data.scale }),
        ...(data.active !== undefined && { active: data.active }),
        ...(data.displayOrder !== undefined && { displayOrder: data.displayOrder }),
        ...(data.suggestedActivityId !== undefined && { suggestedActivityId: data.suggestedActivityId }),
      },
    });

    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_COMPETENCY_UPDATED',
      resourceType: 'performance_competencies',
      resourceId: id,
      oldValues: existing,
      newValues: updated,
    });
    return updated;
  }

  // ─────────────────────────────  FORMULARIOS  ─────────────────────────────

  listForms() {
    return this.prisma.scoped.performanceForm.findMany({
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
      include: {
        items: { include: { competency: true }, orderBy: { displayOrder: 'asc' } },
        groups: {
          orderBy: { displayOrder: 'asc' },
          include: { items: { include: { competency: true }, orderBy: { displayOrder: 'asc' } } },
        },
        jobTitles: { include: { jobTitle: { select: { id: true, name: true } } } },
        jobLevels: { include: { jobLevel: { select: { id: true, name: true } } } },
        // La base con SUS competencias: la pantalla tiene que poder enseñar las heredadas sin
        // pedirlas aparte, y la vista previa las pinta junto a las propias.
        base: {
          select: {
            id: true,
            name: true,
            items: {
              select: { competencyId: true, weight: true, competency: true },
              orderBy: { displayOrder: 'asc' },
            },
            groups: {
              orderBy: { displayOrder: 'asc' },
              include: { items: { include: { competency: true }, orderBy: { displayOrder: 'asc' } } },
            },
          },
        },
        _count: { select: { cycleForms: true, derivados: true } },
        // En que campañas se uso, con su fecha: para filtrar los modelos por año (2026-10-21).
        cycleForms: { select: { cycle: { select: { startsAt: true } } } },
      },
    });
  }

  async saveForm(id: string | null, body: unknown, user: AuthUser) {
    const data = formSchema.parse(body);
    const tenantId = this.prisma.currentTenantId;

    /*
      UN FORMULARIO EN USO NO SE REESCRIBE.

      En cuanto un ciclo lo abrio, cambiarle las competencias cambiaria la pregunta bajo respuestas
      ya dadas. El ciclo guarda su propia copia congelada (`formSnapshot`) y por eso lo abierto no
      se rompe — pero editar el original haria que el proximo ciclo y el anterior se llamen igual y
      no lo sean. Se duplica y se edita la copia.
    */
    if (id) {
      const enUso = await this.prisma.scoped.performanceCycleForm.count({
        where: { formId: id, cycle: { status: { in: ['OPEN', 'CLOSED'] } } },
      });
      if (enUso > 0) throw new ConflictException({ code: 'FORM_IN_USE', cycles: enUso });
    }

    /*
      CON GRUPOS, LA LISTA DE COMPETENCIAS SALE DE LOS GRUPOS (2026-10-15). Se aplanan en el orden en
      que se leen —grupo a grupo— y esa lista es la que se valida y se guarda: asi la regla de «no
      repetir lo que ya trae la base» sirve igual para los modelos de antes y los de ahora.
    */
    const conGrupos = data.groups.length > 0;
    const planos = conGrupos
      ? data.groups.flatMap((grupo, indiceGrupo) =>
          grupo.items.map((item) => ({ ...item, indiceGrupo })),
        )
      : data.items.map((item) => ({ ...item, indiceGrupo: null as number | null }));
    if (planos.length === 0) throw new BadRequestException({ code: 'FORM_WITHOUT_COMPETENCIES' });

    const competencias = await this.prisma.scoped.performanceCompetency.findMany({
      where: { id: { in: planos.map((item) => item.competencyId) } },
      select: { id: true },
    });
    if (competencias.length !== new Set(planos.map((item) => item.competencyId)).size) {
      throw new BadRequestException({ code: 'COMPETENCY_NOT_FOUND' });
    }

    /*
      LA BASE: UN SOLO NIVEL, Y SIN REPETIR (Decision #141).

      Tres cosas que no pueden pasar y que aqui se cortan:

      - Heredar de si mismo, o de un formulario que a su vez hereda. Una cadena de plantillas es
        imposible de leer en pantalla y de explicar a quien la configura una vez al año.
      - Ser base Y heredar a la vez: si de este formulario ya cuelgan otros, no puede colgar el.
      - Repetir en el cargo una competencia que ya viene de la base. Se preguntaria dos veces la
        misma cosa en la misma evaluacion, y ademas contaria doble en la nota.
    */
    let base: { id: string; baseFormId: string | null; items: { competencyId: string }[] } | null = null;
    if (data.baseFormId) {
      if (data.baseFormId === id) throw new BadRequestException({ code: 'BASE_IS_ITSELF' });
      base = await this.prisma.scoped.performanceForm.findUnique({
        where: { id: data.baseFormId },
        select: { id: true, baseFormId: true, items: { select: { competencyId: true } } },
      });
      if (!base) throw new BadRequestException({ code: 'BASE_NOT_FOUND' });
      if (base.baseFormId) throw new ConflictException({ code: 'BASE_CHAIN' });

      if (id) {
        const derivados = await this.prisma.scoped.performanceForm.count({ where: { baseFormId: id } });
        if (derivados > 0) throw new ConflictException({ code: 'IS_ALREADY_BASE', forms: derivados });
      }

      const heredadas = new Set(base.items.map((item) => item.competencyId));
      const repetida = planos.find((item) => heredadas.has(item.competencyId));
      if (repetida) {
        throw new ConflictException({ code: 'COMPETENCY_IN_BASE', competencyId: repetida.competencyId });
      }
    }

    // Se reemplaza la lista entera dentro de UNA transaccion: un formulario a medias —con las
    // competencias viejas borradas y las nuevas sin escribir— no puede existir ni un instante.
    const form = await this.prisma.scoped.$transaction(async (tx) => {
      const guardado = id
        ? await tx.performanceForm.update({
            where: { id },
            data: {
              name: data.name,
              description: data.description ?? null,
              instructions: data.instructions ?? null,
              active: data.active,
              baseFormId: data.baseFormId,
            },
          })
        : await tx.performanceForm.create({
            data: {
              tenantId,
              name: data.name,
              description: data.description ?? null,
              instructions: data.instructions ?? null,
              active: data.active,
              baseFormId: data.baseFormId,
            },
          });

      // Los items primero: cuelgan de los grupos, y borrar los grupos se los llevaria en cascada.
      await tx.performanceFormItem.deleteMany({ where: { formId: guardado.id } });
      await tx.performanceFormGroup.deleteMany({ where: { formId: guardado.id } });

      const grupoIds: string[] = [];
      for (const [indice, grupo] of data.groups.entries()) {
        const creado = await tx.performanceFormGroup.create({
          data: {
            tenantId,
            formId: guardado.id,
            name: grupo.name,
            description: grupo.description ?? null,
            weight: grupo.weight,
            displayOrder: indice,
            grades: grupo.grades as unknown as Prisma.InputJsonValue,
            commentMode: grupo.commentMode,
            perspectives: grupo.perspectives,
          },
        });
        grupoIds.push(creado.id);
      }

      await tx.performanceFormItem.createMany({
        data: planos.map((item, indice) => ({
          tenantId,
          formId: guardado.id,
          competencyId: item.competencyId,
          groupId: item.indiceGrupo === null ? null : grupoIds[item.indiceGrupo],
          weight: item.weight,
          displayOrder: indice,
        })),
      });

      await tx.performanceFormJobTitle.deleteMany({ where: { formId: guardado.id } });
      if (data.jobTitleIds.length > 0) {
        await tx.performanceFormJobTitle.createMany({
          data: data.jobTitleIds.map((jobTitleId) => ({ tenantId, formId: guardado.id, jobTitleId })),
        });
      }

      await tx.performanceFormJobLevel.deleteMany({ where: { formId: guardado.id } });
      if (data.jobLevelIds.length > 0) {
        await tx.performanceFormJobLevel.createMany({
          data: data.jobLevelIds.map((jobLevelId) => ({ tenantId, formId: guardado.id, jobLevelId })),
        });
      }

      return guardado;
    });

    await this.audit.record({
      tenantId,
      userId: user.id,
      action: id ? 'PERFORMANCE_FORM_UPDATED' : 'PERFORMANCE_FORM_CREATED',
      resourceType: 'performance_forms',
      resourceId: form.id,
      newValues: {
        name: form.name,
        grupos: data.groups.length,
        competencias: planos.length,
        cargos: data.jobTitleIds.length,
        niveles: data.jobLevelIds.length,
      },
    });
    return form;
  }

  /**
   * BORRAR UN MODELO que nunca se uso. Uno que ya uso una campaña no se borra: se desactiva, porque
   * la campaña lo nombra y su evidencia tiene que poder decir con que se evaluo.
   */
  async deleteForm(id: string, user: AuthUser) {
    const usos = await this.prisma.scoped.performanceCycleForm.count({ where: { formId: id } });
    if (usos > 0) throw new ConflictException({ code: 'FORM_IN_USE', cycles: usos });
    const derivados = await this.prisma.scoped.performanceForm.count({ where: { baseFormId: id } });
    if (derivados > 0) throw new ConflictException({ code: 'IS_ALREADY_BASE', forms: derivados });
    await this.prisma.scoped.performanceForm.delete({ where: { id } });
    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_FORM_DELETED',
      resourceType: 'performance_forms',
      resourceId: id,
    });
    return { ok: true as const };
  }

  // ─────────────────────────────  BIBLIOTECA  ─────────────────────────────

  /**
   * TRAER COMPETENCIAS DE LA BIBLIOTECA DE LA PLATAFORMA a la propia (2026-10-15).
   *
   * Se COPIAN: desde ese momento son de la empresa y las edita como quiera. Las que ya tiene con el
   * mismo codigo no se duplican ni se pisan —puede haberlas editado—; se devuelven tal cual, para que
   * la pantalla pueda añadirlas al grupo igual.
   */
  async importLibrary(body: unknown, user: AuthUser) {
    const { codes } = importarBibliotecaSchema.parse(body);
    const tenantId = this.prisma.currentTenantId;
    const elegidas = BIBLIOTECA_DE_COMPETENCIAS.filter((competencia) => codes.includes(competencia.code));
    if (elegidas.length === 0) throw new BadRequestException({ code: 'LIBRARY_EMPTY_SELECTION' });

    const existentes = await this.prisma.scoped.performanceCompetency.findMany({
      where: { code: { in: elegidas.map((competencia) => competencia.code) } },
    });
    const yaEstan = new Set(existentes.map((competencia) => competencia.code));
    const nuevas = elegidas.filter((competencia) => !yaEstan.has(competencia.code));

    if (nuevas.length > 0) {
      await this.prisma.scoped.performanceCompetency.createMany({
        data: nuevas.map((competencia) => ({
          tenantId,
          code: competencia.code,
          name: competencia.name,
          description: competencia.description,
          scale: 'ONE_TO_FIVE' as const,
        })),
        skipDuplicates: true,
      });
      await this.audit.record({
        tenantId,
        userId: user.id,
        action: 'PERFORMANCE_LIBRARY_IMPORTED',
        resourceType: 'performance_competencies',
        newValues: { codes: nuevas.map((competencia) => competencia.code) },
      });
    }

    return this.prisma.scoped.performanceCompetency.findMany({
      where: { code: { in: elegidas.map((competencia) => competencia.code) } },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * ELIMINAR UNA COMPETENCIA de la biblioteca propia (2026-10-15, pedido del cliente). Solo si nadie
   * la usa: ni un modelo ni una respuesta. Si ya se respondio, es evidencia de lo que se pregunto, y
   * si esta en un modelo, borrarla le cambiaria el contenido en silencio. En esos casos se desactiva.
   */
  async deleteCompetency(id: string, user: AuthUser) {
    const existente = await this.prisma.scoped.performanceCompetency.findUnique({ where: { id } });
    if (!existente) throw new NotFoundException({ code: 'COMPETENCY_NOT_FOUND' });
    const [enModelos, respuestas] = await Promise.all([
      this.prisma.scoped.performanceFormItem.count({ where: { competencyId: id } }),
      this.prisma.scoped.performanceAnswer.count({ where: { competencyId: id } }),
    ]);
    if (enModelos > 0 || respuestas > 0) {
      throw new ConflictException({ code: 'COMPETENCY_IN_USE', modelos: enModelos, respuestas });
    }
    await this.prisma.scoped.performanceCompetency.delete({ where: { id } });
    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_COMPETENCY_DELETED',
      resourceType: 'performance_competencies',
      resourceId: id,
      oldValues: { code: existente.code, name: existente.name },
    });
    return { ok: true as const };
  }

  /** Duplicar una competencia propia: misma descripcion y escala, codigo nuevo. */
  async duplicateCompetency(id: string, user: AuthUser) {
    const original = await this.prisma.scoped.performanceCompetency.findUnique({ where: { id } });
    if (!original) throw new NotFoundException({ code: 'COMPETENCY_NOT_FOUND' });
    const base = original.code.slice(0, 26);
    for (let n = 2; n < 100; n += 1) {
      const code = `${base}_${n}`;
      const libre = !(await this.prisma.scoped.performanceCompetency.findFirst({ where: { code }, select: { id: true } }));
      if (!libre) continue;
      return this.createCompetency(
        {
          code,
          name: `${original.name} (copia)`.slice(0, 120),
          description: original.description,
          scale: original.scale,
          suggestedActivityId: original.suggestedActivityId,
        },
        user,
      );
    }
    throw new ConflictException({ code: 'DUPLICATE_CODE' });
  }

  // ─────────────────────────────  CICLOS  ─────────────────────────────

  /**
   * LAS CAMPAÑAS, CON SUS CIFRAS DENTRO (2026-09-09).
   *
   * Antes devolvia solo `_count.reviews` —cuantas evaluaciones se generaron— y las cifras que de
   * verdad se miran —cuantas se entregaron y con que promedio— vivian **solo** dentro del
   * consolidado, detras de un boton. El cliente lo dijo asi: *«ya se ejecuto, pero donde se ve
   * seguimiento, datos, metricas»*. Estaban; no estaban A LA VISTA, que para el que mira es lo
   * mismo que no estar.
   *
   * Se cuentan con `resumirEvaluaciones`, el MISMO metodo del consolidado y del Excel: tres sitios
   * que dicen cuantas van entregadas tienen que decir el mismo numero, y la unica forma de
   * garantizarlo es que lo calcule uno solo.
   *
   * El coste es una consulta agregada por campaña, no traerse las evaluaciones: con 900 personas,
   * cargar la lista de ciclos no puede significar cargar 900 filas por cada una.
   */
  async listCycles() {
    const cycles = await this.prisma.scoped.performanceCycle.findMany({
      orderBy: { startsAt: 'desc' },
      include: {
        forms: {
          orderBy: { displayOrder: 'asc' },
          select: { id: true, formId: true, form: { select: { id: true, name: true } } },
        },
        _count: { select: { reviews: true } },
      },
    });
    if (cycles.length === 0) return [];

    const reviews = await this.prisma.scoped.performanceReview.findMany({
      // Las propuestas sin aprobar todavia no son evaluaciones: no cuentan en nada.
      where: { cycleId: { in: cycles.map((cycle) => cycle.id) }, status: { not: 'PROPOSED' } },
      select: { cycleId: true, status: true, score: true, signedAt: true },
    });

    return cycles.map((cycle) => ({
      ...cycle,
      cifras: resumirEvaluaciones(reviews.filter((review) => review.cycleId === cycle.id)),
    }));
  }

  /**
   * CREAR LA CAMPANA con sus formularios (Decision #139).
   *
   * El reparto se comprueba AQUI y no solo al abrir: dos formularios que se pelean el mismo cargo
   * es un error de configuracion, y descubrirlo al pulsar «Abrir» es descubrirlo con prisa y con la
   * campaña ya anunciada.
   */
  async createCycle(body: unknown, user: AuthUser) {
    const data = cycleSchema.parse(body);
    const tenantId = this.prisma.currentTenantId;
    const formIds = [...new Set(data.formIds)];

    const formularios = await this.prisma.scoped.performanceForm.findMany({
      where: { id: { in: formIds } },
      select: {
        id: true,
        name: true,
        jobTitles: { select: { jobTitleId: true } },
        jobLevels: { select: { jobLevelId: true } },
      },
    });
    if (formularios.length !== formIds.length) throw new BadRequestException({ code: 'FORM_NOT_FOUND' });

    this.exigirRepartoPosible(
      formularios.map((formulario) => ({
        cycleFormId: formulario.id,
        jobTitleIds: formulario.jobTitles.map((fila) => fila.jobTitleId),
        jobLevelIds: formulario.jobLevels.map((fila) => fila.jobLevelId),
      })),
    );

    // Sin autoevaluacion, su peso no significa nada: se guarda en 0 para que nadie lo lea despues
    // como si hubiera contado.
    const pesos = { ...data.perspectiveWeights, ...(data.selfEvaluation ? {} : { SELF: 0 }) };

    const created = await this.prisma.scoped.performanceCycle.create({
      data: {
        tenantId,
        name: data.name,
        startsAt: new Date(data.startsAt),
        endsAt: new Date(data.endsAt),
        selfEvaluation: data.selfEvaluation,
        visibleToEmployee: data.visibleToEmployee,
        requiresSignature: data.requiresSignature,
        perspectiveWeights: pesos as Prisma.InputJsonValue,
        isTest: data.isTest,
        managerSeesSelf: data.selfEvaluation && data.managerSeesSelf,
        peerCount: data.peerCount,
        directReportCount: data.directReportCount,
        clientMode: data.clientMode,
        clientMin: data.clientMin,
        clientMax: data.clientMax,
        anonymityMin: data.anonymityMin,
        createdBy: user.id,
        // El orden en que se eligieron: es el que veran el consolidado y la pantalla.
        forms: { create: formIds.map((formId, indice) => ({ tenantId, formId, displayOrder: indice })) },
      },
      include: { forms: { select: { id: true, formId: true } } },
    });

    await this.audit.record({
      tenantId,
      userId: user.id,
      action: 'PERFORMANCE_CYCLE_CREATED',
      resourceType: 'performance_cycles',
      resourceId: created.id,
      newValues: { name: created.name, formularios: formIds.length },
    });
    return created;
  }

  /**
   * Lo que hace IMPOSIBLE repartir, dicho antes de repartir.
   *
   * Con dos formularios reclamando el mismo cargo, o con dos generales, a quien le toca cual lo
   * decidiria el orden de la consulta. Eso no se resuelve eligiendo uno: se para y se dice cual es
   * el choque, que es lo unico que permite arreglarlo.
   */
  private exigirRepartoPosible(formularios: FormularioDelCiclo[]) {
    const problemas = problemasDeReparto(formularios);
    if (problemas.cargosSolapados.length > 0) {
      throw new ConflictException({ code: 'JOB_TITLES_OVERLAP', jobTitleIds: problemas.cargosSolapados });
    }
    if (problemas.nivelesSolapados.length > 0) {
      throw new ConflictException({ code: 'JOB_LEVELS_OVERLAP', jobLevelIds: problemas.nivelesSolapados });
    }
    if (problemas.generales > 1) {
      throw new ConflictException({ code: 'TOO_MANY_GENERAL_FORMS', forms: problemas.generales });
    }
  }

  /**
   * LO QUE PASARIA AL ABRIR, sin abrir (2026-10-15).
   *
   * Abrir es irreversible, y lo que sale mal al abrir —gente sin jefe, cargos sin nivel, un modelo
   * que nadie reclama— se arregla en Configuracion, ANTES. Esta es la misma cuenta que hace `abrir`,
   * sin escribir nada: lo que se ve aqui es lo que pasara.
   */
  async previewCycle(id: string) {
    const plan = await this.planificarCampana(id);
    const porFormulario = new Map<string, number>();
    for (const evaluacion of plan.evaluaciones) {
      porFormulario.set(evaluacion.cycleFormId, (porFormulario.get(evaluacion.cycleFormId) ?? 0) + 1);
    }
    const nombres = await this.nombresDePersonas([
      ...plan.sinEvaluador.map((fila) => fila.userId),
      ...plan.sinFormulario.map((fila) => fila.userId),
    ]);
    return {
      isTest: plan.cycle.isTest,
      evaluaciones: plan.evaluaciones.length,
      personas: new Set(plan.evaluaciones.map((evaluacion) => evaluacion.subjectUserId)).size,
      porFormulario: plan.cycle.forms.map((cycleForm) => ({
        cycleFormId: cycleForm.id,
        name: cycleForm.form.name,
        evaluaciones: porFormulario.get(cycleForm.id) ?? 0,
      })),
      sinEvaluador: plan.sinEvaluador.map((fila) => ({ ...fila, nombre: nombres.get(fila.userId) ?? null })),
      sinFormulario: plan.sinFormulario.map((fila) => ({ ...fila, nombre: nombres.get(fila.userId) ?? null })),
      pares: plan.pares,
      colaboradores: plan.colaboradores,
    };
  }

  /**
   * ABRIR EL CICLO: congelar LOS formularios y generar las evaluaciones.
   *
   * Es el momento irreversible del modulo, como publicar una version de contenido. A partir de
   * aqui, cambiar un formulario ya no afecta a este ciclo: lo que se pregunto queda escrito.
   *
   * Cada persona recibe el formulario de su cargo o de su nivel (Decision #139, 2026-10-15), y se
   * devuelven DOS listas de quienes se quedan fuera: a quien no se le pudo asignar jefe y a quien
   * ningun formulario reclama. Abrir en silencio dejando cuarenta personas fuera es como se descubre
   * en diciembre que media empresa no fue evaluada.
   *
   * UNA CAMPAÑA DE PRUEBA abre sin generar nada: sus evaluaciones se asignan a mano, a las personas
   * que se quiera, para ver como funciona sin avisar a toda la empresa.
   */
  async openCycle(id: string, user: AuthUser) {
    const tenantId = this.prisma.currentTenantId;
    const { cycle, congelados, evaluaciones: planeadas, sinEvaluador, sinFormulario } =
      await this.planificarCampana(id);
    if (cycle.status !== 'DRAFT') throw new ConflictException({ code: 'CYCLE_ALREADY_OPEN' });

    const evaluaciones = cycle.isTest ? [] : planeadas;

    /*
      ABRIR UNA CAMPANA QUE NO GENERA NADA NO ES ABRIRLA.

      Pasa cuando ningun cargo de la empresa encaja con los formularios elegidos, o cuando nadie
      tiene responsable de area y el ciclo no lleva autoevaluacion. Abrir es irreversible: dejarlo
      pasar convierte un error de configuracion en una campaña vacia que ya no se puede corregir.
      La de PRUEBA es la excepcion: nace vacia a proposito.
    */
    if (evaluaciones.length === 0 && !cycle.isTest) {
      throw new BadRequestException({
        code: 'NO_EVALUATIONS',
        sinFormulario: sinFormulario.length,
        sinEvaluador: sinEvaluador.length,
      });
    }

    await this.prisma.scoped.$transaction(async (tx) => {
      for (const congelado of congelados) {
        await tx.performanceCycleForm.update({
          where: { id: congelado.cycleFormId },
          data: { formSnapshot: congelado.formSnapshot as unknown as Prisma.InputJsonValue },
        });
      }
      await tx.performanceCycle.update({
        where: { id },
        data: { status: 'OPEN', openedAt: new Date() },
      });
      if (evaluaciones.length > 0) {
        await tx.performanceReview.createMany({
          data: evaluaciones.map((evaluacion) => ({
            tenantId,
            cycleId: id,
            cycleFormId: evaluacion.cycleFormId,
            subjectUserId: evaluacion.subjectUserId,
            evaluatorUserId: evaluacion.evaluatorUserId,
            reviewerRole: evaluacion.reviewerRole,
          })),
          skipDuplicates: true,
        });
      }
    });

    await this.audit.record({
      tenantId,
      userId: user.id,
      action: 'PERFORMANCE_CYCLE_OPENED',
      resourceType: 'performance_cycles',
      resourceId: id,
      newValues: {
        evaluaciones: evaluaciones.length,
        formularios: congelados.length,
        sinEvaluador: sinEvaluador.length,
        sinFormulario: sinFormulario.length,
        prueba: cycle.isTest,
      },
    });

    // Se avisa a cada evaluador UNA vez, no una por evaluacion: un jefe con veinte personas a cargo
    // recibiria veinte correos identicos y dejaria de leerlos.
    const cuantas = new Map<string, number>();
    for (const evaluacion of evaluaciones) {
      cuantas.set(evaluacion.evaluatorUserId, (cuantas.get(evaluacion.evaluatorUserId) ?? 0) + 1);
    }
    const gente = cuantas.size
      ? await this.prisma.scoped.user.findMany({
          where: { id: { in: [...cuantas.keys()] } },
          select: { id: true, email: true },
        })
      : [];
    for (const quien of gente) {
      const total = cuantas.get(quien.id) ?? 0;
      await this.notifications.notify(tenantId, {
        eventType: 'PERFORMANCE_CYCLE_OPENED',
        recipientUserId: quien.id,
        recipientEmail: quien.email,
        subject: `${cycle.name}: tienes ${total} evaluacion${total === 1 ? '' : 'es'} por responder`,
        body: `El ciclo ${cycle.name} esta abierto hasta el ${cycle.endsAt.toLocaleDateString('es-CO')}.`,
        referenceType: 'performance_cycles',
        referenceId: id,
      });
    }

    return {
      evaluaciones: evaluaciones.length,
      sinEvaluador: cycle.isTest ? [] : sinEvaluador,
      sinFormulario: cycle.isTest ? [] : sinFormulario,
      prueba: cycle.isTest,
    };
  }

  /**
   * LA CUENTA DE UNA CAMPAÑA: que modelo le toca a cada quien, quien lo califica y que se congela.
   * La usan la revision previa y la apertura, para que lo que se ve antes sea lo que pasa despues.
   */
  private async planificarCampana(id: string) {
    const cycle = await this.prisma.scoped.performanceCycle.findUnique({
      where: { id },
      include: {
        forms: {
          orderBy: { displayOrder: 'asc' },
          include: {
            form: {
              include: {
                items: { include: { competency: true }, orderBy: { displayOrder: 'asc' } },
                groups: {
                  orderBy: { displayOrder: 'asc' },
                  include: { items: { include: { competency: true }, orderBy: { displayOrder: 'asc' } } },
                },
                jobTitles: { select: { jobTitleId: true } },
                jobLevels: { select: { jobLevelId: true } },
                // Las comunes heredadas (Decision #141): entran en la copia congelada delante de
                // las del cargo.
                base: {
                  select: {
                    name: true,
                    items: {
                      select: { competencyId: true, weight: true, competency: true },
                      orderBy: { displayOrder: 'asc' },
                    },
                    groups: {
                      orderBy: { displayOrder: 'asc' },
                      include: { items: { include: { competency: true }, orderBy: { displayOrder: 'asc' } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!cycle) throw new NotFoundException({ code: 'CYCLE_NOT_FOUND' });
    if (cycle.forms.length === 0) throw new BadRequestException({ code: 'CYCLE_WITHOUT_FORMS' });

    /*
      LA COPIA CONGELADA, POR GRUPOS (2026-10-15).

      Primero los grupos de la base (las comunes de la empresa, Decision #141), despues los propios.
      Un formulario de los de antes —sin grupos— se congela como UN grupo sin grados, con su nombre,
      que es exactamente lo que era: el resto del modulo lee una sola forma.
    */
    type ConGrupos = {
      name: string;
      items: { competencyId: string; weight: number; competency: { name: string; description: string | null; scale: string } }[];
      groups: {
        name: string;
        description: string | null;
        weight: number;
        grades: Prisma.JsonValue;
        commentMode: 'OFF' | 'OPTIONAL' | 'REQUIRED';
        perspectives: Perspectiva[];
        items: { competencyId: string; weight: number; competency: { name: string; description: string | null; scale: string } }[];
      }[];
    };
    const item = (fila: ConGrupos['items'][number]) => ({
      competencyId: fila.competencyId,
      name: fila.competency.name,
      description: fila.competency.description,
      scale: fila.competency.scale as EscalaCompetencia,
      weight: fila.weight,
    });
    const gruposDe = (form: ConGrupos): GrupoCongelado[] =>
      form.groups.length > 0
        ? form.groups.map((grupo) => ({
            name: grupo.name,
            description: grupo.description,
            weight: grupo.weight,
            grades: grupo.grades as unknown as GrupoCongelado['grades'],
            commentMode: grupo.commentMode,
            perspectives: grupo.perspectives,
            items: grupo.items.map(item),
          }))
        : form.items.length > 0
          ? gruposDelSnapshot({ name: form.name, items: form.items.map(item) })
          : [];

    const congelados = cycle.forms.map((cycleForm) => {
      const grupos = [
        ...(cycleForm.form.base ? gruposDe(cycleForm.form.base as unknown as ConGrupos) : []),
        ...gruposDe(cycleForm.form as unknown as ConGrupos),
      ];
      return {
        cycleFormId: cycleForm.id,
        nombre: cycleForm.form.name,
        formSnapshot: {
          version: 2,
          formId: cycleForm.form.id,
          name: cycleForm.form.name,
          instructions: cycleForm.form.instructions,
          groups: grupos,
          // La lista plana de siempre: la siguen leyendo el analisis y quien lea una campaña vieja.
          items: grupos.flatMap((grupo) => grupo.items),
        },
      };
    });

    // Se dice CUAL esta vacio: con varios formularios, "el formulario esta vacio" no basta para
    // saber cual hay que ir a arreglar.
    const vacio = congelados.find((congelado) => congelado.formSnapshot.items.length === 0);
    if (vacio) throw new BadRequestException({ code: 'FORM_EMPTY', form: vacio.nombre });

    const delCiclo: FormularioDelCiclo[] = cycle.forms.map((cycleForm) => ({
      cycleFormId: cycleForm.id,
      jobTitleIds: cycleForm.form.jobTitles.map((fila) => fila.jobTitleId),
      jobLevelIds: cycleForm.form.jobLevels.map((fila) => fila.jobLevelId),
    }));
    // Los cargos pueden haber cambiado entre crear el ciclo y abrirlo: se comprueba otra vez.
    this.exigirRepartoPosible(delCiclo);

    /*
      SE MIRA A TODA LA EMPRESA, y a quien no cubre ningun formulario se le dice. Filtrar de entrada
      por los cargos declarados dejaria fuera EN SILENCIO a quien no encaje.
    */
    const personas = await this.prisma.scoped.user.findMany({
      where: { active: true, deletedAt: null },
      select: { id: true, areaId: true, jobTitleId: true, managerUserId: true, jobTitle: { select: { jobLevelId: true } } },
    });
    if (personas.length === 0 && !cycle.isTest) throw new BadRequestException({ code: 'NO_PEOPLE' });

    const { asignaciones, sinFormulario } = repartirFormularios(
      personas.map((persona) => ({
        userId: persona.id,
        jobTitleId: persona.jobTitleId,
        jobLevelId: persona.jobTitle?.jobLevelId ?? null,
      })),
      delCiclo,
    );

    const areas = await this.prisma.scoped.area.findMany({
      select: { id: true, parentId: true, responsibleUserId: true },
    });
    const responsablePorArea = new Map(
      areas.filter((area) => area.responsibleUserId).map((area) => [area.id, area.responsibleUserId as string]),
    );
    const padrePorArea = new Map(areas.map((area) => [area.id, area.parentId]));

    const { evaluaciones, sinEvaluador } = planificarEvaluaciones(
      personas.flatMap((persona) => {
        const cycleFormId = asignaciones.get(persona.id);
        // Quien no encajo en ningun formulario ya esta contado en sinFormulario: no se le fabrica
        // una evaluacion con el primero que hubiera a mano.
        return cycleFormId
          ? [{
              userId: persona.id,
              areaId: persona.areaId,
              jobTitleId: persona.jobTitleId,
              managerUserId: persona.managerUserId,
              cycleFormId,
            }]
          : [];
      }),
      responsablePorArea,
      { autoevaluacion: cycle.selfEvaluation, padrePorArea },
    );

    /*
      LOS PARES (2026-10-19), si la campaña los pide. Solo con los modelos que tienen ALGUN grupo que
      califiquen los pares: generar una evaluacion de par sobre un modelo donde «Par» no ve ningun
      grupo seria pedirle a alguien que entregue un formulario vacio.
    */
    const conGruposDePar = new Set(
      congelados
        .filter((congelado) => congelado.formSnapshot.groups.some((grupo) => grupo.perspectives.includes('PEER') && grupo.items.length > 0))
        .map((congelado) => congelado.cycleFormId),
    );
    const pares =
      cycle.peerCount > 0
        ? planificarPares(
            personas.flatMap((persona) => {
              const cycleFormId = asignaciones.get(persona.id);
              return cycleFormId && conGruposDePar.has(cycleFormId)
                ? [{ userId: persona.id, areaId: persona.areaId, jobLevelId: persona.jobTitle?.jobLevelId ?? null, jobTitleId: persona.jobTitleId, cycleFormId }]
                : [];
            }),
            cycle.peerCount,
          )
        : { evaluaciones: [], sinPares: [] };
    evaluaciones.push(...pares.evaluaciones);

    /*
      LOS COLABORADORES (270°, 2026-10-20), si la campaña los pide: quienes tienen a cada persona como
      jefe la califican a ella. El jefe de cada quien sale de la MISMA regla que decide quien califica
      a quien, asi que no hay una segunda fuente de verdad. Solo con modelos que tengan algun grupo con
      «Colaborador» en Visibilidad.
    */
    const conGruposDeColaborador = new Set(
      congelados
        .filter((congelado) => congelado.formSnapshot.groups.some((grupo) => grupo.perspectives.includes('DIRECT_REPORT') && grupo.items.length > 0))
        .map((congelado) => congelado.cycleFormId),
    );
    const colaboradores =
      cycle.directReportCount > 0
        ? planificarColaboradores(
            personas.map((persona) => {
              const resultado = jefeDe(
                { userId: persona.id, areaId: persona.areaId, managerUserId: persona.managerUserId },
                responsablePorArea,
                padrePorArea,
              );
              const cycleFormId = asignaciones.get(persona.id) ?? null;
              return {
                userId: persona.id,
                jefe: 'jefe' in resultado ? resultado.jefe : null,
                cycleFormId: cycleFormId && conGruposDeColaborador.has(cycleFormId) ? cycleFormId : null,
              };
            }),
            cycle.directReportCount,
          )
        : [];
    evaluaciones.push(...colaboradores);

    return {
      cycle,
      congelados,
      evaluaciones,
      sinEvaluador,
      sinFormulario,
      asignaciones,
      colaboradores: {
        evaluaciones: colaboradores.length,
        modelosSinGrupoDeColaborador:
          cycle.directReportCount > 0 ? congelados.filter((congelado) => !conGruposDeColaborador.has(congelado.cycleFormId)).map((congelado) => congelado.nombre) : [],
      },
      pares: {
        evaluaciones: pares.evaluaciones.length,
        sinPares: pares.sinPares.length,
        modelosSinGrupoDePar: cycle.peerCount > 0 ? congelados.filter((congelado) => !conGruposDePar.has(congelado.cycleFormId)).map((congelado) => congelado.nombre) : [],
      },
    };
  }

  /**
   * ASIGNAR UNA EVALUACION A MANO (2026-10-15).
   *
   * Tres usos, y los tres hacian falta: la campaña de PRUEBA —elegir a tres personas y ver el
   * recorrido entero—; la EXCEPCION de una campaña real —quien entro despues de abrir, quien dirige
   * un area sin area madre—; y los PARES Y CLIENTES del 360, que el reparto automatico todavia no
   * genera.
   *
   * Solo con la campaña ABIERTA: antes no hay copia congelada que responder, y cerrada ya no se
   * responde nada.
   */
  async assignManually(cycleId: string, body: unknown, user: AuthUser) {
    const data = asignacionManualSchema.parse(body);
    const tenantId = this.prisma.currentTenantId;
    const cycle = await this.prisma.scoped.performanceCycle.findUnique({ where: { id: cycleId } });
    if (!cycle) throw new NotFoundException({ code: 'CYCLE_NOT_FOUND' });
    if (cycle.status !== 'OPEN') throw new ConflictException({ code: 'CYCLE_NOT_OPEN' });

    const gente = await this.prisma.scoped.user.findMany({
      where: { id: { in: [data.subjectUserId, data.evaluatorUserId] }, active: true, deletedAt: null },
      select: { id: true, email: true },
    });
    if (gente.length !== new Set([data.subjectUserId, data.evaluatorUserId]).size) {
      throw new BadRequestException({ code: 'PERSON_NOT_FOUND' });
    }

    // Sin modelo elegido, el que le toca por cargo o nivel: la misma regla que al abrir.
    let cycleFormId = data.cycleFormId ?? null;
    if (cycleFormId) {
      const delCiclo = await this.prisma.scoped.performanceCycleForm.count({ where: { id: cycleFormId, cycleId } });
      if (delCiclo === 0) throw new BadRequestException({ code: 'FORM_NOT_IN_CYCLE' });
    } else {
      const plan = await this.planificarCampana(cycleId);
      cycleFormId = plan.asignaciones.get(data.subjectUserId) ?? null;
      if (!cycleFormId) throw new BadRequestException({ code: 'NO_FORM_FOR_PERSON' });
    }

    const creada = await this.prisma.scoped.performanceReview
      .create({
        data: {
          tenantId,
          cycleId,
          cycleFormId,
          subjectUserId: data.subjectUserId,
          evaluatorUserId: data.evaluatorUserId,
          reviewerRole: data.reviewerRole,
          assignedBy: user.id,
        },
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException({ code: 'ALREADY_ASSIGNED' });
        }
        throw error;
      });

    await this.audit.record({
      tenantId,
      userId: user.id,
      action: 'PERFORMANCE_REVIEW_ASSIGNED',
      resourceType: 'performance_reviews',
      resourceId: creada.id,
      newValues: { ...data, cycleFormId },
    });

    const evaluador = gente.find((persona) => persona.id === data.evaluatorUserId);
    if (evaluador) {
      await this.notifications.notify(tenantId, {
        eventType: 'PERFORMANCE_CYCLE_OPENED',
        recipientUserId: evaluador.id,
        recipientEmail: evaluador.email,
        subject: `${cycle.name}: tienes una evaluacion por responder`,
        body: `Te asignaron una evaluacion (${PERSPECTIVAS[data.reviewerRole].label.toLowerCase()}) del ciclo ${cycle.name}.`,
        referenceType: 'performance_cycles',
        referenceId: cycleId,
      });
    }
    return creada;
  }

  /**
   * ENVIAR UN RECORDATORIO AHORA (2026-10-19, pedido del cliente).
   *
   * El aviso automatico sale una vez, pocos dias antes del cierre. Quien lleva la campaña necesita
   * ademas poder empujar cuando lo ve necesario —un lunes, despues del comite—, sin esperar a esa fecha.
   *
   * Las mismas reglas que el automatico, porque son las que evitan que los avisos dejen de leerse:
   *   - SOLO a quien tiene algo sin entregar en ESTA campaña, con cuantas le faltan.
   *   - UN aviso por persona, aunque deba veinte.
   *   - NO DOS VECES EL MISMO DIA: pulsar el boton dos veces seguidas no manda dos correos. Se cuenta
   *     y se dice cuantos se saltaron por eso.
   */
  async remindPending(cycleId: string, user: AuthUser) {
    const tenantId = this.prisma.currentTenantId;
    const cycle = await this.prisma.scoped.performanceCycle.findUnique({ where: { id: cycleId } });
    if (!cycle) throw new NotFoundException({ code: 'CYCLE_NOT_FOUND' });
    if (cycle.status !== 'OPEN') throw new ConflictException({ code: 'CYCLE_NOT_OPEN' });

    const pendientes = await this.prisma.scoped.performanceReview.findMany({
      where: { cycleId, status: { in: ['PENDING', 'IN_PROGRESS'] } },
      select: { evaluatorUserId: true },
    });
    const cuantas = new Map<string, number>();
    for (const fila of pendientes) cuantas.set(fila.evaluatorUserId, (cuantas.get(fila.evaluatorUserId) ?? 0) + 1);
    if (cuantas.size === 0) return { enviados: 0, yaAvisadosHoy: 0, evaluadoresConPendientes: 0 };

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const avisadosHoy = new Set(
      (
        await this.prisma.scoped.notification.findMany({
          where: {
            eventType: RECORDATORIO_MANUAL,
            referenceId: cycleId,
            createdAt: { gte: hoy },
            recipientUserId: { in: [...cuantas.keys()] },
          },
          select: { recipientUserId: true },
        })
      )
        .map((aviso) => aviso.recipientUserId)
        .filter((id): id is string => Boolean(id)),
    );

    const gente = await this.prisma.scoped.user.findMany({
      where: { id: { in: [...cuantas.keys()].filter((id) => !avisadosHoy.has(id)) }, active: true, deletedAt: null },
      select: { id: true, email: true },
    });
    const dias = Math.ceil((cycle.endsAt.getTime() - Date.now()) / 864e5);
    const cuando = dias > 1 ? `cierra en ${dias} dias` : dias === 1 ? 'cierra mañana' : 'cierra hoy';
    await this.notifications.notifyMany(
      tenantId,
      gente.map((quien) => {
        const total = cuantas.get(quien.id) ?? 0;
        return {
          eventType: RECORDATORIO_MANUAL,
          recipientUserId: quien.id,
          recipientEmail: quien.email,
          subject: `${cycle.name} ${cuando}: te faltan ${total} evaluacion${total === 1 ? '' : 'es'}`,
          body: 'Las tienes en Desempeño, dentro de tu menú. Una vez entregadas no se pueden corregir.',
          referenceType: 'performance_cycles',
          referenceId: cycleId,
        };
      }),
    );

    await this.audit.record({
      tenantId,
      userId: user.id,
      action: 'PERFORMANCE_REMINDER_SENT',
      resourceType: 'performance_cycles',
      resourceId: cycleId,
      newValues: { enviados: gente.length, yaAvisadosHoy: avisadosHoy.size },
    });
    return { enviados: gente.length, yaAvisadosHoy: avisadosHoy.size, evaluadoresConPendientes: cuantas.size };
  }

  /**
   * QUITAR UNA EVALUACION. Solo si nadie la ha entregado —una entregada es evidencia— salvo en una
   * campaña de PRUEBA, donde nada es evidencia de nada.
   */
  async deleteReview(id: string, user: AuthUser) {
    const review = await this.prisma.scoped.performanceReview.findUnique({ where: { id }, include: { cycle: true } });
    if (!review) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND' });
    if (review.status === 'SUBMITTED' && !review.cycle.isTest) {
      throw new ConflictException({ code: 'ALREADY_SUBMITTED' });
    }
    await this.prisma.scoped.performanceReview.delete({ where: { id } });
    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_REVIEW_REMOVED',
      resourceType: 'performance_reviews',
      resourceId: id,
      oldValues: { subjectUserId: review.subjectUserId, evaluatorUserId: review.evaluatorUserId, reviewerRole: review.reviewerRole },
    });
    return { ok: true as const };
  }

  /**
   * BORRAR UNA CAMPAÑA (2026-10-15).
   *
   * La de prueba y la que esta en borrador, sin mas. Una REAL abierta o cerrada tambien se puede —lo
   * pidio el cliente: mientras se aprende el modulo se abren campañas de ensayo sin marcarlas como
   * prueba—, pero solo escribiendo su nombre: son evaluaciones, a veces firmadas, y borrarlas por un
   * clic equivocado no tiene vuelta atras. La auditoria guarda cuantas habia y cuantas firmadas.
   */
  async deleteCycle(id: string, user: AuthUser, confirmacion?: string) {
    const cycle = await this.prisma.scoped.performanceCycle.findUnique({ where: { id } });
    if (!cycle) throw new NotFoundException({ code: 'CYCLE_NOT_FOUND' });
    const sinPedirNada = cycle.isTest || cycle.status === 'DRAFT';
    if (!sinPedirNada && confirmacion?.trim() !== cycle.name.trim()) {
      throw new ConflictException({ code: 'CYCLE_DELETE_NEEDS_NAME' });
    }
    const [evaluaciones, firmadas] = await Promise.all([
      this.prisma.scoped.performanceReview.count({ where: { cycleId: id } }),
      this.prisma.scoped.performanceReview.count({ where: { cycleId: id, signedAt: { not: null } } }),
    ]);
    await this.prisma.scoped.performanceCycle.delete({ where: { id } });
    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_CYCLE_DELETED',
      resourceType: 'performance_cycles',
      resourceId: id,
      oldValues: { name: cycle.name, prueba: cycle.isTest, estado: cycle.status, evaluaciones, firmadas },
    });
    return { ok: true as const };
  }

  /**
   * EL PERFIL DE COMPETENCIAS DE UNA PERSONA (2026-10-15, pedido del cliente).
   *
   * Lo que hacen los sistemas de talento serios (Zoho People, Bizneo): ademas del resultado de cada
   * campaña, la PERSONA tiene un perfil de habilidades que se lee solo — en que es fuerte, que tiene
   * que desarrollar y como ha ido de una campaña a otra. Los datos ya estaban, repartidos por
   * evaluacion; aqui se juntan competencia por competencia.
   *
   * La nota de cada competencia en una campaña se forma IGUAL que la nota final de la persona: se
   * promedia dentro de cada perspectiva y se pondera con los pesos de la campaña. Si se calculara de
   * otra forma, el perfil y el resultado de la campaña dirian cosas distintas de lo mismo.
   *
   * `soloLoVisible`: cuando la pide la propia persona, solo cuentan las campañas que dejan ver el
   * resultado (y su autoevaluacion siempre), con la misma regla que «Lo tuyo».
   */
  async perfilDeCompetencias(userId: string, soloLoVisible: boolean) {
    const reviews = await this.prisma.scoped.performanceReview.findMany({
      where: {
        subjectUserId: userId,
        status: 'SUBMITTED',
        ...(soloLoVisible ? { OR: [{ cycle: { visibleToEmployee: true } }, { reviewerRole: 'SELF' as const }] } : {}),
      },
      include: {
        cycle: { select: { id: true, name: true, startsAt: true, isTest: true, perspectiveWeights: true, anonymityMin: true } },
        cycleForm: { select: { formSnapshot: true } },
        answers: { select: { competencyId: true, competencyName: true, value: true, scorePct: true, gradeLabel: true } },
      },
    });

    const escalas = new Map(
      (
        await this.prisma.scoped.performanceCompetency.findMany({
          where: { id: { in: [...new Set(reviews.flatMap((review) => review.answers.map((answer) => answer.competencyId)))] } },
          select: { id: true, scale: true, suggestedActivity: { select: { id: true, name: true } } },
        })
      ).map((competencia) => [competencia.id, competencia]),
    );

    const campanas = [...new Map(reviews.map((review) => [review.cycleId, review.cycle])).values()].sort(
      (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
    );

    type PorCompetencia = {
      competencyId: string;
      name: string;
      grupo: string | null;
      formacion: { id: string; name: string } | null;
      historia: { cycleId: string; nota: number | null; porPerspectiva: Partial<Record<Perspectiva, number>> }[];
    };
    const competencias = new Map<string, PorCompetencia>();

    for (const campana of campanas) {
      const suyas = reviews.filter((review) => review.cycleId === campana.id);
      const pesos = (campana.perspectiveWeights as Partial<Record<Perspectiva, number>> | null) ?? PESOS_DE_ANTES;
      const grupoDe = new Map<string, string>();
      for (const review of suyas) {
        for (const grupo of gruposDelSnapshot(review.cycleForm.formSnapshot)) {
          for (const item of grupo.items) grupoDe.set(item.competencyId, grupo.name);
        }
      }
      const notas = new Map<string, Partial<Record<Perspectiva, number[]>>>();
      for (const review of suyas) {
        for (const answer of review.answers) {
          const escala = (escalas.get(answer.competencyId)?.scale ?? 'ONE_TO_FIVE') as EscalaCompetencia;
          const pct = pctDeRespuesta(answer, escala);
          if (pct === null) continue;
          const rol = review.reviewerRole as Perspectiva;
          const actual = notas.get(answer.competencyId) ?? {};
          actual[rol] = [...(actual[rol] ?? []), pct];
          notas.set(answer.competencyId, actual);
          if (!competencias.has(answer.competencyId)) {
            competencias.set(answer.competencyId, {
              competencyId: answer.competencyId,
              name: answer.competencyName,
              grupo: grupoDe.get(answer.competencyId) ?? null,
              formacion: escalas.get(answer.competencyId)?.suggestedActivity ?? null,
              historia: [],
            });
          }
        }
      }
      // Lo que la propia persona puede ver de cada perspectiva anonima (minimo de respuestas).
      const cuenta: Partial<Record<Perspectiva, number>> = {};
      for (const review of suyas) cuenta[review.reviewerRole as Perspectiva] = (cuenta[review.reviewerRole as Perspectiva] ?? 0) + 1;
      const visibles = soloLoVisible ? perspectivasVisibles(cuenta, campana.anonymityMin) : null;

      for (const [competencyId, porPerspectiva] of notas) {
        const fila = competencias.get(competencyId);
        if (!fila) continue;
        fila.grupo = grupoDe.get(competencyId) ?? fila.grupo;
        fila.historia.push({
          cycleId: campana.id,
          // Con la regla de la nota final: si la campaña no da peso a lo que hay (solo autoevaluacion
          // con peso 0), se ensena la media simple para que el perfil no se quede en blanco.
          nota:
            notaFinal(porPerspectiva, pesos) ??
            Math.round(
              (Object.values(porPerspectiva).flat().reduce((a, b) => a + b, 0) / Object.values(porPerspectiva).flat().length) * 10,
            ) / 10,
          porPerspectiva: Object.fromEntries(
            Object.entries(porPerspectiva)
              .filter(([rol]) => !visibles || visibles.has(rol as Perspectiva))
              .map(([rol, valores]) => [
              rol,
              Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) / 10,
            ]),
          ),
        });
      }
    }

    return {
      campanas: campanas.map((campana) => ({
        cycleId: campana.id,
        name: campana.name,
        startsAt: campana.startsAt,
        isTest: campana.isTest,
        notaFinal: notaFinalDe(
          reviews.filter((review) => review.cycleId === campana.id),
          campana.perspectiveWeights,
        ),
      })),
      competencias: [...competencias.values()],
    };
  }

  // ─────────────────────  CLIENTES INTERNOS POR NOMINACION (360°, 2026-10-20)  ─────────────────────
  //
  // El sistema no sabe a quien atiende cada persona: no hay dato que lo diga. Lo resuelve como las
  // herramientas de 360°: LA PERSONA PROPONE a quienes atiende (entre un minimo y un maximo que pone
  // la campaña) y SU JEFE APRUEBA. Lo propuesto es una evaluacion en estado PROPOSED: no la ve el
  // evaluador, no se avisa y no cuenta en nada hasta que el jefe la aprueba.

  /** Mis propuestas, en cada campaña abierta que pide nominacion y en la que me evaluan. */
  async misNominaciones(user: AuthUser) {
    const ciclos = await this.prisma.scoped.performanceCycle.findMany({
      where: { status: 'OPEN', clientMode: 'NOMINATION' },
      select: { id: true, name: true, endsAt: true, clientMin: true, clientMax: true, isTest: true },
    });
    const resultado = [];
    for (const ciclo of ciclos) {
      const propia = await this.prisma.scoped.performanceReview.findFirst({
        where: { cycleId: ciclo.id, subjectUserId: user.id, reviewerRole: { in: ['SELF', 'MANAGER'] } },
        select: { id: true },
      });
      if (!propia) continue;
      const clientes = await this.prisma.scoped.performanceReview.findMany({
        where: { cycleId: ciclo.id, subjectUserId: user.id, reviewerRole: 'CLIENT' },
        select: { id: true, status: true, evaluatorUserId: true },
      });
      const nombres = await this.nombresDePersonas(clientes.map((fila) => fila.evaluatorUserId));
      resultado.push({
        ciclo,
        propuestas: clientes.map((fila) => ({
          id: fila.id,
          evaluatorUserId: fila.evaluatorUserId,
          nombre: nombres.get(fila.evaluatorUserId) ?? null,
          aprobada: fila.status !== 'PROPOSED',
        })),
      });
    }
    return resultado;
  }

  /**
   * QUIEN ME EVALUA, en cada campaña abierta (2026-10-21). La persona no sabia quien era su jefe en
   * la campaña ni cuantos pares, colaboradores o clientes la calificaban, y el minimo de anonimato
   * parecia que «no salia nada». Aqui se dice: el jefe CON nombre (nunca fue anonimo) y, de las
   * perspectivas anonimas, solo cuantas hay y cuantas respondieron, nunca quien. Lo propuesto sin
   * aprobar no cuenta.
   */
  async quienMeEvalua(user: AuthUser) {
    const reviews = await this.prisma.scoped.performanceReview.findMany({
      where: { subjectUserId: user.id, status: { not: 'PROPOSED' }, cycle: { status: 'OPEN' } },
      select: {
        reviewerRole: true,
        status: true,
        evaluatorUserId: true,
        cycle: { select: { id: true, name: true, endsAt: true, anonymityMin: true, clientMode: true } },
      },
    });
    const nombres = await this.nombresDePersonas(
      reviews.filter((review) => review.reviewerRole === 'MANAGER').map((review) => review.evaluatorUserId),
    );
    const porCiclo = new Map<string, typeof reviews>();
    for (const review of reviews) porCiclo.set(review.cycle.id, [...(porCiclo.get(review.cycle.id) ?? []), review]);

    const ANONIMAS: Perspectiva[] = ['PEER', 'DIRECT_REPORT', 'CLIENT'];
    return [...porCiclo.values()].flatMap((suyas) => {
      const ciclo = suyas[0]?.cycle;
      if (!ciclo) return [];
      const propia = suyas.find((review) => review.reviewerRole === 'SELF');
      return [{
        ciclo,
        jefes: suyas
          .filter((review) => review.reviewerRole === 'MANAGER')
          .map((review) => ({ nombre: nombres.get(review.evaluatorUserId) ?? null, entregada: review.status === 'SUBMITTED' })),
        autoevaluacion: propia ? { entregada: propia.status === 'SUBMITTED' } : null,
        anonimas: ANONIMAS.flatMap((rol) => {
          const deEste = suyas.filter((review) => review.reviewerRole === rol);
          // Clientes por nominacion: aunque aun no haya ninguno aprobado, se dice que faltan.
          if (deEste.length === 0 && !(rol === 'CLIENT' && ciclo.clientMode !== 'NONE')) return [];
          return [{ rol, asignadas: deEste.length, respondidas: deEste.filter((review) => review.status === 'SUBMITTED').length }];
        }),
      }];
    });
  }

  /** Proponer clientes internos. Se avisa al jefe una vez, con cuantos propuso. */
  async nominar(cycleId: string, body: unknown, user: AuthUser) {
    const { evaluatorUserIds } = nominacionSchema.parse(body);
    const tenantId = this.prisma.currentTenantId;
    const cycle = await this.prisma.scoped.performanceCycle.findUnique({ where: { id: cycleId } });
    if (!cycle) throw new NotFoundException({ code: 'CYCLE_NOT_FOUND' });
    if (cycle.status !== 'OPEN' || cycle.clientMode !== 'NOMINATION') throw new ConflictException({ code: 'NOMINATION_CLOSED' });

    const propia = await this.prisma.scoped.performanceReview.findFirst({
      where: { cycleId, subjectUserId: user.id, reviewerRole: { in: ['SELF', 'MANAGER'] } },
      select: { cycleFormId: true },
    });
    if (!propia) throw new ForbiddenException({ code: 'NOT_EVALUATED_IN_CYCLE' });

    const nuevos = [...new Set(evaluatorUserIds)].filter((id) => id !== user.id);
    const yaEstan = await this.prisma.scoped.performanceReview.findMany({
      where: { cycleId, subjectUserId: user.id, reviewerRole: 'CLIENT' },
      select: { evaluatorUserId: true },
    });
    const yaIds = new Set(yaEstan.map((fila) => fila.evaluatorUserId));
    const aCrear = nuevos.filter((id) => !yaIds.has(id));
    if (yaIds.size + aCrear.length > cycle.clientMax) {
      throw new ConflictException({ code: 'TOO_MANY_CLIENTS', max: cycle.clientMax, message: `Esta campaña admite hasta ${cycle.clientMax} clientes internos.` });
    }
    const existen = await this.prisma.scoped.user.count({ where: { id: { in: aCrear }, active: true, deletedAt: null } });
    if (existen !== aCrear.length) throw new BadRequestException({ code: 'PERSON_NOT_FOUND' });

    if (aCrear.length > 0) {
      await this.prisma.scoped.performanceReview.createMany({
        data: aCrear.map((evaluatorUserId) => ({
          tenantId,
          cycleId,
          cycleFormId: propia.cycleFormId,
          subjectUserId: user.id,
          evaluatorUserId,
          reviewerRole: 'CLIENT' as const,
          status: 'PROPOSED' as const,
          assignedBy: user.id,
        })),
        skipDuplicates: true,
      });
      // Se avisa al jefe, que es quien aprueba.
      const jefe = await this.prisma.scoped.performanceReview.findFirst({
        where: { cycleId, subjectUserId: user.id, reviewerRole: 'MANAGER' },
        select: { evaluatorUserId: true },
      });
      if (jefe) {
        const quien = await this.prisma.scoped.user.findUnique({ where: { id: jefe.evaluatorUserId }, select: { id: true, email: true } });
        if (quien) {
          await this.notifications.notify(tenantId, {
            eventType: 'PERFORMANCE_NOMINATION_PENDING',
            recipientUserId: quien.id,
            recipientEmail: quien.email,
            subject: `${cycle.name}: tienes clientes internos por aprobar`,
            body: 'Una persona de tu equipo propuso quiénes la evalúan como clientes internos. Apruébalos o recházalos en Desempeño.',
            referenceType: 'performance_cycles',
            referenceId: cycleId,
          });
        }
      }
      await this.audit.record({
        tenantId,
        userId: user.id,
        action: 'PERFORMANCE_CLIENTS_NOMINATED',
        resourceType: 'performance_cycles',
        resourceId: cycleId,
        newValues: { propuestos: aCrear.length },
      });
    }
    return this.misNominaciones(user);
  }

  /**
   * A quien puedo proponer: las personas activas de la empresa menos yo. Solo nombre, cargo y area
   * —nada de documento ni correo—, y solo a quien tiene ahora mismo una campaña que le pide proponer.
   */
  async personasParaNominar(user: AuthUser) {
    const pendientes = await this.misNominaciones(user);
    if (pendientes.length === 0) throw new ForbiddenException({ code: 'NO_NOMINATION_OPEN' });
    const personas = await this.prisma.scoped.user.findMany({
      where: { active: true, deletedAt: null, id: { not: user.id } },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, jobTitle: { select: { id: true, name: true } }, area: { select: { id: true, name: true } } },
    });
    return personas.map((persona) => ({ ...persona, documentNumber: '' }));
  }

  /** Retirar una propuesta propia que el jefe todavia no aprobo. */
  async quitarNominacion(id: string, user: AuthUser) {
    const review = await this.prisma.scoped.performanceReview.findUnique({ where: { id } });
    if (!review || review.subjectUserId !== user.id || review.reviewerRole !== 'CLIENT') throw new NotFoundException({ code: 'NOMINATION_NOT_FOUND' });
    if (review.status !== 'PROPOSED') throw new ConflictException({ code: 'ALREADY_APPROVED' });
    await this.prisma.scoped.performanceReview.delete({ where: { id } });
    return { ok: true as const };
  }

  /** Lo que tengo por aprobar como jefe: las propuestas de mi gente, en campañas abiertas. */
  async nominacionesPorAprobar(user: AuthUser) {
    const comoJefe = await this.prisma.scoped.performanceReview.findMany({
      where: { evaluatorUserId: user.id, reviewerRole: 'MANAGER', cycle: { status: 'OPEN', clientMode: 'NOMINATION' } },
      select: { cycleId: true, subjectUserId: true },
    });
    if (comoJefe.length === 0) return [];
    const propuestas = await this.prisma.scoped.performanceReview.findMany({
      where: {
        reviewerRole: 'CLIENT',
        status: 'PROPOSED',
        OR: comoJefe.map((fila) => ({ cycleId: fila.cycleId, subjectUserId: fila.subjectUserId })),
      },
      select: { id: true, cycleId: true, subjectUserId: true, evaluatorUserId: true, cycle: { select: { name: true, clientMin: true, clientMax: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const nombres = await this.nombresDePersonas(propuestas.flatMap((fila) => [fila.subjectUserId, fila.evaluatorUserId]));
    return propuestas.map((fila) => ({
      id: fila.id,
      cycleId: fila.cycleId,
      campana: fila.cycle.name,
      persona: nombres.get(fila.subjectUserId) ?? null,
      cliente: nombres.get(fila.evaluatorUserId) ?? null,
    }));
  }

  /** Aprobar o rechazar una propuesta. Solo el jefe de la persona, o quien administra el desempeño. */
  async decidirNominacion(id: string, aprobar: boolean, user: AuthUser) {
    const tenantId = this.prisma.currentTenantId;
    const review = await this.prisma.scoped.performanceReview.findUnique({ where: { id }, include: { cycle: { select: { name: true } } } });
    if (!review || review.reviewerRole !== 'CLIENT' || review.status !== 'PROPOSED') throw new NotFoundException({ code: 'NOMINATION_NOT_FOUND' });
    const esSuJefe = await this.prisma.scoped.performanceReview.count({
      where: { cycleId: review.cycleId, subjectUserId: review.subjectUserId, reviewerRole: 'MANAGER', evaluatorUserId: user.id },
    });
    if (esSuJefe === 0 && !user.hasPermission('performance:manage')) throw new ForbiddenException({ code: 'NOT_YOUR_TEAM' });

    if (!aprobar) {
      await this.prisma.scoped.performanceReview.delete({ where: { id } });
    } else {
      await this.prisma.scoped.performanceReview.update({ where: { id }, data: { status: 'PENDING' } });
      const evaluador = await this.prisma.scoped.user.findUnique({ where: { id: review.evaluatorUserId }, select: { id: true, email: true } });
      if (evaluador) {
        await this.notifications.notify(tenantId, {
          eventType: 'PERFORMANCE_CYCLE_OPENED',
          recipientUserId: evaluador.id,
          recipientEmail: evaluador.email,
          subject: `${review.cycle.name}: tienes una evaluacion por responder`,
          body: 'Te pidieron que evalúes a una persona como cliente interno. Tu respuesta es anónima para ella.',
          referenceType: 'performance_cycles',
          referenceId: review.cycleId,
        });
      }
    }
    await this.audit.record({
      tenantId,
      userId: user.id,
      action: aprobar ? 'PERFORMANCE_NOMINATION_APPROVED' : 'PERFORMANCE_NOMINATION_REJECTED',
      resourceType: 'performance_reviews',
      resourceId: id,
    });
    return { ok: true as const };
  }

  /** Personas activas para un selector: nombre, documento, cargo y area. Nada mas. */
  listPeople() {
    return this.prisma.scoped.user.findMany({
      where: { active: true, deletedAt: null },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        documentNumber: true,
        jobTitle: { select: { id: true, name: true } },
        area: { select: { id: true, name: true } },
      },
    });
  }

  /** Los nombres de unas personas, en un viaje. */
  private async nombresDePersonas(ids: string[]) {
    if (ids.length === 0) return new Map<string, string>();
    const gente = await this.prisma.scoped.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, fullName: true },
    });
    return new Map(gente.map((persona) => [persona.id, persona.fullName]));
  }

  async closeCycle(id: string, user: AuthUser) {
    const cycle = await this.prisma.scoped.performanceCycle.findUnique({ where: { id } });
    if (!cycle) throw new NotFoundException({ code: 'CYCLE_NOT_FOUND' });
    if (cycle.status !== 'OPEN') throw new ConflictException({ code: 'CYCLE_NOT_OPEN' });

    // Cerrar NO borra lo que quedo sin responder: queda como estaba, y el consolidado lo dice. Un
    // ciclo con quince evaluaciones sin entregar es informacion sobre como fue la campaña.
    const updated = await this.prisma.scoped.performanceCycle.update({
      where: { id },
      data: { status: 'CLOSED', closedAt: new Date() },
    });

    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_CYCLE_CLOSED',
      resourceType: 'performance_cycles',
      resourceId: id,
    });
    return updated;
  }

  // ─────────────────────────────  EVALUAR  ─────────────────────────────

  /** Lo que me toca responder a mi. Es la pantalla de quien califica. */
  async myReviews(user: AuthUser) {
    const reviews = await this.prisma.scoped.performanceReview.findMany({
      where: { evaluatorUserId: user.id, cycle: { status: 'OPEN' }, status: { not: 'PROPOSED' } },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      include: {
        cycle: { select: { id: true, name: true, endsAt: true, isTest: true } },
        // El nombre del formulario, que con varios en la misma campaña es lo que distingue una
        // evaluacion de otra en la lista de un jefe con gente de dos cargos.
        cycleForm: { select: { id: true, form: { select: { name: true } } } },
      },
    });
    return this.conNombres(reviews);
  }

  /** Lo mio: como me evaluaron. Solo lo que el ciclo permite ver. */
  async aboutMe(user: AuthUser) {
    const reviews = await this.prisma.scoped.performanceReview.findMany({
      where: {
        subjectUserId: user.id,
        status: 'SUBMITTED',
        // Si el ciclo dice que no se muestra, no se muestra — ni siquiera la propia.
        OR: [{ cycle: { visibleToEmployee: true } }, { reviewerRole: 'SELF' }],
      },
      orderBy: { submittedAt: 'desc' },
      include: {
        cycle: {
          select: { id: true, name: true, requiresSignature: true, visibleToEmployee: true, perspectiveWeights: true, isTest: true, anonymityMin: true },
        },
        // De aqui salen las preguntas al leer lo propio: la copia congelada del formulario que le
        // toco a esta persona.
        cycleForm: { select: { id: true, formSnapshot: true, form: { select: { name: true } } } },
        answers: true,
      },
    });

    /*
      LA NOTA FINAL DE CADA CAMPAÑA, la que cuenta (2026-10-15): las perspectivas ponderadas con los
      pesos de la campaña. Solo si la campaña deja ver el resultado: si no, la persona ve su
      autoevaluacion y nada mas, como antes.
    */
    const finalPorCiclo = new Map<string, number | null>();
    for (const review of reviews) {
      if (finalPorCiclo.has(review.cycleId) || !review.cycle.visibleToEmployee) continue;
      const delCiclo = reviews.filter((otra) => otra.cycleId === review.cycleId);
      finalPorCiclo.set(review.cycleId, notaFinalDe(delCiclo, review.cycle.perspectiveWeights));
    }

    /*
      EL MINIMO DE ANONIMATO (2026-10-20): de pares, colaboradores y clientes la persona solo ve lo
      que tiene al menos `anonymityMin` respuestas en esa campaña. La nota final ya se calculo con todo:
      ocultar no es descontar.
    */
    const visiblesPorCiclo = new Map<string, Set<Perspectiva>>();
    for (const review of reviews) {
      if (visiblesPorCiclo.has(review.cycleId)) continue;
      const cuenta: Partial<Record<Perspectiva, number>> = {};
      for (const otra of reviews.filter((fila) => fila.cycleId === review.cycleId)) {
        const rol = otra.reviewerRole as Perspectiva;
        cuenta[rol] = (cuenta[rol] ?? 0) + 1;
      }
      visiblesPorCiclo.set(review.cycleId, perspectivasVisibles(cuenta, review.cycle.anonymityMin));
    }

    return (await this.conNombres(reviews))
      .filter((review) => visiblesPorCiclo.get(review.cycleId)?.has(review.reviewerRole as Perspectiva) ?? true)
      .map((review) => ({
        ...anonimizarParaElEvaluado(review),
        notaFinal: finalPorCiclo.get(review.cycleId) ?? null,
      }));
  }

  /**
   * UNA evaluacion, para responderla o para leerla.
   *
   * La autorizacion es por IDENTIDAD y no solo por permiso: se abre si eres el evaluador asignado,
   * si eres la persona evaluada (y el ciclo lo permite), o si tienes `performance:read_all`. Un
   * permiso de "ver evaluaciones" a secas dejaria a cualquiera con el rol leyendo lo que su jefe
   * escribio sobre otra persona.
   */
  async getReview(id: string, user: AuthUser) {
    const review = await this.prisma.scoped.performanceReview.findUnique({
      where: { id },
      include: {
        cycle: true,
        cycleForm: { select: { id: true, formSnapshot: true, form: { select: { name: true } } } },
        answers: true,
      },
    });
    if (!review) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND' });

    const esEvaluador = review.evaluatorUserId === user.id;
    const esEvaluado = review.subjectUserId === user.id;
    const puedeVerTodo = user.hasPermission('performance:read_all');
    if (!esEvaluador && !puedeVerTodo && !(esEvaluado && review.cycle.visibleToEmployee)) {
      throw new ForbiddenException({ code: 'NOT_YOURS' });
    }
    // Quien es evaluado no ve la evaluacion de su jefe antes de que la entregue.
    if (esEvaluado && !esEvaluador && !puedeVerTodo && review.status !== 'SUBMITTED') {
      throw new ForbiddenException({ code: 'NOT_SUBMITTED_YET' });
    }

    /*
      LA AUTOEVALUACION, AL LADO, si la campaña lo permite (2026-10-15). Solo al JEFE que califica, y
      solo si la persona ya la entrego: una a medias no es una opinion.
    */
    let autoevaluacion: { competencyId: string; gradeLabel: string | null; value: number | null; comment: string | null }[] | null = null;
    if (esEvaluador && review.reviewerRole === 'MANAGER' && review.cycle.managerSeesSelf) {
      const propia = await this.prisma.scoped.performanceReview.findFirst({
        where: { cycleId: review.cycleId, subjectUserId: review.subjectUserId, reviewerRole: 'SELF', status: 'SUBMITTED' },
        select: { answers: { select: { competencyId: true, gradeLabel: true, value: true, comment: true } } },
      });
      autoevaluacion = propia?.answers ?? null;
    }

    const [nombres] = await Promise.all([this.conNombres([review])]);
    const leida = nombres[0] ? { ...nombres[0], autoevaluacion } : nombres[0];
    // La persona evaluada no sabe QUE par o QUE colaborador la califico: sin eso nadie es sincero.
    return esEvaluado && !esEvaluador && !puedeVerTodo && leida ? anonimizarParaElEvaluado(leida) : leida;
  }

  /**
   * ENTREGAR una evaluacion. Se manda entera y se calcula la nota aqui.
   *
   * Una vez entregada no se reabre: es lo que la persona evaluada va a leer y firmar. Corregir
   * despues, sin que se note, convertiria la evidencia en algo que no se puede citar.
   */
  async submitReview(id: string, body: unknown, user: AuthUser) {
    const data = reviewSubmitSchema.parse(body);
    const review = await this.prisma.scoped.performanceReview.findUnique({
      where: { id },
      include: { cycle: true, cycleForm: true },
    });
    if (!review) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND' });
    if (review.evaluatorUserId !== user.id) throw new ForbiddenException({ code: 'NOT_YOURS' });
    if (review.cycle.status !== 'OPEN') throw new ConflictException({ code: 'CYCLE_NOT_OPEN' });
    if (review.status === 'SUBMITTED') throw new ConflictException({ code: 'ALREADY_SUBMITTED' });

    // La copia congelada sale del formulario QUE LE TOCO A ESTA PERSONA, no del ciclo: en la misma
    // campaña el conductor y el analista responden formularios distintos.
    if (!review.cycleForm.formSnapshot) throw new ConflictException({ code: 'CYCLE_WITHOUT_FORM' });

    /*
      SOLO LOS GRUPOS DE SU PERSPECTIVA (2026-10-15). Si los objetivos los califica solo el jefe, lo
      que mande la autoevaluacion sobre ellos se ignora: no se le pregunto.
    */
    const grupos = gruposParaPerspectiva(gruposDelSnapshot(review.cycleForm.formSnapshot), review.reviewerRole);
    const porRespuesta = new Map(data.answers.map((respuesta) => [respuesta.competencyId, respuesta]));

    type Fila = {
      competencyId: string;
      competencyName: string;
      value: number | null;
      scorePct: number | null;
      gradeLabel: string | null;
      comment: string | null;
    };
    const filas: Fila[] = [];
    const notaPorGrupo: { peso: number; respuestas: { pct: number | null; peso: number }[] }[] = [];

    for (const grupo of grupos) {
      const delGrupo: { pct: number | null; peso: number }[] = [];
      for (const item of grupo.items) {
        const respuesta = porRespuesta.get(item.competencyId);
        if (!respuesta) continue;
        const comentario = respuesta.comment?.trim() || null;
        let value: number | null = null;
        let pct: number | null = null;
        let gradeLabel: string | null = null;

        if (esPreguntaAbierta(item)) {
          // Una pregunta abierta se responde escribiendo: sin texto, no hay respuesta.
          if (!comentario) continue;
        } else if (grupo.grades) {
          // EL GRADO, NO EL PUNTAJE: el servidor saca el puntaje de la escala congelada, y un
          // indice fuera de ella se rechaza en vez de inventarle un valor.
          const indice = respuesta.gradeIndex ?? null;
          if (indice === null) continue;
          const grado = grupo.grades[indice];
          if (!grado) throw new BadRequestException({ code: 'GRADE_NOT_IN_SCALE', competencyId: item.competencyId });
          value = grado.value;
          pct = grado.value;
          gradeLabel = grado.label;
          if (grupo.commentMode === 'REQUIRED' && !comentario) {
            throw new BadRequestException({ code: 'COMMENT_REQUIRED', competencyId: item.competencyId, name: item.name });
          }
        } else {
          value = respuesta.value;
          pct = notaDeRespuesta(item.scale, value);
        }

        delGrupo.push({ pct, peso: item.weight });
        filas.push({
          competencyId: item.competencyId,
          // El nombre se guarda con la respuesta: la competencia puede renombrarse, y lo que se
          // respondio tiene que poder leerse dentro de cinco años tal como se pregunto.
          competencyName: item.name,
          value,
          scorePct: pct,
          gradeLabel,
          comment: grupo.commentMode === 'OFF' && !esPreguntaAbierta(item) ? null : comentario,
        });
      }
      notaPorGrupo.push({ peso: grupo.weight, respuestas: delGrupo });
    }
    if (filas.length === 0) throw new BadRequestException({ code: 'ANSWERS_NOT_IN_FORM' });

    const nota = calcularNotaPorGrupos(notaPorGrupo);

    const tenantId = this.prisma.currentTenantId;
    await this.prisma.scoped.$transaction(async (tx) => {
      await tx.performanceAnswer.deleteMany({ where: { reviewId: id } });
      await tx.performanceAnswer.createMany({
        data: filas.map((fila) => ({
          tenantId,
          reviewId: id,
          competencyId: fila.competencyId,
          competencyName: fila.competencyName,
          value: fila.value,
          scorePct: fila.scorePct === null ? null : new Prisma.Decimal(Math.round(fila.scorePct * 100) / 100),
          gradeLabel: fila.gradeLabel,
          comment: fila.comment,
        })),
      });
      await tx.performanceReview.update({
        where: { id },
        data: {
          status: 'SUBMITTED',
          submittedAt: new Date(),
          score: nota === null ? null : new Prisma.Decimal(nota),
          comment: data.comment ?? null,
        },
      });
    });

    await this.audit.record({
      tenantId,
      userId: user.id,
      action: 'PERFORMANCE_REVIEW_SUBMITTED',
      resourceType: 'performance_reviews',
      resourceId: id,
      newValues: { score: nota, reviewerRole: review.reviewerRole },
    });

    // Se avisa a la persona evaluada solo si el ciclo dice que puede verla, y nunca de su propia
    // autoevaluacion: recibir un correo por algo que uno acaba de escribir es ruido.
    if (review.cycle.visibleToEmployee && review.reviewerRole === 'MANAGER') {
      const evaluado = await this.prisma.scoped.user.findUnique({
        where: { id: review.subjectUserId },
        select: { id: true, email: true },
      });
      if (evaluado) {
        await this.notifications.notify(tenantId, {
          eventType: 'PERFORMANCE_REVIEW_SUBMITTED',
          recipientUserId: evaluado.id,
          recipientEmail: evaluado.email,
          subject: `Tu evaluacion de ${review.cycle.name} ya esta lista`,
          body: 'Puedes leerla en tu perfil.',
          referenceType: 'performance_reviews',
          referenceId: id,
        });
      }
    }

    return { ok: true as const, score: nota };
  }

  /**
   * FIRMAR: la persona reconoce que la conversacion ocurrio.
   *
   * No es "estoy de acuerdo" y por eso no hay boton de rechazar. Es lo que convierte la evaluacion
   * en evidencia: la misma logica de la firma electronica que ya se usa en formacion.
   */
  async signReview(id: string, user: AuthUser, ip: string | null) {
    const review = await this.prisma.scoped.performanceReview.findUnique({
      where: { id },
      include: { cycle: true },
    });
    if (!review) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND' });
    if (review.subjectUserId !== user.id) throw new ForbiddenException({ code: 'NOT_YOURS' });
    if (review.status !== 'SUBMITTED') throw new ConflictException({ code: 'NOT_SUBMITTED_YET' });
    if (review.signedAt) return { ok: true as const, signedAt: review.signedAt };

    const updated = await this.prisma.scoped.performanceReview.update({
      where: { id },
      data: { signedAt: new Date(), signedIp: ip },
    });

    await this.audit.record({
      tenantId: this.prisma.currentTenantId,
      userId: user.id,
      action: 'PERFORMANCE_REVIEW_SIGNED',
      resourceType: 'performance_reviews',
      resourceId: id,
      newValues: { signedAt: updated.signedAt },
    });
    return { ok: true as const, signedAt: updated.signedAt };
  }

  /**
   * EL RESULTADO DE LA CAMPAÑA: seguimiento Y analisis (2026-09-09).
   *
   * ─── LO QUE FALTABA, Y POR QUE IMPORTA ───
   *
   * Esto contestaba solo «cuantas van entregadas y con que promedio», que es seguimiento de la
   * campaña. El cliente pidio la otra mitad: *«un resultado por competencia... por cargo, area, los
   * diferentes analisis que se puedan sacar, que la informacion le sirva para tomar decisiones...
   * para el plan»*. Y tiene razon en el orden: sin eso la campaña se cierra, se archiva el Excel, y
   * en enero nadie sabe que formacion pedir — que es justo la costura que este modulo existe para
   * coser (`PerformanceCompetency.suggestedActivityId`).
   *
   * ─── LOS TRES CORTES, Y QUE PREGUNTA CONTESTA CADA UNO ───
   *
   *   porCompetencia   «¿en QUE estamos flojos?»          -> que formacion hace falta
   *   porArea          «¿DONDE?»                          -> a que area llevarla
   *   porCargo         «¿a QUIEN?»                        -> con que formulario y a que cargo
   *
   * Y dentro de cada competencia, su propio corte por area y por cargo: la media de la empresa
   * esconde justo lo que se necesita saber. «Seguridad vial: 71 %» no dice nada; «Seguridad vial:
   * 71 %, y en Logistica 52 %» dice a quien hay que formar primero.
   *
   * ─── LAS REGLAS DEL CALCULO, QUE NO SON NEUTRALES ───
   *
   * - Cada respuesta se lleva a **su porcentaje de escala** antes de promediar, igual que
   *   `calcularNota`: un 4 de 5 vale 80 y un «cumple» vale 100. Promediar los numeros crudos haria
   *   que una competencia de si/no hundiera a las de 1 a 5.
   * - **Solo cuentan las evaluaciones ENTREGADAS.** Una a medio llenar todavia no es una opinion.
   * - **Lo que dijo el jefe y lo que dijo la persona van separados.** Es el analisis que se usa en
   *   la reunion: donde el jefe puntua por debajo de la autoevaluacion hay una conversacion
   *   pendiente; donde puntua por encima, alguien que se subestima. Mezclarlos borra las dos.
   * - Las competencias de **solo texto no tienen nota**: salen con `promedio: null`, no con cero.
   * - Todo se ordena **de lo mas flojo a lo mas fuerte**, porque la lista se lee para decidir en
   *   que reforzar, y lo que hay que decidir va primero.
   */
  async cycleSummary(id: string, areaId?: string) {
    const cycle = await this.prisma.scoped.performanceCycle.findUnique({
      where: { id },
      include: {
        forms: {
          orderBy: { displayOrder: 'asc' },
          select: { id: true, formId: true, form: { select: { id: true, name: true } } },
        },
      },
    });
    if (!cycle) throw new NotFoundException({ code: 'CYCLE_NOT_FOUND' });

    const todas = await this.prisma.scoped.performanceReview.findMany({
      where: { cycleId: id, status: { not: 'PROPOSED' } },
      orderBy: { createdAt: 'asc' },
    });

    /*
      POR AREA O SUB-AREA (2026-10-21). Una campaña por nivel mezcla a gente de muchas areas —todos
      los auxiliares de la empresa— y cada gerente quiere ver a la suya. El filtro va AQUI y no en la
      pantalla: asi el resumen, las competencias, las personas, el seguimiento y la comparacion con la
      campaña anterior salen del mismo recorte, y no cuatro cuentas que no cuadran. Elegir un area
      incluye sus sub-areas. Se filtra por el area de la persona EVALUADA.
    */
    const sujetos = await this.prisma.scoped.user.findMany({
      where: { id: { in: [...new Set(todas.map((review) => review.subjectUserId))] } },
      select: { id: true, area: { select: { id: true, name: true, parent: { select: { id: true, name: true } } } } },
    });
    const areasDeLaCampana = new Map<string, { id: string; name: string; parentId: string | null; personas: number }>();
    for (const sujeto of sujetos) {
      const { area } = sujeto;
      if (!area) continue;
      if (area.parent && !areasDeLaCampana.has(area.parent.id)) {
        areasDeLaCampana.set(area.parent.id, { id: area.parent.id, name: area.parent.name, parentId: null, personas: 0 });
      }
      const fila = areasDeLaCampana.get(area.id) ?? { id: area.id, name: area.name, parentId: area.parent?.id ?? null, personas: 0 };
      fila.personas += 1;
      areasDeLaCampana.set(area.id, fila);
      if (area.parent) areasDeLaCampana.get(area.parent.id)!.personas += 1;
    }
    const enElArea = areaId
      ? new Set(sujetos.filter((sujeto) => sujeto.area?.id === areaId || sujeto.area?.parent?.id === areaId).map((sujeto) => sujeto.id))
      : null;
    const reviews = enElArea ? todas.filter((review) => enElArea.has(review.subjectUserId)) : todas;
    const items = await this.conNombres(reviews);
    const entregadas = items.filter((review) => review.status === 'SUBMITTED');

    const respuestas = entregadas.length
      ? await this.prisma.scoped.performanceAnswer.findMany({
          where: { reviewId: { in: entregadas.map((review) => review.id) } },
          select: { reviewId: true, competencyId: true, competencyName: true, value: true, scorePct: true, gradeLabel: true },
        })
      : [];

    const competencias = respuestas.length
      ? await this.prisma.scoped.performanceCompetency.findMany({
          where: { id: { in: [...new Set(respuestas.map((fila) => fila.competencyId))] } },
          select: {
            id: true,
            scale: true,
            displayOrder: true,
            suggestedActivity: { select: { id: true, name: true } },
          },
        })
      : [];
    const porId = new Map(competencias.map((competencia) => [competencia.id, competencia]));
    /** De la respuesta a su evaluacion: de ahi salen el rol, el area y el cargo de quien fue evaluado. */
    const evaluacionDe = new Map(entregadas.map((review) => [review.id, review]));

    const porCompetencia = [...new Set(respuestas.map((fila) => fila.competencyId))]
      .map((competencyId) => {
        const suyas = respuestas.filter((fila) => fila.competencyId === competencyId);
        const escala = (porId.get(competencyId)?.scale ?? 'ONE_TO_FIVE') as EscalaCompetencia;
        const media = (filas: typeof suyas) => promediarRespuestas(escala, filas);
        const cortar = (campo: 'areaRaiz' | 'subjectArea' | 'subjectJobTitle') =>
          [...new Set(suyas.map((fila) => evaluacionDe.get(fila.reviewId)?.[campo] ?? null))]
            .filter((nombre): nombre is string => Boolean(nombre))
            .map((nombre) => ({
              nombre,
              promedio: media(suyas.filter((fila) => evaluacionDe.get(fila.reviewId)?.[campo] === nombre)),
            }))
            .filter((corte) => corte.promedio !== null)
            .sort((a, b) => (a.promedio ?? 0) - (b.promedio ?? 0));

        return {
          competencyId,
          name: suyas[0]?.competencyName ?? '',
          escala,
          respuestas: suyas.filter((fila) => fila.value !== null).length,
          promedio: media(suyas),
          promedioJefe: media(
            suyas.filter((fila) => evaluacionDe.get(fila.reviewId)?.reviewerRole === 'MANAGER'),
          ),
          promedioAuto: media(suyas.filter((fila) => evaluacionDe.get(fila.reviewId)?.reviewerRole === 'SELF')),
          /** QUE FORMACION LA REFUERZA: es la costura hacia el plan del año siguiente. */
          formacion: porId.get(competencyId)?.suggestedActivity ?? null,
          porArea: cortar('areaRaiz'),
          porCargo: cortar('subjectJobTitle'),
          displayOrder: porId.get(competencyId)?.displayOrder ?? 0,
        };
      })
      .sort(ordenarPorPromedio);

    /*
      POR GRUPO DEL MODELO (2026-10-15): «valores 82 %, competencias laborales 64 %». Es la primera
      lectura de una campaña por competencias —en que BLOQUE estamos flojos— antes de bajar a cada
      competencia. El grupo de cada respuesta sale de la copia congelada de su formulario, no del
      modelo de hoy, que puede haber cambiado.
    */
    const grupoDeRespuesta = new Map<string, string>();
    for (const cycleForm of await this.prisma.scoped.performanceCycleForm.findMany({
      where: { cycleId: id },
      select: { id: true, formSnapshot: true },
    })) {
      for (const grupo of gruposDelSnapshot(cycleForm.formSnapshot)) {
        for (const item of grupo.items) grupoDeRespuesta.set(`${cycleForm.id}:${item.competencyId}`, grupo.name);
      }
    }
    const nombresDeGrupo = new Map<string, string>();
    for (const fila of respuestas) {
      const review = evaluacionDe.get(fila.reviewId);
      const grupo = review ? grupoDeRespuesta.get(`${review.cycleFormId}:${fila.competencyId}`) : undefined;
      if (grupo) nombresDeGrupo.set(`${fila.reviewId}:${fila.competencyId}`, grupo);
    }
    const porGrupo = [...new Set(nombresDeGrupo.values())]
      .map((nombre) => {
        const suyas = respuestas.filter((fila) => nombresDeGrupo.get(`${fila.reviewId}:${fila.competencyId}`) === nombre);
        const pcts = suyas
          .map((fila) => pctDeRespuesta(fila, (porId.get(fila.competencyId)?.scale ?? 'ONE_TO_FIVE') as EscalaCompetencia))
          .filter((pct): pct is number => pct !== null);
        return {
          nombre,
          respuestas: pcts.length,
          promedio: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null,
        };
      })
      .sort(ordenarPorPromedio);

    /*
      LA NOTA FINAL DE CADA PERSONA (2026-10-15): sus perspectivas ponderadas con los pesos de la
      campaña. Es la que se le comunica y la que se compara; el promedio de «todas las evaluaciones»
      mezclaba lo que se puso cada uno con lo que le puso su jefe.
    */
    const porPersona = new Map<string, typeof items>();
    for (const review of items) {
      porPersona.set(review.subjectUserId, [...(porPersona.get(review.subjectUserId) ?? []), review]);
    }
    const personas = [...porPersona.entries()].map(([subjectUserId, suyas]) => {
      const primera = suyas[0];
      const entregadasSuyas = suyas.filter((review) => review.status === 'SUBMITTED' && review.score !== null);
      const porPerspectiva: Partial<Record<Perspectiva, number>> = {};
      for (const perspectiva of new Set(entregadasSuyas.map((review) => review.reviewerRole as Perspectiva))) {
        const notas = entregadasSuyas.filter((review) => review.reviewerRole === perspectiva).map((review) => Number(review.score));
        porPerspectiva[perspectiva] = Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 10) / 10;
      }
      return {
        subjectUserId,
        subjectName: primera?.subjectName ?? null,
        subjectArea: primera?.subjectArea ?? null,
        subjectJobTitle: primera?.subjectJobTitle ?? null,
        evaluaciones: suyas.length,
        entregadas: suyas.filter((review) => review.status === 'SUBMITTED').length,
        porPerspectiva,
        notaFinal: notaFinalDe(suyas, cycle.perspectiveWeights),
      };
    });
    const finales = personas.map((persona) => persona.notaFinal).filter((nota): nota is number => nota !== null);
    const promedioFinal = finales.length
      ? Math.round((finales.reduce((a, b) => a + b, 0) / finales.length) * 10) / 10
      : null;

    const agrupar = (campo: 'areaRaiz' | 'subjectArea' | 'subjectJobTitle') =>
      [...new Set(items.map((review) => review[campo] ?? null))]
        .filter((nombre): nombre is string => Boolean(nombre))
        .map((nombre) => ({
          nombre,
          ...resumirEvaluaciones(items.filter((review) => review[campo] === nombre)),
        }))
        .sort(ordenarPorPromedio);

    return {
      cycle,
      ...resumirEvaluaciones(reviews),
      porFormulario: cycle.forms.map((cycleForm) => ({
        cycleFormId: cycleForm.id,
        name: cycleForm.form.name,
        ...resumirEvaluaciones(reviews.filter((review) => review.cycleFormId === cycleForm.id)),
      })),
      porCompetencia,
      porArea: agrupar('areaRaiz'),
      /*
        Y EL CORTE FINO (2026-09-21). «Por area» contesta *"¿que area va peor?"*; esta contesta
        *"¿a que jefatura hay que ir?"*, que en una empresa con sub-areas es otra pregunta y es la
        accionable: "Gestion Humana 3.4" no dice con quien hablar, "Nomina 2.8" si.
      */
      porSubArea: agrupar('subjectArea'),
      porCargo: agrupar('subjectJobTitle'),
      /*
        CONTRA LA CAMPAÑA ANTERIOR (2026-09-21).

        Una nota de 3,8 no significa nada sola. «3,8, y el año pasado 3,2» ya es una decision: lo
        que se hizo funciono. Sin esta comparacion el consolidado describe un año y no dice si la
        formacion del anterior sirvio para algo, que es la pregunta que justifica el modulo.

        Se compara con el ciclo CERRADO inmediatamente anterior, no con "el del año pasado" por
        fecha: una empresa puede hacer dos campañas en un año o saltarse uno, y anclar en el
        calendario mentiria en los dos casos. `null` = es la primera, que es un estado normal.
      */
      anterior: await this.comparacionConElAnterior(cycle, areaId),
      /*
        LA BRECHA ENTRE COMO SE VE UNO Y COMO LO VE SU JEFE.

        Los datos ya estaban: cada persona tiene DOS filas —la suya y la de su jefe— y por eso se
        pueden comparar lado a lado. Es la señal mas usada en desempeño, y sirve en los dos
        sentidos: quien se sobrevalora mucho, y el jefe que califica a todos igual.
      */
      brecha: brechaDeAutoevaluacion(items),
      porGrupo,
      personas,
      promedioFinal,
      pesos: (cycle.perspectiveWeights as Partial<Record<Perspectiva, number>> | null) ?? PESOS_DE_ANTES,
      items,
      /** Las areas y sub-areas de la gente de esta campaña, para el filtro. Siempre de la campaña entera. */
      areas: [...areasDeLaCampana.values()].sort((a, b) => a.name.localeCompare(b.name, 'es')),
      areaId: areaId ?? null,
    };
  }

  /**
   * El ciclo CERRADO anterior a este, con sus cifras, para poder decir «y el anterior fue X».
   *
   * `null` cuando no hay ninguno: es la primera campaña, y decir «0» o «sin cambio» seria
   * inventarse una comparacion que no existe.
   */
  private async comparacionConElAnterior(cycle: { id: string; startsAt: Date }, areaId?: string) {
    const anterior = await this.prisma.scoped.performanceCycle.findFirst({
      // Una campaña de PRUEBA no es historia: compararse con ella mentiria.
      where: { status: 'CLOSED', isTest: false, startsAt: { lt: cycle.startsAt } },
      orderBy: { startsAt: 'desc' },
      select: { id: true, name: true, startsAt: true },
    });
    if (!anterior) return null;

    // Con un area elegida, se compara con lo que esa MISMA area saco antes: compararla con la empresa
    // entera diria que mejoro o empeoro algo que no se midio.
    const delArea = areaId
      ? (
          await this.prisma.scoped.user.findMany({
            where: { OR: [{ areaId }, { area: { parentId: areaId } }] },
            select: { id: true },
          })
        ).map((persona) => persona.id)
      : null;
    const reviews = await this.prisma.scoped.performanceReview.findMany({
      where: { cycleId: anterior.id, status: { not: 'PROPOSED' }, ...(delArea ? { subjectUserId: { in: delArea } } : {}) },
      select: { status: true, score: true, signedAt: true },
    });
    return { id: anterior.id, name: anterior.name, startsAt: anterior.startsAt, ...resumirEvaluaciones(reviews) };
  }

  /**
   * EL CONSOLIDADO EN EXCEL: lo mismo que enseña la pantalla, entero.
   *
   * La pantalla se queda en 100 filas porque nadie lee 900 en una ventana; el archivo va completo,
   * que es lo que se guarda como evidencia del año. Las filas salen del MISMO metodo que pinta la
   * pantalla —no de una consulta paralela—: un informe que no cuadra con lo que se acaba de mirar
   * destruye la confianza en los dos a la vez.
   */
  async cycleSummaryXlsx(id: string, areaId?: string): Promise<{ archivo: Buffer; nombre: string }> {
    const datos = await this.cycleSummary(id, areaId);
    const tenant = await this.prisma.scoped.tenant.findUnique({
      where: { id: this.prisma.currentTenantId },
      select: { name: true },
    });

    const porNombreDeFormulario = new Map(
      datos.cycle.forms.map((cycleForm) => [cycleForm.id, cycleForm.form.name]),
    );

    const archivo = await libroDeConsolidado(
      {
        empresa: tenant?.name ?? 'Ascent',
        cicloNombre: datos.cycle.name,
        generadoEn: new Date(),
        abre: datos.cycle.startsAt,
        cierra: datos.cycle.endsAt,
        estado: ESTADO_DE_CICLO[datos.cycle.status] ?? datos.cycle.status,
      },
      datos.porFormulario,
      datos.items.map((item) => ({
        subjectName: item.subjectName,
        subjectJobTitle: item.subjectJobTitle,
        subjectArea: item.subjectArea,
        formulario: porNombreDeFormulario.get(item.cycleFormId) ?? null,
        evaluatorName: item.evaluatorName,
        esAutoevaluacion: item.reviewerRole === 'SELF',
        entregada: item.status === 'SUBMITTED',
        score: item.score === null ? null : Number(item.score),
        firmadaEn: item.signedAt,
        perspectiva: PERSPECTIVAS[item.reviewerRole as Perspectiva]?.label,
      })),
      {
        perspectivas: (['MANAGER', 'SELF', 'PEER', 'DIRECT_REPORT', 'CLIENT'] as Perspectiva[])
          .filter((clave) => datos.personas.some((persona) => persona.porPerspectiva[clave] !== undefined))
          .map((clave) => ({ clave, rotulo: PERSPECTIVAS[clave].label })),
        notasFinales: datos.personas.map((persona) => ({
          nombre: persona.subjectName,
          cargo: persona.subjectJobTitle,
          area: persona.subjectArea,
          porPerspectiva: persona.porPerspectiva,
          notaFinal: persona.notaFinal,
        })),
        porGrupo: datos.porGrupo,
        pesos: Object.entries(datos.pesos)
          .filter(([, peso]) => (peso ?? 0) > 0)
          .map(([clave, peso]) => `${PERSPECTIVAS[clave as Perspectiva].label} ${peso}`)
          .join(' · '),
      },
    );

    // El nombre lleva el ciclo y la fecha: dos descargas del mismo ciclo en semanas distintas no
    // pueden llamarse igual en la carpeta de quien audita.
    const fecha = new Date().toISOString().slice(0, 10);
    const limpio = datos.cycle.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    return { archivo, nombre: `desempeno-${limpio}-${fecha}.xlsx` };
  }

  /**
   * Los nombres de las personas, en un viaje.
   *
   * `performance_reviews` guarda ids y no expone relacion hacia `users` —igual que
   * `certification_grants`— asi que se resuelven aparte. Una consulta por fila serian doscientas
   * para pintar una lista.
   */
  private async conNombres<T extends { subjectUserId: string; evaluatorUserId: string }>(reviews: T[]) {
    const ids = [...new Set(reviews.flatMap((review) => [review.subjectUserId, review.evaluatorUserId]))];
    const gente = await this.prisma.scoped.user.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        fullName: true,
        jobTitle: { select: { name: true } },
        /*
          EL AREA, Y TAMBIEN SU MADRE (2026-09-20).

          Desde que hay SUB-AREAS, `area.name` es «Nomina», no «Gestion Humana». Sin la madre, el
          corte «Por area» del consolidado pasaria a listar sub-areas sueltas y **desapareceria el
          total del area grande** — que es justo la lectura que hace quien decide a donde llevar la
          formacion del año.

          Se traen las dos: cada fila nominal dice su SUB-AREA —es donde trabaja esa persona, y es
          la evidencia— y el analisis agrupa por la MADRE. Ver `areaRaiz`.
        */
        area: { select: { name: true, parent: { select: { name: true } } } },
      },
    });
    const porId = new Map(gente.map((persona) => [persona.id, persona]));

    return reviews.map((review) => {
      const persona = porId.get(review.subjectUserId);
      return {
        ...review,
        subjectName: persona?.fullName ?? null,
        subjectJobTitle: persona?.jobTitle?.name ?? null,
        /** Donde trabaja: la SUB-AREA si la tiene. Va en la fila nominal. */
        subjectArea: persona?.area?.name ?? null,
        /** El area grande de la que cuelga; sin madre, ella misma. Por aqui AGRUPA el analisis. */
        areaRaiz: persona?.area?.parent?.name ?? persona?.area?.name ?? null,
        evaluatorName: porId.get(review.evaluatorUserId)?.fullName ?? null,
      };
    });
  }
}

/**
 * LAS CUATRO CIFRAS de un monton de evaluaciones.
 *
 * Fuera de la clase porque no consulta nada, y en un solo sitio porque se usa para la campaña
 * entera y para cada formulario: contarlas dos veces con dos codigos es como acaban sin cuadrar.
 */
/** El tipo de aviso del recordatorio que se manda a mano: con el se sabe a quien ya se aviso hoy. */
const RECORDATORIO_MANUAL = 'PERFORMANCE_MANUAL_REMINDER';

/** Como se dice cada estado de ciclo en un archivo que lee alguien de fuera. */
const ESTADO_DE_CICLO: Record<string, string> = {
  DRAFT: 'Borrador',
  OPEN: 'Abierto',
  CLOSED: 'Cerrado',
};

function resumirEvaluaciones(reviews: { status: string; score: Prisma.Decimal | null; signedAt: Date | null }[]) {
  const entregadas = reviews.filter((review) => review.status === 'SUBMITTED');
  const conNota = entregadas.filter((review) => review.score !== null);

  return {
    total: reviews.length,
    entregadas: entregadas.length,
    firmadas: reviews.filter((review) => review.signedAt !== null).length,
    promedio:
      conNota.length === 0
        ? null
        : Math.round((conNota.reduce((suma, review) => suma + Number(review.score), 0) / conNota.length) * 10) / 10,
  };
}

/**
 * EL PROMEDIO DE UN MONTON DE RESPUESTAS DE LA MISMA COMPETENCIA, en porcentaje de su escala.
 *
 * Comparte regla con `calcularNota` y por eso vive al lado: lo que no se respondio **no cuenta como
 * cero** —se sale del promedio y del denominador—, y una competencia de solo texto no tiene nota.
 * Si las dos funciones divergieran, la nota de una persona y el promedio de su competencia dirian
 * cosas distintas sobre los mismos numeros.
 */
function promediarRespuestas(
  escala: EscalaCompetencia,
  filas: { value: number | null; scorePct?: Prisma.Decimal | null; gradeLabel?: string | null }[],
): number | null {
  const notas = filas
    .map((fila) => pctDeRespuesta(fila, escala))
    .filter((nota): nota is number => nota !== null);
  if (notas.length === 0) return null;
  return Math.round((notas.reduce((suma, nota) => suma + nota, 0) / notas.length) * 10) / 10;
}

/**
 * UNA RESPUESTA EN PORCENTAJE. Las de ahora lo traen guardado (`scorePct`, calculado al entregar con
 * la escala del grupo); las de antes se calculan con la escala de su competencia, como siempre. Una
 * respuesta con grados y sin `scorePct` es «No aplica» o abierta: no tiene nota, y no se le inventa.
 */
function pctDeRespuesta(
  fila: { value: number | null; scorePct?: Prisma.Decimal | null; gradeLabel?: string | null },
  escala: EscalaCompetencia,
): number | null {
  if (fila.scorePct !== undefined && fila.scorePct !== null) return Number(fila.scorePct);
  if (fila.gradeLabel) return null;
  return notaDeRespuesta(escala, fila.value);
}

/**
 * LA NOTA FINAL DE UNA PERSONA EN UNA CAMPAÑA: sus evaluaciones entregadas, promediadas dentro de
 * cada perspectiva y ponderadas entre ellas con los pesos de la campaña. Las campañas de antes no
 * tienen pesos: alli la nota final es la del jefe.
 */
function notaFinalDe(
  reviews: { reviewerRole: string; status: string; score: Prisma.Decimal | null | unknown }[],
  pesos: Prisma.JsonValue | null,
): number | null {
  const porPerspectiva: Partial<Record<Perspectiva, number[]>> = {};
  for (const review of reviews) {
    if (review.status !== 'SUBMITTED' || review.score === null || review.score === undefined) continue;
    const rol = review.reviewerRole as Perspectiva;
    porPerspectiva[rol] = [...(porPerspectiva[rol] ?? []), Number(review.score)];
  }
  return notaFinal(porPerspectiva, (pesos as Partial<Record<Perspectiva, number>> | null) ?? PESOS_DE_ANTES);
}

/**
 * LO QUE VE LA PERSONA EVALUADA de quien la califico: el nombre de su jefe si; el de un par, un
 * colaborador o un cliente, no. Sin anonimato nadie le dice a un compañero lo que de verdad piensa,
 * y el 360 se convierte en un intercambio de cortesias.
 */
function anonimizarParaElEvaluado<T extends { reviewerRole: string; evaluatorName: string | null; evaluatorUserId: string }>(
  review: T,
): T {
  const perspectiva = PERSPECTIVAS[review.reviewerRole as Perspectiva];
  if (!perspectiva?.anonima) return review;
  return { ...review, evaluatorName: null, evaluatorUserId: '' };
}

/**
 * DE LO MAS FLOJO A LO MAS FUERTE, y lo que no tiene nota al final.
 *
 * Es el orden de una lista que se lee para DECIDIR: lo que hay que reforzar primero, primero. Lo
 * que no tiene nota —solo texto, o nadie respondio— no compite en un orden que no tiene, y ponerlo
 * arriba como si fuera un cero seria acusar de algo que nadie evaluo.
 */
function ordenarPorPromedio(a: { promedio: number | null }, b: { promedio: number | null }): number {
  if (a.promedio === null) return b.promedio === null ? 0 : 1;
  if (b.promedio === null) return -1;
  return a.promedio - b.promedio;
}
