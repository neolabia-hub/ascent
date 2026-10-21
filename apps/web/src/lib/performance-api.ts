import { apiFetch } from './api';
import { descargarArchivo } from './certificates-api';

/**
 * EVALUACION DE DESEMPENO (Decision #134). Ver `docs/modulos/desempeno.md`.
 *
 * Modulo aparte de la formacion a proposito: no comparte tablas ni indicadores con las
 * capacitaciones, porque el cliente pidio expresamente que no se mezclen.
 */

export type EscalaCompetencia = 'ONE_TO_FIVE' | 'ONE_TO_TEN' | 'YES_NO' | 'TEXT_ONLY';

/** Como se llama y como se responde cada escala. Un solo sitio para las tres pantallas. */
export const ESCALAS: Record<EscalaCompetencia, { label: string; tope: number | null; ayuda: string }> = {
  ONE_TO_FIVE: { label: '1 a 5', tope: 5, ayuda: '1 = muy por debajo · 5 = sobresaliente' },
  ONE_TO_TEN: { label: '1 a 10', tope: 10, ayuda: '1 = muy por debajo · 10 = sobresaliente' },
  YES_NO: { label: 'Cumple / no cumple', tope: 1, ayuda: 'Sin matices: cumple o no cumple' },
  TEXT_ONLY: { label: 'Solo texto', tope: null, ayuda: 'No da nota: se responde escribiendo' },
};

export interface Competencia {
  id: string;
  code: string;
  name: string;
  description: string | null;
  scale: EscalaCompetencia;
  active: boolean;
  displayOrder: number;
  suggestedActivityId: string | null;
}

export interface FormularioItem {
  id: string;
  competencyId: string;
  weight: number;
  displayOrder: number;
  competency: Competencia;
}

/** Una competencia que viene del formulario base, con el peso que le dio la base. */
export interface ItemHeredado {
  competencyId: string;
  weight: number;
  competency: Competencia;
}

export type Perspectiva = 'SELF' | 'MANAGER' | 'PEER' | 'DIRECT_REPORT' | 'CLIENT';
export type ModoDeComentario = 'OFF' | 'OPTIONAL' | 'REQUIRED';
export interface Grado {
  label: string;
  /** 0 a 100. `null` = «No aplica». */
  value: number | null;
}

/** Un grupo del modelo tal como se guarda (2026-10-15): valores, competencias laborales, objetivos. */
export interface GrupoDelModelo {
  id: string;
  name: string;
  description: string | null;
  weight: number;
  displayOrder: number;
  grades: Grado[];
  commentMode: ModoDeComentario;
  perspectives: Perspectiva[];
  items: FormularioItem[];
}

export interface Formulario {
  id: string;
  name: string;
  description: string | null;
  /** Lo que lee quien califica antes de empezar. */
  instructions: string | null;
  active: boolean;
  items: FormularioItem[];
  /** Vacio = modelo de los de antes, cada competencia con su escala. */
  groups: GrupoDelModelo[];
  jobTitles: { jobTitleId: string; jobTitle: { id: string; name: string } }[];
  /** Niveles de cargo a los que aplica (2026-10-15). El cargo manda sobre el nivel. */
  jobLevels: { jobLevelId: string; jobLevel: { id: string; name: string } }[];
  /**
   * DE DONDE HEREDA LAS COMUNES (Decision #141). `null` = no hereda de nadie.
   *
   * Las heredadas van PRIMERO en la evaluacion: quien califica lee lo de toda la empresa y despues
   * lo del cargo.
   */
  baseFormId: string | null;
  base: { id: string; name: string; items: ItemHeredado[]; groups: GrupoDelModelo[] } | null;
  /** Usos en campañas, y cuantos formularios cuelgan de este como base. */
  _count: { cycleForms: number; derivados: number };
  /** Las campañas en que se uso, con su fecha de inicio: para filtrar por año. */
  cycleForms?: { cycle: { startsAt: string } }[];
  createdAt?: string;
}

/** Los años de un modelo: el de creacion y los de las campañas en que se uso. */
export function aniosDelModelo(formulario: Formulario): number[] {
  const anios = new Set((formulario.cycleForms ?? []).map((fila) => new Date(fila.cycle.startsAt).getFullYear()));
  if (formulario.createdAt) anios.add(new Date(formulario.createdAt).getFullYear());
  return [...anios].sort((a, b) => b - a);
}

