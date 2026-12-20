// EJEMPLO (2026-12-16): «Elige tu jornada» con TU usuario (el administrador en modo aprendiz).
// Una formacion con tres turnos de INSCRIPCION ABIERTA y ninguna citacion, exigida a ti. Como nadie
// te cita, en tus pendientes te sale «Elegir jornada» con los tres turnos. No borra nada.
import { crearCliente } from './api.mjs';

const admin = crearCliente();
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const falla = (que, r) => { console.error(`FALLO ${que}: ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 300)}`); process.exit(1); };
const marca = Date.now().toString().slice(-5);
const dia = (n) => new Date(Date.now() - 5 * 3600000 + n * 86400000).toISOString().slice(0, 10);

const yo = (await admin.get('/auth/me')).cuerpo;
const miId = yo?.id ?? yo?.user?.id;
const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const tipo = tipos.find((t) => t.code === 'EXTRA');
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];

const ficha = await admin.post('/activities', {
  code: `EJ_ELIGE_${marca}`, name: `Ejemplo · Elige tu jornada ${marca}`, activityTypeId: tipo.id,
  processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL',
});
if (!ficha.ok) falla('crear la formacion', ficha);
const versionId = (await admin.get(`/activities/${ficha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
const leccion = await admin.post('/lessons', { title: `Ejemplo elige ${marca}`, estimatedMinutes: 5 });
await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Ejemplo', body: 'Contenido de ejemplo.' } }] }) });
await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
if (tipo.config?.requiresAssessment) {
  const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta de ejemplo', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
  const examen = await admin.post('/assessments', { title: `Examen elige ${marca}` });
  await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
}
if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
}
const pub = await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
if (!pub.ok) falla('publicar el contenido', pub);

// Te la exige a ti, a mano: obligacion suelta con 30 dias.
const exigir = await admin.post('/assignments', { targetType: 'ACTIVITY', targetId: ficha.cuerpo.id, userIds: [miId], dueAt: dia(30) });
if (!exigir.ok) falla('exigirtela', exigir);

// Tres turnos con inscripcion abierta, sin acotar, y NINGUNA citacion.
for (const [nombre, inicio, fin, d, cupo] of [
  ['Turno mañana', '06:00', '10:00', 7, 15],
  ['Turno tarde', '14:00', '18:00', 7, 15],
  ['Turno noche', '19:00', '23:00', 8, 1],
]) {
  const c = await admin.post('/offerings', {
    activityVersionId: versionId, name: nombre, kind: 'HYBRID', modality: 'PRESENCIAL', scheduledDate: dia(d),
    startTime: inicio, endTime: fin, windowEnd: dia(d), location: 'Sala de capacitacion', executedBy: 'PROPIOS',
    capacity: cupo, intensityTheoryHours: 4,
  });
  if (!c.ok) falla(`crear ${nombre}`, c);
  const p = await admin.post(`/offerings/${c.cuerpo.id}/publish`, { confirm: true });
  if (!p.ok) falla(`publicar ${nombre}`, p);
}

const item = ((await admin.get('/me/pending')).cuerpo?.items ?? []).find((i) => i.activityId === ficha.cuerpo.id);
console.log(`Formacion: Ejemplo · Elige tu jornada ${marca} (id ${ficha.cuerpo.id})`);
console.log(`Lo que ves como aprendiz: ${item?.stateLabel ?? '(no aparece)'} · ${(item?.jornadasParaElegir ?? []).map((j) => `${j.nombre} ${j.fecha} ${j.inicio}-${j.fin} (${j.cuposLibres} cupos)`).join(' / ')}`);
