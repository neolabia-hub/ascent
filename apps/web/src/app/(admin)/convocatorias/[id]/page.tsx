'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpCircle,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  MoreVertical,
  Pencil,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { ApiError, motivoDelError } from '@/lib/api';
import {
  adjustProjected,
  cancelOffering,
  getAlCancelar,
  type AlCancelar,
  deleteOffering,
  duplicateOffering,
  completeOffering,
  enrollOffering,
  getPendingInvites,
  type PendingInvites,
  getOffering,
  getRoster,
  migrateOfferingVersion,
  publishOffering,
  reprogramOffering,
  updateOffering,
  waiveAssignment,
  type MigrationPolicyCode,
  type MotivoNoLaCumplio,
  type PersonaBase,
  type PersonaPorConvocar,
  type OfferingDetail,
  type OfferingStatus,
  type RosterRow,
  cambiarConvocaANuevos,
} from '@/lib/delivery-api';
import { cuandoEsLaConvocatoria } from '@/lib/offering-kind';
import { formatCalendarDate, formatDate } from '@/lib/format';
import { listCatalog, listPickableUsers, type PickableUser } from '@/lib/admin-api';
import {
  convocatoriaExistente,
  cuerpoDeConvocatoria,
  loQueFaltaEnLaConvocatoria,
  AsistenteDeConvocatoria,
  bloqueosDeLaConvocatoria,
  hoyEnBogota,
  OfferingForm,
  type OfferingFormCatalogs,
  type OfferingFormValue,
  esExterna,
} from '@/components/modules/delivery/offering-form';
import { EximirObligacion } from '@/components/modules/admin/eximir-obligacion';
import { ListaDeAsistencia } from '@/components/modules/delivery/lista-de-asistencia';
import { useCan } from '@/components/providers/session-provider';
import { MultiSelect } from '@/components/ui/multi-select';
import { SesionEnSala } from '@/components/modules/delivery/sesion-en-sala';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { PersonPicker } from '@/components/ui/person-picker';
import { cn } from '@/components/ui/cn';
import { Drawer } from '@/components/ui/drawer';
import { Modal } from '@/components/ui/modal';
import { Popover } from '@/components/ui/popover';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

import { StatusPill, type StatusPillKind } from '@/components/ui/status-pill';
import { useToast } from '@/components/ui/toast';

/** Doce por pagina: lo que cabe sin que la tarjeta empuje a la lista de inscritos fuera de la vista. */
const FALTAN_POR_PAGINA = 12;

const STATUS_LABEL: Record<OfferingStatus, { kind: StatusPillKind; label: string }> = {
  DRAFT: { kind: 'neutral', label: 'BORRADOR' },
  PUBLISHED: { kind: 'info', label: 'PUBLICADA' },
  IN_PROGRESS: { kind: 'warn', label: 'EN CURSO' },
  COMPLETED: { kind: 'ok', label: 'EJECUTADA' },
  CANCELLED: { kind: 'danger', label: 'CANCELADA' },
};

/**
 * QUE LE PASA A LA GENTE al apuntar la convocatoria a la version nueva. La politica se eligio al
 * PUBLICAR esa version y aqui solo se explica: quien autoriza tiene que leer la consecuencia en
 * castellano, no el nombre de un enum.
 */
/** Que paso en la jornada anterior, en las palabras con que se decide si citarla otra vez. */
const MOTIVO_NO_LA_CUMPLIO: Record<MotivoNoLaCumplio, string> = {
  AUSENTE: 'No asistió',
  JUSTIFICADA: 'Justificó su falta',
  SIN_MARCAR: 'No consta su asistencia',
  ASISTIO_SIN_TERMINAR: 'Asistió pero no terminó',
  REPROBO: 'Reprobó',
  CANCELADA: 'Se canceló su jornada',
};

const MIGRATION_EFFECT: Record<MigrationPolicyCode, string> = {
  FINISH_OLD:
    'Quien ya estaba inscrito TERMINA en la versión anterior. La versión nueva la veran solo quiénes se inscriban de aquí en adelante.',
  MOVE_NOT_STARTED:
    'Pasan a la versión nueva quiénes todavía no han abierto nada. Quien ya empezo termina en la anterior, para no quitarle el avance.',
  RESTART_NEW:
    'Todos los que no han cerrado pasan a la versión nueva y vuelven a empezar. Lo ya completado no se toca.',
};

type GrupoDeAtencion = 'SIN_CITAR' | 'NO_CUMPLIERON' | 'EN_OTRA' | 'AQUI' | 'CUMPLIDAS';
type FiltroDeAtencion = 'FALTAN' | 'TODAS' | GrupoDeAtencion;

/** Como se nombra y se marca cada situacion: la etiqueta de la fila y el filtro de arriba. */
const SITUACION: Record<GrupoDeAtencion, { filtro: string; etiqueta: string; tono: StatusPillKind; ayuda: string }> = {
  SIN_CITAR: {
    filtro: 'Sin citar',
    etiqueta: 'SIN CITAR',
    tono: 'warn',
    ayuda: 'La deben y nunca se les ha citado. Son los que hay que convocar.',
  },
  NO_CUMPLIERON: {
    filtro: 'No la cumplieron',
    etiqueta: 'NO LA CUMPLIÓ',
    tono: 'danger',
    ayuda: 'Ya se les citó a una jornada que pasó y la siguen debiendo. Volver a citarlas es decisión tuya; si no, exímelas con su motivo.',
  },
  EN_OTRA: {
    filtro: 'En otra jornada',
    etiqueta: 'EN OTRA JORNADA',
    tono: 'info',
    ayuda: 'Ya tienen otra jornada que va a pasar. No se ofrecen aquí: citarlas las sacaría de esa.',
  },
  AQUI: {
    filtro: 'Citadas aquí',
    etiqueta: 'CITADA AQUÍ',
    tono: 'ok',
    ayuda: 'Ya están inscritas en esta jornada. Su asistencia se toma en la lista de inscritos.',
  },
  CUMPLIDAS: {
    filtro: 'Ya la cumplieron',
    etiqueta: 'CUMPLIDA',
    tono: 'neutral',
    ayuda: 'La cumplieron o están eximidas: cuentan para la cobertura y ya no hay nada que hacer con ellas.',
  },
};

/** Cuantas filas se pintan de entrada; el resto al pedirlo. */
const FILAS_A_LA_VISTA = 25;

/**
 * A QUIENES ATIENDE ESTA JORNADA — UNA SOLA VENTANA, COMO LA GESTION DE UNA SESION (2026-12-14).
 *
 * Habia dos ventanas parecidas —«Faltan por convocar» y «Proyectados»— y la segunda solo daba cifras.
 * Ahora es una, con la forma con que los LMS de referencia (Docebo, Cornerstone, Moodle) enseñan a
 * los inscritos de una sesion: FILTROS con su numero arriba, UNA lista donde cada persona lleva la
 * etiqueta de su situacion, y la accion masiva del grupo filtrado. «Faltan por convocar» la abre con
 * su filtro puesto. Un buscador para cuando son muchas: buscar a alguien no deberia obligar a saber
 * antes en que grupo esta.
 */