/** Solo los años en que se uso en una campaña. */
export function aniosDeUso(formulario: Formulario): number[] {
  return [...new Set((formulario.cycleForms ?? []).map((fila) => new Date(fila.cycle.startsAt).getFullYear()))].sort((a, b) => b - a);
}

export type EstadoCiclo = 'DRAFT' | 'OPEN' | 'CLOSED';

/** Un formulario DENTRO de una campaña. La copia congelada vive aqui, una por formulario. */
export interface FormularioDelCiclo {
  id: string;
  formId: string;
  form: { id: string; name: string };
}

export interface Ciclo {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  status: EstadoCiclo;
  selfEvaluation: boolean;
  visibleToEmployee: boolean;
  requiresSignature: boolean;
  openedAt: string | null;
  closedAt: string | null;
  /**
   * LOS FORMULARIOS DE LA CAMPANA (Decision #139). Varios: el de conductores y el de analistas son
   * la misma campaña, y cada persona responde el de su cargo.
   */
  forms: FormularioDelCiclo[];
  /** Cuanto pesa cada perspectiva en la nota final. `null` en las de antes: cuenta el jefe. */
  perspectiveWeights: Partial<Record<Perspectiva, number>> | null;
  /** Campaña de prueba: asignada a mano, fuera del historico, borrable. */
  isTest: boolean;
  /** El jefe ve la autoevaluacion entregada al calificar. */
  managerSeesSelf?: boolean;
  /** Pares automaticos (180°): cuantos compañeros califican a cada persona. 0 = apagado. */
  peerCount?: number;
  /** Colaboradores (270°): 0 ninguno, 1-10 hasta ese numero, 100 todos los que tenga. */
  directReportCount?: number;
  /** Clientes internos (360°): ninguno, asignados a mano, o propuestos por la persona y aprobados por su jefe. */
  clientMode?: 'NONE' | 'MANUAL' | 'NOMINATION';
  clientMin?: number;
  clientMax?: number;
  /** Respuestas minimas de una perspectiva anonima para que la persona la vea por separado. */
  anonymityMin?: number;
  _count: { reviews: number };
  /**
   * LAS CIFRAS DE LA CAMPAÑA, en la propia lista (2026-09-09). Las mismas que el consolidado y el
   * Excel, calculadas por el mismo metodo en el servidor. Estan aqui para que el estado de la
   * campaña se vea sin abrir nada.
   */
  cifras: CifrasDeCiclo;
}

export type RolEvaluador = Perspectiva;
export type EstadoEvaluacion = 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED';

/** Una competencia dentro de la copia congelada del ciclo. */
export interface ItemDeFormulario {
  competencyId: string;
  name: string;
  description: string | null;
  scale: EscalaCompetencia;
  weight: number;
}

/** Un grupo dentro de la copia congelada. `grades: null` = de los de antes (escala por competencia). */
export interface GrupoCongelado {
  name: string;
  description: string | null;
  weight: number;
  grades: Grado[] | null;
  commentMode: ModoDeComentario;
  perspectives: Perspectiva[];
  items: ItemDeFormulario[];
}

const TODAS: Perspectiva[] = ['SELF', 'MANAGER', 'PEER', 'DIRECT_REPORT', 'CLIENT'];

/**
 * LOS GRUPOS QUE RESPONDE ESTA EVALUACION, leidos de su copia congelada. La misma regla que el
 * servidor (`gruposDelSnapshot` + `gruposParaPerspectiva`): una copia de antes es un solo grupo sin
 * grados, y cada perspectiva ve solo los grupos que la incluyen.
 */
export function gruposDeLaEvaluacion(evaluacion: Evaluacion): GrupoCongelado[] {
  const copia = evaluacion.cycleForm?.formSnapshot;
  if (!copia) return [];
  const grupos: GrupoCongelado[] =
    copia.groups && copia.groups.length > 0
      ? copia.groups
      : [
          {
            name: copia.name,
            description: null,
            weight: 1,
            grades: null,
            commentMode: 'OPTIONAL',
            perspectives: TODAS,
            items: copia.items ?? [],
          },
        ];
  return grupos.filter((grupo) => grupo.perspectives.includes(evaluacion.reviewerRole));
}

