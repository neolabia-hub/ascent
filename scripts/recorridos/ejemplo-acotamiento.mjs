// EJEMPLO (2026-12-16): ACOTAMIENTO con varias jornadas, en las dos formas de inscribirse. Para
// mirarlo en dev; no borra nada.
//
//   «Quiénes» = dos areas (Bodega y Oficina), UNA sola vez. Cada jornada atiende a su parte:
//
//   A. CITACION: «Bodega» y «Oficina», cada una acotada a su area y con «Citar automaticamente».
//      Al publicar se cita a cada quien en la de su area. En Oficina se deja a una persona sin citar
//      para ver «Faltan por convocar». Y entra alguien nuevo a Bodega: queda en «Faltan» de Bodega
//      (la casilla lo cita en la siguiente revision), nunca en la de Oficina.
//
//   B. INSCRIPCION ABIERTA: «Bodega · turno mañana», «Bodega · turno tarde» y «Oficina · unica».
//      Nadie queda citado: cada persona ve para elegir SOLO las jornadas de su area.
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
const proceso = (procesos.find((p) => p.active) ?? procesos[0]).id;

// Dos areas y su gente.
const bodega = (await admin.post('/catalogs/areas', { code: `EJB_${marca}`, name: `Ejemplo Bodega ${marca}` })).cuerpo;
const oficina = (await admin.post('/catalogs/areas', { code: `EJO_${marca}`, name: `Ejemplo Oficina ${marca}` })).cuerpo;
const persona = async (area, nombre, i) => {
  const doc = `EJA${marca}${i}`;
  const alta = await admin.post('/users', { documentNumber: doc, fullName: `Ejemplo · ${nombre}`, jobTitleId: cargo.id, areaId: area.id });
  if (!alta.ok) falla(`crear a ${nombre}`, alta);
  return { id: alta.cuerpo.id ?? alta.cuerpo.user?.id, doc, clave: alta.cuerpo.generatedPassword ?? alta.cuerpo.password };
};

async function formacion(nombre) {
  const ficha = await admin.post('/activities', { code: `EJA_${marca}_${nombre.length}`, name: `Ejemplo · ${nombre} ${marca}`, activityTypeId: tipo.id, processId: proceso, modality: 'PRESENCIAL' });
  if (!ficha.ok) falla(`crear ${nombre}`, ficha);
  const versionId = (await admin.get(`/activities/${ficha.cuerpo.id}`)).cuerpo.versions.find((v) => v.status === 'DRAFT').id;
  const leccion = await admin.post('/lessons', { title: `Ejemplo ${nombre} ${marca}`, estimatedMinutes: 5 });
  await admin.pedir(`/lessons/${leccion.cuerpo.id}/cards`, { method: 'PUT', body: JSON.stringify({ cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Ejemplo', body: 'Contenido de ejemplo.' } }] }) });
  await admin.post(`/activities/versions/${versionId}/contents`, { type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo.id });
  if (tipo.config?.requiresAssessment) {
    const pregunta = await admin.post('/questions', { payload: { qtype: 'SINGLE', stem: 'Pregunta de ejemplo', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1 } });
    const examen = await admin.post('/assessments', { title: `Examen ${nombre} ${marca}` });
    await admin.patch(`/assessments/${examen.cuerpo.id}`, { passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo.id] }] });
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo.id });
  }
  if (tipo.config?.requiresSurvey && tipo.config?.surveyTemplateId) {
    await admin.post(`/activities/versions/${versionId}/contents`, { type: 'SURVEY', title: 'Encuesta', isRequired: true, config: {}, surveyTemplateId: tipo.config.surveyTemplateId });
  }
  const pub = await admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
  if (!pub.ok) falla(`publicar ${nombre}`, pub);
  // «Quiénes»: las dos areas, una sola vez.
  const q = await admin.post(`/activities/${ficha.cuerpo.id}/requirements`, { scope: { match: 'ALL', areaIds: [bodega.id, oficina.id] }, trigger: 'ON_JOIN', dueDaysAfterTrigger: 60 });
  if (!q.ok) falla(`exigir ${nombre}`, q);
  return { id: ficha.cuerpo.id, versionId };
}

