/**
 * AJUSTAR «QUIENES» ANTES DE PUBLICAR, en los tipos que se exigen solos (Decision #199).
 *
 * Lo del tipo es el defecto; una formacion puede ajustarlo antes de publicar y al publicar se aplica
 * lo ajustado. Situaciones:
 *   A. Induccion general ajustada a TODOS con 45 dias: obliga a la plantilla actual.
 *   B. Induccion general ajustada a SOLO NUEVOS con 15 dias: la plantilla actual no la debe.
 *   C. Ajustada y devuelta a «lo del tipo»: al publicar sale exactamente lo del tipo.
 *   D. Reinduccion ajustada a cada 24 meses: se aplica la repeticion ajustada.
 *   E. Con una regla ya creada (un grupo antes de publicar): el ajuste se rechaza (409).
 *   F. Un tipo que no se exige solo: se rechaza (409).
 *   G. Validacion: plazo de ingreso bajo el minimo (400) y despues de publicar (409).
 */
import { crearCliente, paso, ok, mal, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo;
const procesos = (await admin.get('/catalogs/processes')).cuerpo;
const cargos = (await admin.get('/catalogs/job-titles')).cuerpo;
const areas = (await admin.get('/catalogs/areas')).cuerpo;
const proceso = procesos.find((p) => p.active) ?? procesos[0];
const cargo = cargos.find((c) => c.active);
const area = areas.find((a) => a.active);
const porCodigo = (codigo) => tipos.find((t) => t.code === codigo);

/** Una persona ANTIGUA (sin fecha de ingreso reciente): la que distingue «todos» de «solo nuevos». */
const veterana = await admin.post('/users', {
  documentNumber: `EP${marca}`,
  fullName: `Antigua al publicar ${marca}`,
  jobTitleId: cargo.id,
  areaId: area.id,
});
const veteranaId = veterana.cuerpo?.id ?? veterana.cuerpo?.user?.id;
comprobar(!!veteranaId, 'persona antigua creada', `no se creo: ${veterana.estado}`);

let n = 0;
/** Ficha + leccion (+ examen si el tipo lo pide). Devuelve { id, versionId }. */
async function crearFormacion(tipo, nombre) {
  n += 1;
  const ficha = await admin.post('/activities', {
    code: `EP_${marca}_${n}`, name: `${nombre} ${marca}`, activityTypeId: tipo.id, processId: proceso.id, modality: 'VIRTUAL',
  });
  const id = ficha.cuerpo?.id;
  const detalle = (await admin.get(`/activities/${id}`)).cuerpo;
  const versionId = detalle?.versions?.find((v) => v.status === 'DRAFT')?.id;
  const leccion = await admin.post('/lessons', { title: `Leccion ${marca}_${n}`, estimatedMinutes: 5 });
  await admin.pedir(`/lessons/${leccion.cuerpo?.id}/cards`, { method: 'PUT', body: JSON.stringify({
    cards: [{ payload: { cardType: 'TEXT_IMAGE', title: 'Uno', body: 'Contenido.' } }],
  }) });
  await admin.post(`/activities/versions/${versionId}/contents`, {
    type: 'LESSON', title: 'Leccion', isRequired: true, config: { minSeconds: 1 }, lessonId: leccion.cuerpo?.id,
  });
  if (tipo.config?.requiresAssessment) {
    const pregunta = await admin.post('/questions', { payload: {
      qtype: 'SINGLE', stem: 'Pregunta', options: [{ id: 'a', text: 'Si' }, { id: 'b', text: 'No' }], correctOptionId: 'a', points: 1,
    } });
    const examen = await admin.post('/assessments', { title: `Examen ${marca}_${n}` });
    await admin.patch(`/assessments/${examen.cuerpo?.id}`, {
      passingScore: 80, maxAttempts: 3, sections: [{ mode: 'FIXED', questionIds: [pregunta.cuerpo?.id] }],
    });
    await admin.post(`/activities/versions/${versionId}/contents`, {
      type: 'ASSESSMENT', title: 'Examen', isRequired: true, config: {}, assessmentId: examen.cuerpo?.id,
    });
  }
  comprobar(!!id && !!versionId, `formacion «${nombre}» lista para publicar`, `no se pudo armar: ${ficha.estado}`);
  return { id, versionId };
}
const ruta = (id) => `/activities/${id}/requirements/al-publicar`;
const ajustar = (id, exigencia) => admin.pedir(ruta(id), { method: 'PUT', body: JSON.stringify({ exigencia }) });
const publicar = (versionId) => admin.post(`/activities/versions/${versionId}/publish`, { migrationPolicy: 'MOVE_NOT_STARTED', confirm: true });
const reglas = async (id) => (await admin.get(`/activities/${id}/requirements`)).cuerpo ?? [];
const laDebe = async (id, userId) => ((await admin.get(`/assignments?targetId=${id}&userId=${userId}`)).cuerpo?.items ?? []).length > 0;

const general = porCodigo('INDUCCION_GENERAL');
const reinduccion = porCodigo('REINDUCCION');
console.log(`   ... induccion general: ${JSON.stringify({ modo: general?.config?.defaultAssignmentMode, plazo: general?.config?.defaultDueDays, antesDelIngreso: general?.config?.requiresBeforeHire })}`);
console.log(`   ... reinduccion: ${JSON.stringify({ modo: reinduccion?.config?.defaultAssignmentMode, meses: reinduccion?.config?.defaultRecurrenceMonths, fecha: reinduccion?.config?.defaultAnnualDate })}`);

paso('A', 'INDUCCION GENERAL ajustada a TODOS, 45 dias desde hoy');
{
  const f = await crearFormacion(general, 'Induccion A');
  const vacia = (await admin.get(ruta(f.id))).cuerpo;
  comprobar(vacia?.exigencia === null, 'sin ajuste: vale lo del tipo', JSON.stringify(vacia));
  const g = await ajustar(f.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 45, alcance: 'TODOS' });
  comprobar(g.ok, 'ajuste guardado', `${g.estado} ${JSON.stringify(g.cuerpo).slice(0, 200)}`);
  comprobar((await reglas(f.id)).length === 0, 'guardarlo NO crea la regla: nadie la debe antes de publicar', 'ya hay regla');
  comprobar(!(await laDebe(f.id, veteranaId)), 'la persona antigua todavia no la debe', 'ya la debe antes de publicar');
  const p = await publicar(f.versionId);
  comprobar(p.ok, 'publicada', `${p.estado} ${JSON.stringify(p.cuerpo).slice(0, 200)}`);
  const r = await reglas(f.id);
  const regla = r[0];
  comprobar(r.length === 1, 'nacio UNA regla', `nacieron ${r.length}`);
  comprobar(regla?.soloNuevos === false && regla?.trigger === 'ON_JOIN' && regla?.dueDaysAfterTrigger === 45,
    'alcanza a todos, cuenta desde hoy y vence a los 45 dias (lo ajustado, no lo del tipo)',
    `quedo: soloNuevos=${regla?.soloNuevos} disparador=${regla?.trigger} dias=${regla?.dueDaysAfterTrigger}`);
  comprobar(await laDebe(f.id, veteranaId), 'la persona antigua ya la debe', 'la antigua no quedo obligada');
  comprobar((await admin.get(ruta(f.id))).cuerpo?.exigencia === null, 'el ajuste se vacia al aplicarse', 'sigue guardado');
  const tarde = await ajustar(f.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 30, alcance: 'TODOS' });
  comprobar(tarde.estado === 409, 'despues de publicar se rechaza aqui (se usa «Ajustar» sobre la regla viva)', `se acepto: ${tarde.estado}`);
}

