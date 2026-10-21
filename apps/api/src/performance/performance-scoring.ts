/**
 * DESEMPENO: LA NOTA Y A QUIEN SE EVALUA (Decision #134).
 *
 * Calculo puro, sin base de datos, por lo mismo que `plan-metrics.ts`: son las dos reglas que hay
 * que poder discutir con el cliente sin levantar nada, y las que no pueden cambiar por accidente.
 */

export type EscalaCompetencia = 'ONE_TO_FIVE' | 'ONE_TO_TEN' | 'YES_NO' | 'TEXT_ONLY';

/** El maximo de cada escala. Es lo que permite promediar un formulario que mezcla escalas. */
const TOPE: Record<EscalaCompetencia, number | null> = {
  ONE_TO_FIVE: 5,
  ONE_TO_TEN: 10,
  YES_NO: 1,
  // Sin escala no hay nota: es texto. No es un cero.
  TEXT_ONLY: null,
};


/**
 * UNA RESPUESTA, EN PORCENTAJE DE SU ESCALA.
 *
 * La saco aparte el 2026-09-09, cuando el consolidado empezo a promediar POR COMPETENCIA: esa
 * cuenta y la nota de una persona tienen que aplicar exactamente la misma regla —un 4 de 5 es 80,
 * un «cumple» es 100, y lo que no se respondio no es un cero— o el promedio de la competencia y la
 * nota de quien la respondio dirian cosas distintas sobre los mismos numeros.
 */
export function notaDeRespuesta(escala: EscalaCompetencia, valor: number | null): number | null {
  const tope = TOPE[escala];
  if (tope === null || valor === null) return null;
  return (valor / tope) * 100;
}
export interface RespuestaCalificable {
  escala: EscalaCompetencia;
  /** `null` = no se respondio, o la competencia era de solo texto. */
  valor: number | null;
  /** Peso relativo dentro del formulario. Con todos a 1 es un promedio simple. */
  peso: number;
}

/**
 * LA NOTA DE UNA EVALUACION: promedio ponderado, normalizado a 100.
 *
 * ─── POR QUE SE NORMALIZA ───
 *
 * Un formulario puede mezclar "1 a 5" con "cumple / no cumple". Promediar los numeros crudos daria
 * que un "cumple" (1) hunde la nota de alguien con cincos, que es exactamente lo contrario de lo
 * que significa. Cada respuesta se lleva primero a su porcentaje de la escala —un 4 sobre 5 es 80,
 * un "cumple" es 100— y despues se promedia.
 *
 * ─── LO QUE NO SE RESPONDIO NO CUENTA COMO CERO ───
 *
 * Un cero es una calificacion pesima; no haber contestado es no haber contestado. Se saca del
 * promedio y del denominador. Si no queda ninguna respuesta calificable, la nota es `null` y no 0:
 * un formulario de solo texto no tiene nota, y decir "0" seria acusar a alguien de algo que nadie
 * evaluo.
 */
export function calcularNota(respuestas: RespuestaCalificable[]): number | null {
  let suma = 0;
  let pesos = 0;

  for (const respuesta of respuestas) {
    const nota = notaDeRespuesta(respuesta.escala, respuesta.valor);
    if (nota === null) continue;
    const peso = Math.max(1, respuesta.peso);
    suma += nota * peso;
    pesos += peso;
  }

  if (pesos === 0) return null;
  // Un decimal: dos fingirian una precision que no existe cuando alguien marca "4 de 5".
  return Math.round((suma / pesos) * 10) / 10;
}

// ─────────────────────────  LOS GRUPOS DEL MODELO (2026-10-15)  ─────────────────────────

export type Perspectiva = 'SELF' | 'MANAGER' | 'PEER' | 'DIRECT_REPORT' | 'CLIENT';
export const TODAS_LAS_PERSPECTIVAS: Perspectiva[] = ['SELF', 'MANAGER', 'PEER', 'DIRECT_REPORT', 'CLIENT'];

export interface GradoCongelado {
  label: string;
  /** 0 a 100. `null` = «No aplica». */
  value: number | null;
}

export interface ItemCongelado {
  competencyId: string;
  name: string;
  description: string | null;
  /** La escala propia de la competencia. Con grados de grupo solo importa si es TEXT_ONLY. */
  scale: EscalaCompetencia;
  weight: number;
}

