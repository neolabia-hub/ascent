/**
 * QUIEN LLEGA A DEBERLA DESPUES DE CONVOCAR (2026-12-16, Decisiones #202 y #203).
 *
 *   1. Una formacion de jornada con fecha, exigida a un area; una jornada con CITACION y la casilla
 *      «Convocar tambien a quien llegue a deberla despues» encendida al crearla.
 *   2. La casilla se lee en la ficha y se cambia con la jornada publicada.
 *   3. Una persona que entra al area DESPUES de publicar: le nace la obligacion y queda en
 *      «Faltan por convocar» (la convocatoria automatica es la tarea de cada hora; aqui se comprueba
 *      que esta entre los que faltan, que es lo que esa tarea convoca).
 *   4. Esa persona, sin jornada, AVISA: le llega a quien gestiona convocatorias, con enlace a la
 *      formacion; un segundo aviso dentro de tres dias no se envia.
 *   5. Alguien que no la debe no puede avisar (404).
 *   6. Convocada a la jornada que viene, ya no puede avisar (409 YA_TIENE_JORNADA).
 *   7. En una convocatoria sin sesion la casilla no aplica (409 SOLO_EN_CITACION).
 */
import { crearCliente, paso, ok, mal, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const cargos = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).filter((c) => c.active);
const proceso = procesos.find((p) => p.active) ?? procesos[0];
const tipo = tipos.find((t) => t.code === 'EXTRA');

paso(1, 'FORMACION DE JORNADA, exigida a un area nueva, y su jornada con la casilla');
const area = await admin.post('/catalogs/areas', { code: `JQL_${marca}`, name: `Area jornada ${marca}` });
const ficha = await admin.post('/activities', {
  code: `JQL_${marca}`, name: `Jornada y quien llega ${marca}`, activityTypeId: tipo.id, processId: proceso.id, modality: 'PRESENCIAL',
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
  location: `Sala ${marca}`, executedBy: 'PROPIOS', capacity: 20, convocaANuevos: true,
});
comprobar(jornada.ok, 'jornada con citacion creada con la casilla', `${jornada.estado} ${JSON.stringify(jornada.cuerpo).slice(0, 250)}`);
const jornadaId = jornada.cuerpo?.id;
const pub = await admin.post(`/offerings/${jornadaId}/publish`, { confirm: true });
comprobar(pub.ok, 'jornada publicada', `${pub.estado} ${JSON.stringify(pub.cuerpo).slice(0, 200)}`);

paso(2, 'LA CASILLA se lee y se cambia publicada');
comprobar((await admin.get(`/offerings/${jornadaId}`)).cuerpo?.convocaANuevos === true, 'la ficha la trae encendida', 'no vino encendida');
const apagar = await admin.patch(`/offerings/${jornadaId}/convoca-a-nuevos`, { valor: false });
comprobar(apagar.ok && (await admin.get(`/offerings/${jornadaId}`)).cuerpo?.convocaANuevos === false, 'se apaga con la jornada publicada', `${apagar.estado}`);
await admin.patch(`/offerings/${jornadaId}/convoca-a-nuevos`, { valor: true });

paso(3, 'ENTRA ALGUIEN AL AREA DESPUES DE PUBLICAR');
const documento = `JQ${marca}`;
const alta = await admin.post('/users', { documentNumber: documento, fullName: `Llega despues ${marca}`, jobTitleId: cargos[0].id, areaId: area.cuerpo?.id });
const personaId = alta.cuerpo?.id ?? alta.cuerpo?.user?.id;
const clave = alta.cuerpo?.generatedPassword ?? alta.cuerpo?.password;
comprobar(alta.ok, 'persona creada', `${alta.estado}`);
const suyas = (await admin.get(`/assignments?targetId=${activityId}&userId=${personaId}`)).cuerpo?.items ?? [];
comprobar(suyas.length === 1, 'le nacio la obligacion sola', `tiene ${suyas.length}`);
const faltan = (await admin.get(`/offerings/${jornadaId}/pendientes-por-convocar`)).cuerpo;
const faltanIds = (faltan?.faltan ?? []).map((p) => p.id ?? p.userId);
comprobar(faltanIds.includes(personaId), 'y esta en «Faltan por convocar», que es a quien convoca la casilla', `faltan: ${JSON.stringify(faltan).slice(0, 200)}`);

