'use client';

import { CalendarDays, MapPin } from 'lucide-react';
import { useState } from 'react';
import { motivoDelError } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { selfEnroll, type JornadaParaElegir } from '@/lib/learner-api';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';

/**
 * CADA QUIEN ELIGE SU JORNADA (2026-12-14). Cuando la formacion se dicta en varias fechas y quien
 * la programa marco «que cada persona elija», el aprendiz no espera a que lo citen: ve las fechas
 * que le sirven —solo las que lo atienden y con cupo— y se apunta a una. Es lo que hacen Docebo y
 * Absorb, y resuelve al que «no puede ir ese dia por la operacion»: escoge otro.
 */
export function ElegirJornada({
  open,
  onOpenChange,
  titulo,
  jornadas,
  onElegida,
}: {
  open: boolean;
  onOpenChange: (abierta: boolean) => void;
  titulo: string;
  jornadas: JornadaParaElegir[];
  onElegida: (enrollmentId: string) => void;
}) {
  const { showToast } = useToast();
  const [eligiendo, setEligiendo] = useState<string | null>(null);

  const elegir = async (jornada: JornadaParaElegir) => {
    setEligiendo(jornada.offeringId);
    try {
      const r = await selfEnroll(jornada.offeringId);
      showToast({
        kind: 'success',
        title: 'Quedaste inscrito',
        description: jornada.fecha ? `Te esperamos el ${formatCalendarDate(jornada.fecha)}.` : undefined,
      });
      onElegida(r.enrollmentId);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo inscribir', description: motivoDelError(error) ?? undefined });
      setEligiendo(null);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      // Con UNA sola no hay nada que elegir: se confirma la fecha y se apunta (2026-12-20).
      title={jornadas.length === 1 ? 'Apúntate a la jornada' : 'Elige tu jornada'}
      description={jornadas.length === 1 ? `${titulo}. Revisa la fecha y el lugar, y apúntate.` : `${titulo}. Apúntate a la fecha que te sirva.`}
      icon={CalendarDays}
    >
      <ul className="space-y-2">
        {jornadas.map((jornada) => (
          <li
            key={jornada.offeringId}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3"
          >
            <div className="min-w-0">
              <p className="font-medium text-ink-900">
                {jornada.fecha ? formatCalendarDate(jornada.fecha) : 'Sin fecha'}
                {jornada.inicio ? ` · ${jornada.inicio}${jornada.fin ? ` a ${jornada.fin}` : ''}` : ''}
              </p>
              {jornada.nombre ? <p className="text-sm text-ink-700">{jornada.nombre}</p> : null}
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-500">
                {jornada.lugar ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={12} aria-hidden="true" />
                    {jornada.lugar}
                  </span>
                ) : null}
                {jornada.cuposLibres !== null ? (
                  <span>{jornada.cuposLibres === 1 ? 'Queda 1 cupo' : `Quedan ${jornada.cuposLibres} cupos`}</span>
                ) : null}
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => void elegir(jornada)}
              loading={eligiendo === jornada.offeringId}
              disabled={eligiendo !== null && eligiendo !== jornada.offeringId}
            >
              Apuntarme
            </Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