/**
 * UN GRUPO TAL COMO QUEDO AL ABRIR LA CAMPAÑA.
 *
 * `grades: null` es un grupo de los de ANTES: cada competencia se responde con su propia escala.
 * Asi una campaña de 2026 sin grupos y una de 2027 con grupos se leen con el mismo codigo.
 */
export interface GrupoCongelado {
  name: string;
  description: string | null;
  weight: number;
  grades: GradoCongelado[] | null;
  commentMode: 'OFF' | 'OPTIONAL' | 'REQUIRED';
  perspectives: Perspectiva[];
  items: ItemCongelado[];
}

/**
 * LOS GRUPOS DE UNA COPIA CONGELADA, sea de la forma que sea.
 *
 * Las copias anteriores al 2026-10-15 solo tienen `items`: se leen como UN grupo sin grados, con el
 * nombre del formulario, que es exactamente lo que eran. Nada que migrar en la base: la evidencia
 * del año pasado sigue diciendo lo que decia.
 */
export function gruposDelSnapshot(snapshot: unknown): GrupoCongelado[] {
  if (!snapshot || typeof snapshot !== 'object') return [];
  const copia = snapshot as { name?: string; groups?: GrupoCongelado[]; items?: ItemCongelado[] };
  if (Array.isArray(copia.groups) && copia.groups.length > 0) return copia.groups;
  return [
    {
      name: copia.name ?? 'Competencias',
      description: null,
      weight: 1,
      grades: null,
      commentMode: 'OPTIONAL',
      perspectives: TODAS_LAS_PERSPECTIVAS,
      items: copia.items ?? [],
    },
  ];
}

/** Lo que una perspectiva tiene que responder: los grupos que la incluyen. */
export function gruposParaPerspectiva(grupos: GrupoCongelado[], perspectiva: string): GrupoCongelado[] {
  return grupos.filter((grupo) => grupo.perspectives.includes(perspectiva as Perspectiva));
}

/** ¿Se responde con texto y no con nota? Las preguntas abiertas de un grupo. */
export function esPreguntaAbierta(item: ItemCongelado): boolean {
  return item.scale === 'TEXT_ONLY';
}

export interface RespuestaDeGrupo {
  /** En porcentaje (0-100). `null` = sin responder, «No aplica» o pregunta abierta. */
  pct: number | null;
  peso: number;
}

/**
 * LA NOTA DE UNA EVALUACION CON GRUPOS (2026-10-15).
 *
 * Dos pisos de promedio ponderado: dentro de cada grupo, por el peso de cada competencia; y entre
 * grupos, por el peso del grupo. Asi «valores» puede valer el 30 % de la nota aunque tenga tres
 * competencias y «competencias laborales» doce.
 *
 * Las mismas reglas de siempre: lo que no se respondio —o se marco «No aplica»— no cuenta como cero
 * y sale del denominador; un grupo sin ninguna respuesta con nota no entra en el promedio de grupos;
 * un grupo de peso 0 se pregunta y no cuenta; y si no queda nada, la nota es `null`, no 0.
 */
export function calcularNotaPorGrupos(grupos: { peso: number; respuestas: RespuestaDeGrupo[] }[]): number | null {
  let suma = 0;
  let pesos = 0;
  for (const grupo of grupos) {
    if (grupo.peso <= 0) continue;
    let sumaGrupo = 0;
    let pesosGrupo = 0;
    for (const respuesta of grupo.respuestas) {
      if (respuesta.pct === null) continue;
      const peso = Math.max(1, respuesta.peso);
      sumaGrupo += respuesta.pct * peso;
      pesosGrupo += peso;
    }
    if (pesosGrupo === 0) continue;
    suma += (sumaGrupo / pesosGrupo) * grupo.peso;
    pesos += grupo.peso;
  }
  if (pesos === 0) return null;
  return Math.round((suma / pesos) * 10) / 10;
}

