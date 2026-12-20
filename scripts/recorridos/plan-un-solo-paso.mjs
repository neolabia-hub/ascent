/**
 * EN EL PLAN, A QUIEN VA SE DICE UNA VEZ: EN LA JORNADA (2026-12-17, Decision #210).
 *
 * El cliente: «toca decir en Quiénes y luego convocar, doble trabajo». Ahora:
 *   1. Una capacitacion del plan con «Quiénes» VACIO.
 *   2. La vista previa de una jornada para un cargo cuenta a las personas de ese cargo, aunque
 *      nadie la deba todavia.
 *   3. Guardar la jornada escribe ese grupo en «Quiénes» (regla PLAN: no genera nada sola).
 *   4. Publicarla congela como proyectados ese mismo numero.
 *   5. Una segunda jornada para otro cargo suma su grupo a «Quiénes».
 *   6. APROBAR EL PLAN cita solas las jornadas de citacion, a su grupo.
 *   7. CANCELAR una jornada suelta su grupo de «Quiénes» si ninguna otra lo usa.
 * Trabaja en un plan de un año libre que crea y borra al final: no toca el plan real de dev.
 */
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const tipo = tipos.find((t) => t.isSystem && t.active && t.config?.participatesInPlan === true);
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const cargos = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).filter((c) => c.active);

