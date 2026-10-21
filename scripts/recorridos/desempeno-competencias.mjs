// RECORRIDO DE PUNTA A PUNTA: DESEMPEÑO POR COMPETENCIAS (2026-10-15).
//
// Lo que se acordo con la coordinacion de formacion, comprobado por HTTP contra el stack de mirar:
//
//   - un NIVEL de cargo decide que modelo responde cada quien (no 200 formularios, uno por linea);
//   - el modelo se arma por GRUPOS con escala de grados (Insuficiente 0 ... Excelente 100) y «No aplica»;
//   - cada grupo dice QUIEN lo califica (los objetivos, solo el jefe);
//   - la biblioteca de la plataforma se copia a la propia;
//   - una campaña de PRUEBA abre vacia y se le asignan evaluaciones a mano, incluido un par (360);
//   - la nota sale de los grupos y la nota final de las perspectivas, con los pesos de la campaña;
//   - la prueba no entra en el historico y se borra entera.
//
//   node scripts/recorridos/desempeno-competencias.mjs      (con el stack arriba: .\scripts\mirar.ps1)
import { crearCliente, paso, ok, mal, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
const SUFIJO = `C${Date.now().toString().slice(-6)}`;
const creado = { nivelId: null, cargo: null, nivelAnterior: null, formId: null, cicloId: null };
const borrar = (ruta) => admin.pedir(ruta, { method: 'DELETE' });

await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const yo = (await admin.get('/auth/me')).cuerpo;

try {
  // ─────────────────────────────────────────────────────────────────────────────
  paso(1, 'UN NIVEL DE CARGO, y un cargo que lo lleva');
  const nivel = await admin.post('/catalogs/job-levels', {
    code: `NIV_${SUFIJO}`,
    name: `Auxiliares ${SUFIJO}`,
    active: true,
    displayOrder: 0,
  });
  comprobar(nivel.ok, 'se crea el nivel «Auxiliares»', `no se creo: ${nivel.estado} ${JSON.stringify(nivel.cuerpo).slice(0, 200)}`);
  creado.nivelId = nivel.cuerpo?.id ?? null;

  const personas = (await admin.get('/desempeno/personas')).cuerpo ?? [];
  comprobar(personas.length > 2, `la lista para elegir trae ${personas.length} personas`, 'no hay personas para elegir');
  const evaluada = personas.find((persona) => persona.id !== yo.id && persona.jobTitle);
  creado.cargo = evaluada?.jobTitle ?? null;
  const cargos = (await admin.get('/catalogs/job-titles')).cuerpo ?? [];
  creado.nivelAnterior = cargos.find((cargo) => cargo.id === creado.cargo?.id)?.jobLevelId ?? null;
  const conNivel = await admin.patch(`/catalogs/job-titles/${creado.cargo.id}`, { jobLevelId: creado.nivelId });
  comprobar(conNivel.ok && conNivel.cuerpo?.jobLevelId === creado.nivelId, `el cargo «${creado.cargo.name}» queda en ese nivel`, `no: ${conNivel.estado}`);

  // La persona que se va a evaluar, con cuenta propia: tiene que poder entrar, autoevaluarse y firmar.
  const documento = `6${SUFIJO.slice(1)}1`;
  const alta = await admin.post('/users', {
    documentNumber: documento,
    fullName: `Persona evaluada ${SUFIJO}`,
    email: `${documento}@recorrido.test`,
    jobTitleId: creado.cargo.id,
    areaId: evaluada.area.id,
  });
  comprobar(alta.ok, 'se da de alta a la persona que se va a evaluar, en un cargo de ese nivel', `${alta.estado} ${JSON.stringify(alta.cuerpo).slice(0, 200)}`);
  creado.personaId = alta.cuerpo?.id ?? alta.cuerpo?.user?.id ?? null;
  creado.persona = { id: creado.personaId, documento, clave: alta.cuerpo?.generatedPassword ?? alta.cuerpo?.password };

  // ─────────────────────────────────────────────────────────────────────────────
  paso(2, 'LA BIBLIOTECA DE LA PLATAFORMA se copia a la propia');
  const traidas = await admin.post('/desempeno/competencias/importar', { codes: ['COMPROMISO', 'RESPETO', 'TRABAJO_EQUIPO', 'OBJ_RENDIMIENTO'] });
  comprobar(traidas.ok && traidas.cuerpo?.length === 4, 'se traen cuatro competencias', `${traidas.estado} ${JSON.stringify(traidas.cuerpo).slice(0, 200)}`);
  const porCodigo = Object.fromEntries((traidas.cuerpo ?? []).map((competencia) => [competencia.code, competencia.id]));
  const otraVez = await admin.post('/desempeno/competencias/importar', { codes: ['COMPROMISO'] });
  comprobar(otraVez.ok && otraVez.cuerpo?.[0]?.id === porCodigo.COMPROMISO, 'traerla otra vez no la duplica: devuelve la que ya era tuya', 'la duplico');

  const pregunta = await admin.post('/desempeno/competencias', {
    code: `LOGROS_${SUFIJO}`,
    name: 'Logros del periodo',
    scale: 'TEXT_ONLY',
  });
  comprobar(pregunta.ok, 'se crea una pregunta abierta', `${pregunta.estado}`);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(3, 'EL MODELO, por grupos: valores (con comentario obligatorio) y objetivos (solo el jefe)');
  const grados = [
    { label: 'Insuficiente', value: 0 },
    { label: 'Regular', value: 40 },
    { label: 'Bueno', value: 70 },
    { label: 'Excelente', value: 100 },
    { label: 'No aplica', value: null },
  ];
  const modelo = await admin.post('/desempeno/formularios', {
    name: `Auxiliares ${SUFIJO}`,
    instructions: 'Lee cada competencia antes de calificar.',
    jobLevelIds: [creado.nivelId],
    groups: [
      {
        name: 'Valores organizacionales',
        weight: 30,
        grades: grados,
        commentMode: 'REQUIRED',
        perspectives: ['SELF', 'MANAGER', 'PEER'],
        items: [{ competencyId: porCodigo.COMPROMISO }, { competencyId: porCodigo.RESPETO }],
      },
      {
        name: 'Competencias laborales',
        weight: 70,
        grades: grados,
        commentMode: 'OPTIONAL',
        perspectives: ['SELF', 'MANAGER', 'PEER'],
        items: [{ competencyId: porCodigo.TRABAJO_EQUIPO }, { competencyId: pregunta.cuerpo.id }],
      },
      {
        name: 'Objetivos',
        weight: 0,
        grades: grados,
        commentMode: 'OFF',
        perspectives: ['MANAGER'],
        items: [{ competencyId: porCodigo.OBJ_RENDIMIENTO }],
      },
    ],
  });
  comprobar(modelo.ok, 'se guarda el modelo de tres grupos', `${modelo.estado} ${JSON.stringify(modelo.cuerpo).slice(0, 300)}`);
  creado.formId = modelo.cuerpo?.id ?? null;

  const repetida = await admin.post('/desempeno/formularios', {
    name: `Repetida ${SUFIJO}`,
    groups: [
      { name: 'A', grades: grados, perspectives: ['MANAGER'], items: [{ competencyId: porCodigo.RESPETO }] },
      { name: 'B', grades: grados, perspectives: ['MANAGER'], items: [{ competencyId: porCodigo.RESPETO }] },
    ],
  });
  comprobar(repetida.estado === 400 || repetida.estado === 422, `la misma competencia en dos grupos se rechaza (${repetida.estado})`, `se acepto (${repetida.estado})`);

  const enUso = await borrar(`/desempeno/competencias/${porCodigo.RESPETO}`);
  comprobar(enUso.estado === 409 && enUso.cuerpo?.code === 'COMPETENCY_IN_USE', 'una competencia que usa un modelo no se elimina (409): se desactiva', `${enUso.estado}`);
  const suelta = await admin.post('/desempeno/competencias', { code: `SUELTA_${SUFIJO}`, name: 'Competencia sin usar' });
  const fueraSuelta = await borrar(`/desempeno/competencias/${suelta.cuerpo?.id}`);
  comprobar(fueraSuelta.ok, 'una que nadie usa se elimina', `${fueraSuelta.estado}`);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(4, 'LA CAMPAÑA DE PRUEBA: jefe 60, auto 20, pares 20; abre sin generar nada');
  const hoy = new Date();
  const ciclo = await admin.post('/desempeno/ciclos', {
    name: `Prueba ${SUFIJO}`,
    formIds: [creado.formId],
    startsAt: hoy.toISOString(),
    endsAt: new Date(hoy.getTime() + 7 * 864e5).toISOString(),
    perspectiveWeights: { MANAGER: 60, SELF: 20, PEER: 20 },
    isTest: true,
    managerSeesSelf: true,
    peerCount: 2,
    // Con un solo par, la persona solo lo ve por separado si el minimo de anonimato es 1 (el de serie es 3).
    anonymityMin: 1,
  });
  comprobar(ciclo.ok && ciclo.cuerpo?.isTest === true, 'se crea marcada como prueba', `${ciclo.estado} ${JSON.stringify(ciclo.cuerpo).slice(0, 200)}`);
  creado.cicloId = ciclo.cuerpo?.id ?? null;

  const previa = await admin.get(`/desempeno/ciclos/${creado.cicloId}/vista-previa`);
  comprobar(previa.ok && previa.cuerpo?.isTest === true, `la revision previa responde sin abrir (${previa.cuerpo?.evaluaciones} evaluaciones planeadas)`, `${previa.estado}`);
  // PARES AUTOMATICOS: la persona nueva comparte cargo (y por tanto nivel) y area con otra: son pares.
  comprobar(
    (previa.cuerpo?.pares?.evaluaciones ?? 0) >= 2 && (previa.cuerpo?.pares?.modelosSinGrupoDePar ?? []).length === 0,
    `con 2 pares por persona, la revision previa planea ${previa.cuerpo?.pares?.evaluaciones} evaluaciones de pares`,
    JSON.stringify(previa.cuerpo?.pares),
  );

  const abierta = await admin.post(`/desempeno/ciclos/${creado.cicloId}/abrir`);
  comprobar(abierta.ok && abierta.cuerpo?.evaluaciones === 0 && abierta.cuerpo?.prueba === true, 'abre con CERO evaluaciones y sin avisar a nadie', `${abierta.estado} ${JSON.stringify(abierta.cuerpo).slice(0, 200)}`);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(5, 'ASIGNAR A MANO: jefe y par a la misma persona; el modelo sale de su NIVEL');
  const comoJefe = await admin.post(`/desempeno/ciclos/${creado.cicloId}/asignar`, {
    subjectUserId: creado.personaId,
    evaluatorUserId: yo.id,
    reviewerRole: 'MANAGER',
  });
  comprobar(comoJefe.ok, `evaluación de jefe asignada a la persona nueva`, `${comoJefe.estado} ${JSON.stringify(comoJefe.cuerpo).slice(0, 200)}`);
  const comoPar = await admin.post(`/desempeno/ciclos/${creado.cicloId}/asignar`, {
    subjectUserId: creado.personaId,
    evaluatorUserId: yo.id,
    reviewerRole: 'PEER',
  });
  comprobar(comoPar.ok, 'y la de par (360), al mismo evaluador con otra perspectiva', `${comoPar.estado}`);
  const doble = await admin.post(`/desempeno/ciclos/${creado.cicloId}/asignar`, {
    subjectUserId: creado.personaId,
    evaluatorUserId: yo.id,
    reviewerRole: 'MANAGER',
  });
  comprobar(doble.estado === 409 && doble.cuerpo?.code === 'ALREADY_ASSIGNED', 'la misma otra vez se rechaza (409)', `${doble.estado}`);
  const autoMal = await admin.post(`/desempeno/ciclos/${creado.cicloId}/asignar`, {
    subjectUserId: creado.personaId,
    evaluatorUserId: yo.id,
    reviewerRole: 'SELF',
  });
  comprobar(autoMal.estado === 400 || autoMal.estado === 422, `una autoevaluacion la califica la propia persona (${autoMal.estado})`, `se acepto (${autoMal.estado})`);
  const autoBien = await admin.post(`/desempeno/ciclos/${creado.cicloId}/asignar`, {
    subjectUserId: creado.personaId,
    evaluatorUserId: creado.personaId,
    reviewerRole: 'SELF',
  });
  comprobar(autoBien.ok, 'y su autoevaluacion, asignada a ella misma', `${autoBien.estado}`);

  // EL RECORDATORIO A MANO: avisa a quien debe, y no repite el mismo dia.
  const recordatorio = await admin.post(`/desempeno/ciclos/${creado.cicloId}/recordar`);
  comprobar(
    recordatorio.ok && recordatorio.cuerpo?.enviados >= 1,
    `«Enviar recordatorio» avisa a quien tiene pendientes (${recordatorio.cuerpo?.enviados} de ${recordatorio.cuerpo?.evaluadoresConPendientes})`,
    `${recordatorio.estado} ${JSON.stringify(recordatorio.cuerpo)}`,
  );
  const otraVezHoy = await admin.post(`/desempeno/ciclos/${creado.cicloId}/recordar`);
  comprobar(
    otraVezHoy.ok && otraVezHoy.cuerpo?.enviados === 0 && otraVezHoy.cuerpo?.yaAvisadosHoy >= 1,
    'pulsarlo otra vez el mismo dia no repite el aviso',
    JSON.stringify(otraVezHoy.cuerpo),
  );

  const mias = (await admin.get('/desempeno/mis-evaluaciones')).cuerpo ?? [];
  const delCiclo = mias.filter((review) => review.cycleId === creado.cicloId);
  comprobar(delCiclo.length === 2, 'las dos le aparecen a quien califica', `aparecen ${delCiclo.length}`);
  comprobar(delCiclo.every((review) => review.cycle?.isTest === true), 'marcadas como de prueba', 'sin la marca de prueba');

  // ─────────────────────────────────────────────────────────────────────────────
  paso(6, 'ENTREGAR: grados por indice, comentario obligatorio, «No aplica» y grupos por perspectiva');
  const jefe = (await admin.get(`/desempeno/${comoJefe.cuerpo.id}`)).cuerpo;
  const grupos = jefe?.cycleForm?.formSnapshot?.groups ?? [];
  comprobar(grupos.length === 3 && grupos[0].grades.length === 5, 'la copia congelada trae los tres grupos con sus cinco grados', `trae ${grupos.length}`);

  const respuestasJefe = (conComentario) => [
    { competencyId: porCodigo.COMPROMISO, value: null, gradeIndex: 3, comment: conComentario ? 'Siempre disponible' : null },
    { competencyId: porCodigo.RESPETO, value: null, gradeIndex: 2, comment: conComentario ? 'Trato correcto' : null },
    { competencyId: porCodigo.TRABAJO_EQUIPO, value: null, gradeIndex: 1 },
    { competencyId: pregunta.cuerpo.id, value: null, comment: 'Cerró el inventario anual' },
    { competencyId: porCodigo.OBJ_RENDIMIENTO, value: null, gradeIndex: 4 },
  ];
  const sinComentario = await admin.post(`/desempeno/${comoJefe.cuerpo.id}/entregar`, { answers: respuestasJefe(false) });
  comprobar(sinComentario.estado === 400 && sinComentario.cuerpo?.code === 'COMMENT_REQUIRED', 'sin el comentario que el grupo exige, no se entrega', `${sinComentario.estado} ${sinComentario.cuerpo?.code}`);

  const fueraDeEscala = await admin.post(`/desempeno/${comoJefe.cuerpo.id}/entregar`, {
    answers: [{ competencyId: porCodigo.TRABAJO_EQUIPO, value: null, gradeIndex: 7 }],
  });
  comprobar(fueraDeEscala.estado === 400 && fueraDeEscala.cuerpo?.code === 'GRADE_NOT_IN_SCALE', 'un grado que la escala no tiene se rechaza', `${fueraDeEscala.estado}`);

  const entregaJefe = await admin.post(`/desempeno/${comoJefe.cuerpo.id}/entregar`, { answers: respuestasJefe(true) });
  // Valores (peso 30): (100 + 70) / 2 = 85. Laborales (peso 70): 40 (la abierta no cuenta).
  // Objetivos: peso 0 y ademas «No aplica». Nota = 85*0.3 + 40*0.7 = 53.5
  comprobar(entregaJefe.ok && Number(entregaJefe.cuerpo?.score) === 53.5, `la nota del jefe sale de los grupos: ${entregaJefe.cuerpo?.score} (esperado 53.5)`, `${entregaJefe.estado} ${JSON.stringify(entregaJefe.cuerpo)}`);

  const entregaPar = await admin.post(`/desempeno/${comoPar.cuerpo.id}/entregar`, {
    answers: [
      { competencyId: porCodigo.COMPROMISO, value: null, gradeIndex: 2, comment: 'Bien' },
      { competencyId: porCodigo.RESPETO, value: null, gradeIndex: 2, comment: 'Bien' },
      { competencyId: porCodigo.TRABAJO_EQUIPO, value: null, gradeIndex: 2 },
      // Objetivos es solo del jefe: lo que mande el par aqui se ignora.
      { competencyId: porCodigo.OBJ_RENDIMIENTO, value: null, gradeIndex: 0 },
    ],
  });
  comprobar(entregaPar.ok && Number(entregaPar.cuerpo?.score) === 70, `la del par: ${entregaPar.cuerpo?.score} (esperado 70, sin los objetivos)`, `${entregaPar.estado} ${JSON.stringify(entregaPar.cuerpo)}`);
  const leidaPar = (await admin.get(`/desempeno/${comoPar.cuerpo.id}`)).cuerpo;
  comprobar(!leidaPar?.answers?.some((respuesta) => respuesta.competencyId === porCodigo.OBJ_RENDIMIENTO), 'el par no dejo respuesta en objetivos', 'el par respondio objetivos');
  const respuestaBueno = leidaPar?.answers?.find((respuesta) => respuesta.competencyId === porCodigo.COMPROMISO);
  comprobar(respuestaBueno?.gradeLabel === 'Bueno' && Number(respuestaBueno?.scorePct) === 70, 'cada respuesta guarda el titulo del grado y su porcentaje', JSON.stringify(respuestaBueno));

  // ─────────────────────────────────────────────────────────────────────────────
  paso(7, 'LA NOTA FINAL antes de la autoevaluacion: el peso de la que falta se reparte');
  const antes = (await admin.get(`/desempeno/ciclos/${creado.cicloId}/consolidado`)).cuerpo;
  const antesSuya = antes?.personas?.find((persona) => persona.subjectUserId === creado.personaId);
  // Jefe 53.5 (peso 60) y par 70 (peso 20); sin autoevaluacion -> (53.5*60 + 70*20) / 80 = 57.6
  comprobar(antesSuya?.notaFinal === 57.6, `nota final ${antesSuya?.notaFinal} (esperado 57.6)`, JSON.stringify(antesSuya));

  // ─────────────────────────────────────────────────────────────────────────────
  paso(8, 'LA PERSONA ENTRA: se autoevalua, ve su resultado y FIRMA');
  const persona = crearCliente();
  await persona.entrar(creado.persona.documento, creado.persona.clave);
  const suyas = ((await persona.get('/desempeno/mis-evaluaciones')).cuerpo ?? []).filter((review) => review.cycleId === creado.cicloId);
  comprobar(suyas.length === 1 && suyas[0].reviewerRole === 'SELF', 'le aparece solo su autoevaluacion por responder', `le aparecen ${suyas.length}`);
  const propia = (await persona.get(`/desempeno/${suyas[0]?.id}`)).cuerpo;
  const gruposPropios = (propia?.cycleForm?.formSnapshot?.groups ?? []).filter((grupo) => grupo.perspectives.includes('SELF'));
  comprobar(gruposPropios.length === 2, 'en su autoevaluacion no estan los objetivos (los califica solo el jefe)', `ve ${gruposPropios.length} grupos`);
  const auto = await persona.post(`/desempeno/${suyas[0]?.id}/entregar`, {
    answers: [
      { competencyId: porCodigo.COMPROMISO, value: null, gradeIndex: 3, comment: 'Cumplo lo que prometo' },
      { competencyId: porCodigo.RESPETO, value: null, gradeIndex: 3, comment: 'Trato a todos igual' },
      { competencyId: porCodigo.TRABAJO_EQUIPO, value: null, gradeIndex: 2 },
    ],
  });
  // Valores 100 (peso 30) y laborales 70 (peso 70) -> 79
  comprobar(auto.ok && Number(auto.cuerpo?.score) === 79, `entrega su autoevaluacion: ${auto.cuerpo?.score} (esperado 79)`, `${auto.estado} ${JSON.stringify(auto.cuerpo)}`);

  const comoLaVeElJefe = (await admin.get(`/desempeno/${comoJefe.cuerpo.id}`)).cuerpo;
  const suAuto = comoLaVeElJefe?.autoevaluacion?.find((fila) => fila.competencyId === porCodigo.COMPROMISO);
  comprobar(suAuto?.gradeLabel === 'Excelente', 'con la opcion encendida, el jefe ve lo que se puso la persona («Excelente»)', JSON.stringify(comoLaVeElJefe?.autoevaluacion));
  const comoLaVeElPar = (await admin.get(`/desempeno/${comoPar.cuerpo.id}`)).cuerpo;
  comprobar(!comoLaVeElPar?.autoevaluacion, 'y un par NO la ve: la opcion es solo para el jefe', 'el par la ve');

  const loSuyo = ((await persona.get('/desempeno/sobre-mi')).cuerpo ?? []).filter((review) => review.cycleId === creado.cicloId);
  comprobar(loSuyo.length === 3, 've las tres: la del jefe, la del par y la propia', `ve ${loSuyo.length}`);
  const delPar = loSuyo.find((review) => review.reviewerRole === 'PEER');
  const delJefe = loSuyo.find((review) => review.reviewerRole === 'MANAGER');
  comprobar(delPar && delPar.evaluatorName === null, 'la del par es ANONIMA para ella', `ve el nombre: ${delPar?.evaluatorName}`);
  comprobar(delJefe && delJefe.evaluatorName !== null, 'la del jefe lleva su nombre', 'la del jefe salio sin nombre');
  // (53.5*60 + 79*20 + 70*20) / 100 = 61.9
  comprobar(delJefe?.notaFinal === 61.9, `ve su nota final: ${delJefe?.notaFinal} (esperado 61.9)`, JSON.stringify(delJefe?.notaFinal));

  const firma = await persona.post(`/desempeno/${delJefe?.id}/firmar`);
  comprobar(firma.ok && !!firma.cuerpo?.signedAt, 'firma la evaluacion del jefe', `${firma.estado} ${JSON.stringify(firma.cuerpo)}`);
  const firmada = (await admin.get(`/desempeno/${delJefe?.id}`)).cuerpo;
  comprobar(!!firmada?.signedAt, 'y quien administra ve la firma con su fecha', 'no quedo la firma');

  // ─────────────────────────────────────────────────────────────────────────────
  paso(9, 'EL CONSOLIDADO: nota final con las tres perspectivas, firmadas y por grupo');
  const consolidado = (await admin.get(`/desempeno/ciclos/${creado.cicloId}/consolidado`)).cuerpo;
  const suya = consolidado?.personas?.find((fila) => fila.subjectUserId === creado.personaId);
  comprobar(suya?.notaFinal === 61.9, `nota final ${suya?.notaFinal} en el consolidado, la misma que ve la persona`, JSON.stringify(suya));
  comprobar(consolidado?.firmadas === 1, `firmadas: ${consolidado?.firmadas}`, `firmadas: ${consolidado?.firmadas}`);

  // EL PERFIL DE COMPETENCIAS de la persona: el mismo dato, competencia a competencia.
  const suPerfil = (await persona.get('/desempeno/mis-competencias')).cuerpo;
  const enEsta = suPerfil?.campanas?.find((campana) => campana.cycleId === creado.cicloId);
  comprobar(enEsta?.notaFinal === 61.9, `en su perfil, la campaña con su nota final (${enEsta?.notaFinal})`, JSON.stringify(suPerfil?.campanas));
  const compromiso = suPerfil?.competencias?.find((competencia) => competencia.competencyId === porCodigo.COMPROMISO);
  const notaCompromiso = compromiso?.historia?.find((fila) => fila.cycleId === creado.cicloId);
  // Jefe 100 (60), par 70 (20), ella 100 (20) -> 94
  comprobar(notaCompromiso?.nota === 94 && compromiso?.grupo === 'Valores organizacionales', `«Compromiso» en su perfil: ${notaCompromiso?.nota} (esperado 94), en su grupo`, JSON.stringify(compromiso));
  const desdeAdmin = await admin.get(`/desempeno/personas/${creado.personaId}/competencias`);
  comprobar(desdeAdmin.ok && desdeAdmin.cuerpo?.competencias?.length === suPerfil?.competencias?.length, 'quien administra ve el mismo perfil desde su ficha', `${desdeAdmin.estado}`);
  const ajeno = await persona.get(`/desempeno/personas/${yo.id}/competencias`);
  comprobar(ajeno.estado === 403, 'la persona NO puede leer el perfil de otra (403)', `${ajeno.estado}`);

  const excel = await admin.pedir(`/desempeno/ciclos/${creado.cicloId}/consolidado/xlsx`);
  comprobar(excel.estado === 200, 'el Excel se genera con la nota final y el corte por grupo', `${excel.estado}`);
  const porGrupo = consolidado?.porGrupo ?? [];
  comprobar(porGrupo.some((grupo) => grupo.nombre === 'Valores organizacionales'), `el consolidado corta por grupo (${porGrupo.map((grupo) => `${grupo.nombre} ${grupo.promedio}`).join(' · ')})`, 'sin corte por grupo');
  const objetivos = porGrupo.find((grupo) => grupo.nombre === 'Objetivos');
  comprobar(!objetivos || objetivos.promedio === null, '«No aplica» no cuenta como cero en el analisis', `objetivos: ${objetivos?.promedio}`);

  // ─────────────────────────────────────────────────────────────────────────────
  paso(10, 'LA PRUEBA NO ES HISTORIA: se borra entera, aunque este firmada');
  const fuera = await borrar(`/desempeno/ciclos/${creado.cicloId}`);
  comprobar(fuera.ok, 'la campaña de prueba se elimina con sus evaluaciones', `${fuera.estado}`);
  if (fuera.ok) creado.cicloId = null;
  const huerfanas = ((await admin.get('/desempeno/mis-evaluaciones')).cuerpo ?? []).filter((review) => review.cycleId === ciclo.cuerpo?.id);
  comprobar(huerfanas.length === 0, 'y no deja evaluaciones colgando', `quedan ${huerfanas.length}`);
} catch (error) {
  mal(`el recorrido se corto: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  // ─── Limpieza: todo lo que creo, en orden inverso ───
  if (creado.cicloId) await borrar(`/desempeno/ciclos/${creado.cicloId}`);
  if (creado.formId) {
    const sinModelo = await borrar(`/desempeno/formularios/${creado.formId}`);
    if (!sinModelo.ok) console.log(`   (no se pudo borrar el modelo de prueba: ${sinModelo.estado})`);
  }
  if (creado.personaId) await admin.patch(`/users/${creado.personaId}`, { active: false });
  if (creado.cargo) await admin.patch(`/catalogs/job-titles/${creado.cargo.id}`, { jobLevelId: creado.nivelAnterior });
  if (creado.nivelId) await borrar(`/catalogs/job-levels/${creado.nivelId}`);
  ok('limpieza hecha (las competencias traidas se quedan en la biblioteca: son reutilizables)');
}

resumen();