/**
 * LA NOTA FINAL DE UNA PERSONA, juntando las perspectivas (2026-10-15).
 *
 * Primero se promedia DENTRO de cada perspectiva —tres pares son una sola voz, la de los pares— y
 * despues se ponderan entre si con los pesos de la campaña.
 *
 * El peso se reparte SOLO entre las perspectivas que la persona tiene entregadas: si la campaña dice
 * jefe 70 y auto 30 y falta la autoevaluacion, la nota final es la del jefe, no el 70 % de ella. Y si
 * ninguna de las que tiene pesa —solo la autoevaluacion, con peso 0— la nota final es `null`: la
 * persona aun no tiene la nota que cuenta.
 */
export function notaFinal(
  porPerspectiva: Partial<Record<Perspectiva, number[]>>,
  pesos: Partial<Record<Perspectiva, number>>,
): number | null {
  let suma = 0;
  let total = 0;
  for (const [perspectiva, notas] of Object.entries(porPerspectiva) as [Perspectiva, number[]][]) {
    if (!notas || notas.length === 0) continue;
    const peso = pesos[perspectiva] ?? 0;
    if (peso <= 0) continue;
    const media = notas.reduce((a, b) => a + b, 0) / notas.length;
    suma += media * peso;
    total += peso;
  }
  if (total === 0) return null;
  return Math.round((suma / total) * 10) / 10;
}

/** Los pesos de una campaña de ANTES de las perspectivas: la nota final era la del jefe. */
export const PESOS_DE_ANTES: Partial<Record<Perspectiva, number>> = { MANAGER: 100 };

export interface PersonaAEvaluar {
  userId: string;
  areaId: string | null;
  jobTitleId: string | null;
  /** Con que formulario del ciclo se le evalua. Lo decide `repartirFormularios`. */
  cycleFormId: string;
  /** Jefe inmediato declarado en su ficha. Manda sobre el responsable del area. */
  managerUserId?: string | null;
}

export interface EvaluacionAGenerar {
  subjectUserId: string;
  evaluatorUserId: string;
  reviewerRole: Perspectiva;
  cycleFormId: string;
}

// ─────────────────────────  EL REPARTO DE FORMULARIOS  ─────────────────────────

export interface FormularioDelCiclo {
  /** La fila de `performance_cycle_forms`: el formulario DENTRO de esta campaña. */
  cycleFormId: string;
  /** Los cargos que declara. */
  jobTitleIds: string[];
  /** Los niveles de cargo que declara (2026-10-15). Sin cargos ni niveles = el general. */
  jobLevelIds?: string[];
}

export interface SinFormulario {
  userId: string;
  motivo: 'SIN_CARGO' | 'CARGO_SIN_FORMULARIO';
}

export interface ProblemaDeReparto {
  /** Un cargo reclamado por dos formularios del mismo ciclo. */
  cargosSolapados: string[];
  /** Un nivel reclamado por dos formularios del mismo ciclo. */
  nivelesSolapados: string[];
  /** Cuantos formularios generales lleva el ciclo. Mas de uno es ambiguo. */
  generales: number;
}

const esGeneral = (formulario: FormularioDelCiclo) =>
  formulario.jobTitleIds.length === 0 && (formulario.jobLevelIds?.length ?? 0) === 0;

/**
 * LO QUE HACE IMPOSIBLE REPARTIR, antes de repartir.
 *
 * Dos formularios del mismo ciclo que reclaman el mismo cargo, o dos generales, dejan el reparto a
 * merced del orden de la consulta: el conductor respondera uno u otro segun quien se guardo
 * primero. Eso no es un detalle que se resuelve eligiendo — es una campaña que no se puede abrir, y
 * se dice antes de generar seiscientas evaluaciones.
 */
export function problemasDeReparto(formularios: FormularioDelCiclo[]): ProblemaDeReparto {
  const repetidos = (ids: string[]) => {
    const vistos = new Map<string, number>();
    for (const id of ids) vistos.set(id, (vistos.get(id) ?? 0) + 1);
    return [...vistos.entries()].filter(([, cuantos]) => cuantos > 1).map(([id]) => id);
  };
  return {
    cargosSolapados: repetidos(formularios.flatMap((formulario) => formulario.jobTitleIds)),
    nivelesSolapados: repetidos(formularios.flatMap((formulario) => formulario.jobLevelIds ?? [])),
    generales: formularios.filter(esGeneral).length,
  };
}

