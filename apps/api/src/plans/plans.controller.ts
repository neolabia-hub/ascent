import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Res, StreamableFile } from '@nestjs/common';
import {
  addPlanItemSchema,
  approvePlanSchema,
  createTrainingPlanSchema,
  deletePlanSchema,
  reopenPlanSchema,
  listPlansQuerySchema,
  updatePlanItemSchema,
  updateTrainingPlanSchema,
} from '@neo-pulse/shared';
import { CurrentUser, RequirePermissions } from '../common/decorators.js';
import type { AuthUser } from '../common/types.js';
import { PlansService } from './plans.service.js';

/**
 * Plan de capacitacion anual. Armarlo es gestion (`plans:manage`); APROBARLO exige
 * `plans:approve`, porque congela los proyectados y crea obligaciones para toda la empresa.
 */
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @RequirePermissions('plans:manage')
  list(@CurrentUser() actor: AuthUser, @Query() query: Record<string, string>) {
    return this.plans.list(actor, listPlansQuerySchema.parse(query));
  }

  /** El plan anual en Excel, para el auditor (Res. 0312, item 1.2.1). */
  @Get(':id/xlsx')
  @RequirePermissions('plans:manage')
  @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  async excel(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: { setHeader: (k: string, v: string) => void },
  ) {
    const { archivo, nombre } = await this.plans.excel(actor, id);
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    // StreamableFile y no el Buffer: un Buffer se serializaria como JSON y el archivo llegaria roto.
    return new StreamableFile(archivo);
  }

  @Get(':id')
  @RequirePermissions('plans:manage')
  getById(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.plans.getById(actor, id);
  }

  @Post()
  @RequirePermissions('plans:manage')
  create(@CurrentUser() actor: AuthUser, @Body() body: unknown) {
    return this.plans.create(actor, createTrainingPlanSchema.parse(body));
  }

  @Patch(':id')
  @RequirePermissions('plans:manage')
  update(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.plans.update(actor, id, updateTrainingPlanSchema.parse(body));
  }

  /**
   * Borrar el plan. `plans:approve` y no `plans:manage`: puede revocar de una vez las
   * obligaciones de mucha gente, y eso pesa lo mismo que crearlas.
   */
  @Delete(':id')
  @RequirePermissions('plans:approve')
  remove(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.plans.remove(actor, id, deletePlanSchema.parse(body));
  }

  @Post(':id/items')
  @RequirePermissions('plans:manage')
  addItem(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.plans.addItem(actor, id, addPlanItemSchema.parse(body));
  }

  @Patch('items/:itemId')
  @RequirePermissions('plans:manage')
  updateItem(@CurrentUser() actor: AuthUser, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown) {
    return this.plans.updateItem(actor, itemId, updatePlanItemSchema.parse(body));
  }

  @Delete('items/:itemId')
  @RequirePermissions('plans:manage')
  removeItem(@CurrentUser() actor: AuthUser, @Param('itemId', ParseUUIDPipe) itemId: string) {
    return this.plans.removeItem(actor, itemId);
  }

  @Post(':id/approve')
  @RequirePermissions('plans:approve')
  approve(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.plans.approve(actor, id, approvePlanSchema.parse(body));
  }

  @Post(':id/activate')
  @RequirePermissions('plans:approve')
  activate(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.plans.changeStatus(actor, id, 'ACTIVE');
  }

  // REABRIR: la salida para un plan cerrado por error, que desde la Decision #71 se queda con el
  // año entero y no deja planear. Va con `plans:approve`, igual que cerrarlo, y exige motivo.
  @Post(':id/reopen')
  @RequirePermissions('plans:approve')
  reopen(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.plans.reopen(actor, id, reopenPlanSchema.parse(body));
  }

  @Post(':id/close')
  @RequirePermissions('plans:approve')
  close(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.plans.changeStatus(actor, id, 'CLOSED');
  }
}
