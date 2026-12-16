// EJEMPLO PARA PROBAR A MANO (2026-12-14): una jornada con UNA persona en cada grupo de
// «A quiénes atiende esta jornada». No borra nada al final, a proposito: es para abrirlo.
//
// Para que la ventana ensene solo esta gente, todo va acotado a un AREA nueva creada aqui:
// proyectados = obligados de la formacion ∩ esa area.
//
//   Sin citar ............ dos personas que la deben y no estan en ninguna jornada
//   No la cumplieron ..... ausente, justificada (jornada de hace 3 dias, ya cerrada),
//                          sin marcar (jornada de hace 2 dias, abierta) y cancelada
//   Citadas en otra ...... inscrita en otra jornada futura
//   Citadas aqui ......... inscrita en esta
//   Ya la cumplieron ..... asistio a la de hace 3 dias, y una eximida con su motivo
import { crearCliente } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');

const falla = (que, r) => {
  console.error(`FALLO ${que}: ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 300)}`);
  process.exit(1);
};
const hoy = new Date();
const dentroDe = (dias) =>
  new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + dias)).toISOString().slice(0, 10);

// La formacion: la primera capacitacion extraordinaria publicada.
const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const extra = tipos.find((t) => t.code === 'EXTRA');
const fichas = (await admin.get(`/activities?activityTypeId=${extra.id}&active=true&pageSize=100`)).cuerpo;
const ficha = (fichas?.items ?? fichas ?? []).find((a) => a.currentVersionId || a.currentVersion?.id);
if (!ficha) falla('no hay capacitacion extraordinaria publicada', { estado: 0, cuerpo: null });
const versionId = ficha.currentVersionId ?? ficha.currentVersion?.id;

// El area propia del ejemplo.
const area = await admin.post('/catalogs/areas', { code: `EJ_PROY_${marca}`, name: `Ejemplo proyectados ${marca}` });
if (!area.ok) falla('crear el area', area);
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);
const tajada = {
  match: 'ALL',
  areaIds: [area.cuerpo.id],
  jobTitleIds: [],
  jobTitleTypeIds: [],
  regionalIds: [],
  serviceIds: [],
  employmentTypes: [],
  roadActors: [],
};

const personas = {};
let numero = 0;
for (const [clave, nombre] of [
  ['sin1', 'Sin citar uno'],
  ['sin2', 'Sin citar dos'],
  ['ausente', 'No asistio'],
  ['justificada', 'Falta justificada'],
  ['sinMarcar', 'Lista sin marcar'],
  ['cancelada', 'Jornada cancelada'],
  ['enOtra', 'Citada en otra'],
  ['aqui', 'Citada aqui'],
  ['asistio', 'Ya asistio'],
  ['eximida', 'Eximida'],
]) {
  const r = await admin.post('/users', {
    documentNumber: `EJP${++numero}${marca}`,
    fullName: `${nombre} (ejemplo ${marca})`,
    jobTitleId: cargo.id,
    areaId: area.cuerpo.id,
    hiredAt: dentroDe(-400),
  });
  if (!r.ok) falla(`alta de ${nombre}`, r);
  personas[clave] = r.cuerpo?.id ?? r.cuerpo?.user?.id;
}

// Todas la deben.
const exigir = await admin.post('/assignments', {
  targetType: 'ACTIVITY',
  targetId: ficha.id,
  userIds: Object.values(personas),
  jobTitleIds: [],
  areaIds: [],
  regionalIds: [],
  serviceIds: [],
  dueAt: dentroDe(30),
});
if (!exigir.ok) falla('exigir la formacion', exigir);

