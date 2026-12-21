/**
 * EJEMPLO EN DEV PARA PROBAR A MANO: cancelar sin eximir y cancelar eximiendo (2026-12-20, #216 y #217).
 *
 * Deja dos formaciones exigidas a un area con dos personas, cada una con una jornada publicada y las
 * dos personas citadas. NO cancela nada: eso lo hace quien prueba desde la pantalla.
 *   A. «Ejemplo cancelar SIN eximir»  -> cancelar sin marcar la casilla; siguen debiendola.
 *   B. «Ejemplo cancelar EXIMIENDO»   -> cancelar marcando la casilla; quedan eximidas.
 */
import { crearCliente } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-5);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const tipo = ((await admin.get('/catalogs/activity-types')).cuerpo ?? []).find((t) => t.code === 'EXTRA');
const proceso = ((await admin.get('/catalogs/processes')).cuerpo ?? []).find((p) => p.active);
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);
const area = (await admin.post('/catalogs/areas', { code: `EJCAN_${marca}`, name: `Ejemplo cancelar ${marca}` })).cuerpo;

const personas = [];
for (const n of [1, 2]) {
  const r = await admin.post('/users', { documentNumber: `EJCAN${n}${marca}`, fullName: `Persona ${n} ejemplo cancelar`, jobTitleId: cargo.id, areaId: area.id });
  personas.push({ documento: `EJCAN${n}${marca}`, clave: r.cuerpo?.generatedPassword ?? r.cuerpo?.password });
}

const enUnaSemana = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
const crear = async (nombre, codigo) => {
  const ficha = (await admin.post('/activities', { code: `${codigo}_${marca}`, name: `${nombre} ${marca}`, activityTypeId: tipo.id, processId: proceso.id, modality: 'PRESENCIAL' })).cuerpo;
  const versionId = (await admin.get(`/activities/${ficha.id}`)).cuerpo?.versions?.find((v) => v.status === 'DRAFT')?.id;
  const leccion = (await admin.post('/lessons', { title: `Leccion ${nombre}`, estimatedMinutes: 5 })).cuerpo;
  await admin.pedir(`/lessons/${leccion.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido de ejemplo.' } }] }) });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.id });
  if (tipo.config?.requiresAssessment) {
    const pregunta = (await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta de ejemplo', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } })).cuerpo;
    const examen = (await admin.post('/assessments', { title: `Examen ${nombre}` })).cuerpo;
    await admin.patch(`/assessments/${examen.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.id] }] });
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.id });
  }
  if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
  }
  const pub = await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
  if (!pub.ok) throw new Error(`publicar ${nombre}: ${pub.estado} ${JSON.stringify(pub.cuerpo)}`);
  await admin.post(`/activities/${ficha.id}/requirements`, { scope: { match: 'ALL', areaIds: [area.id] }, trigger: 'ON_JOIN', dueDaysAfterTrigger: 30 });
  const jornada = (await admin.post('/offerings', { activityVersionId: versionId, kind: 'EVENT', modality: 'PRESENCIAL', scheduledDate: enUnaSemana, startTime: '08:00', endTime: '12:00', location: 'Sala de ejemplo', executedBy: 'PROPIOS', capacity: 20 })).cuerpo;
  await admin.post(`/offerings/${jornada.id}/publish`, { confirm: true });
  const citar = (await admin.post(`/offerings/${jornada.id}/enroll`, { allAssigned: true })).cuerpo;
  return { nombre: `${nombre} ${marca}`, activityId: ficha.id, jornadaId: jornada.id, citadas: citar?.enrolled };
};

const a = await crear('Ejemplo cancelar SIN eximir', 'EJCANA');
const b = await crear('Ejemplo cancelar EXIMIENDO', 'EJCANB');
const web = 'http://localhost:3200';
console.log(JSON.stringify({ area: area.name, a: { ...a, url: `${web}/convocatorias/${a.jornadaId}`, formacion: `${web}/contenido/${a.activityId}` }, b: { ...b, url: `${web}/convocatorias/${b.jornadaId}`, formacion: `${web}/contenido/${b.activityId}` }, personas }, null, 2));
