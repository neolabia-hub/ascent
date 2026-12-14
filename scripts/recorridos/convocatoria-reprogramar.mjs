// RECORRIDO: REPROGRAMAR, DUPLICAR Y ELIMINAR UNA CONVOCATORIA, Y EL CODIGO QR FIJO (2026-12-14).
//
//   · Duplicar crea un BORRADOR con todo menos el acotamiento.
//   · Eliminar solo vale en borrador; una publicada se cancela.
//   · Reprogramar cambia la logistica de una publicada sin desconvocar a nadie, con motivo, y avisa.
//   · El codigo QR puede ser ROTATIVO (90 s) o FIJO (todo el dia), con su enlace.
//
// Usa una capacitacion extraordinaria ya publicada en desarrollo y fechas de 2031, sin plan.
import { execSync } from 'node:child_process';
import { crearCliente, paso, ok, mal, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
const SUFIJO = `E2E${marca}`;
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const extra = tipos.find((t) => t.code === 'EXTRA');
const actividad = ((await admin.get(`/activities?activityTypeId=${extra?.id}&active=true&pageSize=100`)).cuerpo?.items ?? []).find(
  (a) => a.currentVersionId,
);
if (!actividad) {
  mal('no hay capacitacion extraordinaria publicada');
  process.exit(resumen() ? 1 : 0);
}
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);
const areas = ((await admin.get('/catalogs/areas')).cuerpo ?? []).filter((a) => a.active);

paso(1, 'UNA JORNADA ACOTADA, Y SU COPIA');
const original = await admin.post('/offerings', {
  activityVersionId: actividad.currentVersionId,
  kind: 'EVENT',
  modality: 'PRESENCIAL',
  scheduledDate: '2031-07-10',
  startTime: '08:00',
  endTime: '10:00',
  location: `Sala original ${SUFIJO}`,
  executedBy: 'PROPIOS',
  capacity: 2,
  intensityTheoryHours: 3,
  audienceScope: { match: 'ALL', jobTitleIds: [], jobTitleTypeIds: [], areaIds: [areas[0].id], regionalIds: [], serviceIds: [], employmentTypes: [], roadActors: [] },
});
comprobar(original.ok, 'jornada acotada a un area, en borrador', `crear: ${original.estado} ${JSON.stringify(original.cuerpo).slice(0, 200)}`);
const id = original.cuerpo.id;

const copia = await admin.post(`/offerings/${id}/duplicar`, {});
const detalleCopia = copia.ok ? (await admin.get(`/offerings/${copia.cuerpo.id}`)).cuerpo : null;
comprobar(
  copia.ok &&
    detalleCopia?.status === 'DRAFT' &&
    detalleCopia?.location === `Sala original ${SUFIJO}` &&
    detalleCopia?.capacity === 2 &&
    detalleCopia?.startTime === '08:00' &&
    Number(detalleCopia?.intensityTheoryHours) === 3 &&
    !detalleCopia?.audienceId,
  'la copia es un BORRADOR con lugar, hora, cupo e intensidad, y SIN acotamiento',
  `copia: ${copia.estado} ${JSON.stringify(detalleCopia).slice(0, 300)}`,
);
comprobar(copia.cuerpo?.code !== original.cuerpo.code, `con codigo propio (${copia.cuerpo?.code})`, 'repite el codigo');

paso(2, 'ELIMINAR: el borrador si, la publicada no');
const borrar = await admin.pedir(`/offerings/${copia.cuerpo.id}`, { method: 'DELETE' });
const yaNo = await admin.get(`/offerings/${copia.cuerpo.id}`);
comprobar(borrar.ok && yaNo.estado === 404, 'el borrador se elimina del todo', `borrar ${borrar.estado}, despues ${yaNo.estado}`);

await admin.post(`/offerings/${id}/publish`, { confirm: true });
const borrarPublicada = await admin.pedir(`/offerings/${id}`, { method: 'DELETE' });
comprobar(
  borrarPublicada.estado === 409 && borrarPublicada.cuerpo?.code === 'OFFERING_NOT_DELETABLE',
  'la publicada NO se elimina: 409, se cancela',
  `borrar publicada: ${borrarPublicada.estado} ${JSON.stringify(borrarPublicada.cuerpo).slice(0, 200)}`,
);

