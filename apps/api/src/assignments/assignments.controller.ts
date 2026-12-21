import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  audienceRuleSchema,
  createAssignmentRuleSchema,
  createAssignmentSchema,
  createAudienceSchema,
  listAssignmentsQuerySchema,
  setActivityRequirementSchema,
  toggleJobTitleMatrixSchema,
  updateAssignmentRuleSchema,
  updateAudienceSchema,
  waiveAssignmentSchema,
} from '@neo-pulse/shared';
import { CurrentUser, RequirePermissions } from '../common/decorators.js';
import type { AuthUser } from '../common/types.js';
import { AssignmentsService } from './assignments.service.js';
import { AudiencesService } from './audiences.service.js';

/**
 * Obligacion formativa: AUDIENCIAS (a quienes), REQUISITOS (que se les exige) y ASIGNACIONES
 * (la obligacion concreta de cada persona).
 *
 * Definir audiencias es configuracion del tenant (`audiences:manage`); asignar y consultar es
 * gestion diaria (`assignments:manage`, que el Analista si tiene).
 */
@Controller()
export class AssignmentsController {
  constructor(
    private readonly assignments: AssignmentsService,
    private readonly audiences: AudiencesService,
  ) {}

  // ─────────────────────────── Audiencias ───────────────────────────

  @Get('audiences')
  @RequirePermissions('assignments:manage')
  listAudiences() {
    return this.audiences.list();
  }

  @Get('audiences/:id')
  @RequirePermissions('assignments:manage')
  getAudience(@Param('id', ParseUUIDPipe) id: string) {
    return this.audiences.getById(id);
  }

  /** Cuantas personas alcanzaria la regla, ANTES de guardarla. */
  @Post('audiences/preview')
  @RequirePermissions('assignments:manage')
  previewAudience(@Body() body: unknown) {
    return this.audiences.preview(audienceRuleSchema.parse(body));
  }

  @Post('audiences')
  @RequirePermissions('audiences:manage')
  createAudience(@CurrentUser() actor: AuthUser, @Body() body: unknown) {
    return this.audiences.create(actor, createAudienceSchema.parse(body));
  }

  @Patch('audiences/:id')
  @RequirePermissions('audiences:manage')
  updateAudience(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.audiences.update(actor, id, updateAudienceSchema.parse(body));
  }

  @Delete('audiences/:id')
  @RequirePermissions('audiences:manage')
  deactivateAudience(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.audiences.deactivate(actor, id);
  }

  // ─────────────────────────── Requisitos ───────────────────────────

  @Get('assignment-rules')
  @RequirePermissions('assignments:manage')
  listRules(@CurrentUser() actor: AuthUser) {
    return this.assignments.listRules(actor);
  }

  @Post('assignment-rules')
  @RequirePermissions('assignments:manage')
  async createRule(@CurrentUser() actor: AuthUser, @Body() body: unknown) {
    const input = createAssignmentRuleSchema.parse(body);
    await this.assignments.exigirAlcance(actor, { activityId: input.targetId });
    return this.assignments.createRule(actor, input);
  }

  @Patch('assignment-rules/:id')
  @RequirePermissions('assignments:manage')
  async updateRule(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.assignments.exigirAlcance(actor, { ruleId: id });
    return this.assignments.updateRule(actor, id, updateAssignmentRuleSchema.parse(body));
  }

  @Get('assignment-rules/job-title-matrix')
  @RequirePermissions('assignments:manage')
  matrix(@CurrentUser() actor: AuthUser) {
    return this.assignments.jobTitleMatrix(actor);
  }

  @Post('assignment-rules/job-title-matrix')
  @RequirePermissions('assignments:manage')
  async toggleMatrix(@CurrentUser() actor: AuthUser, @Body() body: unknown) {
    const input = toggleJobTitleMatrixSchema.parse(body);
    await this.assignments.exigirAlcance(actor, { activityId: input.activityId });
    return this.assignments.toggleJobTitleMatrix(actor, input);
  }

