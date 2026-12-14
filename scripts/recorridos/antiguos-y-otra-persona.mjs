// RECORRIDO: LOS ANTIGUOS QUE SE CARGAN TARDE, Y CONVOCAR A OTRA PERSONA (2026-12-14).
//
// Dos huecos que reporto el cliente el mismo dia:
//
//   A. Personas ANTIGUAS que no entraron en la carga inicial y se suben despues: les nacian todas
//      las inducciones de ingreso, porque el corte de «solo nuevos» se media con la fecha en que
//      entraban al GRUPO (hoy) y no con su fecha de ingreso a la empresa. En produccion: 51
//      eximidas a mano escribiendo la cedula como motivo, y 22 pendientes.
//
//   B. A una jornada ya publicada solo se podia citar a quien salia en «Faltan por convocar». El
//      ingreso de la semana pasada a una jornada del plan no sale ahi, y la unica salida era ir a
//      Quienes, añadirlo como persona suelta y volver.
//
// Usa las formaciones PUBLICADAS que ya hay en desarrollo, no crea ninguna: lo que se prueba es el
// motor y la convocatoria sobre datos reales. Las jornadas se programan en 2031, un año sin plan,
// y se cancelan al final.
import { crearCliente, paso, ok, mal, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
const SUFIJO = `E2E${marca}`;
const jornadas = [];
/** La contrasena que devuelve el alta, para entrar como esa persona. */
const claves = new Map();

await admin.entrar('admin@transprensa.com', 'Transprensa2026*');

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);
const area = ((await admin.get('/catalogs/areas')).cuerpo ?? []).find((a) => a.active);

/** Las formaciones publicadas y activas de un tipo. */
async function publicadasDe(codigo) {
  const tipo = tipos.find((t) => t.code === codigo);
  if (!tipo) return [];
  const r = (await admin.get(`/activities?activityTypeId=${tipo.id}&active=true&pageSize=100`)).cuerpo;
  return (r?.items ?? r ?? []).filter((a) => a.currentVersionId || a.currentVersion?.id);
}

const hoy = new Date();
const dentroDe = (dias) =>
  new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + dias)).toISOString().slice(0, 10);

async function alta(prefijo, nombre, hiredAt) {
  const r = await admin.post('/users', {
    documentNumber: `${prefijo}${marca}`,
    fullName: `${nombre} ${SUFIJO}`,
    jobTitleId: cargo.id,
    areaId: area.id,
    ...(hiredAt !== undefined ? { hiredAt } : {}),
  });
  if (!r.ok) mal(`alta de ${nombre}: ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 200)}`);
  const id = r.cuerpo?.id ?? r.cuerpo?.user?.id;
  claves.set(id, r.cuerpo?.generatedPassword ?? r.cuerpo?.password);
  return id;
}

async function obligacionesDe(userId, activityId) {
  const r = (await admin.get(`/assignments?targetId=${activityId}&userId=${userId}&pageSize=50`)).cuerpo;
  return r?.items ?? [];
}

// ───────────────────────────── A. Los antiguos cargados tarde ─────────────────────────────