export interface Evaluacion {
  id: string;
  cycleId: string;
  subjectUserId: string;
  evaluatorUserId: string;
  reviewerRole: RolEvaluador;
  status: EstadoEvaluacion;
  score: string | null;
  comment: string | null;
  submittedAt: string | null;
  signedAt: string | null;
  subjectName: string | null;
  subjectJobTitle: string | null;
  subjectArea: string | null;
  evaluatorName: string | null;
  cycle?: {
    id: string;
    name: string;
    endsAt?: string;
    requiresSignature?: boolean;
    visibleToEmployee?: boolean;
    isTest?: boolean;
  };
  cycleFormId?: string;
  /** Asignada a mano por quien administra (pruebas, excepciones, 360). */
  assignedBy?: string | null;
  /** La nota final de la campaña para esta persona (solo en «lo mio»). */
  notaFinal?: number | null;
  /** Lo que se puso la persona, si la campaña deja que el jefe lo vea al calificar. */
  autoevaluacion?: { competencyId: string; gradeLabel: string | null; value: number | null; comment: string | null }[] | null;
  /**
   * EL FORMULARIO QUE LE TOCO A ESTA PERSONA, con su copia congelada (Decision #139).
   *
   * De aqui salen las preguntas, y no del ciclo: en la misma campaña el conductor y el analista
   * responden formularios distintos. Y si alguien renombro o retiro una competencia despues, esta
   * evaluacion sigue preguntando lo que preguntaba — que es lo unico que permite compararla con
   * las demas del mismo año.
   */
  cycleForm?: {
    id: string;
    form: { name: string };
    formSnapshot?: {
      formId: string;
      name: string;
      instructions?: string | null;
      groups?: GrupoCongelado[];
      items: ItemDeFormulario[];
    } | null;
  };
  answers?: {
    competencyId: string;
    competencyName: string;
    value: number | null;
    comment: string | null;
    gradeLabel?: string | null;
    scorePct?: string | null;
  }[];
}

/**
 * Lo que devuelve abrir un ciclo: cuantas evaluaciones se generaron, y las DOS listas de quienes
 * se quedan fuera — sin jefe que los evalue, o sin formulario que los reclame.
 */
export interface AperturaDeCiclo {
  evaluaciones: number;
  sinEvaluador: { userId: string; motivo: 'SIN_AREA' | 'SIN_RESPONSABLE' | 'ES_SU_PROPIO_JEFE' }[];
  sinFormulario: { userId: string; motivo: 'SIN_CARGO' | 'CARGO_SIN_FORMULARIO' }[];
  prueba?: boolean;
}

/** Lo que pasaria al abrir, sin abrir (2026-10-15). */
export interface VistaPrevia {
  isTest: boolean;
  evaluaciones: number;
  personas: number;
  porFormulario: { cycleFormId: string; name: string; evaluaciones: number }[];
  sinEvaluador: (AperturaDeCiclo['sinEvaluador'][number] & { nombre: string | null })[];
  sinFormulario: (AperturaDeCiclo['sinFormulario'][number] & { nombre: string | null })[];
  /** Los pares que se generarian, quien se queda sin pares y que modelos no tienen grupos para ellos. */
  pares?: { evaluaciones: number; sinPares: number; modelosSinGrupoDePar: string[] };
  /** Los colaboradores (270°) que se generarian y que modelos no tienen grupos para ellos. */
  colaboradores?: { evaluaciones: number; modelosSinGrupoDeColaborador: string[] };
}

/** Mis clientes internos propuestos en una campaña abierta que pide nominacion. */
export interface MisNominaciones {
  ciclo: { id: string; name: string; endsAt: string; clientMin: number; clientMax: number; isTest: boolean };
  propuestas: { id: string; evaluatorUserId: string; nombre: string | null; aprobada: boolean }[];
}

/** Quien me evalua en una campaña abierta: el jefe con nombre; pares, colaboradores y clientes solo contados. */
export interface QuienMeEvalua {
  ciclo: { id: string; name: string; endsAt: string; anonymityMin: number; clientMode: 'NONE' | 'MANUAL' | 'NOMINATION' };
  jefes: { nombre: string | null; entregada: boolean }[];
  autoevaluacion: { entregada: boolean } | null;
  anonimas: { rol: 'PEER' | 'DIRECT_REPORT' | 'CLIENT'; asignadas: number; respondidas: number }[];
}

/** Una propuesta de alguien de mi equipo, por aprobar. */
export interface NominacionPorAprobar {
  id: string;
  cycleId: string;
  campana: string;
  persona: string | null;
  cliente: string | null;
}

export const MOTIVOS_SIN_EVALUADOR: Record<AperturaDeCiclo['sinEvaluador'][number]['motivo'], string> = {
  SIN_AREA: 'No tiene área asignada',
  SIN_RESPONSABLE: 'Su área no tiene responsable y no tiene jefe inmediato',
  ES_SU_PROPIO_JEFE: 'Dirige un área que no cuelga de otra',
};

