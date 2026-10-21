'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { listCatalog } from '@/lib/admin-api';
import {
  Activity,
  BellRing,
  CalendarRange,
  Columns3,
  LayoutGrid,
  List,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  FlaskConical,
  Info,
  Layers,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Square,
  Trash2,
  UserPlus,
  ArrowLeft,
} from 'lucide-react';
import {
  ESCALAS,
  descargarConsolidadoXlsx,
  MOTIVOS_SIN_EVALUADOR,
  MOTIVOS_SIN_FORMULARIO,
  abrirCiclo,
  actualizarCompetencia,
  cerrarCiclo,
  crearCiclo,
  crearCompetencia,
  borrarCiclo,
  recordarPendientes,
  borrarCompetencia,
  duplicarCompetencia,
  getConsolidado,
  listCiclos,
  listCompetencias,
  listFormularios,
  type AperturaDeCiclo,
  type Ciclo,
  type Competencia,
  type Consolidado,
  type CortePorCompetencia,
  type GrupoDeCiclo,
  type ResultadoDeCompetencia,
  type EscalaCompetencia,
  type Formulario,
  type Perspectiva,
  type ResultadoDePersona,
} from '@/lib/performance-api';
import { PERSPECTIVAS } from '@neo-pulse/shared';
import { ApiError, motivoDelError } from '@/lib/api';
import { Modelos } from '@/components/modules/desempeno/modelos';
import { AsignarAMano, RevisarAntesDeAbrir } from '@/components/modules/desempeno/campanas';
import { useCan } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Ayuda } from '@/components/ui/ayuda';
import { Select } from '@/components/ui/select';
import { SelectorDeVista, useVista } from '@/components/modules/desempeno/selector-de-vista';
import {
  BotonDeFiltros,
  BotonHerramientas,
  BuscadorDesplegable,
  useHerramientas,
  EtiquetaDeFiltro,
  InterruptorDeFiltro,
  OpcionesDeFiltro,
} from '@/components/modules/desempeno/barra-de-lista';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { usePaginacion } from '@/components/ui/use-paginacion';

/**
 * DESEMPENO (Decision #134). Ver `docs/modulos/desempeno.md`.
 *
 * Seccion PROPIA y no una pestana de Formaciones: el cliente pidio que no se mezcle con la
 * capacitacion, y la navegacion es donde primero se mezclan las cosas — un modulo metido bajo
 * "Formaciones" acaba compartiendo filtros, indicadores y, tarde o temprano, tablas.
 *
 * Tres pestanas (2026-10-15), en el orden en que se usan durante el año:
 *
 *   Campañas       abrir la campaña, probarla, asignar a mano y ver resultados.
 *   Modelos        lo que responde cada linea de cargos, por grupos. Se arma una vez al año.
 *   Mi biblioteca  las competencias propias de la empresa, de donde salen los modelos.
 *   Inicio         lo del dia a dia, y la que se abre al entrar (2026-10-19): pendientes, firmas,
 *                  evolucion, lo que falta configurar y las acciones rapidas.
 */
type Pestana = 'ciclos' | 'modelos' | 'catalogo' | 'seguimiento';

/**
 * ADMINISTRAR EL DESEMPENO: la campaña y lo que se pregunta. CALIFICAR NO ESTA AQUI (Decision #140).
 *
 * ─── POR QUE SE QUITO LA PESTANA "EVALUAR" ───
 *
 * Estaban las MISMAS evaluaciones en dos sitios: aqui y en "Desempeno" del menu del aprendiz. Se
 * habia anadido alli porque un jefe de area normalmente no entra a administracion —sin eso, la
 * mitad de los evaluadores no tenia por donde abrirlas—, y esta se quedo por herencia.
 *
 * Dos puertas a la misma tarea no es una comodidad, es una duda: cada vez que alguien vuelve a
 * calificar tiene que acordarse de por donde entro la vez pasada, y quien explica el sistema tiene
 * que explicar las dos. Ademas dice algo falso del producto: calificar a tu equipo NO es
 * administrar la plataforma, es tu trabajo — lo hace tambien quien no administra nada.
 *
 * Queda una sola: el item "Desempeno" del menu, a un clic con el conmutador de espacio. Aqui
 * quedan las dos cosas que si son de administracion: la campaña y el catalogo de lo que se pregunta.
 */