/**
 * A CADA PERSONA, SU FORMULARIO (Decision #139).
 *
 * ─── EL CARGO MANDA, Y EL GENERAL RECOGE ───
 *
 * El formulario que declara cargos se lleva a las personas de esos cargos; el que no declara
 * ninguno es el general de la campaña y recoge a quien no encaje en otro. Es exactamente lo que ya
 * significaba «sin cargos = a toda la empresa» cuando el ciclo llevaba un solo formulario, asi que
 * una campaña de un formulario se comporta igual que antes.
 *
 * ─── QUIEN NO ENCAJA SE REPORTA, NO SE COLOCA EN CUALQUIERA ───
 *
 * Sin formulario general, quien tenga un cargo que nadie reclama se queda fuera y se dice, con el
 * mismo criterio que quien se queda sin jefe: meterlo en el primer formulario disponible seria
 * preguntarle a un conductor por competencias de analista, y eso se descubre cuando ya lo respondio.
 */
/*
 * ─── Y DESDE EL 2026-10-15, EL NIVEL EN MEDIO ───
 *
 * Con 200 cargos, un formulario por cargo es inmantenible. El modelo se declara por NIVEL de cargo
 * —directivos, gerentes, profesionales, auxiliares— y cada cargo dice su nivel una sola vez, en
 * Configuracion. La precedencia es de lo especifico a lo general:
 *
 *   1. el formulario que nombra SU CARGO      (la excepcion: «Conductores» tiene el suyo)
 *   2. el formulario que nombra SU NIVEL      (lo normal: «Auxiliares»)
 *   3. el general                             (quien no encaje en nada)
 */
export function repartirFormularios(
  personas: { userId: string; jobTitleId: string | null; jobLevelId?: string | null }[],
  formularios: FormularioDelCiclo[],
): { asignaciones: Map<string, string>; sinFormulario: SinFormulario[] } {
  const porCargo = new Map<string, string>();
  const porNivel = new Map<string, string>();
  for (const formulario of formularios) {
    for (const cargo of formulario.jobTitleIds) porCargo.set(cargo, formulario.cycleFormId);
    for (const nivel of formulario.jobLevelIds ?? []) porNivel.set(nivel, formulario.cycleFormId);
  }
  const general = formularios.find(esGeneral) ?? null;

  const asignaciones = new Map<string, string>();
  const sinFormulario: SinFormulario[] = [];

  for (const persona of personas) {
    const propio = persona.jobTitleId ? porCargo.get(persona.jobTitleId) : undefined;
    const deSuNivel = persona.jobLevelId ? porNivel.get(persona.jobLevelId) : undefined;
    const elegido = propio ?? deSuNivel ?? general?.cycleFormId;
    if (!elegido) {
      sinFormulario.push({
        userId: persona.userId,
        motivo: persona.jobTitleId ? 'CARGO_SIN_FORMULARIO' : 'SIN_CARGO',
      });
      continue;
    }
    asignaciones.set(persona.userId, elegido);
  }

  return { asignaciones, sinFormulario };
}

export interface SinEvaluador {
  userId: string;
  motivo: 'SIN_AREA' | 'SIN_RESPONSABLE' | 'ES_SU_PROPIO_JEFE';
}

/**
 * QUIEN EVALUA A QUIEN, al abrir un ciclo.
 *
 * ─── EL JEFE SALE DEL AREA ───
 *
 * `areas.responsible_user_id`, que ya existe desde el Sprint 5 (se anadio para la eficacia). No
 * hace falta una jerarquia nueva: son diez areas frente a seiscientas personas, y una jerarquia
 * paralela es una cosa mas que mantener al dia y otra fuente de verdad que puede contradecir a la
 * primera.
 *
 * ─── QUIEN NO TIENE JEFE SE REPORTA, NO SE INVENTA ───
 *
 * Si un area no tiene responsable, o la persona ES la responsable de su area, no se fabrica una
 * evaluacion con un evaluador cualquiera: se devuelve aparte, con el motivo. Abrir un ciclo con
 * cuarenta evaluaciones asignadas a quien no corresponde es peor que abrirlo con cuarenta avisos —
 * lo primero se descubre cuando alguien recibe una evaluacion que no le toca.
 *
 * La AUTOEVALUACION si se genera siempre que el ciclo la pida, tenga jefe o no: es de la persona
 * sobre si misma y no depende de nadie mas.
 */
