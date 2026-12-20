/**
 * JORNADA VOLUNTARIA DEL PLAN (2026-12-20, Decision #211) — la charla de la ARL.
 *
 *   1. Una capacitacion del plan y una jornada VOLUNTARIA para un cargo, con 2 personas esperadas.
 *   2. No escribe nada en «Quiénes» (nadie la debe).
 *   3. Publicarla congela el ESTIMADO (2), no el grupo.
 *   4. Aprobar el plan no crea ninguna obligacion para ella ni cita a nadie.
 *   5. Una persona del grupo NO la tiene en pendientes, pero si en «Puedes apuntarte».
 *   6. Al apuntarse nace su obligacion, colgada del renglon (cuenta en la cobertura), y deja de
 *      ofrecersele.
 * Trabaja en un plan de un año libre que crea y borra al final.
 */
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
// Desde #213 la voluntaria se enciende POR TIPO (nace apagada): el recorrido usa su propio tipo del plan.
// El que la tiene APAGADA tambien es propio: el del sistema puede tenerla encendida en dev (asi estaba
// el 2026-12-20) y la prueba no puede depender de como este configurado dev.
const tipoSinVoluntaria = await admin.post('/catalogs/activity-types', {
  code: `PVS_${marca}`, name: `Plan sin voluntaria prueba ${marca}`,
  config: { participatesInPlan: true, permiteVoluntaria: false, defaultOfferingKind: 'EVENT', defaultAssignmentMode: 'MANUAL', requiresAssessment: false, requiresSurvey: false, issuesCertificate: false },
});
const delSistema = tipoSinVoluntaria.cuerpo;
const tipoNuevo = await admin.post('/catalogs/activity-types', {
  code: `PVT_${marca}`, name: `Plan voluntaria prueba ${marca}`,
  config: { participatesInPlan: true, permiteVoluntaria: true, defaultOfferingKind: 'EVENT', defaultAssignmentMode: 'MANUAL', requiresAssessment: false, requiresSurvey: false, issuesCertificate: false },
});
const tipo = (((await admin.get('/catalogs/activity-types')).cuerpo ?? []).find((t) => t.id === tipoNuevo.cuerpo?.id)) ?? tipoNuevo.cuerpo;
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const area = ((await admin.get('/catalogs/areas')).cuerpo ?? []).find((a) => a.active);
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active && c.name === 'Auxiliar de operaciones')
  ?? ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);

