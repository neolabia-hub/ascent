// EJEMPLO PARA PROBAR A MANO (2026-12-14): deja en desarrollo lo necesario para ver los dos cambios
// en pantalla. No borra nada al final, a proposito: es para abrirlo en el navegador.
//
//   1. Una persona ANTIGUA cargada hoy (ingreso 2015) y un INGRESO de esta semana, para comparar en
//      su expediente: a la antigua no le nacen las inducciones de ingreso; al ingreso, si.
//   2. Una jornada publicada de una capacitacion del plan, y una persona que NO la debe, para
//      citarla con «Convocar a otra persona».
import { crearCliente } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);
const area = ((await admin.get('/catalogs/areas')).cuerpo ?? []).find((a) => a.active);

const hoy = new Date();
const dia = (dias) =>
  new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + dias)).toISOString().slice(0, 10);

async function alta(documento, nombre, hiredAt) {
  const r = await admin.post('/users', { documentNumber: documento, fullName: nombre, jobTitleId: cargo.id, areaId: area.id, hiredAt });
  if (!r.ok) throw new Error(`alta ${nombre}: ${r.estado} ${JSON.stringify(r.cuerpo)}`);
  return r.cuerpo?.id ?? r.cuerpo?.user?.id;
}

const antigua = await alta(`7100${marca}`, `Auxiliar antiguo cargado hoy (ejemplo ${marca})`, '2015-06-01');
const ingreso = await alta(`7200${marca}`, `Ingreso de esta semana (ejemplo ${marca})`, dia(-2));
const aConvocar = await alta(`7300${marca}`, `Conductor recien ingresado (ejemplo ${marca})`, dia(-7));

const tipoPlan = tipos.find((t) => t.code === 'PLAN');
const delPlan = ((await admin.get(`/activities?activityTypeId=${tipoPlan.id}&active=true&pageSize=100`)).cuerpo?.items ?? []).find(
  (a) => a.currentVersionId,
);
const conv = await admin.post('/offerings', {
  activityVersionId: delPlan.currentVersionId,
  kind: 'EVENT',
  modality: 'PRESENCIAL',
  scheduledDate: dia(10),
  startTime: '08:00',
  endTime: '10:00',
  location: 'Sala de capacitacion, sede principal (ejemplo)',
  executedBy: 'PROPIOS',
  capacity: 30,
  intensityTheoryHours: 2,
});
if (!conv.ok) throw new Error(`convocatoria: ${conv.estado} ${JSON.stringify(conv.cuerpo)}`);
const pub = await admin.post(`/offerings/${conv.cuerpo.id}/publish`, { confirm: true });
if (!pub.ok) throw new Error(`publicar: ${pub.estado} ${JSON.stringify(pub.cuerpo)}`);

console.log(JSON.stringify({ marca, antigua, ingreso, aConvocar, formacion: delPlan.name, convocatoria: conv.cuerpo.id, codigo: conv.cuerpo.code, fecha: dia(10) }, null, 2));
