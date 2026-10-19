'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanelTopClose, Search, SlidersHorizontal, X } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Popover } from '@/components/ui/popover';

/**
 * LA BARRA DE UNA LISTA, COMO EN UN CRM (2026-10-19, pedido del cliente: «que ocupe menos espacio»,
 * «la barra de buscar que sea un icono y al pulsarla se abra con animacion», «un boton de filtros que
 * despliegue»).
 *
 *   [lupa]  [Filtros 2]   etiquetas de lo filtrado (x)          [vistas + candado]  [accion principal]
 *
 * Lo que no se usa a cada rato no ocupa sitio: la busqueda es un icono hasta que se pide, y los filtros
 * viven en un panel. Lo que SI se ve siempre es lo que esta filtrando ahora, como etiquetas que se
 * quitan de un clic: una lista filtrada sin decirlo parece incompleta.
 */

/**
 * MOSTRAR U OCULTAR LAS HERRAMIENTAS DE UNA VEZ (2026-10-19, pedido del cliente: «ocultar los filtros
 * con un boton general»). Ocultas, la barra se queda en el contador y la accion principal. Si hay
 * filtros puestos mientras estan ocultas, el boton lo dice con su numero: una lista filtrada sin
 * decirlo parece incompleta. Se recuerda en el navegador, como la vista.
 */
export function useHerramientas(espacio: string) {
  const [abiertas, setAbiertas] = useState(true);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(`herramientas.${espacio}`) === 'ocultas') setAbiertas(false);
    } catch {
      // Sin almacenamiento, se abren siempre.
    }
  }, [espacio]);
  const alternar = () =>
    setAbiertas((actual) => {
      try {
        window.localStorage.setItem(`herramientas.${espacio}`, actual ? 'ocultas' : 'visibles');
      } catch {
        // Sin almacenamiento, solo dura mientras se mira.
      }
      return !actual;
    });
  return { abiertas, alternar };
}

export function BotonHerramientas({ abiertas, filtrosActivos, onAlternar }: { abiertas: boolean; filtrosActivos: number; onAlternar: () => void }) {
  return (
    <button
      type="button"
      onClick={onAlternar}
      aria-expanded={abiertas}
      aria-label={abiertas ? 'Ocultar búsqueda, filtros y vistas' : 'Mostrar búsqueda, filtros y vistas'}
      title={abiertas ? 'Ocultar búsqueda, filtros y vistas' : 'Mostrar búsqueda, filtros y vistas'}
      className="focus-ring relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-150"
      style={abiertas ? { borderColor: 'var(--brand-primary)', color: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' } : { borderColor: 'var(--line)', color: 'var(--ink-500)' }}
    >
      <PanelTopClose className={cn('h-4 w-4 transition-transform duration-200', abiertas ? '' : 'rotate-180')} aria-hidden="true" />
      {!abiertas && filtrosActivos > 0 ? (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white" style={{ backgroundColor: 'var(--brand-primary)' }}>
          {filtrosActivos}
        </span>
      ) : null}
    </button>
  );
}

/** La busqueda: una lupa que se abre en un campo, y se cierra sola si se queda vacia. */
export function BuscadorDesplegable({
  valor,
  onCambiar,
  placeholder,
  etiqueta,
}: {
  valor: string;
  onCambiar: (valor: string) => void;
  placeholder: string;
  etiqueta: string;
}) {
  const [abierto, setAbierto] = useState(valor.length > 0);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (abierto) campo.current?.focus();
  }, [abierto]);

  return (
    <div
      className={cn(
        'flex h-9 items-center overflow-hidden rounded-full border bg-surface transition-[width,border-color] duration-200 ease-out',
        abierto ? 'w-56 sm:w-64' : 'w-9 border-transparent hover:border-line',
      )}
      style={abierto ? { borderColor: 'var(--brand-primary)' } : undefined}
    >
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label={etiqueta}
        title={etiqueta}
        className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-500 hover:text-ink-900"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
      </button>
      <input
        ref={campo}
        type="search"
        aria-label={etiqueta}
        tabIndex={abierto ? 0 : -1}
        placeholder={placeholder}
        value={valor}
        onChange={(evento) => onCambiar(evento.target.value)}
        onBlur={() => {
          if (!valor.trim()) setAbierto(false);
        }}
        onKeyDown={(evento) => {
          if (evento.key === 'Escape') {
            onCambiar('');
            setAbierto(false);
          }
        }}
        className="h-full min-w-0 flex-1 bg-transparent pr-3 text-sm text-ink-900 outline-none placeholder:text-ink-300"
      />
    </div>
  );
}

