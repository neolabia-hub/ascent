'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, ChevronRight, ClipboardCheck, MessageSquarePlus, Search, ShieldCheck, TriangleAlert, UserRound } from 'lucide-react';
import {
  ESCALAS,
  entregarEvaluacion,
  getEvaluacion,
  misEvaluaciones,
  gruposDeLaEvaluacion,
  type Evaluacion,
  type EscalaCompetencia,
  type Grado,
  type GrupoCongelado,
} from '@/lib/performance-api';
import { PERSPECTIVAS } from '@neo-pulse/shared';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { Escala as EscalaCompartida, EscalaSiNo } from '@/components/ui/escala';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { motivoDelError } from '@/lib/api';

/**
 * RESPONDER UNA EVALUACION DE DESEMPENO (Decision #134).
 *
 * ─── PARA QUIEN ES ───
 *
 * Para el jefe que califica a su gente, y para quien se autoevalua. Es la pantalla que mas gente va
 * a abrir del modulo, y casi siempre una vez al año: tiene que explicarse sola.
 *
 * ─── SE ENTREGA ENTERA, Y UNA SOLA VEZ ───
 *
 * No hay autoguardado. Calificar a una persona es un texto que se piensa y se corrige mientras se
 * escribe; guardar cada tecla dejaria en el servidor versiones a medias de un juicio sobre alguien,
 * que es justo lo que no debe existir. Al entregar se avisa de que no se puede deshacer, porque es
 * lo que la persona evaluada va a leer y firmar.
 */
export function EvaluarDesempeno() {
  const { showToast } = useToast();
  const [pendientes, setPendientes] = useState<Evaluacion[] | null>(null);
  const [abierta, setAbierta] = useState<Evaluacion | null>(null);
  const [vista, setVista] = useState<'PENDIENTE' | 'ENTREGADA'>('PENDIENTE');
  const [busca, setBusca] = useState('');

  const cargar = () => {
    void misEvaluaciones()
      .then(setPendientes)
      .catch(() => setPendientes([]));
  };

  useEffect(cargar, []);

  if (!pendientes) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
      </div>
    );
  }

  if (pendientes.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No tienes a nadie que calificar"
        description="Cuando se abra una campaña de desempeño y te toque calificar a alguien, aparecerá aquí."
      />
    );
  }

  const porResponder = pendientes.filter((fila) => fila.status !== 'SUBMITTED');
  const entregadas = pendientes.filter((fila) => fila.status === 'SUBMITTED');
  const ciclo = pendientes[0]?.cycle;

  const enVista = vista === 'PENDIENTE' ? porResponder : entregadas;
  const termino = busca.trim().toLowerCase();
  const filtradas = termino
    ? enVista.filter((fila) =>
        [fila.subjectName, fila.subjectJobTitle, fila.subjectArea]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(termino),
      )
    : enVista;

  /*
    AGRUPADAS POR FORMULARIO (Decision #139).

    Un jefe con conductores y analistas responde dos formularios distintos, y responder veinte
    seguidas saltando entre unos y otros obliga a releer las competencias cada vez. Con un solo
    formulario no se agrupa: seria un titulo repetido encima de la lista entera.
  */
  const grupos = agruparPorRelacion(filtradas);

  return (
    <div className="space-y-4">
      {/*
        EL PULSO DE LA CAMPANA, arriba del todo.

        Antes esto empezaba directamente con doscientas filas iguales: no habia forma de saber
        cuanto llevas, cuanto falta ni hasta cuando hay tiempo. Un numero grande y una barra de
        segmentos convierten "206 pendientes" en algo que se mira una vez y se entiende — es lo
        mismo que hace la tarjeta de repaso con las preguntas dibujadas.
      */}
      <Medidor
        hechas={entregadas.length}
        total={pendientes.length}
        cicloNombre={ciclo?.name}
        cierra={ciclo?.endsAt}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-full bg-paper p-1">
          <Pastilla activa={vista === 'PENDIENTE'} onClick={() => setVista('PENDIENTE')}>
            Por responder ({porResponder.length})
          </Pastilla>
          <Pastilla activa={vista === 'ENTREGADA'} onClick={() => setVista('ENTREGADA')}>
            Entregadas ({entregadas.length})
          </Pastilla>
        </div>

        {/* El buscador aparece cuando la lista deja de caber en una pantalla, no antes. */}
        {enVista.length > 8 ? (
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={busca}
              onChange={(evento) => setBusca(evento.target.value)}
              placeholder="Buscar por nombre, cargo o área"
              aria-label="Buscar en tus evaluaciones"
              className="focus-ring h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink-900 placeholder:text-ink-300"
            />
          </div>
        ) : null}
      </div>

      {filtradas.length === 0 ? (
        <p className="card p-6 text-center text-sm text-ink-500">
          {termino
            ? `Nadie coincide con "${busca.trim()}".`
            : vista === 'PENDIENTE'
              ? 'No te queda ninguna por responder.'
              : 'Todavía no has entregado ninguna.'}
        </p>
      ) : (
        grupos.map((grupo) => (
          <section key={grupo.nombre ?? 'unico'}>
            {/* Siempre con titulo: aunque sea un solo grupo, dice en que papel calificas (tu equipo, tu jefe, cliente). */}
            {grupos.length > 0 ? (
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                {grupo.nombre} ({grupo.filas.length})
              </h3>
            ) : null}
            <div className="space-y-2">
              {grupo.filas.map((fila) => (
                <Fila key={fila.id} fila={fila} onAbrir={() => void getEvaluacion(fila.id).then(setAbierta)} />
              ))}
            </div>
          </section>
        ))
      )}

      {abierta ? (
        <Formulario
          evaluacion={abierta}
          onCerrar={() => setAbierta(null)}
          onEntregada={() => {
            setAbierta(null);
            cargar();
            showToast({ kind: 'success', title: 'Evaluación entregada' });
          }}
        />
      ) : null}
    </div>
  );
}