paso('B', 'INDUCCION GENERAL ajustada a SOLO NUEVOS, 15 dias desde el ingreso');
{
  const f = await crearFormacion(general, 'Induccion B');
  const g = await ajustar(f.id, { trigger: 'ON_HIRE', dueDaysAfterTrigger: 15, alcance: 'NUEVOS' });
  comprobar(g.ok, 'ajuste guardado', `${g.estado} ${JSON.stringify(g.cuerpo).slice(0, 200)}`);
  await publicar(f.versionId);
  const regla = (await reglas(f.id))[0];
  comprobar(regla?.soloNuevos === true && regla?.trigger === 'ON_HIRE' && regla?.dueDaysAfterTrigger === 15,
    'solo nuevos, desde el ingreso, 15 dias', `quedo: soloNuevos=${regla?.soloNuevos} disparador=${regla?.trigger} dias=${regla?.dueDaysAfterTrigger}`);
  comprobar(!(await laDebe(f.id, veteranaId)), 'la persona antigua NO la debe', 'a la antigua le nacio');
}

paso('C', 'AJUSTADA y devuelta a «lo del tipo»: sale lo del tipo');
{
  const f = await crearFormacion(general, 'Induccion C');
  await ajustar(f.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 45, alcance: 'TODOS' });
  const d = await ajustar(f.id, null);
  comprobar(d.ok && d.cuerpo?.exigencia === null, 'deshecho: vuelve a lo del tipo', `${d.estado} ${JSON.stringify(d.cuerpo)}`);
  await publicar(f.versionId);
  const regla = (await reglas(f.id))[0];
  const esperado = general?.config?.requiresBeforeHire === true;
  comprobar(regla?.soloNuevos === esperado, `alcance del tipo (soloNuevos=${esperado})`, `quedo soloNuevos=${regla?.soloNuevos}`);
  comprobar(regla?.trigger === (esperado ? 'ON_HIRE' : 'ON_JOIN'), `disparador del tipo (${regla?.trigger})`, `disparador ${regla?.trigger}`);
  comprobar(!(await laDebe(f.id, veteranaId)) === esperado, 'la antigua la debe o no segun el tipo', 'no coincide con el tipo');
}

