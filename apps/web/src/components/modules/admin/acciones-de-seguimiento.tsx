'use client';

import { CalendarPlus, MoreVertical, Plus, RotateCcw, ShieldOff, Undo2, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { motivoDelError } from '@/lib/api';
import { readTypeConfig, type ActivityTypeConfig } from '@/lib/activity-type';
import { getActivity, type Modality } from '@/lib/catalog-api';
import {
  darIntentoExtra,
  enrollOffering,
  listOfferings,
  volverAExigir,
  waiveAssignment,
  type OfferingListItem,
} from '@/lib/delivery-api';
import type { FilaPersona } from '@/lib/reports-api';
import { EximirObligacion } from '@/components/modules/admin/eximir-obligacion';
import { NewOfferingDrawer } from '@/components/modules/delivery/new-offering-drawer';
import { useCan } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { Field } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { Popover } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';

/**
 * LO QUE SE HACE CON UNA PERSONA DESDE SEGUIMIENTO (2026-12-20, Decisiones #218 y #219).
 *
 * Seguimiento es donde se ve a quien le falta, y hasta hoy no dejaba hacer nada: habia que abrir la
 * ficha de cada persona. Aqui solo van las acciones que responden a lo que la fila dice —sin
 * empezar, esperando o atrasada: citarla a otra jornada; reprobo: otro intento; no se le va a
 * exigir: eximirla—. Convalidar un papel ajeno y el resto siguen en la ficha de la persona.
 * Cada accion pide lo mismo y deja la misma auditoria que en la ficha: reutiliza sus llamadas.
 */

/** Estados en los que la persona todavia la debe: los unicos en que eximir tiene sentido. */
const LA_DEBE = new Set(['SIN_EMPEZAR', 'EN_CURSO', 'ATRASADA', 'ESPERANDO', 'REPROBADA']);
/**
 * A quien se puede citar a otra jornada: todo el que la sigue debiendo (#220). Tambien en curso —se
 * cambia de jornada— y reprobada —en una presencial a veces hay que repetir la jornada, no solo el
 * examen—. La eximida no: primero se le vuelve a exigir; citarla sin deberla no le contaria nada.
 */
const SE_PUEDE_CITAR = new Set(['SIN_EMPEZAR', 'ATRASADA', 'ESPERANDO', 'EN_CURSO', 'REPROBADA']);

export function puedeEximirse(persona: FilaPersona) {
  return LA_DEBE.has(persona.estado);
}

export function puedeCitarse(persona: FilaPersona) {
  return SE_PUEDE_CITAR.has(persona.estado);
}

export function AccionesDePersona({
  persona,
  activityId,
  activityName,
  onHecho,
}: {
  persona: FilaPersona;
  activityId: string;
  activityName: string;
  onHecho: () => void;
}) {
  const can = useCan();
  const { showToast } = useToast();
  const [eximir, setEximir] = useState(false);
  const [intento, setIntento] = useState(false);
  const [citar, setCitar] = useState(false);

  const puedeEximir = can('assignments:manage') && puedeEximirse(persona);
  const puedeIntento = can('enrollments:unblock') && persona.estado === 'REPROBADA' && !!persona.enrollmentId;
  const puedeCitar = can('offerings:manage') && puedeCitarse(persona);
  const puedeVolverAExigir = can('assignments:manage') && persona.estado === 'EXIMIDA';
  const [volver, setVolver] = useState(false);

  return (
    <>
      <Popover
        etiqueta={`Acciones sobre ${persona.fullName}`}
        ancho="w-72"
        className="p-1.5"
        botonClassName="focus-ring flex h-9 w-9 items-center justify-center rounded-[10px] text-ink-500 transition-colors duration-150 hover:bg-paper hover:text-ink-900"
        boton={() => <MoreVertical size={17} strokeWidth={1.75} aria-hidden="true" />}
      >
        {(cerrar) => (
          <div role="menu" className="flex flex-col">
            {puedeCitar ? (
              <Accion
                icono={CalendarPlus}
                texto="Citar a otra jornada"
                detalle="Una abierta de esta formación, o crear una nueva"
                onClick={() => {
                  cerrar();
                  setCitar(true);
                }}
              />
            ) : null}
            {puedeIntento ? (
              <Accion
                icono={RotateCcw}
                texto="Dar un intento más"
                detalle="Solo a esta persona, con motivo"
                onClick={() => {
                  cerrar();
                  setIntento(true);
                }}
              />
            ) : null}
            {puedeEximir ? (
              <Accion
                icono={ShieldOff}
                texto="Eximir"
                detalle="Ya no la deberá. Con motivo, queda escrito"
                onClick={() => {
                  cerrar();
                  setEximir(true);
                }}
              />
            ) : null}
            {puedeVolverAExigir ? (
              <Accion
                icono={Undo2}
                texto="Volver a exigir"
                detalle="Deshace la exención: vuelve a deberla y se le puede citar"
                onClick={() => {
                  cerrar();
                  setVolver(true);
                }}
              />
            ) : null}
            <Link
              href={`/usuarios/${persona.userId}`}
              role="menuitem"
              className="focus-ring flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 hover:bg-paper"
            >
              <UserRound size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-500" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink-900">Ver su ficha</span>
                <span className="block text-xs text-ink-500">Todo lo suyo; también convalidar un papel</span>
              </span>
            </Link>
          </div>
        )}
      </Popover>

      <EximirObligacion
        open={eximir}
        onOpenChange={setEximir}
        personName={persona.fullName}
        activityName={activityName}
        onConfirm={async (motivo) => {
          await waiveAssignment(persona.assignmentId, motivo);
          showToast({ kind: 'success', title: 'Eximida', description: persona.fullName });
          setEximir(false);
          onHecho();
        }}
      />

      <IntentoExtra
        open={intento}
        onOpenChange={setIntento}
        persona={persona}
        activityName={activityName}
        onHecho={() => {
          setIntento(false);
          onHecho();
        }}
      />

      <ConMotivo
        open={volver}
        onOpenChange={setVolver}
        titulo="Volver a exigir"
        icono={Undo2}
        texto={
          <>
            <strong className="font-medium text-ink-900">{persona.fullName}</strong> vuelve a deber «{activityName}». Si su plazo ya
            pasó, tendrá 30 días desde hoy. Después puedes citarla a una jornada.
          </>
        }
        boton="Volver a exigir"
        onConfirmar={async (motivo) => {
          await volverAExigir(persona.assignmentId, motivo);
          showToast({ kind: 'success', title: 'Se le vuelve a exigir', description: persona.fullName });
          setVolver(false);
          onHecho();
        }}
      />

      <CitarAJornada
        open={citar}
        onOpenChange={setCitar}
        personas={[{ userId: persona.userId, fullName: persona.fullName }]}
        activityId={activityId}
        onHecho={() => {
          setCitar(false);
          onHecho();
        }}
      />
    </>
  );
}

/** Una decisión de una sola pregunta que queda en la auditoría: qué pasa, y el motivo. */
function ConMotivo({
  open,
  onOpenChange,
  titulo,
  icono,
  texto,
  boton,
  onConfirmar,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titulo: string;
  icono: typeof ShieldOff;
  texto: React.ReactNode;
  boton: string;
  onConfirmar: (motivo: string) => Promise<void>;
}) {
  const { showToast } = useToast();
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (open) setMotivo('');
  }, [open]);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={titulo} icon={icono}>
      <div className="space-y-4 text-sm text-ink-700">
        <p>{texto}</p>
        <Field htmlFor="con-motivo" label="Motivo" required hint="Mínimo 10 caracteres. Queda registrado.">
          <Textarea id="con-motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            loading={guardando}
            disabled={motivo.trim().length < 10}
            onClick={async () => {
              setGuardando(true);
              try {
                await onConfirmar(motivo.trim());
              } catch (error) {
                showToast({ kind: 'danger', title: `No se pudo: ${titulo.toLowerCase()}`, description: motivoDelError(error) });
              } finally {
                setGuardando(false);
              }
            }}
          >
            {boton}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Accion({ icono: Icono, texto, detalle, onClick }: { icono: typeof ShieldOff; texto: string; detalle: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="focus-ring flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 hover:bg-paper"
    >
      <Icono size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-500" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink-900">{texto}</span>
        <span className="block text-xs text-ink-500">{detalle}</span>
      </span>
    </button>
  );
}