/*
  AGRUPADAS POR A QUIEN CALIFICAS (2026-10-21). En un 360° la misma persona califica a su equipo, a
  sus compañeros, a su jefe y a quien atiende, y en una sola lista no se sabia en que papel iba cada
  fila. Cada relacion responde su propio modelo, asi que agrupar asi tambien junta los formularios
  iguales (lo que hacia la agrupacion anterior por formulario). Si el equipo es grande y esta
  repartido en varias sub-areas, se parte tambien por sub-area: un gerente con cuarenta personas
  busca primero la jefatura.
*/
const RELACIONES: { rol: Evaluacion['reviewerRole']; nombre: string }[] = [
  { rol: 'SELF', nombre: 'Tu autoevaluación' },
  { rol: 'MANAGER', nombre: 'Tu equipo' },
  { rol: 'PEER', nombre: 'Tus compañeros (pares)' },
  { rol: 'DIRECT_REPORT', nombre: 'Tu jefe' },
  { rol: 'CLIENT', nombre: 'Personas a las que atiendes (cliente interno)' },
];

function agruparPorRelacion(filas: Evaluacion[]): { nombre: string; filas: Evaluacion[] }[] {
  return RELACIONES.flatMap(({ rol, nombre }) => {
    const suyas = filas.filter((fila) => fila.reviewerRole === rol);
    if (suyas.length === 0) return [];
    const areas = [...new Set(suyas.map((fila) => fila.subjectArea ?? 'Sin área'))];
    if (rol === 'MANAGER' && suyas.length > 8 && areas.length > 1) {
      return areas.map((area) => ({ nombre: `${nombre} · ${area}`, filas: suyas.filter((fila) => (fila.subjectArea ?? 'Sin área') === area) }));
    }
    return [{ nombre, filas: suyas }];
  });
}

