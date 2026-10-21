// RECORRIDO DE PUNTA A PUNTA: EL 360° COMPLETO (2026-10-20).
//
// Lo que se acordo: que cada empresa elija como lo usa, sin decisiones fijas. Se comprueba por HTTP
// contra el stack de mirar:
//
//   - la campaña guarda colaboradores (270°), clientes internos (360°) y el minimo de anonimato;
//   - la revision previa cuenta los colaboradores y avisa del modelo que no tiene grupo para ellos;
//   - CLIENTES POR NOMINACION: la persona propone, su jefe aprueba o rechaza; lo propuesto no le
//     aparece a nadie hasta que se aprueba, y no se puede pasar del maximo;
//   - EL ANONIMATO: con menos respuestas que el minimo, la persona no ve esa perspectiva por separado,
//     pero su nota final la incluye igual; al llegar al minimo, la ve.
//
//   node scripts/recorridos/desempeno-360.mjs      (con el stack arriba: .\scripts\mirar.ps1)
import { crearCliente, paso, ok, mal, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const SUFIJO = `T${Date.now().toString().slice(-6)}`;
const creado = { formId: null, cicloId: null, personas: [] };
const borrar = (ruta) => admin.pedir(ruta, { method: 'DELETE' });

await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const yo = (await admin.get('/auth/me')).cuerpo;

const darDeAlta = async (nombre, digito, base) => {
  const documento = `7${SUFIJO.slice(1)}${digito}`;
  const alta = await admin.post('/users', {
    documentNumber: documento,
    fullName: `${nombre} ${SUFIJO}`,
    email: `${documento}@recorrido.test`,
    jobTitleId: base.jobTitle.id,
    areaId: base.area.id,
  });
  comprobar(alta.ok, `alta de «${nombre}»`, `${alta.estado} ${JSON.stringify(alta.cuerpo).slice(0, 200)}`);
  const id = alta.cuerpo?.id ?? alta.cuerpo?.user?.id ?? null;
  creado.personas.push(id);
  const cliente = crearCliente();
  await cliente.entrar(documento, alta.cuerpo?.generatedPassword ?? alta.cuerpo?.password);
  return { id, cliente };
};

try {
  // ─────────────────────────────────────────────────────────────────────────────
  paso(1, 'TRES PERSONAS: la evaluada y dos clientes internos que la atienden');
  const personas = (await admin.get('/desempeno/personas')).cuerpo ?? [];
  const base = personas.find((persona) => persona.id !== yo.id && persona.jobTitle && persona.area);
  const evaluada = await darDeAlta('Persona evaluada', 1, base);
  const clienteUno = await darDeAlta('Cliente interno uno', 2, base);
  const clienteDos = await darDeAlta('Cliente interno dos', 3, base);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(2, 'UN MODELO GENERAL con un grupo para jefe, colaboradores y clientes');
  const traidas = await admin.post('/desempeno/competencias/importar', { codes: ['COMPROMISO', 'RESPETO'] });
  const porCodigo = Object.fromEntries((traidas.cuerpo ?? []).map((competencia) => [competencia.code, competencia.id]));
  const grados = [
    { label: 'Insuficiente', value: 0 },
    { label: 'Regular', value: 40 },
    { label: 'Bueno', value: 70 },
    { label: 'Excelente', value: 100 },
  ];
  const modelo = await admin.post('/desempeno/formularios', {
    name: `Modelo 360 ${SUFIJO}`,
    groups: [
      {
        name: 'Servicio',
        grades: grados,
        commentMode: 'OFF',
        perspectives: ['SELF', 'MANAGER', 'DIRECT_REPORT', 'CLIENT'],
        items: [{ competencyId: porCodigo.COMPROMISO }, { competencyId: porCodigo.RESPETO }],
      },
    ],
  });
  comprobar(modelo.ok, 'se guarda el modelo', `${modelo.estado} ${JSON.stringify(modelo.cuerpo).slice(0, 200)}`);
  creado.formId = modelo.cuerpo?.id ?? null;

  // ─────────────────────────────────────────────────────────────────────────────
  paso(3, 'LA CAMPAÑA 360°: todos los colaboradores, clientes propuestos (1 a 2) y anonimato desde 2');
  const malRango = await admin.post('/desempeno/ciclos', {
    name: `Mal ${SUFIJO}`,
    formIds: [creado.formId],
    startsAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + 7 * 864e5).toISOString(),
    clientMode: 'NOMINATION',
    clientMin: 4,
    clientMax: 2,
    isTest: true,
  });
  comprobar(malRango.estado === 400 || malRango.estado === 422, `un maximo menor que el minimo se rechaza (${malRango.estado})`, `se acepto (${malRango.estado})`);

  const ciclo = await admin.post('/desempeno/ciclos', {
    name: `360 ${SUFIJO}`,
    formIds: [creado.formId],
    startsAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + 7 * 864e5).toISOString(),
    perspectiveWeights: { MANAGER: 50, SELF: 20, DIRECT_REPORT: 15, CLIENT: 15 },
    directReportCount: 100,
    clientMode: 'NOMINATION',
    clientMin: 1,
    clientMax: 2,
    anonymityMin: 2,
    isTest: true,
  });
  comprobar(
    ciclo.ok && ciclo.cuerpo?.directReportCount === 100 && ciclo.cuerpo?.clientMode === 'NOMINATION' && ciclo.cuerpo?.anonymityMin === 2,
    'se crea y guarda las opciones del 360',
    `${ciclo.estado} ${JSON.stringify(ciclo.cuerpo).slice(0, 300)}`,
  );
  creado.cicloId = ciclo.cuerpo?.id ?? null;

  const previa = await admin.get(`/desempeno/ciclos/${creado.cicloId}/vista-previa`);
  comprobar(
    previa.ok && typeof previa.cuerpo?.colaboradores?.evaluaciones === 'number' && previa.cuerpo.colaboradores.modelosSinGrupoDeColaborador.length === 0,
    `la revision previa cuenta ${previa.cuerpo?.colaboradores?.evaluaciones} evaluaciones de colaboradores y el modelo si tiene grupo para ellos`,
    JSON.stringify(previa.cuerpo?.colaboradores),
  );

  const abierta = await admin.post(`/desempeno/ciclos/${creado.cicloId}/abrir`);
  comprobar(abierta.ok, 'abre (de prueba: sin generar nada)', `${abierta.estado}`);
  const jefe = await admin.post(`/desempeno/ciclos/${creado.cicloId}/asignar`, { subjectUserId: evaluada.id, evaluatorUserId: yo.id, reviewerRole: 'MANAGER' });
  comprobar(jefe.ok, 'quien administra queda como su jefe en la campaña', `${jefe.estado}`);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(4, 'LA PERSONA PROPONE a quienes atiende');
  const pendiente = (await evaluada.cliente.get('/desempeno/nominaciones/mias')).cuerpo ?? [];
  const esta = pendiente.find((fila) => fila.ciclo.id === creado.cicloId);
  comprobar(esta && esta.propuestas.length === 0 && esta.ciclo.clientMax === 2, 'le aparece la campaña para proponer, de 1 a 2', JSON.stringify(pendiente).slice(0, 200));
  const lista = (await evaluada.cliente.get('/desempeno/nominaciones/personas')).cuerpo ?? [];
  comprobar(
    lista.some((persona) => persona.id === clienteUno.id) && !lista.some((persona) => persona.id === evaluada.id) && lista.every((persona) => !persona.documentNumber),
    'puede buscar entre la gente de la empresa (sin ella misma y sin documentos)',
    `lista de ${lista.length}`,
  );
  const sinCampana = await clienteDos.cliente.get('/desempeno/nominaciones/personas');
  comprobar(sinCampana.estado === 403, 'quien no tiene nada que proponer no puede listar a la gente (403)', `${sinCampana.estado}`);

  const propuso = await evaluada.cliente.post(`/desempeno/ciclos/${creado.cicloId}/nominar`, { evaluatorUserIds: [clienteUno.id, clienteDos.id] });
  comprobar(propuso.ok, 'propone a dos clientes internos', `${propuso.estado} ${JSON.stringify(propuso.cuerpo).slice(0, 200)}`);
  const demasiados = await evaluada.cliente.post(`/desempeno/ciclos/${creado.cicloId}/nominar`, { evaluatorUserIds: [yo.id] });
  comprobar(demasiados.estado === 409 && demasiados.cuerpo?.code === 'TOO_MANY_CLIENTS', 'un tercero pasa del maximo y se rechaza (409)', `${demasiados.estado}`);

  const antesDeAprobar = ((await clienteUno.cliente.get('/desempeno/mis-evaluaciones')).cuerpo ?? []).filter((fila) => fila.cycleId === creado.cicloId);
  comprobar(antesDeAprobar.length === 0, 'lo propuesto NO le aparece al cliente hasta que el jefe lo apruebe', `le aparecen ${antesDeAprobar.length}`);
  const consolidadoAntes = (await admin.get(`/desempeno/ciclos/${creado.cicloId}/consolidado`)).cuerpo;
  comprobar(consolidadoAntes?.total === 1, `ni cuenta en la campaña (total ${consolidadoAntes?.total}: solo la del jefe)`, `total ${consolidadoAntes?.total}`);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(5, 'EL JEFE APRUEBA UNO Y RECHAZA OTRO');
  const porAprobar = ((await admin.get('/desempeno/nominaciones/por-aprobar')).cuerpo ?? []).filter((fila) => fila.cycleId === creado.cicloId);
  comprobar(porAprobar.length === 2, 'el jefe ve las dos propuestas', `ve ${porAprobar.length}`);
  const deUno = porAprobar.find((fila) => fila.cliente?.startsWith('Cliente interno uno'));
  const deDos = porAprobar.find((fila) => fila.cliente?.startsWith('Cliente interno dos'));
  const ajena = await evaluada.cliente.post(`/desempeno/nominaciones/${deUno?.id}/aprobar`);
  comprobar(ajena.estado === 403, 'la propia persona no puede aprobarse sus clientes (403)', `${ajena.estado}`);
  const aprobada = await admin.post(`/desempeno/nominaciones/${deUno?.id}/aprobar`);
  comprobar(aprobada.ok, 'aprueba al cliente uno', `${aprobada.estado}`);
  const rechazada = await admin.post(`/desempeno/nominaciones/${deDos?.id}/rechazar`);
  comprobar(rechazada.ok, 'rechaza al cliente dos', `${rechazada.estado}`);
  const despues = ((await evaluada.cliente.get('/desempeno/nominaciones/mias')).cuerpo ?? []).find((fila) => fila.ciclo.id === creado.cicloId);
  comprobar(
    despues?.propuestas.length === 1 && despues.propuestas[0].aprobada === true,
    'la persona ve uno aprobado y el rechazado ya no esta (puede proponer otro)',
    JSON.stringify(despues?.propuestas),
  );

  // ─────────────────────────────────────────────────────────────────────────────
  paso(6, 'EL CLIENTE CALIFICA; con una sola respuesta y minimo 2, la persona no la ve aparte');
  const suyas = ((await clienteUno.cliente.get('/desempeno/mis-evaluaciones')).cuerpo ?? []).filter((fila) => fila.cycleId === creado.cicloId);
  comprobar(suyas.length === 1 && suyas[0].reviewerRole === 'CLIENT', 'ahora si le aparece, como cliente interno', `le aparecen ${suyas.length}`);
  const delCliente = await clienteUno.cliente.post(`/desempeno/${suyas[0]?.id}/entregar`, {
    answers: [
      { competencyId: porCodigo.COMPROMISO, value: null, gradeIndex: 3 },
      { competencyId: porCodigo.RESPETO, value: null, gradeIndex: 3 },
    ],
  });
  comprobar(delCliente.ok && Number(delCliente.cuerpo?.score) === 100, `entrega: ${delCliente.cuerpo?.score}`, `${delCliente.estado} ${JSON.stringify(delCliente.cuerpo).slice(0, 300)}`);
  const delJefe = await admin.post(`/desempeno/${jefe.cuerpo?.id}/entregar`, {
    answers: [
      { competencyId: porCodigo.COMPROMISO, value: null, gradeIndex: 1 },
      { competencyId: porCodigo.RESPETO, value: null, gradeIndex: 1 },
    ],
  });
  comprobar(delJefe.ok && Number(delJefe.cuerpo?.score) === 40, `el jefe entrega: ${delJefe.cuerpo?.score}`, `${delJefe.estado}`);

  const loSuyo = ((await evaluada.cliente.get('/desempeno/sobre-mi')).cuerpo ?? []).filter((fila) => fila.cycleId === creado.cicloId);
  comprobar(!loSuyo.some((fila) => fila.reviewerRole === 'CLIENT'), 'no ve la del cliente: una sola diria quien fue', `ve ${loSuyo.map((fila) => fila.reviewerRole).join(',')}`);
  const notaJefe = loSuyo.find((fila) => fila.reviewerRole === 'MANAGER');
  // Jefe 40 (peso 50) y cliente 100 (peso 15), sin auto ni colaboradores: (40*50 + 100*15) / 65 = 53.8
  comprobar(notaJefe?.notaFinal === 53.8, `pero su nota final la incluye: ${notaJefe?.notaFinal} (esperado 53.8)`, JSON.stringify(notaJefe?.notaFinal));

  // «Tu evaluación» (2026-10-21): el jefe con nombre, los clientes solo contados.
  const quien = ((await evaluada.cliente.get('/desempeno/quien-me-evalua')).cuerpo ?? []).find((fila) => fila.ciclo.id === creado.cicloId);
  const deClientesCuenta = quien?.anonimas?.find((fila) => fila.rol === 'CLIENT');
  comprobar(
    quien?.jefes?.[0]?.nombre === yo.fullName && quien.jefes[0].entregada === true && deClientesCuenta?.asignadas === 1 && deClientesCuenta.respondidas === 1 && quien.ciclo.anonymityMin === 2,
    'quien-me-evalua: el jefe con su nombre y entregada; clientes 1 de 1, sin nombres; minimo 2',
    JSON.stringify(quien).slice(0, 300),
  );
  comprobar(!JSON.stringify(quien).includes('Cliente interno uno'), 'quien-me-evalua no dice quien es el cliente', 'aparece el nombre del cliente');

  // Resultados por area (2026-10-21): un area que no es la suya deja la campaña sin nadie.
  const entera = (await admin.get(`/desempeno/ciclos/${creado.cicloId}/consolidado`)).cuerpo;
  const otra = (await admin.get('/catalogs/areas')).cuerpo?.find((area) => !entera?.areas?.some((suya) => suya.id === area.id));
  comprobar(entera?.areas?.length >= 1, `el consolidado trae las areas de la campaña (${entera?.areas?.length})`, JSON.stringify(entera?.areas));
  if (otra) {
    const recortada = (await admin.get(`/desempeno/ciclos/${creado.cicloId}/consolidado?area=${otra.id}`)).cuerpo;
    comprobar(recortada?.total === 0 && recortada.personas.length === 0 && recortada.areaId === otra.id, 'filtrado por un area ajena: 0 evaluaciones', `total ${recortada?.total}`);
  }
  const suya = entera?.areas?.[0];
  const conSuya = (await admin.get(`/desempeno/ciclos/${creado.cicloId}/consolidado?area=${suya?.id}`)).cuerpo;
  comprobar(conSuya?.total === entera?.total, `filtrado por su area: las mismas ${entera?.total}`, `total ${conSuya?.total}`);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(7, 'CON DOS RESPUESTAS DE CLIENTE, YA LA VE (anonimas)');
  const segunda = await admin.post(`/desempeno/ciclos/${creado.cicloId}/asignar`, { subjectUserId: evaluada.id, evaluatorUserId: yo.id, reviewerRole: 'CLIENT' });
  comprobar(segunda.ok, 'se asigna a mano una segunda de cliente', `${segunda.estado}`);
  await admin.post(`/desempeno/${segunda.cuerpo?.id}/entregar`, {
    answers: [
      { competencyId: porCodigo.COMPROMISO, value: null, gradeIndex: 2 },
      { competencyId: porCodigo.RESPETO, value: null, gradeIndex: 2 },
    ],
  });
  const ahora = ((await evaluada.cliente.get('/desempeno/sobre-mi')).cuerpo ?? []).filter((fila) => fila.cycleId === creado.cicloId);
  const deClientes = ahora.filter((fila) => fila.reviewerRole === 'CLIENT');
  comprobar(deClientes.length === 2 && deClientes.every((fila) => fila.evaluatorName === null), 've las dos de clientes, sin nombre', `ve ${deClientes.length}`);

  const perfil = (await evaluada.cliente.get('/desempeno/mis-competencias')).cuerpo;
  const compromiso = perfil?.competencias?.find((competencia) => competencia.competencyId === porCodigo.COMPROMISO);
  const enEsta = compromiso?.historia?.find((fila) => fila.cycleId === creado.cicloId);
  comprobar(enEsta?.porPerspectiva?.CLIENT === 85, `en su perfil, clientes ${enEsta?.porPerspectiva?.CLIENT} (promedio de 100 y 70)`, JSON.stringify(enEsta));
} catch (error) {
  mal(`el recorrido se corto: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  if (creado.cicloId) await borrar(`/desempeno/ciclos/${creado.cicloId}`);
  if (creado.formId) await borrar(`/desempeno/formularios/${creado.formId}`);
  for (const id of creado.personas) if (id) await admin.patch(`/users/${id}`, { active: false });
  ok('limpieza hecha');
}

resumen();