paso(1, 'LAS INDUCCIONES DE INGRESO CON CORTE que ya hay publicadas');
const deIngreso = [];
for (const actividad of await publicadasDe('INDUCCION_GENERAL')) {
  const reglas = (await admin.get(`/activities/${actividad.id}/requirements`)).cuerpo ?? [];
  if (reglas.some((r) => r.soloNuevos && r.trigger === 'ON_HIRE' && r.active !== false)) deIngreso.push(actividad);
}
/*
  SI NO HAY NINGUNA, SE PONE UNA (2026-12-14). La limpieza de la suite e2e desactiva las reglas de
  las formaciones de prueba, y en una base recien limpiada este recorrido no tenia contra que
  probar. Se exige una induccion general publicada «solo a quien ingrese», igual que al publicarla,
  y se retira al final.
*/
let reglaPuesta = null;
if (deIngreso.length === 0) {
  const candidata = (await publicadasDe('INDUCCION_GENERAL'))[0];
  if (candidata) {
    const puesta = await admin.post(`/activities/${candidata.id}/requirements`, {
      scope: { match: 'ALL', jobTitleIds: [], jobTitleTypeIds: [], areaIds: [], regionalIds: [], serviceIds: [], employmentTypes: [], roadActors: [] },
      trigger: 'ON_HIRE',
      dueDaysAfterTrigger: 8,
      soloNuevos: true,
    });
    if (puesta.ok) {
      deIngreso.push(candidata);
      reglaPuesta = { activityId: candidata.id, ruleId: puesta.cuerpo?.ruleId ?? null };
    } else {
      console.log(`   ... no se pudo poner la regla: ${puesta.estado} ${JSON.stringify(puesta.cuerpo).slice(0, 200)}`);
    }
  }
}
comprobar(
  deIngreso.length > 0,
  `${deIngreso.length} inducciones generales con regla de ingreso y corte${reglaPuesta ? ' (puesta por el recorrido)' : ''}`,
  'no hay ninguna induccion general publicada con la que probar',
);
if (deIngreso.length === 0) process.exit(resumen() ? 1 : 0);

paso(2, 'TRES ALTAS HOY: una antigua, una que ingresa la semana que viene y una sin fecha de ingreso');
const antigua = await alta('AT', 'Antigua cargada tarde', '2019-03-04');
const nueva = await alta('NV', 'Ingreso nuevo', dentroDe(7));
const sinFecha = await alta('SF', 'Sin fecha de ingreso', null);
comprobar(!!antigua && !!nueva && !!sinFecha, 'las tres personas creadas', 'faltan personas');

paso(3, 'LO QUE LE NACE A CADA UNA');
let aLaAntigua = 0;
let aLaNueva = 0;
let aSinFecha = 0;
for (const actividad of deIngreso) {
  aLaAntigua += (await obligacionesDe(antigua, actividad.id)).length;
  aLaNueva += (await obligacionesDe(nueva, actividad.id)).length;
  aSinFecha += (await obligacionesDe(sinFecha, actividad.id)).length;
}
comprobar(
  aLaAntigua === 0,
  'a la ANTIGUA no le nace ninguna induccion de ingreso: ingreso en 2019, no esta ingresando',
  `a la antigua le nacieron ${aLaAntigua} inducciones de ingreso`,
);
comprobar(
  aLaNueva === deIngreso.length,
  `a la NUEVA le nacen las ${deIngreso.length}, como siempre`,
  `a la nueva le nacieron ${aLaNueva} de ${deIngreso.length}`,
);
comprobar(
  aSinFecha === deIngreso.length,
  `sin fecha de ingreso, en la duda se exigen las ${deIngreso.length}`,
  `sin fecha de ingreso le nacieron ${aSinFecha} de ${deIngreso.length}`,
);

paso(4, 'Y A LA ANTIGUA SE LE PUEDE SEGUIR DANDO A MANO, si se quiere');
const aMano = await admin.post('/assignments', {
  targetType: 'ACTIVITY',
  targetId: deIngreso[0].id,
  userIds: [antigua],
  jobTitleIds: [],
  areaIds: [],
  regionalIds: [],
  serviceIds: [],
  dueAt: dentroDe(30),
});
const trasAMano = await obligacionesDe(antigua, deIngreso[0].id);
comprobar(
  aMano.ok && trasAMano.length === 1 && trasAMano[0].source === 'MANUAL',
  'asignada a mano queda con origen MANUAL: la regla no la toca, la persona si',
  `a mano: ${aMano.estado} ${JSON.stringify(aMano.cuerpo).slice(0, 200)} · obligaciones=${trasAMano.length}`,
);

// ───────────────────────────── B. Convocar a otra persona ─────────────────────────────

/**
 * Programa y publica una jornada de una formacion ya publicada, convoca a alguien que NO la debe y
 * comprueba lo que queda. Devuelve si pudo probarse.
 */
