'use client';

import { useEffect, useState } from 'react';
import { Check, Plus, UserCheck, X } from 'lucide-react';
import {
  decidirNominacion,
  misNominaciones,
  nominacionesPorAprobar,
  nominar,
  personasParaNominar,
  quitarNominacion,
  type MisNominaciones,
  type NominacionPorAprobar,
} from '@/lib/performance-api';
import { motivoDelError } from '@/lib/api';
import { Ayuda } from '@/components/ui/ayuda';
import { Button } from '@/components/ui/button';
import { PersonPicker, type PersonOption } from '@/components/ui/person-picker';
import { useToast } from '@/components/ui/toast';

/**
 * CLIENTES INTERNOS POR NOMINACION (360°, 2026-10-20).
 *
 * El sistema no sabe a quien atiende cada persona. Como en las herramientas de 360°, LA PERSONA
 * PROPONE a quienes atiende —entre el minimo y el maximo que puso la campaña— y SU JEFE APRUEBA.
 * Hasta que el jefe aprueba, a nadie se le pide nada.
 *
 *   - ProponerClientesDe: va DENTRO de «Tu evaluación», en la fila de clientes internos (2026-10-21):
 *     es sobre la evaluacion propia, y como bloque suelto se confundia con lo de aprobar.
 *   - AprobarClientes: para el jefe, con lo que propuso su gente. Es una tarea por otros, y va junto
 *     a «Lo que te toca calificar».
 */
export function ProponerClientesDe({
  campana,
  personas,
  onCambio,
}: {
  campana: MisNominaciones;
  personas: PersonOption[];
  onCambio: (filas: MisNominaciones[]) => void;
}) {
  const { showToast } = useToast();
  const [elegida, setElegida] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const { ciclo, propuestas } = campana;
  const lleno = propuestas.length >= ciclo.clientMax;
  const yaPropuestas = new Set(propuestas.map((fila) => fila.evaluatorUserId));

  const proponer = async () => {
    if (!elegida) return;
    setGuardando(true);
    try {
      onCambio(await nominar(ciclo.id, [elegida]));
      setElegida(null);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo proponer', description: motivoDelError(error) });
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async (id: string) => {
    try {
      await quitarNominacion(id);
      onCambio(await misNominaciones());
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo quitar', description: motivoDelError(error) });
    }
  };

  return (
    <div className="mt-2 space-y-2">
      {propuestas.length > 0 ? (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {propuestas.map((fila) => (
            <li key={fila.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{fila.nombre ?? 'Sin nombre'}</span>
              {fila.aprobada ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--ok)' }}>
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                  aprobado
                </span>
              ) : (
                <>
                  <span className="text-xs text-ink-500">espera a tu jefe</span>
                  <button
                    type="button"
                    onClick={() => void quitar(fila.id)}
                    aria-label={`Quitar a ${fila.nombre ?? 'esta persona'}`}
                    title="Quitar"
                    className="focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-ink-500 hover:bg-danger-soft hover:text-danger"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {lleno ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[220px] flex-1">
            <PersonPicker
              people={personas.filter((persona) => !yaPropuestas.has(persona.id))}
              value={elegida}
              onChange={setElegida}
              placeholder="Busca a quién atiendes"
            />
          </div>
          <Button size="sm" disabled={!elegida} loading={guardando} onClick={() => void proponer()}>
            <Plus size={16} />
            Proponer
          </Button>
        </div>
      )}
    </div>
  );
}

/** Las personas que se pueden proponer, una vez para todas las campañas. */
export function usePersonasParaNominar(hayQueProponer: boolean): PersonOption[] {
  const [personas, setPersonas] = useState<PersonOption[]>([]);
  useEffect(() => {
    if (!hayQueProponer) return;
    void personasParaNominar()
      .then(setPersonas)
      .catch(() => undefined);
  }, [hayQueProponer]);
  return personas;
}

/** Lo que propuso mi gente, para aprobar o rechazar. */
export function AprobarClientes() {
  const { showToast } = useToast();
  const [filas, setFilas] = useState<NominacionPorAprobar[] | null>(null);
  const [decidiendo, setDecidiendo] = useState<string | null>(null);

  const cargar = () => {
    void nominacionesPorAprobar()
      .then(setFilas)
      .catch(() => setFilas([]));
  };
  useEffect(cargar, []);

  if (!filas || filas.length === 0) return null;

  const decidir = async (id: string, aprobar: boolean) => {
    setDecidiendo(id);
    try {
      await decidirNominacion(id, aprobar);
      setFilas((actuales) => (actuales ?? []).filter((fila) => fila.id !== id));
      showToast({ kind: 'success', title: aprobar ? 'Aprobado: ya se le pidió que evalúe' : 'Rechazado' });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo guardar', description: motivoDelError(error) });
    } finally {
      setDecidiendo(null);
    }
  };

  // Agrupadas por persona: el jefe decide mirando la lista entera de cada quien.
  const porPersona = new Map<string, NominacionPorAprobar[]>();
  for (const fila of filas) {
    const clave = `${fila.cycleId}:${fila.persona ?? ''}`;
    porPersona.set(clave, [...(porPersona.get(clave) ?? []), fila]);
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'var(--brand-primary)', color: '#ffffff' }}
          aria-hidden="true"
        >
          <UserCheck className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-display text-base font-semibold text-ink-900">
            Clientes internos por aprobar
            <Ayuda sobre="aprobar clientes internos">
              Tu gente propuso a quiénes atiende para que la evalúen como clientes internos. Aprueba a quien de verdad conoce su trabajo; al
              aprobar se le pide la evaluación. Si rechazas, la persona puede proponer a otra.
            </Ayuda>
          </h2>
          <p className="text-xs text-ink-700">{filas.length} por decidir</p>
        </div>
      </div>
      <div className="divide-y divide-line">
        {[...porPersona.entries()].map(([clave, propuestas]) => (
          <div key={clave} className="px-5 py-3">
            <p className="text-sm font-semibold text-ink-900">
              {propuestas[0]?.persona ?? 'Sin nombre'} <span className="font-normal text-ink-500">· {propuestas[0]?.campana}</span>
            </p>
            <ul className="mt-2 space-y-1.5">
              {propuestas.map((fila) => (
                <li key={fila.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-ink-700">{fila.cliente ?? 'Sin nombre'}</span>
                  <button
                    type="button"
                    disabled={decidiendo === fila.id}
                    onClick={() => void decidir(fila.id, false)}
                    aria-label={`Rechazar a ${fila.cliente ?? 'esta persona'}`}
                    title="Rechazar"
                    className="focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-ink-500 hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={decidiendo === fila.id}
                    onClick={() => void decidir(fila.id, true)}
                    aria-label={`Aprobar a ${fila.cliente ?? 'esta persona'}`}
                    title="Aprobar"
                    className="focus-ring flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-50"
                    style={{ backgroundColor: 'var(--brand-primary)', color: '#ffffff' }}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Aprobar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