async function jornada(fecha, nombre) {
  const c = await admin.post('/offerings', {
    activityVersionId: versionId,
    name: nombre,
    kind: 'EVENT',
    modality: 'PRESENCIAL',
    scheduledDate: fecha,
    startTime: '08:00',
    endTime: '10:00',
    location: 'Sala del ejemplo',
    executedBy: 'PROPIOS',
    capacity: 30,
    intensityTheoryHours: 2,
    audienceScope: tajada,
  });
  if (!c.ok) falla(`crear la jornada ${nombre}`, c);
  const p = await admin.post(`/offerings/${c.cuerpo.id}/publish`, { confirm: true });
  if (!p.ok) falla(`publicar ${nombre}`, p);
  return c.cuerpo;
}
const citar = async (id, quienes) => {
  const r = await admin.post(`/offerings/${id}/enroll`, { userIds: quienes });
  if (!r.ok) falla('citar', r);
};
const lista = async (id) => (await admin.get(`/offerings/${id}/roster`)).cuerpo?.items ?? [];

// Hace 3 dias: asistio, ausente y justificada; se cierra.
const pasada = await jornada(dentroDe(-3), 'Ejemplo: jornada de hace 3 dias');
await citar(pasada.id, [personas.asistio, personas.ausente, personas.justificada]);
const filas = await lista(pasada.id);
const fila = (u) => filas.find((f) => f.user.id === u)?.id;
const marcar = await admin.post(`/offerings/${pasada.id}/attendance`, {
  items: [
    { enrollmentId: fila(personas.asistio), estado: 'PRESENT' },
    { enrollmentId: fila(personas.ausente), estado: 'ABSENT' },
    { enrollmentId: fila(personas.justificada), estado: 'JUSTIFIED', motivo: 'Incapacidad medica' },
  ],
});
if (!marcar.ok) falla('tomar la lista', marcar);
const cerrar = await admin.post(`/offerings/${pasada.id}/complete`, {});
if (!cerrar.ok) console.log(`   (cerrar la de hace 3 dias dio ${cerrar.estado}: queda abierta)`);

// Hace 2 dias: citada y nadie tomo la lista.
const sinLista = await jornada(dentroDe(-2), 'Ejemplo: jornada sin lista');
await citar(sinLista.id, [personas.sinMarcar]);

// Una que se cancelo.
const cancelada = await jornada('2031-04-10', 'Ejemplo: jornada cancelada');
await citar(cancelada.id, [personas.cancelada]);
const cancelar = await admin.post(`/offerings/${cancelada.id}/cancel`, { cancelledReason: 'Ejemplo: el salon no estaba disponible' });
if (!cancelar.ok) falla('cancelar', cancelar);

// Otra futura.
const otra = await jornada('2031-05-10', 'Ejemplo: otra jornada futura');
await citar(otra.id, [personas.enOtra]);

// LA del ejemplo.
const esta = await jornada('2031-06-10', 'Ejemplo de proyectados');
await citar(esta.id, [personas.aqui]);

// La eximida.
const suyas = (await admin.get(`/assignments?targetId=${ficha.id}&userId=${personas.eximida}&pageSize=10`)).cuerpo?.items ?? [];
const viva = suyas.find((a) => ['PENDING', 'IN_PROGRESS', 'OVERDUE'].includes(a.status));
if (viva) {
  const ex = await admin.post(`/assignments/${viva.id}/waive`, { waivedReason: 'Ya la hizo en la empresa anterior, con certificado' });
  if (!ex.ok) falla('eximir', ex);
}

const p = (await admin.get(`/offerings/${esta.id}/pendientes-por-convocar`)).cuerpo ?? {};
const n = (x) => (Array.isArray(x) ? x.length : 0);
console.log(`Formacion: ${ficha.name}`);
console.log(`Jornada:   ${esta.code} (Ejemplo de proyectados)`);
console.log(
  `Grupos:    faltan ${n(p.faltan)} · no la cumplieron ${n(p.noLaCumplieron)} · en otra ${n(p.citadasEnOtra)} · aqui ${n(p.citadasAqui)} · ya la cumplieron ${n(p.yaLaCumplieron)}`,
);
console.log(`Abrir:     http://localhost:3200/convocatorias/${esta.id}`);
