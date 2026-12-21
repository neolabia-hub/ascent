'use client';

import { BellRing, Clock, Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { describeDueDate } from '@/lib/format';
import { avisarSinJornada, selfEnroll, type PendingItem } from '@/lib/learner-api';
import { motivoDelError } from '@/lib/api';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/toast';
import { ActivityCover } from '../activity-cover';
import { ElegirJornada } from './elegir-jornada';

/**
 * Tarjeta de formacion del catalogo: portada, titulo, cuanto cuesta y cuando vence.
 *
 * Toda la tarjeta es el area de pulsacion, no un boton dentro de ella. En un telefono, apuntar a
 * un boton de 40px con guantes falla; apuntar a una tarjeta de 300px no.
 *
 * Se mantiene la regla de la version anterior: si no hay forma de empezarla, la tarjeta lo DICE
 * en vez de dejar que alguien la pulse y choque contra un error.
 */
export function ActivityCard({ item, index = 0 }: { item: PendingItem; index?: number }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [starting, setStarting] = useState(false);
  const [eligiendo, setEligiendo] = useState(false);
  /** Lo que dice el boton de avisar despues de pulsarlo: no se vuelve a ofrecer. */
  const [avisado, setAvisado] = useState<string | null>(null);
  const [avisando, setAvisando] = useState(false);
  /*
    «AVISAR QUE NO TENGO JORNADA» (2026-12-16, Decision #203). Quien la debe y no tiene por donde
    entrar solo podia esperar. Ahora avisa: le llega al responsable de la formacion y lo lleva a
    sus convocatorias. El servidor comprueba que de verdad no tiene jornada y no deja avisar mas de
    una vez cada tres dias.
  */
  const avisar = async () => {
    setAvisando(true);
    try {
      const r = await avisarSinJornada(item.activityId);
      setAvisado(
        r.yaAvisadoEl
          ? `Ya avisaste el ${new Date(r.yaAvisadoEl).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}.`
          : 'Listo: le avisamos al responsable.',
      );
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo avisar', description: motivoDelError(error) });
    } finally {
      setAvisando(false);
    }
  };

  const canEnter = item.enrollmentId !== null;
  const canSelfStart = !canEnter && item.selfServiceOfferingId !== null;
  const jornadas = canEnter ? [] : (item.jornadasParaElegir ?? []);
  const canChoose = !canEnter && !canSelfStart && jornadas.length > 0;
  const blocked = !canEnter && !canSelfStart && !canChoose;
  /*
    EN LINEA O EN UNA JORNADA (2026-12-17, #205). Con la sin sesion abierta y ademas jornadas con
    inscripcion abierta que la atienden, se ofrecen las DOS: antes la sin sesion mandaba y los turnos
    quedaban invisibles —nadie se podia apuntar y nadie sabia por que—.
  */
  const tambienJornada = canSelfStart && !item.started && jornadas.length > 0;

  const open = async () => {
    if (blocked || starting) return;
    if (canEnter) {
      router.push(`/aprender/${item.enrollmentId}`);
      return;
    }
    if (canChoose) {
      setEligiendo(true);
      return;
    }
    if (!item.selfServiceOfferingId) return;
    setStarting(true);
    try {
      const result = await selfEnroll(item.selfServiceOfferingId);
      router.push(`/aprender/${result.enrollmentId}`);
    } catch (error) {
      showToast({
        kind: 'danger',
        title:
          error instanceof ApiError && error.code === 'OFFERING_WINDOW_CLOSED'
            ? 'Esta formación no esta disponible hoy.'
            : 'No se pudo empezar la formación.',
      });
      setStarting(false);
    }
  };

  return (
    <article
      // La aparicion escalonada da sensacion de que la lista "llega", no de que parpadea.
      style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
      className="animate-card-in"
    >
      <div
        className={cn(
          'overflow-hidden rounded-xl border border-line bg-surface transition-shadow duration-150 ease-pulse',
          blocked ? '' : 'hover:shadow-card-hover',
        )}
      >
      <button
        type="button"
        disabled={blocked}
        onClick={() => void open()}
        aria-busy={starting}
        className={cn('focus-ring group block w-full text-left', blocked && 'cursor-not-allowed opacity-70')}
      >
        <div className="relative">
          <ActivityCover seed={item.activityId} colorHex={item.type?.colorHex} label={item.type?.name} />
          {item.started ? (
            <span className="absolute bottom-0 left-0 right-0 h-1 bg-black/20">
              <span className="block h-full w-1/3" style={{ backgroundColor: 'var(--brand-accent)' }} />
            </span>
          ) : null}
        </div>

        <div className="p-4">
          <h3 className="line-clamp-2 font-display text-base font-semibold leading-snug text-ink-900">{item.title}</h3>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-500">
            {item.estimatedMinutes ? (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                {item.estimatedMinutes} min
              </span>
            ) : null}
            <span className={cn(item.overdue && 'font-medium text-danger')}>{describeDueDate(item.dueAt)}</span>
          </div>

          {blocked ? (
            <p className="mt-3 inline-flex items-start gap-1.5 text-xs text-ink-500">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {/* Si su jornada ya paso, lo que paso y que la sigue debiendo; si no, que no esta abierta. */}
              {item.aviso ? `${item.stateLabel}. ${item.aviso}` : 'Todavia no esta abierta'}
            </p>
          ) : tambienJornada ? null : (
            <p className="mt-3 text-sm font-medium" style={{ color: 'var(--brand-primary)' }}>
              {starting ? 'Abriendo...' : item.started ? 'Continuar' : canChoose ? (jornadas.length === 1 ? 'Apuntarme' : 'Elegir jornada') : 'Empezar'}
            </p>
          )}
        </div>
      </button>
      {/*
        DOS CAMINOS, DOS BOTONES (2026-12-17): en linea o en una jornada. Antes era un enlace de texto
        debajo de la tarjeta y no se leia como opcion.
      */}
      {tambienJornada ? (
        <div className="grid grid-cols-2 gap-2 px-4 pb-4">
          <button
            type="button"
            onClick={() => void open()}
            disabled={starting}
            className="focus-ring inline-flex h-10 items-center justify-center rounded-xl text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            {starting ? 'Abriendo...' : 'En línea'}
          </button>
          <button
            type="button"
            onClick={() => setEligiendo(true)}
            className="focus-ring inline-flex h-10 items-center justify-center rounded-xl border border-line-strong bg-surface text-sm font-semibold text-ink-900 transition-colors duration-150 hover:bg-paper"
          >
            En jornada
          </button>
        </div>
      ) : null}
      {/*
        «AVISAR QUE NO TENGO JORNADA», DENTRO DE LA TARJETA (2026-12-20, pedido del cliente). Estaba
        debajo, fuera del borde, y se leia como de otra formacion. Es un boton de verdad: es lo unico
        que la persona puede hacer con una formacion que debe y no tiene donde hacer.
      */}
      {blocked ? (
        <div className="px-4 pb-4">
          {avisado ? (
            <p className="rounded-xl bg-paper px-3 py-2 text-xs text-ink-700">{avisado}</p>
          ) : (
            <button
              type="button"
              onClick={() => void avisar()}
              disabled={avisando}
              className="focus-ring inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface text-sm font-semibold text-ink-900 transition-colors duration-150 hover:bg-paper disabled:opacity-60"
            >
              <BellRing className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {avisando ? 'Avisando...' : 'Avisar que no tengo jornada'}
            </button>
          )}
        </div>
      ) : null}
      </div>
      {canChoose || tambienJornada ? (
        <ElegirJornada
          open={eligiendo}
          onOpenChange={setEligiendo}
          titulo={item.title}
          jornadas={jornadas}
          onElegida={(enrollmentId) => router.push(`/aprender/${enrollmentId}`)}
        />
      ) : null}
    </article>
  );
}
