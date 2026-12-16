// EJEMPLO (2026-12-16): la ventana «Faltan por convocar» con gente en sus CINCO situaciones, para
// mirarla en dev. Crea una formacion extraordinaria exigida a un area nueva con 8 personas y tres
// jornadas: una de hoy que se cierra con lista (una asiste y otra no), una dentro de 10 dias y la
// que hay que abrir, dentro de 20. No borra nada.
//
//   Sin citar ............ 3 personas: la deben y nunca se les cito
//   No la cumplieron ..... 1: citada a la jornada de hoy, falto, y la sigue debiendo
//   En otra jornada ...... 1: citada a la jornada de dentro de 10 dias
//   Citadas aqui ......... 1: citada a la jornada que se mira
//   Ya la cumplieron ..... 1: asistio hoy
//   (y una EXIMIDA con su motivo, que no aparece: sale del total que atiende la jornada, Decision #144)
import { crearCliente } from './api.mjs';

const admin = crearCliente();
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const falla = (que, r) => { console.error(`FALLO ${que}: ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 300)}`); process.exit(1); };
const marca = Date.now().toString().slice(-5);
const dia = (n) => new Date(Date.now() - 5 * 3600000 + n * 86400000).toISOString().slice(0, 10);

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const tipo = tipos.find((t) => t.code === 'EXTRA');
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);

// La formacion, con lo que pida su tipo para poder publicarse.
const ficha = await admin.post('/activities', {
  code: `EJ_FALTAN_${marca}`, name: `Ejemplo · Faltan por convocar ${marca}`, activityTypeId: tipo.id,
  processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL',
});
if (!ficha.ok) falla('crear la formacion', ficha);
const activityId = ficha.cuerpo.id;
const versionId = (await admin.get(`/activities/${activityId}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
const leccion = await admin.post('/lessons', { title: `Ejemplo faltan ${marca}`, estimatedMinutes: 5 });
await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Ejemplo', body: 'Contenido de ejemplo.' } }] }) });
await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
if (tipo.config?.requiresAssessment) {
  const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta de ejemplo', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
  const examen = await admin.post('/assessments', { title: `Examen ejemplo ${marca}` });
  await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
}
if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
}
const pub = await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
if (!pub.ok) falla('publicar el contenido', pub);

// «Quiénes»: un area nueva, y ocho personas en ella.
const area = await admin.post('/catalogs/areas', { code: `EJF_${marca}`, name: `Ejemplo faltan ${marca}` });
const exigir = await admin.post(`/activities/${activityId}/requirements`, { scope: { match: 'ALL', areaIds: [area.cuerpo.id] }, trigger: 'ON_JOIN', dueDaysAfterTrigger: 60 });
if (!exigir.ok) falla('exigirla al area', exigir);
const situaciones = [
  'Cumplio en la jornada de hoy', 'Falto a la jornada de hoy', 'Citada a la jornada del dia 10', 'Citada a esta jornada',
  'Eximida con motivo', 'Sin citar 1', 'Sin citar 2', 'Sin citar 3',
];
const gente = [];
for (const [i, s] of situaciones.entries()) {
  const alta = await admin.post('/users', { documentNumber: `EJF${marca}${i}`, fullName: `Ejemplo · ${s}`, jobTitleId: cargo.id, areaId: area.cuerpo.id });
  if (!alta.ok) falla(`crear a «${s}»`, alta);
  gente.push(alta.cuerpo.id ?? alta.cuerpo.user?.id);
}

const jornada = async (fecha, nombre) => {
  const c = await admin.post('/offerings', {
    activityVersionId: versionId, name: nombre, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: fecha,
    startTime: '08:00', endTime: '12:00', location: 'Sala de ejemplo', executedBy: 'PROPIOS', capacity: 20, intensityTheoryHours: 4,
  });
  if (!c.ok) falla(`crear «${nombre}»`, c);
  const p = await admin.post(`/offerings/${c.cuerpo.id}/publish`, { confirm: true });
  if (!p.ok) falla(`publicar «${nombre}»`, p);
  return c.cuerpo;
};

// Jornada de HOY: se cita a dos, una asiste y la otra no, y se cierra.
const hoy = await jornada(dia(0), 'Jornada de hoy (cerrada)');
const citaHoy = await admin.post(`/offerings/${hoy.id}/enroll`, { userIds: [gente[0], gente[1]] });
if (!citaHoy.ok) falla('citar a la jornada de hoy', citaHoy);
const lista = (await admin.get(`/offerings/${hoy.id}/roster`)).cuerpo;
const filas = lista?.items ?? lista ?? [];
const insc = (userId) => filas.find((f) => (f.userId ?? f.user?.id) === userId)?.enrollmentId ?? filas.find((f) => (f.userId ?? f.user?.id) === userId)?.id;
const asistencia = await admin.post(`/offerings/${hoy.id}/attendance`, {
  heldOn: dia(0),
  items: [{ enrollmentId: insc(gente[0]), estado: 'PRESENT' }, { enrollmentId: insc(gente[1]), estado: 'ABSENT' }],
});
if (!asistencia.ok) falla('tomar la lista de hoy', asistencia);
const cerrar = await admin.post(`/offerings/${hoy.id}/complete`, {});
if (!cerrar.ok) console.log(`   (no se pudo cerrar la jornada de hoy: ${cerrar.estado} ${cerrar.cuerpo?.code ?? ''})`);

// Otra jornada, dentro de 10 dias, con una persona citada.
const otra = await jornada(dia(10), 'Otra jornada (dentro de 10 dias)');
await admin.post(`/offerings/${otra.id}/enroll`, { userIds: [gente[2]] });

// La que hay que abrir, dentro de 20 dias, con una persona citada.
const esta = await jornada(dia(20), 'ESTA: abre «Faltan por convocar»');
await admin.post(`/offerings/${esta.id}/enroll`, { userIds: [gente[3]] });

// Una eximida, con su motivo.
const suya = ((await admin.get(`/assignments?targetId=${activityId}&userId=${gente[4]}`)).cuerpo?.items ?? [])[0];
if (suya) await admin.post(`/assignments/${suya.id}/waive`, { waivedReason: 'Ejemplo: ya la hizo en la empresa anterior, con certificado' });

const resumen = (await admin.get(`/offerings/${esta.id}/pendientes-por-convocar`)).cuerpo;
console.log(`Formacion: Ejemplo · Faltan por convocar ${marca}`);
console.log(`Abre esta jornada y pulsa «Faltan por convocar»: http://localhost:3200/convocatorias/${esta.id}`);
console.log(`  sin citar=${resumen?.faltan?.length ?? '?'} · no la cumplieron=${resumen?.noLaCumplieron?.length ?? '?'} · en otra=${resumen?.enOtra?.length ?? '?'} · cumplidas=${resumen?.yaLaCumplieron?.length ?? '?'}`);
console.log(`La jornada de hoy (cerrada): http://localhost:3200/convocatorias/${hoy.id}`);
console.log(`La otra jornada: http://localhost:3200/convocatorias/${otra.id}`);
