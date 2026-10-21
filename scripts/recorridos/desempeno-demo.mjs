// DEMOSTRACION DE DESEMPEÑO PARA VERLO CON LOS OJOS (2026-10-15). NO es una prueba: DEJA los datos.
//
// Arma, en la base de desarrollo, una campaña DE PRUEBA alrededor del administrador para que pueda
// ver el modulo desde los tres papeles sin cambiar de cuenta:
//
//   - como QUIEN SE AUTOEVALUA: tiene su autoevaluacion por responder;
//   - como JEFE: tiene que calificar a dos colaboradores de demostracion;
//   - como PERSONA EVALUADA: un jefe de demostracion ya le entrego su evaluacion, y la puede FIRMAR.
//
// Uno de los colaboradores ya se autoevaluo y recibio la evaluacion de un par, asi que los resultados
// tienen algo que ensenar desde el primer momento (brecha, anonimato, nota final).
//
// Se puede correr las veces que se quiera: borra la demostracion anterior y la vuelve a armar.
//
//   node scripts/recorridos/desempeno-demo.mjs      (con el stack arriba: .\scripts\mirar.ps1)
import { crearCliente } from './api.mjs';

const CAMPANA = 'Demostración de desempeño';
const MODELO = 'Modelo de demostración';
const admin = crearCliente();
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const yo = (await admin.get('/auth/me')).cuerpo;
const borrar = (ruta) => admin.pedir(ruta, { method: 'DELETE' });
const exigir = (r, que) => {
  if (!r.ok) throw new Error(`${que}: ${r.estado} ${JSON.stringify(r.cuerpo).slice(0, 300)}`);
  return r.cuerpo;
};

// ── 1. La gente de demostracion, con clave conocida en esta corrida ──
const personas = exigir(await admin.get('/desempeno/personas'), 'personas');
const base = personas.find((persona) => persona.id !== yo.id && persona.jobTitle && persona.area);
const demo = [
  { documento: '900000101', nombre: 'Jefe de demostración' },
  { documento: '900000102', nombre: 'Colaborador de demostración A' },
  { documento: '900000103', nombre: 'Colaborador de demostración B' },
];
for (const persona of demo) {
  const existente = personas.find((otra) => otra.documentNumber === persona.documento);
  if (existente) {
    persona.id = existente.id;
    const reset = exigir(await admin.post(`/users/${existente.id}/reset-password`, {}), `clave de ${persona.nombre}`);
    persona.clave = reset.generatedPassword ?? reset.password;
  } else {
    const alta = exigir(
      await admin.post('/users', {
        documentNumber: persona.documento,
        fullName: persona.nombre,
        email: `${persona.documento}@demostracion.test`,
        jobTitleId: base.jobTitle.id,
        areaId: base.area.id,
      }),
      `alta de ${persona.nombre}`,
    );
    persona.id = alta.id ?? alta.user?.id;
    persona.clave = alta.generatedPassword ?? alta.password;
  }
}
const [jefe, colaboradorA, colaboradorB] = demo;

// ── 2. Lo de la demostracion anterior, fuera ──
for (const ciclo of exigir(await admin.get('/desempeno/ciclos'), 'ciclos')) {
  if (ciclo.name === CAMPANA && ciclo.isTest) exigir(await borrar(`/desempeno/ciclos/${ciclo.id}`), 'borrar la campaña anterior');
}
for (const modelo of exigir(await admin.get('/desempeno/formularios'), 'modelos')) {
  if (modelo.name === MODELO) await borrar(`/desempeno/formularios/${modelo.id}`);
}

// ── 3. Las competencias, de la biblioteca de la plataforma ──
const codigos = {
  valores: ['COMPROMISO', 'RESPETO', 'INTEGRIDAD'],
  laborales: ['TRABAJO_EQUIPO', 'COMUNICACION', 'SOLUCION_PROBLEMAS'],
  recursos: ['ORIENT_RESULTADOS', 'GESTION_TIEMPO', 'CUIDADO_RECURSOS'],
  objetivos: ['OBJ_CUMPLIMIENTO', 'OBJ_RENDIMIENTO'],
};
const traidas = exigir(await admin.post('/desempeno/competencias/importar', { codes: Object.values(codigos).flat() }), 'biblioteca');
const id = (codigo) => traidas.find((competencia) => competencia.code === codigo).id;
const items = (lista) => lista.map((codigo) => ({ competencyId: id(codigo) }));
const grados = [
  { label: 'Insuficiente', value: 0 },
  { label: 'Regular', value: 40 },
  { label: 'Bueno', value: 70 },
  { label: 'Excelente', value: 100 },
];

// ── 4. El modelo: general (sin niveles), los cuatro grupos acordados ──
const modelo = exigir(
  await admin.post('/desempeno/formularios', {
    name: MODELO,
    description: 'Creado por scripts/recorridos/desempeno-demo.mjs',
    instructions: 'Completa la evaluación leyendo con cuidado cada competencia, y usa los comentarios para justificar tus respuestas.',
    groups: [
      { name: 'Valores organizacionales', description: 'Valores comunes para todas las personas que forman parte de la organización.', weight: 30, grades: grados, commentMode: 'OPTIONAL', perspectives: ['SELF', 'MANAGER', 'PEER'], items: items(codigos.valores) },
      { name: 'Competencias laborales', description: 'Competencias que impactan en el día a día del trabajo.', weight: 30, grades: grados, commentMode: 'OPTIONAL', perspectives: ['SELF', 'MANAGER', 'PEER'], items: items(codigos.laborales) },
      { name: 'Uso eficiente de los recursos', description: 'Cómo administra el tiempo, los equipos y los materiales a su cargo.', weight: 20, grades: grados, commentMode: 'OPTIONAL', perspectives: ['SELF', 'MANAGER'], items: items(codigos.recursos) },
      { name: 'Objetivos', description: 'Lo que se espera que logre quien ocupa un cargo de esta línea en el periodo.', weight: 20, grades: [...grados, { label: 'No aplica', value: null }], commentMode: 'REQUIRED', perspectives: ['MANAGER'], items: items(codigos.objetivos) },
    ],
  }),
  'modelo',
);

