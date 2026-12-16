'use client';

import { CalendarRange, CheckCircle2, Clock, Lock, Pencil } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { motivoDelError } from '@/lib/api';
import {
  createOffering,
  getOffering,
  listActivityRequirements,
  publishOffering,
  reprogramOffering,
  updateOffering,
  type OfferingListItem,
} from '@/lib/delivery-api';
import type { Modality } from '@/lib/catalog-api';
import { cuerpoDeConvocatoria, convocatoriaExistente } from '@/components/modules/delivery/offering-form';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { formatCalendarDate } from '@/lib/format';
import { QuienesEnVentana } from './quienes-en-ventana';

/**
 * LA DISPONIBILIDAD DE UNA FORMACION «SIN SESION» (2026-12-14, pedido del cliente).
 *
 * En los tipos que se convocan «Disponible: sin sesion» (lo decide cada empresa en Tipos de
 * formacion) la convocatoria la crea la plataforma al publicar el contenido: es la puerta por la
 * que la gente entra. El administrador no programa nada; lo unico que puede querer es:
 *
 *   - un PERIODO (campaña de octubre): se define antes o despues de publicar, aqui mismo. Antes,
 *     queda una convocatoria en borrador con su periodo y al publicar el contenido se abre esa.
 *   - REABRIRLA si alguien la cerro: sin ella, nadie puede hacer la formacion.
 *
 * Una sola puerta por formacion: aqui no se crean dos.
 */
