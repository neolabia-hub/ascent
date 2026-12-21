'use client';

import { BellRing } from 'lucide-react';
import { useState } from 'react';
import { motivoDelError } from '@/lib/api';
import { avisarSinJornada } from '@/lib/learner-api';
import { useToast } from '@/components/ui/toast';

/**
 * «AVISAR QUE NO TENGO JORNADA» (Decision #203), como pieza aparte para Inicio (2026-12-20): ahi
 * no salia, y es lo unico que la persona puede hacer con una formacion que debe y no tiene donde
 * hacer. Le llega al responsable; el servidor no deja avisar mas de una vez cada tres dias.
 */
export function AvisarSinJornada({ activityId }: { activityId: string }) {
  const { showToast } = useToast();
  const [avisado, setAvisado] = useState<string | null>(null);
  const [avisando, setAvisando] = useState(false);

  if (avisado) return <p className="mt-2 rounded-xl bg-paper px-3 py-2 text-xs text-ink-700">{avisado}</p>;

  return (
    <button
      type="button"
      disabled={avisando}
      onClick={async () => {
        setAvisando(true);
        try {
          const r = await avisarSinJornada(activityId);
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
      }}
      className="focus-ring mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface text-sm font-semibold text-ink-900 transition-colors duration-150 hover:bg-paper disabled:opacity-60"
    >
      <BellRing className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      {avisando ? 'Avisando...' : 'Avisar que no tengo jornada'}
    </button>
  );
}