// ── 5. La campaña de prueba ──
const hoy = new Date();
const ciclo = exigir(
  await admin.post('/desempeno/ciclos', {
    name: CAMPANA,
    formIds: [modelo.id],
    startsAt: hoy.toISOString(),
    endsAt: new Date(hoy.getTime() + 30 * 864e5).toISOString(),
    perspectiveWeights: { MANAGER: 70, SELF: 30, PEER: 0 },
    isTest: true,
    // La demo lleva un solo par: con el minimo de serie (3) no se veria por separado.
    anonymityMin: 1,
  }),
  'campaña',
);
exigir(await admin.post(`/desempeno/ciclos/${ciclo.id}/abrir`), 'abrir');
const asignar = async (subjectUserId, evaluatorUserId, reviewerRole) =>
  exigir(await admin.post(`/desempeno/ciclos/${ciclo.id}/asignar`, { subjectUserId, evaluatorUserId, reviewerRole }), `asignar ${reviewerRole}`);

await asignar(yo.id, yo.id, 'SELF');
await asignar(colaboradorA.id, yo.id, 'MANAGER');
await asignar(colaboradorB.id, yo.id, 'MANAGER');
const aMi = await asignar(yo.id, jefe.id, 'MANAGER');
const autoA = await asignar(colaboradorA.id, colaboradorA.id, 'SELF');
const parDeA = await asignar(colaboradorA.id, jefe.id, 'PEER');

// ── 6. Lo que ya respondieron los de demostracion ──
const responder = (codigo, grado, comentario) => ({ competencyId: id(codigo), value: null, gradeIndex: grado, comment: comentario ?? null });
const comoJefe = crearCliente();
await comoJefe.entrar(jefe.documento, jefe.clave);
exigir(
  await comoJefe.post(`/desempeno/${aMi.id}/entregar`, {
    answers: [
      responder('COMPROMISO', 3, 'Siempre disponible cuando el equipo lo necesita.'),
      responder('RESPETO', 3),
      responder('INTEGRIDAD', 2),
      responder('TRABAJO_EQUIPO', 2),
      responder('COMUNICACION', 1, 'Los cambios de prioridad llegan tarde al equipo.'),
      responder('SOLUCION_PROBLEMAS', 2),
      responder('ORIENT_RESULTADOS', 2),
      responder('GESTION_TIEMPO', 1, 'Varias entregas del trimestre salieron fuera de plazo.'),
      responder('CUIDADO_RECURSOS', 3),
      responder('OBJ_CUMPLIMIENTO', 2, 'Cumplió el plan de capacitación al 92 %.'),
      responder('OBJ_RENDIMIENTO', 4, 'No aplica en este periodo.'),
    ],
    comment: 'Buen año. Para el próximo: comunicar antes los cambios y cuidar los plazos.',
  }),
  'el jefe de demostracion califica al administrador',
);
exigir(
  await comoJefe.post(`/desempeno/${parDeA.id}/entregar`, {
    answers: [
      responder('COMPROMISO', 2),
      responder('RESPETO', 3),
      responder('INTEGRIDAD', 3),
      responder('TRABAJO_EQUIPO', 1, 'Le cuesta pedir ayuda.'),
      responder('COMUNICACION', 2),
      responder('SOLUCION_PROBLEMAS', 2),
    ],
  }),
  'el par califica al colaborador A',
);
const comoA = crearCliente();
await comoA.entrar(colaboradorA.documento, colaboradorA.clave);
exigir(
  await comoA.post(`/desempeno/${autoA.id}/entregar`, {
    answers: [
      responder('COMPROMISO', 3),
      responder('RESPETO', 3),
      responder('INTEGRIDAD', 3),
      responder('TRABAJO_EQUIPO', 3),
      responder('COMUNICACION', 3),
      responder('SOLUCION_PROBLEMAS', 3),
      responder('ORIENT_RESULTADOS', 3),
      responder('GESTION_TIEMPO', 2),
      responder('CUIDADO_RECURSOS', 3),
    ],
  }),
  'el colaborador A se autoevalua',
);

console.log(`
Demostración lista: «${CAMPANA}» (campaña de PRUEBA, se puede eliminar entera).

Con TU usuario (${yo.fullName ?? 'administrador'}):
  - Administración > Desempeño > Campañas: la campaña con su botón «Ver resultados».
  - Cambia a tu espacio de aprendiz > Desempeño:
      arriba, «Lo tuyo»: la evaluación que te hizo el jefe de demostración, para leer y FIRMAR;
      abajo, tus pendientes: tu autoevaluación y los dos colaboradores que calificas como jefe.

Cuentas de demostración (la primera vez piden cambiar la clave y aceptar las políticas):
${demo.map((persona) => `  ${persona.nombre.padEnd(32)} documento ${persona.documento}   clave ${persona.clave}`).join('\n')}
`);