export function TarjetaDisponibilidad({
  activityId,
  exigeSola,
  rows,
  sinPublicar,
  versionId,
  modality,
  onCambio,
}: {
  activityId: string;
  /** El tipo se exige solo al publicar: «Quiénes» se llena solo y no hay que avisar que esta vacio. */
  exigeSola: boolean;
  rows: OfferingListItem[];
  sinPublicar: boolean;
  versionId: string;
  modality: Modality;
  onCambio: () => Promise<void> | void;
}) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [editando, setEditando] = useState(false);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  /*
    NADIE LA DEBE (2026-12-16, #204). Una pildora o una especifica sin «Quiénes» se abre al publicar
    y no la ve nadie: la convocatoria existe y no sirve. Se dice aqui y se resuelve aqui mismo.
  */
  const [reglas, setReglas] = useState<number | null>(null);
  const [quienesAbierto, setQuienesAbierto] = useState(false);
  const contarReglas = useCallback(() => {
    if (exigeSola) return;
    void listActivityRequirements(activityId)
      .then((filas) => setReglas(filas.length))
      .catch(() => setReglas(null));
  }, [activityId, exigeSola]);
  useEffect(() => contarReglas(), [contarReglas]);

  const vivas = rows.filter((row) => row.kind === 'PERMANENT' && ['DRAFT', 'PUBLISHED', 'IN_PROGRESS'].includes(row.status));
  const puerta = vivas.find((row) => row.status !== 'DRAFT') ?? vivas[0] ?? null;
  const abierta = puerta !== null && puerta.status !== 'DRAFT';
  const dia = (iso: string | null) => (iso ? formatCalendarDate(iso) : '');
  const periodo = (fila: OfferingListItem | null) => {
    const d = fila?.windowStart ? dia(fila.windowStart) : '';
    const h = fila?.windowEnd ? dia(fila.windowEnd) : '';
    if (d && h) return `del ${d} al ${h}`;
    if (d) return `desde el ${d}`;
    if (h) return `hasta el ${h}`;
    return 'siempre';
  };

  const abrirEditor = () => {
    setDesde(puerta?.windowStart?.slice(0, 10) ?? '');
    setHasta(puerta?.windowEnd?.slice(0, 10) ?? '');
    setEditando(true);
  };

  const guardar = async () => {
    setBusy(true);
    try {
      const ventana = { windowStart: desde || null, windowEnd: hasta || null };
      if (!puerta) {
        // Todavia no hay puerta: se crea UNA con su periodo; si el contenido ya esta publicado, se abre.
        const creada = await createOffering({
          activityVersionId: versionId,
          kind: 'PERMANENT',
          modality,
          executedBy: 'PROPIOS',
          ...ventana,
        });
        if (!sinPublicar) await publishOffering(creada.id, {});
      } else if (puerta.status === 'DRAFT') {
        const detalle = await getOffering(puerta.id);
        await updateOffering(puerta.id, cuerpoDeConvocatoria({ ...convocatoriaExistente(detalle), windowStart: desde, windowEnd: hasta }));
      } else {
        await reprogramOffering(puerta.id, { ...ventana, reason: 'Cambio del periodo de disponibilidad' });
      }
      setEditando(false);
      await onCambio();
      showToast({ kind: 'success', title: 'Periodo guardado', description: `Disponible ${desde || hasta ? `${desde ? `desde el ${dia(desde)}` : ''}${hasta ? ` hasta el ${dia(hasta)}` : ''}` : 'siempre'}.` });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo guardar el periodo', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const reabrir = async () => {
    setBusy(true);
    try {
      if (puerta && puerta.status === 'DRAFT') {
        await publishOffering(puerta.id, {});
      } else {
        const creada = await createOffering({ activityVersionId: versionId, kind: 'PERMANENT', modality, executedBy: 'PROPIOS' });
        await publishOffering(creada.id, {});
      }
      await onCambio();
      showToast({ kind: 'success', title: 'Ya está disponible', description: 'Quien la tenga exigida puede empezarla cuando quiera.' });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo dejar disponible', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  // El estado, en una frase.
  const estado = sinPublicar
    ? {
        icono: Clock,
        titulo: 'Se abrirá sola al publicar el contenido',
        texto: puerta
          ? `Quedará disponible ${periodo(puerta)}. No hay que programar nada.`
          : 'No hay que programar nada. Si quieres que solo esté abierta un periodo (una campaña), defínelo ahora.',
      }
    : abierta
      ? {
          icono: CheckCircle2,
          titulo: `Abierta: disponible ${periodo(puerta)}`,
          texto: 'La convocatoria se creó sola. Cada persona que la debe la hace en la plataforma cuando pueda, antes de su vencimiento.',
        }
      : {
          icono: Lock,
          titulo: 'Cerrada: nadie puede hacerla',
          texto: puerta
            ? 'La convocatoria quedó en borrador. Ábrela para que la gente pueda empezar.'
            : 'No hay convocatoria abierta. Déjala disponible para que la gente pueda empezar.',
        };

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
          <estado.icono size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">Disponibilidad · sin sesión</p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-ink-900">{estado.titulo}</h3>
          <p className="mt-1 text-sm text-ink-700">{estado.texto}</p>
          {puerta ? <p className="mt-1 text-xs text-ink-500">Convocatoria {puerta.code}</p> : null}
          {reglas === 0 ? (
            <p className="mt-2 text-sm text-ink-700">
              Nadie la debe todavía: así no le aparece a nadie.{' '}
              <button
                type="button"
                onClick={() => setQuienesAbierto(true)}
                className="focus-ring rounded font-medium text-[var(--brand-primary)] hover:underline"
              >
                Decir a quién va
              </button>
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!sinPublicar && !abierta ? (
            <Button onClick={() => void reabrir()} loading={busy}>
              Dejarla disponible
            </Button>
          ) : null}
          <Button variant="outline" onClick={abrirEditor} disabled={busy}>
            {puerta?.windowStart || puerta?.windowEnd ? <Pencil size={15} aria-hidden="true" /> : <CalendarRange size={15} aria-hidden="true" />}
            {puerta?.windowStart || puerta?.windowEnd ? 'Cambiar periodo' : 'Definir periodo'}
          </Button>
        </div>
      </div>

      <QuienesEnVentana
        activityId={activityId}
        open={quienesAbierto}
        onOpenChange={(abierto) => {
          setQuienesAbierto(abierto);
          if (!abierto) contarReglas();
        }}
      />
      <Modal
        open={editando}
        onOpenChange={setEditando}
        title="Periodo de disponibilidad"
        description="Casi nunca hace falta: sin periodo queda abierta siempre, y lo que vence a cada persona es su plazo. Úsalo para campañas («octubre, mes de la seguridad vial»)."
        icon={CalendarRange}
        footer={
          <div className="flex items-center justify-end gap-2">
            {desde && hasta && desde > hasta ? <span className="mr-auto text-xs text-danger">El cierre debe ser después del inicio.</span> : null}
            <Button variant="ghost" onClick={() => setEditando(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void guardar()} loading={busy} disabled={Boolean(desde && hasta && desde > hasta)}>
              Guardar
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field htmlFor="d-desde" label="Disponible desde" hint="Vacío: desde que se publica.">
            <Input id="d-desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </Field>
          <Field htmlFor="d-hasta" label="Disponible hasta" hint="Vacío: sin cierre.">
            <Input id="d-hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </Field>
          {desde || hasta ? (
            <button
              type="button"
              className="focus-ring col-span-2 justify-self-start rounded text-xs font-medium text-ink-500 hover:text-ink-900 hover:underline"
              onClick={() => {
                setDesde('');
                setHasta('');
              }}
            >
              Quitar el periodo: abierta siempre
            </button>
          ) : null}
        </div>
      </Modal>
    </section>
  );
}