paso(4, 'SIN JORNADA, AVISA');
const aprendiz = crearCliente();
let entro = false;
try { await aprendiz.entrar(documento, clave); entro = true; } catch (e) { mal(`no pudo entrar: ${e.message}`); }
if (entro) {
  const antes = ((await admin.get('/notifications')).cuerpo?.items ?? []).filter((n) => n.eventType === 'SIN_JORNADA' && n.referenceId === activityId).length;
  const aviso = await aprendiz.post(`/me/pendientes/${activityId}/avisar-sin-jornada`, {});
  comprobar(aviso.ok && aviso.cuerpo?.avisados === 1, 'el aviso sale', `${aviso.estado} ${JSON.stringify(aviso.cuerpo)}`);
  const despues = ((await admin.get('/notifications')).cuerpo?.items ?? []).filter((n) => n.eventType === 'SIN_JORNADA' && n.referenceId === activityId);
  comprobar(despues.length === antes + 1, 'le llega a quien gestiona convocatorias, apuntando a la formacion', `avisos: ${despues.length}`);
  if (despues[0]) console.log(`   ... «${despues[0].subject}»`);
  const otra = await aprendiz.post(`/me/pendientes/${activityId}/avisar-sin-jornada`, {});
  comprobar(otra.ok && otra.cuerpo?.avisados === 0 && !!otra.cuerpo?.yaAvisadoEl, 'el segundo aviso en tres dias no se envia: dice cuando aviso', `${otra.estado} ${JSON.stringify(otra.cuerpo)}`);

  paso(5, 'QUIEN NO LA DEBE no puede avisar');
  const ajena = await aprendiz.post(`/me/pendientes/${tipo.id}/avisar-sin-jornada`, {});
  comprobar(ajena.estado === 404, 'una formacion que no debe: 404', `${ajena.estado}`);

  paso(6, 'CONVOCADA A LA JORNADA QUE VIENE: ya no avisa');
  const convocar = await admin.post(`/offerings/${jornadaId}/enroll`, { allAssigned: true });
  comprobar(convocar.ok && (convocar.cuerpo?.enrolled ?? 0) >= 1, '«Convocar a los que faltan» la cita (lo mismo que hace la casilla cada hora)', `${convocar.estado} ${JSON.stringify(convocar.cuerpo)}`);
  const yaTiene = await aprendiz.post(`/me/pendientes/${activityId}/avisar-sin-jornada`, {});
  comprobar(yaTiene.estado === 409 && yaTiene.cuerpo?.code === 'YA_TIENE_JORNADA', 'avisar ahora se rechaza: ya tiene jornada', `${yaTiene.estado} ${yaTiene.cuerpo?.code}`);
}

paso(7, 'SIN SESION: la casilla no aplica');
const permanente = await admin.post('/offerings', { activityVersionId: versionId, kind: 'PERMANENT', modality: 'VIRTUAL', executedBy: 'PROPIOS' });
const noAplica = await admin.patch(`/offerings/${permanente.cuerpo?.id}/convoca-a-nuevos`, { valor: true });
comprobar(noAplica.estado === 409 && noAplica.cuerpo?.code === 'SOLO_EN_CITACION', 'en una convocatoria sin sesion: 409', `${noAplica.estado} ${noAplica.cuerpo?.code}`);
if (permanente.cuerpo?.id) await admin.pedir(`/offerings/${permanente.cuerpo.id}`, { method: 'DELETE' });

resumen();