/** El boton de filtros con cuantos hay puestos, y el panel donde se eligen. */
export function BotonDeFiltros({
  activos,
  onLimpiar,
  children,
}: {
  activos: number;
  onLimpiar: () => void;
  children: ReactNode;
}) {
  return (
    <Popover
      etiqueta="Filtros"
      ancho="w-80"
      botonClassName="focus-ring rounded-full"
      className="p-1"
      boton={(abierta) => (
        <span
          className={cn(
            'flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors duration-150',
            abierta || activos > 0 ? 'font-medium' : 'border-line text-ink-700 hover:border-line-strong',
          )}
          style={abierta || activos > 0 ? { borderColor: 'var(--brand-primary)', color: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' } : undefined}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Filtros
          {activos > 0 ? (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white" style={{ backgroundColor: 'var(--brand-primary)' }}>
              {activos}
            </span>
          ) : null}
        </span>
      )}
    >
      <div className="space-y-4 p-3">
        {children}
        <div className="flex justify-end border-t border-line pt-3">
          <button
            type="button"
            onClick={onLimpiar}
            disabled={activos === 0}
            className="focus-ring rounded text-xs font-medium text-ink-500 hover:text-ink-900 disabled:opacity-40"
          >
            Quitar filtros
          </button>
        </div>
      </div>
    </Popover>
  );
}

/** Un grupo de opciones del panel, como pastillas: se ve todo sin abrir otro desplegable. */
export function OpcionesDeFiltro<T extends string>({
  titulo,
  opciones,
  valor,
  onCambiar,
}: {
  titulo: string;
  opciones: readonly { valor: T; rotulo: string }[];
  valor: T;
  onCambiar: (valor: T) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">{titulo}</p>
      <div className="flex flex-wrap gap-1.5">
        {opciones.map((opcion) => {
          const activa = opcion.valor === valor;
          return (
            <button
              key={opcion.valor}
              type="button"
              aria-pressed={activa}
              onClick={() => onCambiar(opcion.valor)}
              className={cn('focus-ring rounded-full border px-3 py-1 text-xs transition-colors duration-150', activa ? 'font-semibold' : 'border-line text-ink-700 hover:border-line-strong')}
              style={activa ? { borderColor: 'var(--brand-primary)', color: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' } : undefined}
            >
              {opcion.rotulo}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Un interruptor sutil dentro del panel: «Ver las de prueba». */
export function InterruptorDeFiltro({ rotulo, activo, onCambiar }: { rotulo: string; activo: boolean; onCambiar: (activo: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={activo} onClick={() => onCambiar(!activo)} className="focus-ring flex w-full items-center justify-between gap-3 rounded-lg text-sm text-ink-700">
      {rotulo}
      <span className="relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150" style={{ backgroundColor: activo ? 'var(--brand-primary)' : 'var(--line-strong)' }}>
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all duration-150', activo ? 'left-[18px]' : 'left-0.5')} />
      </span>
    </button>
  );
}

/** Lo que esta filtrando ahora, como etiqueta que se quita de un clic. */
export function EtiquetaDeFiltro({ texto, onQuitar }: { texto: string; onQuitar: () => void }) {
  return (
    <span className="inline-flex h-7 items-center gap-1 rounded-full bg-paper pl-3 pr-1 text-xs text-ink-700">
      {texto}
      <button type="button" onClick={onQuitar} aria-label={`Quitar el filtro ${texto}`} className="focus-ring flex h-5 w-5 items-center justify-center rounded-full hover:bg-surface hover:text-ink-900">
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </span>
  );
}