function IntentoExtra({
  open,
  onOpenChange,
  persona,
  activityName,
  onHecho,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  persona: FilaPersona;
  activityName: string;
  onHecho: () => void;
}) {
  const { showToast } = useToast();
  const [motivo, setMotivo] = useState('');
  const [dando, setDando] = useState(false);
  useEffect(() => {
    if (open) setMotivo('');
  }, [open]);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Dar un intento más" icon={RotateCcw}>
      <div className="space-y-4 text-sm text-ink-700">
        <p>
          Se le suma <strong className="font-medium text-ink-900">un intento solo a {persona.fullName}</strong> en «{activityName}». Su
          formación se desbloquea y puede volver a presentar.
        </p>
        <Field htmlFor="intento-motivo" label="Motivo" required hint="Mínimo 10 caracteres. Queda registrado.">
          <Textarea id="intento-motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={dando}>
            Cancelar
          </Button>
          <Button
            loading={dando}
            disabled={motivo.trim().length < 10}
            onClick={async () => {
              if (!persona.enrollmentId) return;
              setDando(true);
              try {
                await darIntentoExtra(persona.enrollmentId, motivo.trim());
                showToast({ kind: 'success', title: 'Intento dado', description: persona.fullName });
                onHecho();
              } catch (error) {
                showToast({ kind: 'danger', title: 'No se pudo dar el intento', description: motivoDelError(error) });
              } finally {
                setDando(false);
              }
            }}
          >
            Dar el intento
          </Button>
        </div>
      </div>
    </Modal>
  );
}