function QuienesAtiende({
  abierta,
  onCerrar,
  enfoque,
  pendientes,
  congelados,
  congeladosEl,
  puedeConvocar,
  puedeEximir,
  busy,
  onConvocar,
  onConvocarGrupo,
  onEximir,
  onAjustar,
  delPlan,
}: {
  /** Del plan anual: el congelado es el denominador de la cobertura. Fuera del plan solo vale el de hoy (#207). */
  delPlan: boolean;
  abierta: boolean;
  onCerrar: () => void;
  /** FALTAN = se abre filtrando a quienes faltan por convocar. */
  enfoque: 'FALTAN' | 'TODOS';
  pendientes: PendingInvites;
  congelados: number | null;
  congeladosEl: string | null;
  /** La jornada esta abierta y es con fecha: se puede citar desde aqui. */
  puedeConvocar: boolean;
  puedeEximir: boolean;
  busy: boolean;
  onConvocar: (userId: string) => void;
  onConvocarGrupo: (grupo: 'SIN_CITAR' | 'NO_CUMPLIERON') => void;
  onEximir: (persona: PersonaPorConvocar) => void;
  onAjustar: (() => void) | null;
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroDeAtencion>('TODAS');
  const [cuantas, setCuantas] = useState(FILAS_A_LA_VISTA);

  useEffect(() => {
    if (!abierta) return;
    setBusca('');
    setCuantas(FILAS_A_LA_VISTA);
    setFiltro(enfoque === 'FALTAN' ? 'FALTAN' : 'TODAS');
  }, [abierta, enfoque]);

  const vencida = (p: PersonaPorConvocar) =>
    p.vencida ? <span className="font-medium text-danger"> · vencida desde el {formatDate(p.dueAt)}</span> : null;
  const enJornada = (jornada: { id: string; code: string; scheduledDate: string | null } | null) =>
    jornada ? (
      <>
        {' en '}
        <Link href={`/convocatorias/${jornada.id}`} className="font-mono hover:underline">
          {jornada.code}
        </Link>
        {jornada.scheduledDate ? ` del ${formatCalendarDate(jornada.scheduledDate)}` : ''}
      </>
    ) : null;
  const convocar = (id: string) =>
    puedeConvocar ? (
      <Button variant="ghost" size="sm" onClick={() => onConvocar(id)} disabled={busy}>
        Convocar
      </Button>
    ) : null;

  type Fila = {
    grupo: GrupoDeAtencion;
    persona: PersonaBase;
    detalle: React.ReactNode;
    acciones?: React.ReactNode;
    etiqueta?: string;
  };
  const filas: Fila[] = [
    ...pendientes.faltan.map((p) => ({
      grupo: 'SIN_CITAR' as const,
      persona: p,
      detalle: (
        <>
          {p.jobTitle.name} · {p.area.name}
          {vencida(p)}
        </>
      ),
      acciones: convocar(p.id),
    })),
    ...pendientes.noLaCumplieron.map((p) => ({
      grupo: 'NO_CUMPLIERON' as const,
      persona: p,
      detalle: (
        <>
          {MOTIVO_NO_LA_CUMPLIO[p.motivo]}
          {enJornada(p.jornada)}
          {vencida(p)}
        </>
      ),
      acciones: (
        <>
          {p.assignmentId && puedeEximir ? (
            <Button variant="ghost" size="sm" onClick={() => onEximir(p)} disabled={busy}>
              Eximir
            </Button>
          ) : null}
          {convocar(p.id)}
        </>
      ),
    })),
    ...pendientes.citadasEnOtra.map((p) => ({
      grupo: 'EN_OTRA' as const,
      persona: p,
      detalle: <>Citada{enJornada(p.jornada)}</>,
    })),
    ...pendientes.citadasAqui.map((p) => ({
      grupo: 'AQUI' as const,
      persona: p,
      detalle: (
        <>
          {p.jobTitle.name} · {p.area.name}
        </>
      ),
    })),
    ...pendientes.yaLaCumplieron.map((p) => ({
      grupo: 'CUMPLIDAS' as const,
      persona: p,
      etiqueta: p.estado === 'EXIMIDA' ? 'EXIMIDA' : 'CUMPLIDA',
      detalle:
        p.estado === 'EXIMIDA' ? (
          <>Motivo: {p.motivo ?? 'sin motivo escrito'}</>
        ) : (
          <>
            Cumplida{p.fecha ? ` el ${formatDate(p.fecha)}` : ''}
            {p.motivo ? ` · convalidada: ${p.motivo}` : ''}
          </>
        ),
    })),
  ];

  const cuenta = (grupo: GrupoDeAtencion) => filas.filter((fila) => fila.grupo === grupo).length;
  const opciones: Array<{ id: FiltroDeAtencion; texto: string; n: number }> = [
    { id: 'FALTAN', texto: 'Faltan por convocar', n: cuenta('SIN_CITAR') + cuenta('NO_CUMPLIERON') },
    ...(['SIN_CITAR', 'NO_CUMPLIERON', 'EN_OTRA', 'AQUI', 'CUMPLIDAS'] as const).map((grupo) => ({
      id: grupo,
      texto: SITUACION[grupo].filtro,
      n: cuenta(grupo),
    })),
    { id: 'TODAS', texto: 'Todas', n: filas.length },
  ];

  const q = busca.trim().toLowerCase();
  const visibles = filas.filter((fila) => {
    const enFiltro =
      filtro === 'TODAS' ||
      (filtro === 'FALTAN' ? fila.grupo === 'SIN_CITAR' || fila.grupo === 'NO_CUMPLIERON' : fila.grupo === filtro);
    if (!enFiltro) return false;
    if (q === '') return true;
    const p = fila.persona;
    return (
      p.fullName.toLowerCase().includes(q) ||
      p.documentNumber.includes(q) ||
      p.jobTitle.name.toLowerCase().includes(q) ||
      p.area.name.toLowerCase().includes(q)
    );
  });

  /** La accion masiva del filtro, si la tiene: citar a todo el grupo, con confirmacion. */
  const masiva =
    puedeConvocar && (filtro === 'SIN_CITAR' || filtro === 'NO_CUMPLIERON') && cuenta(filtro) > 0 ? (
      <Button variant="outline" size="sm" onClick={() => onConvocarGrupo(filtro)} disabled={busy}>
        <UserPlus size={15} />
        {filtro === 'SIN_CITAR'
          ? cuenta(filtro) === 1
            ? 'Convocarla'
            : `Convocar a las ${cuenta(filtro)}`
          : cuenta(filtro) === 1
            ? 'Volver a citarla'
            : `Volver a citar a las ${cuenta(filtro)}`}
      </Button>
    ) : null;

  return (
    <Modal
      open={abierta}
      onOpenChange={(abrir) => {
        if (!abrir) onCerrar();
      }}
      size="lg"
      icon={Users}
      title="A quiénes atiende esta jornada"
      description={
        !delPlan
          ? `Hoy atiende a ${pendientes.proyectados}: los que la deben y esta jornada atiende.`
          : congelados !== null && congeladosEl
            ? `Se congelaron ${congelados} el ${formatDate(congeladosEl)}: es el denominador de la cobertura del plan. Hoy atiende a ${pendientes.proyectados}.`
            : `Hoy atiende a ${pendientes.proyectados}. Se congela al publicarla.`
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-ink-500">Los proyectados no son el cupo: el cupo se cambia con «Reprogramar».</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCerrar}>
              Cerrar
            </Button>
            {onAjustar ? (
              <Button variant="outline" onClick={onAjustar}>
                <SlidersHorizontal size={15} />
                Ajustar los proyectados
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      {/* LOS FILTROS, con su numero: se lee el reparto entero sin abrir nada. */}
      <div role="radiogroup" aria-label="Situación" className="mb-3 flex flex-wrap gap-1.5">
        {opciones.map((opcion) => {
          const activo = filtro === opcion.id;
          return (
            <button
              key={opcion.id}
              type="button"
              role="radio"
              aria-checked={activo}
              onClick={() => {
                setFiltro(opcion.id);
                setCuantas(FILAS_A_LA_VISTA);
              }}
              className={cn(
                'focus-ring inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors duration-150',
                activo
                  ? 'border-transparent bg-[var(--brand-primary)] text-white'
                  : 'border-line-strong bg-surface text-ink-700 hover:bg-paper',
              )}
            >
              {opcion.texto}
              <span className={cn('tabular-nums', activo ? 'text-white/80' : 'text-ink-500')}>{opcion.n}</span>
            </button>
          );
        })}
      </div>

      {/* Que significa lo que se esta mirando, y lo que se puede hacer con todo el grupo. */}
      {filtro !== 'TODAS' ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-paper px-3 py-2">
          <p className="min-w-0 flex-1 text-sm text-ink-700">
            {filtro === 'FALTAN'
              ? 'Las que la deben y no tienen una jornada por delante: nunca se les citó, o se les citó y no la cumplieron.'
              : SITUACION[filtro].ayuda}
          </p>
          {masiva}
        </div>
      ) : null}

      {filas.length > FALTAN_POR_PAGINA ? (
        <div className="relative mb-2">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
          <Input
            className="h-9 rounded-lg pl-9"
            placeholder="Buscar por nombre, cédula, cargo o área"
            aria-label="Buscar entre las personas que atiende esta jornada"
            value={busca}
            onChange={(event) => {
              setBusca(event.target.value);
              setCuantas(FILAS_A_LA_VISTA);
            }}
          />
        </div>
      ) : null}

      {visibles.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-500">
          {q !== '' ? 'Nadie coincide con la búsqueda.' : 'No hay nadie en esta situación.'}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {visibles.slice(0, cuantas).map((fila) => (
            <li key={`${fila.grupo}-${fila.persona.id}`} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-medium text-ink-900">{fila.persona.fullName}</p>
                  <StatusPill kind={SITUACION[fila.grupo].tono} label={fila.etiqueta ?? SITUACION[fila.grupo].etiqueta} />
                </div>
                <p className="mt-0.5 text-xs text-ink-500">{fila.detalle}</p>
              </div>
              {fila.acciones ? <div className="flex shrink-0 items-center gap-1">{fila.acciones}</div> : null}
            </li>
          ))}
        </ul>
      )}
      {visibles.length > cuantas ? (
        <button
          type="button"
          onClick={() => setCuantas((n) => n + 100)}
          className="focus-ring mt-2 rounded text-sm font-medium text-ink-700 hover:text-ink-900"
        >
          Ver más ({visibles.length - cuantas} sin mostrar)
        </button>
      ) : null}
    </Modal>
  );
}

/** Una fila del menu de mas acciones: icono, que hace y una linea de para que sirve. */
function AccionDelMenu({
  icono: Icono,
  texto,
  detalle,
  peligro = false,
  onClick,
}: {
  icono: typeof Copy;
  texto: string;
  detalle: string;
  peligro?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        'focus-ring flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150',
        peligro ? 'hover:bg-danger-soft' : 'hover:bg-paper',
      )}
    >
      <Icono size={16} strokeWidth={1.75} aria-hidden="true" className={cn('mt-0.5 shrink-0', peligro ? 'text-danger' : 'text-ink-500')} />
      <span className="min-w-0">
        <span className={cn('block text-sm font-medium', peligro ? 'text-danger' : 'text-ink-900')}>{texto}</span>
        <span className="block text-xs text-ink-500">{detalle}</span>
      </span>
    </button>
  );
}

function Stat({
  label,
  value,
  hint,
  accion,
  onAbrir,
  abrirEtiqueta,
}: {
  label: string;
  value: string | number;
  hint?: string;
  /** Accion pequeña en la esquina, para el numero que se puede corregir. */
  accion?: React.ReactNode;
  /**
   * LA CIFRA LLEVA A LO QUE CUENTA (2026-12-14): pulsarla enseña a las personas detras del numero.
   * Un numero que no se puede abrir obliga a buscar en otra parte a quienes son.
   */
  onAbrir?: () => void;
  /** Lo que dice el boton para quien navega con lector de pantalla: «Ver quienes faltan». */
  abrirEtiqueta?: string;
}) {
  const contenido = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.04em] text-ink-500">{label}</p>
        {onAbrir ? <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-ink-300" /> : accion}
      </div>
      <p className="mt-1 font-display text-[28px] font-bold tabular-nums text-ink-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-500">{hint}</p> : null}
    </>
  );
  if (onAbrir) {
    return (
      <button
        type="button"
        onClick={onAbrir}
        aria-label={abrirEtiqueta}
        className="card focus-ring p-4 text-left transition-shadow duration-150 hover:shadow-card-hover"
      >
        {contenido}
      </button>
    );
  }
  return <div className="card p-4">{contenido}</div>;
}