export const MOTIVOS_SIN_FORMULARIO: Record<AperturaDeCiclo['sinFormulario'][number]['motivo'], string> = {
  SIN_CARGO: 'No tiene cargo, y la campaña no lleva modelo general',
  CARGO_SIN_FORMULARIO: 'Ningún modelo de la campaña cubre su cargo ni su nivel',
};

/** Las cifras de una campaña, o de uno de sus formularios. Se cuentan igual. */
export interface CifrasDeCiclo {
  total: number;
  entregadas: number;
  firmadas: number;
  promedio: number | null;
}


/** Un corte del promedio de una competencia: «en Logistica, 52 %». */
export interface CortePorCompetencia {
  nombre: string;
  promedio: number | null;
}

/**
 * EL RESULTADO DE UNA COMPETENCIA en la campaña. Es la unidad del analisis: contesta «¿en qué
 * estamos flojos?», y sus dos cortes contestan «¿dónde?» y «¿a quién?».
 */
export interface ResultadoDeCompetencia {
  competencyId: string;
  name: string;
  escala: 'ONE_TO_FIVE' | 'ONE_TO_TEN' | 'YES_NO' | 'TEXT_ONLY';
  /** Cuantas respuestas con valor la sostienen. Un promedio de dos respuestas no es un diagnostico. */
  respuestas: number;
  promedio: number | null;
  /** Separados a proposito: la diferencia entre los dos ES el analisis. */
  promedioJefe: number | null;
  promedioAuto: number | null;
  /** La formacion que la refuerza, si el catalogo la declara. Es la costura hacia el plan. */
  formacion: { id: string; name: string } | null;
  porArea: CortePorCompetencia[];
  porCargo: CortePorCompetencia[];
}

/** Las cifras de un grupo de personas —un area, un cargo—, con su nombre. */
export interface GrupoDeCiclo extends CifrasDeCiclo {
  nombre: string;
}

export interface Consolidado extends CifrasDeCiclo {
  cycle: Ciclo;
  /** El mismo recuento, formulario a formulario: es para lo que sirve tenerlos en una campaña. */
  porFormulario: (CifrasDeCiclo & { cycleFormId: string; name: string })[];
  /** EL ANALISIS (2026-09-09): en que estamos flojos, donde y con quien. Ver `docs/modulos/desempeno.md`. */
  porCompetencia: ResultadoDeCompetencia[];
  /** Agrupa por el ÁREA GRANDE: la madre, cuando la persona está en una sub-área. */
  porArea: GrupoDeCiclo[];
  /**
   * El corte fino, por la sub-área de cada quien. En una empresa sin sub-áreas sale idéntico a
   * `porArea` y la pantalla no lo enseña. Cuando las hay, es el que dice **con qué jefatura
   * hablar**: «Gestión Humana 3,4» no señala a nadie; «Nómina 2,8» sí.
   */
  porSubArea: GrupoDeCiclo[];
  porCargo: GrupoDeCiclo[];
  /**
   * La campaña CERRADA anterior a esta. `null` en la primera, que es un estado normal.
   *
   * Existe porque una nota sola no significa nada: «3,8» no dice si lo que se hizo funcionó;
   * «3,8, y la anterior 3,2» sí.
   */
  anterior: (CifrasDeCiclo & { id: string; name: string; startsAt: string }) | null;
  /**
   * Cuánto se separa cómo se ve cada persona de cómo la ve su jefe, de mayor a menor diferencia.
   * Solo aparece quien tiene las DOS evaluaciones entregadas.
   */
  brecha: {
    subjectUserId: string;
    subjectName: string | null;
    auto: number;
    jefe: number;
    /** Positiva = se puso más nota de la que le puso su jefe. */
    diferencia: number;
  }[];
  /** En qué BLOQUE del modelo estamos flojos (2026-10-15). */
  porGrupo?: { nombre: string; respuestas: number; promedio: number | null }[];
  /** La nota final de cada persona: sus perspectivas ponderadas con los pesos de la campaña. */
  personas?: ResultadoDePersona[];
  promedioFinal?: number | null;
  pesos?: Partial<Record<Perspectiva, number>>;
  items: Evaluacion[];
  /** Las areas y sub-areas de la gente de la campaña (entera), para filtrar. `parentId` null = area grande. */
  areas?: { id: string; name: string; parentId: string | null; personas: number }[];
  /** El area por la que viene filtrado, o null si es la campaña entera. */
  areaId?: string | null;
}

