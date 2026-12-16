// RECORRIDO: «A QUIEN ALCANZA» UNA REGLA DE INGRESO, en los dos sentidos (2026-12-14).
//
// Reproduce lo que encontro el cliente en dev con una induccion general: al pasar la regla a
// «desde ahora» se le quitaba el corte de «solo nuevos», y al volver a «al ingresar» el corte no
// volvia, asi que la induccion quedaba para toda la empresa diciendo «al ingresar».
//
// Usa la primera induccion general publicada, con una persona ANTIGUA (ingreso 2019) y una NUEVA
// (ingreso posterior al corte), y comprueba a quien se le exige en cada paso. Al final deja la
// regla como estaba.
import { crearCliente } from './api.mjs';

const admin = crearCliente();
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const marca = Date.now().toString().slice(-6);
let malos = 0;
const comprobar = (ok, bien, mal) => {
  console.log(`   ${ok ? 'BIEN' : 'MAL '} ${ok ? bien : mal}`);
  if (!ok) malos += 1;
};

const tipos = (await admin.get('/catalogs/activity-types')).cuerpo ?? [];
const tipo = tipos.find((t) => t.code === 'INDUCCION_GENERAL');
const lista = (await admin.get(`/activities?activityTypeId=${tipo.id}&active=true&pageSize=100`)).cuerpo;
const ficha = (lista?.items ?? lista ?? []).find((a) => a.currentVersionId || a.currentVersion?.id);
if (!ficha) {
  console.log('No hay induccion general publicada en esta base.');
  process.exit(1);
}
console.log(`Formacion: ${ficha.name}`);

const reglas = () => admin.get(`/activities/${ficha.id}/requirements`).then((r) => r.cuerpo?.items ?? r.cuerpo ?? []);
const deTodos = (lista) => lista.find((r) => !r.scope || Object.values(r.scope).every((v) => !Array.isArray(v) || v.length === 0));
const inicial = deTodos(await reglas());
if (!inicial) {
  console.log('La formacion no tiene regla de toda la empresa.');
  process.exit(1);
}

const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((c) => c.active);
const area = ((await admin.get('/catalogs/areas')).cuerpo ?? []).find((a) => a.active);
const alta = async (prefijo, nombre, hiredAt) => {
  const r = await admin.post('/users', { documentNumber: `${prefijo}${marca}`, fullName: `${nombre} ${marca}`, jobTitleId: cargo.id, areaId: area.id, hiredAt });
  return r.cuerpo?.id ?? r.cuerpo?.user?.id;
};
const hoy = new Date();
const dentroDe = (d) => new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + d)).toISOString().slice(0, 10);
const antigua = await alta('ALA', 'Antigua alcance', '2019-03-01');
const nueva = await alta('ALN', 'Nueva alcance', dentroDe(10));
const abierta = async (userId) => {
  const r = (await admin.get(`/assignments?targetId=${ficha.id}&userId=${userId}&pageSize=20`)).cuerpo?.items ?? [];
  return r.some((a) => ['PENDING', 'IN_PROGRESS', 'OVERDUE'].includes(a.status));
};
const poner = (cuerpo) =>
  admin.post(`/activities/${ficha.id}/requirements`, {
    scope: inicial.scope,
    dueDaysAfterTrigger: inicial.dueDaysAfterTrigger,
    everyMonths: null,
    fixedDate: null,
    ...cuerpo,
  });

console.log('\n1. Solo a los nuevos, plazo desde el ingreso (lo que hace la publicacion)');
let r = await poner({ trigger: 'ON_HIRE', alcance: 'NUEVOS' });
comprobar(r.ok, 'guardado', `fallo ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 200)}`);
comprobar(!(await abierta(antigua)), 'la antigua NO la debe', 'la antigua la debe');
comprobar(await abierta(nueva), 'la nueva SI la debe', 'la nueva no la debe');
let regla = deTodos(await reglas());
comprobar(regla.soloNuevos === true, 'la regla dice «solo nuevos»', 'la regla no dice solo nuevos');

console.log('\n2. A todos, plazo desde el ingreso');
r = await poner({ trigger: 'ON_HIRE', alcance: 'TODOS' });
comprobar(await abierta(antigua), 'ahora la antigua SI la debe', 'la antigua sigue sin deberla');
comprobar(await abierta(nueva), 'la nueva la sigue debiendo', 'la nueva la perdio');
regla = deTodos(await reglas());
comprobar(regla.soloNuevos === false && regla.trigger === 'ON_HIRE', 'la regla dice «a todos» y plazo desde el ingreso', `regla: soloNuevos=${regla.soloNuevos} trigger=${regla.trigger}`);

console.log('\n3. Volver a solo los nuevos (el caso que no se podia)');
r = await poner({ trigger: 'ON_HIRE', alcance: 'NUEVOS' });
comprobar((r.cuerpo?.retiradas ?? 0) >= 1, `se retiro lo pendiente a ${r.cuerpo?.retiradas} antiguas`, `retiradas=${r.cuerpo?.retiradas}`);
comprobar(!(await abierta(antigua)), 'la antigua ya NO la debe', 'la antigua la sigue debiendo');
comprobar(await abierta(nueva), 'la nueva la sigue debiendo', 'la nueva la perdio');
regla = deTodos(await reglas());
comprobar(regla.soloNuevos === true, 'la regla vuelve a decir «solo nuevos»', 'la regla no recupero el corte');
comprobar(
  regla.corte && regla.corte.slice(0, 10) <= new Date().toISOString().slice(0, 10),
  `el corte es el de cuando se empezo a exigir (${regla.corte?.slice(0, 10)}), no hoy por defecto`,
  `corte=${regla.corte}`,
);

console.log('\n4. A todos con plazo desde hoy: la antigua vuelve a deberla');
r = await poner({ trigger: 'ON_JOIN', alcance: 'TODOS' });
comprobar(await abierta(antigua), 'la antigua la debe otra vez', 'la antigua no la recupero');

console.log('\n5. Sin decir el alcance (como antes): cambiar a «desde hoy» no rompe nada');
r = await poner({ trigger: 'ON_JOIN' });
comprobar(r.ok, 'guardado sin alcance', `fallo ${r.estado}`);
comprobar(await abierta(antigua), 'la antigua la sigue debiendo', 'la antigua la perdio');

console.log('\n6. Dejarla como estaba');
r = await poner({ trigger: inicial.trigger === 'ON_HIRE' ? 'ON_HIRE' : 'ON_JOIN', alcance: inicial.soloNuevos ? 'NUEVOS' : 'TODOS' });
regla = deTodos(await reglas());
comprobar(regla.soloNuevos === inicial.soloNuevos && regla.trigger === inicial.trigger, 'la regla quedo como al principio', `quedo soloNuevos=${regla.soloNuevos} trigger=${regla.trigger}`);

console.log(`\n${malos === 0 ? 'TODO BIEN' : `${malos} MAL`}`);
process.exit(malos === 0 ? 0 : 1);