async function jornada(versionId, { nombre, area, fecha, kind, citarSola = false }) {
  const c = await admin.post('/offerings', {
    activityVersionId: versionId, name: nombre, kind, modality: 'PRESENCIAL', scheduledDate: fecha,
    startTime: nombre.includes('tarde') ? '14:00' : '08:00', endTime: nombre.includes('tarde') ? '18:00' : '12:00',
    ...(kind === 'HYBRID' ? { windowEnd: fecha } : {}),
    location: `Sala ${nombre}`, executedBy: 'PROPIOS', capacity: 20, intensityTheoryHours: 4,
    audienceScope: { match: 'ALL', areaIds: [area.id] },
    convocaANuevos: citarSola,
  });
  if (!c.ok) falla(`crear «${nombre}»`, c);
  const p = await admin.post(`/offerings/${c.cuerpo.id}/publish`, { confirm: true });
  if (!p.ok) falla(`publicar «${nombre}»`, p);
  return c.cuerpo;
}

// La gente (antes de las formaciones, para que «Quiénes» los alcance al exigir).
const b = [await persona(bodega, 'Bodega 1', 1), await persona(bodega, 'Bodega 2', 2), await persona(bodega, 'Bodega 3', 3)];
const o = [await persona(oficina, 'Oficina 1', 4), await persona(oficina, 'Oficina 2', 5), await persona(oficina, 'Oficina 3 (sin citar)', 6)];

// ── A. CITACION ──
const fa = await formacion('Acotamiento con citacion');
const jb = await jornada(fa.versionId, { nombre: 'Bodega', area: bodega, fecha: dia(12), kind: 'EVENT', citarSola: true });
const jo = await jornada(fa.versionId, { nombre: 'Oficina', area: oficina, fecha: dia(14), kind: 'EVENT', citarSola: true });
await admin.post(`/offerings/${jb.id}/enroll`, { allAssigned: true });
await admin.post(`/offerings/${jo.id}/enroll`, { userIds: [o[0].id, o[1].id] });
const nuevo = await persona(bodega, 'Bodega 4 (entro despues)', 7);
const faltanB = (await admin.get(`/offerings/${jb.id}/pendientes-por-convocar`)).cuerpo;
const faltanO = (await admin.get(`/offerings/${jo.id}/pendientes-por-convocar`)).cuerpo;
const nombres = (lista) => (lista ?? []).map((p) => p.fullName ?? p.user?.fullName).join(', ') || 'nadie';

// ── B. INSCRIPCION ABIERTA ──
const fb = await formacion('Elegir jornada por area');
const t1 = await jornada(fb.versionId, { nombre: 'Bodega · turno mañana', area: bodega, fecha: dia(20), kind: 'HYBRID' });
const t2 = await jornada(fb.versionId, { nombre: 'Bodega · turno tarde', area: bodega, fecha: dia(20), kind: 'HYBRID' });
const t3 = await jornada(fb.versionId, { nombre: 'Oficina · unica', area: oficina, fecha: dia(21), kind: 'HYBRID' });
const loQueVe = async (p) => {
  const c = crearCliente();
  try { await c.entrar(p.doc, p.clave); } catch { return '(no pudo entrar)'; }
  const item = ((await c.get('/me/pending')).cuerpo?.items ?? []).find((i) => i.activityId === fb.id);
  return (item?.jornadasParaElegir ?? []).map((j) => j.nombre ?? j.name ?? j.code).join(' / ') || '(ninguna)';
};

console.log('\nA. CITACION — «Ejemplo · Acotamiento con citacion»');
console.log(`   Bodega  (atiende a Bodega):  http://localhost:3200/convocatorias/${jb.id}`);
console.log(`      faltan por convocar: ${nombres(faltanB?.faltan)}`);
console.log(`   Oficina (atiende a Oficina): http://localhost:3200/convocatorias/${jo.id}`);
console.log(`      faltan por convocar: ${nombres(faltanO?.faltan)}`);
console.log('\nB. INSCRIPCION ABIERTA — «Ejemplo · Elegir jornada por area»');
console.log(`   Lo que ve para elegir alguien de Bodega:  ${await loQueVe(b[0])}`);
console.log(`   Lo que ve para elegir alguien de Oficina: ${await loQueVe(o[0])}`);
for (const j of [t1, t2, t3]) console.log(`   ${j.code}: http://localhost:3200/convocatorias/${j.id}`);
console.log(`\n   Para entrar como aprendiz: Bodega 1 = ${b[0].doc} / Oficina 1 = ${o[0].doc} (clave inicial = su documento)`);
console.log(`   Ficha de la formacion A: http://localhost:3200/contenido-formativo/${fa.id}?tab=programacion`);
console.log(`   Ficha de la formacion B: http://localhost:3200/contenido-formativo/${fb.id}?tab=programacion`);
void nuevo;
