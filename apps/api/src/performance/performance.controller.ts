import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser, RequirePermissions } from '../common/decorators.js';
import type { AuthUser } from '../common/types.js';
import { PerformanceService } from './performance.service.js';

/** El filtro de area llega por la URL: lo que no es un id se ignora en vez de romper la consulta. */
const areaValida = (area: string | undefined) =>
  area && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(area) ? area : undefined;

/**
 * EVALUACION DE DESEMPENO (Decision #134).
 *
 * Tres públicos, y por eso tres grupos de rutas:
 *
 *   /desempeno/competencias, /formularios, /ciclos   Gestion Humana configura y abre  -> performance:manage
 *   /desempeno/mis-evaluaciones, /:id                quien califica responde          -> por IDENTIDAD
 *   /desempeno/sobre-mi                              la persona lee lo suyo y firma   -> performance:read_own
 *
 * Calificar NO tiene permiso propio a proposito: se autoriza porque esa evaluacion esta asignada a
 * ti. Un permiso global de "evaluar" dejaria a cualquiera con el rol calificando a cualquiera.
 */
@Controller('desempeno')
export class PerformanceController {
  constructor(private readonly performance: PerformanceService) {}

  // ── Configuracion ──────────────────────────────────────────────────────

  @Get('competencias')
  @RequirePermissions('performance:manage')
  listCompetencies() {
    return this.performance.listCompetencies();
  }

  @Post('competencias')
  @RequirePermissions('performance:manage')
  createCompetency(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.createCompetency(body, user);
  }

  @Patch('competencias/:id')
  @RequirePermissions('performance:manage')
  updateCompetency(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.updateCompetency(id, body, user);
  }

  /** Copiar competencias de la biblioteca de la plataforma a la propia (2026-10-15). */
  @Post('competencias/importar')
  @RequirePermissions('performance:manage')
  @HttpCode(200)
  importLibrary(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.importLibrary(body, user);
  }

  /** Solo si ningun modelo la usa y nadie la ha respondido; si no, se desactiva. */
  @Delete('competencias/:id')
  @RequirePermissions('performance:manage')
  deleteCompetency(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.deleteCompetency(id, user);
  }

  @Post('competencias/:id/duplicar')
  @RequirePermissions('performance:manage')
  duplicateCompetency(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.duplicateCompetency(id, user);
  }

  @Delete('formularios/:id')
  @RequirePermissions('performance:manage')
  deleteForm(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.deleteForm(id, user);
  }

  @Get('formularios')
  @RequirePermissions('performance:manage')
  listForms() {
    return this.performance.listForms();
  }

  @Post('formularios')
  @RequirePermissions('performance:manage')
  createForm(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.saveForm(null, body, user);
  }

  @Patch('formularios/:id')
  @RequirePermissions('performance:manage')
  updateForm(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.saveForm(id, body, user);
  }

  // ── Ciclos ─────────────────────────────────────────────────────────────

  @Get('ciclos')
  @RequirePermissions('performance:manage')
  listCycles() {
    return this.performance.listCycles();
  }

  @Post('ciclos')
  @RequirePermissions('performance:manage')
  createCycle(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.createCycle(body, user);
  }

  /**
   * ABRIR es el momento irreversible: congela el formulario y crea las evaluaciones.
   *
   * Devuelve a quien no se le pudo asignar jefe, con el motivo. Abrir en silencio dejando gente
   * fuera es como se descubre en diciembre que media empresa no fue evaluada.
   */
  @Post('ciclos/:id/abrir')
  @RequirePermissions('performance:manage')
  @HttpCode(200)
  openCycle(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.openCycle(id, user);
  }

  /**
   * Las personas para ELEGIR al asignar a mano. Ruta propia y no `/users/pickable`, que pide
   * `assignments:manage`: quien gestiona el desempeño no tiene por que gestionar la formacion.
   */
  @Get('personas')
  @RequirePermissions('performance:manage')
  listPeople() {
    return this.performance.listPeople();
  }

  /** Lo que pasaria al abrir, sin abrir: a quien le toca que modelo y quien se queda fuera. */
  @Get('ciclos/:id/vista-previa')
  @RequirePermissions('performance:manage')
  previewCycle(@Param('id') id: string) {
    return this.performance.previewCycle(id);
  }

  /** Recordar AHORA a quien tiene evaluaciones sin entregar. Una vez al dia por persona. */
  @Post('ciclos/:id/recordar')
  @RequirePermissions('performance:manage')
  @HttpCode(200)
  remindPending(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.remindPending(id, user);
  }

  /** Asignar una evaluacion a mano: pruebas, excepciones y 360. */
  @Post('ciclos/:id/asignar')
  @RequirePermissions('performance:manage')
  assignManually(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.assignManually(id, body, user);
  }