export interface ResultadoDePersona {
  subjectUserId: string;
  subjectName: string | null;
  subjectArea: string | null;
  subjectJobTitle: string | null;
  evaluaciones: number;
  entregadas: number;
  porPerspectiva: Partial<Record<Perspectiva, number>>;
  notaFinal: number | null;
}

// ── Catalogo ──────────────────────────────────────────────────────────────

export function listCompetencias(): Promise<Competencia[]> {
  return apiFetch('/desempeno/competencias', { method: 'GET' });
}

export function crearCompetencia(body: unknown): Promise<Competencia> {
  return apiFetch('/desempeno/competencias', { method: 'POST', body });
}

export function actualizarCompetencia(id: string, body: unknown): Promise<Competencia> {
  return apiFetch(`/desempeno/competencias/${id}`, { method: 'PATCH', body });
}

export function listFormularios(): Promise<Formulario[]> {
  return apiFetch('/desempeno/formularios', { method: 'GET' });
}

export function guardarFormulario(id: string | null, body: unknown): Promise<Formulario> {
  return id
    ? apiFetch(`/desempeno/formularios/${id}`, { method: 'PATCH', body })
    : apiFetch('/desempeno/formularios', { method: 'POST', body });
}

export function borrarFormulario(id: string): Promise<{ ok: true }> {
  return apiFetch(`/desempeno/formularios/${id}`, { method: 'DELETE' });
}

/** Copia competencias de la biblioteca de la plataforma a la propia y devuelve las de la empresa. */
export function importarDeBiblioteca(codes: string[]): Promise<Competencia[]> {
  return apiFetch('/desempeno/competencias/importar', { method: 'POST', body: { codes } });
}

export function borrarCompetencia(id: string): Promise<{ ok: true }> {
  return apiFetch(`/desempeno/competencias/${id}`, { method: 'DELETE' });
}

export function duplicarCompetencia(id: string): Promise<Competencia> {
  return apiFetch(`/desempeno/competencias/${id}/duplicar`, { method: 'POST' });
}

// ── Ciclos ────────────────────────────────────────────────────────────────

/** El perfil de competencias de una persona: campaña a campaña y competencia a competencia. */
export interface PerfilDeCompetencias {
  campanas: { cycleId: string; name: string; startsAt: string; isTest: boolean; notaFinal: number | null }[];
  competencias: {
    competencyId: string;
    name: string;
    grupo: string | null;
    formacion: { id: string; name: string } | null;
    historia: { cycleId: string; nota: number | null; porPerspectiva: Partial<Record<Perspectiva, number>> }[];
  }[];
}

export function misCompetencias(): Promise<PerfilDeCompetencias> {
  return apiFetch('/desempeno/mis-competencias', { method: 'GET' });
}

export function competenciasDe(userId: string): Promise<PerfilDeCompetencias> {
  return apiFetch(`/desempeno/personas/${userId}/competencias`, { method: 'GET' });
}

export function misNominaciones(): Promise<MisNominaciones[]> {
  return apiFetch('/desempeno/nominaciones/mias', { method: 'GET' });
}

export function personasParaNominar(): Promise<
  { id: string; fullName: string; documentNumber: string; jobTitle: { id: string; name: string } | null; area: { id: string; name: string } | null }[]
> {
  return apiFetch('/desempeno/nominaciones/personas', { method: 'GET' });
}

export function quienMeEvalua(): Promise<QuienMeEvalua[]> {
  return apiFetch('/desempeno/quien-me-evalua', { method: 'GET' });
}

export function nominar(cycleId: string, evaluatorUserIds: string[]): Promise<MisNominaciones[]> {
  return apiFetch(`/desempeno/ciclos/${cycleId}/nominar`, { method: 'POST', body: { evaluatorUserIds } });
}

export function quitarNominacion(id: string): Promise<{ ok: true }> {
  return apiFetch(`/desempeno/nominaciones/${id}`, { method: 'DELETE' });
}

export function nominacionesPorAprobar(): Promise<NominacionPorAprobar[]> {
  return apiFetch('/desempeno/nominaciones/por-aprobar', { method: 'GET' });
}

export function decidirNominacion(id: string, aprobar: boolean): Promise<{ ok: true }> {
  return apiFetch(`/desempeno/nominaciones/${id}/${aprobar ? 'aprobar' : 'rechazar'}`, { method: 'POST' });
}