/*
 * ─── QUIEN ES EL JEFE, EN ORDEN (2026-10-15) ───
 *
 *   1. El JEFE INMEDIATO de su ficha, si lo tiene: el supervisor que lleva a seis personas dentro de
 *      un area de cuarenta, que el organigrama de dos niveles no puede decir.
 *   2. El responsable de su AREA o SUB-AREA.
 *   3. Si la persona ES ese responsable, el responsable del AREA MADRE: quien dirige Nomina lo evalua
 *      quien dirige Gestion Humana. Antes se quedaba sin evaluador (ES_SU_PROPIO_JEFE) aunque la
 *      respuesta estuviera en el arbol.
 *
 * Solo si nada de eso da a alguien distinto de la persona, se reporta.
 */
export function jefeDe(
  persona: { userId: string; areaId: string | null; managerUserId?: string | null },
  responsablePorArea: Map<string, string>,
  padrePorArea: Map<string, string | null> = new Map(),
): { jefe: string } | { motivo: SinEvaluador['motivo'] } {
  if (persona.managerUserId && persona.managerUserId !== persona.userId) return { jefe: persona.managerUserId };
  if (!persona.areaId) return { motivo: 'SIN_AREA' };

  const responsable = responsablePorArea.get(persona.areaId);
  if (!responsable) return { motivo: 'SIN_RESPONSABLE' };
  if (responsable !== persona.userId) return { jefe: responsable };

  const madre = padrePorArea.get(persona.areaId);
  const deLaMadre = madre ? responsablePorArea.get(madre) : undefined;
  if (deLaMadre && deLaMadre !== persona.userId) return { jefe: deLaMadre };
  return { motivo: 'ES_SU_PROPIO_JEFE' };
}

export function planificarEvaluaciones(
  personas: PersonaAEvaluar[],
  responsablePorArea: Map<string, string>,
  opciones: { autoevaluacion: boolean; padrePorArea?: Map<string, string | null> },
): { evaluaciones: EvaluacionAGenerar[]; sinEvaluador: SinEvaluador[] } {
  const evaluaciones: EvaluacionAGenerar[] = [];
  const sinEvaluador: SinEvaluador[] = [];

  for (const persona of personas) {
    if (opciones.autoevaluacion) {
      evaluaciones.push({
        subjectUserId: persona.userId,
        evaluatorUserId: persona.userId,
        reviewerRole: 'SELF',
        cycleFormId: persona.cycleFormId,
      });
    }

    // Quien dirige el area y no tiene area madre no se califica a si misma como si fuera su jefe:
    // esa evaluacion la asigna una persona a mano, y por eso sale en la lista de avisos.
    const resultado = jefeDe(persona, responsablePorArea, opciones.padrePorArea);
    if ('motivo' in resultado) {
      sinEvaluador.push({ userId: persona.userId, motivo: resultado.motivo });
      continue;
    }

    evaluaciones.push({
      subjectUserId: persona.userId,
      evaluatorUserId: resultado.jefe,
      reviewerRole: 'MANAGER',
      cycleFormId: persona.cycleFormId,
    });
  }

  return { evaluaciones, sinEvaluador };
}

// ─────────────────────────  LOS PARES (360°), AUTOMATICOS  ─────────────────────────

export interface PersonaParaPares {
  userId: string;
  /** Su area o sub-area: la mas honda en la que esta. */
  areaId: string | null;
  jobLevelId: string | null;
  jobTitleId: string | null;
  cycleFormId: string;
}

/**
 * QUIEN ES PAR DE QUIEN (2026-10-19, regla acordada con el cliente: una sola, sin opciones).
 *
 *   Pares = mismo NIVEL de cargo y misma SUB-AREA. Si la persona no tiene sub-area, su AREA.
 *   Si su cargo no tiene nivel, el mismo CARGO.
 *
 * Como `areaId` apunta siempre al nodo mas hondo donde esta la persona, «misma sub-area, y si no
 * tiene, misma area» es simplemente «el mismo `areaId`». No hizo falta una segunda regla.
 *
 * ─── CUANTOS, Y POR QUE ROTANDO ───
 *
 * Cada persona recibe hasta `cuantos` pares. Dentro de cada grupo de pares se ordena a la gente y
 * cada quien evalua a los `cuantos` siguientes, dando la vuelta: asi NADIE califica a mas de
 * `cuantos` personas. Elegir al azar podria cargar a uno con diez y dejar a otro sin ninguna. Un
 * grupo de una sola persona no tiene pares, y se cuenta para decirlo.
 *
 * Solo entre quienes responden el MISMO modelo: un par califica con el formulario de la persona
 * evaluada, y mezclar modelos dejaria a alguien respondiendo preguntas de otra linea.
 */