paso(1, `CAPACITACION DEL PLAN con «Quiénes» vacio («${tipo?.name}»)`);
const ficha = await admin.post('/activities', {
  code: `PUS_${marca}`, name: `Plan un solo paso ${marca}`, activityTypeId: tipo.id,
  processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL',
});
comprobar(ficha.ok, 'formacion creada', `${ficha.estado} ${JSON.stringify(ficha.cuerpo).slice(0, 200)}`);
const versionId = (await admin.get(`/activities/${ficha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
const leccion = await admin.post('/lessons', { title: `Plan ${marca}`, estimatedMinutes: 5 });
await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido.' } }] }) });
await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
if (tipo.config?.requiresAssessment) {
  const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
  const examen = await admin.post('/assessments', { title: `Examen plan ${marca}` });
  await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
}
if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
}
const pub = await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
comprobar(pub.ok, 'contenido publicado', `${pub.estado} ${JSON.stringify(pub.cuerpo).slice(0, 200)}`);
const reglas = async () => ((await admin.get(`/activities/${ficha.cuerpo.id}/requirements`)).cuerpo ?? []).filter((r) => r.active !== false);
comprobar((await reglas()).length === 0, '«Quiénes» esta vacio', `tiene ${(await reglas()).length}`);

paso(2, 'LA VISTA PREVIA cuenta al grupo aunque nadie la deba');
// Un cargo con gente: el que mas personas tenga entre las facetas de la empresa.
const todos = (await admin.post('/offerings/proyectados', { activityVersionId: versionId, scope: { match: 'ALL' }, regionalId: null, hasta: null })).cuerpo;
const facetas = [...(todos?.facets?.jobTitles ?? [])].sort((a, b) => b.count - a.count);
const nombreDe = (id) => cargos.find((c) => c.id === id)?.name ?? id;
const [c1, c2] = facetas.map((f) => ({ ...f, name: nombreDe(f.id) }));
comprobar(todos?.count > 0 && c1 && c2, `toda la empresa: ${todos?.count}; cargos con gente: ${c1?.name} (${c1?.count}), ${c2?.name} (${c2?.count})`, JSON.stringify(todos).slice(0, 200));
const scope1 = { match: 'ALL', jobTitleIds: [c1.id] };
const vista = (await admin.post('/offerings/proyectados', { activityVersionId: versionId, scope: scope1, regionalId: null, hasta: null })).cuerpo;
comprobar(vista?.count === c1.count, `la jornada para «${c1.name}» proyecta ${c1.count}`, `proyecta ${vista?.count}`);

const planes = (await admin.get('/plans')).cuerpo;
const ocupados = new Set((planes?.items ?? planes ?? []).map((p) => p.year));
let ano = 2060;
while (ocupados.has(ano)) ano += 1;
const plan = await admin.post('/plans', { year: ano, name: `Plan un solo paso ${ano} ${marca}`, objective: 'Recorrido automatico.', goalPct: 80 });
comprobar(plan.ok, `plan de ${ano} en borrador`, `${plan.estado} ${JSON.stringify(plan.cuerpo).slice(0, 160)}`);

paso(3, 'GUARDAR LA JORNADA escribe el grupo en «Quiénes»');
const jornada = (scope, dia) => admin.post('/offerings', {
  activityVersionId: versionId, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: dia, startTime: '08:00', endTime: '12:00',
  location: 'Sala', executedBy: 'PROPIOS', capacity: null, audienceScope: scope,
});
const j1 = await jornada(scope1, `${ano}-03-10`);
comprobar(j1.ok, 'jornada creada', `${j1.estado} ${JSON.stringify(j1.cuerpo).slice(0, 200)}`);
const tras1 = await reglas();
comprobar(tras1.length === 1 && tras1[0].trigger === 'PLAN', 'en «Quiénes» hay UNA regla, del plan (no genera nada sola)', JSON.stringify(tras1.map((r) => r.trigger)));
const obligaciones = (await admin.get(`/assignments?targetId=${ficha.cuerpo.id}&pageSize=1`)).cuerpo?.total ?? 0;
comprobar(obligaciones === 0, 'y nadie la debe todavia: nacen al aprobar el plan', `ya hay ${obligaciones}`);

paso(4, 'PUBLICAR congela ese mismo numero');
const p1 = await admin.post(`/offerings/${j1.cuerpo.id}/publish`, { confirm: true });
const detalle = (await admin.get(`/offerings/${j1.cuerpo.id}`)).cuerpo;
comprobar(p1.ok && detalle?.projectedCount === c1.count, `proyectados congelados: ${c1.count}`, `${p1.estado} ${JSON.stringify(p1.cuerpo).slice(0, 160)} · ${detalle?.projectedCount}`);

paso(5, 'UNA SEGUNDA JORNADA para otro cargo suma su grupo');
const j2 = await jornada({ match: 'ALL', jobTitleIds: [c2.id] }, `${ano}-03-17`);
comprobar(j2.ok, 'segunda jornada creada', `${j2.estado}`);
comprobar((await reglas()).length === 2, '«Quiénes» tiene los dos grupos', `tiene ${(await reglas()).length}`);
const v2 = (await admin.get(`/offerings/${j2.cuerpo.id}/projected`)).cuerpo;
comprobar(v2?.count === c2.count, `la segunda proyecta solo a «${c2.name}» (${c2.count}), no a la suma`, `proyecta ${v2?.count}`);

const p2 = await admin.post(`/offerings/${j2.cuerpo.id}/publish`, { confirm: true });
comprobar(p2.ok, 'segunda jornada publicada', `${p2.estado}`);

paso(6, 'APROBAR EL PLAN cita solas las jornadas de citacion');
const enPlan = ((await admin.get(`/plans/${plan.cuerpo.id}`)).cuerpo?.items ?? []).length;
comprobar(enPlan === 2, 'las dos jornadas entraron solas al plan en borrador', `hay ${enPlan}`);
const aprobar = await admin.post(`/plans/${plan.cuerpo.id}/approve`, { confirm: true });
comprobar(aprobar.ok && aprobar.cuerpo?.jornadasDeCitacion === 2, `plan aprobado: ${aprobar.cuerpo?.assignments} obligaciones; ${aprobar.cuerpo?.jornadasDeCitacion} jornadas citandose en segundo plano`, `${aprobar.estado} ${JSON.stringify(aprobar.cuerpo).slice(0, 200)}`);
const inscritos = async (id) => ((await admin.get(`/offerings/${id}/roster`)).cuerpo?.items ?? (await admin.get(`/offerings/${id}/roster`)).cuerpo ?? []).length;
// La citacion sigue en segundo plano: se espera a que termine (hasta 2 minutos).
let i1 = 0;
let i2 = 0;
for (let intento = 0; intento < 60; intento += 1) {
  i1 = await inscritos(j1.cuerpo.id);
  i2 = await inscritos(j2.cuerpo.id);
  if (i1 === c1.count && i2 === c2.count) break;
  await new Promise((r) => setTimeout(r, 2000));
}
comprobar(i1 === c1.count && i2 === c2.count, `sin pulsar «Convocar a todos»: ${i1} citados en la primera y ${i2} en la segunda`, `${i1} de ${c1.count} y ${i2} de ${c2.count}`);

paso(7, 'CANCELAR una jornada suelta su grupo de «Quiénes»');
const cancelar = await admin.post(`/offerings/${j2.cuerpo.id}/cancel`, { cancelledReason: 'Recorrido: se cancela para probar que suelta su grupo.' });
comprobar(cancelar.ok, 'segunda jornada cancelada', `${cancelar.estado} ${JSON.stringify(cancelar.cuerpo).slice(0, 200)}`);
const quedan = await reglas();
comprobar(quedan.length === 1, `en «Quiénes» queda solo el grupo de la jornada viva`, `quedan ${quedan.length}`);

// Limpieza: el plan de prueba se borra (nadie empezo nada) y con el sus obligaciones.
const borrar = await admin.pedir(`/plans/${plan.cuerpo.id}`, { method: 'DELETE', body: JSON.stringify({ confirm: true, justification: 'Plan del recorrido automatico, se borra al terminar.' }) });
comprobar(borrar.ok, 'plan de prueba borrado', `${borrar.estado} ${JSON.stringify(borrar.cuerpo).slice(0, 200)}`);

resumen();