paso('D', 'REINDUCCION ajustada a cada 24 meses');
if (reinduccion?.config?.defaultAssignmentMode === 'ON_HIRE') {
  const f = await crearFormacion(reinduccion, 'Reinduccion D');
  const g = await ajustar(f.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 60, everyMonths: 24, fixedDate: null, recurrenceAnchor: 'COMPLETED', alcance: 'TODOS' });
  comprobar(g.ok, 'ajuste guardado', `${g.estado} ${JSON.stringify(g.cuerpo).slice(0, 200)}`);
  await publicar(f.versionId);
  const regla = (await reglas(f.id))[0];
  comprobar(regla?.everyMonths === 24 && regla?.fixedDate === null, 'se repite cada 24 meses, sin campaña (lo ajustado)',
    `quedo: cada ${regla?.everyMonths} meses, fecha ${regla?.fixedDate}`);
  comprobar(regla?.dueDaysAfterTrigger === 60, 'vence a los 60 dias', `vence a los ${regla?.dueDaysAfterTrigger}`);
} else {
  ok('la reinduccion de este tenant no se exige sola: no aplica');
}

paso('E', 'CON UNA REGLA YA CREADA antes de publicar: el ajuste se rechaza');
{
  const f = await crearFormacion(general, 'Induccion E');
  const grupo = await admin.post(`/activities/${f.id}/requirements`, {
    scope: { match: 'ALL', areaIds: [area.id] }, trigger: 'ON_JOIN', dueDaysAfterTrigger: 30,
  });
  comprobar(grupo.ok, 'regla de un grupo creada', `${grupo.estado} ${JSON.stringify(grupo.cuerpo).slice(0, 200)}`);
  const g = await ajustar(f.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 45, alcance: 'TODOS' });
  comprobar(g.estado === 409 && g.cuerpo?.code === 'YA_SE_EXIGE', 'rechazado (YA_SE_EXIGE): se ajusta la regla viva', `${g.estado} ${g.cuerpo?.code}`);
}

paso('F', 'UN TIPO QUE NO SE EXIGE SOLO');
{
  const extra = porCodigo('EXTRA') ?? tipos.find((t) => t.config?.defaultAssignmentMode === 'MANUAL');
  const ficha = await admin.post('/activities', {
    code: `EP_${marca}_X`, name: `Extra ${marca}`, activityTypeId: extra.id, processId: proceso.id, modality: 'VIRTUAL',
  });
  const g = await ajustar(ficha.cuerpo?.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 30, alcance: 'TODOS' });
  comprobar(g.estado === 409 && g.cuerpo?.code === 'EXIGENCIA_NO_AUTOMATICA', `en «${extra.name}» se rechaza`, `${g.estado} ${g.cuerpo?.code}`);
}

paso('G', 'VALIDACION');
{
  const f = await crearFormacion(general, 'Induccion G');
  const cero = await ajustar(f.id, { trigger: 'ON_HIRE', dueDaysAfterTrigger: 0, alcance: 'NUEVOS' });
  comprobar(cero.estado === 422, 'plazo de ingreso por debajo del minimo: 422', `se acepto: ${cero.estado}`);
  const raro = await ajustar(f.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 30, alcance: 'ALGUNOS' });
  comprobar(raro.estado === 422, 'alcance desconocido: 422', `se acepto: ${raro.estado}`);
  const fecha = await ajustar(f.id, { trigger: 'ON_JOIN', dueDaysAfterTrigger: 30, fixedDate: '02-30', alcance: 'TODOS' });
  comprobar(fecha.estado === 422, 'fecha de campaña que no existe (30 de febrero): 422', `se acepto: ${fecha.estado}`);
}

resumen();
