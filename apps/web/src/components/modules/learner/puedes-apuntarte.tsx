'use client';

import { CalendarDays, MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { motivoDelError } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { listVoluntarias, selfEnroll, type JornadaVoluntaria } from '@/lib/learner-api';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

/**
 * «PUEDES APUNTARTE» (2026-12-20, Decision #211). Las jornadas VOLUNTARIAS del plan: nadie las debe,
 * asi que no van en pendientes —no vencen ni cuentan en contra—, pero tienen que verse en algun sitio
 * o nadie se apunta. Una franja aparte en Inicio, que solo aparece si hay alguna.
 */
export function PuedesApuntarte() {
  const { showToast } = useToast();
  const [jornadas, setJornadas] = useState<JornadaVoluntaria[]>([]);
  const [apuntando, setApuntando] = useState<string | null>(null);

  const cargar = () => {
    void listVoluntarias()
      .then(setJornadas)
      .catch(() => setJornadas([]));
  };
  useEffect(cargar, []);

  if (jornadas.length === 0) return null;

  const apuntarme = async (jornada: JornadaVoluntaria) => {
    setApuntando(jornada.offeringId);
    try {
      await selfEnroll(jornada.offeringId);
      showToast({
        kind: 'success',
        title: 'Quedaste apuntado',
        description: jornada.fecha ? `Te esperamos el ${formatCalendarDate(jornada.fecha)}.` : undefined,
      });
      cargar();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo apuntar', description: motivoDelError(error) ?? undefined });
    } finally {
      setApuntando(null);
    }
  };

  return (
    <section className="mt-9">
      <h2 className="flex items-baseline gap-2 font-display text-lg font-bold text-ink-900">
        Puedes apuntarte
        <span className="text-sm font-normal text-ink-500">Voluntarias: ve si te sirven</span>
      </h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {jornadas.map((j) => (
          <li key={j.offeringId} className="flex flex-col rounded-2xl border border-line bg-surface p-4 shadow-card">
            {j.tipo ? (
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: j.color ?? undefined }}>
                {j.tipo}
              </p>
            ) : null}
            <p className="mt-0.5 font-display text-base font-semibold leading-snug text-ink-900">{j.titulo}</p>
            {j.nombre ? <p className="text-sm text-ink-700">{j.nombre}</p> : null}
            <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-700">
              <CalendarDays size={14} aria-hidden="true" />
              {j.fecha ? formatCalendarDate(j.fecha) : 'Sin fecha'}
              {j.inicio ? ` · ${j.inicio}${j.fin ? ` a ${j.fin}` : ''}` : ''}
            </p>
            {j.lugar ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-500">
                <MapPin size={14} aria-hidden="true" />
                {j.lugar}
              </p>
            ) : null}
            {j.cuposLibres !== null ? (
              <p className="mt-0.5 text-xs text-ink-500">{j.cuposLibres === 1 ? 'Queda 1 cupo' : `Quedan ${j.cuposLibres} cupos`}</p>
            ) : null}
            <div className="mt-auto pt-3">
              <Button
                className="w-full"
                onClick={() => void apuntarme(j)}
                loading={apuntando === j.offeringId}
                disabled={apuntando !== null && apuntando !== j.offeringId}
              >
                Apuntarme
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