  // ──────────────── Exigirla desde la formacion ────────────────

  /**
   * Las tres rutas que hacen que el analista no tenga que salir de la formacion para decir a
   * quien se le exige. Por debajo son audiencias y requisitos de siempre; la diferencia es que
   * aqui se piden con las palabras del negocio y en una sola operacion.
   */
  @Get('activities/:activityId/requirements')
  @RequirePermissions('assignments:manage')
  async activityRequirements(@CurrentUser() actor: AuthUser, @Param('activityId', ParseUUIDPipe) activityId: string) {
    await this.assignments.exigirAlcance(actor, { activityId });
    return this.assignments.activityRequirements(activityId);
  }

  /** Como se exigira al publicar, ajustado para esta formacion (Decision #199). */
  @Get('activities/:activityId/requirements/al-publicar')
  @RequirePermissions('assignments:manage')
  async exigenciaAlPublicar(@CurrentUser() actor: AuthUser, @Param('activityId', ParseUUIDPipe) activityId: string) {
    await this.assignments.exigirAlcance(actor, { activityId });
    return this.assignments.exigenciaAlPublicar(activityId);
  }

  @Put('activities/:activityId/requirements/al-publicar')
  @RequirePermissions('assignments:manage')
  async guardarExigenciaAlPublicar(
    @CurrentUser() actor: AuthUser,
    @Param('activityId', ParseUUIDPipe) activityId: string,
    @Body() body: unknown,
  ) {
    await this.assignments.exigirAlcance(actor, { activityId });
    return this.assignments.guardarExigenciaAlPublicar(actor, activityId, body);
  }

  @Post('activities/:activityId/requirements')
  @RequirePermissions('assignments:manage')
  async setActivityRequirement(
    @CurrentUser() actor: AuthUser,
    @Param('activityId', ParseUUIDPipe) activityId: string,
    @Body() body: unknown,
  ) {
    const input = setActivityRequirementSchema.parse({ ...(body as object), activityId });
    await this.assignments.exigirAlcance(actor, { activityId });
    return this.assignments.setActivityRequirement(actor, input);
  }

  @Delete('activities/:activityId/requirements/:ruleId')
  @RequirePermissions('assignments:manage')
  async retireActivityRequirement(
    @CurrentUser() actor: AuthUser,
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
  ) {
    await this.assignments.exigirAlcance(actor, { ruleId });
    return this.assignments.retireActivityRequirement(actor, ruleId);
  }

  // ─────────────────────────── Asignaciones ───────────────────────────

  @Get('assignments')
  @RequirePermissions('assignments:manage')
  list(@CurrentUser() actor: AuthUser, @Query() query: Record<string, string>) {
    return this.assignments.list(listAssignmentsQuerySchema.parse(query), actor);
  }

  @Post('assignments')
  @RequirePermissions('assignments:manage')
  async create(@CurrentUser() actor: AuthUser, @Body() body: unknown) {
    const input = createAssignmentSchema.parse(body);
    await this.assignments.exigirAlcance(actor, { activityId: input.targetId });
    return this.assignments.createManual(actor, input);
  }

  @Post('assignments/:id/volver-a-exigir')
  @RequirePermissions('assignments:manage')
  async volverAExigir(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const motivo = typeof (body as { motivo?: unknown })?.motivo === 'string' ? (body as { motivo: string }).motivo.trim() : '';
    if (motivo.length < 10 || motivo.length > 500) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Escribe el motivo (mínimo 10 caracteres).' });
    }
    return this.assignments.volverAExigir(actor, id, motivo);
  }

  @Post('assignments/:id/waive')
  @RequirePermissions('assignments:manage')
  async waive(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.assignments.exigirAlcance(actor, { assignmentId: id });
    return this.assignments.waive(actor, id, waiveAssignmentSchema.parse(body));
  }
}
