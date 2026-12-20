/**
 * «¿SE PUEDE HACER EN LINEA?» POR FORMACION (#205) Y «SOLO EN UNA PARTE DEL CARGO» (#206). 2026-12-17.
 *
 *   1. Tipo sin sesion, formacion marcada «solo en jornadas» antes de publicar: al publicar NO se
 *      abre la convocatoria sin sesion.
 *   2. «Permitir tambien en linea» con el contenido publicado: se abre en ese momento.
 *   3. Volver a «solo en jornadas» con la sin sesion abierta: se cierra a NUEVOS (periodo hasta ayer);
 *      quien ya entro la termina. Y «tambien en linea» la reabre.
 *   4. Por cargo + «solo en una regional»: la deben solo los del cargo Y de esa regional, y la matriz
 *      la marca acotada y de solo lectura.
 */
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const tipo = tipos.find((t) => t.isSystem && t.config?.defaultOfferingKind === 'PERMANENT' && t.config?.defaultAssignmentMode === 'BY_JOB_TITLE');
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const proceso = (procesos.find((p) => p.active) ?? procesos[0]).id;
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);
const regionales = ((await admin.get('/catalogs/regionals')).cuerpo ?? []).filter((r) => r.active);
const area = ((await admin.get('/catalogs/areas')).cuerpo ?? []).find((a) => a.active);

async function formacion(nombre) {
  const ficha = await admin.post('/activities', { code: `CSH_${marca}_${nombre.length}`, name: `${nombre} ${marca}`, activityTypeId: tipo.id, processId: proceso, modality: 'VIRTUAL' });
  const versionId = (await admin.get(`/activities/${ficha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
  const leccion = await admin.post('/lessons', { title: `${nombre} ${marca}`, estimatedMinutes: 5 });
  await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido.' } }] }) });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
  if (tipo.config?.requiresAssessment) {
    const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
    const examen = await admin.post('/assessments', { title: `Examen ${nombre} ${marca}` });
    await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
  }
  if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
  }
  return { id: ficha.cuerpo.id, versionId };
}
const sinSesionAbiertas = async (id) =>
  ((await admin.get(`/offerings?activityId=${id}&pageSize=50`)).cuerpo?.items ?? []).filter((o) => o.kind === 'PERMANENT' && ['PUBLISHED', 'IN_PROGRESS'].includes(o.status)).length;

paso(1, `SOLO EN JORNADAS antes de publicar («${tipo?.name}»)`);
const f = await formacion('Solo en jornadas');
const solo = await admin.pedir(`/offerings/formacion/${f.id}/en-linea`, { method: 'PUT', body: JSON.stringify({ valor: false }) });
comprobar(solo.ok && solo.cuerpo?.seHaceEnLinea === false, 'queda «solo en jornadas»', `${solo.estado} ${JSON.stringify(solo.cuerpo)}`);
comprobar((await admin.get(`/activities/${f.id}`)).cuerpo?.seHaceEnLinea === false, 'la ficha lo trae', 'la ficha no lo trae');
const pub = await admin.post(`/activities/versions/${f.versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
comprobar(pub.ok, 'contenido publicado', `${pub.estado} ${JSON.stringify(pub.cuerpo).slice(0, 200)}`);
comprobar((await sinSesionAbiertas(f.id)) === 0, 'al publicar NO se abrio la sin sesion', 'se abrio igual');

paso(2, 'PERMITIR TAMBIEN EN LINEA, ya publicada');
const enLinea = await admin.pedir(`/offerings/formacion/${f.id}/en-linea`, { method: 'PUT', body: JSON.stringify({ valor: null }) });
comprobar(enLinea.ok && enLinea.cuerpo?.seHaceEnLinea === true && enLinea.cuerpo?.seAbrioAhora === true, 'vuelve a lo del tipo y se abre en ese momento', JSON.stringify(enLinea.cuerpo));
comprobar((await sinSesionAbiertas(f.id)) === 1, 'hay UNA sin sesion abierta', `hay ${await sinSesionAbiertas(f.id)}`);

paso(3, 'OTRA VEZ SOLO EN JORNADAS, con la sin sesion abierta');
const otraVez = await admin.pedir(`/offerings/formacion/${f.id}/en-linea`, { method: 'PUT', body: JSON.stringify({ valor: false }) });
comprobar(otraVez.ok && otraVez.cuerpo?.cerradaALosNuevos === true, 'la cierra a nuevos en el mismo paso', JSON.stringify(otraVez.cuerpo));
const puerta = ((await admin.get(`/offerings?activityId=${f.id}&pageSize=50`)).cuerpo?.items ?? []).find((o) => o.kind === 'PERMANENT' && ['PUBLISHED', 'IN_PROGRESS'].includes(o.status));
const ayer = new Date(Date.now() - 5 * 3600000 - 86400000).toISOString().slice(0, 10);
comprobar(puerta && String(puerta.windowEnd ?? '').slice(0, 10) === ayer, 'su periodo termina ayer: quien ya entro la termina, nadie nuevo la empieza', JSON.stringify(puerta?.windowEnd ?? null));
const reabrir = await admin.pedir(`/offerings/formacion/${f.id}/en-linea`, { method: 'PUT', body: JSON.stringify({ valor: null }) });
const puerta2 = ((await admin.get(`/offerings?activityId=${f.id}&pageSize=50`)).cuerpo?.items ?? []).find((o) => o.id === puerta?.id);
comprobar(reabrir.ok && reabrir.cuerpo?.seAbrioAhora === true && !puerta2?.windowEnd, '«tambien en linea» la reabre', JSON.stringify({ r: reabrir.cuerpo, w: puerta2?.windowEnd }));

paso(4, 'POR CARGO + SOLO EN UNA REGIONAL');
const [rA, rB] = regionales;
const dentro = await admin.post('/users', { documentNumber: `CSA${marca}`, fullName: `Cargo en regional A ${marca}`, jobTitleId: cargo.id, areaId: area.id, regionalId: rA.id });
const fuera = await admin.post('/users', { documentNumber: `CSB${marca}`, fullName: `Cargo en regional B ${marca}`, jobTitleId: cargo.id, areaId: area.id, regionalId: rB.id });
const g = await formacion('Solo en una regional');
await admin.post(`/activities/versions/${g.versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
const exigir = await admin.post(`/activities/${g.id}/requirements`, {
  scope: { match: 'ALL', jobTitleIds: [cargo.id], regionalIds: [rA.id] }, trigger: 'ON_JOIN', dueDaysAfterTrigger: 30,
});
comprobar(exigir.ok, `exigida al cargo «${cargo.name}» solo en «${rA.name}»`, `${exigir.estado} ${JSON.stringify(exigir.cuerpo).slice(0, 200)}`);
const laDebe = async (u) => ((await admin.get(`/assignments?targetId=${g.id}&userId=${u.cuerpo?.id ?? u.cuerpo?.user?.id}`)).cuerpo?.items ?? []).length > 0;
comprobar(await laDebe(dentro), 'la debe quien tiene el cargo en esa regional', 'no le nacio');
comprobar(!(await laDebe(fuera)), 'NO la debe quien tiene el cargo en otra regional', 'le nacio a la de otra regional');
const matriz = (await admin.get('/assignment-rules/job-title-matrix')).cuerpo;
const celda = (matriz?.cells ?? []).find((c) => c.activityId === g.id && c.jobTitleId === cargo.id);
comprobar(celda?.acotada === true && celda?.shared === true, 'la matriz la marca acotada y de solo lectura', JSON.stringify(celda ?? null));

resumen();