/**
 * CUANTO LLEVAS, en una pieza.
 *
 * El numero grande es lo HECHO y no lo que falta: es lo que da ganas de seguir. Debajo, una barra
 * de segmentos —uno por evaluacion— para que doscientas dejen de ser una palabra y sean un tamaño.
 * Es el mismo recurso de la tarjeta de repaso, que dibuja las preguntas en vez de contarlas.
 */
function Medidor({
  hechas,
  total,
  cicloNombre,
  cierra,
}: {
  hechas: number;
  total: number;
  cicloNombre?: string;
  cierra?: string;
}) {
  const faltan = total - hechas;
  const pct = total === 0 ? 0 : Math.round((hechas / total) * 100);
  // Con muchas evaluaciones los segmentos se vuelven pelos: por encima de 60 se dibuja una barra.
  const segmentos = total <= 60;
  const fecha = cierra
    ? new Date(cierra).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
    : null;

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {/*
          ES TU TRABAJO, NO EL INFORME DE LA EMPRESA.

          El rotulo dice "lo que TE toca calificar" y no el nombre del ciclo, porque puesto arriba y
          en mayusculas ese nombre se leia como una cabecera de reporte — y esto no es un indicador
          de administracion: son las evaluaciones que tienes tu, con tu plazo. Quien no califica a
          nadie no ve esta pieza. El nombre de la campaña baja a la linea de apoyo, que es donde
          sirve: para saber de cual se trata cuando hay dos abiertas.
        */}
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
            Lo que te toca calificar
          </p>
          <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">
            {hechas}
            <span className="ml-1.5 text-lg font-medium text-ink-500">de {total}</span>
          </p>
          <p className="mt-1 text-sm text-ink-500">
            {faltan === 0 ? 'Ya las entregaste todas.' : `Te faltan ${faltan}`}
            {cicloNombre ? ` · ${cicloNombre}` : ''}
            {faltan > 0 && fecha ? ` cierra el ${fecha}` : ''}
          </p>
        </div>
        <p className="font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--brand-primary)' }}>
          {pct}%
        </p>
      </div>

      <div className="mt-4 flex gap-[2px]" aria-hidden="true">
        {segmentos ? (
          Array.from({ length: total }, (_, indice) => (
            <span
              key={indice}
              className="h-1.5 flex-1 rounded-full transition-colors duration-150"
              style={{ backgroundColor: indice < hechas ? 'var(--brand-primary)' : 'var(--line)' }}
            />
          ))
        ) : (
          <span className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--line)' }}>
            <span
              className="block h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%`, backgroundColor: 'var(--brand-primary)' }}
            />
          </span>
        )}
      </div>
    </div>
  );
}

function Pastilla({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={cn(
        'focus-ring h-9 rounded-full px-4 text-sm transition-all duration-150',
        activa ? 'bg-surface font-medium text-ink-900 shadow-card' : 'text-ink-500 hover:text-ink-900',
      )}
    >
      {children}
    </button>
  );
}

/**
 * UNA FILA: quien es, que cargo tiene y en que va.
 *
 * ─── LA PASTILLA DE "PENDIENTE" SE QUITO ───
 *
 * Estaba en las doscientas filas de la lista de pendientes, todas del mismo color de aviso. Un
 * estado que llevan TODOS los elementos de una lista no informa: solo pinta la pantalla de naranja.
 * Lo que dice en que va cada una es la nota cuando ya se entrego, y la flecha cuando falta.
 *
 * ─── LAS INICIALES, Y NO UN ICONO IGUAL EN TODAS ───
 *
 * Se califica a PERSONAS. Veinte filas con el mismo portapapeles son veinte tareas; con las
 * iniciales de cada quien se reconoce a la gente antes de leer el nombre. La propia va en el color
 * secundario de la empresa: es la unica de la lista que no es de otra persona.
 */