async function convocarAOtra(codigo, n) {
  const candidatas = await publicadasDe(codigo);
  const actividad = candidatas[0];
  if (!actividad) {
    console.log(`   ... no hay formaciones publicadas de ${codigo} en desarrollo: se salta`);
    return false;
  }
  const versionId = actividad.currentVersionId ?? actividad.currentVersion?.id;
  const fecha = `2031-03-${String(10 + n).padStart(2, '0')}`;
  const conv = await admin.post('/offerings', {
    activityVersionId: versionId,
    kind: 'EVENT',
    modality: 'PRESENCIAL',
    scheduledDate: fecha,
    startTime: '08:00',
    endTime: '10:00',
    location: `Sala recorrido ${SUFIJO}`,
    executedBy: 'PROPIOS',
    capacity: 30,
    intensityTheoryHours: 2,
  });
  if (!conv.ok) {
    mal(`${codigo}: programar la jornada dio ${conv.estado} ${JSON.stringify(conv.cuerpo).slice(0, 200)}`);
    return false;
  }
  const offeringId = conv.cuerpo.id;
  jornadas.push(offeringId);
  const pub = await admin.post(`/offerings/${offeringId}/publish`, { confirm: true });
  comprobar(pub.ok, `${codigo}: jornada del ${fecha} publicada`, `${codigo}: publicar ${pub.estado} ${JSON.stringify(pub.cuerpo).slice(0, 200)}`);

  const persona = await alta(`OC${n}`, `Convocada ${codigo}`, dentroDe(-20));
  const antes = await obligacionesDe(persona, actividad.id);
  const faltan = (await admin.get(`/offerings/${offeringId}/pendientes-por-convocar`)).cuerpo;
  const enFaltan = (faltan?.faltan ?? []).some((p) => p.id === persona);
  console.log(`   ... ${actividad.name}: obligaciones antes=${antes.length} · en «Faltan por convocar»=${enFaltan}`);

  // Sin pedir que se le exija, queda inscrita pero suelta: el camino viejo, intacto.
  const r = await admin.post(`/offerings/${offeringId}/enroll`, { userIds: [persona], exigirSiFalta: true });
  comprobar(
    r.ok && r.cuerpo?.enrolled === 1,
    `${codigo}: convocada desde la jornada aunque no saliera en «Faltan por convocar»`,
    `${codigo}: enroll ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 200)}`,
  );
  const despues = await obligacionesDe(persona, actividad.id);
  const abierta = despues.find((a) => ['PENDING', 'IN_PROGRESS', 'OVERDUE'].includes(a.status));
  if (antes.length === 0) {
    comprobar(
      r.cuerpo?.exigidas === 1 && abierta?.source === 'MANUAL',
      `${codigo}: no la tenia exigida, y al convocarla se le exigio (origen MANUAL)`,
      `${codigo}: exigidas=${r.cuerpo?.exigidas} · obligacion=${JSON.stringify(abierta ?? null).slice(0, 200)}`,
    );
    const vence = abierta?.dueAt ? new Date(new Date(abierta.dueAt).getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10) : null;
    comprobar(vence === fecha, `${codigo}: vence el dia de la jornada (${fecha})`, `${codigo}: vence ${vence}, se esperaba ${fecha}`);
    comprobar(
      !abierta?.planItemId,
      `${codigo}: no lleva renglon de plan: no mueve el cumplimiento del plan`,
      `${codigo}: quedo enganchada al renglon ${abierta?.planItemId}`,
    );
  } else {
    comprobar(
      (r.cuerpo?.exigidas ?? 0) === 0 && despues.length === antes.length,
      `${codigo}: ya la tenia exigida, y no se le creo una segunda`,
      `${codigo}: exigidas=${r.cuerpo?.exigidas} · obligaciones ${antes.length} -> ${despues.length}`,
    );
  }

  const roster = (await admin.get(`/offerings/${offeringId}/roster`)).cuerpo?.items ?? [];
  const suFila = roster.find((fila) => fila.user.id === persona);
  comprobar(
    !!suFila && suFila.assignmentId === abierta?.id,
    `${codigo}: aparece en la lista de la jornada, enlazada a su obligacion`,
    `${codigo}: en la lista=${!!suFila} · enlace=${suFila?.assignmentId} vs ${abierta?.id}`,
  );

  const otraVez = await admin.post(`/offerings/${offeringId}/enroll`, { userIds: [persona], exigirSiFalta: true });
  const trasOtraVez = await obligacionesDe(persona, actividad.id);
  comprobar(
    otraVez.ok && otraVez.cuerpo?.enrolled === 0 && trasOtraVez.length === despues.length,
    `${codigo}: convocarla dos veces no duplica ni la inscripcion ni la obligacion`,
    `${codigo}: segunda vez ${otraVez.estado} enrolled=${otraVez.cuerpo?.enrolled} · obligaciones ${despues.length} -> ${trasOtraVez.length}`,
  );
  return true;
}