export function planificarPares(
  personas: PersonaParaPares[],
  cuantos: number,
): { evaluaciones: EvaluacionAGenerar[]; sinPares: string[] } {
  if (cuantos <= 0) return { evaluaciones: [], sinPares: [] };
  const grupos = new Map<string, PersonaParaPares[]>();
  for (const persona of personas) {
    if (!persona.areaId) continue;
    const linea = persona.jobLevelId ? `nivel:${persona.jobLevelId}` : persona.jobTitleId ? `cargo:${persona.jobTitleId}` : null;
    if (!linea) continue;
    const clave = `${persona.areaId}|${linea}|${persona.cycleFormId}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), persona]);
  }

  const evaluaciones: EvaluacionAGenerar[] = [];
  const sinPares: string[] = [];
  for (const grupo of grupos.values()) {
    const ordenado = [...grupo].sort((a, b) => a.userId.localeCompare(b.userId));
    if (ordenado.length < 2) {
      sinPares.push(...ordenado.map((persona) => persona.userId));
      continue;
    }
    const n = Math.min(cuantos, ordenado.length - 1);
    ordenado.forEach((evaluado, indice) => {
      for (let paso = 1; paso <= n; paso += 1) {
        const evaluador = ordenado[(indice + paso) % ordenado.length];
        if (!evaluador) continue;
        evaluaciones.push({
          subjectUserId: evaluado.userId,
          evaluatorUserId: evaluador.userId,
          reviewerRole: 'PEER',
          cycleFormId: evaluado.cycleFormId,
        });
      }
    });
  }
  return { evaluaciones, sinPares };
}

// ─────────────────────────  LOS COLABORADORES (270°), AUTOMATICOS  ─────────────────────────

/**
 * QUIEN CALIFICA A SU JEFE (2026-10-20). Los colaboradores de una persona son quienes la tienen como
 * jefe —el mismo calculo que decide quien califica a quien (`jefeDe`)—, asi que no hace falta ningun
 * dato nuevo.
 *
 * `cuantos`: 0 = ninguno, 1-10 = hasta ese numero, 100 = todos. Con un tope se eligen los primeros en
 * un orden estable (por id): repetir la cuenta da siempre los mismos, y cada colaborador tiene un solo
 * jefe, asi que nadie califica a mas de una persona por esta via.
 *
 * Solo entre quienes tienen el modelo de la persona evaluada: el colaborador responde el formulario
 * de SU JEFE, no el suyo.
 */
export function planificarColaboradores(
  personas: { userId: string; jefe: string | null; cycleFormId: string | null }[],
  cuantos: number,
): EvaluacionAGenerar[] {
  if (cuantos <= 0) return [];
  const formularioDe = new Map(personas.map((persona) => [persona.userId, persona.cycleFormId]));
  const aCargoDe = new Map<string, string[]>();
  for (const persona of personas) {
    if (!persona.jefe || persona.jefe === persona.userId) continue;
    aCargoDe.set(persona.jefe, [...(aCargoDe.get(persona.jefe) ?? []), persona.userId]);
  }
  const evaluaciones: EvaluacionAGenerar[] = [];
  for (const [jefe, gente] of aCargoDe) {
    const cycleFormId = formularioDe.get(jefe);
    if (!cycleFormId) continue;
    const elegidos = [...gente].sort((a, b) => a.localeCompare(b)).slice(0, cuantos >= 100 ? undefined : cuantos);
    for (const colaborador of elegidos) {
      evaluaciones.push({ subjectUserId: jefe, evaluatorUserId: colaborador, reviewerRole: 'DIRECT_REPORT', cycleFormId });
    }
  }
  return evaluaciones;
}

/**
 * LO QUE LA PERSONA EVALUADA PUEDE VER DE CADA PERSPECTIVA ANONIMA (2026-10-20).
 *
 * Con una sola respuesta de un colaborador, «colaborador: 40» dice quien fue aunque diga anonimo. Las
 * perspectivas anonimas (pares, colaboradores, clientes) solo se le muestran si respondieron al menos
 * `minimo`. Su jefe y su autoevaluacion se ven siempre. La NOTA FINAL las incluye igual: ocultar no es
 * descontar.
 */
export function perspectivasVisibles(entregadasPorPerspectiva: Partial<Record<Perspectiva, number>>, minimo: number): Set<Perspectiva> {
  const anonimas: Perspectiva[] = ['PEER', 'DIRECT_REPORT', 'CLIENT'];
  const visibles = new Set<Perspectiva>(['SELF', 'MANAGER']);
  for (const perspectiva of anonimas) {
    if ((entregadasPorPerspectiva[perspectiva] ?? 0) >= Math.max(1, minimo)) visibles.add(perspectiva);
  }
  return visibles;
}

/** Una evaluacion vista desde la brecha: de quien es, quien la puso y que nota saco. */
export interface EvaluacionComparable {
  subjectUserId: string;
  subjectName: string | null;
  reviewerRole: string;
  status: string;
  score: unknown;
}

/** Lo que separa como se ve una persona de como la ve su jefe. */
export interface BrechaDeUnaPersona {
  subjectUserId: string;
  subjectName: string | null;
  auto: number;
  jefe: number;
  /** Positiva = se puso MAS nota de la que le puso su jefe. */
  diferencia: number;
}

/**
 * LA BRECHA ENTRE LA AUTOEVALUACION Y LA DEL JEFE (2026-09-21).
 *
 * Es la lectura mas usada de una campaña de desempeño, y no por curiosidad: senala las dos
 * conversaciones que hay que tener.
 *
 *   · Diferencia grande y POSITIVA -> alguien que se ve mucho mejor de lo que lo ven. Esa
 *     conversacion es la dificil, y llega mejor con el numero delante que sin el.
 *   · Diferencia grande y NEGATIVA -> alguien que se infravalora, que suele ser quien se quema.
 *   · Y mirando la columna entera: un jefe cuyas diferencias son todas enormes en el mismo
 *     sentido probablemente no esta calificando, esta poniendo la misma nota a todos.
 *
 * SOLO CUENTA A QUIEN TIENE LAS DOS ENTREGADAS. Con una sola, la diferencia no existe — y
 * rellenarla con un cero diria que coinciden, que es lo contrario de lo que pasa.
 *
 * Se ordena por diferencia ABSOLUTA: lo que se quiere mirar primero es lo que mas se separa, en
 * cualquiera de los dos sentidos.
 */
export function brechaDeAutoevaluacion(evaluaciones: EvaluacionComparable[]): BrechaDeUnaPersona[] {
  const porPersona = new Map<string, { nombre: string | null; auto: number | null; jefe: number | null }>();

  for (const evaluacion of evaluaciones) {
    if (evaluacion.status !== 'SUBMITTED' || evaluacion.score === null || evaluacion.score === undefined) continue;
    const nota = Number(evaluacion.score);
    if (Number.isNaN(nota)) continue;

    const actual = porPersona.get(evaluacion.subjectUserId) ?? { nombre: evaluacion.subjectName, auto: null, jefe: null };
    // Solo el JEFE: con pares y clientes en la misma campaña, «todo lo que no es SELF» ya no es el jefe.
    if (evaluacion.reviewerRole === 'SELF') actual.auto = nota;
    else if (evaluacion.reviewerRole === 'MANAGER') actual.jefe = nota;
    porPersona.set(evaluacion.subjectUserId, actual);
  }

  return [...porPersona.entries()]
    .filter(([, datos]) => datos.auto !== null && datos.jefe !== null)
    .map(([subjectUserId, datos]) => ({
      subjectUserId,
      subjectName: datos.nombre,
      auto: datos.auto as number,
      jefe: datos.jefe as number,
      diferencia: Math.round(((datos.auto as number) - (datos.jefe as number)) * 10) / 10,
    }))
    .sort((a, b) => Math.abs(b.diferencia) - Math.abs(a.diferencia));
}