paso(3, 'REPROGRAMAR LA PUBLICADA, sin desconvocar a nadie');
const persona = await admin.post('/users', {
  documentNumber: `RP${marca}`,
  fullName: `Citada a reprogramar ${SUFIJO}`,
  jobTitleId: cargo.id,
  areaId: areas[0].id,
});
const personaId = persona.cuerpo?.id ?? persona.cuerpo?.user?.id;
await admin.post(`/offerings/${id}/enroll`, { userIds: [personaId], exigirSiFalta: true });

const sinMotivo = await admin.post(`/offerings/${id}/reprogramar`, { scheduledDate: '2031-07-20', reason: 'corto' });
comprobar(sinMotivo.estado === 400 || sinMotivo.estado === 422, 'sin motivo de 10 caracteres se rechaza', `sin motivo: ${sinMotivo.estado}`);

const cupoBajo = await admin.post(`/offerings/${id}/reprogramar`, { capacity: 1, reason: 'Probar un cupo menor que los citados' });
comprobar(cupoBajo.ok, 'un cupo igual a los citados se acepta', `cupo 1: ${cupoBajo.estado} ${JSON.stringify(cupoBajo.cuerpo).slice(0, 200)}`);
const segunda = await admin.post('/users', {
  documentNumber: `RQ${marca}`,
  fullName: `Segunda citada ${SUFIJO}`,
  jobTitleId: cargo.id,
  areaId: areas[0].id,
});
const segundaId = segunda.cuerpo?.id ?? segunda.cuerpo?.user?.id;
const subir = await admin.post(`/offerings/${id}/reprogramar`, { capacity: 2, reason: 'Vuelve el cupo de dos personas' });
await admin.post(`/offerings/${id}/enroll`, { userIds: [segundaId], exigirSiFalta: true });
const bajar = await admin.post(`/offerings/${id}/reprogramar`, { capacity: 1, reason: 'Intentar dejar el cupo en uno' });
comprobar(
  subir.ok && bajar.estado === 409 && bajar.cuerpo?.code === 'OFFERING_CAPACITY_BELOW_ENROLLED',
  'el cupo no puede quedar por debajo de los ya citados',
  `subir ${subir.estado} · bajar ${bajar.estado} ${JSON.stringify(bajar.cuerpo).slice(0, 200)}`,
);

const repro = await admin.post(`/offerings/${id}/reprogramar`, {
  scheduledDate: '2031-07-24',
  startTime: '14:00',
  endTime: '16:00',
  location: `Sala nueva ${SUFIJO}`,
  reason: 'Se cambio de salon por mantenimiento',
});
const tras = (await admin.get(`/offerings/${id}`)).cuerpo;
comprobar(
  repro.ok &&
    repro.cuerpo?.executed === true &&
    tras?.scheduledDate?.slice(0, 10) === '2031-07-24' &&
    tras?.startTime === '14:00' &&
    tras?.location === `Sala nueva ${SUFIJO}` &&
    tras?.status === 'PUBLISHED',
  'reprogramada: nueva fecha, hora y lugar, y sigue PUBLICADA',
  `reprogramar ${repro.estado} ${JSON.stringify(repro.cuerpo).slice(0, 200)} · ${JSON.stringify(tras).slice(0, 200)}`,
);
comprobar(repro.cuerpo?.result?.avisados === 2, 'y se aviso a las 2 personas citadas', `avisados: ${repro.cuerpo?.result?.avisados}`);
const roster = (await admin.get(`/offerings/${id}/roster`)).cuerpo?.items ?? [];
comprobar(roster.length === 2 && roster.every((f) => f.status === 'ENROLLED'), 'nadie quedo desconvocado', `roster: ${roster.length}`);

// EL CUPO SE CUENTA SOBRE LA JORNADA, no sobre el clic (2026-12-14): con 2 de 2 sillas ocupadas,
// citar a una tercera no puede meterla, y el aviso no puede decir que «ya estaba inscrita».
const tercera = await admin.post('/users', {
  documentNumber: `RT${marca}`,
  fullName: `Tercera sin silla ${SUFIJO}`,
  jobTitleId: cargo.id,
  areaId: areas[0].id,
});
const sinSilla = await admin.post(`/offerings/${id}/enroll`, {
  userIds: [tercera.cuerpo?.id ?? tercera.cuerpo?.user?.id],
  exigirSiFalta: true,
});
comprobar(
  sinSilla.ok && sinSilla.cuerpo?.enrolled === 0 && sinSilla.cuerpo?.sinCupo === 1 && sinSilla.cuerpo?.skipped === 0,
  'con el cupo lleno no entra nadie más, y se cuenta como «sin cupo», no como «ya inscrita»',
  `cupo lleno: ${JSON.stringify(sinSilla.cuerpo)}`,
);

