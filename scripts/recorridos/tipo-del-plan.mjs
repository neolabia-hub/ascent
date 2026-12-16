/**
 * «CUENTA PARA EL PLAN ANUAL» SOLO EN UN TIPO SIN HISTORIA (2026-12-16, Decision #200).
 *
 *   1. Un tipo nuevo puede pasar a contar para el plan y volver.
 *   2. El listado dice si el tipo tiene historia (la pantalla lo necesita).
 *   3. Con una formacion que NO obligo a nadie, se sigue pudiendo cambiar.
 *   4. En cuanto se le exige a alguien, cambiarlo se rechaza (409 PLAN_TIPO_EN_USO) y no cambia.
 *   5. Con historia, cambiar OTRA cosa del tipo sigue funcionando.
 * Al final el tipo de prueba queda desactivado: no se ofrece al crear formaciones.
 */
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const marca = Date.now().toString().slice(-6);
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const config = { requiresAssessment: false, requiresSurvey: false, issuesCertificate: false, defaultOfferingKind: 'EVENT', defaultAssignmentMode: 'MANUAL' };
const leer = async (id) => {
  const tipo = ((await admin.get('/catalogs/activity-types')).cuerpo ?? []).find((t) => t.id === id);
  const historia = (await admin.get('/catalogs/activity-types/con-historia')).cuerpo ?? [];
  return tipo ? { ...tipo, conHistoria: historia.includes(id) } : tipo;
};
const cambiar = (id, plan, extra = {}) => admin.patch(`/catalogs/activity-types/${id}`, { config: { ...config, ...extra, participatesInPlan: plan } });

paso(1, 'TIPO NUEVO: se puede decidir');
const tipo = await admin.post('/catalogs/activity-types', { code: `PLN_${marca}`, name: `Plan PESV prueba ${marca}`, config });
comprobar(tipo.ok, 'tipo creado', `${tipo.estado} ${JSON.stringify(tipo.cuerpo).slice(0, 200)}`);
const id = tipo.cuerpo?.id;
comprobar((await cambiar(id, true)).ok, 'pasa a contar para el plan', 'no paso');
comprobar((await leer(id))?.config?.participatesInPlan === true, 'y queda guardado', 'no quedo guardado');
comprobar((await cambiar(id, false)).ok, 'y puede volver atras', 'no volvio');

paso(2, 'EL LISTADO dice si tiene historia');
comprobar((await leer(id))?.conHistoria === false, 'sin formaciones: sin historia', JSON.stringify((await leer(id))?.conHistoria));

paso(3, 'CON UNA FORMACION QUE NO OBLIGO A NADIE: se puede');
await cambiar(id, true);
const procesos = (await admin.get('/catalogs/processes')).cuerpo ?? [];
const ficha = await admin.post('/activities', {
  code: `PLN_${marca}`, name: `Formacion plan ${marca}`, activityTypeId: id, processId: (procesos.find((p) => p.active) ?? procesos[0]).id, modality: 'PRESENCIAL',
});
comprobar(ficha.ok, 'formacion creada con el tipo', `${ficha.estado}`);
comprobar((await leer(id))?.conHistoria === false, 'una formacion que no obligo a nadie no le da historia', 'ya figura con historia');
const libre = await cambiar(id, false);
comprobar(libre.ok, 'y se puede cambiar todavia', `${libre.estado} ${libre.cuerpo?.code ?? ''}`);
await cambiar(id, true);

paso(4, 'EN CUANTO SE LE EXIGE A ALGUIEN: ya no se cambia');
const areas = ((await admin.get('/catalogs/areas')).cuerpo ?? []).filter((a) => a.active);
const exigida = await admin.post(`/activities/${ficha.cuerpo?.id}/requirements`, { scope: { match: 'ALL', areaIds: [areas[0].id] }, trigger: 'ON_JOIN', dueDaysAfterTrigger: 30 });
comprobar(exigida.ok, 'se le exige a un area', `${exigida.estado} ${JSON.stringify(exigida.cuerpo).slice(0, 200)}`);
comprobar((await leer(id))?.conHistoria === true, 'el listado ya dice que tiene historia', 'no lo dice');
const quitar = await cambiar(id, false);
comprobar(quitar.estado === 409 && quitar.cuerpo?.code === 'PLAN_TIPO_EN_USO', 'dejar de contar para el plan se rechaza (409)', `${quitar.estado} ${quitar.cuerpo?.code}`);
comprobar((await leer(id))?.config?.participatesInPlan === true, 'y el dato no cambio', 'cambio igual');

paso(5, 'CON HISTORIA, lo demas del tipo se sigue cambiando');
comprobar((await cambiar(id, true, { issuesCertificate: true })).ok, 'encender la constancia funciona', 'no funciono');
comprobar((await admin.patch(`/catalogs/activity-types/${id}`, { name: `Plan PESV prueba ${marca} (renombrado)` })).ok, 'renombrarlo funciona', 'no funciono');

await admin.patch(`/catalogs/activity-types/${id}`, { active: false });
resumen();