/**
 * CITAR A OTRA JORNADA, a una persona o a varias marcadas (2026-12-20, #219; 2026-12-21, #221). Es
 * lo que el administrador llama «reprogramar a esta gente»: a quien no pudo ir, se le vencio, le
 * cancelaron la jornada, va en curso y cambia de fecha, o reprobo y repite.
 *
 * Se elige una jornada abierta o se crea una nueva con EL MISMO formulario de siempre (el cajon de
 * Convocatorias), con la formacion ya puesta y citando solo a estas personas al publicar. Hubo un
 * formulario corto aqui dentro y se quito el mismo dia: era una segunda forma de crear una jornada,
 * se saltaba quien la dicta y como se da por cumplida, y heredaba en silencio lo de la ultima.
 */
export function CitarAJornada({
  open,
  onOpenChange,
  personas,
  activityId,
  onHecho,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personas: Array<{ userId: string; fullName: string }>;
  activityId: string;
  onHecho: () => void;
}) {
  const { showToast } = useToast();
  const [jornadas, setJornadas] = useState<OfferingListItem[] | null>(null);
  const [formacion, setFormacion] = useState<{ id: string; label: string; config?: ActivityTypeConfig; modality?: Modality } | null>(null);
  const [elegida, setElegida] = useState('');
  const [citando, setCitando] = useState(false);
  const [creando, setCreando] = useState(false);

  // Se carga AL ABRIR. Antes se colgaba de `onOpenChange`, que solo salta al cerrar desde dentro:
  // abierta desde el menu, se quedaba en «Buscando jornadas...» para siempre.
  useEffect(() => {
    if (!open) return;
    let cancelado = false;
    setJornadas(null);
    setElegida('');
    const hoy = new Date().toISOString().slice(0, 10);
    void Promise.all([listOfferings({ activityId, pageSize: 100 }), getActivity(activityId)])
      .then(([pagina, ficha]) => {
        if (cancelado) return;
        const abiertas = pagina.items.filter(
          (o) =>
            o.kind !== 'PERMANENT' &&
            (o.status === 'PUBLISHED' || o.status === 'IN_PROGRESS') &&
            (!o.scheduledDate || o.scheduledDate.slice(0, 10) >= hoy),
        );
        setJornadas(abiertas);
        setElegida('');
        const version = ficha.versions.find((v) => v.id === ficha.currentVersionId);
        setFormacion(
          ficha.currentVersionId
            ? {
                id: ficha.currentVersionId,
                label: `${ficha.name}${version ? ` (v${version.versionNumber})` : ''}`,
                config: readTypeConfig(ficha.activityType.config),
                modality: ficha.modality,
              }
            : null,
        );
      })
      .catch(() => {
        if (!cancelado) {
          setJornadas([]);

        }
      });
    return () => {
      cancelado = true;
    };
  }, [open, activityId]);

  const quienes = personas.length === 1 ? (personas[0]?.fullName ?? '1 persona') : `${personas.length} personas`;

  // Al formulario completo: esta ventana se cierra y el cajon se abre con todo a la vista.
  const crearNueva = () => {
    onOpenChange(false);
    setCreando(true);
  };

  const citar = async () => {
    setCitando(true);
    try {
      const r = await enrollOffering(elegida, { userIds: personas.map((p) => p.userId) });
      showToast(
        r.enrolled > 0
          ? {
              kind: r.sinCupo > 0 ? 'warning' : 'success',
              title: r.enrolled === 1 ? '1 persona citada' : `${r.enrolled} personas citadas`,
              description: r.sinCupo > 0 ? `${r.sinCupo} sin cupo: programa otra jornada` : undefined,
            }
          : { kind: 'info', title: 'Ya estaban citadas en esa jornada' },
      );
      onHecho();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo citar', description: motivoDelError(error) });
    } finally {
      setCitando(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        title="Citar a otra jornada"
        icon={CalendarPlus}
        size="lg"
        actions={
          // Crear una nueva es una salida, no una opcion de la lista: va arriba, siempre a mano (#221).
          formacion && jornadas && jornadas.length > 0 ? (
            <Button variant="outline" size="sm" onClick={crearNueva}>
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Crear una nueva
            </Button>
          ) : null
        }
      >
        <div className="space-y-4 text-sm text-ink-700">
          <p>
            A <strong className="font-medium text-ink-900">{quienes}</strong>. Si ya estaban citadas en otra jornada, pasan a esta.
          </p>
          {/* Mover a quien ya empezo retira su inscripcion anterior: se dice antes, no despues (#220). */}
          <p className="rounded-lg bg-paper px-3 py-2 text-xs text-ink-500">
            Quien ya había empezado en otra convocatoria vuelve a empezar en esta; lo que hizo allí queda registrado. Quien reprobó
            presenta de nuevo en esta jornada.
          </p>
          {jornadas === null ? (
            <p className="text-ink-500">Buscando jornadas abiertas...</p>
          ) : jornadas.length === 0 ? (
            /* Sin ninguna abierta no hay nada que elegir: el boton va directo al formulario. */
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-8 text-center">
              <p className="font-medium text-ink-900">No hay jornadas abiertas de esta formación</p>
              {formacion ? (
                <>
                  <p className="text-xs text-ink-500">Crea una; al publicarla se cita solo a estas personas.</p>
                  <Button onClick={crearNueva}>
                    <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    Crear una jornada nueva
                  </Button>
                </>
              ) : (
                <p className="text-xs text-ink-500">La formación no tiene una versión publicada: publícala primero.</p>
              )}
            </div>
          ) : (
            <div role="radiogroup" aria-label="Jornada" className="grid gap-1.5 sm:grid-cols-2">
              {jornadas.map((o) => (
                <Opcion key={o.id} elegida={elegida === o.id} onElegir={() => setElegida(o.id)}>
                  <span className="block font-medium text-ink-900">{o.name ?? o.code}</span>
                  <span className="block text-xs text-ink-500">
                    {[
                      o.scheduledDate
                        ? new Date(`${o.scheduledDate.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })
                        : null,
                      o.startTime && o.endTime ? `${o.startTime} a ${o.endTime}` : null,
                      o.location,
                      `${o._count.enrollments} citadas`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Opcion>
              ))}
            </div>
          )}
          {jornadas && jornadas.length > 0 ? (
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={citando}>
                Cancelar
              </Button>
              <Button loading={citando} disabled={!elegida} onClick={() => void citar()}>
                Citar
              </Button>
            </div>
          ) : null}
        </div>
      </Modal>

      {formacion ? (
        <NewOfferingDrawer
          open={creando}
          onOpenChange={setCreando}
          lockedVersion={formacion}
          autoPlan
          citarSolo={{ userIds: personas.map((p) => p.userId), texto: quienes === '1 persona' ? 'esta persona' : quienes }}
          onCreated={() => onHecho()}
        />
      ) : null}
    </>
  );
}

function Opcion({
  elegida,
  onElegir,
  disabled = false,
  children,
}: {
  elegida: boolean;
  onElegir: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        elegida ? 'border-primary bg-[var(--brand-primary-soft)]' : 'border-line hover:bg-paper',
      )}
    >
      <input type="radio" name="jornada" className="mt-1" checked={elegida} onChange={onElegir} disabled={disabled} />
      <span>{children}</span>
    </label>
  );
}

/** Por qué una persona marcada no entra en una acción, dicho como lo que hay que hacer con ella. */
const POR_QUE_NO: Record<string, { citar: string; eximir: string }> = {
  TERMINADA: { citar: 'ya la hizo', eximir: 'ya la hizo' },
  EN_CURSO: { citar: '', eximir: '' },
  REPROBADA: { citar: '', eximir: '' },
  EXIMIDA: { citar: 'vuelve a exigírsela primero desde su menú', eximir: 'ya está eximida' },
  NO_REALIZADA: { citar: 'su periodo ya cerró', eximir: 'su periodo ya cerró' },
  SIN_EMPEZAR: { citar: '', eximir: '' },
  ATRASADA: { citar: '', eximir: '' },
  ESPERANDO: { citar: '', eximir: '' },
};
const NOMBRE_DEL_ESTADO: Record<string, [string, string]> = {
  TERMINADA: ['terminada', 'terminadas'],
  EN_CURSO: ['en curso', 'en curso'],
  REPROBADA: ['reprobada', 'reprobadas'],
  EXIMIDA: ['eximida', 'eximidas'],
  NO_REALIZADA: ['no realizada', 'no realizadas'],
};

/**
 * «Fuera: 1 en curso (ya la está haciendo) y 2 terminadas (ya la hizo)». Para que al marcar a varias
 * se sepa a quién NO le llega la acción y por qué, sin tener que adivinarlo por el número.
 */
export function quienesQuedanFuera(marcadas: FilaPersona[], accion: 'citar' | 'eximir'): string | null {
  const cuenta = new Map<string, number>();
  for (const p of marcadas) {
    const entra = accion === 'citar' ? puedeCitarse(p) : puedeEximirse(p);
    if (!entra) cuenta.set(p.estado, (cuenta.get(p.estado) ?? 0) + 1);
  }
  if (cuenta.size === 0) return null;
  const partes = [...cuenta.entries()].map(([estado, n]) => {
    const [uno, varios] = NOMBRE_DEL_ESTADO[estado] ?? [estado.toLowerCase(), estado.toLowerCase()];
    const razon = POR_QUE_NO[estado]?.[accion];
    return `${n} ${n === 1 ? uno : varios}${razon ? ` (${razon})` : ''}`;
  });
  return partes.length === 1 ? (partes[0] ?? null) : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1] ?? ''}`;
}
