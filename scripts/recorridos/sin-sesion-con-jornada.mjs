/**
 * UN TIPO «SIN SESION» CON UNA JORNADA CON FECHA PROGRAMADA ANTES DE PUBLICAR (2026-12-16).
 *
 * Lo encontro el cliente en dev: programo una jornada con citacion (en borrador) de una induccion
 * especifica antes de publicar el contenido, y al publicar NO se abrio la convocatoria sin sesion.
 * La regla contaba cualquier convocatoria viva; ahora solo cuenta otra «sin sesion».
 *
 *   1. Jornada con citacion en borrador antes de publicar.
 *   2. Al publicar el contenido se abre la «sin sesion», y la jornada sigue como estaba.
 *   3. Publicar una version nueva no abre una segunda «sin sesion».
 */
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const tipo = tipos.find((t) => t.config?.defaultOfferingKind === 'PERMANENT' && t.config?.defaultAssignmentMode === 'BY_JOB_TITLE' && t.isSystem) ?? tipos.find((t) => t.config?.defaultOfferingKind === 'PERMANENT' && t.isSystem);
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const dia = (n) => new Date(Date.now() - 5 * 3600000 + n * 86400000).toISOString().slice(0, 10);

async function armarVersion(versionId, n) {
  const leccion = await admin.post('/lessons', { title: `Sin sesion ${marca}_${n}`, estimatedMinutes: 5 });
  await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido.' } }] }) });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
  if (tipo.config?.requiresAssessment) {
    const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
    const examen = await admin.post('/assessments', { title: `Examen sin sesion ${marca}_${n}` });
    await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
  }
  if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
  }
}
const convocatorias = async (id) => ((await admin.get(`/offerings?activityId=${id}&pageSize=50`)).cuerpo?.items ?? []);

paso(1, `JORNADA CON CITACION EN BORRADOR antes de publicar («${tipo?.name}»)`);
const ficha = await admin.post('/activities', { code: `SSJ_${marca}`, name: `Sin sesion con jornada ${marca}`, activityTypeId: tipo.id, processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL' });
comprobar(ficha.ok, 'formacion creada', `${ficha.estado}`);
const id = ficha.cuerpo.id;
const v1 = (await admin.get(`/activities/${id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
await armarVersion(v1, 1);
const jornada = await admin.post('/offerings', {
  activityVersionId: v1, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: dia(10), startTime: '08:00', endTime: '12:00',
  location: 'Sala', executedBy: 'PROPIOS', capacity: 20,
});
comprobar(jornada.ok && jornada.cuerpo?.status === 'DRAFT', 'jornada en borrador', `${jornada.estado} ${jornada.cuerpo?.status}`);

paso(2, 'PUBLICAR EL CONTENIDO: se abre la «sin sesion» y la jornada sigue igual');
const pub = await admin.post(`/activities/versions/${v1}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
comprobar(pub.ok, 'contenido publicado', `${pub.estado} ${JSON.stringify(pub.cuerpo).slice(0, 200)}`);
const tras = await convocatorias(id);
const abiertas = tras.filter((o) => o.kind === 'PERMANENT' && o.status === 'PUBLISHED');
comprobar(abiertas.length === 1, 'se abrio UNA convocatoria sin sesion', `hay ${abiertas.length}: ${tras.map((o) => `${o.kind}/${o.status}`).join(', ')}`);
const laJornada = tras.find((o) => o.id === jornada.cuerpo.id);
comprobar(laJornada?.status === 'DRAFT', 'la jornada con fecha sigue en borrador, sin tocarla', `quedo ${laJornada?.status}`);

paso(3, 'UNA VERSION NUEVA no abre una segunda');
const nueva = await admin.post(`/activities/${id}/versions`, {});
const v2 = nueva.cuerpo?.id ?? (await admin.get(`/activities/${id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT')?.id;
const pub2 = await admin.post(`/activities/versions/${v2}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
comprobar(pub2.ok, 'version 2 publicada', `${pub2.estado} ${JSON.stringify(pub2.cuerpo).slice(0, 200)}`);
const despues = (await convocatorias(id)).filter((o) => o.kind === 'PERMANENT' && ['PUBLISHED', 'IN_PROGRESS', 'DRAFT'].includes(o.status));
comprobar(despues.length === 1, 'sigue habiendo UNA sola', `hay ${despues.length}`);

resumen();