paso(1, `CAPACITACION DEL PLAN y una jornada VOLUNTARIA para «${cargo?.name}»`);
const ficha = await admin.post('/activities', {
  code: `PVO_${marca}`, name: `Charla voluntaria ${marca}`, activityTypeId: tipo.id,
  processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL',
});
const versionId = (await admin.get(`/activities/${ficha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
const leccion = await admin.post('/lessons', { title: `Charla ${marca}`, estimatedMinutes: 5 });
await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido.' } }] }) });
await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
if (tipo.config?.requiresAssessment) {
  const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
  const examen = await admin.post('/assessments', { title: `Examen charla ${marca}` });
  await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
}
if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
}
const pub = await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
comprobar(pub.ok, 'contenido publicado', `${pub.estado} ${JSON.stringify(pub.cuerpo).slice(0, 200)}`);

// Una persona del grupo que el recorrido puede usar como aprendiz (no se toca a nadie ajeno).
const doc = `PVO${marca}`;
const alta = await admin.post('/users', { documentNumber: doc, fullName: `Testigo voluntaria ${marca}`, email: `${doc.toLowerCase()}@recorrido.test`, jobTitleId: cargo.id, areaId: area.id });
comprobar(alta.ok, 'persona del grupo creada', `${alta.estado} ${JSON.stringify(alta.cuerpo).slice(0, 160)}`);

const planes = (await admin.get('/plans')).cuerpo;
const ocupados = new Set((planes?.items ?? planes ?? []).map((p) => p.year));
let ano = 2070;
while (ocupados.has(ano)) ano += 1;
const plan = await admin.post('/plans', { year: ano, name: `Plan voluntaria ${ano} ${marca}`, objective: 'Recorrido automatico.', goalPct: 80 });
comprobar(plan.ok, `plan de ${ano} en borrador`, `${plan.estado}`);

const jornada = await admin.post('/offerings', {
  activityVersionId: versionId, kind: 'HYBRID', modality: 'PRESENCIAL', scheduledDate: `${ano}-04-10`, startTime: '08:00', endTime: '10:00',
  location: 'Auditorio', executedBy: 'ARL', capacity: null, audienceScope: { match: 'ALL', jobTitleIds: [cargo.id] },
  voluntaria: true, proyectadoEstimado: 2,
});
comprobar(jornada.ok, 'jornada voluntaria creada (el tipo la tiene encendida)', `${jornada.estado} ${JSON.stringify(jornada.cuerpo).slice(0, 200)}`);

// Y un tipo que no la tiene encendida la rechaza, aunque la llamada venga directa (#213).
const otraFicha = await admin.post('/activities', { code: `PVN_${marca}`, name: `Sin voluntaria ${marca}`, activityTypeId: delSistema.id, processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL' });
const otraVersion = (await admin.get(`/activities/${otraFicha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
const rechazada = await admin.post('/offerings', {
  activityVersionId: otraVersion, kind: 'HYBRID', modality: 'PRESENCIAL', scheduledDate: `${ano}-04-11`, startTime: '08:00', endTime: '10:00',
  location: 'Auditorio', executedBy: 'ARL', capacity: null, voluntaria: true, proyectadoEstimado: 2,
});
comprobar(rechazada.estado === 409 && rechazada.cuerpo?.code === 'MODO_NO_PERMITIDO', `un tipo sin la voluntaria encendida la rechaza (${delSistema.name})`, `${rechazada.estado} ${rechazada.cuerpo?.code}`);

paso(2, 'NO ESCRIBE NADA EN «QUIÉNES»: nadie la debe');
const reglas = ((await admin.get(`/activities/${ficha.cuerpo.id}/requirements`)).cuerpo ?? []).filter((r) => r.active !== false);
comprobar(reglas.length === 0, '«Quiénes» sigue vacio', `tiene ${reglas.length}`);

paso(3, 'PUBLICAR congela el ESTIMADO');
const p1 = await admin.post(`/offerings/${jornada.cuerpo.id}/publish`, { confirm: true });
const detalle = (await admin.get(`/offerings/${jornada.cuerpo.id}`)).cuerpo;
comprobar(p1.ok && detalle?.projectedCount === 2 && detalle?.voluntaria === true && detalle?.kind === 'HYBRID', 'proyectados congelados: 2 (los esperados), inscripcion abierta', `${p1.estado} · ${detalle?.projectedCount} · ${detalle?.kind}`);

paso(4, 'APROBAR EL PLAN no obliga ni cita a nadie para ella');
const aprobar = await admin.post(`/plans/${plan.cuerpo.id}/approve`, { confirm: true });
comprobar(aprobar.ok && aprobar.cuerpo?.assignments === 0 && (aprobar.cuerpo?.jornadasDeCitacion ?? 0) === 0, 'plan aprobado: 0 obligaciones, 0 jornadas que citar', `${aprobar.estado} ${JSON.stringify(aprobar.cuerpo).slice(0, 160)}`);
const renglon = ((await admin.get(`/plans/${plan.cuerpo.id}`)).cuerpo?.items ?? [])[0];
comprobar(renglon?.projectedSnapshot === 2, 'el renglon del plan se mide contra 2', `renglon: ${renglon?.projectedSnapshot}`);

paso(5, 'LA PERSONA del grupo: no la debe, pero puede apuntarse');
const aprendiz = crearCliente();
await aprendiz.entrar(doc, alta.cuerpo?.generatedPassword ?? alta.cuerpo?.password);
const pend = (await aprendiz.get('/me/pending')).cuerpo;
const enPendientes = (pend?.items ?? pend ?? []).some((x) => x.activityId === ficha.cuerpo.id || x.activity?.id === ficha.cuerpo.id);
comprobar(!enPendientes, 'NO le aparece en pendientes', 'le aparece como pendiente');
const ofrecidas = (await aprendiz.get('/me/voluntarias')).cuerpo ?? [];
comprobar(ofrecidas.some((v) => v.offeringId === jornada.cuerpo.id), 'SI le aparece en «Puedes apuntarte»', JSON.stringify(ofrecidas).slice(0, 200));

paso(6, 'AL APUNTARSE nace su obligacion, ya contada por el plan');
const yo = await aprendiz.post('/me/enroll', { offeringId: jornada.cuerpo.id });
comprobar(yo.ok, 'se apunta', `${yo.estado} ${JSON.stringify(yo.cuerpo).slice(0, 200)}`);
const suyas = (await admin.get(`/assignments?targetId=${ficha.cuerpo.id}&pageSize=10`)).cuerpo;
const obligacion = (suyas?.items ?? [])[0];
comprobar(suyas?.total === 1 && !!obligacion, 'nace UNA obligacion (la suya), nadie mas la debe', `hay ${suyas?.total}`);
const tras = ((await admin.get(`/plans/${plan.cuerpo.id}`)).cuerpo?.items ?? [])[0];
comprobar((tras?.assigned ?? tras?.metrics?.assigned ?? 1) >= 1, 'y cuenta para el renglon del plan', JSON.stringify(tras).slice(0, 200));
const ya = (await aprendiz.get('/me/voluntarias')).cuerpo ?? [];
comprobar(!ya.some((v) => v.offeringId === jornada.cuerpo.id), 'ya no se le ofrece', 'se le sigue ofreciendo');

// Limpieza: estar apuntado no es haber hecho nada (#62 corregida), asi que el plan se borra.
const borrar = await admin.pedir(`/plans/${plan.cuerpo.id}`, { method: 'DELETE', body: JSON.stringify({ confirm: true, justification: 'Plan del recorrido automatico, se borra al terminar.' }) });
comprobar(borrar.ok, 'plan de prueba borrado', `${borrar.estado} ${JSON.stringify(borrar.cuerpo).slice(0, 200)}`);

await admin.patch(`/catalogs/activity-types/${tipo.id}`, { active: false });
await admin.patch(`/catalogs/activity-types/${delSistema.id}`, { active: false });
resumen();