const otroMes = await admin.post(`/offerings/${id}/reprogramar`, { scheduledDate: '2031-08-05', reason: 'Probar un cambio de mes' });
comprobar(otroMes.ok, 'sin plan, cambiar de mes tambien se puede', `otro mes: ${otroMes.estado} ${JSON.stringify(otroMes.cuerpo).slice(0, 200)}`);

paso(4, 'EL CODIGO QR: fijo o rotativo, su enlace y cuando vence');
const sql = (q) =>
  execSync(`docker exec neo-pulse-postgres psql -U neopulse -d neopulse -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
/** 23:59:59 en Colombia del dia AAAA-MM-DD, como instante. */
const finDe = (dia) => {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59) + 5 * 3600 * 1000);
};
const hoyCol = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const claveDe = new Map([[personaId, persona.cuerpo?.generatedPassword ?? persona.cuerpo?.password]]);
const aprendiz = crearCliente();
let aprendizEntro = false;
try {
  await aprendiz.entrar(`RP${marca}`, claveDe.get(personaId));
  aprendizEntro = true;
} catch (error) {
  mal(`no se pudo entrar como la persona citada: ${error.message}`);
}

// A. La jornada es en 2031: el enlace se puede repartir desde ya, pero no marca hasta ese dia.
const estado0 = (await admin.get(`/offerings/${id}/sesion`)).cuerpo;
console.log(`   ... modo por defecto de la empresa: ${estado0?.modo}`);
const futura = (await admin.post(`/offerings/${id}/sesion`, { modo: 'FIJO' })).cuerpo;
const diaFutura = (await admin.get(`/offerings/${id}`)).cuerpo?.scheduledDate?.slice(0, 10);
comprobar(
  futura?.modo === 'FIJO' && new Date(futura.expiraEn).getTime() === finDe(diaFutura).getTime(),
  `abierto hoy para una jornada del ${diaFutura}, el FIJO vale hasta el final de ESE dia, no de hoy`,
  `fijo futuro: ${JSON.stringify({ expiraEn: futura?.expiraEn, esperado: finDe(diaFutura).toISOString() })}`,
);
comprobar(
  typeof futura?.enlace === 'string' && futura.enlace.endsWith(`/asistencia/${futura.codigo}`),
  `trae su enlace de asistencia para copiar: ${futura?.enlace}`,
  `enlace: ${futura?.enlace}`,
);
if (aprendizEntro) {
  const antes = await aprendiz.post(`/asistencia/${futura.codigo}/registrarme`, {});
  comprobar(
    antes.estado === 409 && antes.cuerpo?.code === 'SESSION_NOT_YET',
    'antes del dia de la jornada el enlace no marca, y dice cuando podra',
    `marcar antes: ${antes.estado} ${JSON.stringify(antes.cuerpo).slice(0, 200)}`,
  );
}
await admin.post(`/offerings/${id}/sesion/cerrar`, {});

// B. Una jornada de HOY, para marcar de verdad.
const deHoy = await admin.post('/offerings', {
  activityVersionId: actividad.currentVersionId,
  kind: 'EVENT',
  modality: 'PRESENCIAL',
  scheduledDate: hoyCol,
  startTime: '08:00',
  endTime: '10:00',
  location: `Sala de hoy ${SUFIJO}`,
  executedBy: 'PROPIOS',
  intensityTheoryHours: 1,
});
const hoyId = deHoy.cuerpo?.id;
await admin.post(`/offerings/${hoyId}/publish`, { confirm: true });
await admin.post(`/offerings/${hoyId}/enroll`, { userIds: [personaId], exigirSiFalta: true });

const fijo = (await admin.post(`/offerings/${hoyId}/sesion`, { modo: 'FIJO' })).cuerpo;
comprobar(
  fijo?.modo === 'FIJO' && new Date(fijo.expiraEn).getTime() === finDe(hoyCol).getTime(),
  'en la jornada de hoy, el FIJO vale hasta las 11:59 p. m. de hoy en Colombia',
  `fijo hoy: ${JSON.stringify({ expiraEn: fijo?.expiraEn, esperado: finDe(hoyCol).toISOString() })}`,
);
const otraVez = (await admin.post(`/offerings/${hoyId}/sesion`, {})).cuerpo;
comprobar(otraVez?.codigo === fijo?.codigo && otraVez?.modo === 'FIJO', 'abrirla otra vez sin elegir devuelve EL MISMO codigo fijo', 'cambio el codigo');

const rota = (await admin.post(`/offerings/${hoyId}/sesion`, { modo: 'ROTATIVO' })).cuerpo;
comprobar(
  rota?.modo === 'ROTATIVO' && rota?.codigo !== fijo?.codigo && rota.segundos > 0 && rota.segundos <= 90,
  'pasar a rotativo emite otro codigo de 90 segundos',
  `rotativo: ${JSON.stringify({ modo: rota?.modo, segundos: rota?.segundos })}`,
);
if (aprendizEntro) {
  const conElViejo = await aprendiz.post(`/asistencia/${fijo.codigo}/registrarme`, {});
  comprobar(conElViejo.estado === 404, 'y el fijo anterior deja de servir: no conviven dos codigos', `codigo viejo: ${conElViejo.estado}`);
}

const fijo2 = (await admin.post(`/offerings/${hoyId}/sesion`, { modo: 'FIJO' })).cuerpo;
comprobar(fijo2?.modo === 'FIJO' && fijo2?.codigo !== rota?.codigo, 'y de rotativo a fijo, igual: codigo nuevo', JSON.stringify(fijo2?.modo));
if (aprendizEntro) {
  const marcar = await aprendiz.post(`/asistencia/${fijo2.codigo}/registrarme`, {});
  comprobar(marcar.ok, 'la persona citada se marca con el enlace fijo el dia de la jornada', `marcar: ${marcar.estado} ${JSON.stringify(marcar.cuerpo).slice(0, 200)}`);

  // Vencido: se pone su caducidad en el final de AYER, que es como queda un fijo al pasar el dia.
  const ayer = new Date(Date.now() - 29 * 3600 * 1000).toISOString().slice(0, 10);
  sql(`update offerings set session_code_expires_at = '${finDe(ayer).toISOString()}' where id = '${hoyId}'`);
  const vencido = await aprendiz.post(`/asistencia/${fijo2.codigo}/registrarme`, {});
  comprobar(
    vencido.estado === 409 && vencido.cuerpo?.code === 'SESSION_CODE_EXPIRED' && /final del día/.test(`${vencido.cuerpo?.title ?? ''}${vencido.cuerpo?.message ?? ''}${vencido.cuerpo?.detail ?? ''}`),
    'un fijo vencido se rechaza y dice que valia hasta el final del dia',
    `vencido: ${vencido.estado} ${JSON.stringify(vencido.cuerpo).slice(0, 250)}`,
  );
  const estadoVencido = (await admin.get(`/offerings/${hoyId}/sesion`)).cuerpo;
  comprobar(estadoVencido?.abierta === false, 'y la sesion figura cerrada', JSON.stringify(estadoVencido));

  // Cerrar la CONVOCATORIA apaga el codigo aunque no haya vencido.
  const fijo3 = (await admin.post(`/offerings/${hoyId}/sesion`, { modo: 'FIJO' })).cuerpo;
  const cerrar = await admin.post(`/offerings/${hoyId}/complete`, {});
  const trasCerrar = await aprendiz.post(`/asistencia/${fijo3.codigo}/registrarme`, {});
  comprobar(
    cerrar.ok && trasCerrar.estado >= 400,
    'cerrar la convocatoria apaga el codigo fijo en el acto',
    `cerrar ${cerrar.estado} · marcar despues ${trasCerrar.estado}`,
  );
}

// Cancelar tambien lo apaga.
const fijoFutura = (await admin.post(`/offerings/${id}/sesion`, { modo: 'FIJO' })).cuerpo;
await admin.post(`/offerings/${id}/cancel`, { cancelledReason: `Recorrido de prueba ${SUFIJO}` });
const trasCancelar = await admin.post(`/asistencia/${fijoFutura.codigo}/registrarme`, {});
comprobar(trasCancelar.estado >= 400, 'cancelar la convocatoria tambien apaga su codigo', `tras cancelar: ${trasCancelar.estado}`);

paso(5, 'LIMPIEZA');
console.log(`   ... jornada futura cancelada, la de hoy cerrada; personas con el sufijo ${SUFIJO}`);
process.exit(resumen() ? 1 : 0);