paso(5, 'CONVOCAR A OTRA PERSONA, en los tres tipos que se dictan con fecha');
let probados = 0;
let n = 0;
for (const codigo of ['PLAN', 'EXTRA', 'RECERTIFICACION']) {
  n += 1;
  if (await convocarAOtra(codigo, n)) probados += 1;
}
comprobar(probados > 0, `probado en ${probados} de 3 tipos`, 'no habia ninguna formacion con jornada que probar');

paso(6, 'SIN PEDIRLO, EL CAMINO DE SIEMPRE NO EXIGE NADA');
if (jornadas[0]) {
  const suelta = await alta('SN', 'Sin exigir', dentroDe(-5));
  const r = await admin.post(`/offerings/${jornadas[0]}/enroll`, { userIds: [suelta] });
  comprobar(
    r.ok && (r.cuerpo?.exigidas ?? 0) === 0,
    'sin `exigirSiFalta` la inscripcion no crea ninguna obligacion: lo que ya existia no cambia',
    `${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 200)}`,
  );
}

// ───────────────────────── C. Quien no asistio y la jornada siguiente ─────────────────────────

paso(7, 'NO ASISTIO A UNA JORNADA Y SE PROGRAMA OTRA: tiene que salir, aparte y con su motivo');
const extra = (await publicadasDe('EXTRA'))[0];
if (!extra) {
  mal('no hay capacitacion extraordinaria publicada para probarlo');
} else {
  const jornadaCon = async (fecha) => {
    const c = await admin.post('/offerings', {
      activityVersionId: extra.currentVersionId ?? extra.currentVersion?.id,
      kind: 'EVENT',
      modality: 'PRESENCIAL',
      scheduledDate: fecha,
      startTime: '08:00',
      endTime: '10:00',
      location: `Sala recorrido ${SUFIJO}`,
      executedBy: 'PROPIOS',
      capacity: 30,
      intensityTheoryHours: 2,
    });
    jornadas.push(c.cuerpo.id);
    await admin.post(`/offerings/${c.cuerpo.id}/publish`, { confirm: true });
    return c.cuerpo.id;
  };
  const anterior = await jornadaCon(dentroDe(-3));
  const ausente = await alta('AU', 'No asistio', dentroDe(-40));
  const claveAusente = claves.get(ausente);
  await admin.post(`/offerings/${anterior}/enroll`, { userIds: [ausente], exigirSiFalta: true });
  const fila = ((await admin.get(`/offerings/${anterior}/roster`)).cuerpo?.items ?? []).find((f) => f.user.id === ausente);
  const marcar = await admin.post(`/offerings/${anterior}/attendance`, { items: [{ enrollmentId: fila?.id, estado: 'ABSENT' }] });
  comprobar(marcar.ok, 'citada a una jornada de hace 3 dias y marcada AUSENTE', `marcar: ${marcar.estado} ${JSON.stringify(marcar.cuerpo).slice(0, 200)}`);

  const nueva = await jornadaCon('2031-06-10');
  const p = (await admin.get(`/offerings/${nueva}/pendientes-por-convocar`)).cuerpo;
  const enNoCumplieron = (p?.noLaCumplieron ?? []).find((f) => f.id === ausente);
  comprobar(
    !!enNoCumplieron && enNoCumplieron.motivo === 'AUSENTE' && enNoCumplieron.jornada?.id === anterior,
    'en la jornada nueva sale en «No la cumplieron», con motivo AUSENTE y la jornada donde falto',
    `noLaCumplieron=${JSON.stringify(enNoCumplieron ?? null).slice(0, 200)}`,
  );
  comprobar(
    !(p?.faltan ?? []).some((f) => f.id === ausente),
    'y NO en «Sin citar»: son dos grupos distintos',
    'sale tambien en «Sin citar»',
  );

  const todos = await admin.post(`/offerings/${nueva}/enroll`, { allAssigned: true });
  const trasTodos = ((await admin.get(`/offerings/${nueva}/roster`)).cuerpo?.items ?? []).some((f) => f.user.id === ausente);
  comprobar(
    todos.ok && !trasTodos,
    '«Convocar a los que faltan» no se la lleva: volver a citarla es una decision aparte',
    `convocar a todos ${todos.estado}; quedo inscrita=${trasTodos}`,
  );

  // Lo que ve ella mientras nadie la vuelve a citar.
  const yo = crearCliente();
  let verla = null;
  try {
    await yo.entrar(`AU${marca}`, claveAusente);
    verla = ((await yo.get('/me/pending')).cuerpo?.items ?? []).find((i) => i.activityId === extra.id);
  } catch (error) {
    console.log(`   ... no se pudo entrar como ella: ${error.message}`);
  }
  if (verla) {
    comprobar(
      verla.state === 'ESPERANDO' && !verla.actionable && /^No asististe/.test(verla.stateLabel) && !verla.enrollmentId,
      `el aprendiz la sigue viendo, sin boton de empezar: «${verla.stateLabel}. ${verla.aviso}»`,
      `aprendiz: ${JSON.stringify(verla).slice(0, 300)}`,
    );
  }

  const otraVez = await admin.post(`/offerings/${nueva}/enroll`, { userIds: [ausente] });
  const rosterNueva = ((await admin.get(`/offerings/${nueva}/roster`)).cuerpo?.items ?? []).find((f) => f.user.id === ausente);
  const rosterAnterior = ((await admin.get(`/offerings/${anterior}/roster`)).cuerpo?.items ?? []).find((f) => f.user.id === ausente);
  comprobar(
    otraVez.ok && rosterNueva?.status === 'ENROLLED' && rosterAnterior?.status === 'WITHDRAWN',
    'citada a proposito: queda en la nueva y la anterior se retira (no se borra)',
    `nueva=${rosterNueva?.status} anterior=${rosterAnterior?.status}`,
  );
  const obligaciones = await obligacionesDe(ausente, extra.id);
  comprobar(
    obligaciones.length === 1 && rosterNueva?.assignmentId === obligaciones[0].id,
    'con la MISMA obligacion: no se crea una segunda por citarla otra vez',
    `obligaciones=${obligaciones.length}`,
  );
  if (verla) {
    const ahora = ((await yo.get('/me/pending')).cuerpo?.items ?? []).find((i) => i.activityId === extra.id);
    comprobar(
      ahora?.enrollmentId === rosterNueva?.id && ahora?.actionable,
      'y el aprendiz ya la ve en la jornada nueva',
      `aprendiz: ${JSON.stringify(ahora).slice(0, 300)}`,
    );
  }
}

paso(8, 'LIMPIEZA: se cancelan las jornadas creadas');
for (const id of jornadas) {
  const c = await admin.post(`/offerings/${id}/cancel`, { cancelledReason: `Recorrido de prueba ${SUFIJO}` });
  if (!c.ok) mal(`cancelar ${id}: ${c.estado}`);
}
// La regla que puso el recorrido, si la puso, se retira: obligaria a cada persona que se cree despues.
if (reglaPuesta) {
  const reglas = (await admin.get(`/activities/${reglaPuesta.activityId}/requirements`)).cuerpo ?? [];
  for (const regla of reglas.filter((r) => r.soloNuevos && r.trigger === 'ON_HIRE')) {
    await admin.pedir(`/activities/${reglaPuesta.activityId}/requirements/${regla.id}`, { method: 'DELETE' });
  }
}
console.log(`   ... personas creadas con el sufijo ${SUFIJO}`);

process.exit(resumen() ? 1 : 0);
