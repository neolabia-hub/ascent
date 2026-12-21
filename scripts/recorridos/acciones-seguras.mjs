/**
 * ACCIONES SEGURAS: CITAR, EXIMIR, VOLVER A EXIGIR Y CANCELAR, EN CADA CASO (2026-12-21, #222).
 *
 * Pedido del usuario: «todo debe ser seguro en cada accion ... no quiero problemas de asignacion».
 * Aqui se intenta cada accion en los casos donde SI debe pasar y en los que NO, y al final se
 * comprueba que nadie quedo con dos obligaciones abiertas ni dos inscripciones vivas.
 *
 *   1. Preparacion: formacion exigida a un area, seis personas (A..F), jornadas.
 *   2. Eximir: abierta si; ya eximida no; cumplida no; retirada no.
 *   3. Volver a exigir: eximida si (queda PENDIENTE y con plazo futuro); abierta no; quien salio del
 *      grupo no; inactiva no.
 *   4. Citar: a una jornada; a otra (se mueve, una sola viva); a una cancelada no; sin cupo dice
 *      cuantas quedaron fuera.
 *   5. Cancelar: sin eximir la siguen debiendo y vuelven a faltar; eximiendo solo a las citadas de
 *      esa jornada, no a quien no estaba citado.
 *   6. Nadie con dos obligaciones abiertas ni dos inscripciones vivas de la formacion.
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

paso(1, 'FORMACION exigida a un area nueva, y seis personas en ella');
const area = await admin.post('/catalogs/areas', { code: `ACS_${marca}`, name: `Area acciones ${marca}` });
const ficha = await admin.post('/activities', {
  code: `ACS_${marca}`, name: `Acciones seguras ${marca}`, activityTypeId: tipo.id, processId: proceso.id, modality: 'PRESENCIAL',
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

const hoy = new Date().toISOString().slice(0, 10);
const enUnaSemana = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
const enDosSemanas = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
const personas = {};
for (const letra of ['A', 'B', 'C', 'D', 'E', 'F']) {
  const r = await admin.post('/users', { documentNumber: `AS${letra}${marca}`, fullName: `${letra} Acciones ${marca}`, jobTitleId: cargos[0].id, areaId: area.cuerpo?.id });
  personas[letra] = r.cuerpo?.id ?? r.cuerpo?.user?.id;
}
const otraArea = await admin.post('/catalogs/areas', { code: `ACS2_${marca}`, name: `Otra area acciones ${marca}` });
const obligaciones = async (letra) => (await admin.get(`/assignments?targetId=${activityId}&userId=${personas[letra]}&pageSize=50`)).cuerpo?.items ?? [];
const laSuya = async (letra) => (await obligaciones(letra)).sort((a, b) => (b.cycleNumber ?? 1) - (a.cycleNumber ?? 1))[0];
comprobar((await Promise.all(Object.keys(personas).map(obligaciones))).every((l) => l.length === 1), 'a las seis les nace una obligacion', 'no les nacio una a cada una');
const jornada = async (fecha, extra = {}) => {
  const j = await admin.post('/offerings', { activityVersionId: versionId, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: fecha, startTime: '08:00', endTime: '12:00', location: `Sala ${marca}`, executedBy: 'PROPIOS', capacity: 20, intensityTheoryHours: 4, ...extra });
  await admin.post(`/offerings/${j.cuerpo?.id}/publish`, { confirm: true });
  return j.cuerpo?.id;
};

paso(2, 'EXIMIR');
const eximir = (letra, motivo = `Prueba de eximir ${marca}`) => admin.post(`/assignments/${letra}/waive`, { waivedReason: motivo });
let o = await laSuya('A');
let r = await eximir(o.id);
comprobar(r.ok && (await laSuya('A')).status === 'WAIVED', 'una abierta se exime', `${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 160)}`);
r = await eximir(o.id);
comprobar(r.estado === 409, 'una ya eximida NO se vuelve a eximir (409)', `${r.estado}`);
// Cumplida: B asiste a una jornada de hoy y se le toma la lista.
const jHoy = await jornada(hoy);
await admin.post(`/offerings/${jHoy}/enroll`, { userIds: [personas.B] });
const lista = (await admin.get(`/offerings/${jHoy}/roster`)).cuerpo?.items ?? [];
const inscB = lista.find((f) => f.user.id === personas.B);
const marcaB = await admin.post(`/offerings/${jHoy}/attendance`, { heldOn: hoy, items: [{ enrollmentId: inscB?.id, estado: 'PRESENT' }] });
comprobar(marcaB.ok && (await laSuya('B')).status === 'COMPLETED', 'B queda CUMPLIDA por asistencia', `${marcaB.estado} ${(await laSuya('B'))?.status}`);
r = await eximir((await laSuya('B')).id);
comprobar(r.estado === 409, 'una cumplida NO se exime (409)', `${r.estado}`);
// Retirada: C sale del area.
await admin.patch(`/users/${personas.C}`, { areaId: otraArea.cuerpo?.id });
const oC = await laSuya('C');
comprobar(oC?.status?.startsWith('WITHDRAWN'), 'C sale del area: su obligacion queda RETIRADA', `${oC?.status}`);
r = await eximir(oC.id);
comprobar(r.estado === 409 && (await laSuya('C')).status === oC.status, 'una retirada NO se exime (409) y no cambia', `${r.estado} ${(await laSuya('C'))?.status}`);

paso(3, 'VOLVER A EXIGIR');
const volver = (id) => admin.post(`/assignments/${id}/volver-a-exigir`, { motivo: `Prueba de volver a exigir ${marca}` });
r = await volver((await laSuya('A')).id);
o = await laSuya('A');
comprobar(r.ok && o.status === 'PENDING' && new Date(o.dueAt) > new Date(), 'A eximida vuelve a PENDIENTE con plazo futuro', `${r.estado} ${o.status} ${o.dueAt}`);
comprobar((await obligaciones('A')).filter((x) => ['PENDING', 'IN_PROGRESS', 'OVERDUE'].includes(x.status)).length === 1, 'y sigue teniendo UNA sola abierta', 'tiene mas de una abierta');
r = await volver(o.id);
comprobar(r.estado === 409, 'una abierta NO se vuelve a exigir (409)', `${r.estado}`);
// D: eximida y despues sale del grupo.
await eximir((await laSuya('D')).id);
await admin.patch(`/users/${personas.D}`, { areaId: otraArea.cuerpo?.id });
r = await volver((await laSuya('D')).id);
comprobar(r.estado === 409 && r.cuerpo?.code === 'RULE_NO_LONGER_APPLIES', 'quien salio del grupo NO vuelve a deberla (409)', `${r.estado} ${r.cuerpo?.code}`);
// E: eximida y despues inactiva.
await eximir((await laSuya('E')).id);
await admin.patch(`/users/${personas.E}`, { active: false });
r = await volver((await laSuya('E')).id);
comprobar(r.estado === 409 && r.cuerpo?.code === 'USER_NOT_ACTIVE', 'a una persona inactiva NO se le vuelve a exigir (409)', `${r.estado} ${r.cuerpo?.code}`);

paso(4, 'CITAR');
const vivas = async (letra) =>
  ((await admin.get(`/reportes/actividades/${activityId}/ejecucion`)).cuerpo?.items ?? []).find((p) => p.userId === personas[letra]);
const j1 = await jornada(enUnaSemana);
const j2 = await jornada(enDosSemanas);
r = await admin.post(`/offerings/${j1}/enroll`, { userIds: [personas.A] });
comprobar(r.ok && r.cuerpo?.enrolled === 1, 'A citada a la jornada 1', JSON.stringify(r.cuerpo));
r = await admin.post(`/offerings/${j2}/enroll`, { userIds: [personas.A] });
const enJ1 = ((await admin.get(`/offerings/${j1}/roster`)).cuerpo?.items ?? []).filter((f) => f.user.id === personas.A && ['ENROLLED', 'IN_PROGRESS'].includes(f.status));
const enJ2 = ((await admin.get(`/offerings/${j2}/roster`)).cuerpo?.items ?? []).filter((f) => f.user.id === personas.A && ['ENROLLED', 'IN_PROGRESS'].includes(f.status));
comprobar(r.ok && enJ1.length === 0 && enJ2.length === 1, 'citada a la jornada 2: pasa a ella y la de la 1 se retira (una sola viva)', `j1 ${enJ1.length} j2 ${enJ2.length}`);
const jCupo = await jornada(enDosSemanas, { capacity: 1 });
r = await admin.post(`/offerings/${jCupo}/enroll`, { userIds: [personas.F, personas.A] });
comprobar(r.ok && r.cuerpo?.enrolled === 1 && r.cuerpo?.sinCupo === 1, 'con cupo 1 y dos personas: cita a una y dice que una quedo fuera', JSON.stringify(r.cuerpo));
// A estaba en la 2, la movieron a la de cupo 1, y vuelve a la 2: tiene que quedar citada de verdad.
r = await admin.post(`/offerings/${j2}/enroll`, { userIds: [personas.A] });
const vivasDeA = [j1, j2, jCupo].map(async (j) =>
  ((await admin.get(`/offerings/${j}/roster`)).cuerpo?.items ?? []).filter((f) => f.user.id === personas.A && ['ENROLLED', 'IN_PROGRESS'].includes(f.status)).length,
);
const [vJ1, vJ2, vCupo] = await Promise.all(vivasDeA);
comprobar(vJ2 === 1 && vJ1 + vCupo === 0, 'citarla DE VUELTA a una jornada de la que la movieron la deja citada ahi (una sola viva)', `j1 ${vJ1} j2 ${vJ2} cupo ${vCupo} · ${JSON.stringify(r.cuerpo)}`);

paso(5, 'CANCELAR');
const jCancelar = await jornada(enUnaSemana);
await admin.post(`/offerings/${jCancelar}/enroll`, { userIds: [personas.F] });
r = await admin.post(`/offerings/${jCancelar}/cancel`, { cancelledReason: `Cancelada en la prueba ${marca}` });
comprobar(r.ok && ['PENDING', 'OVERDUE'].includes((await laSuya('F')).status), 'cancelar sin eximir: F la sigue debiendo', `${(await laSuya('F'))?.status}`);
r = await admin.post(`/offerings/${jCancelar}/enroll`, { userIds: [personas.F] });
comprobar(r.estado >= 400, 'a una jornada cancelada NO se cita (rechazo)', `${r.estado}`);
const faltan = (await admin.get(`/offerings/${j1}/pendientes-por-convocar`)).cuerpo;
comprobar((faltan?.faltan ?? []).some((p) => (p.id ?? p.userId) === personas.F), 'y F vuelve a «Faltan por convocar» en otra jornada', JSON.stringify(faltan).slice(0, 200));
// Eximiendo: solo las citadas de ESA jornada. A esta citada en j2; F no.
const antesF = (await laSuya('F')).status;
r = await admin.post(`/offerings/${j2}/cancel`, { cancelledReason: `Ya no se va a dictar ${marca}`, eximirQuienesQuedan: true });
comprobar(r.ok && (await laSuya('A')).status === 'WAIVED', 'cancelar eximiendo: A (citada ahi) queda eximida', `${(await laSuya('A'))?.status}`);
comprobar((await laSuya('F')).status === antesF, 'y F, que no estaba citada ahi, NO se toca', `${(await laSuya('F'))?.status}`);
comprobar((await laSuya('B')).status === 'COMPLETED', 'y B, cumplida, sigue cumplida', `${(await laSuya('B'))?.status}`);

paso(6, 'NADIE DOBLE');
let dobles = 0;
for (const letra of Object.keys(personas)) {
  const abiertas = (await obligaciones(letra)).filter((x) => ['PENDING', 'IN_PROGRESS', 'OVERDUE'].includes(x.status));
  if (abiertas.length > 1) dobles += 1;
}
comprobar(dobles === 0, 'ninguna persona tiene dos obligaciones abiertas de la formacion', `${dobles} con dos`);
const seg = (await admin.get(`/reportes/actividades/${activityId}/ejecucion`)).cuerpo?.items ?? [];
comprobar(seg.find((p) => p.userId === personas.B)?.estado === 'TERMINADA' && seg.find((p) => p.userId === personas.A)?.estado === 'EXIMIDA', 'Seguimiento lo cuenta igual: B terminada, A eximida', JSON.stringify(seg.map((p) => [p.fullName, p.estado])));
void vivas;

resumen();
