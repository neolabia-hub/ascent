/**
 * CANCELAR UNA JORNADA Y QUIEN SE QUEDA DEBIENDOLA (2026-12-20).
 *
 *   1. Formacion exigida a un area (por Quienes), dos personas, una jornada publicada y las dos citadas.
 *   2. Antes de cancelar, «al-cancelar» dice: 2 citadas, 0 se retiran (no es del plan), 2 la siguen
 *      debiendo y no hay otra jornada abierta.
 *   3. Con una segunda jornada publicada, dice que hay 1 abierta.
 *   4. Cancelar SIN eximir: las dos la siguen debiendo (cancelar quita la fecha, no la exigencia).
 *   5. Tras cancelar, vuelven a «Faltan por convocar» (#217) y se citan en la otra. Cancelar la segunda
 *      CON «eximirlas»: quedan EXIMIDAS de la formacion, con el motivo escrito.
 */
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const cargos = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).filter((c) => c.active);
const proceso = procesos.find((p) => p.active) ?? procesos[0];
const tipo = tipos.find((t) => t.code === 'EXTRA');

paso(1, 'FORMACION DE JORNADA, exigida a un area nueva, y su jornada con la casilla');
const area = await admin.post('/catalogs/areas', { code: `CYQ_${marca}`, name: `Area cancelar ${marca}` });
const ficha = await admin.post('/activities', {
  code: `CYQ_${marca}`, name: `Cancelar y quien queda ${marca}`, activityTypeId: tipo.id, processId: proceso.id, modality: 'PRESENCIAL',
});
const activityId = ficha.cuerpo?.id;
const versionId = (await admin.get(`/activities/${activityId}`)).cuerpo?.versions?.find((v) => v.status === 'DRAFT')?.id;
const leccion = await admin.post('/lessons', { title: `Leccion ${marca}`, estimatedMinutes: 5 });
await admin.pedir(`/lessons/${leccion.cuerpo?.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido.' } }] }) });
await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo?.id });
if (tipo.config?.requiresAssessment) {
  const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
  const examen = await admin.post('/assessments', { title: `Examen ${marca}` });
  await admin.patch(`/assessments/${examen.cuerpo?.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo?.id] }] });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo?.id });
}
if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
}
const publicada = await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
comprobar(publicada.ok, 'contenido publicado', `${publicada.estado} ${JSON.stringify(publicada.cuerpo).slice(0, 250)}`);
const exigida = await admin.post(`/activities/${activityId}/requirements`, { scope: { match: 'ALL', areaIds: [area.cuerpo?.id] }, trigger: 'ON_JOIN', dueDaysAfterTrigger: 30 });
comprobar(exigida.ok, 'exigida al area', `${exigida.estado} ${JSON.stringify(exigida.cuerpo).slice(0, 200)}`);

const enUnaSemana = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const jornada = await admin.post('/offerings', {
  activityVersionId: versionId, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: enUnaSemana, startTime: '08:00', endTime: '12:00',
  location: `Sala ${marca}`, executedBy: 'PROPIOS', capacity: 20,
});
comprobar(jornada.ok, 'jornada con citacion creada con la casilla', `${jornada.estado} ${JSON.stringify(jornada.cuerpo).slice(0, 250)}`);
const jornadaId = jornada.cuerpo?.id;
const pub = await admin.post(`/offerings/${jornadaId}/publish`, { confirm: true });
comprobar(pub.ok, 'jornada publicada', `${pub.estado} ${JSON.stringify(pub.cuerpo).slice(0, 200)}`);


const enDosSemanas = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const cargo = cargos[0].id;
const personas = [];
for (const n of [1, 2]) {
  const alta = await admin.post('/users', { documentNumber: `CQ${n}${marca}`, fullName: `Queda ${n} ${marca}`, jobTitleId: cargo, areaId: area.cuerpo?.id });
  personas.push(alta.cuerpo?.id ?? alta.cuerpo?.user?.id);
}
const citar = await admin.post(`/offerings/${jornadaId}/enroll`, { allAssigned: true });
comprobar(citar.ok && (citar.cuerpo?.enrolled ?? 0) === 2, 'las dos citadas', `${citar.estado} ${JSON.stringify(citar.cuerpo)}`);

