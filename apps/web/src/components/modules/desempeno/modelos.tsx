'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  CalendarRange,
  ClipboardList,
  Link2,
  ListChecks,
  Users,
  ChevronDown,
  Columns3,
  LayoutGrid,
  List,
  ArrowUp,
  BookOpen,
  Copy,
  Eye,
  Info,
  Layers,
  Lock,
  MessageSquare,
  MessageSquareOff,
  MessageSquareText,
  MessageSquareWarning,
  Sparkles,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  BIBLIOTECA_DE_COMPETENCIAS,
  GRADOS_POR_DEFECTO,
  PERSPECTIVAS,
  type CompetenciaDeBiblioteca,
} from '@neo-pulse/shared';
import {
  aniosDeUso,
  aniosDelModelo,
  borrarFormulario,
  crearCompetencia,
  guardarFormulario,
  importarDeBiblioteca,
  listCompetencias,
  listFormularios,
  type Competencia,
  type Formulario,
  type Grado,
  type ModoDeComentario,
  type Perspectiva,
} from '@/lib/performance-api';
import { listCatalog, updateCatalogRow, type CatalogRow } from '@/lib/admin-api';
import { ApiError, motivoDelError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Ayuda } from '@/components/ui/ayuda';
import { SelectorDeVista, useVista } from './selector-de-vista';
import { BotonDeFiltros, BotonHerramientas, BuscadorDesplegable, EtiquetaDeFiltro, OpcionesDeFiltro, useHerramientas } from './barra-de-lista';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';

/**
 * LOS MODELOS DE EVALUACION (2026-10-15). Ver `docs/modulos/desempeno.md` §10.
 *
 * Un MODELO es lo que responde una linea de cargos: «Auxiliares», «Profesionales», «Gerentes». Se
 * arma por GRUPOS —valores organizacionales, competencias laborales, uso de recursos, objetivos—,
 * cada uno con su escala de grados, su peso en la nota y quien lo califica.
 *
 * ─── A QUIEN SE LE APLICA ───
 *
 * Por NIVEL de cargo, que es lo normal: cada cargo dice su nivel una vez en Configuracion y el
 * modelo dice a que niveles aplica. Por CARGO solo la excepcion —el cargo que necesita el suyo—, y
 * el que no dice ninguno es el general de la campaña. Asi 200 cargos son cuatro modelos, no 200.
 *
 * ─── QUIEN ADMINISTRA LO ARMA COMO SE LEE ───
 *
 * El constructor enseña el modelo tal como lo vera quien califica —las franjas de cada grupo, los
 * grados en columnas— y las acciones viven debajo de cada grupo. No hay una «vista previa» aparte
 * porque lo que se edita ya es la vista.
 */

type GrupoEditable = {
  key: string;
  name: string;
  description: string;
  weight: number;
  grades: Grado[];
  commentMode: ModoDeComentario;
  perspectives: Perspectiva[];
  items: { competencyId: string; weight: number }[];
};

type ModeloEditable = {
  id: string | null;
  name: string;
  description: string;
  instructions: string;
  active: boolean;
  baseFormId: string | null;
  jobTitleIds: string[];
  jobLevelIds: string[];
  groups: GrupoEditable[];
};

const nuevaClave = () => Math.random().toString(36).slice(2, 10);

/** Los grupos que se proponen al crear un modelo: los cuatro que se acordaron con la empresa. */
const GRUPOS_INICIALES: Omit<GrupoEditable, 'key'>[] = [
  {
    name: 'Valores organizacionales',
    description: 'Valores comunes para todas las personas que forman parte de la organización.',
    weight: 1,
    grades: GRADOS_POR_DEFECTO,
    commentMode: 'OPTIONAL',
    perspectives: ['SELF', 'MANAGER'],
    items: [],
  },
  {
    name: 'Competencias laborales',
    description: 'Competencias que impactan en el día a día del trabajo.',
    weight: 1,
    grades: GRADOS_POR_DEFECTO,
    commentMode: 'OPTIONAL',
    perspectives: ['SELF', 'MANAGER'],
    items: [],
  },
  {
    name: 'Uso eficiente de los recursos',
    description: 'Cómo administra el tiempo, los equipos y los materiales a su cargo.',
    weight: 1,
    grades: GRADOS_POR_DEFECTO,
    commentMode: 'OPTIONAL',
    perspectives: ['SELF', 'MANAGER'],
    items: [],
  },
  {
    name: 'Objetivos',
    description: 'Lo que se espera que logre quien ocupa un cargo de esta línea en el periodo.',
    weight: 1,
    grades: GRADOS_POR_DEFECTO,
    commentMode: 'OPTIONAL',
    perspectives: ['MANAGER'],
    items: [],
  },
];

function desdeFormulario(formulario: Formulario | null, copia: boolean): ModeloEditable {
  if (!formulario) {
    return {
      id: null,
      name: '',
      description: '',
      instructions:
        'Completa la evaluación leyendo con cuidado cada competencia, y usa los comentarios para justificar tus respuestas.',
      active: true,
      baseFormId: null,
      jobTitleIds: [],
      jobLevelIds: [],
      groups: GRUPOS_INICIALES.map((grupo) => ({ ...grupo, key: nuevaClave() })),
    };
  }
  /*
    UN MODELO DE LOS DE ANTES (sin grupos) se abre como UN grupo con la escala por defecto. Al
    guardarlo pasa a ser de los de ahora; si ya lo uso una campaña, se guarda como copia y lo viejo
    sigue diciendo lo que decia.
  */
  const groups: GrupoEditable[] =
    formulario.groups.length > 0
      ? formulario.groups.map((grupo) => ({
          key: nuevaClave(),
          name: grupo.name,
          description: grupo.description ?? '',
          weight: grupo.weight,
          grades: grupo.grades,
          commentMode: grupo.commentMode,
          perspectives: grupo.perspectives,
          items: grupo.items.map((item) => ({ competencyId: item.competencyId, weight: item.weight })),
        }))
      : [
          {
            key: nuevaClave(),
            name: 'Competencias',
            description: '',
            weight: 1,
            grades: GRADOS_POR_DEFECTO,
            commentMode: 'OPTIONAL',
            perspectives: ['SELF', 'MANAGER'],
            items: formulario.items.map((item) => ({ competencyId: item.competencyId, weight: item.weight })),
          },
        ];
  return {
    id: copia ? null : formulario.id,
    name: copia ? `${formulario.name} (copia)`.slice(0, 120) : formulario.name,
    description: formulario.description ?? '',
    instructions: formulario.instructions ?? '',
    active: formulario.active,
    baseFormId: formulario.baseFormId,
    jobTitleIds: copia ? [] : formulario.jobTitles.map((fila) => fila.jobTitleId),
    jobLevelIds: copia ? [] : formulario.jobLevels.map((fila) => fila.jobLevelId),
    groups,
  };
}

// ─────────────────────────────  LA LISTA  ─────────────────────────────

