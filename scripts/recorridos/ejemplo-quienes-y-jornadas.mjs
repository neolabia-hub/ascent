// EJEMPLO PRACTICO PARA PROBAR A MANO (2026-12-14). No borra nada al final, a proposito.
//
//   1. «Quiénes» por AREA: se exige una vez a un area nueva del ejemplo.
//   2. Una persona que llega DESPUES al area: la obligacion le nace sola, sin tocar «Quiénes».
//   3. Dos jornadas en las que CADA QUIEN ELIGE su fecha (una con un solo cupo).
//   4. Una persona de OTRA area, para citarla con «Convocar a otra persona».
//   5. Se comprueba, entrando como una de ellas, que ve las dos fechas para elegir.
import { crearCliente } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const falla = (que, r) => {
  console.error(`FALLO ${que}: ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 300)}`);
  process.exit(1);
};

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const extra = tipos.find((t) => t.code === 'EXTRA');
const fichas = (await admin.get(`/activities?activityTypeId=${extra.id}&active=true&pageSize=100`)).cuerpo;
const ficha = (fichas?.items ?? fichas ?? []).find((a) => a.currentVersionId || a.currentVersion?.id);
const versionId = ficha.currentVersionId ?? ficha.currentVersion?.id;
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);

const area = await admin.post('/catalogs/areas', { code: `EJ_OPER_${marca}`, name: `Operación ejemplo ${marca}` });
if (!area.ok) falla('crear el area', area);
const otraArea = ((await admin.get('/catalogs/areas')).cuerpo ?? []).find((a) => a.active && a.id !== area.cuerpo.id);
const scope = {
  match: 'ALL',
  areaIds: [area.cuerpo.id],
  jobTitleIds: [],
  jobTitleTypeIds: [],
  regionalIds: [],
  serviceIds: [],
  employmentTypes: [],
  roadActors: [],
};

let n = 0;
const claves = {};
async function alta(nombre, areaId) {
  const r = await admin.post('/users', {
    documentNumber: `EJQ${++n}${marca}`,
    fullName: `${nombre} (ejemplo ${marca})`,
    jobTitleId: cargo.id,
    areaId,
    hiredAt: '2024-01-15',
  });
  if (!r.ok) falla(`alta de ${nombre}`, r);
  const id = r.cuerpo?.id ?? r.cuerpo?.user?.id;
  claves[id] = { documento: `EJQ${n}${marca}`, clave: r.cuerpo?.generatedPassword ?? r.cuerpo?.password };
  return id;
}

// 1. Dos personas ya en el area, y «Quiénes» por area.
const primera = await alta('Operaria uno', area.cuerpo.id);
await alta('Operario dos', area.cuerpo.id);
const regla = await admin.post(`/activities/${ficha.id}/requirements`, {
  activityId: ficha.id,
  scope,
  trigger: 'ON_JOIN',
  dueDaysAfterTrigger: 30,
});
if (!regla.ok) falla('exigirla al area', regla);

// 2. Llega alguien nuevo al area DESPUES de la regla.
const nueva = await alta('Llegó después', area.cuerpo.id);
const suyas = (await admin.get(`/assignments?targetId=${ficha.id}&userId=${nueva}&pageSize=10`)).cuerpo?.items ?? [];
console.log(`Persona nueva en el area: ${suyas.length > 0 ? 'le nacio la obligacion sola' : 'NO le nacio (revisar)'}`);

// 3. Dos jornadas para elegir.
async function jornada(fecha, nombre, cupo) {
  const c = await admin.post('/offerings', {
    activityVersionId: versionId,
    name: nombre,
    kind: 'HYBRID',
    modality: 'PRESENCIAL',
    scheduledDate: fecha,
    startTime: '08:00',
    endTime: '10:00',
    windowEnd: fecha,
    location: 'Sala de capacitación',
    executedBy: 'PROPIOS',
    capacity: cupo,
    intensityTheoryHours: 2,
    audienceScope: scope,
  });
  if (!c.ok) falla(`crear ${nombre}`, c);
  const p = await admin.post(`/offerings/${c.cuerpo.id}/publish`, { confirm: true });
  if (!p.ok) falla(`publicar ${nombre}`, p);
  return c.cuerpo;
}
const martes = await jornada('2031-07-08', 'Turno de la mañana, martes', 10);
const jueves = await jornada('2031-07-10', 'Turno de la mañana, jueves', 1);

// 4. Alguien de otra area, que no la debe.
const fuera = await alta('De otra área', otraArea.id);

// 5. Lo que ve una de ellas.
const aprendiz = crearCliente();
await aprendiz.entrar(claves[primera].documento, claves[primera].clave);
const pend = (await aprendiz.get('/me/pending')).cuerpo;
const item = (pend?.items ?? []).find((i) => i.activityId === ficha.id);
console.log(
  `Lo que ve «Operaria uno»: ${item?.stateLabel ?? '(no aparece)'} · ${(item?.jornadasParaElegir ?? []).length} jornadas para elegir`,
);

console.log('');
console.log(`Formacion:  ${ficha.name}`);
console.log(`Quiénes:    http://localhost:3200/contenido-formativo/${ficha.id}?tab=quienes`);
console.log(`Jornada 1:  ${martes.code} http://localhost:3200/convocatorias/${martes.id}`);
console.log(`Jornada 2:  ${jueves.code} (un solo cupo) http://localhost:3200/convocatorias/${jueves.id}`);
console.log(`Area:       Operación ejemplo ${marca}`);
console.log(`Para «Convocar a otra persona»: De otra área (ejemplo ${marca})`);
console.log(`Entrar como aprendiz: documento ${claves[primera].documento} · clave ${claves[primera].clave}`);
void fuera;