export default function DesempenoPage() {
  const puedeGestionar = useCan()('performance:manage');
  const [pestana, setPestana] = useState<Pestana>('seguimiento');
  /*
    EN FOCO: con el constructor de un modelo o los resultados de una campaña abiertos, la página
    esconde su título y sus pestañas para darles todo el alto, sin tapar la barra lateral ni la
    superior de la aplicación (2026-10-15, pedido del cliente).
  */
  const [foco, setFoco] = useState(false);

  /*
    SIN PERMISO DE GESTION, ESTA PANTALLA NO TIENE NADA — y se dice a donde ir.

    La barra lateral no filtra por permiso, asi que aqui entra tambien quien administra otras cosas.
    Antes veia la pestana "Evaluar"; al quitarla, lo honesto no es ensenar dos pestanas que
    devuelven 403, sino mandarlo al unico sitio donde si tiene algo que hacer.
  */
  if (!puedeGestionar) {
    return (
      <div>
        <h1 className="font-display text-[28px] font-semibold text-ink-900">Desempeño</h1>
        <EmptyState
          className="mt-6"
          icon={ClipboardCheck}
          title="Esto lo configura Gestion Humana"
          description="Las campañas y las competencias se administran con el permiso de desempeño. Si tienes personas a cargo, tus evaluaciones estan en Desempeño, dentro de tu menu."
          action={
            <Link href="/mi-desempeno">
              <Button>Ir a mis evaluaciones</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      {foco ? null : (
      <>
      <h1 className="font-display text-[28px] font-semibold text-ink-900">Desempeño</h1>
      <p className="mt-1 text-sm leading-relaxed text-ink-500">
        Como lo esta haciendo cada persona en su cargo. No se mezcla con la formacion.
      </p>

      <div className="mb-5 mt-5 inline-flex gap-1 rounded-full bg-paper p-1">
        <Tab id="seguimiento" activa={pestana} onSelect={setPestana} icon={Activity} label="Inicio" />
        <Tab id="ciclos" activa={pestana} onSelect={setPestana} icon={CalendarRange} label="Campañas" />
        <Tab id="modelos" activa={pestana} onSelect={setPestana} icon={Layers} label="Modelos" />
        <Tab id="catalogo" activa={pestana} onSelect={setPestana} icon={ListChecks} label="Mi biblioteca" />
      </div>
      {/*
        Se quito la linea «Si tienes gente a cargo, tus evaluaciones estan en Desempeño» (2026-10-19,
        pedido del cliente: no hace falta). Quien califica entra por su menu; quien administra ya lo sabe.
      */}
      </>
      )}

      {pestana === 'ciclos' ? <Ciclos onFoco={setFoco} /> : null}
      {pestana === 'modelos' ? <Modelos onFoco={setFoco} /> : null}
      {pestana === 'catalogo' ? <Catalogo /> : null}
      {pestana === 'seguimiento' ? <SeguimientoGeneral onFoco={setFoco} onIr={setPestana} /> : null}
    </div>
  );
}

function Tab({
  id,
  activa,
  onSelect,
  label,
  icon: Icon,
}: {
  id: Pestana;
  activa: Pestana;
  onSelect: (id: Pestana) => void;
  label: string;
  icon: typeof ClipboardCheck;
}) {
  const seleccionada = activa === id;
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      aria-pressed={seleccionada}
      className={cn(
        'focus-ring flex h-9 items-center gap-2 rounded-full px-4 text-sm transition-all duration-150 ease-pulse',
        seleccionada ? 'font-medium text-white shadow-btn-flat' : 'text-ink-500 hover:bg-surface hover:text-ink-900',
      )}
      style={seleccionada ? { backgroundColor: 'var(--brand-primary)' } : undefined}
    >
      <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
      {label}
    </button>
  );
}

// ─────────────────────────────  CICLOS  ─────────────────────────────

function Ciclos({ onFoco }: { onFoco: (enFoco: boolean) => void }) {
  const { showToast } = useToast();
  const [ciclos, setCiclos] = useState<Ciclo[] | null>(null);
  const [formularios, setFormularios] = useState<Formulario[]>([]);
  const [creando, setCreando] = useState(false);
  const [apertura, setApertura] = useState<{ ciclo: Ciclo; resultado: AperturaDeCiclo } | null>(null);
  const [consolidado, setConsolidado] = useState<Consolidado | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [revisando, setRevisando] = useState<Ciclo | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'TODAS' | 'DRAFT' | 'OPEN' | 'CLOSED'>('TODAS');
  const [conPruebas, setConPruebas] = useState(true);
  const [filtroAnio, setFiltroAnio] = useState('');
  const { vista, setVista, fijada, alternarCandado } = useVista('desempeno.campanas', VISTAS_DE_CAMPANAS);
  const herramientas = useHerramientas('desempeno.campanas');
  const filtrosDeCampanas = (filtroEstado !== 'TODAS' ? 1 : 0) + (filtroAnio ? 1 : 0) + (conPruebas ? 0 : 1) + (busca.trim() ? 1 : 0);
  useEffect(() => onFoco(consolidado !== null), [consolidado, onFoco]);
  const [asignando, setAsignando] = useState<Ciclo | null>(null);
  const [borrando, setBorrando] = useState<Ciclo | null>(null);

  const [confirmacion, setConfirmacion] = useState('');
  const pideNombre = (ciclo: Ciclo) => !ciclo.isTest && ciclo.status !== 'DRAFT';

  const borrar = async (ciclo: Ciclo) => {
    setOcupado(ciclo.id);
    try {
      await borrarCiclo(ciclo.id, pideNombre(ciclo) ? confirmacion : undefined);
      setConfirmacion('');
      showToast({ kind: 'success', title: 'Campaña eliminada' });
      cargar();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo eliminar', description: motivoDelError(error) });
    } finally {
      setOcupado(null);
      setBorrando(null);
    }
  };

  const cargar = () => {
    void listCiclos()
      .then(setCiclos)
      .catch(() => setCiclos([]));
    void listFormularios()
      .then(setFormularios)
      .catch(() => undefined);
  };
  useEffect(cargar, []);

  const abrir = async (ciclo: Ciclo) => {
    setOcupado(ciclo.id);
    try {
      const resultado = await abrirCiclo(ciclo.id);
      setRevisando(null);
      if (ciclo.isTest) {
        showToast({ kind: 'success', title: 'Campaña de prueba abierta', description: 'Ahora asigna a mano las evaluaciones.' });
        setAsignando({ ...ciclo, status: 'OPEN' });
      } else {
        setApertura({ ciclo, resultado });
      }
      cargar();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo abrir la campaña', description: porQueNoSePudo(error) });
    } finally {
      setOcupado(null);
    }
  };

  const cerrar = async (ciclo: Ciclo) => {
    setOcupado(ciclo.id);
    try {
      await cerrarCiclo(ciclo.id);
      showToast({ kind: 'success', title: 'Campaña cerrada' });
      cargar();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cerrar', description: motivoDelError(error) });
    } finally {
      setOcupado(null);
    }
  };

  if (!ciclos) return <Skeleton className="h-64 w-full rounded-xl" />;

  // LOS RESULTADOS OCUPAN EL CONTENIDO, con la barra lateral y la superior a la vista (2026-10-15).
  if (consolidado) return <VerConsolidado datos={consolidado} onCerrar={() => setConsolidado(null)} />;

  /*
    BUSCAR, FILTRAR Y VER DE VARIAS FORMAS (2026-10-19, pedido del cliente). Con dos campañas sobra;
    con las de varios años, mas las de prueba, hace falta encontrar la que se busca y ver de un vistazo
    que esta abierto.
  */
  const anios = [...new Set(ciclos.map((ciclo) => new Date(ciclo.startsAt).getFullYear()))].sort((a, b) => b - a);
  const termino = busca.trim().toLowerCase();
  const filtradas = ciclos.filter(
    (ciclo) =>
      (filtroEstado === 'TODAS' || ciclo.status === filtroEstado) &&
      (conPruebas || !ciclo.isTest) &&
      (!filtroAnio || String(new Date(ciclo.startsAt).getFullYear()) === filtroAnio) &&
      (!termino || `${ciclo.name} ${ciclo.forms.map((fila) => fila.form.name).join(' ')}`.toLowerCase().includes(termino)),
  );

  /*
    LAS ACCIONES DE UNA CAMPAÑA, COMO EN UN CRM (2026-10-19, pedido del cliente: «eliminar solo a la
    derecha», «que se vea mas sofisticado»). Tres niveles, y cada uno se ve distinto:

      1. LA PRINCIPAL, llena en el color de la empresa: lo que se viene a hacer (abrir, ver progreso,
         ver resultados).
      2. Las SECUNDARIAS, como iconos dentro de una pastilla: asignar a mano y cerrar. El nombre sale al
         pasar el cursor; ocupan poco y no compiten con la principal.
      3. ELIMINAR, sola y al extremo derecho, en gris hasta que se pasa por encima: lejos de lo que se
         pulsa a diario, para no darle por accidente.
  */
  const acciones = (ciclo: Ciclo, compacto = false) => (
    <div className={cn('flex w-full items-center gap-2', compacto ? 'justify-end' : '')}>
      {ciclo.status === 'DRAFT' ? (
        <Button size="sm" loading={ocupado === ciclo.id} onClick={() => setRevisando(ciclo)}>
          <Play size={14} />
          Abrir
        </Button>
      ) : (
        <Button size="sm" variant={ciclo.status === 'OPEN' ? 'primary' : 'outline'} onClick={() => void getConsolidado(ciclo.id).then(setConsolidado)}>
          {ciclo.status === 'OPEN' ? <Activity size={14} /> : <ClipboardCheck size={14} />}
          {ciclo.status === 'OPEN' ? 'Ver progreso' : 'Ver resultados'}
        </Button>
      )}
      {ciclo.status === 'OPEN' ? (
        <div className="flex items-center rounded-full border border-line bg-surface p-0.5">
          <button
            type="button"
            onClick={() => setAsignando(ciclo)}
            title="Asignar una evaluación a mano"
            aria-label={`Asignar a mano en ${ciclo.name}`}
            className="focus-ring flex h-7 w-8 items-center justify-center rounded-full text-ink-500 transition-colors duration-150 hover:bg-paper hover:text-ink-900"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="h-4 w-px bg-line" aria-hidden="true" />
          <button
            type="button"
            onClick={() => void cerrar(ciclo)}
            disabled={ocupado === ciclo.id}
            title="Cerrar la campaña: lo no entregado queda pendiente"
            aria-label={`Cerrar ${ciclo.name}`}
            className="focus-ring flex h-7 w-8 items-center justify-center rounded-full text-ink-500 transition-colors duration-150 hover:bg-paper hover:text-ink-900 disabled:opacity-40"
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => {
          setConfirmacion('');
          setBorrando(ciclo);
        }}
        aria-label={`Eliminar ${ciclo.name}`}
        title="Eliminar"
        className={cn(
          'focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-300 transition-colors duration-150 hover:bg-danger-soft hover:text-danger',
          compacto ? '' : 'ml-auto',
        )}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );

  const avance = (ciclo: Ciclo) =>
    ciclo.status !== 'DRAFT' && ciclo.cifras.total > 0 ? (
      <div className="flex items-center gap-2">
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-paper">
          <div
            className="h-full rounded-full bg-ok transition-[width] duration-500 ease-pulse"
            style={{ width: `${Math.round((ciclo.cifras.entregadas / ciclo.cifras.total) * 100)}%` }}
          />
        </div>
        <span className="text-xs text-ink-700">
          <strong className="font-semibold tabular-nums">{ciclo.cifras.entregadas}</strong> de{' '}
          <span className="tabular-nums">{ciclo.cifras.total}</span>
        </span>
      </div>
    ) : (
      <span className="text-xs text-ink-300">sin evaluaciones aún</span>
    );

  const etiquetaPrueba = (ciclo: Ciclo) =>
    ciclo.isTest ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold text-ink-700">
        <FlaskConical className="h-3 w-3" aria-hidden="true" />
        PRUEBA
      </span>
    ) : null;

  return (
    <div>
      {formularios.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="Primero hay que decir qué se evalúa"
          description="Una campaña necesita al menos un modelo: créalo en la pestaña «Modelos»."
        />
      ) : (
        <>
          {/*
            LA BARRA, COMO EN UN CRM (2026-10-19): a la IZQUIERDA como se ve (las vistas y cuantas hay);
            a la DERECHA que se hace (buscar, filtrar, ocultar y la accion principal, al final). Los
            filtros puestos, en una segunda linea que solo aparece cuando hay alguno.
          */}
          <div className="mb-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <SelectorDeVista opciones={VISTAS_DE_CAMPANAS} vista={vista} fijada={fijada} onCambiar={setVista} onCandado={alternarCandado} />
              <span className="text-xs text-ink-500">
                {filtradas.length === ciclos.length ? `${ciclos.length} campañas` : `${filtradas.length} de ${ciclos.length}`}
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {herramientas.abiertas ? (
                  <>
                    <BuscadorDesplegable valor={busca} onCambiar={setBusca} placeholder="Buscar campaña o modelo" etiqueta="Buscar campañas" />
                    <BotonDeFiltros
                      activos={filtrosDeCampanas - (busca.trim() ? 1 : 0)}
                      onLimpiar={() => {
                        setFiltroEstado('TODAS');
                        setFiltroAnio('');
                        setConPruebas(true);
                      }}
                    >
                      <OpcionesDeFiltro
                        titulo="Estado"
                        valor={filtroEstado}
                        onCambiar={setFiltroEstado}
                        opciones={[
                          { valor: 'TODAS', rotulo: 'Todas' },
                          { valor: 'OPEN', rotulo: 'Abiertas' },
                          { valor: 'DRAFT', rotulo: 'En borrador' },
                          { valor: 'CLOSED', rotulo: 'Cerradas' },
                        ]}
                      />
                      {anios.length > 1 ? (
                        <OpcionesDeFiltro
                          titulo="Año"
                          valor={filtroAnio}
                          onCambiar={setFiltroAnio}
                          opciones={[{ valor: '', rotulo: 'Todos' }, ...anios.map((anio) => ({ valor: String(anio), rotulo: String(anio) }))]}
                        />
                      ) : null}
                      <InterruptorDeFiltro rotulo="Ver las campañas de prueba" activo={conPruebas} onCambiar={setConPruebas} />
                    </BotonDeFiltros>
                  </>
                ) : null}
                <BotonHerramientas abiertas={herramientas.abiertas} filtrosActivos={filtrosDeCampanas} onAlternar={herramientas.alternar} />
                <Button onClick={() => setCreando(true)}>
                  <Plus size={16} />
                  Nueva campaña
                </Button>
              </div>
            </div>
            {filtroEstado !== 'TODAS' || filtroAnio || !conPruebas ? (
              <div className="flex flex-wrap items-center gap-2">
                {filtroEstado !== 'TODAS' ? (
                  <EtiquetaDeFiltro
                    texto={{ OPEN: 'Abiertas', DRAFT: 'En borrador', CLOSED: 'Cerradas' }[filtroEstado]}
                    onQuitar={() => setFiltroEstado('TODAS')}
                  />
                ) : null}
                {filtroAnio ? <EtiquetaDeFiltro texto={filtroAnio} onQuitar={() => setFiltroAnio('')} /> : null}
                {!conPruebas ? <EtiquetaDeFiltro texto="Sin las de prueba" onQuitar={() => setConPruebas(true)} /> : null}
              </div>
            ) : null}
          </div>

          {ciclos.length === 0 ? (
            <EmptyState
              icon={CalendarRange}
              title="Todavía no hay campañas"
              description="Una campaña es la evaluación de un periodo: «Desempeño 2026», con sus fechas. Al abrirla se generan las evaluaciones."
            />
          ) : filtradas.length === 0 ? (
            <p className="card p-6 text-center text-sm text-ink-500">Ninguna campaña coincide con los filtros.</p>
          ) : vista === 'lista' ? (
            <div className="card overflow-x-auto">
              <Table>
                <THead>
                  <Tr>
                    <Th>Campaña</Th>
                    <Th>Estado</Th>
                    <Th>Fechas</Th>
                    <Th>Avance</Th>
                    <Th className="text-right">Firmadas</Th>
                    <Th className="w-64 text-right">Acciones</Th>
                  </Tr>
                </THead>
                <TBody>
                  {filtradas.map((ciclo) => (
                    <Tr key={ciclo.id}>
                      <Td>
                        <p className="flex flex-wrap items-center gap-2 font-medium text-ink-900">
                          {ciclo.name}
                          {etiquetaPrueba(ciclo)}
                        </p>
                        <p className="text-xs text-ink-500">{ciclo.forms.map((fila) => fila.form.name).join(' + ')}</p>
                      </Td>
                      <Td>
                        <EstadoDelCiclo estado={ciclo.status} />
                      </Td>
                      <Td className="whitespace-nowrap text-xs text-ink-700">
                        {new Date(ciclo.startsAt).toLocaleDateString('es-CO')} al {new Date(ciclo.endsAt).toLocaleDateString('es-CO')}
                      </Td>
                      <Td>{avance(ciclo)}</Td>
                      <Td className="text-right tabular-nums text-ink-700">{ciclo.cifras.firmadas}</Td>
                      <Td>{acciones(ciclo, true)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : vista === 'anio' ? (
            /*
              POR AÑO (2026-10-19, pedido del cliente: «que se vea por ciclos»). Cada año con sus campañas
              en orden: la anual, la semestral, las de prueba. Es la forma de ver la historia de la
              evaluación de la empresa y de comparar un periodo con otro.
            */
            <div className="space-y-5">
              {[...new Set(filtradas.map((ciclo) => new Date(ciclo.startsAt).getFullYear()))]
                .sort((a, b) => b - a)
                .map((anio) => {
                  const delAnio = filtradas
                    .filter((ciclo) => new Date(ciclo.startsAt).getFullYear() === anio)
                    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
                  return (
                    <section key={anio}>
                      <h3 className="mb-2 flex items-baseline gap-2 font-display text-lg font-semibold text-ink-900">
                        {anio}
                        <span className="text-xs font-normal text-ink-500">
                          {delAnio.length} {delAnio.length === 1 ? 'campaña' : 'campañas'}
                        </span>
                      </h3>
                      <ol className="relative space-y-2 border-l-2 border-line pl-5">
                        {delAnio.map((ciclo) => (
                          <li key={ciclo.id} className="relative">
                            <span
                              className="absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-surface"
                              style={{ backgroundColor: ciclo.status === 'OPEN' ? 'var(--ok)' : ciclo.status === 'CLOSED' ? 'var(--ink-300)' : 'var(--brand-primary)' }}
                              aria-hidden="true"
                            />
                            <div className="card flex flex-wrap items-center gap-3 p-3">
                              <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-900">
                                  {ciclo.name}
                                  <EstadoDelCiclo estado={ciclo.status} />
                                  {etiquetaPrueba(ciclo)}
                                </p>
                                <p className="text-xs text-ink-500">
                                  {new Date(ciclo.startsAt).toLocaleDateString('es-CO')} al {new Date(ciclo.endsAt).toLocaleDateString('es-CO')}
                                </p>
                              </div>
                              {avance(ciclo)}
                              <div className="w-full sm:w-auto">{acciones(ciclo, true)}</div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </section>
                  );
                })}
            </div>
          ) : vista === 'estado' ? (
            /*
              POR ESTADO: tres columnas, borrador, abiertas y cerradas. Es la forma de ver el año de un
              vistazo: que esta por lanzar, que esta en marcha y que ya se cerro.
            */
            <div className="grid gap-3 lg:grid-cols-3">
              {(
                [
                  ['DRAFT', 'En borrador'],
                  ['OPEN', 'Abiertas'],
                  ['CLOSED', 'Cerradas'],
                ] as const
              ).map(([estado, titulo]) => {
                const suyas = filtradas.filter((ciclo) => ciclo.status === estado);
                return (
                  <section key={estado} className="rounded-2xl bg-paper p-3">
                    <h3 className="flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-ink-700">
                      {titulo}
                      <span className="tabular-nums text-ink-500">{suyas.length}</span>
                    </h3>
                    <div className="mt-2 space-y-2">
                      {suyas.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-line-strong px-3 py-4 text-center text-xs text-ink-500">Ninguna</p>
                      ) : (
                        suyas.map((ciclo) => (
                          <div key={ciclo.id} className="card space-y-2 p-3">
                            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-900">
                              {ciclo.name}
                              {etiquetaPrueba(ciclo)}
                            </p>
                            <p className="text-xs text-ink-500">
                              {new Date(ciclo.startsAt).toLocaleDateString('es-CO')} al {new Date(ciclo.endsAt).toLocaleDateString('es-CO')}
                            </p>
                            {avance(ciclo)}
                            {acciones(ciclo, true)}
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {filtradas.map((ciclo) => (
                <div key={ciclo.id} className="card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-[15px] font-semibold text-ink-900">{ciclo.name}</p>
                    <EstadoDelCiclo estado={ciclo.status} />
                    {etiquetaPrueba(ciclo)}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {ciclo.forms.map((cicloForm) => cicloForm.form.name).join(' + ')} · {new Date(ciclo.startsAt).toLocaleDateString('es-CO')} al{' '}
                    {new Date(ciclo.endsAt).toLocaleDateString('es-CO')}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {avance(ciclo)}
                    {ciclo.cifras.promedio !== null ? (
                      <span className="text-xs text-ink-500">
                        promedio <span className="font-semibold tabular-nums text-ink-700">{ciclo.cifras.promedio}%</span>
                      </span>
                    ) : null}
                    {ciclo.requiresSignature && ciclo.cifras.firmadas > 0 ? (
                      <span className="text-xs text-ink-500">
                        <span className="tabular-nums">{ciclo.cifras.firmadas}</span> firmadas
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[11px] text-ink-300">
                    {ciclo.selfEvaluation ? 'Con autoevaluación' : 'Solo el jefe califica'} ·{' '}
                    {ciclo.visibleToEmployee ? 'la persona ve su resultado' : 'el resultado no se le muestra'} · {ciclo.requiresSignature ? 'se firma' : 'sin firma'}
                    {ciclo.peerCount ? ` · ${ciclo.peerCount} pares` : ''}
                    {ciclo.directReportCount ? ` · ${ciclo.directReportCount === 100 ? 'todos sus' : `hasta ${ciclo.directReportCount}`} colaboradores` : ''}
                    {ciclo.clientMode === 'NOMINATION' ? ` · clientes propuestos (${ciclo.clientMin}-${ciclo.clientMax})` : ciclo.clientMode === 'MANUAL' ? ' · clientes a mano' : ''}
                    {ciclo.perspectiveWeights ? ` · nota final: ${resumenDePesos(ciclo.perspectiveWeights)}` : ''}
                  </p>
                  <div className="mt-3 border-t border-line pt-3">{acciones(ciclo)}</div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {creando ? (
        <NuevoCiclo
          formularios={formularios}
          onCerrar={() => setCreando(false)}
          onCreado={() => {
            setCreando(false);
            cargar();
          }}
        />
      ) : null}

      {apertura ? <ResultadoApertura datos={apertura} onCerrar={() => setApertura(null)} /> : null}
      {revisando ? (
        <RevisarAntesDeAbrir
          ciclo={revisando}
          abriendo={ocupado === revisando.id}
          onAbrir={() => void abrir(revisando)}
          onCerrar={() => setRevisando(null)}
        />
      ) : null}
      {asignando ? <AsignarAMano ciclo={asignando} onCerrar={() => setAsignando(null)} onAsignada={cargar} /> : null}
      {borrando ? (
        <Modal
          open
          onOpenChange={(abierto) => {
            if (!abierto) setBorrando(null);
          }}
          icon={Trash2}
          title="Eliminar la campaña"
          description={borrando.name}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setBorrando(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                loading={ocupado === borrando.id}
                disabled={pideNombre(borrando) && confirmacion.trim() !== borrando.name.trim()}
                onClick={() => void borrar(borrando)}
              >
                Eliminar
              </Button>
            </div>
          }
        >
          {pideNombre(borrando) ? (
            <div className="space-y-3">
              <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm leading-relaxed text-danger">
                Es una campaña <strong>real</strong> {borrando.status === 'OPEN' ? 'abierta' : 'cerrada'}: se borran sus{' '}
                {borrando.cifras.total} evaluaciones, sus respuestas y sus firmas ({borrando.cifras.firmadas}). No se puede
                deshacer. Si solo quieres terminarla, ciérrala.
              </p>
              <Field htmlFor="b-confirmar" label={`Para confirmar, escribe el nombre: ${borrando.name}`}>
                <Input id="b-confirmar" value={confirmacion} autoComplete="off" onChange={(evento) => setConfirmacion(evento.target.value)} />
              </Field>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-ink-700">
              {borrando.isTest
                ? 'Es una campaña de prueba: se borran también sus evaluaciones, respuestas y firmas. No afecta a ninguna campaña real.'
                : 'Está en borrador y no ha generado evaluaciones. Se puede borrar sin perder nada.'}
            </p>
          )}
        </Modal>
      ) : null}
      
    </div>
  );
}

/**
 * POR QUE NO SE PUDO, con nombre.
 *
 * «No se pudo abrir el ciclo» obliga a adivinar entre cinco causas que se arreglan en cinco sitios
 * distintos, y una de ellas —dos formularios peleandose un cargo— puede aparecer DESPUES de crear
 * el ciclo, si alguien le cambio los cargos a un formulario mientras tanto. El servidor manda el
 * motivo; aqui solo se traduce.
 */
function porQueNoSePudo(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const formulario = typeof error.body.form === 'string' ? error.body.form : 'uno de los formularios';

  switch (error.code) {
    case 'JOB_TITLES_OVERLAP':
      return 'Dos modelos de la campaña se reparten el mismo cargo. Quita ese cargo de uno de los dos en «Modelos».';
    case 'TOO_MANY_GENERAL_FORMS':
      return 'La campaña lleva dos modelos generales (sin cargos ni niveles), y solo puede haber uno.';
    case 'CYCLE_WITHOUT_FORMS':
      return 'La campaña no tiene ningún modelo.';
    case 'FORM_EMPTY':
      return `«${formulario}» no tiene ninguna competencia, asi que no preguntaria nada.`;
    case 'NO_EVALUATIONS':
      return 'No se generó ninguna evaluación: ningún cargo de la empresa encaja con los modelos elegidos, o nadie tiene responsable de área y la campaña no lleva autoevaluación.';
    case 'NO_PEOPLE':
      return 'No hay personas activas a las que evaluar.';
    case 'FORM_NOT_FOUND':
      return 'Uno de los formularios elegidos ya no existe. Vuelve a abrir la ventana.';
    default:
      return undefined;
  }
}

/** A quien aplica un modelo: sus niveles y sus cargos. `null` = es el general. */
function alcanceDe(formulario: Formulario): string | null {
  const nombres = [
    ...formulario.jobLevels.map((fila) => `nivel ${fila.jobLevel.name}`),
    ...formulario.jobTitles.map((fila) => fila.jobTitle.name),
  ];
  return nombres.length ? nombres.join(', ') : null;
}

const VISTAS_DE_CAMPANAS = [
  { clave: 'tarjetas', rotulo: 'Tarjetas', icono: LayoutGrid },
  { clave: 'lista', rotulo: 'Lista', icono: List },
  { clave: 'estado', rotulo: 'Por estado', icono: Columns3 },
  { clave: 'anio', rotulo: 'Por año', icono: CalendarRange },
] as const;

/** «jefe 70 % · autoevaluación 30 %»: como cuenta cada perspectiva en la nota final. */
function resumenDePesos(pesos: Partial<Record<Perspectiva, number>>): string {
  const conPeso = (Object.entries(pesos) as [Perspectiva, number][]).filter(([, peso]) => peso > 0);
  const total = conPeso.reduce((suma, [, peso]) => suma + peso, 0);
  return conPeso
    .map(([perspectiva, peso]) => `${PERSPECTIVAS[perspectiva].label.toLowerCase()} ${Math.round((peso / total) * 100)} %`)
    .join(' · ');
}

function EstadoDelCiclo({ estado }: { estado: Ciclo['status'] }) {
  if (estado === 'OPEN') return <StatusPill kind="ok" label="ABIERTO" />;
  if (estado === 'CLOSED') return <StatusPill kind="neutral" label="CERRADO" />;
  return <StatusPill kind="info" label="BORRADOR" />;
}

function NuevoCiclo({
  formularios,
  onCerrar,
  onCreado,
}: {
  formularios: Formulario[];
  onCerrar: () => void;
  onCreado: () => void;
}) {
  const { showToast } = useToast();
  const anio = new Date().getFullYear();
  const [form, setForm] = useState({
    name: `Desempeno ${anio}`,
    formIds: formularios[0] ? [formularios[0].id] : [],
    startsAt: new Date().toISOString().slice(0, 10),
    endsAt: `${anio}-12-31`,
    selfEvaluation: true,
    visibleToEmployee: true,
    requiresSignature: true,
    isTest: false,
    managerSeesSelf: false,
    /** Quien mas califica (2026-10-20): pares (180°), colaboradores (270°) y clientes internos (360°). */
    peerCount: 0,
    directReportCount: 0,
    clientMode: 'NONE' as 'NONE' | 'MANUAL' | 'NOMINATION',
    clientMin: 3,
    clientMax: 5,
    anonymityMin: 3,
    /** Peso de cada perspectiva. No tienen que sumar 100: se reparte entre las que participan. */
    pesos: { SELF: 30, MANAGER: 70, PEER: 20, DIRECT_REPORT: 15, CLIENT: 15 } as Record<Perspectiva, number>,
  });
  const [guardando, setGuardando] = useState(false);
  const [buscaFormulario, setBuscaFormulario] = useState('');
  const elegidos = formularios.filter((formulario) => form.formIds.includes(formulario.id));
  const termino = buscaFormulario.trim().toLowerCase();
  // Lo ya marcado no se esconde nunca al buscar: desaparecer de la lista se lee como desmarcado.
  const visibles = termino
    ? formularios.filter(
        (formulario) =>
          form.formIds.includes(formulario.id) || formulario.name.toLowerCase().includes(termino),
      )
    : formularios;

  const alternar = (id: string) =>
    setForm((actual) => ({
      ...actual,
      formIds: actual.formIds.includes(id)
        ? actual.formIds.filter((otro) => otro !== id)
        : [...actual.formIds, id],
    }));

  /*
    LO QUE HACE IMPOSIBLE REPARTIR, dicho mientras se elige.

    Dos formularios que reclaman el mismo cargo, o dos generales, dejarian a quien le toca cual en
    manos del orden de la consulta. El servidor lo rechaza igual —es el que manda—, pero enterarse
    al pulsar «Crear» es enterarse tarde: aqui se ve al marcar la casilla.
  */
  const repetidos = (lista: { id: string; name: string }[]) =>
    lista.filter((cosa, indice, todos) => todos.findIndex((otra) => otra.id === cosa.id) !== indice);
  const cargosRepetidos = repetidos(elegidos.flatMap((formulario) => formulario.jobTitles.map((fila) => fila.jobTitle)));
  const nivelesRepetidos = repetidos(elegidos.flatMap((formulario) => formulario.jobLevels.map((fila) => fila.jobLevel)));
  const generales = elegidos.filter((formulario) => formulario.jobTitles.length === 0 && formulario.jobLevels.length === 0);
  const choque =
    cargosRepetidos.length > 0
      ? `Dos modelos se reparten el mismo cargo: ${[...new Set(cargosRepetidos.map((cargo) => cargo.name))].join(', ')}.`
      : nivelesRepetidos.length > 0
        ? `Dos modelos se reparten el mismo nivel: ${[...new Set(nivelesRepetidos.map((nivel) => nivel.name))].join(', ')}.`
        : generales.length > 1
          ? `Hay ${generales.length} modelos sin cargos ni niveles, y solo puede haber uno general por campaña.`
          : null;

  const pesoTotal =
    form.pesos.MANAGER +
    (form.selfEvaluation ? form.pesos.SELF : 0) +
    (form.peerCount > 0 ? form.pesos.PEER : 0) +
    (form.directReportCount > 0 ? form.pesos.DIRECT_REPORT : 0) +
    (form.clientMode !== 'NONE' ? form.pesos.CLIENT : 0);

  const guardar = async () => {
    setGuardando(true);
    try {
      const { pesos: todos, ...resto } = form;
      // Solo las perspectivas que participan: un peso de algo que no se genera confunde al leerlo despues.
      const pesos: Partial<Record<Perspectiva, number>> = { MANAGER: todos.MANAGER };
      if (form.selfEvaluation) pesos.SELF = todos.SELF;
      if (form.peerCount > 0) pesos.PEER = todos.PEER;
      if (form.directReportCount > 0) pesos.DIRECT_REPORT = todos.DIRECT_REPORT;
      if (form.clientMode !== 'NONE') pesos.CLIENT = todos.CLIENT;
      await crearCiclo({
        ...resto,
        perspectiveWeights: pesos,
        // El dia entero: el ciclo abre al principio y cierra al final de su ultimo dia.
        startsAt: new Date(`${form.startsAt}T00:00:00`).toISOString(),
        endsAt: new Date(`${form.endsAt}T23:59:59`).toISOString(),
      });
      onCreado();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo crear la campaña', description: porQueNoSePudo(error) });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(abierto) => {
        if (!abierto) onCerrar();
      }}
      icon={CalendarRange}
      title="Nueva campaña"
      description="La campaña del año. Queda en borrador hasta que la abras."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            loading={guardando}
            disabled={form.name.trim().length < 3 || form.formIds.length === 0 || choque !== null || pesoTotal === 0 || form.clientMax < form.clientMin}
            onClick={guardar}
          >
            Crear
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field htmlFor="c-name" label="Nombre" required>
          <Input
            id="c-name"
            value={form.name}
            onChange={(evento) => setForm({ ...form, name: evento.target.value })}
            maxLength={120}
          />
        </Field>
        {/*
          VARIOS FORMULARIOS EN LA MISMA CAMPANA (Decision #139).

          Casillas y no un desplegable: elegir varios de una lista desplegable obliga a abrirla
          tantas veces como formularios lleve la campaña, y a acordarse de lo que ya se marco.
        */}
        <Field
          // El rotulo del grupo apunta a la primera casilla: es la unica manera de que "Formularios"
          // sea una etiqueta de verdad y no un texto suelto encima de una lista.
          htmlFor={`c-form-${formularios[0]?.id ?? ''}`}
          label="Formularios"
          required
          ayuda="Marca todos los que apliquen: cada persona responde el de su cargo, y el que no declara cargos recoge al resto."
        >
          <div className="space-y-3 rounded-xl border border-line p-3">
            {/* Con cuarenta cargos la lista deja de caber: buscador a partir de ocho, como en todo. */}
            {formularios.length > 8 ? (
              <input
                type="search"
                value={buscaFormulario}
                onChange={(evento) => setBuscaFormulario(evento.target.value)}
                placeholder="Buscar un formulario"
                aria-label="Buscar un formulario"
                className="focus-ring h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink-900 placeholder:text-ink-300"
              />
            ) : null}
            {visibles.map((formulario) => (
              <label key={formulario.id} className="flex cursor-pointer items-start gap-3">
                <input
                  id={`c-form-${formulario.id}`}
                  type="checkbox"
                  checked={form.formIds.includes(formulario.id)}
                  onChange={() => alternar(formulario.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-[var(--brand-primary)]"
                />
                <span className="min-w-0">
                  <span className="block text-sm text-ink-900">{formulario.name}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-ink-500">
                    {formulario.items.length} competencias ·{' '}
                    {alcanceDe(formulario) ?? 'general: recoge a quien no encaje en otro'}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </Field>

        {choque ? (
          <p className="flex items-start gap-2 rounded-xl bg-warn-soft px-4 py-3 text-sm leading-relaxed text-warn">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {choque} Asi no se puede repartir: a quien le tocara cual lo decidiria el orden en que
              se guardaron.
            </span>
          </p>
        ) : null}

        {/*
          QUE TRAE CADA FORMULARIO ELEGIDO, aqui mismo.

          Elegir por el nombre obliga a acordarse de que llevaba dentro, y de eso dependen a quien
          se evalua y con que peso. Se enseñan enteros: son listas cortas y deciden la campaña del
          año.
        */}
        {elegidos.map((formulario) => (
          <div key={formulario.id} className="rounded-xl bg-paper p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
              Lo que pregunta
            </p>
            <p className="mt-1 font-display text-sm font-semibold text-ink-900">{formulario.name}</p>
            <ul className="mt-2 space-y-1">
              {formulario.items.map((item) => (
                <li key={item.competencyId} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-ink-900">{item.competency.name}</span>
                  <span className="shrink-0 text-xs text-ink-500">
                    {ESCALAS[item.competency.scale].label}
                    {item.weight > 1 ? ` · pesa x${item.weight}` : ''}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-500">
              {alcanceDe(formulario) ? `Solo a: ${alcanceDe(formulario)}.` : 'Recoge a quien no encaje en ningún otro modelo de la campaña.'}
            </p>
          </div>
        ))}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field htmlFor="c-desde" label="Abre" required>
            <Input
              id="c-desde"
              type="date"
              value={form.startsAt}
              onChange={(evento) => setForm({ ...form, startsAt: evento.target.value })}
            />
          </Field>
          <Field htmlFor="c-hasta" label="Cierra" required>
            <Input
              id="c-hasta"
              type="date"
              value={form.endsAt}
              onChange={(evento) => setForm({ ...form, endsAt: evento.target.value })}
            />
          </Field>
        </div>

        {/*
          QUIEN EVALUA, EN UNA SOLA TABLA (2026-10-20). Antes eran casillas y desplegables sueltos y no
          se entendia que era «180°» ni como se formaba la nota. Ahora una fila por perspectiva: quien la
          forma, cuantos, su peso y el porcentaje que resulta en la nota final. Arriba, el alcance que va
          quedando (90°, 180°, 270°, 360°), con la misma escala que la Visibilidad del modelo.
        */}
        {(() => {
          const filas: { clave: Perspectiva; activa: boolean }[] = [
            { clave: 'SELF', activa: form.selfEvaluation },
            { clave: 'MANAGER', activa: true },
            { clave: 'PEER', activa: form.peerCount > 0 },
            { clave: 'DIRECT_REPORT', activa: form.directReportCount > 0 },
            { clave: 'CLIENT', activa: form.clientMode !== 'NONE' },
          ];
          const total = filas.filter((fila) => fila.activa).reduce((suma, fila) => suma + (form.pesos[fila.clave] ?? 0), 0);
          const alcance = form.clientMode !== 'NONE' ? '360°' : form.directReportCount > 0 ? '270°' : form.peerCount > 0 ? '180°' : '90°';
          const pct = (clave: Perspectiva) => (total > 0 ? Math.round(((form.pesos[clave] ?? 0) / total) * 100) : 0);
          const peso = (clave: Perspectiva, activa: boolean) =>
            activa ? (
              <span className="flex items-center justify-end gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`Peso de ${PERSPECTIVAS[clave].label}`}
                  value={form.pesos[clave] ?? 0}
                  onChange={(evento) => setForm({ ...form, pesos: { ...form.pesos, [clave]: Math.max(0, Math.min(100, Number(evento.target.value) || 0)) } })}
                  className="focus-ring h-8 w-16 rounded-lg border border-line bg-surface px-2 text-right text-sm tabular-nums"
                />
                <span className="w-10 text-right text-sm font-semibold tabular-nums" style={{ color: 'var(--brand-primary)' }}>
                  {pct(clave)} %
                </span>
              </span>
            ) : (
              <span className="block text-right text-xs text-ink-300">no participa</span>
            );
          return (
            <div className="rounded-xl border border-line">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-4 py-3">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                  Quién evalúa y cuánto pesa en la nota final
                  <Ayuda sobre="quién evalúa">
                    <strong>90°</strong>: el jefe. <strong>180°</strong>: más sus pares. <strong>270°</strong>: más la gente a su cargo.{' '}
                    <strong>360°</strong>: más sus clientes internos. La autoevaluación se suma aparte. El peso se reparte entre quienes
                    de verdad respondieron: si a alguien le falta una perspectiva, su parte se reparte entre las demás. Cada perspectiva solo
                    califica los grupos del modelo que la tengan marcada en Visibilidad.
                  </Ayuda>
                </p>
                <span className="rounded-full px-3 py-1 text-xs font-bold" style={{ backgroundColor: 'var(--brand-primary)', color: '#ffffff' }}>
                  Alcance {alcance}
                  {form.selfEvaluation ? ' + autoevaluación' : ''}
                </span>
              </div>
              <div className="divide-y divide-line">
                {/* Autoevaluacion */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={form.selfEvaluation}
                      onChange={(evento) => setForm({ ...form, selfEvaluation: evento.target.checked })}
                      className="mt-0.5 h-4 w-4 rounded border-line-strong accent-[var(--brand-primary)]"
                    />
                    <span>
                      <span className="block text-sm font-medium text-ink-900">Autoevaluación</span>
                      <span className="block text-xs text-ink-500">La propia persona se califica.</span>
                    </span>
                  </label>
                  {peso('SELF', form.selfEvaluation)}
                </div>
                {/* Jefe */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <span>
                    <span className="block text-sm font-medium text-ink-900">Jefe inmediato · 90°</span>
                    <span className="block text-xs text-ink-500">Siempre. El responsable de su sub-área, o su jefe inmediato si se puso en su ficha.</span>
                  </span>
                  {peso('MANAGER', true)}
                </div>
                {/* Pares */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <span className="flex flex-wrap items-center gap-3">
                    <span>
                      <span className="block text-sm font-medium text-ink-900">Pares · 180°</span>
                      <span className="block text-xs text-ink-500">Compañeros de su mismo nivel y su misma sub-área (o área). Los elige el sistema.</span>
                    </span>
                    <Select aria-label="Cuántos pares" className="w-36" value={form.peerCount} onChange={(evento) => setForm({ ...form, peerCount: Number(evento.target.value) })}>
                      <option value={0}>Ninguno</option>
                      {[1, 2, 3, 4, 5].map((cuantos) => (
                        <option key={cuantos} value={cuantos}>
                          {cuantos} {cuantos === 1 ? 'par' : 'pares'}
                        </option>
                      ))}
                    </Select>
                  </span>
                  {peso('PEER', form.peerCount > 0)}
                </div>
                {/* Colaboradores */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <span className="flex flex-wrap items-center gap-3">
                    <span>
                      <span className="block text-sm font-medium text-ink-900">Colaboradores · 270°</span>
                      <span className="block text-xs text-ink-500">Quienes la tienen como jefe la califican a ella. Los elige el sistema.</span>
                    </span>
                    <Select
                      aria-label="Cuántos colaboradores"
                      className="w-40"
                      value={form.directReportCount}
                      onChange={(evento) => setForm({ ...form, directReportCount: Number(evento.target.value) })}
                    >
                      <option value={0}>Ninguno</option>
                      {[1, 2, 3, 4, 5, 6, 8, 10].map((cuantos) => (
                        <option key={cuantos} value={cuantos}>
                          Hasta {cuantos}
                        </option>
                      ))}
                      <option value={100}>Todos los que tenga</option>
                    </Select>
                  </span>
                  {peso('DIRECT_REPORT', form.directReportCount > 0)}
                </div>
                {/* Clientes internos */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <span className="space-y-2">
                    <span className="block">
                      <span className="block text-sm font-medium text-ink-900">Clientes internos · 360°</span>
                      <span className="block text-xs text-ink-500">Personas de otras áreas a las que atiende.</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <Select
                        aria-label="Cómo se eligen los clientes internos"
                        className="w-72"
                        value={form.clientMode}
                        onChange={(evento) => setForm({ ...form, clientMode: evento.target.value as typeof form.clientMode })}
                      >
                        <option value="NONE">Ninguno</option>
                        <option value="NOMINATION">La persona los propone y su jefe aprueba</option>
                        <option value="MANUAL">Los asigno yo a mano</option>
                      </Select>
                      {form.clientMode === 'NOMINATION' ? (
                        <span className="flex items-center gap-1.5 text-xs text-ink-700">
                          entre
                          <input
                            type="number"
                            min={1}
                            max={10}
                            aria-label="Mínimo de clientes"
                            value={form.clientMin}
                            onChange={(evento) => setForm({ ...form, clientMin: Math.max(1, Math.min(10, Number(evento.target.value) || 1)) })}
                            className="focus-ring h-8 w-14 rounded-lg border border-line bg-surface px-2 text-right text-sm"
                          />
                          y
                          <input
                            type="number"
                            min={1}
                            max={10}
                            aria-label="Máximo de clientes"
                            value={form.clientMax}
                            onChange={(evento) => setForm({ ...form, clientMax: Math.max(1, Math.min(10, Number(evento.target.value) || 1)) })}
                            className="focus-ring h-8 w-14 rounded-lg border border-line bg-surface px-2 text-right text-sm"
                          />
                          por persona
                        </span>
                      ) : null}
                    </span>
                  </span>
                  {peso('CLIENT', form.clientMode !== 'NONE')}
                </div>
              </div>
              {form.peerCount > 0 || form.directReportCount > 0 || form.clientMode !== 'NONE' ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-line bg-paper px-4 py-3 text-sm text-ink-700">
                  La persona ve lo de pares, colaboradores y clientes solo si respondieron al menos
                  <input
                    type="number"
                    min={1}
                    max={10}
                    aria-label="Mínimo de respuestas para mostrar"
                    value={form.anonymityMin}
                    onChange={(evento) => setForm({ ...form, anonymityMin: Math.max(1, Math.min(10, Number(evento.target.value) || 1)) })}
                    className="focus-ring h-8 w-14 rounded-lg border border-line bg-surface px-2 text-right text-sm"
                  />
                  <Ayuda sobre="el anonimato">
                    Con una sola respuesta de un colaborador, la persona sabría quién fue aunque diga «anónimo». Por debajo de este número esa
                    perspectiva no se le muestra por separado; sí cuenta en su nota final. Quien administra ve todo.
                  </Ayuda>
                </div>
              ) : null}
              {total === 0 ? <p className="border-t border-line px-4 py-2 text-xs text-warn">Alguna perspectiva tiene que pesar en la nota final.</p> : null}
            </div>
          );
        })()}

        <div className="space-y-2 rounded-xl bg-paper p-4">
          <Casilla
            checked={form.visibleToEmployee}
            onChange={(valor) => setForm({ ...form, visibleToEmployee: valor })}
            label="La persona ve su resultado"
            hint="Solo después de que se entregue cada evaluación."
          />
          <Casilla
            checked={form.requiresSignature}
            onChange={(valor) => setForm({ ...form, requiresSignature: valor })}
            label="La persona firma que la conversación ocurrió"
            hint="Firmar no es estar de acuerdo: es lo que convierte la evaluación en evidencia."
          />
          {form.selfEvaluation ? (
            <Casilla
              checked={form.managerSeesSelf}
              onChange={(valor) => setForm({ ...form, managerSeesSelf: valor })}
              label="El jefe ve la autoevaluación al calificar"
              hint="Ayuda a preparar la conversación, pero puede arrastrar su nota hacia la de la persona. Solo la ve si ya se entregó."
            />
          ) : null}
        </div>

        <div className="rounded-xl border border-dashed border-line-strong p-4">
          <Casilla
            checked={form.isTest}
            onChange={(valor) => setForm({ ...form, isTest: valor })}
            label="Es una campaña de prueba"
            hint="Al abrirla no se genera nada ni se avisa a nadie: asignas a mano a quién evaluar para ver cómo funciona. No entra en el histórico y se puede eliminar."
          />
        </div>
      </div>
    </Modal>
  );
}

function Casilla({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (valor: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(evento) => onChange(evento.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-[var(--brand-primary)]"
      />
      <span className="min-w-0">
        <span className="block text-sm text-ink-900">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-ink-500">{hint}</span>
      </span>
    </label>
  );
}

/**
 * LO QUE PASO AL ABRIR, dicho entero.
 *
 * Abrir en silencio dejando gente fuera es como se descubre en diciembre que media empresa no fue
 * evaluada. Aqui se dice cuantas se generaron y, sobre todo, a quien NO se le pudo asignar jefe y
 * por que — que casi siempre significa que a su area le falta responsable.
 */
function ResultadoApertura({
  datos,
  onCerrar,
}: {
  datos: { ciclo: Ciclo; resultado: AperturaDeCiclo };
  onCerrar: () => void;
}) {
  const contar = (filas: { motivo: string }[]) => {
    const porMotivo = new Map<string, number>();
    for (const fila of filas) porMotivo.set(fila.motivo, (porMotivo.get(fila.motivo) ?? 0) + 1);
    return [...porMotivo.entries()];
  };
  const porMotivo = contar(datos.resultado.sinEvaluador);
  const sinFormulario = contar(datos.resultado.sinFormulario);

  return (
    <Modal
      open
      onOpenChange={(abierto) => {
        if (!abierto) onCerrar();
      }}
      icon={Play}
      title="Campaña abierta"
      description={datos.ciclo.name}
      footer={
        <div className="flex justify-end">
          <Button onClick={onCerrar}>Entendido</Button>
        </div>
      }
    >
      <p className="font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">
        {datos.resultado.evaluaciones}
      </p>
      <p className="mt-1 text-sm text-ink-500">evaluaciones generadas y avisadas a sus evaluadores</p>

      {datos.resultado.sinEvaluador.length > 0 ? (
        <div className="mt-5 rounded-xl bg-warn-soft px-4 py-3">
          <p className="flex items-start gap-2 text-sm leading-relaxed text-warn">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>
              <strong>{datos.resultado.sinEvaluador.length} personas se quedaron sin quien las evalue.</strong> No
              se les invento un evaluador: eso se descubre cuando alguien recibe una evaluacion que no
              le toca.
            </span>
          </p>
          <ul className="mt-3 space-y-1">
            {porMotivo.map(([motivo, cuantas]) => (
              <li key={motivo} className="text-sm text-ink-700">
                <span className="font-semibold tabular-nums">{cuantas}</span>{' '}
                {MOTIVOS_SIN_EVALUADOR[motivo as keyof typeof MOTIVOS_SIN_EVALUADOR]}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-ink-700">
            El responsable de cada area se asigna en <strong>Configuración → Areas</strong>. Al asignarlo,
            el proximo ciclo ya generara sus evaluaciones.
          </p>
        </div>
      ) : null}

      {/*
        Y QUIEN NO ENCAJO EN NINGUN FORMULARIO (Decision #139). Es otra cosa que quedarse sin jefe,
        y se arregla en otro sitio: ahi falta un formulario para ese cargo, o falta el general.
      */}
      {datos.resultado.sinFormulario.length > 0 ? (
        <div className="mt-4 rounded-xl bg-warn-soft px-4 py-3">
          <p className="flex items-start gap-2 text-sm leading-relaxed text-warn">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>
              <strong>
                La campaña no alcanza a {datos.resultado.sinFormulario.length} personas.
              </strong>{' '}
              Ningun formulario del ciclo cubre su cargo, y no se les puso el primero que habia:
              preguntarle a un conductor por competencias de analista se descubre cuando ya lo
              respondio.
            </span>
          </p>
          <ul className="mt-3 space-y-1">
            {sinFormulario.map(([motivo, cuantas]) => (
              <li key={motivo} className="text-sm text-ink-700">
                <span className="font-semibold tabular-nums">{cuantas}</span>{' '}
                {MOTIVOS_SIN_FORMULARIO[motivo as keyof typeof MOTIVOS_SIN_FORMULARIO]}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-ink-700">
            Si la campaña era solo para esos cargos, no hay nada que arreglar. Si no, se anade al
            ciclo un formulario que cubra ese cargo, o uno sin cargos que recoja al resto.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

/**
 * LOS RESULTADOS DE UNA CAMPAÑA, A PANTALLA COMPLETA (2026-10-15).
 *
 * Eran una ventana más con todo apilado: cifras, competencias, cortes, brecha y 900 filas, una debajo
 * de otra. El cliente lo pidió así: *«una ventana solo para eso, grande, que se vea bien»*. Ahora es
 * una capa de la aplicación con cuatro pestañas, cada una para UNA pregunta de quien administra:
 *
 *   Resumen       ¿cómo nos fue?             nota final, distribución, grupos, áreas y cargos
 *   Competencias  ¿en qué estamos flojos?    de la más floja a la más fuerte, y dónde está peor
 *   Personas      ¿cómo le fue a cada quien? la nota final y lo que la forma, con buscador
 *   Seguimiento   ¿quién falta?              qué jefe tiene evaluaciones pendientes, y la evidencia
 *
 * Vive DENTRO de Desempeño y no en Seguimiento de formación: el cliente pidió que no se mezclen, y
 * quien lee esto (Gestión Humana) no es quien lee el cumplimiento de la formación.
 */
type PestanaDeResultados = 'resumen' | 'competencias' | 'personas' | 'seguimiento';

function VerConsolidado({ datos: inicial, onCerrar }: { datos: Consolidado; onCerrar: () => void }) {
  const { showToast } = useToast();
  const [bajando, setBajando] = useState(false);
  const [pestana, setPestana] = useState<PestanaDeResultados>('resumen');
  /*
    POR AREA O SUB-AREA (2026-10-21). Una campaña por nivel junta gente de muchas areas; el recorte lo
    hace el servidor, asi que las cuatro pestañas, las cifras de arriba y el Excel dicen lo mismo.
  */
  const [datos, setDatos] = useState(inicial);
  const [areaId, setAreaId] = useState<string>('');
  const [cargandoArea, setCargandoArea] = useState(false);
  const areas = inicial.areas ?? [];
  const grandes = areas.filter((area) => area.parentId === null);
  const elegirArea = (nueva: string) => {
    setAreaId(nueva);
    setCargandoArea(true);
    void getConsolidado(inicial.cycle.id, nueva || null)
      .then(setDatos)
      .catch((error) => showToast({ kind: 'danger', title: 'No se pudo filtrar', description: motivoDelError(error) }))
      .finally(() => setCargandoArea(false));
  };

  const haySubAreas = (datos.porSubArea?.length ?? 0) > datos.porArea.length;
  const personas = datos.personas ?? [];
  const conNota = personas.filter((persona) => persona.notaFinal !== null);
  const avance = datos.total === 0 ? 0 : Math.round((datos.entregadas / datos.total) * 100);
  const delJefe = datos.items.filter((fila) => fila.reviewerRole === 'MANAGER' && fila.status === 'SUBMITTED');
  const firmables = datos.cycle.requiresSignature ? delJefe.length : 0;

  const bajar = async () => {
    setBajando(true);
    try {
      await descargarConsolidadoXlsx(datos.cycle.id, datos.cycle.name, areaId || null);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo generar el Excel', description: motivoDelError(error) });
    } finally {
      setBajando(false);
    }
  };

  /*
    LA DISTRIBUCION DE NOTAS FINALES: cuántas personas están en cada franja. Es lo primero que se
    pregunta en un comité («¿cuántos están por debajo?») y un promedio no lo contesta: un 70 de
    media puede ser todos en 70 o la mitad en 40.
  */
  const franjas = [
    { nombre: 'Por debajo de 60', color: 'bg-danger', cuantas: conNota.filter((p) => (p.notaFinal ?? 0) < 60).length },
    { nombre: 'De 60 a 79', color: 'bg-warn', cuantas: conNota.filter((p) => (p.notaFinal ?? 0) >= 60 && (p.notaFinal ?? 0) < 80).length },
    { nombre: '80 o más', color: 'bg-ok', cuantas: conNota.filter((p) => (p.notaFinal ?? 0) >= 80).length },
  ];
  const maxFranja = Math.max(1, ...franjas.map((franja) => franja.cuantas));

  const delta =
    datos.anterior && datos.anterior.promedio !== null && datos.promedioFinal != null
      ? Math.round((datos.promedioFinal - datos.anterior.promedio) * 10) / 10
      : null;

  return (
    <div aria-label={`Resultados de ${datos.cycle.name}`}>
      <header className="card px-5 pt-4">
        <button
          type="button"
          onClick={onCerrar}
          className="focus-ring mb-2 inline-flex items-center gap-1.5 rounded text-sm text-ink-500 hover:text-ink-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a campañas
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-xl font-semibold text-ink-900">{datos.cycle.name}</h2>
              <EstadoDelCiclo estado={datos.cycle.status} />
              {datos.cycle.isTest ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold text-ink-700">
                  <FlaskConical className="h-3 w-3" aria-hidden="true" />
                  PRUEBA
                </span>
              ) : null}
            </div>
            <p className="text-xs text-ink-500">
              {new Date(datos.cycle.startsAt).toLocaleDateString('es-CO')} al {new Date(datos.cycle.endsAt).toLocaleDateString('es-CO')} ·{' '}
              {datos.cycle.forms.map((cicloForm) => cicloForm.form.name).join(' + ')}
            </p>
          </div>
          {areas.length > 1 ? (
            <Select
              aria-label="Ver un área o sub-área"
              className="w-full sm:w-64"
              value={areaId}
              disabled={cargandoArea}
              onChange={(evento) => elegirArea(evento.target.value)}
            >
              <option value="">Todas las áreas</option>
              {grandes.map((area) => [
                <option key={area.id} value={area.id}>
                  {area.name} ({area.personas})
                </option>,
                ...areas
                  .filter((sub) => sub.parentId === area.id)
                  .map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {'   '}
                      {sub.name} ({sub.personas})
                    </option>
                  )),
              ])}
            </Select>
          ) : null}
          <Button variant="outline" loading={bajando} onClick={() => void bajar()}>
            <Download size={16} />
            {areaId ? 'Excel del área' : 'Excel completo'}
          </Button>
        </div>
        <nav className="mt-3 flex gap-1 overflow-x-auto" aria-label="Secciones de los resultados">
          {(
            [
              ['resumen', 'Resumen'],
              ['competencias', 'Competencias'],
              ['personas', `Personas (${personas.length})`],
              ['seguimiento', 'Seguimiento'],
            ] as const
          ).map(([clave, rotulo]) => (
            <button
              key={clave}
              type="button"
              aria-pressed={pestana === clave}
              onClick={() => setPestana(clave)}
              className={cn(
                'focus-ring shrink-0 border-b-2 px-3 pb-2.5 pt-1 text-sm transition-colors duration-150',
                pestana === clave ? 'font-semibold text-ink-900' : 'border-transparent text-ink-500 hover:text-ink-900',
              )}
              style={pestana === clave ? { borderColor: 'var(--brand-primary)' } : undefined}
            >
              {rotulo}
            </button>
          ))}
        </nav>
      </header>

      <main className="py-6">
        <div>
          {/* LAS CUATRO CIFRAS, siempre a la vista: es lo que se cita. */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="card p-4">
              <p className="text-xs text-ink-500">Nota final promedio</p>
              <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums" style={{ color: 'var(--brand-primary)' }}>
                {datos.promedioFinal == null ? '—' : `${datos.promedioFinal}%`}
              </p>
              {delta !== null && delta !== 0 ? (
                <p className={cn('mt-1 text-xs font-medium', delta > 0 ? 'text-ok' : 'text-warn')}>
                  {delta > 0 ? '+' : ''}
                  {delta} frente a {datos.anterior?.name}
                </p>
              ) : datos.pesos ? (
                <p className="mt-1 text-xs text-ink-500">{resumenDePesos(datos.pesos)}</p>
              ) : null}
            </div>
            <div className="card p-4">
              <p className="text-xs text-ink-500">Avance</p>
              <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">{avance}%</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper">
                <div className="h-full rounded-full bg-ok" style={{ width: `${avance}%` }} />
              </div>
              <p className="mt-1 text-xs text-ink-500">
                {datos.entregadas} de {datos.total} evaluaciones entregadas
              </p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-ink-500">Personas con nota final</p>
              <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">{conNota.length}</p>
              <p className="mt-1 text-xs text-ink-500">de {personas.length} evaluadas</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-ink-500">Firmadas</p>
              <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">{datos.firmadas}</p>
              <p className="mt-1 text-xs text-ink-500">
                {datos.cycle.requiresSignature ? `de ${firmables} evaluaciones de jefe entregadas` : 'esta campaña no pide firma'}
              </p>
            </div>
          </div>

          {pestana === 'resumen' ? (
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <section className="card p-5">
                <h3 className="font-display text-base font-semibold text-ink-900">Cómo se reparten las notas finales</h3>
                <p className="mt-0.5 text-xs text-ink-500">Cuántas personas hay en cada franja.</p>
                {conNota.length === 0 ? (
                  <p className="mt-6 text-sm text-ink-500">Todavía nadie tiene nota final.</p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {franjas.map((franja) => (
                      <li key={franja.nombre} className="flex items-center gap-3">
                        <span className="w-28 shrink-0 text-sm text-ink-700">{franja.nombre}</span>
                        <span className="h-6 flex-1 overflow-hidden rounded-md bg-paper">
                          <span className={cn('block h-full rounded-md', franja.color)} style={{ width: `${(franja.cuantas / maxFranja) * 100}%` }} />
                        </span>
                        <span className="w-20 shrink-0 text-right text-sm tabular-nums text-ink-900">
                          <strong>{franja.cuantas}</strong>{' '}
                          <span className="text-xs text-ink-500">({Math.round((franja.cuantas / conNota.length) * 100)}%)</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card p-5">
                <h3 className="font-display text-base font-semibold text-ink-900">Por grupo del modelo</h3>
                <p className="mt-0.5 text-xs text-ink-500">En qué bloque estamos más flojos.</p>
                {(datos.porGrupo?.length ?? 0) === 0 ? (
                  <p className="mt-6 text-sm text-ink-500">Sin respuestas todavía.</p>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {datos.porGrupo?.map((grupo) => (
                      <BarraDeResultado key={grupo.nombre} nombre={grupo.nombre} promedio={grupo.promedio} />
                    ))}
                  </ul>
                )}
              </section>

              {datos.porArea.length > 0 ? <Corte titulo="Por área" grupos={datos.porArea} /> : null}
              {haySubAreas ? <Corte titulo="Por sub-área" grupos={datos.porSubArea ?? []} /> : null}
              {datos.porCargo.length > 0 ? <Corte titulo="Por cargo" grupos={datos.porCargo} /> : null}
              {datos.porFormulario.length > 1 ? (
                <Corte titulo="Por modelo" grupos={datos.porFormulario.map((fila) => ({ ...fila, nombre: fila.name }))} />
              ) : null}
            </div>
          ) : null}

          {pestana === 'competencias' ? (
            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section className="card p-5">
                <h3 className="font-display text-base font-semibold text-ink-900">En qué estamos flojos</h3>
                <p className="mt-0.5 text-xs text-ink-500">
                  De la competencia más floja a la más fuerte. Despliega una para ver en qué área y cargo está peor y qué formación la refuerza.
                </p>
                {datos.porCompetencia.length === 0 ? (
                  <p className="mt-6 text-sm text-ink-500">Sin respuestas todavía.</p>
                ) : (
                  <ul className="mt-4 space-y-1.5">
                    {datos.porCompetencia.map((competencia) => (
                      <Competencia key={competencia.competencyId} datos={competencia} />
                    ))}
                  </ul>
                )}
              </section>
              <section className="card p-5">
                <h3 className="font-display text-base font-semibold text-ink-900">Cómo se ven frente a cómo los ve su jefe</h3>
                <p className="mt-0.5 text-xs text-ink-500">
                  Las mayores diferencias entre la autoevaluación y la del jefe. En positivo, se puso más nota de la que le pusieron.
                </p>
                {(datos.brecha?.length ?? 0) === 0 ? (
                  <p className="mt-6 text-sm text-ink-500">Aparece cuando alguien tenga las dos entregadas.</p>
                ) : (
                  <ul className="mt-4 overflow-hidden rounded-xl bg-paper">
                    {datos.brecha.slice(0, 12).map((fila) => (
                      <li key={fila.subjectUserId} className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2.5 last:border-b-0">
                        <span className="min-w-0 truncate text-sm text-ink-900">{fila.subjectName ?? 'Sin nombre'}</span>
                        <span className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-ink-500">
                          <span>
                            {fila.auto} / {fila.jefe}
                          </span>
                          <span className={cn('rounded-full px-2 py-0.5 font-semibold', fila.diferencia > 0 ? 'bg-warn-soft text-warn' : 'bg-info-soft text-info')}>
                            {fila.diferencia > 0 ? '+' : ''}
                            {fila.diferencia}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : null}

          {pestana === 'personas' ? (
            personas.length > 0 ? (
              <NotaFinalPorPersona personas={personas} />
            ) : (
              <p className="mt-6 text-sm text-ink-500">Esta campaña no tiene evaluaciones.</p>
            )
          ) : null}

          {pestana === 'seguimiento' ? <SeguimientoDeCampana datos={datos} /> : null}
        </div>
      </main>
    </div>
  );
}

/**
 * «ENVIAR RECORDATORIO» (2026-10-19, pedido del cliente). Avisa ahora a quien tiene evaluaciones sin
 * entregar en esta campaña, un aviso por persona con cuantas le faltan. No repite a nadie el mismo dia:
 * si se pulsa dos veces, la segunda dice que ya estaban avisados.
 */
function BotonRecordar({ ciclo, compacto = false }: { ciclo: Ciclo; compacto?: boolean }) {
  const { showToast } = useToast();
  const [enviando, setEnviando] = useState(false);
  const recordar = async () => {
    setEnviando(true);
    try {
      const resultado = await recordarPendientes(ciclo.id);
      showToast(
        resultado.enviados > 0
          ? {
              kind: 'success',
              title: `Recordatorio enviado a ${resultado.enviados} ${resultado.enviados === 1 ? 'persona' : 'personas'}`,
              description: resultado.yaAvisadosHoy > 0 ? `${resultado.yaAvisadosHoy} ya tenían el aviso de hoy.` : undefined,
            }
          : {
              kind: 'success',
              title: resultado.evaluadoresConPendientes === 0 ? 'Nadie tiene evaluaciones pendientes' : 'Todos ya recibieron el recordatorio hoy',
            },
      );
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo enviar el recordatorio', description: motivoDelError(error) });
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Button size="sm" variant="outline" loading={enviando} onClick={() => void recordar()} title="Avisar ahora a quien tiene evaluaciones sin entregar">
      <BellRing size={14} />
      {compacto ? null : 'Enviar recordatorio'}
    </Button>
  );
}

/** Una barra de resultado con el color de su franja: se lee sin leer el número. */
function BarraDeResultado({ nombre, promedio }: { nombre: string; promedio: number | null }) {
  return (
    <li className="flex items-center gap-3">
      <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{nombre}</span>
      {promedio === null ? (
        <span className="shrink-0 text-xs text-ink-500">no suma a la nota</span>
      ) : (
        <>
          <span className="h-2 w-40 shrink-0 overflow-hidden rounded-full bg-paper">
            <span
              className={cn('block h-full rounded-full', promedio < 60 ? 'bg-danger' : promedio < 80 ? 'bg-warn' : 'bg-ok')}
              style={{ width: `${promedio}%` }}
            />
          </span>
          <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-900">{promedio}%</span>
        </>
      )}
    </li>
  );
}

/**
 * EL SEGUIMIENTO DE LA CAMPAÑA: quién falta. Lo que se mira cada semana mientras está abierta.
 *
 * Por EVALUADOR y no por persona evaluada: a quien hay que escribirle es al jefe que tiene doce sin
 * entregar, no a las doce personas. Las autoevaluaciones pendientes van aparte, en una cifra: cada
 * una la debe una persona distinta y no hay a quién perseguir en bloque.
 */
type FiltroDeEstado = 'TODOS' | 'PENDIENTE' | 'ENTREGADA' | 'SIN_FIRMA' | 'FIRMADA';
type FiltroDeNota = 'TODAS' | 'BAJA' | 'MEDIA' | 'ALTA';
const ESTADOS_DE_EVALUACION: readonly { valor: FiltroDeEstado; rotulo: string }[] = [
  { valor: 'TODOS', rotulo: 'Todas' },
  { valor: 'PENDIENTE', rotulo: 'Pendientes' },
  { valor: 'ENTREGADA', rotulo: 'Entregadas' },
  { valor: 'SIN_FIRMA', rotulo: 'Entregadas sin firmar' },
  { valor: 'FIRMADA', rotulo: 'Firmadas' },
];
const NOTAS_DE_EVALUACION: readonly { valor: FiltroDeNota; rotulo: string }[] = [
  { valor: 'TODAS', rotulo: 'Todas' },
  { valor: 'BAJA', rotulo: 'Por debajo de 60' },
  { valor: 'MEDIA', rotulo: 'De 60 a 79' },
  { valor: 'ALTA', rotulo: '80 o más' },
];

function SeguimientoDeCampana({ datos }: { datos: Consolidado }) {
  const [busca, setBusca] = useState('');
  /*
    FILTROS DE «EVALUACION POR EVALUACION» (2026-10-21). La busqueda encuentra a una persona, pero no
    contesta «¿que falta?», «¿quien saco menos de 60?» ni «¿que dijeron los pares?». Van ocultos en
    el boton «Filtros», como en Modelos y Campañas, y lo puesto se ve en etiquetas que se quitan.
  */
  const [estado, setEstado] = useState<FiltroDeEstado>('TODOS');
  const [perspectiva, setPerspectiva] = useState<'TODAS' | Perspectiva>('TODAS');
  const [nota, setNota] = useState<FiltroDeNota>('TODAS');
  const perspectivasPresentes = (['MANAGER', 'SELF', 'PEER', 'DIRECT_REPORT', 'CLIENT'] as Perspectiva[]).filter((clave) =>
    datos.items.some((fila) => fila.reviewerRole === clave),
  );
  const filtrosActivos = (estado !== 'TODOS' ? 1 : 0) + (perspectiva !== 'TODAS' ? 1 : 0) + (nota !== 'TODAS' ? 1 : 0);
  const porEvaluador = new Map<string, { nombre: string; total: number; entregadas: number }>();
  let autoPendientes = 0;
  for (const fila of datos.items) {
    if (fila.reviewerRole === 'SELF') {
      if (fila.status !== 'SUBMITTED') autoPendientes += 1;
      continue;
    }
    const actual = porEvaluador.get(fila.evaluatorUserId) ?? { nombre: fila.evaluatorName ?? 'Sin nombre', total: 0, entregadas: 0 };
    actual.total += 1;
    if (fila.status === 'SUBMITTED') actual.entregadas += 1;
    porEvaluador.set(fila.evaluatorUserId, actual);
  }
  const evaluadores = [...porEvaluador.values()].sort((a, b) => b.total - b.entregadas - (a.total - a.entregadas));
  const conPendientes = evaluadores.filter((evaluador) => evaluador.entregadas < evaluador.total).length;

  const termino = busca.trim().toLowerCase();
  const filas = datos.items.filter((fila) => {
    if (termino && !`${fila.subjectName ?? ''} ${fila.evaluatorName ?? ''} ${fila.subjectArea ?? ''}`.toLowerCase().includes(termino)) return false;
    const entregada = fila.status === 'SUBMITTED';
    if (estado === 'PENDIENTE' && entregada) return false;
    if (estado === 'ENTREGADA' && !entregada) return false;
    if (estado === 'SIN_FIRMA' && (!entregada || fila.reviewerRole !== 'MANAGER' || fila.signedAt)) return false;
    if (estado === 'FIRMADA' && !fila.signedAt) return false;
    if (perspectiva !== 'TODAS' && fila.reviewerRole !== perspectiva) return false;
    if (nota !== 'TODAS') {
      if (fila.score === null) return false;
      const valor = Number(fila.score);
      if (nota === 'BAJA' && valor >= 60) return false;
      if (nota === 'MEDIA' && (valor < 60 || valor >= 80)) return false;
      if (nota === 'ALTA' && valor < 80) return false;
    }
    return true;
  });
  const { visibles, paginador } = usePaginacion(filas);

  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-ink-900">Quién califica y cuánto le falta</h3>
            {datos.cycle.status === 'OPEN' && conPendientes > 0 ? <BotonRecordar ciclo={datos.cycle} /> : null}
          </div>
          <p className="mt-0.5 text-xs text-ink-500">
            {conPendientes === 0 ? 'Todos los evaluadores entregaron.' : `${conPendientes} evaluadores con evaluaciones pendientes, primero los que más deben.`}
          </p>
          <ul className="mt-4 max-h-[420px] divide-y divide-line overflow-y-auto">
            {evaluadores.map((evaluador) => {
              const pct = Math.round((evaluador.entregadas / evaluador.total) * 100);
              return (
                <li key={evaluador.nombre + evaluador.total} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{evaluador.nombre}</span>
                  <span className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-paper">
                    <span className={cn('block h-full rounded-full', pct === 100 ? 'bg-ok' : 'bg-warn')} style={{ width: `${pct}%` }} />
                  </span>
                  <span className="w-24 shrink-0 text-right text-xs tabular-nums text-ink-700">
                    {evaluador.total - evaluador.entregadas === 0 ? 'al día' : `faltan ${evaluador.total - evaluador.entregadas} de ${evaluador.total}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <div className="space-y-6">
          <section className="card p-5">
            <h3 className="font-display text-base font-semibold text-ink-900">Autoevaluaciones</h3>
            <p className="mt-2 font-display text-[28px] font-bold leading-none tabular-nums text-ink-900">{autoPendientes}</p>
            <p className="mt-1 text-xs text-ink-500">pendientes de entregar por la propia persona</p>
          </section>
          {datos.porArea.length > 0 ? <Corte titulo="Avance por área" grupos={datos.porArea} /> : null}
        </div>
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-ink-900">Evaluación por evaluación</h3>
            <p className="mt-0.5 text-xs text-ink-500">
              La evidencia: quién evaluó a quién, cuándo y si está firmada. El Excel la trae entera.
              {filas.length !== datos.items.length ? ` Se ven ${filas.length} de ${datos.items.length}.` : ''}
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <BotonDeFiltros
              activos={filtrosActivos}
              onLimpiar={() => {
                setEstado('TODOS');
                setPerspectiva('TODAS');
                setNota('TODAS');
              }}
            >
              <OpcionesDeFiltro titulo="Estado" opciones={ESTADOS_DE_EVALUACION} valor={estado} onCambiar={setEstado} />
              <OpcionesDeFiltro
                titulo="Quién califica"
                opciones={[
                  { valor: 'TODAS' as const, rotulo: 'Todos' },
                  ...perspectivasPresentes.map((clave) => ({ valor: clave, rotulo: PERSPECTIVAS[clave].label })),
                ]}
                valor={perspectiva}
                onCambiar={setPerspectiva}
              />
              <OpcionesDeFiltro titulo="Nota" opciones={NOTAS_DE_EVALUACION} valor={nota} onCambiar={setNota} />
            </BotonDeFiltros>
            <Input
              type="search"
              aria-label="Buscar en las evaluaciones"
              placeholder="Buscar por nombre o área"
              className="min-w-0 flex-1 sm:w-64"
              value={busca}
              onChange={(evento) => setBusca(evento.target.value)}
            />
          </div>
        </div>
        {filtrosActivos > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {estado !== 'TODOS' ? (
              <EtiquetaDeFiltro texto={ESTADOS_DE_EVALUACION.find((fila) => fila.valor === estado)?.rotulo ?? ''} onQuitar={() => setEstado('TODOS')} />
            ) : null}
            {perspectiva !== 'TODAS' ? <EtiquetaDeFiltro texto={PERSPECTIVAS[perspectiva].label} onQuitar={() => setPerspectiva('TODAS')} /> : null}
            {nota !== 'TODAS' ? (
              <EtiquetaDeFiltro texto={NOTAS_DE_EVALUACION.find((fila) => fila.valor === nota)?.rotulo ?? ''} onQuitar={() => setNota('TODAS')} />
            ) : null}
          </div>
        ) : null}
        <div className="mt-4 overflow-x-auto">
          <Table>
            <THead>
              <Tr>
                <Th>Evaluada</Th>
                <Th>Perspectiva</Th>
                <Th>Quién califica</Th>
                <Th>Estado</Th>
                <Th className="text-right">Nota</Th>
              </Tr>
            </THead>
            <TBody>
              {visibles.map((fila) => (
                <Tr key={fila.id}>
                  <Td>
                    <p className="font-medium text-ink-900">{fila.subjectName ?? '—'}</p>
                    <p className="text-xs text-ink-500">{fila.subjectArea ?? ''}</p>
                  </Td>
                  <Td className="text-sm text-ink-700">{PERSPECTIVAS[fila.reviewerRole].label}</Td>
                  <Td className="text-sm text-ink-700">{fila.reviewerRole === 'SELF' ? 'La misma persona' : (fila.evaluatorName ?? '—')}</Td>
                  <Td>
                    {fila.status === 'SUBMITTED' ? (
                      <StatusPill kind={fila.signedAt ? 'ok' : 'info'} label={fila.signedAt ? 'FIRMADA' : 'ENTREGADA'} />
                    ) : (
                      <StatusPill kind="neutral" label="PENDIENTE" />
                    )}
                  </Td>
                  <Td className="text-right tabular-nums text-ink-900">{fila.score === null ? '—' : `${Math.round(Number(fila.score))}%`}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          {paginador}
        </div>
      </section>
    </div>
  );
}

/**
 * UNA COMPETENCIA EN EL ANALISIS: la nota, la brecha, y dónde está peor.
 *
 * ─── LA BARRA ES LO QUE SE LEE, EL NUMERO LO QUE SE CITA ───
 *
 * Doce competencias con doce porcentajes en una columna se leen de una en una; con barra, el
 * patrón se ve sin leer ninguna. El número se queda al lado porque es lo que se escribe después en
 * el acta del comité.
 *
 * ─── EL COLOR DICE SI HAY QUE HACER ALGO, Y NO ES DECORACION ───
 *
 * Por debajo de 60 hay un problema, entre 60 y 80 hay margen, por encima está bien. No se inventa
 * aquí: es la misma banda que usa el resto del producto para el cumplimiento. Sin umbral, un 58 %
 * y un 88 % se ven igual de largos y hay que compararlos a mano.
 *
 * ─── LA BRECHA ENTRE EL JEFE Y LA AUTOEVALUACION ───
 *
 * Solo se enseña cuando la campaña tuvo autoevaluación y hay las dos notas. Es el dato que más se
 * usa en la reunión: si el jefe puntúa por debajo, hay una conversación pendiente; si por encima,
 * alguien que se subestima. Se dice en puntos y con signo, que es como se cuenta.
 */
function Competencia({ datos }: { datos: ResultadoDeCompetencia }) {
  const [abierta, setAbierta] = useState(false);
  const sinNota = datos.promedio === null;
  const brecha =
    datos.promedioJefe !== null && datos.promedioAuto !== null
      ? Math.round((datos.promedioJefe - datos.promedioAuto) * 10) / 10
      : null;
  const tono =
    datos.promedio === null
      ? 'bg-line'
      : datos.promedio < 60
        ? 'bg-danger'
        : datos.promedio < 80
          ? 'bg-warn'
          : 'bg-ok';

  return (
    <li className="rounded-lg bg-paper">
      <button
        type="button"
        onClick={() => setAbierta((valor) => !valor)}
        aria-expanded={abierta}
        disabled={sinNota}
        className="focus-ring flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left disabled:cursor-default"
      >
        {sinNota ? (
          <span className="w-4 shrink-0" />
        ) : abierta ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-500" aria-hidden />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-500" aria-hidden />
        )}
        <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{datos.name}</span>
        {sinNota ? (
          <span className="shrink-0 text-xs text-ink-500">solo texto</span>
        ) : (
          <>
            <span className="hidden h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-surface sm:block">
              <span className={cn('block h-full rounded-full', tono)} style={{ width: `${datos.promedio}%` }} />
            </span>
            <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-900">
              {datos.promedio}%
            </span>
          </>
        )}
      </button>

      {abierta && !sinNota ? (
        <div className="border-t border-line px-3 py-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
            <span>
              sobre <span className="tabular-nums text-ink-700">{datos.respuestas}</span> respuestas
            </span>
            {datos.promedioJefe !== null ? (
              <span>
                el jefe: <span className="font-semibold tabular-nums text-ink-700">{datos.promedioJefe}%</span>
              </span>
            ) : null}
            {datos.promedioAuto !== null ? (
              <span>
                se autoevalúan: <span className="font-semibold tabular-nums text-ink-700">{datos.promedioAuto}%</span>
              </span>
            ) : null}
            {brecha !== null && brecha !== 0 ? (
              <span className={brecha < 0 ? 'text-warn' : 'text-info'}>
                {brecha < 0
                  ? `el jefe puntúa ${Math.abs(brecha)} puntos por debajo`
                  : `el jefe puntúa ${brecha} puntos por encima`}
              </span>
            ) : null}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <ListaDeCorte titulo="Peor en estas áreas" cortes={datos.porArea} />
            <ListaDeCorte titulo="Peor en estos cargos" cortes={datos.porCargo} />
          </div>

          {/*
            Y AQUI SE CIERRA EL CIRCULO CON EL PLAN. La competencia declara qué formación la
            refuerza (`suggestedActivityId`), y ese dato existía en el catálogo sin que lo leyera
            nadie. Con una nota baja delante, es la frase que convierte un diagnóstico en un renglón
            del plan del año que viene.
          */}
          {datos.formacion ? (
            <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
              La refuerza:
              <Link
                href={`/contenido-formativo/${datos.formacion.id}`}
                className="focus-ring font-medium text-ink-700 underline underline-offset-2 hover:text-ink-900"
              >
                {datos.formacion.name}
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Las tres peores de un corte. Más de tres es una tabla, y esto se lee de un vistazo. */
function ListaDeCorte({ titulo, cortes }: { titulo: string; cortes: CortePorCompetencia[] }) {
  if (cortes.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{titulo}</p>
      <ul className="mt-1 space-y-0.5">
        {cortes.slice(0, 3).map((corte) => (
          <li key={corte.nombre} className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate text-ink-700">{corte.nombre}</span>
            <span className="shrink-0 font-semibold tabular-nums text-ink-900">{corte.promedio}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * UN CORTE DE LA CAMPAÑA ENTERA: por área o por cargo, de peor a mejor.
 *
 * Contesta otra pregunta que la lista de competencias: no «qué falla» sino «quién va peor», que es
 * lo que decide a quién se le lleva primero la formación. Se dice también cuántas entregaron,
 * porque un promedio sobre tres evaluaciones de veinte no es el promedio del área: es el de tres
 * personas, y confundirlo lleva a decidir sobre humo.
 */
function Corte({ titulo, grupos }: { titulo: string; grupos: GrupoDeCiclo[] }) {
  return (
    <section className="card p-5">
      <h3 className="font-display text-base font-semibold text-ink-900">{titulo}</h3>
      <p className="mt-0.5 text-xs text-ink-500">Entregadas de las generadas y el promedio de lo entregado, de peor a mejor.</p>
      <ul className="mt-4 max-h-[360px] overflow-y-auto rounded-xl bg-paper">
        {grupos.map((grupo) => (
          <li
            key={grupo.nombre}
            className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-3 py-2 last:border-0"
          >
            <span className="min-w-0 truncate text-sm text-ink-900">{grupo.nombre}</span>
            <span className="shrink-0 text-xs text-ink-500">
              <span className="tabular-nums">{grupo.entregadas}</span> de{' '}
              <span className="tabular-nums">{grupo.total}</span> ·{' '}
              {grupo.promedio === null ? (
                'sin nota'
              ) : (
                <span className="font-semibold tabular-nums text-ink-900">{grupo.promedio}%</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
/**
 * LA NOTA FINAL DE CADA PERSONA (2026-10-15), con lo que la forma: lo que le puso su jefe, lo que se
 * puso ella y, si los hubo, pares o clientes. Se ordena de la mas baja a la mas alta: la lista se lee
 * para decidir con quien hablar primero.
 */
function NotaFinalPorPersona({ personas }: { personas: ResultadoDePersona[] }) {
  const ordenadas = [...personas].sort((a, b) => (a.notaFinal ?? 101) - (b.notaFinal ?? 101));
  const { visibles, paginador } = usePaginacion(ordenadas);
  const perspectivas = (['MANAGER', 'SELF', 'PEER', 'DIRECT_REPORT', 'CLIENT'] as Perspectiva[]).filter((perspectiva) =>
    personas.some((persona) => persona.porPerspectiva[perspectiva] !== undefined),
  );
  return (
    <section className="mt-6">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">Nota final por persona</h3>
      <div className="mt-3 overflow-x-auto">
        <Table>
          <THead>
            <Tr>
              <Th>Nombre</Th>
              {perspectivas.map((perspectiva) => (
                <Th key={perspectiva} className="text-right">
                  {PERSPECTIVAS[perspectiva].label}
                </Th>
              ))}
              <Th className="text-right">Nota final</Th>
            </Tr>
          </THead>
          <TBody>
            {visibles.map((persona) => (
              <Tr key={persona.subjectUserId}>
                <Td>
                  <p className="font-medium text-ink-900">{persona.subjectName ?? '—'}</p>
                  <p className="text-xs text-ink-500">{[persona.subjectJobTitle, persona.subjectArea].filter(Boolean).join(' · ')}</p>
                </Td>
                {perspectivas.map((perspectiva) => (
                  <Td key={perspectiva} className="text-right tabular-nums text-ink-700">
                    {persona.porPerspectiva[perspectiva] === undefined ? '—' : `${Math.round(persona.porPerspectiva[perspectiva] ?? 0)}%`}
                  </Td>
                ))}
                <Td className="text-right font-semibold tabular-nums text-ink-900">
                  {persona.notaFinal === null ? (
                    <span className="text-xs font-normal text-ink-500">pendiente</span>
                  ) : (
                    `${Math.round(persona.notaFinal)}%`
                  )}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
        {paginador}
      </div>
    </section>
  );
}

// ─────────────────────────────  SEGUIMIENTO GENERAL  ─────────────────────────────

/**
 * EL SEGUIMIENTO DE TODO EL DESEMPEÑO, no de una campaña (2026-10-15, pedido del cliente).
 *
 * Los resultados de una campaña contestan «¿cómo nos fue en ESTA?». Esto contesta lo que se pregunta
 * quien lleva el proceso un martes cualquiera: ¿qué está abierto y cuánto falta?, ¿quién debe
 * evaluaciones?, ¿cuántas firmas faltan?, ¿vamos mejor o peor que antes? y ¿en qué competencias
 * seguimos flojos? Todo en una pantalla, y de cada cosa se baja a los resultados de su campaña.
 *
 * Las campañas de PRUEBA no cuentan salvo que se pidan: mezclar un ensayo con la historia real es
 * exactamente lo que la marca de prueba existe para evitar.
 */
function SeguimientoGeneral({ onFoco, onIr }: { onFoco: (enFoco: boolean) => void; onIr: (pestana: Pestana) => void }) {
  const [ciclos, setCiclos] = useState<Ciclo[] | null>(null);
  const [detalle, setDetalle] = useState<Map<string, Consolidado>>(new Map());
  const [conPruebas, setConPruebas] = useState(false);
  const [abierto, setAbierto] = useState<Consolidado | null>(null);
  useEffect(() => onFoco(abierto !== null), [abierto, onFoco]);
  /*
    LO QUE FALTA CONFIGURAR (2026-10-19). Es lo primero que hay que ver al entrar si no esta hecho:
    sin nivel, un cargo cae en el modelo general; sin responsable, nadie califica a esa area.
  */
  const [porConfigurar, setPorConfigurar] = useState<{ cargosSinNivel: number; cargos: number; areasSinResponsable: number } | null>(null);
  useEffect(() => {
    void Promise.all([listCatalog('job-titles'), listCatalog('areas')])
      .then(([cargos, areas]) => {
        const activos = cargos.filter((cargo) => cargo.active);
        setPorConfigurar({
          cargos: activos.length,
          cargosSinNivel: activos.filter((cargo) => !cargo.jobLevelId).length,
          areasSinResponsable: areas.filter((area) => area.active && !area.responsibleUserId).length,
        });
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    void listCiclos()
      .then(setCiclos)
      .catch(() => setCiclos([]));
  }, []);

  const visibles = useMemo(
    () => (ciclos ?? []).filter((ciclo) => ciclo.status !== 'DRAFT' && (conPruebas || !ciclo.isTest)),
    [ciclos, conPruebas],
  );

  /*
    SE PIDE EL DETALLE SOLO DE LO QUE SE ENSEÑA: las abiertas (para los pendientes) y las seis
    últimas (para la evolución). Pedir el consolidado de diez años de campañas para pintar seis barras
    sería pagar mucho por nada.
  */
  useEffect(() => {
    const ordenadas = [...visibles].sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const quiero = new Set(
      [...(ciclos ?? []).filter((ciclo) => ciclo.status === 'OPEN'), ...ordenadas.slice(0, 6)].map((ciclo) => ciclo.id),
    );
    const faltan = [...quiero].filter((id) => !detalle.has(id));
    if (faltan.length === 0) return;
    void Promise.all(faltan.map((id) => getConsolidado(id).catch(() => null))).then((filas) =>
      setDetalle((actual) => {
        const nuevo = new Map(actual);
        for (const fila of filas) if (fila) nuevo.set(fila.cycle.id, fila);
        return nuevo;
      }),
    );
  }, [visibles, detalle, ciclos]);

  if (!ciclos) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (abierto) return <VerConsolidado datos={abierto} onCerrar={() => setAbierto(null)} />;

  const abiertas = visibles.filter((ciclo) => ciclo.status === 'OPEN');
  const pendientes = abiertas.reduce((suma, ciclo) => suma + (ciclo.cifras.total - ciclo.cifras.entregadas), 0);
  const cronologicas = [...visibles].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const conResultado = cronologicas
    .map((ciclo) => ({ ciclo, datos: detalle.get(ciclo.id) }))
    .filter((fila) => fila.datos && fila.datos.promedioFinal != null)
    .slice(-6);
  const ultima = conResultado[conResultado.length - 1];
  const penultima = conResultado[conResultado.length - 2];
  const delta =
    ultima?.datos?.promedioFinal != null && penultima?.datos?.promedioFinal != null
      ? Math.round((ultima.datos.promedioFinal - penultima.datos.promedioFinal) * 10) / 10
      : null;

  // Firmas pendientes: evaluaciones de jefe entregadas y sin firmar, en las campañas que piden firma.
  const sinFirmar = [...detalle.values()]
    .filter((datos) => visibles.some((ciclo) => ciclo.id === datos.cycle.id) && datos.cycle.requiresSignature)
    .reduce(
      (suma, datos) =>
        suma + datos.items.filter((fila) => fila.reviewerRole === 'MANAGER' && fila.status === 'SUBMITTED' && !fila.signedAt).length,
      0,
    );

  // Quién debe evaluaciones, sumando todas las campañas abiertas.
  const deudores = new Map<string, { nombre: string; pendientes: number; campanas: Set<string> }>();
  for (const ciclo of abiertas) {
    for (const fila of detalle.get(ciclo.id)?.items ?? []) {
      if (fila.reviewerRole === 'SELF' || fila.status === 'SUBMITTED') continue;
      const actual = deudores.get(fila.evaluatorUserId) ?? { nombre: fila.evaluatorName ?? 'Sin nombre', pendientes: 0, campanas: new Set<string>() };
      actual.pendientes += 1;
      actual.campanas.add(ciclo.name);
      deudores.set(fila.evaluatorUserId, actual);
    }
  }
  const quienesDeben = [...deudores.values()].sort((a, b) => b.pendientes - a.pendientes).slice(0, 12);
  const flojas = (ultima?.datos?.porCompetencia ?? []).filter((competencia) => competencia.promedio !== null).slice(0, 5);
  // En curso: TODAS las abiertas, tambien las de prueba (van marcadas). El interruptor de pruebas es para las cifras.
  const enCurso = ciclos.filter((ciclo) => ciclo.status === 'OPEN').sort((a, b) => a.endsAt.localeCompare(b.endsAt));

  return (
    <div className="space-y-6">
      {/*
        LO PRIMERO AL ENTRAR: COMO VAN LAS CAMPAÑAS ABIERTAS (2026-10-19, pedido del cliente: «al entrar,
        ver como va la evaluacion que esta abierta»). Una tarjeta por campaña en curso con lo que se
        pregunta cada mañana: cuanto va, cuanto falta, cuantos dias quedan y a quien hay que perseguir.
      */}
      <section>
        <h2 className="mb-3 font-display text-lg font-semibold text-ink-900">Campañas en curso</h2>
        {enCurso.length === 0 ? (
          <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="text-sm text-ink-500">No hay ninguna campaña abierta en este momento.</p>
            <Button onClick={() => onIr('ciclos')}>
              <Plus size={16} />
              Nueva campaña
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {enCurso.map((ciclo) => {
              const datos = detalle.get(ciclo.id);
              const pct = ciclo.cifras.total === 0 ? 0 : Math.round((ciclo.cifras.entregadas / ciclo.cifras.total) * 100);
              const dias = Math.ceil((new Date(ciclo.endsAt).getTime() - Date.now()) / 864e5);
              const jefesConPendientes = new Set(
                (datos?.items ?? []).filter((fila) => fila.reviewerRole !== 'SELF' && fila.status !== 'SUBMITTED').map((fila) => fila.evaluatorUserId),
              ).size;
              const autoPendientes = (datos?.items ?? []).filter((fila) => fila.reviewerRole === 'SELF' && fila.status !== 'SUBMITTED').length;
              return (
                <article key={ciclo.id} className="card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-display text-base font-semibold text-ink-900">
                        {ciclo.name}
                        {ciclo.isTest ? <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold text-ink-700">PRUEBA</span> : null}
                      </p>
                      <p className={cn('mt-0.5 text-xs', dias <= 3 ? 'font-semibold text-warn' : 'text-ink-500')}>
                        {dias > 1 ? `Cierra en ${dias} días` : dias === 1 ? 'Cierra mañana' : dias === 0 ? 'Cierra hoy' : 'Pasó su fecha de cierre'} ·{' '}
                        {new Date(ciclo.endsAt).toLocaleDateString('es-CO')}
                      </p>
                    </div>
                    <p className="font-display text-[32px] font-bold leading-none tabular-nums" style={{ color: 'var(--brand-primary)' }}>
                      {pct}%
                    </p>
                  </div>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-paper">
                    <div className="h-full rounded-full transition-[width] duration-700 ease-pulse" style={{ width: `${pct}%`, backgroundColor: 'var(--brand-primary)' }} />
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      ['Entregadas', `${ciclo.cifras.entregadas} de ${ciclo.cifras.total}`],
                      ['Jefes con pendientes', datos ? String(jefesConPendientes) : '…'],
                      ['Autoevaluaciones sin entregar', datos ? String(autoPendientes) : '…'],
                      ['Firmadas', String(ciclo.cifras.firmadas)],
                    ].map(([rotulo, valor]) => (
                      <div key={rotulo} className="rounded-lg bg-paper px-3 py-2">
                        <dt className="text-[11px] leading-tight text-ink-500">{rotulo}</dt>
                        <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink-900">{valor}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    {ciclo.cifras.total > ciclo.cifras.entregadas ? <BotonRecordar ciclo={ciclo} /> : null}
                    <Button size="sm" onClick={() => (datos ? setAbierto(datos) : void getConsolidado(ciclo.id).then(setAbierto))}>
                      <Activity size={14} />
                      Ver progreso
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {porConfigurar && (porConfigurar.cargosSinNivel > 0 || porConfigurar.areasSinResponsable > 0) ? (
        <section className="card p-5">
          <h3 className="font-display text-base font-semibold text-ink-900">Lo que falta configurar</h3>
          <ul className="mt-3 space-y-2">
            {porConfigurar.cargosSinNivel > 0 ? (
              <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-paper px-3 py-2.5 text-sm">
                <span className="text-ink-700">
                  <strong className="tabular-nums">{porConfigurar.cargosSinNivel}</strong> de {porConfigurar.cargos} cargos sin nivel: responderían el modelo general.
                </span>
                <Button size="sm" variant="outline" onClick={() => onIr('modelos')}>
                  Clasificar cargos
                </Button>
              </li>
            ) : null}
            {porConfigurar.areasSinResponsable > 0 ? (
              <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-paper px-3 py-2.5 text-sm">
                <span className="text-ink-700">
                  <strong className="tabular-nums">{porConfigurar.areasSinResponsable}</strong> áreas o sub-áreas sin responsable: nadie calificaría a su gente.
                </span>
                <Link href="/configuracion" className="focus-ring rounded text-sm font-medium underline underline-offset-2" style={{ color: 'var(--brand-primary)' }}>
                  Ir a Configuración
                </Link>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-sm text-ink-500">
          Todas las campañas juntas.
          <Ayuda sobre="el inicio de desempeño">
            Qué está abierto, quién debe evaluaciones, cuántas firmas faltan y cómo evoluciona la nota final. De cada campaña se baja a
            su progreso (abierta) o a sus resultados (cerrada).
          </Ayuda>
        </p>
        {/* La accion principal, en la misma fila: no merece una linea para ella sola. */}
        <div className="flex items-center gap-3">
          <div className="w-52">
            <InterruptorDeFiltro rotulo="Incluir las de prueba" activo={conPruebas} onCambiar={setConPruebas} />
          </div>
          <Button onClick={() => onIr('ciclos')}>
            <Plus size={16} />
            Nueva campaña
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs text-ink-500">Campañas abiertas</p>
          <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">{abiertas.length}</p>
          <p className="mt-1 text-xs text-ink-500">de {visibles.length} con evaluaciones</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-ink-500">Evaluaciones por entregar</p>
          <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums" style={{ color: pendientes > 0 ? 'var(--warn)' : undefined }}>
            {pendientes}
          </p>
          <p className="mt-1 text-xs text-ink-500">en las campañas abiertas</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-ink-500">Firmas pendientes</p>
          <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">{sinFirmar}</p>
          <p className="mt-1 text-xs text-ink-500">evaluaciones de jefe entregadas sin firmar</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-ink-500">Nota final, última campaña</p>
          <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums" style={{ color: 'var(--brand-primary)' }}>
            {ultima?.datos?.promedioFinal != null ? `${ultima.datos.promedioFinal}%` : '—'}
          </p>
          <p className={cn('mt-1 text-xs', delta === null ? 'text-ink-500' : delta >= 0 ? 'text-ok' : 'text-warn')}>
            {delta === null ? (ultima ? ultima.ciclo.name : 'sin resultados aún') : `${delta >= 0 ? '+' : ''}${delta} frente a la anterior`}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="font-display text-base font-semibold text-ink-900">Cómo evoluciona la nota final</h3>
          <p className="mt-0.5 text-xs text-ink-500">Promedio de la nota final de cada campaña, de la más antigua a la más reciente.</p>
          {conResultado.length === 0 ? (
            <p className="mt-6 text-sm text-ink-500">Aparece cuando una campaña tenga notas finales.</p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {conResultado.map(({ ciclo, datos }) => (
                <li key={ciclo.id}>
                  <button
                    type="button"
                    onClick={() => datos && setAbierto(datos)}
                    className="focus-ring flex w-full items-center gap-3 rounded-lg text-left hover:bg-paper"
                  >
                    <span className="w-40 shrink-0 truncate text-sm text-ink-900">{ciclo.name}</span>
                    <span className="h-5 flex-1 overflow-hidden rounded-md bg-paper">
                      <span
                        className="block h-full rounded-md"
                        style={{ width: `${datos?.promedioFinal ?? 0}%`, backgroundColor: 'var(--brand-primary)' }}
                      />
                    </span>
                    <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-900">{datos?.promedioFinal}%</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h3 className="font-display text-base font-semibold text-ink-900">Quién debe evaluaciones</h3>
          <p className="mt-0.5 text-xs text-ink-500">Evaluadores con pendientes en las campañas abiertas, primero los que más deben.</p>
          {quienesDeben.length === 0 ? (
            <p className="mt-6 text-sm text-ink-500">{abiertas.length === 0 ? 'No hay campañas abiertas.' : 'Nadie debe evaluaciones.'}</p>
          ) : (
            <ul className="mt-4 divide-y divide-line">
              {quienesDeben.map((deudor) => (
                <li key={deudor.nombre + deudor.pendientes} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-ink-900">{deudor.nombre}</span>
                    <span className="block truncate text-xs text-ink-500">{[...deudor.campanas].join(' · ')}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-semibold tabular-nums text-warn">
                    {deudor.pendientes}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5 lg:col-span-2">
          <h3 className="font-display text-base font-semibold text-ink-900">Las competencias más flojas{ultima ? ` en ${ultima.ciclo.name}` : ''}</h3>
          <p className="mt-0.5 text-xs text-ink-500">Lo que hay que reforzar primero, con la formación que lo refuerza cuando el catálogo la declara.</p>
          {flojas.length === 0 ? (
            <p className="mt-6 text-sm text-ink-500">Aparece cuando haya respuestas.</p>
          ) : (
            <ul className="mt-4 grid gap-2 md:grid-cols-2">
              {flojas.map((competencia) => (
                <li key={competencia.competencyId} className="rounded-lg bg-paper px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{competencia.name}</span>
                    <span
                      className={cn(
                        'shrink-0 text-sm font-semibold tabular-nums',
                        (competencia.promedio ?? 0) < 60 ? 'text-danger' : (competencia.promedio ?? 0) < 80 ? 'text-warn' : 'text-ok',
                      )}
                    >
                      {competencia.promedio}%
                    </span>
                  </div>
                  {competencia.formacion ? (
                    <Link
                      href={`/contenido-formativo/${competencia.formacion.id}`}
                      className="focus-ring mt-1 block truncate text-xs text-ink-500 underline underline-offset-2 hover:text-ink-900"
                    >
                      La refuerza: {competencia.formacion.name}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h3 className="font-display text-base font-semibold text-ink-900">Todas las campañas</h3>
        </div>
        {visibles.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-500">Todavía no se ha abierto ninguna campaña.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <THead>
                <Tr>
                  <Th>Campaña</Th>
                  <Th>Estado</Th>
                  <Th>Avance</Th>
                  <Th className="text-right">Nota final</Th>
                  <Th className="text-right">Firmadas</Th>
                  <Th className="w-36 text-right">Resultados</Th>
                </Tr>
              </THead>
              <TBody>
                {[...visibles].sort((a, b) => b.startsAt.localeCompare(a.startsAt)).map((ciclo) => {
                  const pct = ciclo.cifras.total === 0 ? 0 : Math.round((ciclo.cifras.entregadas / ciclo.cifras.total) * 100);
                  const datos = detalle.get(ciclo.id);
                  return (
                    <Tr key={ciclo.id}>
                      <Td>
                        <p className="font-medium text-ink-900">{ciclo.name}</p>
                        <p className="text-xs text-ink-500">
                          {new Date(ciclo.startsAt).toLocaleDateString('es-CO')} al {new Date(ciclo.endsAt).toLocaleDateString('es-CO')}
                          {ciclo.isTest ? ' · prueba' : ''}
                        </p>
                      </Td>
                      <Td>
                        <EstadoDelCiclo estado={ciclo.status} />
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className="h-1.5 w-20 overflow-hidden rounded-full bg-paper">
                            <span className="block h-full rounded-full bg-ok" style={{ width: `${pct}%` }} />
                          </span>
                          <span className="text-xs tabular-nums text-ink-700">
                            {ciclo.cifras.entregadas}/{ciclo.cifras.total}
                          </span>
                        </div>
                      </Td>
                      <Td className="text-right tabular-nums text-ink-900">
                        {datos?.promedioFinal != null ? `${datos.promedioFinal}%` : '—'}
                      </Td>
                      <Td className="text-right tabular-nums text-ink-700">{ciclo.cifras.firmadas}</Td>
                      <Td className="text-right">
                        <Button variant="outline" size="sm" onClick={() => void getConsolidado(ciclo.id).then(setAbierto)}>
                          {ciclo.status === 'OPEN' ? 'Ver progreso' : 'Ver resultados'}
                        </Button>
                      </Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}

// ─────────────────────────────  CATALOGO  ─────────────────────────────

/**
 * MI BIBLIOTECA: las competencias propias de la empresa (2026-10-15). Los modelos se arman en su
 * pestaña; aqui se mantiene lo que hay —descripcion, la formacion que refuerza cada una— y se
 * duplica lo que se parece a lo que se quiere crear.
 */
function Catalogo() {
  const { showToast } = useToast();
  const [competencias, setCompetencias] = useState<Competencia[] | null>(null);
  const [editando, setEditando] = useState<Competencia | 'nueva' | null>(null);

  const cargar = () => {
    void listCompetencias()
      .then(setCompetencias)
      .catch(() => setCompetencias([]));
  };
  useEffect(cargar, []);

  const [borrandoCompetencia, setBorrandoCompetencia] = useState<Competencia | null>(null);
  const [motivoSinBorrar, setMotivoSinBorrar] = useState<string | null>(null);
  const cerrarBorrado = () => {
    setBorrandoCompetencia(null);
    setMotivoSinBorrar(null);
  };

  /*
    ELIMINAR UNA COMPETENCIA (2026-10-15, pedido del cliente). Solo si ningun modelo la usa y nadie la
    ha respondido; si no, se explica por que y se ofrece desactivarla, que la quita de los modelos
    nuevos sin tocar lo que ya se pregunto.
  */
  const borrar = async (competencia: Competencia) => {
    try {
      await borrarCompetencia(competencia.id);
      showToast({ kind: 'success', title: 'Competencia eliminada' });
      cerrarBorrado();
      cargar();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'COMPETENCY_IN_USE') {
        setMotivoSinBorrar(
          'Ya la usa algún modelo o tiene respuestas guardadas: borrarla cambiaría lo que se preguntó. Desactívala y dejará de ofrecerse para modelos nuevos.',
        );
      } else {
        showToast({ kind: 'danger', title: 'No se pudo eliminar', description: motivoDelError(error) });
      }
    }
  };

  const desactivar = async (competencia: Competencia) => {
    try {
      await actualizarCompetencia(competencia.id, { active: false });
      showToast({ kind: 'success', title: 'Competencia desactivada' });
      cerrarBorrado();
      cargar();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo desactivar', description: motivoDelError(error) });
    }
  };

  const duplicar = async (competencia: Competencia) => {
    try {
      const copia = await duplicarCompetencia(competencia.id);
      showToast({ kind: 'success', title: 'Competencia duplicada', description: copia.name });
      cargar();
      setEditando(copia);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo duplicar', description: motivoDelError(error) });
    }
  };

  if (!competencias) return <Skeleton className="h-64 w-full rounded-xl" />;

  return (
    <div className="space-y-8">
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink-900">Competencias</h2>
            <p className="text-sm text-ink-500">Lo que se evalua de una persona. Cada una con su escala.</p>
          </div>
          <Button onClick={() => setEditando('nueva')}>
            <Plus size={16} />
            Nueva competencia
          </Button>
        </div>

        {competencias.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="Todavía no hay competencias"
            description="Empieza por lo que de verdad evalua la empresa hoy: si existe un formato en papel, ese formato es la especificacion."
          />
        ) : (
          <div className="card overflow-x-auto">
            <Table>
              <THead>
                <Tr>
                  <Th>Competencia</Th>
                  <Th>Tipo</Th>
                  <Th>Estado</Th>
                  <Th className="w-24 text-right">Acciones</Th>
                </Tr>
              </THead>
              <TBody>
                {competencias.map((competencia) => (
                  <Tr key={competencia.id}>
                    <Td>
                      <p className="font-medium text-ink-900">{competencia.name}</p>
                      {competencia.description ? (
                        <p className="text-xs text-ink-500">{competencia.description}</p>
                      ) : null}
                    </Td>
                    <Td className="text-sm text-ink-700">{competencia.scale === 'TEXT_ONLY' ? 'Pregunta abierta' : 'Indicador'}</Td>
                    <Td>
                      <StatusPill
                        kind={competencia.active ? 'ok' : 'neutral'}
                        label={competencia.active ? 'ACTIVA' : 'INACTIVA'}
                      />
                    </Td>
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditando(competencia)} aria-label={`Editar ${competencia.name}`} title="Editar">
                          <Pencil size={14} />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => void duplicar(competencia)} aria-label={`Duplicar ${competencia.name}`} title="Duplicar">
                          <Copy size={14} />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setBorrandoCompetencia(competencia)} aria-label={`Eliminar ${competencia.name}`} title="Eliminar">
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </section>

      {borrandoCompetencia ? (
        <Modal
          open
          onOpenChange={(abierto) => {
            if (!abierto) cerrarBorrado();
          }}
          icon={Trash2}
          title="Eliminar la competencia"
          description={borrandoCompetencia.name}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={cerrarBorrado}>
                Cancelar
              </Button>
              {motivoSinBorrar ? (
                borrandoCompetencia.active ? <Button onClick={() => void desactivar(borrandoCompetencia)}>Desactivarla</Button> : null
              ) : (
                <Button variant="danger" onClick={() => void borrar(borrandoCompetencia)}>
                  Eliminar
                </Button>
              )}
            </div>
          }
        >
          <p className="text-sm leading-relaxed text-ink-700">
            {motivoSinBorrar ?? 'Se borra de tu biblioteca. Solo se puede si ningún modelo la usa y nadie la ha respondido.'}
          </p>
        </Modal>
      ) : null}

      {editando ? (
        <EditarCompetencia
          competencia={editando === 'nueva' ? null : editando}
          onCerrar={() => setEditando(null)}
          onGuardada={() => {
            setEditando(null);
            cargar();
            showToast({ kind: 'success', title: 'Competencia guardada' });
          }}
        />
      ) : null}

    </div>
  );
}

/**
 * UNA COMPETENCIA DE MI BIBLIOTECA (revisado el 2026-10-15 con el cliente).
 *
 * Dos preguntas que se fueron, y por que:
 *
 * - **El codigo.** Lo usa el sistema por dentro —para no duplicar una competencia al traerla de la
 *   biblioteca de la plataforma— y nadie lo lee. Pedirlo era hacer inventar un identificador a quien
 *   solo quiere escribir «Trabajo en equipo». Se genera solo a partir del nombre.
 * - **La escala.** Desde los modelos por grupos la escala la pone el GRUPO (Insuficiente, Regular,
 *   Bueno, Excelente), no cada competencia. Lo unico que la competencia decide es si se CALIFICA o se
 *   RESPONDE ESCRIBIENDO. Las competencias de antes conservan su escala para los modelos viejos.
 */
function EditarCompetencia({
  competencia,
  onCerrar,
  onGuardada,
}: {
  competencia: Competencia | null;
  onCerrar: () => void;
  onGuardada: () => void;
}) {
  const [form, setForm] = useState({
    name: competencia?.name ?? '',
    description: competencia?.description ?? '',
    abierta: competencia?.scale === 'TEXT_ONLY',
    active: competencia?.active ?? true,
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    // Se conserva la escala que ya tuviera (1 a 10, cumple/no cumple) mientras siga siendo indicador.
    const scale: EscalaCompetencia = form.abierta
      ? 'TEXT_ONLY'
      : competencia && competencia.scale !== 'TEXT_ONLY'
        ? competencia.scale
        : 'ONE_TO_FIVE';
    const cuerpo = { name: form.name.trim(), description: form.description.trim() || null, scale, active: form.active };
    try {
      if (competencia) {
        await actualizarCompetencia(competencia.id, cuerpo);
      } else {
        // Si el codigo que sale del nombre ya existe, se prueba con un sufijo.
        let creada = false;
        for (let intento = 0; intento < 9 && !creada; intento += 1) {
          try {
            await crearCompetencia({ ...cuerpo, code: codigoDesdeNombre(form.name, intento) });
            creada = true;
          } catch (fallo) {
            if (fallo instanceof ApiError && fallo.code === 'DUPLICATE_CODE') continue;
            throw fallo;
          }
        }
        if (!creada) throw new Error('No se encontró un código libre');
      }
      onGuardada();
    } catch (fallo) {
      setError(
        fallo instanceof ApiError && fallo.code === 'SCALE_LOCKED'
          ? 'Ya hay evaluaciones respondidas con esta competencia: no puede pasar de calificarse a responderse escribiendo, porque cambiaría lo que significan esas respuestas.'
          : (motivoDelError(fallo) ?? 'No se pudo guardar.'),
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(abierto) => {
        if (!abierto) onCerrar();
      }}
      title={competencia ? 'Editar competencia' : 'Nueva competencia'}
      icon={ListChecks}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button loading={guardando} disabled={form.name.trim().length < 3} onClick={() => void guardar()}>
            Guardar
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error ? <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}

        <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-2 gap-2">
          {[
            { abierta: false, titulo: 'Indicador', detalle: 'Se califica con la escala del grupo del modelo' },
            { abierta: true, titulo: 'Pregunta abierta', detalle: 'Se responde escribiendo y no suma a la nota' },
          ].map((opcion) => {
            const activa = form.abierta === opcion.abierta;
            return (
              <button
                key={opcion.titulo}
                type="button"
                role="radio"
                aria-checked={activa}
                onClick={() => setForm({ ...form, abierta: opcion.abierta })}
                className={cn('focus-ring rounded-xl border px-3 py-2.5 text-left transition-colors duration-150', activa ? '' : 'border-line hover:border-line-strong')}
                style={activa ? { borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' } : undefined}
              >
                <span className="block text-sm font-semibold" style={activa ? { color: 'var(--brand-primary)' } : undefined}>
                  {opcion.titulo}
                </span>
                <span className="mt-0.5 block text-xs text-ink-500">{opcion.detalle}</span>
              </button>
            );
          })}
        </div>

        <Field htmlFor="k-name" label={form.abierta ? 'Pregunta' : 'Nombre'} required>
          <Input
            id="k-name"
            value={form.name}
            onChange={(evento) => setForm({ ...form, name: evento.target.value })}
            placeholder={form.abierta ? 'Logros del periodo' : 'Trabajo en equipo'}
            maxLength={120}
          />
        </Field>

        <Field
          htmlFor="k-desc"
          label={form.abierta ? 'Qué se espera que respondan' : 'Qué se espera'}
          ayuda="Lo lee quien califica, en el momento de calificar. Es lo que hace que dos jefes evalúen parecido."
        >
          <Textarea
            id="k-desc"
            rows={3}
            value={form.description}
            onChange={(evento) => setForm({ ...form, description: evento.target.value })}
            maxLength={500}
          />
        </Field>

        {competencia ? (
          <Casilla
            checked={form.active}
            onChange={(valor) => setForm({ ...form, active: valor })}
            label="Activa"
            hint="Una competencia inactiva no se ofrece para modelos nuevos, y sigue viéndose en las evaluaciones ya respondidas."
          />
        ) : null}
      </div>
    </Modal>
  );
}

/** Un código interno a partir del nombre: quien administra no tiene por qué inventarse uno. */
function codigoDesdeNombre(nombre: string, intento: number): string {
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