export function Modelos({ onFoco }: { onFoco?: (enFoco: boolean) => void } = {}) {
  const { showToast } = useToast();
  const [formularios, setFormularios] = useState<Formulario[] | null>(null);
  const [competencias, setCompetencias] = useState<Competencia[]>([]);
  const [niveles, setNiveles] = useState<CatalogRow[]>([]);
  const [cargos, setCargos] = useState<CatalogRow[]>([]);
  const [abierto, setAbierto] = useState<ModeloEditable | null>(null);
  const [borrando, setBorrando] = useState<Formulario | null>(null);
  const [busca, setBusca] = useState('');
  const [clasificando, setClasificando] = useState(false);
  const [filtroNivel, setFiltroNivel] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'ACTIVOS' | 'INACTIVOS' | 'TODOS'>('ACTIVOS');
  const [filtroUso, setFiltroUso] = useState<'TODOS' | 'EN_USO' | 'SIN_USAR'>('TODOS');
  // POR AÑO (2026-10-21): el año en que se creo o en que se uso en una campaña.
  const [filtroAnio, setFiltroAnio] = useState('');
  const { vista, setVista, fijada, alternarCandado } = useVista('desempeno.modelos', VISTAS_DE_MODELOS);
  const herramientas = useHerramientas('desempeno.modelos');
  const filtrosDeModelos = (filtroNivel ? 1 : 0) + (filtroEstado !== 'ACTIVOS' ? 1 : 0) + (filtroUso !== 'TODOS' ? 1 : 0) + (filtroAnio ? 1 : 0) + (busca.trim() ? 1 : 0);
  useEffect(() => onFoco?.(abierto !== null), [abierto, onFoco]);

  const cargar = () => {
    void listFormularios()
      .then(setFormularios)
      .catch(() => setFormularios([]));
    void listCompetencias()
      .then(setCompetencias)
      .catch(() => undefined);
  };
  useEffect(() => {
    cargar();
    void listCatalog('job-levels')
      .then((filas) => setNiveles(filas.filter((fila) => fila.active)))
      .catch(() => undefined);
    void listCatalog('job-titles')
      .then((filas) => setCargos(filas.filter((fila) => fila.active)))
      .catch(() => undefined);
  }, []);

  if (!formularios) return <Skeleton className="h-64 w-full rounded-xl" />;

  const aniosDeModelos = [...new Set(formularios.flatMap(aniosDelModelo))].sort((a, b) => b - a);
  const termino = busca.trim().toLowerCase();
  const filtrados = formularios.filter((formulario) => {
    if (filtroEstado === 'ACTIVOS' && !formulario.active) return false;
    if (filtroEstado === 'INACTIVOS' && formulario.active) return false;
    if (filtroUso === 'EN_USO' && formulario._count.cycleForms === 0) return false;
    if (filtroUso === 'SIN_USAR' && formulario._count.cycleForms > 0) return false;
    if (filtroNivel === 'GENERAL' && (formulario.jobLevels.length > 0 || formulario.jobTitles.length > 0)) return false;
    if (filtroNivel && filtroNivel !== 'GENERAL' && !formulario.jobLevels.some((fila) => fila.jobLevelId === filtroNivel)) return false;
    if (filtroAnio && !aniosDelModelo(formulario).includes(Number(filtroAnio))) return false;
    if (!termino) return true;
    const competencias = (formulario.groups.length ? formulario.groups.flatMap((grupo) => grupo.items) : formulario.items)
      .map((item) => item.competency.name)
      .join(' ');
    return `${formulario.name} ${competencias}`.toLowerCase().includes(termino);
  });

  // EL CONSTRUCTOR OCUPA EL CONTENIDO, con la barra lateral y la superior a la vista (2026-10-15).
  if (abierto) {
    return (
        <ConstructorDeModelo
          inicial={abierto}
          formularios={formularios}
          competencias={competencias}
          niveles={niveles}
          cargos={cargos}
          onCompetenciasCambiaron={setCompetencias}
          onCerrar={() => setAbierto(null)}
          onGuardado={() => {
            setAbierto(null);
            cargar();
            showToast({ kind: 'success', title: 'Modelo guardado' });
          }}
        />
    );
  }

  const confirmarBorrado = async () => {
    if (!borrando) return;
    try {
      await borrarFormulario(borrando.id);
      showToast({ kind: 'success', title: 'Modelo eliminado' });
      cargar();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo eliminar', description: motivoDelError(error) });
    } finally {
      setBorrando(null);
    }
  };

  return (
    <div>
      {formularios.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Todavía no hay modelos"
          description="Un modelo reúne lo que se evalúa a una línea de cargos: valores, competencias laborales, uso de recursos y objetivos."
          action={
            <Button onClick={() => setAbierto(desdeFormulario(null, false))}>
              <Plus size={16} />
              Nuevo modelo
            </Button>
          }
        />
      ) : (
        <>
          {/*
            ENCONTRAR UN MODELO (2026-10-15, pedido del cliente). Con cuatro modelos sobra; con veinte
            —uno por línea y algunos de cargo, más los de años anteriores— hace falta lo que tienen los
            programas de evaluación: buscar, filtrar por a quién aplica, por estado y por uso, y verlos
            de la forma que conteste la pregunta del momento.
          */}
          {/* La misma barra que Campañas: vistas a la izquierda, herramientas a la derecha. */}
          <div className="mb-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <SelectorDeVista opciones={VISTAS_DE_MODELOS} vista={vista} fijada={fijada} onCambiar={setVista} onCandado={alternarCandado} />
              <span className="flex items-center gap-1.5 text-xs text-ink-500">
                {filtrados.length === formularios.length ? `${formularios.length} modelos` : `${filtrados.length} de ${formularios.length}`}
                <Ayuda sobre="cómo se reparten los modelos">
                  Un modelo por línea de cargos. Cada persona responde el modelo de su <strong>cargo</strong>, si ese cargo tiene uno
                  propio. Si no, el de su <strong>nivel</strong> (directivos, gerentes, analistas, auxiliares). Si tampoco, el{' '}
                  <strong>general</strong>: el modelo que no dice cargos ni niveles. El nivel de cada persona sale de su cargo.
                </Ayuda>
              </span>
              {niveles.length === 0 ? (
                <Link
                  href="/configuracion"
                  className="focus-ring inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
                  style={{ backgroundColor: 'var(--brand-accent-soft)', color: 'var(--brand-accent)' }}
                  title="Créalos en Configuración → Niveles de cargo y asígnale a cada cargo el suyo"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  Sin niveles de cargo
                </Link>
              ) : cargos.some((cargo) => !cargo.jobLevelId) ? (
                <button
                  type="button"
                  onClick={() => setClasificando(true)}
                  className="focus-ring inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
                  style={{ backgroundColor: 'var(--brand-accent-soft)', color: 'var(--brand-accent)' }}
                  title="Sin nivel, quien ocupe esos cargos responde el modelo general. Pulsa para clasificarlos."
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  {cargos.filter((cargo) => !cargo.jobLevelId).length} cargos sin nivel
                </button>
              ) : null}
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {herramientas.abiertas ? (
                  <>
                    <BuscadorDesplegable valor={busca} onCambiar={setBusca} placeholder="Buscar modelo o competencia" etiqueta="Buscar modelos" />
                    <BotonDeFiltros
                      activos={filtrosDeModelos - (busca.trim() ? 1 : 0)}
                      onLimpiar={() => {
                        setFiltroNivel('');
                        setFiltroEstado('ACTIVOS');
                        setFiltroUso('TODOS');
                        setFiltroAnio('');
                      }}
                    >
                      <OpcionesDeFiltro
                        titulo="Aplica a"
                        valor={filtroNivel}
                        onCambiar={setFiltroNivel}
                        opciones={[{ valor: '', rotulo: 'Todos' }, { valor: 'GENERAL', rotulo: 'Modelo general' }, ...niveles.map((nivel) => ({ valor: nivel.id, rotulo: nivel.name }))]}
                      />
                      <OpcionesDeFiltro
                        titulo="Estado"
                        valor={filtroEstado}
                        onCambiar={setFiltroEstado}
                        opciones={[
                          { valor: 'ACTIVOS', rotulo: 'Activos' },
                          { valor: 'INACTIVOS', rotulo: 'Inactivos' },
                          { valor: 'TODOS', rotulo: 'Todos' },
                        ]}
                      />
                      <OpcionesDeFiltro
                        titulo="Uso"
                        valor={filtroUso}
                        onCambiar={setFiltroUso}
                        opciones={[
                          { valor: 'TODOS', rotulo: 'Todos' },
                          { valor: 'EN_USO', rotulo: 'Usados en campañas' },
                          { valor: 'SIN_USAR', rotulo: 'Sin usar' },
                        ]}
                      />
                      {aniosDeModelos.length > 0 ? (
                        <OpcionesDeFiltro
                          titulo="Año (creado o usado)"
                          valor={filtroAnio}
                          onCambiar={setFiltroAnio}
                          opciones={[{ valor: '', rotulo: 'Todos' }, ...aniosDeModelos.map((anio) => ({ valor: String(anio), rotulo: String(anio) }))]}
                        />
                      ) : null}
                    </BotonDeFiltros>
                  </>
                ) : null}
                <BotonHerramientas abiertas={herramientas.abiertas} filtrosActivos={filtrosDeModelos} onAlternar={herramientas.alternar} />
                <Button onClick={() => setAbierto(desdeFormulario(null, false))}>
                  <Plus size={16} />
                  Nuevo modelo
                </Button>
              </div>
            </div>
            {filtroNivel || filtroEstado !== 'ACTIVOS' || filtroUso !== 'TODOS' || filtroAnio ? (
              <div className="flex flex-wrap items-center gap-2">
                {filtroNivel ? (
                  <EtiquetaDeFiltro
                    texto={filtroNivel === 'GENERAL' ? 'Modelo general' : (niveles.find((nivel) => nivel.id === filtroNivel)?.name ?? '')}
                    onQuitar={() => setFiltroNivel('')}
                  />
                ) : null}
                {filtroEstado !== 'ACTIVOS' ? (
                  <EtiquetaDeFiltro texto={filtroEstado === 'INACTIVOS' ? 'Inactivos' : 'Activos e inactivos'} onQuitar={() => setFiltroEstado('ACTIVOS')} />
                ) : null}
                {filtroUso !== 'TODOS' ? (
                  <EtiquetaDeFiltro texto={filtroUso === 'EN_USO' ? 'Usados en campañas' : 'Sin usar'} onQuitar={() => setFiltroUso('TODOS')} />
                ) : null}
                {filtroAnio ? <EtiquetaDeFiltro texto={`Año ${filtroAnio}`} onQuitar={() => setFiltroAnio('')} /> : null}
              </div>
            ) : null}
          </div>

          {filtrados.length === 0 ? (
            <p className="card p-6 text-center text-sm text-ink-500">Ningún modelo coincide con los filtros.</p>
          ) : vista === 'lista' ? (
            <div className="card overflow-x-auto">
              <Table>
                <THead>
                  <Tr>
                    <Th>Modelo</Th>
                    <Th>Aplica a</Th>
                    <Th className="text-right">Grupos</Th>
                    <Th className="text-right">Competencias</Th>
                    <Th className="text-right">Campañas</Th>
                    <Th className="w-32 text-right">Acciones</Th>
                  </Tr>
                </THead>
                <TBody>
                  {filtrados.map((formulario) => (
                    <Tr key={formulario.id}>
                      <Td>
                        <p className="font-medium text-ink-900">{formulario.name}</p>
                        {!formulario.active ? <p className="text-xs text-ink-500">Inactivo</p> : null}
                      </Td>
                      <Td className="text-sm text-ink-700">{aQuienAplica(formulario)}</Td>
                      <Td className="text-right tabular-nums text-ink-700">{formulario.groups.length || '—'}</Td>
                      <Td className="text-right tabular-nums text-ink-700">{totalDeCompetencias(formulario)}</Td>
                      <Td className="text-right tabular-nums text-ink-700">
                        {formulario._count.cycleForms}
                        {aniosDeUso(formulario).length > 0 ? <span className="block text-xs text-ink-500">{aniosDeUso(formulario).join(', ')}</span> : null}
                      </Td>
                      <Td className="text-right">
                        <AccionesDeModelo
                          formulario={formulario}
                          onEditar={() => setAbierto(desdeFormulario(formulario, formulario._count.cycleForms > 0))}
                          onDuplicar={() => setAbierto(desdeFormulario(formulario, true))}
                          onBorrar={() => setBorrando(formulario)}
                          compacto
                        />
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : vista === 'niveles' ? (
            /*
              POR NIVEL: una columna por linea de cargos. Contesta de un vistazo la pregunta que importa
              antes de abrir una campaña: ¿cada linea tiene su modelo? Una columna vacia es una linea
              que se evaluaria con el general.
            */
            <div className="flex gap-3 overflow-x-auto pb-2">
              {[{ id: 'GENERAL', name: 'Modelo general' }, ...niveles].map((columna) => {
                const suyos = filtrados.filter((formulario) =>
                  columna.id === 'GENERAL'
                    ? formulario.jobLevels.length === 0 && formulario.jobTitles.length === 0
                    : formulario.jobLevels.some((fila) => fila.jobLevelId === columna.id),
                );
                return (
                  <section key={columna.id} className="w-64 shrink-0 rounded-2xl bg-paper p-3">
                    <h3 className="flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-ink-700">
                      {columna.name}
                      <span className="tabular-nums text-ink-500">{suyos.length}</span>
                    </h3>
                    <div className="mt-2 space-y-2">
                      {suyos.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-line-strong px-3 py-4 text-center text-xs text-ink-500">
                          {columna.id === 'GENERAL' ? 'Sin modelo general' : 'Sin modelo: se evaluaría con el general'}
                        </p>
                      ) : (
                        suyos.map((formulario) => (
                          <button
                            key={formulario.id}
                            type="button"
                            onClick={() => setAbierto(desdeFormulario(formulario, formulario._count.cycleForms > 0))}
                            className="focus-ring card block w-full p-3 text-left transition-shadow hover:shadow-card-hover"
                          >
                            <span className="block truncate text-sm font-semibold text-ink-900">{formulario.name}</span>
                            <span className="mt-0.5 block text-xs text-ink-500">
                              {totalDeCompetencias(formulario)} competencias{formulario.active ? '' : ' · inactivo'}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {filtrados.map((formulario) => (
                <TarjetaDeModelo
                  key={formulario.id}
                  formulario={formulario}
                  onEditar={() => setAbierto(desdeFormulario(formulario, formulario._count.cycleForms > 0))}
                  onDuplicar={() => setAbierto(desdeFormulario(formulario, true))}
                  onBorrar={() => setBorrando(formulario)}
                />
              ))}
            </div>
          )}
        </>
      )}


      {clasificando ? (
        <ClasificarCargos
          cargos={cargos}
          niveles={niveles}
          onCerrar={() => setClasificando(false)}
          onClasificados={() => {
            void listCatalog('job-titles')
              .then((filas) => setCargos(filas.filter((fila) => fila.active)))
              .catch(() => undefined);
          }}
        />
      ) : null}

      {borrando ? (
        <Modal
          open
          onOpenChange={(valor) => {
            if (!valor) setBorrando(null);
          }}
          icon={Trash2}
          title="Eliminar el modelo"
          description={borrando.name}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setBorrando(null)}>
                Cancelar
              </Button>
              <Button variant="danger" onClick={() => void confirmarBorrado()}>
                Eliminar
              </Button>
            </div>
          }
        >
          <p className="text-sm leading-relaxed text-ink-700">
            Ninguna campaña lo ha usado, así que se puede borrar sin perder evidencia. Las competencias siguen en tu
            biblioteca.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}

/**
 * CLASIFICAR CARGOS EN LOTE (2026-10-15). Se marcan varios y se les pone el mismo nivel de una vez.
 * Por defecto enseña solo los que no tienen nivel, que es lo que falta por hacer.
 */
function ClasificarCargos({
  cargos,
  niveles,
  onCerrar,
  onClasificados,
}: {
  cargos: CatalogRow[];
  niveles: CatalogRow[];
  onCerrar: () => void;
  onClasificados: () => void;
}) {
  const { showToast } = useToast();
  const [soloSinNivel, setSoloSinNivel] = useState(true);
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [nivel, setNivel] = useState(niveles[0]?.id ?? '');
  const [guardando, setGuardando] = useState(false);
  const [hechos, setHechos] = useState<Map<string, string>>(new Map());
  /** El nivel que se propone para cada cargo por su nombre. Se revisa antes de aplicar. */
  const [sugerencias, setSugerencias] = useState<Map<string, string>>(new Map());
  /** La palabra del cargo por la que se sugirio su nivel: se enseña para revisarla. */
  const [porQue, setPorQue] = useState<Map<string, string>>(new Map());

  const nivelDe = (cargo: CatalogRow) => hechos.get(cargo.id) ?? cargo.jobLevelId ?? null;
  const termino = busca.trim().toLowerCase();
  const visibles = cargos.filter(
    (cargo) => (!soloSinNivel || !nivelDe(cargo)) && (!termino || cargo.name.toLowerCase().includes(termino)),
  );
  const todos = visibles.length > 0 && visibles.every((cargo) => marcados.has(cargo.id));

  const alternar = (id: string) =>
    setMarcados((previo) => {
      const nueva = new Set(previo);
      if (nueva.has(id)) nueva.delete(id);
      else nueva.add(id);
      return nueva;
    });

  /*
    SUGERIR POR EL NOMBRE (2026-10-15, pedido del cliente: «analista de gestion humana se sabe que es
    analista»). Se compara la PRIMERA palabra del cargo con la raiz de cada nivel —«Analistas» →
    «analista», «Auxiliares» → «auxiliar», «Directores» → «director»—. Es una propuesta: queda
    marcada y a la vista para revisarla, y lo que no encaja se queda sin marcar.
  */
  /*
    Y LAS FAMILIAS DE PALABRAS (2026-10-21, pedido del cliente: \u00abhay un cargo que se llama Jefe y el
    nivel Jefaturas, y no lo sugiere\u00bb). Ademas de la raiz, dos palabras encajan si comparten las
    primeras CINCO letras (\u00abDirectora\u00bb y \u00abDirectivos\u00bb, \u00abGerente\u00bb y \u00abGerencial\u00bb, \u00abOperario\u00bb y
    \u00abOperativo\u00bb) o si son de la misma familia conocida, aunque sea corta (\u00abJefe\u00bb y \u00abJefatura\u00bb). Con
    menos de cinco letras en comun y sin familia no se sugiere nada: \u00abProfesional\u00bb y \u00abProgramador\u00bb
    comparten tres y no son lo mismo. Sigue siendo una propuesta que se revisa, nunca toca un cargo que
    ya tiene nivel, y dice por que palabra se sugirio.
  */
  const sugerir = () => {
    const normal = (texto: string) =>
      texto
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    const raiz = (palabra: string) => (palabra.endsWith('es') && palabra.length > 5 ? palabra.slice(0, -2) : palabra.endsWith('s') ? palabra.slice(0, -1) : palabra);
    const FAMILIAS = ['jef', 'lider', 'supervis', 'coordin', 'geren', 'direct', 'auxiliar', 'asistent', 'operari', 'operativ', 'analist', 'tecnic', 'profesional', 'especialist', 'conductor', 'practicant', 'aprendiz'];
    const familia = (palabra: string) => FAMILIAS.find((inicio) => palabra.startsWith(inicio)) ?? null;
    const comun = (a: string, b: string) => {
      let i = 0;
      while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
      return i;
    };
    const encajan = (cargo: string, nivel: string) =>
      cargo.length >= 3 &&
      nivel.length >= 3 &&
      (cargo.startsWith(nivel) || nivel.startsWith(cargo) || comun(cargo, nivel) >= 5 || (familia(cargo) !== null && familia(cargo) === familia(nivel))) &&
      // Sin familia, una palabra de 3 letras sola no basta para sugerir.
      (familia(cargo) !== null || Math.min(cargo.length, nivel.length) >= 4);
    const raices = niveles.flatMap((fila) => normal(fila.name).split(/\s+/).map((palabra) => ({ id: fila.id, raiz: raiz(palabra) })));
    const nuevas = new Map<string, string>();
    const motivos = new Map<string, string>();
    for (const cargo of cargos) {
      if (nivelDe(cargo)) continue;
      const original = normal(cargo.name).split(/\s+/)[0] ?? '';
      const primera = raiz(original);
      const encaja = raices.find((candidata) => encajan(primera, candidata.raiz));
      if (encaja) {
        nuevas.set(cargo.id, encaja.id);
        motivos.set(cargo.id, cargo.name.trim().split(/\s+/)[0] ?? original);
      }
    }
    setPorQue(motivos);
    setSugerencias(nuevas);
    setMarcados(new Set(nuevas.keys()));
    setSoloSinNivel(true);
    showToast(
      nuevas.size > 0
        ? { kind: 'success', title: `${nuevas.size} cargos con nivel sugerido`, description: 'Revisa la lista, desmarca lo que no corresponda y aplica.' }
        : { kind: 'danger', title: 'Ningún nombre de cargo encaja con un nivel', description: 'Pon a los niveles nombres como los cargos: Analistas, Auxiliares, Directores…' },
    );
  };

  const asignar = async () => {
    setGuardando(true);
    const ids = [...marcados];
    let bien = 0;
    for (const id of ids) {
      try {
        const elegido = sugerencias.get(id) ?? nivel;
        await updateCatalogRow('job-titles', id, { jobLevelId: elegido });
        bien += 1;
        setHechos((actual) => new Map(actual).set(id, elegido));
      } catch {
        // Se sigue con los demas y se cuenta al final.
      }
    }
    setGuardando(false);
    setMarcados(new Set());
    const conSugerencia = ids.some((id) => sugerencias.has(id));
    setSugerencias(new Map());
    onClasificados();
    const nombre = niveles.find((fila) => fila.id === nivel)?.name ?? '';
    if (bien === ids.length) {
      showToast({ kind: 'success', title: conSugerencia ? `${bien} cargos clasificados` : `${bien} cargos quedaron en «${nombre}»` });
    } else {
      showToast({
        kind: 'danger',
        title: `${bien} de ${ids.length} cargos se clasificaron`,
        description: 'Los demás no se pudieron guardar; inténtalo de nuevo.',
      });
    }
  };

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      size="lg"
      icon={Layers}
      title="Clasificar cargos por nivel"
      description="Marca los cargos y elige su nivel. Decide qué modelo responde quien los ocupa."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-ink-700">Nivel</span>
            <Select aria-label="Nivel para los marcados" className="w-48" value={nivel} onChange={(evento) => setNivel(evento.target.value)}>
              {niveles.map((fila) => (
                <option key={fila.id} value={fila.id}>
                  {fila.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCerrar}>
              Terminar
            </Button>
            <Button disabled={marcados.size === 0 || !nivel} loading={guardando} onClick={() => void asignar()}>
              Asignar a {marcados.size} {marcados.size === 1 ? 'cargo' : 'cargos'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Buscar cargos"
            placeholder="Buscar un cargo"
            className="pl-9"
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-700">
          <input
            type="checkbox"
            checked={soloSinNivel}
            onChange={(evento) => setSoloSinNivel(evento.target.checked)}
            className="h-4 w-4 rounded border-line-strong accent-[var(--brand-primary)]"
          />
          Solo los que no tienen nivel
        </label>
        <Button size="sm" variant="outline" onClick={sugerir} title="Propone el nivel de cada cargo por la primera palabra de su nombre">
          <Sparkles size={14} />
          Sugerir por el nombre
        </Button>
      </div>
      {sugerencias.size > 0 ? (
        <p className="mt-2 rounded-lg bg-info-soft px-3 py-2 text-xs text-info">
          Los marcados con nivel sugerido toman ese nivel al aplicar; los demás marcados, el del selector de abajo.
        </p>
      ) : null}
      <div className="mt-3 max-h-[50vh] overflow-y-auto rounded-xl border border-line">
        {visibles.length === 0 ? (
          <p className="p-6 text-center text-sm text-ink-500">{soloSinNivel ? 'Todos los cargos tienen nivel.' : 'Ningún cargo coincide.'}</p>
        ) : (
          <>
            <label className="flex cursor-pointer items-center gap-3 border-b border-line bg-paper px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink-700">
              <input
                type="checkbox"
                checked={todos}
                onChange={() =>
                  setMarcados((actual) => {
                    const nueva = new Set(actual);
                    for (const cargo of visibles) {
                      if (todos) nueva.delete(cargo.id);
                      else nueva.add(cargo.id);
                    }
                    return nueva;
                  })
                }
                className="h-4 w-4 rounded border-line-strong accent-[var(--brand-primary)]"
              />
              Marcar los {visibles.length} de la lista
            </label>
            <ul className="divide-y divide-line">
              {visibles.map((cargo) => (
                <li key={cargo.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={marcados.has(cargo.id)}
                      onChange={() => alternar(cargo.id)}
                      className="h-4 w-4 rounded border-line-strong accent-[var(--brand-primary)]"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{cargo.name}</span>
                    {sugerencias.has(cargo.id) ? (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
                        style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
                      >
                        sugerido: {niveles.find((fila) => fila.id === sugerencias.get(cargo.id))?.name}
                        {porQue.get(cargo.id) ? <span className="font-normal opacity-80"> · por «{porQue.get(cargo.id)}»</span> : null}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-ink-500">
                        {niveles.find((fila) => fila.id === nivelDe(cargo))?.name ?? 'Sin nivel'}
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}

const VISTAS_DE_MODELOS = [
  { clave: 'tarjetas', rotulo: 'Tarjetas', icono: LayoutGrid },
  { clave: 'lista', rotulo: 'Lista', icono: List },
  { clave: 'niveles', rotulo: 'Por nivel', icono: Columns3 },
] as const;

/** Los colores de la barra de grupos: el principal de la empresa, cada vez mas claro, y el secundario. */
const TONOS_DE_GRUPO = ['var(--brand-primary)', 'var(--brand-accent)', 'color-mix(in srgb, var(--brand-primary) 55%, white)', 'color-mix(in srgb, var(--brand-accent) 55%, white)', 'var(--ink-300)'];

/**
 * LA TARJETA DE UN MODELO, COMO EN UN CRM (2026-10-19, pedido del cliente: «mas informacion
 * importante, con iconos»). Contesta de un vistazo las cuatro preguntas que se hacen al elegir uno:
 *
 *   ¿a quien se le aplica?   las etiquetas de nivel y cargo, o «Modelo general»
 *   ¿que pregunta?           grupos y competencias, y cuanto pesa cada grupo en la nota (la barra)
 *   ¿se ha usado?            en cuantas campañas; si ya se uso, se edita una copia
 *   ¿de donde sale?          si hereda de otro modelo
 */
function TarjetaDeModelo({
  formulario,
  onEditar,
  onDuplicar,
  onBorrar,
}: {
  formulario: Formulario;
  onEditar: () => void;
  onDuplicar: () => void;
  onBorrar: () => void;
}) {
  const general = formulario.jobLevels.length === 0 && formulario.jobTitles.length === 0;
  const usado = formulario._count.cycleForms;
  const pesoTotal = formulario.groups.reduce((suma, grupo) => suma + grupo.weight, 0);
  const cifras: { icono: typeof Layers; valor: number; rotulo: string }[] = [
    { icono: Layers, valor: formulario.groups.length, rotulo: formulario.groups.length === 1 ? 'grupo' : 'grupos' },
    { icono: ListChecks, valor: totalDeCompetencias(formulario), rotulo: 'competencias' },
    { icono: CalendarRange, valor: usado, rotulo: usado === 1 ? 'campaña' : 'campañas' },
  ];

  return (
    <article className={cn('card flex flex-col p-5 transition-shadow duration-150 hover:shadow-card-hover', formulario.active ? '' : 'opacity-75')}>
      <div className="flex items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
          aria-hidden="true"
        >
          <ClipboardList className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-base font-semibold text-ink-900" title={formulario.name}>
            {formulario.name}
          </h3>
          {formulario.base ? (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-500">
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              Hereda de {formulario.base.name}
            </p>
          ) : formulario.description ? (
            <p className="mt-0.5 truncate text-xs text-ink-500">{formulario.description}</p>
          ) : null}
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
          style={formulario.active ? { backgroundColor: 'var(--ok-soft, #e8f5ee)', color: 'var(--ok)' } : { backgroundColor: 'var(--paper)', color: 'var(--ink-500)' }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: formulario.active ? 'var(--ok)' : 'var(--ink-300)' }} />
          {formulario.active ? 'Activo' : 'Inactivo'}
        </span>
      </div>

      {/* A QUIEN SE LE APLICA. */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          Aplica a
        </span>
        {general ? (
          <span className="inline-flex items-center gap-1.5">
            <Etiqueta tono="primario">Modelo general</Etiqueta>
            <Ayuda sobre="el modelo general">
              Lo responde quien <strong>no tiene modelo</strong> para su cargo ni para su nivel. Sirve de red: nadie se queda
              sin evaluar porque a su cargo le falte modelo. Solo puede haber uno por campaña.
            </Ayuda>
          </span>
        ) : (
          <>
            {formulario.jobLevels.map((fila) => (
              <Etiqueta key={fila.jobLevelId} tono="primario">
                {fila.jobLevel.name}
              </Etiqueta>
            ))}
            {formulario.jobTitles.map((fila) => (
              <Etiqueta key={fila.jobTitleId}>{fila.jobTitle.name}</Etiqueta>
            ))}
          </>
        )}
      </div>

      {/* LAS CIFRAS, CON SU ICONO. */}
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {cifras.map(({ icono: Icono, valor, rotulo }) => (
          <div key={rotulo} className="rounded-xl bg-paper px-3 py-2.5">
            <dt className="sr-only">{rotulo}</dt>
            <dd className="flex items-center gap-2">
              <Icono className="h-4 w-4 shrink-0 text-ink-300" aria-hidden="true" />
              <span className="font-display text-lg font-bold leading-none tabular-nums text-ink-900">{valor}</span>
            </dd>
            <p className="mt-1 text-[11px] text-ink-500">{rotulo}</p>
          </div>
        ))}
      </dl>

      {/* CUANTO PESA CADA GRUPO EN LA NOTA: la barra se lee sin leer los numeros. */}
      {formulario.groups.length > 0 && pesoTotal > 0 ? (
        <div className="mt-4">
          <div className="flex h-2 overflow-hidden rounded-full bg-paper" role="img" aria-label="Cuánto pesa cada grupo en la nota">
            {formulario.groups.map((grupo, indice) => (
              <span
                key={grupo.id}
                style={{ width: `${(grupo.weight / pesoTotal) * 100}%`, backgroundColor: TONOS_DE_GRUPO[indice % TONOS_DE_GRUPO.length] }}
                title={`${grupo.name}: ${Math.round((grupo.weight / pesoTotal) * 100)} %`}
              />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {formulario.groups.map((grupo, indice) => (
              <li key={grupo.id} className="flex items-center gap-1.5 text-[11px] text-ink-700">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: TONOS_DE_GRUPO[indice % TONOS_DE_GRUPO.length] }} />
                {grupo.name}
                <span className="tabular-nums text-ink-500">{grupo.weight === 0 ? 'no suma' : `${Math.round((grupo.weight / pesoTotal) * 100)} %`}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {usado > 0 ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-500">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Ya lo usó una campaña: al editarlo se trabaja sobre una copia.
        </p>
      ) : null}

      <div className="mt-auto border-t border-line pt-3 [&:not(:first-child)]:mt-4">
        <AccionesDeModelo formulario={formulario} onEditar={onEditar} onDuplicar={onDuplicar} onBorrar={onBorrar} />
      </div>
    </article>
  );
}

function totalDeCompetencias(formulario: Formulario): number {
  return formulario.groups.length ? formulario.groups.reduce((suma, grupo) => suma + grupo.items.length, 0) : formulario.items.length;
}

function aQuienAplica(formulario: Formulario): string {
  const nombres = [...formulario.jobLevels.map((fila) => fila.jobLevel.name), ...formulario.jobTitles.map((fila) => fila.jobTitle.name)];
  return nombres.length ? nombres.join(', ') : 'Modelo general';
}

/** Editar, duplicar y eliminar, como iconos; eliminar a la derecha y solo si nunca se usó. */
function AccionesDeModelo({
  formulario,
  onEditar,
  onDuplicar,
  onBorrar,
  compacto = false,
}: {
  formulario: Formulario;
  onEditar: () => void;
  onDuplicar: () => void;
  onBorrar: () => void;
  compacto?: boolean;
}) {
  const usado = formulario._count.cycleForms > 0;
  return (
    <div className={cn('flex items-center gap-1', compacto ? 'justify-end' : '')}>
      {compacto ? (
        <Button size="sm" variant="ghost" onClick={onEditar} aria-label={`Editar ${formulario.name}`} title={usado ? 'Editar una copia' : 'Editar'}>
          <Pencil size={14} />
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={onEditar} title={usado ? 'Ya lo usó una campaña: se edita una copia y el original no cambia' : undefined}>
          <Pencil size={14} />
          {usado ? 'Editar una copia' : 'Editar'}
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={onDuplicar} aria-label={`Duplicar ${formulario.name}`} title="Duplicar">
        <Copy size={14} />
      </Button>
      {!usado && formulario._count.derivados === 0 ? (
        <Button size="sm" variant="ghost" className={compacto ? '' : 'ml-auto'} onClick={onBorrar} aria-label={`Eliminar ${formulario.name}`} title="Eliminar">
          <Trash2 size={14} />
        </Button>
      ) : null}
    </div>
  );
}

function Etiqueta({ children, tono }: { children: ReactNode; tono?: 'primario' }) {
  return (
    <span
      className={cn('rounded-full px-2.5 py-0.5 text-xs', tono ? 'font-medium' : 'bg-paper text-ink-700')}
      style={tono ? { backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' } : undefined}
    >
      {children}
    </span>
  );
}

// ─────────────────────────────  EL CONSTRUCTOR  ─────────────────────────────

/**
 * EL CONSTRUCTOR, A PANTALLA COMPLETA DENTRO DE LA APLICACION.
 *
 * Una capa sobre la pantalla, no una ventana nueva del navegador: un modelo de treinta competencias
 * no cabe en un cuadro de dialogo, y quien lo arma necesita el indice a la izquierda para saltar
 * entre grupos sin perder el sitio.
 */
function ConstructorDeModelo({
  inicial,
  formularios,
  competencias,
  niveles,
  cargos,
  onCompetenciasCambiaron,
  onCerrar,
  onGuardado,
}: {
  inicial: ModeloEditable;
  formularios: Formulario[];
  competencias: Competencia[];
  niveles: CatalogRow[];
  cargos: CatalogRow[];
  onCompetenciasCambiaron: (competencias: Competencia[]) => void;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const { showToast } = useToast();
  const [modelo, setModelo] = useState<ModeloEditable>(inicial);
  const [guardando, setGuardando] = useState(false);
  const [editandoGrupo, setEditandoGrupo] = useState<string | 'nuevo' | null>(null);
  const [visibilidad, setVisibilidad] = useState<string | null>(null);
  const [biblioteca, setBiblioteca] = useState<string | null>(null);
  const [creando, setCreando] = useState<{ grupo: string; abierta: boolean } | null>(null);
  const [ajustes, setAjustes] = useState(inicial.id === null && inicial.name === '');

  const porId = useMemo(() => new Map(competencias.map((competencia) => [competencia.id, competencia])), [competencias]);
  const base = modelo.baseFormId ? formularios.find((formulario) => formulario.id === modelo.baseFormId) : null;
  const enBase = new Set(
    (base?.groups.length ? base.groups.flatMap((grupo) => grupo.items) : (base?.items ?? [])).map((item) => item.competencyId),
  );
  const usadas = new Set([...enBase, ...modelo.groups.flatMap((grupo) => grupo.items.map((item) => item.competencyId))]);
  const pesoTotal = modelo.groups.reduce((suma, grupo) => suma + grupo.weight, 0);
  const total = modelo.groups.reduce((suma, grupo) => suma + grupo.items.length, 0);

  const cambiarGrupo = (key: string, cambio: (grupo: GrupoEditable) => GrupoEditable) =>
    setModelo((actual) => ({ ...actual, groups: actual.groups.map((grupo) => (grupo.key === key ? cambio(grupo) : grupo)) }));

  const mover = (key: string, paso: -1 | 1) =>
    setModelo((actual) => {
      const indice = actual.groups.findIndex((grupo) => grupo.key === key);
      const destino = indice + paso;
      if (indice < 0 || destino < 0 || destino >= actual.groups.length) return actual;
      const grupos = [...actual.groups];
      const [sacado] = grupos.splice(indice, 1);
      if (sacado) grupos.splice(destino, 0, sacado);
      return { ...actual, groups: grupos };
    });

  const anadir = (key: string, ids: string[]) =>
    cambiarGrupo(key, (grupo) => ({
      ...grupo,
      items: [
        ...grupo.items,
        ...ids.filter((id) => !usadas.has(id)).map((competencyId) => ({ competencyId, weight: 1 })),
      ],
    }));

  /*
    DUPLICAR UN GRUPO copia su formato —escala, peso, comentario, quien lo califica— y no sus
    competencias: una competencia no puede estar dos veces en el mismo modelo, porque se preguntaria
    dos veces y contaria doble.
  */
  const duplicarGrupo = (grupo: GrupoEditable) =>
    setModelo((actual) => {
      const indice = actual.groups.findIndex((otro) => otro.key === grupo.key);
      const copia = { ...grupo, key: nuevaClave(), name: `${grupo.name} (copia)`.slice(0, 120), items: [] };
      const grupos = [...actual.groups];
      grupos.splice(indice + 1, 0, copia);
      return { ...actual, groups: grupos };
    });

  const guardar = async () => {
    setGuardando(true);
    try {
      await guardarFormulario(modelo.id, {
        name: modelo.name.trim(),
        description: modelo.description.trim() || null,
        instructions: modelo.instructions.trim() || null,
        active: modelo.active,
        baseFormId: modelo.baseFormId,
        jobTitleIds: modelo.jobTitleIds,
        jobLevelIds: modelo.jobLevelIds,
        groups: modelo.groups.map((grupo) => ({
          name: grupo.name.trim(),
          description: grupo.description.trim() || null,
          weight: grupo.weight,
          grades: grupo.grades,
          commentMode: grupo.commentMode,
          perspectives: grupo.perspectives,
          items: grupo.items,
        })),
      });
      onGuardado();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo guardar', description: porQueNoSeGuardo(error) });
    } finally {
      setGuardando(false);
    }
  };

  const vacios = modelo.groups.filter((grupo) => grupo.items.length === 0);
  const motivoSinGuardar =
    modelo.name.trim().length < 3
      ? 'Ponle nombre al modelo'
      : total === 0 && enBase.size === 0
        ? 'Añade al menos una competencia'
        : vacios.length > 0
          ? `«${vacios[0]?.name}» está vacío: añádele competencias o quítalo`
          : null;

  return (
    <div className="card flex h-[calc(100vh-7.5rem)] min-h-[560px] flex-col overflow-hidden" aria-label="Modelo de evaluación">
      {/* La barra: el nombre, a quién aplica y guardar. */}
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6">
        <Button variant="ghost" size="sm" onClick={onCerrar} aria-label="Volver a los modelos sin guardar">
          <ArrowLeft size={16} />
          Modelos
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-base font-semibold text-ink-900">
            {modelo.name.trim() || 'Modelo sin nombre'}
          </p>
          <p className="truncate text-xs text-ink-500">
            {resumenDeAlcance(modelo, niveles, cargos)} · {modelo.groups.length} grupos · {total} competencias
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setAjustes(true)}>
          <Pencil size={14} />
          Editar modelo
        </Button>
        <Button loading={guardando} disabled={motivoSinGuardar !== null} onClick={() => void guardar()} title={motivoSinGuardar ?? undefined}>
          Guardar modelo
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* EL INDICE: grupos y sus competencias, para saltar sin perder el sitio. */}
        <nav className="hidden w-64 shrink-0 overflow-y-auto border-r border-line bg-surface p-4 lg:block" aria-label="Índice del modelo">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">Grupos</p>
          <ul className="mt-2 space-y-3">
            {modelo.groups.map((grupo) => (
              <li key={grupo.key}>
                <a
                  href={`#grupo-${grupo.key}`}
                  className="focus-ring block truncate rounded-lg px-2 py-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
                >
                  {grupo.name}
                </a>
                <ul className="mt-1 space-y-0.5 pl-3">
                  {grupo.items.map((item) => (
                    <li key={item.competencyId} className="truncate text-xs text-ink-500">
                      {porId.get(item.competencyId)?.name ?? 'Competencia'}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setEditandoGrupo('nuevo')}
            className="focus-ring mt-4 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-ink-700 hover:bg-paper"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuevo grupo
          </button>
        </nav>

        {/* EL DOCUMENTO: el modelo tal como lo verá quien califica. */}
        <main className="min-w-0 flex-1 overflow-y-auto bg-paper px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-4">
              <label htmlFor="m-instrucciones" className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                Lo que lee quien califica antes de empezar
              </label>
              <Textarea
                id="m-instrucciones"
                rows={2}
                className="mt-2"
                value={modelo.instructions}
                maxLength={2000}
                onChange={(evento) => setModelo({ ...modelo, instructions: evento.target.value })}
              />
            </div>

            {/*
              CUANTO PESA CADA GRUPO, todo junto (2026-10-15). El peso vivia solo dentro de «Editar» de
              cada grupo y la franja decia «50 % de la nota» sin que se viera de donde salia. El cliente
              pregunto exactamente eso: «¿quien decide eso y desde donde?». Aqui se reparte de una vez y
              se ve el porcentaje que resulta mientras se escribe.
            */}
            {modelo.groups.length > 1 ? (
              <div className="rounded-2xl border border-line bg-surface p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                  Cuánto pesa cada grupo en la nota
                  <Ayuda sobre="el peso de los grupos">
                    Escribe un número por grupo: el porcentaje sale de repartirlos. 30 y 70 dan 30 % y 70 %; 1 y 1 dan 50 %
                    cada uno. Con 0 el grupo se pregunta pero no suma: sirve para algo informativo, como idiomas.
                  </Ayuda>
                </p>
                <ul className="mt-3 space-y-2">
                  {modelo.groups.map((grupo) => (
                    <li key={grupo.key} className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-700">{grupo.name}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        aria-label={`Peso de ${grupo.name}`}
                        value={grupo.weight}
                        onChange={(evento) =>
                          cambiarGrupo(grupo.key, (actual) => ({
                            ...actual,
                            weight: Math.max(0, Math.min(100, Number(evento.target.value) || 0)),
                          }))
                        }
                        className="focus-ring w-20 rounded-lg border border-line bg-surface px-2 py-1 text-right text-sm tabular-nums text-ink-900"
                      />
                      <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums" style={{ color: 'var(--brand-primary)' }}>
                        {pesoTotal > 0 ? `${Math.round((grupo.weight / pesoTotal) * 100)} %` : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
                {pesoTotal === 0 ? <p className="mt-2 text-xs text-warn">Con todo en 0 el modelo no daría nota.</p> : null}
              </div>
            ) : null}

            {base ? (
              <div className="rounded-2xl border border-line bg-surface p-4">
                <p className="flex items-center gap-2 text-sm font-medium text-ink-900">
                  <Lock className="h-4 w-4 text-ink-500" aria-hidden="true" />
                  Hereda los grupos de «{base.name}»
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-500">
                  Van primero en la evaluación, con {enBase.size} competencias. Se cambian en ese modelo, y el cambio
                  llega a todos los que heredan de él en la próxima campaña.
                </p>
              </div>
            ) : null}

            {modelo.groups.map((grupo, indice) => (
              <section key={grupo.key} id={`grupo-${grupo.key}`} className="scroll-mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  style={{ backgroundColor: 'var(--brand-primary)', color: '#ffffff' }}
                >
                  <h3 className="font-display text-sm font-semibold uppercase tracking-[0.06em]">{grupo.name}</h3>
                  <span className="flex items-center gap-2 text-[11px] font-medium opacity-90">
                    {pesoTotal > 0
                      ? grupo.weight === 0
                        ? 'no suma a la nota'
                        : `${Math.round((grupo.weight / pesoTotal) * 100)} % de la nota`
                      : null}
                    <button type="button" onClick={() => mover(grupo.key, -1)} disabled={indice === 0} aria-label="Subir el grupo" className="focus-ring rounded p-0.5 disabled:opacity-40">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => mover(grupo.key, 1)}
                      disabled={indice === modelo.groups.length - 1}
                      aria-label="Bajar el grupo"
                      className="focus-ring rounded p-0.5 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setModelo({ ...modelo, groups: modelo.groups.filter((otro) => otro.key !== grupo.key) })}
                      aria-label={`Quitar el grupo ${grupo.name}`}
                      title="Quitar el grupo"
                      className="focus-ring ml-1 rounded p-0.5 hover:opacity-80"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </div>
                {grupo.description ? (
                  <p className="border-b border-line bg-paper px-4 py-2.5 text-xs leading-relaxed text-ink-700">{grupo.description}</p>
                ) : null}

                {/*
                  LA ESCALA DEL GRUPO, COMO LEYENDA (2026-10-15). Antes eran columnas con cuadros vacios
                  debajo de cada fila, una maqueta que no hacia nada: el cliente pregunto para que
                  servian y se quitaron. La escala se dice una vez, aqui, y quien califica la vera en
                  columnas al evaluar.
                */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2 text-[11px] text-ink-500">
                  <span>Escala:</span>
                  {grupo.grades.map((grado, posicion) => (
                    <span
                      key={`${grado.label}-${posicion}`}
                      className="rounded-md px-2 py-0.5 font-semibold"
                      style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
                    >
                      {grado.label} {grado.value === null ? '· no cuenta' : `· ${grado.value}`}
                    </span>
                  ))}
                  <span className="ml-auto">Califican: {grupo.perspectives.map((perspectiva) => PERSPECTIVAS[perspectiva].label).join(' · ')}</span>
                </div>

                {grupo.items.length === 0 ? (
                  <p className="px-4 py-5 text-center text-sm text-ink-500">
                    Sin competencias todavía. Tráelas de la biblioteca o crea una nueva.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {grupo.items.map((item, posicion) => {
                      const competencia = porId.get(item.competencyId);
                      const abierta = competencia?.scale === 'TEXT_ONLY';
                      return (
                        <li key={item.competencyId} className="flex items-start gap-3 px-4 py-3">
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--brand-primary)' }}>
                              {abierta ? <MessageSquareText className="h-4 w-4 shrink-0" aria-label="Pregunta abierta" /> : null}
                              {competencia?.name ?? 'Competencia'}
                            </p>
                            {competencia?.description ? (
                              <p className="mt-0.5 text-xs leading-relaxed text-ink-700">{competencia.description}</p>
                            ) : null}
                            <div className="mt-2 text-xs text-ink-500">
                              {abierta ? (
                                <span>Pregunta abierta: se responde escribiendo y no suma a la nota.</span>
                              ) : (
                                /*
                                  LA IMPORTANCIA DEL INDICADOR, COMO CINCO PUNTOS (2026-10-15). Dentro de su
                                  grupo, un indicador con 3 cuenta el triple que uno con 1.
                                */
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium text-ink-700">Importancia</span>
                                  <span role="radiogroup" aria-label={`Importancia de ${competencia?.name ?? 'la competencia'}`} className="flex gap-1">
                                    {[1, 2, 3, 4, 5].map((peso) => (
                                      <button
                                        key={peso}
                                        type="button"
                                        role="radio"
                                        aria-checked={item.weight === peso}
                                        aria-label={`${peso}`}
                                        title={peso === 1 ? 'Normal' : `Cuenta ${peso} veces más que una normal`}
                                        onClick={() =>
                                          cambiarGrupo(grupo.key, (actual) => ({
                                            ...actual,
                                            items: actual.items.map((otro) => (otro.competencyId === item.competencyId ? { ...otro, weight: peso } : otro)),
                                          }))
                                        }
                                        className="focus-ring h-4 w-4 rounded-full border transition-transform duration-150 hover:scale-110"
                                        style={
                                          peso <= item.weight
                                            ? { backgroundColor: 'var(--brand-primary)', borderColor: 'var(--brand-primary)' }
                                            : { borderColor: 'var(--line-strong)' }
                                        }
                                      />
                                    ))}
                                  </span>
                                  <span className="text-ink-700">{item.weight === 1 ? 'normal' : `cuenta ${item.weight} veces más`}</span>
                                </span>
                              )}
                            </div>
                          </div>
                          {/* LAS ACCIONES DE LA FILA, en su propia columna: no se mueven aunque el texto crezca. */}
                          <div className="flex shrink-0 items-center gap-0.5 text-ink-500">
                            <button
                              type="button"
                              disabled={posicion === 0}
                              onClick={() =>
                                cambiarGrupo(grupo.key, (actual) => {
                                  const items = [...actual.items];
                                  [items[posicion - 1], items[posicion]] = [items[posicion]!, items[posicion - 1]!];
                                  return { ...actual, items };
                                })
                              }
                              className="focus-ring rounded p-1.5 hover:bg-paper hover:text-ink-900 disabled:opacity-30"
                              aria-label={`Subir ${competencia?.name ?? 'competencia'}`}
                              title="Subir"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={posicion === grupo.items.length - 1}
                              onClick={() =>
                                cambiarGrupo(grupo.key, (actual) => {
                                  const items = [...actual.items];
                                  [items[posicion + 1], items[posicion]] = [items[posicion]!, items[posicion + 1]!];
                                  return { ...actual, items };
                                })
                              }
                              className="focus-ring rounded p-1.5 hover:bg-paper hover:text-ink-900 disabled:opacity-30"
                              aria-label={`Bajar ${competencia?.name ?? 'competencia'}`}
                              title="Bajar"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                cambiarGrupo(grupo.key, (actual) => ({
                                  ...actual,
                                  items: actual.items.filter((otro) => otro.competencyId !== item.competencyId),
                                }))
                              }
                              className="focus-ring ml-1 rounded p-1.5 hover:bg-paper hover:text-danger"
                              aria-label={`Quitar ${competencia?.name ?? 'competencia'}`}
                              title="Quitar del modelo"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* LAS ACCIONES DEL GRUPO, debajo de él: es donde se buscan al terminar de leerlo. */}
                <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-line bg-paper px-2 py-1.5 text-xs">
                  <AccionDeGrupo icon={Pencil} onClick={() => setEditandoGrupo(grupo.key)}>
                    Editar
                  </AccionDeGrupo>
                  <AccionDeGrupo icon={Copy} onClick={() => duplicarGrupo(grupo)} title="Copia la escala, el peso y la visibilidad; las competencias no se repiten en un modelo">
                    Duplicar
                  </AccionDeGrupo>
                  <AccionDeGrupo icon={BookOpen} onClick={() => setBiblioteca(grupo.key)}>
                    Biblioteca
                  </AccionDeGrupo>
                  <AccionDeGrupo icon={Plus} onClick={() => setCreando({ grupo: grupo.key, abierta: false })}>
                    Nuevo indicador
                  </AccionDeGrupo>
                  <AccionDeGrupo icon={MessageSquareText} onClick={() => setCreando({ grupo: grupo.key, abierta: true })}>
                    Nueva pregunta abierta
                  </AccionDeGrupo>
                  <AccionDeGrupo icon={Eye} onClick={() => setVisibilidad(grupo.key)}>
                    Visibilidad
                  </AccionDeGrupo>
                </div>
              </section>
            ))}

            <button
              type="button"
              onClick={() => setEditandoGrupo('nuevo')}
              className="focus-ring flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-surface py-4 text-sm font-medium text-ink-700 hover:bg-paper"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nuevo grupo
            </button>
          </div>
        </main>
      </div>

      {ajustes ? (
        <AjustesDelModelo
          modelo={modelo}
          formularios={formularios}
          niveles={niveles}
          cargos={cargos}
          onCerrar={() => setAjustes(false)}
          onCambiar={(cambio) => {
            setModelo({ ...modelo, ...cambio });
            setAjustes(false);
          }}
        />
      ) : null}

      {editandoGrupo ? (
        <DatosDelGrupo
          grupo={editandoGrupo === 'nuevo' ? null : (modelo.groups.find((grupo) => grupo.key === editandoGrupo) ?? null)}
          onCerrar={() => setEditandoGrupo(null)}
          otros={modelo.groups.filter((grupo) => grupo.key !== editandoGrupo).map((grupo) => grupo.name)}
          pesoDeLosDemas={modelo.groups.filter((grupo) => grupo.key !== editandoGrupo).reduce((suma, grupo) => suma + grupo.weight, 0)}
          posicion={editandoGrupo === 'nuevo' ? modelo.groups.length : Math.max(0, modelo.groups.findIndex((grupo) => grupo.key === editandoGrupo))}
          onGuardar={(datos, lugar) => {
            setModelo((actual) => {
              const existente = actual.groups.find((grupo) => grupo.key === editandoGrupo);
              const editado: GrupoEditable = existente ? { ...existente, ...datos } : { ...datos, key: nuevaClave(), items: [] };
              const resto = actual.groups.filter((grupo) => grupo.key !== editandoGrupo);
              resto.splice(Math.min(lugar, resto.length), 0, editado);
              return { ...actual, groups: resto };
            });
            setEditandoGrupo(null);
          }}
        />
      ) : null}

      {visibilidad ? (
        <VisibilidadDelGrupo
          actual={modelo.groups.find((grupo) => grupo.key === visibilidad)?.perspectives ?? []}
          onCerrar={() => setVisibilidad(null)}
          onGuardar={(perspectives) => {
            cambiarGrupo(visibilidad, (grupo) => ({ ...grupo, perspectives }));
            setVisibilidad(null);
          }}
        />
      ) : null}

      {biblioteca ? (
        <Biblioteca
          competencias={competencias}
          formularios={formularios.filter((formulario) => formulario.id !== modelo.id)}
          usadas={usadas}
          onCerrar={() => setBiblioteca(null)}
          onCompetenciasCambiaron={onCompetenciasCambiaron}
          onAnadir={(ids) => {
            anadir(biblioteca, ids);
            setBiblioteca(null);
          }}
        />
      ) : null}

      {creando ? (
        <NuevaCompetencia
          abierta={creando.abierta}
          onCerrar={() => setCreando(null)}
          onCreada={(competencia) => {
            onCompetenciasCambiaron([...competencias, competencia]);
            cambiarGrupo(creando.grupo, (grupo) => ({
              ...grupo,
              items: [...grupo.items, { competencyId: competencia.id, weight: 1 }],
            }));
            setCreando(null);
          }}
        />
      ) : null}
    </div>
  );
}

function AccionDeGrupo({
  icon: Icon,
  onClick,
  title,
  derecha = false,
  children,
}: {
  icon: typeof Plus;
  /** Lo que borra va aparte, a la derecha: lejos de las acciones que se usan a cada rato. */
  derecha?: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'focus-ring flex items-center gap-1 rounded-md px-2 py-1 transition-colors duration-150 hover:bg-surface',
        derecha ? 'ml-auto text-ink-500 hover:text-danger' : 'text-ink-700 hover:text-ink-900',
      )}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      {children}
    </button>
  );
}

function resumenDeAlcance(modelo: ModeloEditable, niveles: CatalogRow[], cargos: CatalogRow[]): string {
  const nombres = [
    ...modelo.jobLevelIds.map((id) => niveles.find((nivel) => nivel.id === id)?.name),
    ...modelo.jobTitleIds.map((id) => cargos.find((cargo) => cargo.id === id)?.name),
  ].filter(Boolean);
  return nombres.length === 0 ? 'General' : nombres.join(', ');
}

function porQueNoSeGuardo(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  switch (error.code) {
    case 'FORM_IN_USE':
      return 'Una campaña abierta o cerrada ya usa este modelo. Duplícalo y edita la copia: el original sigue diciendo lo que decía.';
    case 'COMPETENCY_IN_BASE':
      return 'Una de las competencias ya viene del modelo del que hereda. Quítala de aquí.';
    case 'BASE_CHAIN':
      return 'El modelo elegido como base hereda a su vez de otro. Solo se hereda un nivel.';
    case 'IS_ALREADY_BASE':
      return 'De este modelo heredan otros, así que no puede heredar él también.';
    default:
      return motivoDelError(error);
  }
}

// ─────────────────────────────  AJUSTES: NOMBRE Y A QUIÉN APLICA  ─────────────────────────────

function AjustesDelModelo({
  modelo,
  formularios,
  niveles,
  cargos,
  onCerrar,
  onCambiar,
}: {
  modelo: ModeloEditable;
  formularios: Formulario[];
  niveles: CatalogRow[];
  cargos: CatalogRow[];
  onCerrar: () => void;
  onCambiar: (cambio: Partial<ModeloEditable>) => void;
}) {
  const [datos, setDatos] = useState({
    name: modelo.name,
    description: modelo.description,
    active: modelo.active,
    baseFormId: modelo.baseFormId,
    jobLevelIds: modelo.jobLevelIds,
    jobTitleIds: modelo.jobTitleIds,
  });
  const [buscaCargo, setBuscaCargo] = useState('');
  const bases = formularios.filter((formulario) => formulario.id !== modelo.id && !formulario.baseFormId);
  const termino = buscaCargo.trim().toLowerCase();
  const cargosVisibles = cargos.filter(
    (cargo) => datos.jobTitleIds.includes(cargo.id) || !termino || cargo.name.toLowerCase().includes(termino),
  );
  const alternar = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((otro) => otro !== id) : [...lista, id]);

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      size="lg"
      icon={Layers}
      title="Editar modelo"
      description="Cada persona responde el modelo de su cargo; si su cargo no tiene uno, el de su nivel; si tampoco, el general."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button disabled={datos.name.trim().length < 3} onClick={() => onCambiar(datos)}>
            Aplicar
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field htmlFor="m-nombre" label="Nombre del modelo" required>
          <Input
            id="m-nombre"
            value={datos.name}
            maxLength={120}
            placeholder="Auxiliares y operativos"
            onChange={(evento) => setDatos({ ...datos, name: evento.target.value })}
          />
        </Field>
        <Field htmlFor="m-desc" label="Descripción" hint="Para quien administra. No la ve quien califica.">
          <Input id="m-desc" value={datos.description} maxLength={500} onChange={(evento) => setDatos({ ...datos, description: evento.target.value })} />
        </Field>

        <Field htmlFor={`m-nivel-${niveles[0]?.id ?? ''}`} label="Niveles de cargo" hint="Lo normal: un modelo por línea de cargos.">
          {niveles.length === 0 ? (
            <p className="text-sm text-ink-500">No hay niveles creados. Se crean en Configuración → Niveles de cargo.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {niveles.map((nivel) => {
                const activo = datos.jobLevelIds.includes(nivel.id);
                return (
                  <label
                    key={nivel.id}
                    className={cn('flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm', activo ? '' : 'border-line text-ink-700')}
                    style={activo ? { borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' } : undefined}
                  >
                    <input
                      id={`m-nivel-${nivel.id}`}
                      type="checkbox"
                      className="sr-only"
                      checked={activo}
                      onChange={() => setDatos({ ...datos, jobLevelIds: alternar(datos.jobLevelIds, nivel.id) })}
                    />
                    {nivel.name}
                  </label>
                );
              })}
            </div>
          )}
        </Field>

        <details className="group rounded-xl border border-line" open={datos.jobTitleIds.length > 0}>
          <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-ink-900">
            <span>
              Cargos con modelo propio{datos.jobTitleIds.length > 0 ? ` (${datos.jobTitleIds.length})` : ''}
              <span className="block text-xs font-normal text-ink-500">Solo la excepción: el cargo manda sobre su nivel.</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-500 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="px-4 pb-4">
        <Field htmlFor="m-busca-cargo" label="Buscar y marcar cargos">
          <div className="space-y-2 rounded-xl border border-line p-3">
            <Input id="m-busca-cargo" type="search" placeholder="Buscar un cargo" value={buscaCargo} onChange={(evento) => setBuscaCargo(evento.target.value)} />
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {cargosVisibles.map((cargo) => (
                <label key={cargo.id} className="flex cursor-pointer items-center gap-2 text-sm text-ink-900">
                  <input
                    type="checkbox"
                    checked={datos.jobTitleIds.includes(cargo.id)}
                    onChange={() => setDatos({ ...datos, jobTitleIds: alternar(datos.jobTitleIds, cargo.id) })}
                    className="h-4 w-4 rounded border-line-strong accent-[var(--brand-primary)]"
                  />
                  {cargo.name}
                  {cargo.jobLevel ? <span className="text-xs text-ink-500">· {cargo.jobLevel.name}</span> : null}
                </label>
              ))}
            </div>
          </div>
        </Field>
          </div>
        </details>

        <Field
          htmlFor="m-base"
          label="Hereda los grupos de"
          ayuda="Para las competencias que son iguales para todos —los valores de la empresa—. Se arma un modelo «Comunes» con ellas, y los modelos de cada línea dicen «hereda de Comunes» y añaden solo lo suyo. Al evaluar, primero salen las comunes y después las de la línea. Cambiar algo en «Comunes» lo cambia en todos los que heredan, desde la próxima campaña. Si cada modelo tiene sus propios valores, no hace falta."
        >
          <Select id="m-base" value={datos.baseFormId ?? ''} onChange={(evento) => setDatos({ ...datos, baseFormId: evento.target.value || null })}>
            <option value="">No hereda de ninguno</option>
            {bases.map((formulario) => (
              <option key={formulario.id} value={formulario.id}>
                {formulario.name}
              </option>
            ))}
          </Select>
        </Field>

        <div className="flex items-center gap-3 rounded-xl bg-paper px-4 py-3">
          <button
            type="button"
            role="switch"
            aria-checked={datos.active}
            aria-label="Modelo activo"
            onClick={() => setDatos({ ...datos, active: !datos.active })}
            className="focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150"
            style={{ backgroundColor: datos.active ? 'var(--ok)' : 'var(--line-strong)' }}
          >
            <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-150', datos.active ? 'left-[22px]' : 'left-0.5')} />
          </button>
          <span className="text-sm font-semibold" style={{ color: datos.active ? 'var(--ok)' : 'var(--ink-500)' }}>
            {datos.active ? 'Activo' : 'Inactivo'}
          </span>
          <Ayuda sobre="activo o inactivo">
            <strong>Activo:</strong> se ofrece al crear una campaña. <strong>Inactivo:</strong> deja de ofrecerse, pero no se
            borra: las campañas que ya lo usaron siguen leyéndose igual. Se usa para retirar el modelo de un año sin
            perderlo.
          </Ayuda>
        </div>
      </div>
    </Modal>
  );
}

// ─────────────────────────────  DATOS DEL GRUPO  ─────────────────────────────

/**
 * LOS DATOS DEL GRUPO, en el orden en que se piensan (2026-10-15, revisado con el cliente):
 * nombre, descripcion, posicion, LA ESCALA GRAFICA y por ultimo el comentario y el peso.
 *
 * La escala va arriba y a la vista, como una tabla de dos filas —titulo del grado encima, puntaje
 * debajo—, que es exactamente como se vera al calificar: una columna por grado. La primera version la
 * ponia al final de la ventana y habia que desplazarse para encontrarla; el cliente no la vio.
 *
 * El puntaje admite «NA»: ese grado se puede marcar y no cuenta en la nota.
 */
const ESCALAS_SUGERIDAS: { clave: string; nombre: string; grados: Grado[] }[] = [
  { clave: 'cuatro', nombre: 'Insuficiente · Regular · Bueno · Excelente', grados: GRADOS_POR_DEFECTO },
  {
    clave: 'cinco',
    nombre: 'Cinco niveles (muy por debajo a sobresaliente)',
    grados: [
      { label: 'Muy por debajo', value: 0 },
      { label: 'Por debajo', value: 25 },
      { label: 'Esperado', value: 50 },
      { label: 'Por encima', value: 75 },
      { label: 'Sobresaliente', value: 100 },
    ],
  },
  {
    clave: 'cumple',
    nombre: 'Cumple · No cumple',
    grados: [
      { label: 'No cumple', value: 0 },
      { label: 'Cumple', value: 100 },
    ],
  },
];

function DatosDelGrupo({
  grupo,
  otros,
  pesoDeLosDemas,
  posicion,
  onCerrar,
  onGuardar,
}: {
  grupo: GrupoEditable | null;
  /** Los nombres de los demas grupos, en orden: para elegir detras de cual va este. */
  otros: string[];
  /** La suma de los pesos de los demas grupos: con ella se dice cuanto vale este. */
  pesoDeLosDemas: number;
  /** Cuantos grupos van delante de este (0 = primero). */
  posicion: number;
  onCerrar: () => void;
  onGuardar: (datos: Omit<GrupoEditable, 'key' | 'items'>, posicion: number) => void;
}) {
  const [datos, setDatos] = useState<Omit<GrupoEditable, 'key' | 'items'>>(
    grupo ?? {
      name: '',
      description: '',
      weight: 1,
      grades: GRADOS_POR_DEFECTO,
      commentMode: 'OPTIONAL',
      perspectives: ['SELF', 'MANAGER'],
    },
  );
  const [lugar, setLugar] = useState(posicion);
  // Lo que se escribe en cada puntaje, tal cual: «NA», «7», «» mientras se teclea.
  const [puntajes, setPuntajes] = useState<string[]>(() => datos.grades.map((grado) => (grado.value === null ? 'NA' : String(grado.value))));

  const ponerGrados = (grados: Grado[]) => {
    setDatos({ ...datos, grades: grados });
    setPuntajes(grados.map((grado) => (grado.value === null ? 'NA' : String(grado.value))));
  };

  const cambiarCantidad = (cantidad: number) => {
    // Se reparten de 0 a 100 en pasos iguales; los titulos que ya habia se conservan.
    ponerGrados(
      Array.from({ length: cantidad }, (_, indice) => ({
        label: datos.grades[indice]?.label ?? `Grado ${indice + 1}`,
        value: cantidad === 1 ? 100 : Math.round((indice / (cantidad - 1)) * 100),
      })),
    );
  };

  const cambiarTitulo = (indice: number, label: string) =>
    setDatos({ ...datos, grades: datos.grades.map((grado, posicionGrado) => (posicionGrado === indice ? { ...grado, label } : grado)) });

  const cambiarPuntaje = (indice: number, texto: string) => {
    const nuevos = puntajes.map((actual, posicionGrado) => (posicionGrado === indice ? texto : actual));
    setPuntajes(nuevos);
    const limpio = texto.trim().toUpperCase();
    const value = limpio === 'NA' ? null : Math.max(0, Math.min(100, Math.round(Number(limpio))));
    if (limpio === 'NA' || (limpio !== '' && !Number.isNaN(Number(limpio)))) {
      setDatos({ ...datos, grades: datos.grades.map((grado, posicionGrado) => (posicionGrado === indice ? { ...grado, value } : grado)) });
    }
  };

  const titulos = datos.grades.map((grado) => grado.label.trim().toLowerCase());
  const puntajeMalo = puntajes.some((texto) => {
    const limpio = texto.trim().toUpperCase();
    return limpio !== 'NA' && (limpio === '' || Number.isNaN(Number(limpio)) || Number(limpio) < 0 || Number(limpio) > 100);
  });
  const problema =
    datos.name.trim().length < 2
      ? 'Ponle nombre al grupo'
      : titulos.some((titulo) => !titulo)
        ? 'Cada grado necesita su título'
        : new Set(titulos).size !== titulos.length
          ? 'Dos grados con el mismo título no se distinguen al calificar'
          : puntajeMalo
            ? 'Cada puntaje va entre 0 y 100, o NA'
            : datos.grades.every((grado) => grado.value === null)
              ? 'Al menos un grado tiene que tener puntaje'
              : null;
  const sugerida = ESCALAS_SUGERIDAS.find(
    (escala) => JSON.stringify(escala.grados) === JSON.stringify(datos.grades),
  )?.clave;

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      size="lg"
      icon={Info}
      title={grupo ? 'Datos del grupo' : 'Nuevo grupo'}
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-warn">{problema ?? ''}</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button disabled={problema !== null} onClick={() => onGuardar({ ...datos, name: datos.name.trim() }, lugar)}>
              Aceptar
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <Input
          aria-label="Nombre del grupo"
          value={datos.name}
          maxLength={120}
          placeholder="Nombre del grupo, p. ej. VALORES ORGANIZACIONALES"
          onChange={(evento) => setDatos({ ...datos, name: evento.target.value })}
        />
        <Textarea
          aria-label="Descripción del grupo"
          rows={3}
          value={datos.description}
          maxLength={1000}
          placeholder="Descripción que lee quien califica, p. ej. «Valores comunes para todas las personas que forman parte de la organización»."
          onChange={(evento) => setDatos({ ...datos, description: evento.target.value })}
        />

        <div className="flex items-center gap-3">
          <label htmlFor="g-posicion" className="w-20 shrink-0 text-sm font-medium text-ink-900">
            Posición
          </label>
          <Select id="g-posicion" value={lugar} onChange={(evento) => setLugar(Number(evento.target.value))}>
            <option value={0}>Primero</option>
            {otros.map((nombre, indice) => (
              <option key={`${nombre}-${indice}`} value={indice + 1}>
                Después de «{nombre}»
              </option>
            ))}
          </Select>
        </div>

        {/* LA ESCALA GRAFICA, como se verá al calificar: una columna por grado. */}
        <div className="rounded-xl border border-line">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <span className="flex shrink-0 items-end gap-1" aria-hidden="true">
              {[0, 1, 2].map((columna) => (
                <span key={columna} className="flex flex-col gap-0.5">
                  <span className="h-1 w-4 rounded-sm" style={{ backgroundColor: 'var(--line-strong)' }} />
                  <span
                    className="h-3.5 w-4 rounded-sm border"
                    style={columna === 1 ? { borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' } : { borderColor: 'var(--line-strong)' }}
                  />
                </span>
              ))}
            </span>
            <span className="text-sm font-semibold text-ink-900">Escala gráfica</span>
            <Select
              aria-label="Escala sugerida"
              className="ml-auto w-full sm:w-80"
              value={sugerida ?? ''}
              onChange={(evento) => {
                const elegida = ESCALAS_SUGERIDAS.find((escala) => escala.clave === evento.target.value);
                if (elegida) ponerGrados(elegida.grados);
              }}
            >
              <option value="">Personalizada</option>
              {ESCALAS_SUGERIDAS.map((escala) => (
                <option key={escala.clave} value={escala.clave}>
                  {escala.nombre}
                </option>
              ))}
            </Select>
          </div>

          <div className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink-900">Título y puntuación de cada grado</p>
              <label className="flex items-center gap-2 text-sm text-ink-700">
                Número de grados
                <select
                  value={datos.grades.length}
                  onChange={(evento) => cambiarCantidad(Number(evento.target.value))}
                  className="focus-ring rounded-lg border border-line bg-surface px-2 py-1 text-sm"
                >
                  {[2, 3, 4, 5, 6, 7].map((cantidad) => (
                    <option key={cantidad} value={cantidad}>
                      {cantidad}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[420px] table-fixed border-collapse text-center">
                <tbody>
                  <tr>
                    {datos.grades.map((grado, indice) => (
                      <td key={`t-${indice}`} className="border-b border-line px-1 pb-1">
                        <input
                          aria-label={`Título del grado ${indice + 1}`}
                          value={grado.label}
                          maxLength={40}
                          onChange={(evento) => cambiarTitulo(indice, evento.target.value)}
                          className="focus-ring w-full rounded-md border border-transparent bg-transparent px-1 py-1.5 text-center text-sm text-ink-700 hover:border-line"
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    {puntajes.map((texto, indice) => (
                      <td key={`p-${indice}`} className="px-1 pt-1">
                        <input
                          aria-label={`Puntaje de ${datos.grades[indice]?.label || `el grado ${indice + 1}`}`}
                          value={texto}
                          maxLength={3}
                          inputMode="numeric"
                          onChange={(evento) => cambiarPuntaje(indice, evento.target.value)}
                          className="focus-ring w-full rounded-md border border-line bg-surface px-1 py-1.5 text-center text-sm tabular-nums text-ink-900"
                        />
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 rounded-lg bg-info-soft px-3 py-2 text-xs text-info">
              Valor numérico entre 0 y 100, p. ej. «50», o bien <strong>NA</strong> si corresponde al valor <strong>No aplica</strong>{' '}
              (se puede marcar y no cuenta en la nota).
            </p>
          </div>
        </div>

        {/*
          EL COMENTARIO, COMO TRES BOTONES (2026-10-15, pedido del cliente): se ve de un vistazo que
          opciones hay y cual esta elegida, sin abrir un desplegable para descubrirlo.
        */}
        <div>
          <p className="text-sm font-medium text-ink-900">Comentario que justifica cada respuesta</p>
          <div role="radiogroup" aria-label="Comentario que justifica cada respuesta" className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                ['OFF', MessageSquareOff, 'No se pide', 'Solo se marca el grado'],
                ['OPTIONAL', MessageSquare, 'Opcional', 'Quien califica decide'],
                ['REQUIRED', MessageSquareWarning, 'Obligatorio', 'No se entrega sin él'],
              ] as const
            ).map(([modo, Icono, titulo, detalle]) => {
              const activo = datos.commentMode === modo;
              return (
                <button
                  key={modo}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  onClick={() => setDatos({ ...datos, commentMode: modo })}
                  className={cn('focus-ring flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition-colors duration-150', activo ? '' : 'border-line hover:border-line-strong')}
                  style={activo ? { borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' } : undefined}
                >
                  <Icono className="h-5 w-5" style={{ color: activo ? 'var(--brand-primary)' : 'var(--ink-500)' }} aria-hidden="true" />
                  <span className="text-sm font-semibold" style={activo ? { color: 'var(--brand-primary)' } : undefined}>
                    {titulo}
                  </span>
                  <span className="text-[11px] leading-tight text-ink-500">{detalle}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/*
          EL PESO, CON SU EFECTO A LA VISTA (2026-10-15). El cliente pregunto «¿para que es?»: un numero
          suelto no lo explica. Se dice que hace y cuanto vale este grupo con lo escrito.
        */}
        <div className="rounded-xl bg-paper p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="g-peso" className="text-sm font-medium text-ink-900">
              Peso en la nota
            </label>
            <Input
              id="g-peso"
              type="number"
              min={0}
              max={100}
              className="w-24"
              value={datos.weight}
              onChange={(evento) => setDatos({ ...datos, weight: Math.max(0, Math.min(100, Number(evento.target.value) || 0)) })}
            />
            <span className="text-sm font-semibold" style={{ color: 'var(--brand-primary)' }}>
              {datos.weight === 0
                ? 'Se pregunta, pero no suma a la nota'
                : pesoDeLosDemas + datos.weight > 0
                  ? `Este grupo vale ${Math.round((datos.weight / (pesoDeLosDemas + datos.weight)) * 100)} % de la nota`
                  : null}
            </span>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-500">
            Cuánto cuenta este grupo frente a los demás.
            <Ayuda sobre="el peso en la nota">
              Ejemplo: valores con 30 y competencias laborales con 70 hacen que valores sea el 30 % de la nota. Si todos
              los grupos tienen el mismo número, pesan igual. Con 0 se pregunta y no suma.
            </Ayuda>
          </p>
        </div>
      </div>
    </Modal>
  );
}

// ─────────────────────────────  VISIBILIDAD  ─────────────────────────────

/**
 * QUIEN CALIFICA ESTE GRUPO. Los objetivos, por ejemplo, suele calificarlos solo el jefe; los valores,
 * todos. Hoy la campaña genera sola la autoevaluacion y la del jefe (180°); pares, colaboradores y
 * clientes se asignan a mano desde la campaña, y con esto ya saben que grupos les tocan.
 */
function VisibilidadDelGrupo({
  actual,
  onCerrar,
  onGuardar,
}: {
  actual: Perspectiva[];
  onCerrar: () => void;
  onGuardar: (perspectivas: Perspectiva[]) => void;
}) {
  const [elegidas, setElegidas] = useState<Perspectiva[]>(actual);
  const orden: { perspectiva: Perspectiva; grados: string }[] = [
    { perspectiva: 'SELF', grados: '' },
    { perspectiva: 'MANAGER', grados: '90°' },
    { perspectiva: 'PEER', grados: '180°' },
    { perspectiva: 'DIRECT_REPORT', grados: '270°' },
    { perspectiva: 'CLIENT', grados: '360°' },
  ];

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      icon={Eye}
      title="Visibilidad del grupo"
      description="Quién califica este grupo. Quien no lo tenga marcado no lo ve al evaluar."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button disabled={elegidas.length === 0} onClick={() => onGuardar(elegidas)}>
            Guardar
          </Button>
        </div>
      }
    >
      <ul className="divide-y divide-line">
        {orden.map(({ perspectiva, grados }) => {
          const activa = elegidas.includes(perspectiva);
          const info = PERSPECTIVAS[perspectiva];
          return (
            <li key={perspectiva} className="flex items-center gap-3 py-3">
              <span className="w-10 shrink-0 text-right font-display text-sm text-ink-300">{grados}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold uppercase tracking-wide text-ink-900">{info.label}</span>
                <span className="block text-xs text-ink-500">
                  {info.pregunta}
                  {info.anonima ? ' · anónimo para la persona evaluada' : ''}
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={activa}
                aria-label={info.label}
                onClick={() => setElegidas(activa ? elegidas.filter((otra) => otra !== perspectiva) : [...elegidas, perspectiva])}
                className="focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150"
                style={{ backgroundColor: activa ? 'var(--brand-primary)' : 'var(--line-strong)' }}
              >
                <span
                  className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-150', activa ? 'left-[22px]' : 'left-0.5')}
                />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 rounded-xl bg-paper px-3.5 py-2.5 text-xs leading-relaxed text-ink-700">
        En esta etapa la campaña genera sola la autoevaluación y la del jefe inmediato. Pares, colaboradores y
        clientes se asignan a mano desde la campaña.
      </p>
    </Modal>
  );
}

// ─────────────────────────────  BIBLIOTECA  ─────────────────────────────

type Origen = 'plataforma' | 'mia' | 'modelos';

/**
 * TRAER COMPETENCIAS: de la biblioteca de la plataforma, de la propia, o de otro modelo.
 *
 * La de la plataforma se COPIA a la propia al añadirla —desde ese momento es de la empresa y se
 * edita como se quiera—. «De otro modelo» es la forma rapida de armar el modelo 12 a partir del 11.
 */
function Biblioteca({
  competencias,
  formularios,
  usadas,
  onCerrar,
  onCompetenciasCambiaron,
  onAnadir,
}: {
  competencias: Competencia[];
  formularios: Formulario[];
  usadas: Set<string>;
  onCerrar: () => void;
  onCompetenciasCambiaron: (competencias: Competencia[]) => void;
  onAnadir: (ids: string[]) => void;
}) {
  const { showToast } = useToast();
  const [origen, setOrigen] = useState<Origen>(competencias.length > 0 ? 'mia' : 'plataforma');
  const [busca, setBusca] = useState('');
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [trayendo, setTrayendo] = useState(false);
  const termino = busca.trim().toLowerCase();
  const coincide = (texto: string) => !termino || texto.toLowerCase().includes(termino);

  const codigosPropios = new Set(competencias.map((competencia) => competencia.code));
  const usadaPorCodigo = (code: string) => {
    const propia = competencias.find((competencia) => competencia.code === code);
    return propia ? usadas.has(propia.id) : false;
  };

  const alternar = (clave: string) =>
    setElegidas((actual) => {
      const nueva = new Set(actual);
      if (nueva.has(clave)) nueva.delete(clave);
      else nueva.add(clave);
      return nueva;
    });

  const cambiarOrigen = (nuevo: Origen) => {
    setOrigen(nuevo);
    setElegidas(new Set());
  };

  const anadir = async () => {
    if (origen !== 'plataforma') {
      onAnadir([...elegidas]);
      return;
    }
    setTrayendo(true);
    try {
      const traidas = await importarDeBiblioteca([...elegidas]);
      const porId = new Map(competencias.map((competencia) => [competencia.id, competencia]));
      for (const competencia of traidas) porId.set(competencia.id, competencia);
      onCompetenciasCambiaron([...porId.values()]);
      onAnadir(traidas.map((competencia) => competencia.id));
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudieron traer', description: motivoDelError(error) });
    } finally {
      setTrayendo(false);
    }
  };

  const plataforma = BIBLIOTECA_DE_COMPETENCIAS.filter((competencia) => coincide(`${competencia.name} ${competencia.grupo}`));
  const propias = competencias.filter((competencia) => competencia.active && coincide(competencia.name));

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      size="lg"
      icon={BookOpen}
      title="Añadir competencias"
      description="Desde la biblioteca de la plataforma, desde la tuya o desde otro modelo."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-500">
            {elegidas.size === 0 ? 'Marca las que quieras añadir' : `${elegidas.size} seleccionadas`}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button disabled={elegidas.size === 0} loading={trayendo} onClick={() => void anadir()}>
              Añadir selección
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-wrap gap-1 rounded-full bg-paper p-1">
        {(
          [
            ['plataforma', 'Biblioteca de la plataforma'],
            ['mia', 'Mi biblioteca'],
            ['modelos', 'De otro modelo'],
          ] as const
        ).map(([clave, rotulo]) => (
          <button
            key={clave}
            type="button"
            aria-pressed={origen === clave}
            onClick={() => cambiarOrigen(clave)}
            className={cn(
              'focus-ring h-8 rounded-full px-3.5 text-sm transition-colors duration-150',
              origen === clave ? 'font-medium text-white' : 'text-ink-500 hover:text-ink-900',
            )}
            style={origen === clave ? { backgroundColor: 'var(--brand-primary)' } : undefined}
          >
            {rotulo}
          </button>
        ))}
      </div>

      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Buscar competencias"
          placeholder="Buscar competencias por el texto"
          className="pl-9"
          value={busca}
          onChange={(evento) => setBusca(evento.target.value)}
        />
      </div>

      <div className="mt-3 max-h-[50vh] overflow-y-auto rounded-xl border border-line">
        {origen === 'plataforma' ? (
          <ListaDeBiblioteca
            filas={plataforma.map((competencia: CompetenciaDeBiblioteca) => ({
              clave: competencia.code,
              nombre: competencia.name,
              detalle: competencia.description,
              grupo: competencia.grupo,
              bloqueada: usadaPorCodigo(competencia.code),
              nota: codigosPropios.has(competencia.code) ? 'ya en tu biblioteca' : null,
            }))}
            elegidas={elegidas}
            onAlternar={alternar}
          />
        ) : origen === 'mia' ? (
          propias.length === 0 ? (
            <p className="p-6 text-center text-sm text-ink-500">Tu biblioteca está vacía. Empieza por la de la plataforma.</p>
          ) : (
            <ListaDeBiblioteca
              filas={propias.map((competencia) => ({
                clave: competencia.id,
                nombre: competencia.name,
                detalle: competencia.description,
                grupo: competencia.scale === 'TEXT_ONLY' ? 'Pregunta abierta' : null,
                bloqueada: usadas.has(competencia.id),
                nota: null,
              }))}
              elegidas={elegidas}
              onAlternar={alternar}
            />
          )
        ) : formularios.length === 0 ? (
          <p className="p-6 text-center text-sm text-ink-500">No hay otros modelos de los que copiar.</p>
        ) : (
          <div className="divide-y divide-line">
            {formularios.map((formulario) => {
              const grupos = formulario.groups.length
                ? formulario.groups
                : [{ id: formulario.id, name: 'Competencias', items: formulario.items }];
              return (
                <div key={formulario.id} className="p-3">
                  <p className="text-sm font-semibold text-ink-900">{formulario.name}</p>
                  {grupos.map((grupo) => {
                    const libres = grupo.items.filter((item) => !usadas.has(item.competencyId) && coincide(item.competency.name));
                    if (libres.length === 0) return null;
                    const todas = libres.every((item) => elegidas.has(item.competencyId));
                    return (
                      <div key={grupo.id} className="mt-2 rounded-lg bg-paper p-2.5">
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-700">
                          <input
                            type="checkbox"
                            checked={todas}
                            onChange={() =>
                              setElegidas((actual) => {
                                const nueva = new Set(actual);
                                for (const item of libres) {
                                  if (todas) nueva.delete(item.competencyId);
                                  else nueva.add(item.competencyId);
                                }
                                return nueva;
                              })
                            }
                            className="h-4 w-4 rounded border-line-strong accent-[var(--brand-primary)]"
                          />
                          {grupo.name} · todo el grupo
                        </label>
                        <ul className="mt-1.5 space-y-1 pl-6">
                          {libres.map((item) => (
                            <li key={item.competencyId}>
                              <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-900">
                                <input
                                  type="checkbox"
                                  checked={elegidas.has(item.competencyId)}
                                  onChange={() => alternar(item.competencyId)}
                                  className="h-4 w-4 rounded border-line-strong accent-[var(--brand-primary)]"
                                />
                                {item.competency.name}
                              </label>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-ink-500">
        {origen === 'plataforma'
          ? `${plataforma.length} competencias. Al añadirlas se copian a tu biblioteca, donde puedes editarlas.`
          : 'Las que ya están en este modelo no se pueden volver a añadir.'}
      </p>
    </Modal>
  );
}

function ListaDeBiblioteca({
  filas,
  elegidas,
  onAlternar,
}: {
  filas: { clave: string; nombre: string; detalle: string | null; grupo: string | null; bloqueada: boolean; nota: string | null }[];
  elegidas: Set<string>;
  onAlternar: (clave: string) => void;
}) {
  if (filas.length === 0) return <p className="p-6 text-center text-sm text-ink-500">Ninguna coincide con la búsqueda.</p>;
  return (
    <ul className="divide-y divide-line">
      {filas.map((fila) => (
        <li key={fila.clave}>
          <label className={cn('flex cursor-pointer items-start gap-3 px-3 py-2.5', fila.bloqueada && 'cursor-not-allowed opacity-50')}>
            <input
              type="checkbox"
              disabled={fila.bloqueada}
              checked={elegidas.has(fila.clave)}
              onChange={() => onAlternar(fila.clave)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-[var(--brand-primary)]"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink-900">
                {fila.nombre}
                {fila.bloqueada ? <span className="font-normal text-ink-500"> · ya está en el modelo</span> : null}
                {!fila.bloqueada && fila.nota ? <span className="font-normal text-ink-500"> · {fila.nota}</span> : null}
              </span>
              {fila.grupo ? <span className="block text-[11px] uppercase tracking-wide text-ink-500">{fila.grupo}</span> : null}
              {fila.detalle ? <span className="mt-0.5 block text-xs leading-relaxed text-ink-500">{fila.detalle}</span> : null}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

// ─────────────────────────────  NUEVA COMPETENCIA  ─────────────────────────────

/** Un codigo a partir del nombre: quien administra no tiene por que inventarse uno. */
function codigoDesde(nombre: string, intento: number): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
  const base = limpio.length >= 2 ? limpio : 'COMPETENCIA';
  return intento === 0 ? base : `${base}_${intento + 1}`;
}

function NuevaCompetencia({
  abierta,
  onCerrar,
  onCreada,
}: {
  abierta: boolean;
  onCerrar: () => void;
  onCreada: (competencia: Competencia) => void;
}) {
  const { showToast } = useToast();
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [guardando, setGuardando] = useState(false);

  const crear = async () => {
    setGuardando(true);
    try {
      // Si el codigo ya existe se prueba con un sufijo: el nombre puede repetirse en la biblioteca.
      for (let intento = 0; intento < 9; intento += 1) {
        try {
          const creada = await crearCompetencia({
            code: codigoDesde(nombre, intento),
            name: nombre.trim(),
            description: descripcion.trim() || null,
            scale: abierta ? 'TEXT_ONLY' : 'ONE_TO_FIVE',
          });
          onCreada(creada);
          return;
        } catch (error) {
          if (error instanceof ApiError && error.code === 'DUPLICATE_CODE') continue;
          throw error;
        }
      }
      throw new Error('No se encontró un código libre');
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo crear', description: motivoDelError(error) });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      icon={abierta ? MessageSquareText : Plus}
      title={abierta ? 'Nueva pregunta abierta' : 'Nuevo indicador'}
      description={
        abierta
          ? 'Se responde escribiendo y no suma a la nota. Por ejemplo: «Logros del periodo».'
          : 'Una competencia que se califica con la escala del grupo. Queda también en tu biblioteca.'
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button disabled={nombre.trim().length < 3} loading={guardando} onClick={() => void crear()}>
            Crear y añadir
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field htmlFor="c-nombre" label={abierta ? 'Pregunta' : 'Nombre'} required>
          <Input id="c-nombre" value={nombre} maxLength={120} onChange={(evento) => setNombre(evento.target.value)} />
        </Field>
        <Field htmlFor="c-desc" label="Descripción" hint={abierta ? 'Opcional: qué se espera que respondan.' : 'Qué significa, para que dos jefes la califiquen igual.'}>
          <Textarea id="c-desc" rows={3} value={descripcion} maxLength={500} onChange={(evento) => setDescripcion(evento.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