export default function ConvocatoriaDetallePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const [offering, setOffering] = useState<OfferingDetail | null>(null);
  /*
    AJUSTAR LOS PROYECTADOS ES OTRA COSA QUE PUBLICAR (2026-09-04).

    Vivia DENTRO del cajon de publicar, y ahi no tiene sentido: el numero acaba de derivarse de los
    obligados de hoy y no ha tenido tiempo de quedarse viejo. Ofrecer corregirlo en ese momento
    invita a teclear un numero sobre un dato que todavia es exacto — y el motivo, que es la
    evidencia que lee el auditor, acaba diciendo "ajuste inicial".

    La Regla de oro 3 sigue igual: el numero se DERIVA y se congela, y corregirlo exige motivo. Lo
    que cambia es CUANDO se ofrece: despues, sobre la cifra ya congelada, que es cuando la realidad
    se ha movido —"ingresaron 7 conductores despues de congelar"— y el motivo dice algo.
  */
  const [ajusteOpen, setAjusteOpen] = useState(false);
  const [ajusteCount, setAjusteCount] = useState('');
  const [ajusteReason, setAjusteReason] = useState('');
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [busy, setBusy] = useState(false);

  const [publishOpen, setPublishOpen] = useState(false);
  /*
    PUBLICAR Y CONVOCAR EN UN PASO (2026-12-14). Publicar y despues «Convocar a todos» eran dos
    acciones con dos confirmaciones para lo que casi siempre es lo mismo. Va marcado en las jornadas
    con fecha; en las que cada quien elige, desmarcado: ahi la gente se apunta sola.
  */
  const [convocarAlPublicar, setConvocarAlPublicar] = useState(true);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [alCancelar, setAlCancelar] = useState<AlCancelar | null>(null);
  const [eximirAlCancelar, setEximirAlCancelar] = useState(false);
  useEffect(() => {
    if (!cancelOpen) return;
    setAlCancelar(null);
    setEximirAlCancelar(false);
    void getAlCancelar(id).then(setAlCancelar).catch(() => setAlCancelar(null));
  }, [cancelOpen, id]);
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [migrateReason, setMigrateReason] = useState('');

  /** Quien falta por convocar. Se pide junto con lo demas: es parte de la foto, no un extra. */
  const [pendientes, setPendientes] = useState<PendingInvites | null>(null);
  /**
   * La ventana «A quienes atiende esta jornada», y con que grupos se abre: FALTAN desde la cifra
   * «Faltan por convocar», TODOS desde «Proyectados». `null` = cerrada.
   */
  const [atiende, setAtiende] = useState<'FALTAN' | 'TODOS' | null>(null);
  /** Convocar a un grupo entero pide confirmacion: a cada persona le llega un aviso. */
  const [confirmar, setConfirmar] = useState<'SIN_CITAR' | 'NO_CUMPLIERON' | null>(null);

  /** Reprogramar (publicada) y eliminar (borrador), cada uno con su cajon. */
  const router = useRouter();
  const [reprogramarOpen, setReprogramarOpen] = useState(false);
  const [eliminarOpen, setEliminarOpen] = useState(false);
  const [repro, setRepro] = useState({
    name: '',
    scheduledDate: '',
    startTime: '',
    endTime: '',
    windowStart: '',
    windowEnd: '',
    location: '',
    capacity: '',
    instructorUserId: '',
    instructorExternalName: '',
    teoricas: '',
    practicas: '',
    observations: '',
    reason: '',
  });

  /** A quien se esta eximiendo desde «No la cumplieron». */
  const [aEximir, setAEximir] = useState<PersonaPorConvocar | null>(null);
  const can = useCan();
  const puedeEximir = can('assignments:manage');

  /** Las que ya atiende la jornada (su acotamiento), en cualquier grupo. */
  const yaAtiende = new Set<string>(
    pendientes
      ? [
          ...pendientes.faltan,
          ...(pendientes.noLaCumplieron ?? []),
          ...(pendientes.citadasEnOtra ?? []),
          ...(pendientes.citadasAqui ?? []),
          ...(pendientes.yaLaCumplieron ?? []),
        ].map((p) => p.id)
      : [],
  );

  /** «Convocar a otra persona»: la plantilla se pide al abrir el cajon, no al cargar la pagina. */
  const [otrasOpen, setOtrasOpen] = useState(false);
  const [otrasIds, setOtrasIds] = useState<string[]>([]);
  const [personas, setPersonas] = useState<PickableUser[] | null>(null);
  const [personasError, setPersonasError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [detail, rosterResult, pendingResult] = await Promise.all([
        getOffering(id),
        getRoster(id),
        getPendingInvites(id).catch(() => null),
      ]);
      setOffering(detail);
      setRoster(rosterResult.items);
      setPendientes(pendingResult);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cargar la convocatoria', description: motivoDelError(error) });
    }
  }, [id, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const ajustar = async () => {
    const cantidad = Number(ajusteCount);
    if (!Number.isInteger(cantidad) || cantidad < 0 || ajusteReason.trim().length < 10) return;
    setBusy(true);
    try {
      const result = await adjustProjected(id, { projectedCount: cantidad, reason: ajusteReason.trim() });
      showToast(
        result.executed
          ? { kind: 'success', title: 'Proyectados ajustados', description: 'El motivo queda en la auditoria.' }
          : { kind: 'info', title: 'Enviado a aprobación', description: 'Un administrador debe autorizar el ajuste.' },
      );
      setAjusteOpen(false);
      setAjusteCount('');
      setAjusteReason('');
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo ajustar', description: error instanceof ApiError ? error.message : undefined });
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    setBusy(true);
    try {
      // Publicar ya no lleva ajuste: congela lo derivado y punto. Corregirlo es otra decision, con
      // su propio cajon (ver la nota de `ajusteOpen`). La API sigue admitiendo el override para no
      // romper a quien lo llame, pero la pantalla no lo manda.
      const result = await publishOffering(id, {});
      setPublishOpen(false);
      if (result.executed && convocarAlPublicar && offering?.kind !== 'PERMANENT') {
        // Convoca con el mismo camino del boton «Convocar a todos»: mismos avisos de cupo.
        await enrollObliged();
        return;
      }
      showToast(
        result.executed
          ? { kind: 'success', title: 'Convocatoria publicada', description: 'Los proyectados quedaron congelados.' }
          : { kind: 'info', title: 'Enviada a aprobación', description: 'Un administrador debe autorizar la publicación.' },
      );
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo publicar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      const result = await cancelOffering(id, cancelReason, eximirAlCancelar);
      showToast(
        result.executed
          ? { kind: 'success', title: 'Convocatoria cancelada' }
          : { kind: 'info', title: 'Enviada a aprobación', description: 'Un administrador debe autorizar la cancelacion.' },
      );
      setCancelOpen(false);
      setCancelReason('');
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cancelar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };


  /** Convocar a UNA persona. El reparto no siempre es "todos": a veces se cita de a uno. */
  const convocarA = async (userId: string) => {
    setBusy(true);
    try {
      const result = await enrollOffering(id, { userIds: [userId] });
      showToast({
        kind: result.enrolled > 0 ? 'success' : 'info',
        title: result.enrolled > 0 ? 'Convocada' : 'Ya estaba convocada',
      });
      await load();
    } catch (error) {
      showToast({
        kind: 'danger',
        title:
          error instanceof ApiError && error.code === 'OFFERING_CAPACITY_EXCEEDED'
            ? 'Se supera el cupo'
            : 'No se pudo convocar',
      });
    } finally {
      setBusy(false);
    }
  };

  /**
   * CONVOCAR A OTRA PERSONA (2026-12-14): quien no sale en «Faltan por convocar» —ingreso despues
   * de aprobarse el plan, o no entra en la tajada—. El servidor le exige la formacion en el mismo
   * acto si no la tiene, para no mandar a nadie a Quienes y volver.
   */
  const convocarOtras = async () => {
    if (otrasIds.length === 0) return;
    setBusy(true);
    try {
      const result = await enrollOffering(id, { userIds: otrasIds, exigirSiFalta: true });
      const restos = [
        result.exigidas ? `a ${result.exigidas} se le${result.exigidas === 1 ? '' : 's'} exigió la formación` : null,
        result.skipped > 0 ? `${result.skipped} ya estaban inscritas` : null,
        result.sinCupo > 0 ? `${result.sinCupo} sin cupo` : null,
      ].filter(Boolean).join(' · ');
      showToast({
        kind: result.sinCupo > 0 ? 'warning' : result.enrolled > 0 ? 'success' : 'info',
        title: result.enrolled > 0 ? `${result.enrolled} convocada${result.enrolled === 1 ? '' : 's'}` : 'Nadie nuevo que convocar',
        description: restos || undefined,
      });
      setOtrasOpen(false);
      setOtrasIds([]);
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo convocar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  /*
    LA ACCION QUE SE PIDIO DESDE LA FORMACION (2026-12-14): la pestaña Programacion manda aqui con
    `?accion=reprogramar|cancelar|eliminar|editar` y el cajon se abre solo, una vez POR CONVOCATORIA:
    duplicar navega a la copia sin recargar la pagina, y la copia tambien tiene que abrir su editor.
  */
  const accionHecha = useRef<string | null>(null);
  useEffect(() => {
    const accion = searchParams.get('accion');
    // Solo con la convocatoria de la direccion ya cargada: al navegar, la anterior sigue en pantalla.
    if (!offering || offering.id !== id || !accion || accionHecha.current === offering.id) return;
    accionHecha.current = offering.id;
    const abierta = offering.status === 'PUBLISHED' || offering.status === 'IN_PROGRESS';
    if (accion === 'reprogramar' && abierta) abrirReprogramar();
    if (accion === 'cancelar' && offering.status !== 'CANCELLED' && offering.status !== 'COMPLETED') setCancelOpen(true);
    if (accion === 'eliminar' && offering.status === 'DRAFT') setEliminarOpen(true);
    if (accion === 'editar' && offering.status === 'DRAFT') abrirEditar();
    // `abrirReprogramar` lee la convocatoria del estado: basta con esperar a que llegue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offering]);

  /*
    EDITAR EL BORRADOR AQUI MISMO, CON EL MISMO FORMULARIO (2026-12-14). Es `OfferingForm`, el que
    usa la pestaña Programacion de la formacion para crear y corregir: un solo editor, dos sitios
    donde se abre. Antes, para editar un borrador habia que saltar a la formacion y perder la
    convocatoria de vista.
  */
  const [editarOpen, setEditarOpen] = useState(false);
  const [formEditar, setFormEditar] = useState<OfferingFormValue | null>(null);
  const [catalogos, setCatalogos] = useState<OfferingFormCatalogs>({ regionals: [], jobTitles: [], areas: [], services: [] });
  const [gente, setGente] = useState<PickableUser[]>([]);
  const abrirEditar = () => {
    if (!offering) return;
    setFormEditar(convocatoriaExistente(offering));
    setEditarOpen(true);
    if (catalogos.regionals.length === 0) {
      void Promise.all([listCatalog('regionals'), listCatalog('job-titles'), listCatalog('areas'), listCatalog('services')])
        .then(([regionals, jobTitles, areas, services]) =>
          setCatalogos({
            regionals: regionals.filter((row) => row.active),
            jobTitles: jobTitles.filter((row) => row.active),
            areas: areas.filter((row) => row.active),
            services: services.filter((row) => row.active),
          }),
        )
        .catch(() => undefined);
      void listPickableUsers().then(setGente).catch(() => undefined);
    }
  };
  const guardarEdicion = async () => {
    if (!formEditar || loQueFaltaEnLaConvocatoria(formEditar).length > 0) return;
    setBusy(true);
    try {
      await updateOffering(id, cuerpoDeConvocatoria(formEditar));
      showToast({ kind: 'success', title: 'Convocatoria corregida' });
      setEditarOpen(false);
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo guardar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  /** El cajon de reprogramar se abre con lo que tiene hoy la convocatoria. */
  const abrirReprogramar = () => {
    if (!offering) return;
    const dia = (valor: string | null | undefined) => (valor ? valor.slice(0, 10) : '');
    setRepro({
      name: offering.name ?? '',
      scheduledDate: dia(offering.scheduledDate),
      startTime: offering.startTime ?? '',
      endTime: offering.endTime ?? '',
      windowStart: dia(offering.windowStart),
      windowEnd: dia(offering.windowEnd),
      location: offering.location ?? '',
      capacity: offering.capacity === null ? '' : String(offering.capacity),
      instructorUserId: offering.instructorUserId ?? '',
      instructorExternalName: offering.instructorExternalName ?? '',
      teoricas: offering.intensityTheoryHours === null ? '' : String(Number(offering.intensityTheoryHours)),
      practicas: offering.intensityPracticeHours === null ? '' : String(Number(offering.intensityPracticeHours)),
      observations: offering.observations ?? '',
      reason: '',
    });
    if (gente.length === 0) void listPickableUsers().then(setGente).catch(() => undefined);
    setReprogramarOpen(true);
  };

  const reprogramar = async () => {
    if (!offering || repro.reason.trim().length < 10) return;
    setBusy(true);
    try {
      const result = await reprogramOffering(id, {
        name: repro.name.trim() || null,
        ...(offering.kind !== 'PERMANENT'
          ? { scheduledDate: repro.scheduledDate || null, startTime: repro.startTime || null, endTime: repro.endTime || null }
          : {}),
        ...(offering.kind !== 'EVENT' ? { windowStart: repro.windowStart || null, windowEnd: repro.windowEnd || null } : {}),
        ...(offering.modality !== 'VIRTUAL' && offering.kind !== 'PERMANENT' ? { location: repro.location || null } : {}),
        capacity: repro.capacity === '' ? null : Number(repro.capacity),
        ...(offering.kind !== 'PERMANENT'
          ? esExterna(offering.executedBy)
            ? { instructorExternalName: repro.instructorExternalName.trim() || null }
            : { instructorUserId: repro.instructorUserId || null }
          : {}),
        intensityTheoryHours: repro.teoricas === '' ? null : Number(repro.teoricas),
        intensityPracticeHours: repro.practicas === '' ? null : Number(repro.practicas),
        observations: repro.observations.trim() || null,
        reason: repro.reason.trim(),
      });
      const avisados = result.executed ? (result.result?.avisados ?? 0) : 0;
      /*
        SI QUEDO FUERA DEL PLAN, se dice por que y que hacer (2026-12-20). En borrador entra sola; si
        no entro es porque el plan de ese año esta aprobado (se agrega desde el plan, con motivo),
        cerrado o no existe.
      */
      const fuera = result.executed ? result.result?.fueraDelPlan : null;
      if (fuera) {
        showToast({
          kind: 'warning',
          title: `No entró al plan ${fuera.year}`,
          description:
            fuera.estado === 'APPROVED' || fuera.estado === 'ACTIVE'
              ? `El plan ${fuera.year} ya está aprobado: agrégala desde el plan con «Agregar convocatoria existente» (pide motivo, porque obliga a gente).`
              : fuera.estado === 'CLOSED'
                ? `El plan ${fuera.year} está cerrado: no admite jornadas nuevas. Si debe contar, cambia la fecha.`
                : `No hay plan de ${fuera.year}. Créalo en «Plan anual» y agrégala con «Agregar convocatoria existente».`,
        });
      }
      showToast(
        result.executed
          ? {
              kind: 'success',
              title: 'Convocatoria reprogramada',
              description: avisados > 0 ? `Se avisó a ${avisados} persona${avisados === 1 ? '' : 's'} citada${avisados === 1 ? '' : 's'}.` : undefined,
            }
          : { kind: 'info', title: 'Enviada a aprobación', description: 'Un administrador debe autorizar el cambio.' },
      );
      setReprogramarOpen(false);
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo reprogramar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const duplicar = async () => {
    setBusy(true);
    try {
      const copia = await duplicateOffering(id);
      showToast({
        kind: 'success',
        title: `Copia creada: ${copia.code}`,
        description: 'Está en borrador y sin acotamiento: ajusta la fecha y a quién atiende antes de publicarla.',
      });
      // Al formulario de la copia, que es donde se edita un borrador: una copia se hace para cambiarla.
      router.push(`/convocatorias/${copia.id}?accion=editar`);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo duplicar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const eliminar = async () => {
    setBusy(true);
    try {
      await deleteOffering(id);
      showToast({ kind: 'success', title: 'Convocatoria eliminada' });
      router.push('/convocatorias');
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo eliminar', description: motivoDelError(error) });
      setBusy(false);
    }
  };

  /** Volver a citar a quienes no la cumplieron en una jornada anterior: decision explicita, aparte. */
  const convocarNoLaCumplieron = async () => {
    const ids = pendientes?.noLaCumplieron.map((persona) => persona.id) ?? [];
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const result = await enrollOffering(id, { userIds: ids });
      showToast({
        kind: result.sinCupo > 0 ? 'warning' : result.enrolled > 0 ? 'success' : 'info',
        title: `${result.enrolled} citada${result.enrolled === 1 ? '' : 's'} de nuevo`,
        description: result.sinCupo > 0 ? `${result.sinCupo} sin cupo: programa otra jornada` : undefined,
      });
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo convocar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const eximir = async (motivo: string) => {
    if (!aEximir?.assignmentId) return;
    try {
      await waiveAssignment(aEximir.assignmentId, motivo);
      showToast({ kind: 'success', title: 'Eximida', description: 'Deja de debérsela y el motivo queda en el registro.' });
      setAEximir(null);
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo eximir', description: motivoDelError(error) });
    }
  };

  const abrirOtras = () => {
    setOtrasIds([]);
    setOtrasOpen(true);
    if (personas === null) {
      void listPickableUsers()
        .then(setPersonas)
        .catch(() => setPersonasError('No se pudo cargar la lista de personas.'));
    }
  };

  const enrollObliged = async () => {
    setBusy(true);
    try {
      const result = await enrollOffering(id, { allAssigned: true });
      /*
        CUANDO NO CABEN TODOS, EL AVISO TIENE QUE SER ACCIONABLE (2026-09-04).

        Antes el servidor fallaba entero y esto solo decia "Se supera el cupo". Ahora convoca a los
        que caben —primero quien vence antes— y aqui se dice cuantos quedaron fuera y que hacer,
        que es lo unico que le sirve a quien esta programando: partir en dos jornadas.
      */
      const restos = [
        result.skipped > 0 ? `${result.skipped} ya estaban inscritas` : null,
        result.sinCupo > 0 ? `faltan ${result.sinCupo} por cupo: programa otra jornada` : null,
      ].filter(Boolean).join(' · ');
      showToast({
        kind: result.sinCupo > 0 ? 'warning' : result.enrolled > 0 ? 'success' : 'info',
        title:
          result.sinCupo > 0
            ? `${result.enrolled} inscritas de ${result.enrolled + result.sinCupo} obligadas`
            : result.enrolled > 0
              ? `${result.enrolled} personas inscritas`
              : 'No había obligados sin inscribir',
        description: restos || undefined,
      });
      await load();
    } catch (error) {
      showToast({
        kind: 'danger',
        title: error instanceof ApiError && error.code === 'OFFERING_CAPACITY_EXCEEDED' ? 'Se supera el cupo' : 'No se pudo inscribir',
      });
    } finally {
      setBusy(false);
    }
  };

  const migrate = async () => {
    const target = offering?.versionUpgrade.target;
    if (!target) return;
    setBusy(true);
    try {
      const result = await migrateOfferingVersion(id, target.id, migrateReason.trim() || undefined);
      showToast(
        result.executed
          ? {
              kind: 'success',
              title: `Convocatoria actualizada a la versión ${target.versionNumber}`,
              description: 'Se aplico la politica de migración que se eligio al publicarla.',
            }
          : { kind: 'info', title: 'Enviada a aprobación', description: 'Un administrador debe autorizar el cambio.' },
      );
      setMigrateOpen(false);
      setMigrateReason('');
      await load();
    } catch (error) {
      // Publicaron otra version mientras esta pantalla estaba abierta: se recarga en vez de mover
      // a la gente a algo que nadie reviso.
      const superseded = error instanceof ApiError && error.code === 'VERSION_SUPERSEDED';
      showToast({
        kind: 'danger',
        title: superseded ? 'Se publico otra versión mientras decidias' : 'No se pudo actualizar',
        description: superseded ? 'Revisa la nueva antes de mover a los inscritos.' : undefined,
      });
      if (superseded) await load();
    } finally {
      setBusy(false);
    }
  };

  /*
    CERRAR PIDE CONFIRMACION (2026-10-01). Era un clic directo y no decia que pasaba despues. En
    produccion cerraron la permanente de «Inducción Corporativa SST» con gente pendiente y todos
    quedaron «Esperando convocatoria» casi un dia. Ahora el cajon dice cuantos la deben y, si lo
    que se quiere es que nadie mas la reciba, manda a Desactivar la formacion, que es lo correcto.
  */
  const [cerrarOpen, setCerrarOpen] = useState(false);
  const complete = async () => {
    setCerrarOpen(false);
    setBusy(true);
    try {
      await completeOffering(id);
      showToast({ kind: 'success', title: 'Convocatoria cerrada', description: 'Cuenta como ejecutada en el plan anual.' });
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cerrar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  if (!offering) return <Skeleton className="h-96 w-full" />;

  const activity = offering.activityVersion.activity;
  const state = STATUS_LABEL[offering.status];
  const isDraft = offering.status === 'DRAFT';
  const isOpen = offering.status === 'PUBLISHED' || offering.status === 'IN_PROGRESS';
  /**
   * AUTOSERVICIO: la persona entra sola. Aqui "convocar" no significa nada —nadie cita a nadie— y
   * enseñar "faltan por convocar" invita a inscribir a mano a gente que iba a entrar sola, lo que
   * ademas cuenta como inscrita antes de que haya hecho nada.
   */
  /** Por que puerta se entro: la lista de Convocatorias, o la ficha de la formacion. */
  const desdeLaFormacion = searchParams.get('desde') === 'formacion';
  // Solo la permanente es autoservicio puro. En la jornada que cada quien elige tambien se cita.
  const esAutoservicio = offering.kind === 'PERMANENT';
  const puedeGestionar = can('offerings:manage');
  const faltanTotal = pendientes ? pendientes.faltan.length + pendientes.noLaCumplieron.length : 0;
  /** La jornada ya paso (fecha de Colombia): convocar a ella ya no sirve, hay que programar otra. */
  const jornadaPasada =
    offering.kind !== 'PERMANENT' &&
    offering.scheduledDate !== null &&
    offering.scheduledDate.slice(0, 10) < new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const alternarConvocaANuevos = async (valor: boolean) => {
    try {
      await cambiarConvocaANuevos(offering.id, valor);
      await load();
      showToast({
        kind: 'success',
        title: valor ? 'Citar automáticamente: activado' : 'Citar automáticamente: desactivado',
        description: valor ? 'Quien llegue a deberla se cita solo, si la jornada no ha pasado y hay cupo.' : 'Quien llegue a deberla quedará en «Faltan por convocar» para que lo cites tú.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cambiar', description: motivoDelError(error) });
    }
  };
  /** Solo la capacitacion del plan participa del programa anual (Decision #78). */
  const entraAlPlan = offering.activityVersion.activity.activityType.config?.participatesInPlan === true;
  /** Cuenta para el plan: su tipo es del plan o ya tiene un renglon (#207). */
  const delPlan = entraAlPlan || offering.planItems.length > 0;
  /** Lo que se revisa antes de publicar, con el mismo criterio que al crearla. */
  const comoQuedo = convocatoriaExistente(offering);
  const bloqueosAlPublicar = bloqueosDeLaConvocatoria(comoQuedo, hoyEnBogota());
  const upgrade = offering.versionUpgrade;

  return (
    <div>
      {/*
        ATRAS VUELVE A DONDE ESTABAS (2026-09-04).

        A esta pantalla se llega por dos puertas: la lista de Convocatorias y la pestana
        "Programacion" de la ficha de una formacion. El enlace de volver decia siempre
        "Convocatorias", asi que quien venia de la ficha acababa en una lista de doscientas jornadas
        buscando por donde entro. Lo noto el cliente.

        La puerta de entrada viaja en `?desde=formacion`. Se prefiere eso al historial del
        navegador —`router.back()`— porque el historial miente en cuanto alguien recarga la pagina,
        abre el enlace en otra pestana o llega desde un correo.
      */}
      <Link
        href={desdeLaFormacion ? `/contenido-formativo/${offering.activityVersion.activity.id}?tab=programacion` : '/convocatorias'}
        className="focus-ring mb-4 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900"
      >
        <ArrowLeft size={15} />
        {desdeLaFormacion ? offering.activityVersion.activity.name : 'Convocatorias'}
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            {/*
              EL TITULO ABRE LA FORMACION (2026-09-21).

              Desde una convocatoria no habia forma de llegar a su formacion salvo ir al catalogo y
              buscarla por el nombre — y desde aqui se necesita a cada rato: para mirar el temario,
              la pestaña de «Quienes» o publicar una version. La flecha de arriba solo vuelve alla
              cuando se vino de alli; llegando desde el listado de convocatorias, no lleva a ninguna.

              Va en el TITULO y no en un boton mas porque el nombre de la formacion ya estaba ahi
              siendo lo que uno intenta pulsar. El subrayado aparece al pasar por encima: en una
              cabecera no hace falta anunciarlo, y permanente ensuciaria la unica linea grande de la
              pantalla.
            */}
            <Link
              href={`/contenido-formativo/${activity.id}`}
              title="Abrir la formación"
              className="focus-ring group inline-flex items-center gap-2 rounded"
            >
              <h1 className="font-display text-[28px] font-semibold text-ink-900 group-hover:underline">
                {activity.name}
              </h1>
              <ExternalLink size={16} className="text-ink-500 group-hover:text-ink-900" aria-hidden="true" />
            </Link>
            {/*
              QUE TIPO DE FORMACION ES, aqui y con su color.
              La cabecera decia el nombre, el codigo, la version y el proceso, pero no el TIPO — y
              el tipo es lo que decide si esto cuenta para el plan, si se repite y si emite
              constancia. Sin el, dos convocatorias que se leen igual pueden significar cosas
              distintas, y hay que salirse a la ficha para saber cual es cual.
            */}
            <span
              className="rounded-full px-2 py-0.5 text-xs font-medium"
              style={{
                backgroundColor: `color-mix(in srgb, ${activity.activityType.colorHex ?? '#5b6572'} 12%, white)`,
                color: activity.activityType.colorHex ?? 'var(--ink-700)',
              }}
            >
              {activity.activityType.name}
            </span>
            <StatusPill kind={state.kind} label={state.label} />
          </div>
          {/* El nombre de la jornada, si tiene: es lo que la distingue de otras de la misma formacion. */}
          {offering.name ? <p className="mt-1 font-display text-lg font-medium text-ink-900">{offering.name}</p> : null}
          <p className="mt-1 text-sm text-ink-500">
            <span className="font-mono">{offering.code}</span> · version {offering.activityVersion.versionNumber} ·{' '}
            {activity.process.name}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraft ? (
            <Button onClick={() => { setConvocarAlPublicar(offering.kind === 'EVENT' && !entraAlPlan); setPublishOpen(true); }} loading={busy}>
              <Send size={16} />
              Publicar
            </Button>
          ) : null}
          {/*
            «CONVOCAR A TODOS» SE MUDO A SU GRUPO (2026-12-14), dentro de «Faltan por convocar»: alli
            esta el numero que dice a cuantos va a citar, y alli se confirma. En la cabecera eran dos
            botones para lo mismo.
          */}
          {/*
            CONVOCAR A OTRA PERSONA, siempre que la jornada este abierta y no sea autoservicio
            (2026-12-14). «Faltan por convocar» solo trae a quien ya debe la formacion y entra en
            la tajada: el ingreso de la semana pasada a una jornada del plan no sale ahi, y antes
            no habia forma de citarlo desde aqui.
          */}
          {isOpen && !esAutoservicio ? (
            <Button variant="ghost" onClick={abrirOtras}>
              <UserPlus size={16} />
              Convocar a otra persona
            </Button>
          ) : null}
          {isOpen ? (
            <Button onClick={() => setCerrarOpen(true)} loading={busy}>
              <CheckCircle2 size={16} />
              Cerrar convocatoria
            </Button>
          ) : null}
          {/*
            MAS ACCIONES (2026-12-14). Reprogramar, duplicar y cancelar —o eliminar, en borrador— se
            usan de vez en cuando; a la vista quedan las del dia a dia. Cancelar sale de la fila para
            no estar al lado de «Cerrar convocatoria», que se parece y hace lo contrario.
          */}
          <Popover
            etiqueta="Más acciones de la convocatoria"
            ancho="w-64"
            className="p-1.5"
            botonClassName="focus-ring flex h-10 w-10 items-center justify-center rounded-[10px] text-ink-500 transition-colors duration-150 hover:bg-paper hover:text-ink-900"
            boton={() => <MoreVertical size={18} strokeWidth={1.75} aria-hidden="true" />}
          >
            {(cerrar) => (
              <div role="menu" className="flex flex-col">
                {/*
                  EL MENU TIENE TODAS LAS ACCIONES, igual que el de la pestaña Programacion de la
                  formacion (2026-12-14). «Editar» y «Reprogramar» estan ademas en «Datos de la
                  jornada», como atajo donde se leen los datos; el menu es donde se buscan todas.
                */}
                {isDraft ? (
                  <AccionDelMenu
                    icono={Pencil}
                    texto="Editar"
                    detalle="Es un borrador: se cambia todo, también a quién atiende"
                    onClick={() => {
                      cerrar();
                      abrirEditar();
                    }}
                  />
                ) : null}
                {isOpen ? (
                  <AccionDelMenu
                    icono={CalendarClock}
                    texto="Reprogramar"
                    detalle="Fecha, lugar, quién la dicta, horas o cupo, sin desconvocar a nadie"
                    onClick={() => {
                      cerrar();
                      abrirReprogramar();
                    }}
                  />
                ) : null}
                <AccionDelMenu
                  icono={Copy}
                  texto="Duplicar"
                  detalle="Una copia en borrador, sin el acotamiento"
                  onClick={() => {
                    cerrar();
                    void duplicar();
                  }}
                />
                {isDraft ? (
                  <AccionDelMenu
                    icono={Trash2}
                    texto="Eliminar"
                    detalle="Es un borrador: no citó a nadie"
                    peligro
                    onClick={() => {
                      cerrar();
                      setEliminarOpen(true);
                    }}
                  />
                ) : offering.status !== 'CANCELLED' && offering.status !== 'COMPLETED' ? (
                  <AccionDelMenu
                    icono={XCircle}
                    texto="Cancelar"
                    detalle="No se va a dictar: retira a los citados, con motivo"
                    peligro
                    onClick={() => {
                      cerrar();
                      setCancelOpen(true);
                    }}
                  />
                ) : null}
              </div>
            )}
          </Popover>
        </div>
      </div>

      {/*
        LA VERSION NUEVA NO SE APLICA SOLA. Publicar la v2 de una formacion dejaba esta
        convocatoria colgada de la v1 sin decirlo en ninguna parte: el administrador creia haber
        actualizado el contenido y el aprendiz seguia viendo el anterior. Se avisa aqui, con la
        consecuencia escrita, y se actualiza a proposito.
      */}
      {upgrade.available && upgrade.target ? (
        <div className="mb-6 rounded-lg border border-warn/30 bg-warn-soft p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-ink-900">
                Hay una versión mas nueva: versión {upgrade.target.versionNumber}
              </p>
              <p className="mt-1 text-sm text-ink-700">
                Esta convocatoria sigue entregando la version {upgrade.current.versionNumber}. Quien la curse hoy vera el
                contenido anterior hasta que la actualices.
              </p>
              <p className="mt-1 text-sm text-ink-500">{MIGRATION_EFFECT[upgrade.target.migrationPolicy]}</p>
            </div>
            <Button onClick={() => setMigrateOpen(true)}>
              <ArrowUpCircle size={16} />
              Actualizar a la versión {upgrade.target.versionNumber}
            </Button>
          </div>
        </div>
      ) : null}

      {/*
        LOS CUATRO NUMEROS DE LA JORNADA, en el orden en que se leen: a cuantos DEBE atender, a
        cuantos ya cito, y a cuantos le FALTAN. El tercero es la pregunta que el analista se hace
        de verdad y que antes no estaba en ninguna pantalla: habia que cruzar dos listas a ojo.
      */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/*
          PROYECTADOS CONGELADOS, SOLO EN EL PLAN (2026-12-17, #207). La foto del dia en que se
          publico es el denominador de la cobertura que pide el auditor, y por eso se congela. Fuera del
          plan no la mira nadie y confundia: «4 proyectados, 5 inscritos». Ahi se dice a cuantos atiende HOY.
        */}
        {!delPlan ? (
          <Stat
            label="Atiende hoy"
            value={pendientes ? pendientes.proyectados : offering.derivedProjected.count}
            hint={
              offering.kind === 'HYBRID'
                ? 'Los que la deben y esta jornada atiende: la misma gente en cada fecha para elegir'
                : 'Los que la deben y esta jornada atiende, contados hoy'
            }
            onAbrir={pendientes ? () => setAtiende('TODOS') : undefined}
            abrirEtiqueta="Ver a quiénes atiende esta jornada"
          />
        ) : (
        <Stat
          label="Proyectados"
          value={offering.projectedCount ?? '—'}
          hint={
            offering.kind === 'HYBRID'
              ? 'Todo el grupo: es una fecha para elegir. Cada persona cuenta una vez en el plan, sume las fechas que sume.'
              : offering.projectedFrozenAt
                ? `Congelados el ${formatDate(offering.projectedFrozenAt)}`
                : offering.derivedProjected.detail
          }
          // A quienes atiende y como van; el ajuste con motivo vive dentro de esa ventana.
          onAbrir={pendientes ? () => setAtiende('TODOS') : undefined}
          abrirEtiqueta="Ver a quiénes atiende esta jornada"
        />
        )}
        {/*
          INSCRITOS, y no "convocados": eran DOS NOMBRES para la misma fila de la base. La tarjeta
          decia una cosa y la tabla de abajo otra, y quien las lee cree que son dos cifras. Se
          convoca —el verbo— para que alguien quede INSCRITO; el sustantivo es uno solo.
        */}
        <Stat
          label="Inscritos"
          value={offering._count.enrollments}
          hint={esAutoservicio ? 'Entraron por su cuenta o los inscribieron' : 'Personas citadas a esta jornada'}
          // La lista de inscritos ya esta en la pagina: se baja hasta ella, no se repite en otra ventana.
          onAbrir={() => document.getElementById('inscritos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          abrirEtiqueta="Ir a la lista de inscritos"
        />
        {/*
          "Faltan por convocar" no aplica en autoservicio: no hay a quien citar. Ensenarlo ahi
          invita a inscribir a mano a gente que iba a entrar sola.
        */}
        {esAutoservicio ? (
          <Stat
            label="Obligados a esta formación"
            value={pendientes ? pendientes.proyectados : '—'}
            hint="Entran por su cuenta cuando puedan: no hay que citar a nadie"
          />
        ) : (
          /*
            EL NUMERO NO ESCONDE A NADIE (2026-12-14). Antes contaba solo a quien nunca se cito, y
            quien no asistio a una jornada anterior desaparecia de la cifra aunque la siguiera
            debiendo. Ahora suma los dos grupos y dice cuantos son de cada uno.
          */
          <Stat
            label={jornadaPasada && faltanTotal > 0 ? 'Faltan por convocar · la jornada ya pasó' : 'Faltan por convocar'}
            value={pendientes ? faltanTotal : '—'}
            hint={
              pendientes
                ? faltanTotal === 0
                  ? 'Nadie: todos los que atiende ya estan citados'
                  : jornadaPasada
                    ? 'Prográmales otra jornada: «Duplicar» la copia con el mismo acotamiento'
                  : pendientes.noLaCumplieron.length > 0
                    ? `${pendientes.faltan.length} sin citar · ${pendientes.noLaCumplieron.length} no la cumplieron en una jornada anterior`
                    : 'Obligados de esta jornada sin citar en ninguna'
                : 'Calculando...'
            }
            onAbrir={
              isOpen && pendientes && pendientes.faltan.length + pendientes.noLaCumplieron.length > 0
                ? () => setAtiende('FALTAN')
                : undefined
            }
            abrirEtiqueta="Ver quiénes faltan por convocar"
          />
        )}
        <Stat
          label="Intensidad"
          value={`${Number(offering.intensityTheoryHours ?? 0) + Number(offering.intensityPracticeHours ?? 0)} h`}
          hint={`Teorica ${Number(offering.intensityTheoryHours ?? 0)} h · practica ${Number(offering.intensityPracticeHours ?? 0)} h`}
        />
      </div>


      <div className="mb-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="card p-5">
          {/*
            REPROGRAMAR, AQUI (2026-12-14): fecha, hora, lugar y cupo se leen en esta tarjeta, y aqui
            se corrigen. En el menu de mas acciones nadie lo buscaba.
          */}
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-ink-900">Datos de la jornada</h2>
            {isOpen ? (
              <Button variant="ghost" size="sm" onClick={abrirReprogramar}>
                <CalendarClock size={15} />
                Reprogramar
              </Button>
            ) : null}
            {/*
              EN BORRADOR SE EDITA TODO, aqui mismo y con el mismo formulario que en la formacion
              (2026-12-14), acotamiento incluido. Antes desde aqui no habia forma de editar un
              borrador, ni el que acababa de salir de «Duplicar».
            */}
            {isDraft ? (
              <Button variant="ghost" size="sm" onClick={abrirEditar}>
                <Pencil size={15} />
                Editar
              </Button>
            ) : null}
          </div>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ink-500">{offering.kind === 'PERMANENT' ? 'Disponible' : 'Fecha'}</dt>
              <dd className="text-sm text-ink-900">{cuandoEsLaConvocatoria(offering)}</dd>
            </div>
            {/*
              LA MODALIDAD YA NO SE REPITE AQUI (2026-09-07).

              Estaba en estos datos y otra vez en la tarjeta de al lado. El cliente pregunto si era
              redundante: aqui SI lo era. Vive en "Como se cierra esta jornada", que es donde
              significa algo —es el primer eslabon de la cadena que acaba en como se da por
              cumplida— y no un dato suelto entre el lugar y el cupo.
            */}
            <div>
              <dt className="text-xs text-ink-500">Lugar</dt>
              <dd className="text-sm text-ink-900">{offering.location ?? 'Virtual'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Regional</dt>
              <dd className="text-sm text-ink-900">{offering.regional?.name ?? 'Todas'}</dd>
            </div>
            {/*
              EL ACOTAMIENTO — LA TAJADA (Decision #68), que no se veia en ninguna parte.

              Es a QUE PARTE de los obligados atiende esta jornada, y estaba solo en el formulario de
              crearla. Sin el, el numero de "Faltan por convocar" de aqui arriba no se puede
              interpretar: no es lo mismo que falten seis de toda la empresa a que falten seis de los
              conductores de Bogota, que es lo unico que esta jornada atiende.
            */}
            <div>
              <dt className="text-xs text-ink-500">A quien atiende</dt>
              <dd className="text-sm text-ink-900">
                {offering.audience?.name ?? 'A todos los obligados de esta formación'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Instructor</dt>
              <dd className="text-sm text-ink-900">{offering.instructor?.fullName ?? offering.instructorExternalName ?? 'Sin asignar'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Ejecutada por</dt>
              <dd className="text-sm text-ink-900">{offering.executedByOther ?? offering.executedBy}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Cupo</dt>
              <dd className="text-sm text-ink-900">{offering.capacity ?? 'Sin limite'}</dd>
            </div>
            {/*
              CONVOCAR TAMBIEN A QUIEN LLEGUE DESPUES (Decision #202). Solo en citacion. Se cambia aqui
              mismo, tambien publicada: es logistica, no mueve indicadores ni lo ya convocado.
            */}
            {offering.kind === 'EVENT' && offering.status !== 'CANCELLED' && offering.status !== 'COMPLETED' ? (
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink-500">Quien llegue a deberla después</dt>
                <dd className="mt-0.5">
                  <label className="inline-flex cursor-pointer items-start gap-2 text-sm text-ink-900">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                      checked={offering.convocaANuevos === true}
                      disabled={!puedeGestionar}
                      onChange={(e) => void alternarConvocaANuevos(e.target.checked)}
                    />
                    <span>
                      Citar automáticamente
                      <span className="block text-xs text-ink-500">
                        Se cita sola a quien aparezca en «Faltan por convocar» de esta jornada, si no ha pasado y hay cupo. Se revisa cada hora (o lo que diga Configuración → Preferencias). Le llega el aviso como a los demás.
                      </span>
                    </span>
                  </label>
                </dd>
              </div>
            ) : null}
            {offering.kind === 'HYBRID' ? (
              <div>
                <dt className="text-xs text-ink-500">Inscripción</dt>
                <dd className="text-sm text-ink-900">
                  Cada persona la elige{offering.windowEnd ? `, hasta el ${formatCalendarDate(offering.windowEnd)}` : ''}
                </dd>
              </div>
            ) : null}
            {/*
              LA INTENSIDAD, DESGLOSADA (Decision #30): el PESV la exige separada y BPM suma las
              10 h/año. Estaba en el formulario y no se veia en la ficha, que es donde la busca
              quien prepara una auditoria.
            */}
            <div>
              <dt className="text-xs text-ink-500">Intensidad</dt>
              <dd className="text-sm text-ink-900">
                {offering.intensityTheoryHours !== null || offering.intensityPracticeHours !== null
                  ? `${offering.intensityTheoryHours ?? 0} h teoricas · ${offering.intensityPracticeHours ?? 0} h practicas`
                  : 'Sin registrar'}
              </dd>
            </div>
            {/*
              LAS OBSERVACIONES, QUE SE ESCRIBIAN Y NO VOLVIAN A APARECER.

              El campo existe en el modelo y en el formulario de crear la convocatoria desde el
              principio, y esta pantalla no lo enseñaba: lo que alguien anotaba —"el salon cambio al
              bloque B", "vienen los de mantenimiento del turno de la noche"— se escribia una vez y
              se perdia. Es texto libre de quien organiza, asi que va al ancho completo y al final,
              debajo de los datos con forma.
            */}
            {offering.observations ? (
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink-500">Observaciones</dt>
                <dd className="whitespace-pre-line text-sm text-ink-700">{offering.observations}</dd>
              </div>
            ) : null}
          </dl>
          {offering.projectedAdjustReason ? (
            <p className="mt-4 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
              Proyectados ajustados a mano: {offering.projectedAdjustReason}
            </p>
          ) : null}
          {offering.cancelledReason ? (
            <p className="mt-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">Cancelada: {offering.cancelledReason}</p>
          ) : null}
        </div>

        {/*
          LA COLUMNA DE LA DERECHA: COMO CUENTA ESTA JORNADA (2026-09-06).

          ─── QUE PROBLEMA RESUELVE ───

          Aqui solo estaba "En el plan anual", y solo cuando la formacion podia entrar a uno. En los
          seis tipos que no participan la tarjeta desaparecia y los datos de la jornada se quedaban
          con dos tercios de ancho y media pantalla vacia al lado. Lo noto el cliente.

          ─── POR QUE UNA TARJETA CON MAS COSAS Y NO SOLO ESTIRAR LA DE LA IZQUIERDA ───

          Porque hay dos clases de dato en esta pantalla y estaban mezcladas. A la izquierda, los
          HECHOS de la sesion: cuando, donde, quien la dicta, cuantas horas — se leen de un tiron y
          se comparan con la citacion. A la derecha, lo que se DEDUCE de ellos y gobierna la
          jornada: como se cierra, si va a pedir el papel de un tercero, y a que plan cuenta.

          Las dos preguntas que mas llegan —"¿por que no me sale el boton de tomar asistencia?" y
          "¿esto cuenta para el plan del año?"— se contestan las dos aqui, juntas, en vez de una
          perdida al final de una lista de nueve datos y la otra en una tarjeta que a veces no
          esta. Y como siempre tiene contenido, la pagina ya no cambia de forma segun el tipo de
          formacion, que es lo que hacia que se viera rota.
        */}
        <div className="card h-fit p-5">
          {/*
            TRES PREGUNTAS QUE SUENAN IGUAL Y NO LO SON (reescrito el 2026-09-07).

            El cliente pregunto literalmente *"¿que tiene que ver «como se hace» con la modalidad y
            con «como se acredita»?"*, y la tarjeta tenia la culpa: enseñaba tres rotulos parecidos
            —modalidad, como se acredita, certificado de un tercero— sin decir que cada uno contesta
            una pregunta distinta. Puestos en fila y sin explicar, se leen como el mismo dato tres
            veces.

            Son tres eslabones de una cadena, y ahora se enseñan como tal:

              1. COMO SE DICTA        presencial, virtual o hibrida. Es logistica: donde va la gente.
              2. COMO SE DA POR       con la hoja firmada de la sesion, o con lo que cada persona
                 CUMPLIDA             complete en la plataforma. Es la EVIDENCIA, y es lo que decide
                                      si sale el boton de tomar asistencia.
              3. QUE PAPEL QUEDA      si ademas de lo anterior hay un certificado de otra entidad
                                      —la ARL— con su propio numero y su propio vencimiento.

            El 1 casi siempre sugiere el 2, pero **no lo decide**: una capacitacion por videollamada
            es virtual y tiene lista de quien se conecto; un taller presencial puede acreditarse con
            lo que cada quien haga despues. Por eso el 2 se pregunta y no se deduce (Decision #158),
            y por eso viene RESUELTO del servidor (`cierre-de-la-jornada.ts`): la regla cambio dos
            veces en dos dias y no puede vivir tambien aqui.

            Y el 3 es independiente de los dos: quien no vino no tiene papel, y quien cumplio en la
            plataforma tampoco — pero una recertificacion presencial deja los dos, la constancia de
            la empresa y el papel de la ARL, que dicen cosas distintas (Decision #159).
          */}
          <h2 className="font-display text-base font-semibold text-ink-900">Como se cierra esta jornada</h2>
          <dl className="mt-3 space-y-4">
            <div>
              <dt className="text-xs text-ink-500">Como se dicta</dt>
              <dd className="text-sm text-ink-900">
                {offering.modality === 'PRESENCIAL' ? 'Presencial' : offering.modality === 'VIRTUAL' ? 'Virtual' : 'Hibrida'}
                <span className="ml-1.5 text-xs text-ink-500">
                  {offering.modality === 'VIRTUAL' ? '(donde se conecta la gente)' : '(donde va la gente)'}
                </span>
              </dd>
            </div>
            {/*
              DOS RENGLONES DESDE EL 2026-09-21, porque son dos hechos (`PENDIENTES` 2.7): lo que
              ACREDITA y si ademas SE TOMA LISTA. Con uno solo, una jornada que se cierra por
              contenido y aun asi pasa lista no tenia forma de decirlo, y quien leia la ficha daba
              por hecho que no habia lista.
            */}
            <div>
              <dt className="text-xs text-ink-500">Qué se exige</dt>
              <dd className="text-sm text-ink-900">
                {offering.exigencia === 'ATTENDANCE'
                  ? 'La lista de asistencia de la sesión'
                  : offering.exigencia === 'BOTH'
                    ? 'Las dos cosas: asistir y aprobar'
                    : 'Completar el contenido en la plataforma'}
                {/*
                  Y DE DONDE SALIO ESA RESPUESTA, que es la mitad que faltaba: no es lo mismo que
                  alguien lo eligiera para esta jornada que que lo sugiriera su modalidad. Sin esto,
                  quien mira no sabe si puede cambiarlo ni por que dice lo que dice.
                */}
                <span className="ml-1.5 text-xs text-ink-500">
                  {offering.completionRequirement !== null
                    ? '(elegido para esta jornada)'
                    : '(lo sugirio la modalidad)'}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Lista de asistencia</dt>
              <dd className="text-sm text-ink-900">
                {!offering.admiteAsistencia
                  ? 'No se toma'
                  : offering.exigencia === 'CONTENT'
                    ? 'Sí se toma, como evidencia'
                    : 'Sí se toma'}
                <span className="ml-1.5 text-xs text-ink-500">
                  {!offering.admiteAsistencia
                    ? '(no hay sesión que registrar)'
                    : offering.exigencia === 'CONTENT'
                      ? '(queda en el expediente, pero no cierra la formación)'
                      : '(QR, firma o a mano)'}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">Papel de un tercero</dt>
              <dd className="text-sm text-ink-900">
                {offering.registraCertificadoExterno
                  ? `Si, lo expide ${offering.quienLaDicto}`
                  : 'No lleva'}
                {/*
                  Y DONDE SE ESCRIBE, QUE ES DONDE LA PANTALLA MENTIA (2026-09-08).

                  Decia siempre "la lista pedira su numero y su vencimiento". Pero **llevar papel y
                  cerrarse por lista son dos condiciones independientes**: `registraCertificadoExterno`
                  sale de la formacion y `admiteAsistencia` de como se dicto esta jornada. Si una
                  formacion lleva papel y su jornada se cierra al completar el contenido —un curso en
                  linea de la ARL que emite certificado— **no hay ninguna lista**, y por tanto hoy no
                  hay donde escribirlo.

                  Lo cazo el cliente preguntando justo por ese cruce. Es raro y no se inventa una
                  pantalla para el ahora —esa es la segunda puerta, `PENDIENTES` 2.2 y 2.3— pero
                  prometer una lista que no va a aparecer es peor que no decir nada: quien lo lee
                  cierra la jornada esperando que le pregunten, y no le preguntan.

                  Desde el 2026-09-21 la condicion es «¿HAY lista?» y no «¿la lista acredita?». Una
                  jornada que se cierra por contenido y aun asi pasa lista **si** pide el papel: el
                  papel es EVIDENCIA, no una acreditacion, y el instructor lo tiene en la mano al
                  terminar la sesion. Que la formacion quede cumplida lo decide la exigencia de la
                  jornada, nunca el certificado. Sin lista, sigue siendo la ficha de la persona.
                */}
                <span className="ml-1.5 text-xs text-ink-500">
                  {!offering.registraCertificadoExterno
                    ? '(solo queda la constancia de la empresa)'
                    : offering.admiteAsistencia
                      ? '(la lista pedira su número y su vencimiento)'
                      : '(se registra desde la ficha de la persona, en Usuarios)'}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">En el plan anual</dt>
              {!entraAlPlan ? (
                <dd className="text-sm text-ink-700">
                  No aplica: una{' '}
                  <span className="font-medium text-ink-900">{offering.activityVersion.activity.activityType.name}</span>{' '}
                  no entra al plan. El cumplimiento del año solo lo mueve lo que estaba planeado.
                </dd>
              ) : offering.planItems.length === 0 ? (
                <dd className="text-sm text-ink-500">
                  No pertenece a ningun plan. Agregala desde el plan si debe contar para el programa anual.
                </dd>
              ) : (
                <dd>
                  <ul className="space-y-1">
                    {offering.planItems.map((item) => (
                      <li key={item.id} className="text-sm">
                        <Link href={`/plan/${item.plan.id}`} className="focus-ring font-medium text-ink-900 hover:underline">
                          {item.plan.name} ({item.plan.year})
                        </Link>
                        <span className="ml-2 text-xs text-ink-500">mes {item.plannedMonth}</span>
                      </li>
                    ))}
                  </ul>
                </dd>
              )}
            </div>
          </dl>
        </div>
      </div>

      {/* A QUIENES ATIENDE ESTA JORNADA: una sola ventana para «Proyectados» y «Faltan por convocar». */}
      {pendientes ? (
        <QuienesAtiende
          abierta={atiende !== null}
          onCerrar={() => setAtiende(null)}
          enfoque={atiende ?? 'TODOS'}
          pendientes={pendientes}
          delPlan={delPlan}
          congelados={offering.projectedFrozenAt ? offering.projectedCount : null}
          congeladosEl={offering.projectedFrozenAt}
          puedeConvocar={isOpen && !esAutoservicio}
          puedeEximir={puedeEximir}
          busy={busy}
          onConvocar={(userId) => void convocarA(userId)}
          onConvocarGrupo={(grupo) => {
            // No se apilan ventanas: la confirmacion es otro paso, se cierra esta.
            setAtiende(null);
            setConfirmar(grupo);
          }}
          onEximir={(persona) => {
            setAtiende(null);
            setAEximir(persona);
          }}
          onAjustar={
            delPlan && offering.projectedFrozenAt
              ? () => {
                  setAtiende(null);
                  setAjusteCount(String(offering.projectedCount ?? ''));
                  setAjusteReason('');
                  setAjusteOpen(true);
                }
              : null
          }
        />
      ) : null}
      <EximirObligacion
        open={aEximir !== null}
        onOpenChange={(abierta) => {
          if (!abierta) setAEximir(null);
        }}
        personName={aEximir?.fullName ?? ''}
        activityName={offering.activityVersion.activity.name}
        onConfirm={eximir}
      />
      {/*
        CONFIRMAR ANTES DE CITAR A UN GRUPO ENTERO (2026-12-14). A cada persona le llega un aviso y
        no se deshace con un clic, asi que antes se dice a cuantas, cuantas sillas quedan y cuantas
        se quedan fuera. Lo pidio el cliente tras ver «10 inscritas de 495 obligadas».
      */}
      {pendientes && confirmar ? (
        (() => {
          const aCitar = confirmar === 'SIN_CITAR' ? pendientes.faltan.length : pendientes.noLaCumplieron.length;
          const ocupadas = roster.filter((fila) => fila.status !== 'WITHDRAWN' && fila.status !== 'EXPIRED').length;
          const libres = offering.capacity === null ? null : Math.max(0, offering.capacity - ocupadas);
          const entran = libres === null ? aCitar : Math.min(aCitar, libres);
          const fuera = aCitar - entran;
          return (
            <Modal
              open
              onOpenChange={(abierta) => {
                if (!abierta) setConfirmar(null);
              }}
              icon={UserPlus}
              title={confirmar === 'SIN_CITAR' ? 'Convocar a quienes faltan' : 'Volver a citar a quienes no la cumplieron'}
              description={`${offering.activityVersion.activity.name} · ${offering.code}`}
              footer={
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setConfirmar(null)}>
                    Cancelar
                  </Button>
                  <Button
                    loading={busy}
                    disabled={entran === 0}
                    onClick={async () => {
                      if (confirmar === 'SIN_CITAR') await enrollObliged();
                      else await convocarNoLaCumplieron();
                      setConfirmar(null);
                    }}
                  >
                    <UserPlus size={16} />
                    {entran === 1 ? 'Convocar a 1 persona' : `Convocar a ${entran} personas`}
                  </Button>
                </div>
              }
            >
              <div className="space-y-3 text-sm text-ink-700">
                <p>
                  Se citará a <strong>{entran}</strong> {entran === 1 ? 'persona' : 'personas'} a esta jornada, y a cada una
                  le llega un aviso.
                  {confirmar === 'NO_CUMPLIERON' ? ' Ya se les citó antes y no la cumplieron: su vencimiento no se mueve.' : ''}
                </p>
                {libres !== null && fuera > 0 ? (
                  <p className="rounded-md bg-warn-soft px-3 py-2 text-warn">
                    {libres === 0
                      ? `No quedan sillas: el cupo es de ${offering.capacity} y ya hay ${ocupadas} citadas. Sube el cupo con «Reprogramar» o programa otra jornada.`
                      : `El cupo es de ${offering.capacity} y ya hay ${ocupadas} citadas: quedan ${libres} sillas. Entran primero quienes vencen antes; las otras ${fuera} siguen sin citar. Programa otra jornada para ellas.`}
                  </p>
                ) : null}
              </div>
            </Modal>
          );
        })()
      ) : null}
      {/*
        LOS INSCRITOS Y SU ASISTENCIA, EN UNA SOLA TARJETA (2026-09-06).

        Habia dos tablas con la MISMA gente: esta y la de tomar asistencia debajo. Lo noto el
        cliente. Ahora es una con dos modos, y no se perdio ninguna columna de las que habia.

        `admiteAsistencia` viene RESUELTO del servidor (`cierre-de-la-jornada.ts`): la condicion
        cambio dos veces en dos dias, asi que es justo la que no puede vivir tambien aqui.

        Y el boton no sale en una jornada que no se dicto —CANCELADA o en BORRADOR—: el servidor ya
        lo rechazaba, pero un boton que solo falla al pulsarlo no es una compuerta, es una trampa.
      */}
      {/*
        LA SALA VA ENCIMA DE LA LISTA (2026-09-08).

        Es lo que se usa MIENTRAS pasa la jornada —se proyecta el codigo y la gente escanea— y la
        lista es lo que se repasa despues. Ponerlo debajo obligaria a bajar la pagina entera con el
        salon esperando.

        Se enseña con la misma condicion que la lista: si esta jornada no se cierra por asistencia,
        un QR no acredita nada.
      */}
      <SesionEnSala
        offeringId={offering.id}
        onCambio={() => void load()}
        activa={
          offering.admiteAsistencia &&
          (offering.status === 'PUBLISHED' || offering.status === 'IN_PROGRESS' || offering.status === 'COMPLETED')
        }
      />
      {/* El ancla a la que lleva la cifra «Inscritos». */}
      <div id="inscritos" className="scroll-mt-6" />
      <ListaDeAsistencia
        offeringId={offering.id}
        roster={roster}
        admiteAsistencia={
          offering.admiteAsistencia &&
          (offering.status === 'PUBLISHED' || offering.status === 'IN_PROGRESS' || offering.status === 'COMPLETED')
        }
        puedeInscribir={isOpen}
        pideCertificado={offering.registraCertificadoExterno}
        quienLaDicto={offering.quienLaDicto}
        fechaDeLaJornada={offering.scheduledDate ?? null}
        onHecho={() => void load()}
      />

      <Drawer
        open={reprogramarOpen}
        onOpenChange={setReprogramarOpen}
        title="Reprogramar"
        description="Cambia cuándo, dónde, quién la dicta, las horas o el cupo sin desconvocar a nadie. A quien esté citado se le avisa del cambio."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setReprogramarOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void reprogramar()} loading={busy} disabled={repro.reason.trim().length < 10}>
              <CalendarClock size={16} />
              Guardar el cambio
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field htmlFor="r-name" label="Nombre de la jornada" hint="Opcional. Lo que la distingue de otras de la misma formación.">
            <Input id="r-name" value={repro.name} maxLength={80} onChange={(event) => setRepro({ ...repro, name: event.target.value })} />
          </Field>
          {offering.kind !== 'PERMANENT' ? (
            <>
              <Field htmlFor="r-date" label="Fecha de la sesión" required>
                <Input
                  id="r-date"
                  type="date"
                  value={repro.scheduledDate}
                  onChange={(event) => setRepro({ ...repro, scheduledDate: event.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field htmlFor="r-start" label="Hora de inicio">
                  <Input
                    id="r-start"
                    type="time"
                    value={repro.startTime}
                    onChange={(event) => setRepro({ ...repro, startTime: event.target.value })}
                  />
                </Field>
                <Field htmlFor="r-end" label="Hora de fin">
                  <Input
                    id="r-end"
                    type="time"
                    value={repro.endTime}
                    onChange={(event) => setRepro({ ...repro, endTime: event.target.value })}
                  />
                </Field>
              </div>
            </>
          ) : null}
          {offering.kind !== 'EVENT' ? (
            <div className="grid grid-cols-2 gap-3">
              <Field htmlFor="r-ws" label="Disponible desde">
                <Input
                  id="r-ws"
                  type="date"
                  value={repro.windowStart}
                  onChange={(event) => setRepro({ ...repro, windowStart: event.target.value })}
                />
              </Field>
              <Field htmlFor="r-we" label="Disponible hasta" hint="Vacío: no se cierra.">
                <Input
                  id="r-we"
                  type="date"
                  value={repro.windowEnd}
                  onChange={(event) => setRepro({ ...repro, windowEnd: event.target.value })}
                />
              </Field>
            </div>
          ) : null}
          {offering.modality !== 'VIRTUAL' && offering.kind !== 'PERMANENT' ? (
            <Field htmlFor="r-loc" label="Lugar" required>
              <Input id="r-loc" value={repro.location} onChange={(event) => setRepro({ ...repro, location: event.target.value })} />
            </Field>
          ) : null}
          {/*
            QUIEN LA DICTA, LAS HORAS Y LAS OBSERVACIONES (2026-12-17): lo que cambia de verdad despues de
            publicar —el instructor se enferma, las horas se escribieron mal— y no tenia donde corregirse.
            A quien atiende NO: eso ya cito a gente (ver la nota de abajo). Las horas el servidor las
            bloquea si alguien ya la cumplio: van en su constancia.
          */}
          {offering.kind !== 'PERMANENT' ? (
            <Field htmlFor="r-dicta" label="Quién la dicta" hint="Si cambia, se le avisa a la persona nueva.">
              {esExterna(offering.executedBy) ? (
                <Input id="r-dicta" value={repro.instructorExternalName} placeholder="Nombre y apellido" onChange={(event) => setRepro({ ...repro, instructorExternalName: event.target.value })} />
              ) : (
                <PersonPicker id="r-dicta" people={gente} value={repro.instructorUserId || null} onChange={(personId) => setRepro({ ...repro, instructorUserId: personId ?? '' })} placeholder="Quién la dicta" />
              )}
            </Field>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <Field htmlFor="r-teo" label="Horas teóricas">
              <Input id="r-teo" type="number" min={0} step="0.5" value={repro.teoricas} onChange={(event) => setRepro({ ...repro, teoricas: event.target.value })} />
            </Field>
            <Field htmlFor="r-pra" label="Horas prácticas">
              <Input id="r-pra" type="number" min={0} step="0.5" value={repro.practicas} onChange={(event) => setRepro({ ...repro, practicas: event.target.value })} />
            </Field>
          </div>
          <Field htmlFor="r-cap" label="Cupo" hint="Vacío: sin límite. No puede ser menor que los ya citados.">
            <Input
              id="r-cap"
              type="number"
              min={1}
              value={repro.capacity}
              onChange={(event) => setRepro({ ...repro, capacity: event.target.value })}
            />
          </Field>
          <Field htmlFor="r-obs" label="Observaciones">
            <Textarea id="r-obs" rows={2} value={repro.observations} maxLength={2000} onChange={(event) => setRepro({ ...repro, observations: event.target.value })} />
          </Field>
          <Field
            htmlFor="r-reason"
            label="Motivo del cambio"
            required
            ayuda="Mínimo 10 caracteres. Queda en la auditoría: es lo que lee quien audita."
          >
            <Input
              id="r-reason"
              value={repro.reason}
              onChange={(event) => setRepro({ ...repro, reason: event.target.value })}
              maxLength={500}
            />
          </Field>
          <p className="rounded-md bg-paper px-3 py-2 text-sm text-ink-700">
            Para cambiar la formación, la modalidad o a quién atiende, duplícala y cancela esta: eso ya es otra
            convocatoria.
          </p>
        </div>
      </Drawer>

      {/* EDITAR EL BORRADOR: el mismo formulario que la pestaña Programacion de la formacion. */}
      {formEditar ? (
        <Modal
          open={editarOpen}
          onOpenChange={setEditarOpen}
          size="lg"
          icon={Pencil}
          title={`Editar ${offering.code}`}
          description="Está en borrador: se corrige todo, también a quién atiende. Publicada, solo se reprograma la logística."
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditarOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={() => void guardarEdicion()}
                loading={busy}
                disabled={loQueFaltaEnLaConvocatoria(formEditar).length > 0}
              >
                Guardar cambios
              </Button>
            </div>
          }
        >
          <OfferingForm
            value={formEditar}
            onChange={setFormEditar}
            catalogs={catalogos}
            people={gente}
            suggestedAreaId={null}
            activityVersionId={offering.activityVersion.id}
            esEdicion
            delPlan={delPlan}
            borrador={offering.status === 'DRAFT'}
          />
          {loQueFaltaEnLaConvocatoria(formEditar).length > 0 ? (
            <ul className="mt-4 space-y-1 rounded-md bg-warn-soft px-3 py-2">
              {loQueFaltaEnLaConvocatoria(formEditar).map((linea) => (
                <li key={linea} className="text-sm text-warn">
                  {linea}
                </li>
              ))}
            </ul>
          ) : null}
        </Modal>
      ) : null}

      <Drawer
        open={eliminarOpen}
        onOpenChange={setEliminarOpen}
        title="Eliminar convocatoria"
        description="Es un borrador: no citó a nadie ni congeló nada, así que se puede borrar del todo."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEliminarOpen(false)}>
              Volver
            </Button>
            <Button variant="danger" onClick={() => void eliminar()} loading={busy}>
              <Trash2 size={16} />
              Eliminar convocatoria
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-700">
          {offering.code} desaparece del listado. Si era un renglón de un plan en borrador, el renglón se va con ella.
        </p>
      </Drawer>

      <Drawer
        open={otrasOpen}
        onOpenChange={setOtrasOpen}
        title="Convocar a otra persona"
        description="Para quien no aparece en «Faltan por convocar»: ingresó después o esta jornada no lo atiende."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOtrasOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void convocarOtras()} loading={busy} disabled={otrasIds.length === 0}>
              <UserPlus size={16} />
              {otrasIds.length > 1 ? `Convocar a ${otrasIds.length} personas` : 'Convocar'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field
            htmlFor="o-people"
            label="Personas"
            hint={personasError ?? (personas === null ? 'Cargando personas...' : 'Busca por nombre o cédula.')}
          >
            <MultiSelect
              id="o-people"
              placeholder="Elige a quién convocar"
              options={(personas ?? [])
                /*
                  «OTRA» PERSONA: fuera de las que ya atiende esta jornada (2026-12-14, pedido del
                  cliente). Las del acotamiento salen en «Faltan por convocar» con su grupo; ofrecerlas
                  aqui tambien era el mismo camino dos veces.
                */
                .filter((persona) => !roster.some((fila) => fila.user.id === persona.id) && !yaAtiende.has(persona.id))
                .map((persona) => ({
                  id: persona.id,
                  label: persona.fullName,
                  hint: [persona.documentNumber, persona.jobTitle?.name].filter(Boolean).join(' · '),
                  keywords: persona.documentNumber,
                }))}
              value={otrasIds}
              onChange={setOtrasIds}
            />
          </Field>
          <div className="rounded-md bg-paper px-3 py-2 text-sm text-ink-700">
            Si alguna no tiene esta formación exigida, se le exige al convocarla
            {offering.scheduledDate ? `, con vencimiento el ${formatCalendarDate(offering.scheduledDate)}` : ''}.
            {entraAlPlan ? ' No cuenta para el cumplimiento del plan: el plan mide a quienes quedaron al aprobarlo.' : ''}
          </div>
        </div>
      </Drawer>

      <Drawer
        open={ajusteOpen}
        onOpenChange={setAjusteOpen}
        title="Ajustar los proyectados"
        description="Es el denominador de la cobertura. Se congelo al publicar y solo se corrige con motivo."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAjusteOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={ajustar}
              loading={busy}
              disabled={ajusteReason.trim().length < 10 || !Number.isInteger(Number(ajusteCount)) || Number(ajusteCount) < 0}
            >
              Guardar el ajuste
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-md bg-paper px-3 py-2 text-sm text-ink-700">
            Congelados el {offering.projectedFrozenAt ? formatDate(offering.projectedFrozenAt) : '—'} en{' '}
            <strong>{offering.projectedCount ?? '—'}</strong>. Hoy se derivarian{' '}
            <strong>{offering.derivedProjected.count}</strong>: {offering.derivedProjected.detail}
          </div>
          <Field htmlFor="a-count" label="Proyectados" required hint="Cuantas personas deberian capacitarse de verdad en esta jornada.">
            <Input id="a-count" type="number" min={0} value={ajusteCount} onChange={(event) => setAjusteCount(event.target.value)} />
          </Field>
          <Field
            htmlFor="a-reason"
            label="Motivo del ajuste"
            required
            ayuda="Mínimo 10 caracteres. Queda en la auditoria y visible en la convocatoria: es lo que lee quien audita."
          >
            <Input id="a-reason" value={ajusteReason} onChange={(event) => setAjusteReason(event.target.value)} maxLength={500} />
          </Field>
        </div>
      </Drawer>

      <Drawer
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title="Publicar convocatoria"
        description="Publicar congela los proyectados: es el denominador de la cobertura y no se recalcula después."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPublishOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={publish} loading={busy} disabled={bloqueosAlPublicar.impidePublicar}>
              {convocarAlPublicar && offering.kind !== 'PERMANENT' ? 'Publicar y convocar' : 'Publicar'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-md bg-info-soft px-3 py-2 text-sm text-info">
            Proyectados derivados: <strong>{offering.derivedProjected.count}</strong>. {offering.derivedProjected.detail}
          </div>
          <AsistenteDeConvocatoria value={comoQuedo} />
          {offering.kind !== 'PERMANENT' ? (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line px-3 py-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                checked={convocarAlPublicar}
                onChange={(event) => setConvocarAlPublicar(event.target.checked)}
              />
              <span>
                <span className="block text-sm font-medium text-ink-900">Convocar ya a quienes la deben</span>
                <span className="block text-xs text-ink-500">
                  {entraAlPlan
                    ? 'Capacitación del plan: las obligaciones las crea el plan al aprobarse. Con el plan aún en borrador, no hay a quién convocar todavía.'
                    : offering.kind === 'HYBRID'
                    ? 'En esta jornada cada persona se apunta sola: no hace falta convocar, salvo que quieras citarlas tú.'
                    : 'Cita a los que la deben y no están en otra jornada, hasta llenar el cupo. Es lo mismo que «Convocar a todos», sin el segundo paso.'}
                </span>
              </span>
            </label>
          ) : null}
          {/*
            AQUI SOLO SE ENSENA lo que se va a congelar; corregirlo se hace despues, sobre la cifra
            ya congelada (ver la nota de `ajusteOpen`). Publicar es una decision; corregir el
            denominador es otra, y mezclarlas hacia que el motivo de la correccion —la evidencia que
            lee el auditor— se escribiera antes de que hubiera nada que corregir.
          */}
        </div>
      </Drawer>

      {/*
        Antes de mover a nadie se enseña A CUANTOS mueve y a cuantos no, en numeros que suman el
        total de inscritos. Autorizar un cambio sobre gente citada sin ver a cuantos afecta es
        firmar en blanco.
      */}
      <Drawer
        open={migrateOpen}
        onOpenChange={setMigrateOpen}
        title={`Actualizar a la versión ${upgrade.target?.versionNumber ?? ''}`}
        description="La politica de migración la fijo quien publico esa versión; aquí solo se aplica."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMigrateOpen(false)}>
              Volver
            </Button>
            <Button onClick={migrate} loading={busy}>
              Actualizar
            </Button>
          </div>
        }
      >
        {upgrade.available && upgrade.target && upgrade.enrollments ? (
          <div className="space-y-4">
            <div className="rounded-md bg-info-soft px-3 py-2 text-sm text-info">
              {MIGRATION_EFFECT[upgrade.target.migrationPolicy]}
            </div>

            <dl className="grid gap-2 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-ink-700">Pasan a la versión {upgrade.target.versionNumber}</dt>
                <dd className="font-display text-lg font-semibold tabular-nums text-ink-900">{upgrade.enrollments.moving}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-ink-500">Siguen en la version {upgrade.current.versionNumber}</dt>
                <dd className="tabular-nums text-ink-700">{upgrade.enrollments.keepOldVersion}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-ink-500">Ya cerradas (no se tocan nunca)</dt>
                <dd className="tabular-nums text-ink-700">{upgrade.enrollments.frozen}</dd>
              </div>
              {upgrade.enrollments.alreadyOnTarget > 0 ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink-500">Ya estaban en la nueva</dt>
                  <dd className="tabular-nums text-ink-700">{upgrade.enrollments.alreadyOnTarget}</dd>
                </div>
              ) : null}
            </dl>

            {upgrade.enrollments.conflicted > 0 ? (
              <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
                {upgrade.enrollments.conflicted}{' '}
                {upgrade.enrollments.conflicted === 1 ? 'persona se queda' : 'personas se quedan'} donde esta: ya{' '}
                {upgrade.enrollments.conflicted === 1 ? 'tiene' : 'tienen'} otra inscripcion abierta de esa misma version en
                otra convocatoria. Moverla dejaria dos y el avance no sabria a cual ir.
              </p>
            ) : null}

            <p className="text-sm text-ink-500">
              El avance de quien se mueve no se borra: queda apuntando a los contenidos de la version anterior, deja de
              contar y sigue disponible para auditoria.
            </p>

            <Field
              htmlFor="m-reason"
              label="Justificación"
              hint="Queda en la auditoria. Obligatoria si necesitas aprobación del administrador."
            >
              <Input id="m-reason" value={migrateReason} onChange={(event) => setMigrateReason(event.target.value)} maxLength={500} />
            </Field>
          </div>
        ) : (
          <p className="text-sm text-ink-500">Esta convocatoria ya esta en la versión vigente.</p>
        )}
      </Drawer>

      <Drawer
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancelar convocatoria"
        description="Se desconvoca la jornada y el renglon del plan queda como cancelado."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>
              Volver
            </Button>
            <Button onClick={cancel} loading={busy} disabled={cancelReason.trim().length < 10}>
              Cancelar convocatoria
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field htmlFor="c-reason" label="Motivo" required hint="Mínimo 10 caracteres. Queda registrado.">
            <Input id="c-reason" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} maxLength={500} />
          </Field>
          {/*
            QUE PASA CON LA GENTE, ANTES DE PULSAR (2026-12-20). Cancelar quita la fecha, no la
            exigencia: quien la debe por Quiénes o a mano la sigue debiendo. Se dice aquí, con la
            salida al lado, para que nadie quede pendiente para siempre sin que lo decida alguien.
          */}
          {alCancelar && alCancelar.citados > 0 ? (
            <div className="space-y-2 rounded-lg border border-line bg-paper px-3.5 py-3 text-sm text-ink-700">
              <p>
                <strong className="font-medium text-ink-900">
                  {alCancelar.citados === 1 ? '1 persona citada' : `${alCancelar.citados} personas citadas`}
                </strong>{' '}
                recibirán el aviso de la cancelación.
              </p>
              {alCancelar.seLesRetira > 0 ? (
                <p>
                  A {alCancelar.seLesRetira === 1 ? '1 se le retira' : `${alCancelar.seLesRetira} se les retira`} la obligación: nació del plan para esta jornada.
                </p>
              ) : null}
              {alCancelar.quedanDebiendo > 0 ? (
                <>
                  <p>
                    <strong className="font-medium text-warn">
                      {alCancelar.quedanDebiendo === 1 ? '1 la sigue debiendo' : `${alCancelar.quedanDebiendo} la siguen debiendo`}
                    </strong>
                    , porque se le exige por Quiénes o a mano.{' '}
                    {alCancelar.otrasJornadasAbiertas > 0
                      ? `Hay ${alCancelar.otrasJornadasAbiertas === 1 ? 'otra jornada abierta' : `${alCancelar.otrasJornadasAbiertas} jornadas abiertas`} donde pueden hacerla.`
                      : 'No hay otra jornada abierta: programa otra (quedarán en «Faltan por convocar») o exímelas.'}
                  </p>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                      checked={eximirAlCancelar}
                      onChange={(event) => setEximirAlCancelar(event.target.checked)}
                    />
                    <span>
                      Eximirlas de la formación con este motivo
                      <span className="block text-xs text-ink-500">
                        Ya no la deberán: ni esta jornada ni ninguna otra. Úsalo solo si esta formación no se les va a dar más. Queda
                        escrito quién y por qué.
                      </span>
                    </span>
                  </label>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </Drawer>

      {/* CERRAR, con lo que pasa despues dicho antes (2026-10-01). */}
      <Drawer
        open={cerrarOpen}
        onOpenChange={setCerrarOpen}
        title="Cerrar convocatoria"
        description="Cuenta como ejecutada en el plan anual. Nadie más puede inscribirse en ella."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCerrarOpen(false)}>
              Volver
            </Button>
            <Button onClick={() => void complete()} loading={busy}>
              Cerrar convocatoria
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm text-ink-700">
          {esAutoservicio && pendientes && pendientes.laDeben > 0 ? (
            <div role="status" className="rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-3">
              <p>
                <strong className="font-medium text-warn">
                  {pendientes.laDeben === 1 ? '1 persona la debe' : `${pendientes.laDeben} personas la deben`} y no la
                  {pendientes.laDeben === 1 ? ' ha' : 'n'} terminado.
                </strong>{' '}
                Si es la única convocatoria abierta, quedarán como «Esperando convocatoria» y no podrán hacerla hasta
                que se abra otra.
              </p>
            </div>
          ) : null}
          {esAutoservicio ? (
            <p>
              Si lo que quieres es que <strong className="font-medium text-ink-900">nadie más reciba esta formación</strong>,
              no cierres la convocatoria:{' '}
              <Link href={`/contenido-formativo/${activity.id}`} className="font-medium text-ink-900 underline">
                desactiva la formación
              </Link>
              . Quien ya la tiene puede terminarla.
            </p>
          ) : (
            <p>Quien no asistió sigue debiendo la formación y podrá citarse a otra jornada.</p>
          )}
        </div>
      </Drawer>
    </div>
  );
}