function Fila({ fila, onAbrir }: { fila: Evaluacion; onAbrir: () => void }) {
  const propia = fila.reviewerRole === 'SELF';
  const entregada = fila.status === 'SUBMITTED';
  const nombre = propia ? 'Tu autoevaluación' : (fila.subjectName ?? 'Evaluación');

  return (
    <button
      type="button"
      onClick={onAbrir}
      className="focus-ring card flex w-full items-center gap-3 p-3.5 text-left transition-all duration-150 hover:-translate-y-px hover:shadow-card-hover"
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold"
        style={
          propia
            ? { backgroundColor: 'var(--brand-accent-soft)', color: 'var(--brand-accent)' }
            : { backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }
        }
        aria-hidden="true"
      >
        {propia ? <UserRound className="h-5 w-5" strokeWidth={1.75} /> : iniciales(fila.subjectName)}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-[15px] font-semibold text-ink-900">{nombre}</span>
        <span className="block truncate text-xs text-ink-500">
          {[fila.subjectJobTitle, fila.subjectArea].filter(Boolean).join(' · ')}
        </span>
      </span>

      {entregada ? (
        <span className="flex shrink-0 items-center gap-2">
          <span className="font-display text-lg font-bold tabular-nums text-ink-900">
            {fila.score === null ? '—' : `${Math.round(Number(fila.score))}%`}
          </span>
          <Check className="h-4 w-4" strokeWidth={2.5} style={{ color: 'var(--ok)' }} aria-label="Entregada" />
        </span>
      ) : (
        <ChevronRight className="h-5 w-5 shrink-0 text-ink-300" strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * Dos letras: la del nombre y la del apellido.
 *
 * Solo cuentan las palabras que EMPIEZAN POR LETRA. En la base hay gente cargada como "Persona S3
 * 73203529" y tomar la ultima palabra daba iniciales como "P7", que no son iniciales de nadie. Con
 * una sola palabra util se usan sus dos primeras letras.
 */
function iniciales(nombre: string | null): string {
  const partes = (nombre ?? '')
    .trim()
    .split(/\s+/)
    .filter((parte) => /^\p{L}/u.test(parte));
  if (partes.length === 0) return '?';
  if (partes.length === 1) return (partes[0] ?? '').slice(0, 2).toUpperCase();
  return `${partes[0]?.[0] ?? ''}${partes[partes.length - 1]?.[0] ?? ''}`.toUpperCase();
}
/**
 * EL FORMULARIO DE UNA EVALUACION, POR GRUPOS (2026-10-15).
 *
 * Se lee como se acordo con la empresa: un bloque por grupo —valores, competencias laborales, uso
 * de recursos, objetivos—, cada uno con su franja de color, y dentro sus competencias con los
 * GRADOS a la vista (Insuficiente, Regular, Bueno, Excelente). Marcar es un toque; el puntaje de
 * cada grado lo pone la escala del grupo, no quien califica.
 *
 * Un modelo de los de antes (sin grupos) se pinta igual, como UN grupo, con la escala propia de
 * cada competencia: la misma pantalla sirve para las campañas viejas y las nuevas.
 */
function Formulario({
  evaluacion,
  onCerrar,
  onEntregada,
}: {
  evaluacion: Evaluacion;
  onCerrar: () => void;
  onEntregada: () => void;
}) {
  const { showToast } = useToast();
  const soloLectura = evaluacion.status === 'SUBMITTED';

  /*
    LAS COMPETENCIAS SALEN DE LA COPIA CONGELADA DEL CICLO, no del catalogo de hoy: si alguien
    renombro o retiro una competencia despues de abrir, esta evaluacion sigue preguntando lo que
    preguntaba. Y solo los grupos de SU perspectiva: si los objetivos los califica solo el jefe, en
    la autoevaluacion no aparecen.
  */
  const grupos: GrupoCongelado[] = useMemo(() => {
    const congelados = gruposDeLaEvaluacion(evaluacion);
    if (congelados.some((grupo) => grupo.items.length > 0)) return congelados;
    // Sin copia congelada se cae a las respuestas ya dadas, como texto: no se inventa una escala.
    return [
      {
        name: 'Respuestas',
        description: null,
        weight: 1,
        grades: null,
        commentMode: 'OPTIONAL',
        perspectives: [evaluacion.reviewerRole],
        items: (evaluacion.answers ?? []).map((respuesta) => ({
          competencyId: respuesta.competencyId,
          name: respuesta.competencyName,
          description: null,
          scale: 'TEXT_ONLY' as EscalaCompetencia,
          weight: 1,
        })),
      },
    ];
  }, [evaluacion]);

  const pesoTotal = grupos.reduce((suma, grupo) => suma + grupo.weight, 0);
  const pesosDistintos = new Set(grupos.map((grupo) => grupo.weight)).size > 1;

  // Valores de la escala propia (modelos de antes) y grado elegido (modelos con grupos).
  const [valores, setValores] = useState<Record<string, number | null>>(() =>
    Object.fromEntries((evaluacion.answers ?? []).map((respuesta) => [respuesta.competencyId, respuesta.value])),
  );
  const [grados, setGrados] = useState<Record<string, number | null>>(() => {
    const inicial: Record<string, number | null> = {};
    for (const grupo of grupos) {
      if (!grupo.grades) continue;
      for (const item of grupo.items) {
        const respuesta = evaluacion.answers?.find((fila) => fila.competencyId === item.competencyId);
        if (!respuesta?.gradeLabel) continue;
        const indice = grupo.grades.findIndex((grado) => grado.label === respuesta.gradeLabel);
        inicial[item.competencyId] = indice >= 0 ? indice : null;
      }
    }
    return inicial;
  });
  const [comentarios, setComentarios] = useState<Record<string, string>>(() =>
    Object.fromEntries((evaluacion.answers ?? []).map((respuesta) => [respuesta.competencyId, respuesta.comment ?? ''])),
  );
  const [general, setGeneral] = useState(evaluacion.comment ?? '');
  const [comentando, setComentando] = useState<Record<string, boolean>>({});
  const [confirmando, setConfirmando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  /*
    QUE FALTA. Cuenta lo que tiene nota y no se ha marcado, y el comentario que el grupo EXIGE y
    nadie ha escrito: el servidor rechazaria la entrega, y enterarse al pulsar es enterarse tarde.
    Las preguntas abiertas no cuentan: se responden si hay algo que decir.
  */
  const pendientes = grupos.flatMap((grupo) =>
    grupo.items.flatMap((item) => {
      if (item.scale === 'TEXT_ONLY') return [];
      const marcada = grupo.grades
        ? (grados[item.competencyId] ?? null) !== null
        : (valores[item.competencyId] ?? null) !== null;
      const sinComentario =
        grupo.grades !== null && grupo.commentMode === 'REQUIRED' && !comentarios[item.competencyId]?.trim();
      return !marcada || (marcada && sinComentario) ? [item.competencyId] : [];
    }),
  );
  const calificables = grupos.reduce(
    (suma, grupo) => suma + grupo.items.filter((item) => item.scale !== 'TEXT_ONLY').length,
    0,
  );
  const faltan = pendientes.length;
  const avance = calificables === 0 ? 100 : Math.round(((calificables - faltan) / calificables) * 100);

  const entregar = async () => {
    setGuardando(true);
    try {
      await entregarEvaluacion(evaluacion.id, {
        answers: grupos.flatMap((grupo) =>
          grupo.items.map((item) => ({
            competencyId: item.competencyId,
            value: grupo.grades || item.scale === 'TEXT_ONLY' ? null : (valores[item.competencyId] ?? null),
            gradeIndex: grupo.grades && item.scale !== 'TEXT_ONLY' ? (grados[item.competencyId] ?? null) : null,
            comment: comentarios[item.competencyId]?.trim() || null,
          })),
        ),
        comment: general.trim() || null,
      });
      onEntregada();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo entregar', description: motivoDelError(error) });
    } finally {
      setGuardando(false);
      setConfirmando(false);
    }
  };

  const titulo =
    evaluacion.reviewerRole === 'SELF'
      ? 'Tu autoevaluación'
      : (evaluacion.subjectName ?? 'Evaluación');
  const instrucciones = evaluacion.cycleForm?.formSnapshot?.instructions?.trim();

  /*
    LA CONFIRMACION NO ES OTRA VENTANA (2026-09-02): es un PASO de la misma. Dos velos apilados se
    leian como un error de la pantalla, no como una advertencia.
  */
  return (
    <Modal
      open
      onOpenChange={(abierto) => {
        if (!abierto) onCerrar();
      }}
      size="lg"
      icon={confirmando ? ShieldCheck : evaluacion.reviewerRole === 'SELF' ? UserRound : ClipboardCheck}
      title={confirmando ? 'Entregar la evaluación' : titulo}
      description={
        confirmando
          ? titulo
          : soloLectura
            ? 'Ya entregada. Se muestra tal como quedo.'
            : [
                evaluacion.reviewerRole !== 'SELF' && evaluacion.reviewerRole !== 'MANAGER'
                  ? `Como ${PERSPECTIVAS[evaluacion.reviewerRole].label.toLowerCase()}`
                  : null,
                evaluacion.subjectJobTitle,
                evaluacion.subjectArea,
                evaluacion.cycleForm?.form.name,
              ]
                .filter(Boolean)
                .join(' · ') || undefined
      }
      footer={
        confirmando ? (
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmando(false)}>
              Volver
            </Button>
            <Button onClick={entregar} loading={guardando} glow>
              Entregar la evaluacion
            </Button>
          </div>
        ) : soloLectura ? (
          <div className="flex justify-end">
            <Button variant="ghost" onClick={onCerrar}>
              Cerrar
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-500">
              {faltan === 0 ? 'Todo respondido' : `Faltan ${faltan} de ${calificables}`}
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onCerrar}>
                Cancelar
              </Button>
              {/* El boton es su propio medidor: enseña cuanto falta para poder entregar. */}
              <Button meterPct={avance} glow disabled={faltan > 0} onClick={() => setConfirmando(true)}>
                Entregar
              </Button>
            </div>
          </div>
        )
      }
    >
      {confirmando ? (
        <>
          <div className="rounded-xl bg-warn-soft px-4 py-3.5">
            <p className="flex items-start gap-2.5 text-sm leading-relaxed text-warn">
              <TriangleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>
                Una vez entregada <strong>no se puede corregir</strong>.
              </span>
            </p>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-700">
            Es lo que la persona va a leer y firmar. Corregirla despues, sin que se note, convertiria la
            evidencia en algo que no se puede citar.
          </p>
        </>
      ) : grupos.every((grupo) => grupo.items.length === 0) ? (
        <p className="text-sm text-ink-500">Esta campaña no tiene competencias que responder.</p>
      ) : (
        <div className="space-y-6">
          {instrucciones && !soloLectura ? (
            <p className="whitespace-pre-line rounded-xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink-700">
              {instrucciones}
            </p>
          ) : null}

          {grupos.map((grupo, indiceGrupo) => (
            <section key={`${grupo.name}-${indiceGrupo}`} className="overflow-hidden rounded-2xl border border-line">
              {/*
                LA FRANJA DEL GRUPO, en el color principal de la empresa: es lo que hace que un modelo
                de treinta competencias se lea como cuatro bloques y no como una lista.
              */}
              <div
                className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5"
                style={{ backgroundColor: 'var(--brand-primary)', color: '#ffffff' }}
              >
                <h3 className="font-display text-sm font-semibold uppercase tracking-[0.06em]">{grupo.name}</h3>
                {pesosDistintos && pesoTotal > 0 ? (
                  <span className="text-[11px] font-medium opacity-90">
                    {grupo.weight === 0 ? 'no suma a la nota' : `${Math.round((grupo.weight / pesoTotal) * 100)} % de la nota`}
                  </span>
                ) : null}
              </div>
              {grupo.description ? (
                <p className="border-b border-line bg-paper px-4 py-2.5 text-xs leading-relaxed text-ink-700">
                  {grupo.description}
                </p>
              ) : null}

              <div className="divide-y divide-line bg-surface">
                {grupo.items.map((item) => {
                  const abierta = item.scale === 'TEXT_ONLY';
                  const pideComentario = grupo.grades ? grupo.commentMode : 'OPTIONAL';
                  const comentarioVisible =
                    abierta ||
                    pideComentario === 'REQUIRED' ||
                    comentando[item.competencyId] ||
                    Boolean(comentarios[item.competencyId]);
                  return (
                    <div key={item.competencyId} className="p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-display text-[15px] font-semibold" style={{ color: 'var(--brand-primary)' }}>
                          {item.name}
                        </p>
                        {item.weight > 1 ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
                          >
                            pesa x{item.weight}
                          </span>
                        ) : null}
                      </div>
                      {item.description ? (
                        <p className="mt-1 text-sm leading-relaxed text-ink-700">{item.description}</p>
                      ) : null}
                      {/*
                        LO QUE SE PUSO LA PERSONA, si la campaña deja que el jefe lo vea (2026-10-15).
                        En el color secundario: es una referencia para la conversacion, no la respuesta.
                      */}
                      {(() => {
                        const suya = evaluacion.autoevaluacion?.find((fila) => fila.competencyId === item.competencyId);
                        if (!suya || (!suya.gradeLabel && suya.value === null && !suya.comment)) return null;
                        return (
                          <p
                            className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs"
                            style={{ backgroundColor: 'var(--brand-accent-soft)', color: 'var(--brand-accent)' }}
                          >
                            <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                            Se puso: <strong>{suya.gradeLabel ?? suya.value ?? 'escribió'}</strong>
                            {suya.comment ? <span className="text-ink-700">· «{suya.comment}»</span> : null}
                          </p>
                        );
                      })()}

                      {abierta ? (
                        <p className="mt-1 text-xs leading-relaxed text-ink-500">Pregunta abierta. No suma a la nota.</p>
                      ) : grupo.grades ? (
                        <Grados
                          grados={grupo.grades}
                          elegido={grados[item.competencyId] ?? null}
                          soloLectura={soloLectura}
                          etiqueta={item.name}
                          onElegir={(indice) => setGrados((previo) => ({ ...previo, [item.competencyId]: indice }))}
                        />
                      ) : (
                        <Escala
                          escala={item.scale}
                          valor={valores[item.competencyId] ?? null}
                          soloLectura={soloLectura}
                          onCambiar={(valor) => setValores((previo) => ({ ...previo, [item.competencyId]: valor }))}
                        />
                      )}

                      {/*
                        EL COMENTARIO, COMO LO PIDA EL GRUPO: apagado, opcional (se abre al pedirlo)
                        u obligatorio (abierto y contado en lo que falta).
                      */}
                      {!abierta && pideComentario === 'OFF' ? null : comentarioVisible ? (
                        <Textarea
                          rows={2}
                          className="mt-3"
                          autoFocus={comentando[item.competencyId] === true}
                          disabled={soloLectura}
                          aria-label={`Comentario sobre ${item.name}`}
                          placeholder={
                            abierta
                              ? 'Escribe aqui'
                              : pideComentario === 'REQUIRED'
                                ? 'Que sustenta esa calificacion (obligatorio)'
                                : 'Que sustenta esa calificacion'
                          }
                          value={comentarios[item.competencyId] ?? ''}
                          onChange={(evento) =>
                            setComentarios((previo) => ({ ...previo, [item.competencyId]: evento.target.value }))
                          }
                        />
                      ) : soloLectura ? null : (
                        <button
                          type="button"
                          onClick={() => setComentando((previo) => ({ ...previo, [item.competencyId]: true }))}
                          className="focus-ring mt-3 flex items-center gap-1.5 rounded-lg text-xs font-medium text-ink-500 transition-colors duration-150 hover:text-ink-900"
                        >
                          <MessageSquarePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          Añadir comentario
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {soloLectura && !general.trim() ? null : (
            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="font-display text-[15px] font-semibold text-ink-900">Comentario general</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">Opcional. Lo que no cabe en una competencia.</p>
              <Textarea
                rows={3}
                className="mt-3"
                disabled={soloLectura}
                placeholder="Escribe aquí"
                value={general}
                onChange={(evento) => setGeneral(evento.target.value)}
              />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/**
 * LOS GRADOS DEL GRUPO, uno al lado del otro (2026-10-15).
 *
 * Todos a la vista y del mismo ancho: es la escala grafica que se acordo, y en el telefono baja a
 * dos columnas sin perder el orden. El elegido se marca con el color de la empresa y una palomita;
 * «No aplica» va en gris, porque no es un grado peor ni mejor: es otra cosa.
 */
function Grados({
  grados,
  elegido,
  soloLectura,
  etiqueta,
  onElegir,
}: {
  grados: Grado[];
  elegido: number | null;
  soloLectura: boolean;
  etiqueta: string;
  onElegir: (indice: number) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      className="mt-3 grid grid-cols-2 gap-2 sm:[grid-template-columns:repeat(var(--grados),minmax(0,1fr))]"
      style={{ ['--grados' as string]: String(grados.length) }}
    >
      {grados.map((grado, indice) => {
        const activo = elegido === indice;
        const noAplica = grado.value === null;
        return (
          <button
            key={`${grado.label}-${indice}`}
            type="button"
            role="radio"
            aria-checked={activo}
            disabled={soloLectura}
            onClick={() => onElegir(indice)}
            className={cn(
              'focus-ring flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-center text-sm font-medium transition-all duration-150',
              activo ? 'shadow-btn-flat' : 'border-line bg-surface text-ink-700 hover:border-line-strong',
              soloLectura && !activo && 'opacity-50',
            )}
            style={
              activo
                ? noAplica
                  ? { borderColor: 'var(--ink-500)', backgroundColor: 'var(--paper)', color: 'var(--ink-900)' }
                  : { borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }
                : undefined
            }
          >
            {activo ? <Check className="h-4 w-4 shrink-0" strokeWidth={2.5} aria-hidden="true" /> : null}
            <span className="min-w-0 truncate">{grado.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * LA ESCALA: la MISMA del cuestionario de encuestas (`ui/escala.tsx`).
 *
 * Botones grandes, todas las opciones a la vista y los extremos escritos. Es lo que ya funcionaba
 * en el telefono, y tener dos formas de "elegir un numero" en el mismo producto solo garantiza que
 * un dia se sientan distintas.
 *
 * CON NUMEROS Y NO CON CARAS, y esa es la unica diferencia deliberada. Las caras son perfectas para
 * medir satisfaccion; para calificar el desempeno de una persona convierten un juicio profesional
 * en un emoticono, y quien lo lea dentro de un año merece "3 de 5" y no una carita.
 */
function Escala({
  escala,
  valor,
  soloLectura,
  onCambiar,
}: {
  escala: EscalaCompetencia;
  valor: number | null;
  soloLectura: boolean;
  onCambiar: (valor: number) => void;
}) {
  const info = ESCALAS[escala];
  if (info.tope === null) return null;

  if (escala === 'YES_NO') {
    return (
      <div className="mt-2">
        <EscalaSiNo
          valor={valor === null ? null : valor === 1}
          disabled={soloLectura}
          onPick={(cumple) => onCambiar(cumple ? 1 : 0)}
        />
      </div>
    );
  }

  return (
    <div className="mt-2">
      <EscalaCompartida
        max={info.tope}
        forma="numbers"
        valor={valor}
        disabled={soloLectura}
        onPick={onCambiar}
        extremos={['Muy por debajo', 'Sobresaliente']}
      />
    </div>
  );
}