  /** La de prueba y la de borrador, sin mas; la real abierta o cerrada, escribiendo su nombre. */
  @Delete('ciclos/:id')
  @RequirePermissions('performance:manage')
  deleteCycle(@Param('id') id: string, @Query('confirmar') confirmar: string | undefined, @CurrentUser() user: AuthUser) {
    return this.performance.deleteCycle(id, user, confirmar);
  }

  @Delete('evaluaciones/:id')
  @RequirePermissions('performance:manage')
  deleteReview(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.deleteReview(id, user);
  }

  @Post('ciclos/:id/cerrar')
  @RequirePermissions('performance:manage')
  @HttpCode(200)
  closeCycle(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.closeCycle(id, user);
  }

  @Get('ciclos/:id/consolidado')
  @RequirePermissions('performance:read_all')
  cycleSummary(@Param('id') id: string, @Query('area') area?: string) {
    return this.performance.cycleSummary(id, areaValida(area));
  }

  /**
   * EL MISMO CONSOLIDADO, EN EXCEL. La pantalla enseña 100 filas; esto va entero.
   *
   * `StreamableFile` y no el Buffer pelado: devolver un Buffer hace que Nest lo serialice como JSON
   * y el archivo llega corrupto. El nombre del fichero lo pone el servicio —lleva ciclo y fecha—
   * porque dos descargas del mismo ciclo en semanas distintas no pueden llamarse igual.
   */
  @Get('ciclos/:id/consolidado/xlsx')
  @RequirePermissions('performance:read_all')
  @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  async cycleSummaryXlsx(@Param('id') id: string, @Query('area') area: string | undefined, @Res({ passthrough: true }) res: Response) {
    const { archivo, nombre } = await this.performance.cycleSummaryXlsx(id, areaValida(area));
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    return new StreamableFile(archivo);
  }

  // ── Evaluar y leer lo propio ───────────────────────────────────────────

  /** Lo que me toca responder. Sin permiso: se responde porque te la asignaron. */
  @Get('mis-evaluaciones')
  myReviews(@CurrentUser() user: AuthUser) {
    return this.performance.myReviews(user);
  }

  @Get('sobre-mi')
  @RequirePermissions('performance:read_own')
  aboutMe(@CurrentUser() user: AuthUser) {
    return this.performance.aboutMe(user);
  }

  /** Quien me evalua en cada campaña abierta: el jefe con nombre, las anonimas solo contadas. */
  @Get('quien-me-evalua')
  @RequirePermissions('performance:read_own')
  quienMeEvalua(@CurrentUser() user: AuthUser) {
    return this.performance.quienMeEvalua(user);
  }

  // ── Clientes internos por nominacion (360°): la persona propone, su jefe aprueba ──
  // Sin permiso propio: se autoriza por IDENTIDAD (ser la persona evaluada, o su jefe en la campaña).

  @Get('nominaciones/mias')
  misNominaciones(@CurrentUser() user: AuthUser) {
    return this.performance.misNominaciones(user);
  }

  @Get('nominaciones/personas')
  personasParaNominar(@CurrentUser() user: AuthUser) {
    return this.performance.personasParaNominar(user);
  }

  @Post('ciclos/:id/nominar')
  @HttpCode(200)
  nominar(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.nominar(id, body, user);
  }

  @Delete('nominaciones/:id')
  quitarNominacion(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.quitarNominacion(id, user);
  }

  @Get('nominaciones/por-aprobar')
  nominacionesPorAprobar(@CurrentUser() user: AuthUser) {
    return this.performance.nominacionesPorAprobar(user);
  }

  @Post('nominaciones/:id/aprobar')
  @HttpCode(200)
  aprobarNominacion(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.decidirNominacion(id, true, user);
  }

  @Post('nominaciones/:id/rechazar')
  @HttpCode(200)
  rechazarNominacion(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.decidirNominacion(id, false, user);
  }

  /** Mi perfil de competencias: en que soy fuerte, que desarrollar y como he ido. */
  @Get('mis-competencias')
  @RequirePermissions('performance:read_own')
  myCompetencies(@CurrentUser() user: AuthUser) {
    return this.performance.perfilDeCompetencias(user.id, true);
  }

  /** El perfil de competencias de una persona, para quien lee los resultados de todos. */
  @Get('personas/:userId/competencias')
  @RequirePermissions('performance:read_all')
  competenciesOf(@Param('userId') userId: string) {
    return this.performance.perfilDeCompetencias(userId, false);
  }

  @Get(':id')
  getReview(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.performance.getReview(id, user);
  }

  @Post(':id/entregar')
  @HttpCode(200)
  submitReview(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.performance.submitReview(id, body, user);
  }

  /** Firmar es reconocer que la conversacion ocurrio, no estar de acuerdo. */
  @Post(':id/firmar')
  @HttpCode(200)
  signReview(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.performance.signReview(id, user, req.ip ?? null);
  }
}
