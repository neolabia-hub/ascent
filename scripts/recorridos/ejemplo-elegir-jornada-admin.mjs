// EJEMPLO (2026-12-14): «Que cada persona elija esta jornada» visto con el usuario ADMIN en modo
// aprendiz. Le exige la formacion del ejemplo al admin y publica dos fechas sin acotar (atienden a
// todos los que la deben), una con un solo cupo. No borra nada: es para mirarlo.
import { crearCliente } from './api.mjs';

const admin = crearCliente();
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const falla = (que, r) => { console.error(`FALLO ${que}: ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 300)}`); process.exit(1); };

const yo = (await admin.get('/auth/me')).cuerpo;
const miId = yo?.id ?? yo?.user?.id;
const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const extra = tipos.find((t) => t.code === 'EXTRA');
const fichas = (await admin.get(`/activities?activityTypeId=${extra.id}&active=true&pageSize=100`)).cuerpo;
const ficha = (fichas?.items ?? fichas ?? []).find((a) => a.currentVersionId || a.currentVersion?.id);
const versionId = ficha.currentVersionId ?? ficha.currentVersion?.id;

const exigir = await admin.post('/assignments', {
  targetType: 'ACTIVITY', targetId: ficha.id, userIds: [miId],
  jobTitleIds: [], areaIds: [], regionalIds: [], serviceIds: [], dueAt: '2031-08-31',
});
if (!exigir.ok) falla('exigirsela al admin', exigir);

const creadas = [];
for (const [fecha, nombre, cupo] of [['2031-08-05', 'Elige tu fecha: martes 5', 10], ['2031-08-12', 'Elige tu fecha: martes 12', 1]]) {
  const c = await admin.post('/offerings', {
    activityVersionId: versionId, name: nombre, kind: 'HYBRID', modality: 'PRESENCIAL',
    scheduledDate: fecha, startTime: '08:00', endTime: '10:00', windowEnd: fecha,
    location: 'Sala principal', executedBy: 'PROPIOS', capacity: cupo, intensityTheoryHours: 2,
  });
  if (!c.ok) falla(`crear ${nombre}`, c);
  const p = await admin.post(`/offerings/${c.cuerpo.id}/publish`, { confirm: true });
  if (!p.ok) falla(`publicar ${nombre}`, p);
  creadas.push(c.cuerpo);
}
const pend = (await admin.get('/me/pending')).cuerpo;
const item = (pend?.items ?? []).find((i) => i.activityId === ficha.id);
console.log(`Formacion: ${ficha.name}`);
console.log(`Lo que ve el admin como aprendiz: ${item?.stateLabel ?? '(no aparece)'} · ${(item?.jornadasParaElegir ?? []).length} fechas para elegir`);
for (const c of creadas) console.log(`${c.code}: http://localhost:3200/convocatorias/${c.id}`);
console.log(`Seguimiento de la formacion: http://localhost:3200/reportes`);