paso(2, 'ANTES DE CANCELAR: lo que va a pasar');
let vista = (await admin.get(`/offerings/${jornadaId}/al-cancelar`)).cuerpo;
comprobar(vista?.citados === 2 && vista?.seLesRetira === 0 && vista?.quedanDebiendo === 2 && vista?.otrasJornadasAbiertas === 0,
  '2 citadas, 0 se retiran, 2 la siguen debiendo, sin otra jornada', JSON.stringify(vista));

paso(3, 'CON OTRA JORNADA ABIERTA, lo dice');
const otra = await admin.post('/offerings', { activityVersionId: versionId, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: enDosSemanas, startTime: '08:00', endTime: '12:00', location: `Sala 2 ${marca}`, executedBy: 'PROPIOS', capacity: 20 });
const otraId = otra.cuerpo?.id;
await admin.post(`/offerings/${otraId}/publish`, { confirm: true });
vista = (await admin.get(`/offerings/${jornadaId}/al-cancelar`)).cuerpo;
comprobar(vista?.otrasJornadasAbiertas === 1, 'hay 1 jornada abierta', JSON.stringify(vista));

paso(4, 'CANCELAR SIN EXIMIR: la siguen debiendo');
const c1 = await admin.post(`/offerings/${jornadaId}/cancel`, { cancelledReason: `Se cancela por lluvia ${marca}` });
comprobar(c1.ok, 'cancelada', `${c1.estado} ${JSON.stringify(c1.cuerpo).slice(0, 200)}`);
const estados = async () => (await Promise.all(personas.map(async (p) => ((await admin.get(`/assignments?targetId=${activityId}&userId=${p}`)).cuerpo?.items ?? []).map((a) => a.status)))).flat();
let e = await estados();
comprobar(e.length === 2 && e.every((s) => s === 'PENDING' || s === 'OVERDUE'), 'las dos siguen pendientes', JSON.stringify(e));
const seg = (await admin.get(`/reportes/actividades/${activityId}/ejecucion`)).cuerpo?.items ?? [];
comprobar(seg.filter((p) => personas.includes(p.userId)).every((p) => p.jornadaPerdida?.motivo === 'CANCELADA'), 'Seguimiento dice «Se canceló su jornada» (#219)', JSON.stringify(seg.map((p) => p.jornadaPerdida)));

paso(5, 'CANCELAR LA OTRA CON «EXIMIRLAS»');
const citarOtra = await admin.post(`/offerings/${otraId}/enroll`, { allAssigned: true });
comprobar((citarOtra.cuerpo?.enrolled ?? 0) === 2, 'la cancelada no fue una oportunidad: «Convocar a los que faltan» las cita en la otra (#217)', JSON.stringify(citarOtra.cuerpo));
vista = (await admin.get(`/offerings/${otraId}/al-cancelar`)).cuerpo;
comprobar(vista?.quedanDebiendo === 2 && vista?.otrasJornadasAbiertas === 0, 'en la otra: 2 la siguen debiendo y ya no hay otra abierta', JSON.stringify(vista));
const c2 = await admin.post(`/offerings/${otraId}/cancel`, { cancelledReason: `Ya no se va a dictar ${marca}`, eximirQuienesQuedan: true });
comprobar(c2.ok, 'cancelada eximiendo', `${c2.estado} ${JSON.stringify(c2.cuerpo).slice(0, 200)}`);
const filas = (await Promise.all(personas.map(async (p) => (await admin.get(`/assignments?targetId=${activityId}&userId=${p}`)).cuerpo?.items ?? []))).flat();
comprobar(filas.length === 2 && filas.every((a) => a.status === 'WAIVED'), 'las dos quedan eximidas', JSON.stringify(filas.map((a) => a.status)));
comprobar(filas.every((a) => !a.waivedReason || String(a.waivedReason).includes('Jornada cancelada')), 'con el motivo escrito (si la lista lo trae)', JSON.stringify(filas.map((a) => a.waivedReason)));

resumen();