export function personasParaElegir(): Promise<
  { id: string; fullName: string; documentNumber: string; jobTitle: { id: string; name: string } | null; area: { id: string; name: string } | null }[]
> {
  return apiFetch('/desempeno/personas', { method: 'GET' });
}

export function vistaPreviaDeCiclo(id: string): Promise<VistaPrevia> {
  return apiFetch(`/desempeno/ciclos/${id}/vista-previa`, { method: 'GET' });
}

export function asignarAMano(
  cycleId: string,
  body: { subjectUserId: string; evaluatorUserId: string; reviewerRole: Perspectiva; cycleFormId?: string | null },
): Promise<Evaluacion> {
  return apiFetch(`/desempeno/ciclos/${cycleId}/asignar`, { method: 'POST', body });
}

/** Una campaña real abierta o cerrada se borra solo escribiendo su nombre (`confirmar`). */
/** Recordar ahora a quien tiene evaluaciones sin entregar. No repite a la misma persona el mismo dia. */
export function recordarPendientes(cycleId: string): Promise<{ enviados: number; yaAvisadosHoy: number; evaluadoresConPendientes: number }> {
  return apiFetch(`/desempeno/ciclos/${cycleId}/recordar`, { method: 'POST' });
}

export function borrarCiclo(id: string, confirmar?: string): Promise<{ ok: true }> {
  const consulta = confirmar ? `?confirmar=${encodeURIComponent(confirmar)}` : '';
  return apiFetch(`/desempeno/ciclos/${id}${consulta}`, { method: 'DELETE' });
}

export function quitarEvaluacion(id: string): Promise<{ ok: true }> {
  return apiFetch(`/desempeno/evaluaciones/${id}`, { method: 'DELETE' });
}

export function listCiclos(): Promise<Ciclo[]> {
  return apiFetch('/desempeno/ciclos', { method: 'GET' });
}

export function crearCiclo(body: unknown): Promise<Ciclo> {
  return apiFetch('/desempeno/ciclos', { method: 'POST', body });
}

export function abrirCiclo(id: string): Promise<AperturaDeCiclo> {
  return apiFetch(`/desempeno/ciclos/${id}/abrir`, { method: 'POST' });
}

export function cerrarCiclo(id: string): Promise<Ciclo> {
  return apiFetch(`/desempeno/ciclos/${id}/cerrar`, { method: 'POST' });
}

export function getConsolidado(id: string, areaId?: string | null): Promise<Consolidado> {
  return apiFetch(`/desempeno/ciclos/${id}/consolidado${areaId ? `?area=${areaId}` : ''}`, { method: 'GET' });
}

/**
 * El consolidado ENTERO, en Excel. La pantalla se queda en 100 filas; el archivo no.
 *
 * El nombre lo decide el servidor —lleva ciclo y fecha— y llega en la cabecera del archivo, asi que
 * aqui no se inventa uno: dos sitios nombrando el mismo fichero acaban discrepando.
 */
export function descargarConsolidadoXlsx(id: string, nombreCiclo: string, areaId?: string | null): Promise<void> {
  const limpio = nombreCiclo.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 60) || 'ciclo';
  const hoy = new Date().toISOString().slice(0, 10);
  return descargarArchivo(`/desempeno/ciclos/${id}/consolidado/xlsx${areaId ? `?area=${areaId}` : ''}`, `desempeno-${limpio}-${hoy}.xlsx`);
}

// ── Evaluar y leer lo propio ──────────────────────────────────────────────

export function misEvaluaciones(): Promise<Evaluacion[]> {
  return apiFetch('/desempeno/mis-evaluaciones', { method: 'GET' });
}

export function sobreMi(): Promise<Evaluacion[]> {
  return apiFetch('/desempeno/sobre-mi', { method: 'GET' });
}

export function getEvaluacion(id: string): Promise<Evaluacion> {
  return apiFetch(`/desempeno/${id}`, { method: 'GET' });
}

export function entregarEvaluacion(
  id: string,
  body: {
    answers: { competencyId: string; value: number | null; gradeIndex?: number | null; comment?: string | null }[];
    comment?: string | null;
  },
): Promise<{ ok: true; score: number | null }> {
  return apiFetch(`/desempeno/${id}/entregar`, { method: 'POST', body });
}

export function firmarEvaluacion(id: string): Promise<{ ok: true; signedAt: string }> {
  return apiFetch(`/desempeno/${id}/firmar`, { method: 'POST' });
}
