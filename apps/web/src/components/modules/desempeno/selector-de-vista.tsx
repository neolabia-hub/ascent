'use client';

import { useEffect, useState } from 'react';
import { Lock, LockOpen, type LucideIcon } from 'lucide-react';
import { cn } from '@/components/ui/cn';

/**
 * LA FORMA DE VER UNA LISTA, CON SU PREDETERMINADA BAJO CANDADO (2026-10-19, pedido del cliente).
 *
 * Cada lista grande del módulo —campañas, modelos— se puede ver de varias formas. Cambiar de forma es
 * para el momento; el CANDADO fija una como la que se abre siempre en este navegador. Sin candado, se
 * abre en la primera; con él, en la elegida. Es una preferencia de quien mira, no un dato de la
 * empresa: por eso vive en el navegador y no en la base.
 */
export interface OpcionDeVista<T extends string> {
  clave: T;
  rotulo: string;
  icono: LucideIcon;
}

export function useVista<T extends string>(espacio: string, opciones: readonly OpcionDeVista<T>[]) {
  const inicial = opciones[0]?.clave as T;
  const [vista, setVista] = useState<T>(inicial);
  const [fijada, setFijada] = useState<T | null>(null);

  useEffect(() => {
    try {
      const guardada = window.localStorage.getItem(`vista.${espacio}`) as T | null;
      if (guardada && opciones.some((opcion) => opcion.clave === guardada)) {
        setFijada(guardada);
        setVista(guardada);
      }
    } catch {
      // Sin almacenamiento (ventana privada) no hay predeterminada: se abre en la primera.
    }
    // Las opciones son constantes de quien llama.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [espacio]);

  const alternarCandado = () => {
    try {
      if (fijada === vista) {
        window.localStorage.removeItem(`vista.${espacio}`);
        setFijada(null);
      } else {
        window.localStorage.setItem(`vista.${espacio}`, vista);
        setFijada(vista);
      }
    } catch {
      // Sin almacenamiento, el candado no se puede guardar.
    }
  };

  return { vista, setVista, fijada, alternarCandado };
}

export function SelectorDeVista<T extends string>({
  opciones,
  vista,
  fijada,
  onCambiar,
  onCandado,
}: {
  opciones: readonly OpcionDeVista<T>[];
  vista: T;
  fijada: T | null;
  onCambiar: (vista: T) => void;
  onCandado: () => void;
}) {
  const bloqueada = fijada === vista;
  return (
    <div className="flex items-center gap-1">
      <div className="flex gap-1 rounded-full bg-paper p-1" role="group" aria-label="Forma de ver">
        {opciones.map(({ clave, rotulo, icono: Icono }) => (
          <button
            key={clave}
            type="button"
            aria-pressed={vista === clave}
            title={fijada === clave ? `${rotulo} (predeterminada)` : rotulo}
            onClick={() => onCambiar(clave)}
            className={cn(
              'focus-ring flex h-8 items-center gap-1.5 rounded-full px-3 text-xs',
              vista === clave ? 'font-medium text-white' : 'text-ink-500 hover:text-ink-900',
            )}
            style={vista === clave ? { backgroundColor: 'var(--brand-primary)' } : undefined}
          >
            <Icono className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{rotulo}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onCandado}
        aria-pressed={bloqueada}
        aria-label={bloqueada ? 'Quitar como vista predeterminada' : 'Fijar esta vista como predeterminada'}
        title={bloqueada ? 'Es la vista predeterminada. Pulsa para quitarla.' : 'Fijar esta vista como predeterminada'}
        className="focus-ring flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-150 hover:bg-paper"
        style={{ color: bloqueada ? 'var(--brand-primary)' : 'var(--ink-300)' }}
      >
        {bloqueada ? <Lock className="h-4 w-4" aria-hidden="true" /> : <LockOpen className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
