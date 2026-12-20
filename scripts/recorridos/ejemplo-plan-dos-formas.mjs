/**
 * EJEMPLO PARA REVISAR EN DEV (2026-12-20): un plan de 2028 con las DOS formas de jornada.
 *   - «Ejemplo · Manejo defensivo»: OBLIGATORIA para el cargo de quien administra, citacion.
 *   - «Ejemplo · Pausas activas ARL»: VOLUNTARIA, toda la empresa, 30 esperadas.
 * Se aprueba el plan para ver el lado del aprendiz. No es una prueba: deja los datos para mirarlos.
 */
import { crearCliente } from './api.mjs';

const admin = crearCliente();
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const yo = (await admin.get('/auth/me')).cuerpo;
const tipo = ((await admin.get('/catalogs/activity-types')).cuerpo ?? []).find((t) => t.isSystem && t.active && t.config?.participatesInPlan === true);
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const proceso = (procesos.find((p) => p.active) ?? procesos[0]).id;
const marca = Date.now().toString().slice(-4);

async function formacion(nombre) {
  const ficha = await admin.post('/activities', { code: `EJP_${marca}_${nombre.length}`, name: `Ejemplo · ${nombre}`, activityTypeId: tipo.id, processId: proceso, modality: 'PRESENCIAL' });
  const versionId = (await admin.get(`/activities/${ficha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
  const leccion = await admin.post('/lessons', { title: nombre, estimatedMinutes: 5 });
  await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: nombre, body: 'Contenido de ejemplo.' } }] }) });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
  if (tipo.config?.requiresAssessment) {
    const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: `¿Entendiste ${nombre}?`, options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
    const examen = await admin.post('/assessments', { title: `Examen ${nombre}` });
    await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
  }
  if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
  }
  await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
  return { id: ficha.cuerpo.id, versionId };
}

const plan = await admin.post('/plans', { year: 2028, name: 'Ejemplo · Plan 2028 (para revisar)', objective: 'Ejemplo de las dos formas de jornada.', goalPct: 90 });
if (!plan.ok) { console.log('no se pudo crear el plan 2028:', plan.estado, JSON.stringify(plan.cuerpo).slice(0, 200)); process.exit(1); }

const manejo = await formacion('Manejo defensivo');
const j1 = await admin.post('/offerings', {
  activityVersionId: manejo.versionId, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: '2028-03-10', startTime: '08:00', endTime: '12:00',
  location: 'Auditorio principal', executedBy: 'PROPIOS', capacity: 40, audienceScope: { match: 'ALL', jobTitleIds: [process.env.CARGO_ID] }, // /auth/me trae el NOMBRE del cargo, no su id
});
await admin.post(`/offerings/${j1.cuerpo.id}/publish`, { confirm: true });

const arl = await formacion('Pausas activas ARL');
const j2 = await admin.post('/offerings', {
  activityVersionId: arl.versionId, kind: 'HYBRID', modality: 'PRESENCIAL', scheduledDate: '2028-04-15', startTime: '10:00', endTime: '11:00',
  location: 'Sala de bienestar', executedBy: 'ARL', capacity: 40, audienceScope: { match: 'ALL' }, voluntaria: true, proyectadoEstimado: 30,
});
await admin.post(`/offerings/${j2.cuerpo.id}/publish`, { confirm: true });

const aprobado = await admin.post(`/plans/${plan.cuerpo.id}/approve`, { confirm: true });
console.log(JSON.stringify({
  plan: plan.cuerpo.id,
  obligatoria: { formacion: manejo.id, jornada: j1.cuerpo.id },
  voluntaria: { formacion: arl.id, jornada: j2.cuerpo.id },
  aprobado: aprobado.ok, obligaciones: aprobado.cuerpo?.assignments, citados: aprobado.cuerpo?.citados,
}));
