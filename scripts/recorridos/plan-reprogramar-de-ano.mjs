/**
 * REPROGRAMAR A OTRO AÑO TAMBIEN LA PONE EN EL PLAN DE ESE AÑO (2026-12-20).
 *
 * El caso real (produccion, «Prueba PAC»): jornada creada para diciembre de 2026 —plan 2026
 * cerrado, no entra— y reprogramada a enero de 2027 con el plan 2027 en BORRADOR. No entraba,
 * porque la regla #75 solo corria al crear. Aqui:
 *   1. Plan del año Y en borrador; la jornada se crea en el año Y+1 (sin plan en borrador): no entra.
 *   2. Se reprograma al año Y: entra sola al plan Y, en el mes de su fecha nueva.
 *   3. Reprogramarla otra vez dentro del año no crea un segundo renglon.
 * Crea y borra su propio plan.
 */
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const tipo = ((await admin.get('/catalogs/activity-types')).cuerpo ?? []).find((t) => t.isSystem && t.active && t.config?.participatesInPlan === true);
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];

const ficha = await admin.post('/activities', {
  code: `PRA_${marca}`, name: `Reprogramar de año ${marca}`, activityTypeId: tipo.id,
  processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL',
});
const versionId = (await admin.get(`/activities/${ficha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
const leccion = await admin.post('/lessons', { title: `Reprogramar ${marca}`, estimatedMinutes: 5 });
await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido.' } }] }) });
await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
if (tipo.config?.requiresAssessment) {
  const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
  const examen = await admin.post('/assessments', { title: `Examen reprogramar ${marca}` });
  await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
}
if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
}
await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });

// Un año Y libre cuyo Y+1 tampoco tenga plan en borrador.
const planes = (await admin.get('/plans')).cuerpo;
const lista = planes?.items ?? planes ?? [];
const ocupado = (y) => lista.some((p) => p.year === y);
const borrador = (y) => lista.some((p) => p.year === y && p.status === 'DRAFT');
let ano = 2080;
while (ocupado(ano) || borrador(ano + 1)) ano += 1;

paso(1, `PLAN ${ano} en borrador; la jornada se crea en ${ano + 1}: no entra`);
const plan = await admin.post('/plans', { year: ano, name: `Plan reprogramar ${ano} ${marca}`, objective: 'Recorrido automatico.', goalPct: 80 });
comprobar(plan.ok, `plan ${ano} creado`, `${plan.estado}`);
const j = await admin.post('/offerings', {
  activityVersionId: versionId, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: `${ano + 1}-12-15`, startTime: '08:00', endTime: '12:00',
  location: 'Sala 1', executedBy: 'PROPIOS', capacity: null, audienceScope: { match: 'ALL' },
});
await admin.post(`/offerings/${j.cuerpo.id}/publish`, { confirm: true });
const renglones = async () => ((await admin.get(`/plans/${plan.cuerpo.id}`)).cuerpo?.items ?? []).filter((i) => i.offering?.id === j.cuerpo.id);
comprobar((await renglones()).length === 0, 'no esta en el plan (su fecha es de otro año)', `esta ${(await renglones()).length} veces`);

paso(2, `REPROGRAMADA a enero de ${ano}: entra sola`);
const r = await admin.post(`/offerings/${j.cuerpo.id}/reprogramar`, { scheduledDate: `${ano}-01-15`, reason: 'Recorrido: se mueve al año del plan en borrador.' });
comprobar(r.ok, 'reprogramada', `${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 200)}`);
const tras = await renglones();
comprobar(tras.length === 1 && tras[0].plannedMonth === 1, `entro al plan ${ano}, en enero`, JSON.stringify(tras.map((i) => i.plannedMonth)));

paso(3, 'OTRA VEZ dentro del año: no crea un segundo renglon');
await admin.post(`/offerings/${j.cuerpo.id}/reprogramar`, { scheduledDate: `${ano}-01-20`, reason: 'Recorrido: otro dia del mismo mes.' });
comprobar((await renglones()).length === 1, 'sigue siendo un renglon', `hay ${(await renglones()).length}`);

const borrar = await admin.pedir(`/plans/${plan.cuerpo.id}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) });
comprobar(borrar.ok, 'plan de prueba borrado', `${borrar.estado} ${JSON.stringify(borrar.cuerpo).slice(0, 160)}`);
resumen();
