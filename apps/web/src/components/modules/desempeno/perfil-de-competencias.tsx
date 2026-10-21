'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, EyeOff, Gem, Sparkles, Target } from 'lucide-react';
import { PERSPECTIVAS } from '@neo-pulse/shared';
import type { Perspectiva, PerfilDeCompetencias as Perfil } from '@/lib/performance-api';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * EL PERFIL DE COMPETENCIAS DE UNA PERSONA (2026-10-15, pedido del cliente con referencias de Zoho
 * People, Bizneo y Crehana).
 *
 * El resultado de una campaña contesta «¿cómo le fue este año?». El perfil contesta lo que se
 * pregunta la persona y su jefe en la conversación: **en qué es fuerte, qué tiene que desarrollar y
 * cómo ha ido de una campaña a otra.** Se lee en este orden:
 *
 *   1. La nota final de la última campaña, y cuánto cambió frente a la anterior.
 *   2. Fortalezas y para desarrollar: las tres de cada lado, que es lo que se lleva a la reunión.
 *   3. Por grupo (valores, competencias laborales...), y dentro, cada competencia con lo que dijo
 *      el jefe y lo que dijo ella misma, porque la diferencia ES la conversación.
 *
 * Sirve igual para la propia persona (en su perfil) y para quien administra (en su ficha): lo que
 * cambia es de dónde salen los datos, no cómo se leen.
 */
export function PerfilDeCompetencias({ cargar, propio }: { cargar: () => Promise<Perfil>; propio: boolean }) {
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [error, setError] = useState(false);
  const [campanaId, setCampanaId] = useState<string | null>(null);

  useEffect(() => {
    void cargar()
      .then((datos) => {
        setPerfil(datos);
        // Por defecto la ultima campaña REAL con resultado; si solo hay de prueba, la ultima.
        const reales = datos.campanas.filter((campana) => !campana.isTest);
        setCampanaId((reales[reales.length - 1] ?? datos.campanas[datos.campanas.length - 1])?.cycleId ?? null);
      })
      .catch(() => setError(true));
    // `cargar` llega como funcion nueva en cada render del padre; solo se carga al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const vista = useMemo(() => {
    if (!perfil || !campanaId) return null;
    const indice = perfil.campanas.findIndex((campana) => campana.cycleId === campanaId);
    const campana = perfil.campanas[indice];
    const anterior = perfil.campanas.slice(0, indice).reverse().find((otra) => !otra.isTest || campana?.isTest);
    const filas = perfil.competencias
      .map((competencia) => {
        const ahora = competencia.historia.find((fila) => fila.cycleId === campanaId);
        const antes = anterior ? competencia.historia.find((fila) => fila.cycleId === anterior.cycleId) : undefined;
        return ahora && ahora.nota !== null ? { ...competencia, ahora, antes } : null;
      })
      .filter((fila): fila is NonNullable<typeof fila> => fila !== null);
    const ordenadas = [...filas].sort((a, b) => (b.ahora.nota ?? 0) - (a.ahora.nota ?? 0));
    const grupos = [...new Set(filas.map((fila) => fila.grupo ?? 'Competencias'))].map((nombre) => {
      const suyas = filas.filter((fila) => (fila.grupo ?? 'Competencias') === nombre);
      return {
        nombre,
        promedio: Math.round((suyas.reduce((suma, fila) => suma + (fila.ahora.nota ?? 0), 0) / suyas.length) * 10) / 10,
        filas: suyas,
      };
    });
    /*
      COMO SE VE Y COMO LA VEN (informe 360°, 2026-10-20). Por competencia, lo que se puso la persona
      frente al promedio de las demas perspectivas. Quince puntos o mas de diferencia es algo que hablar:
      PUNTO CIEGO si se ve mejor de lo que la ven; FORTALEZA OCULTA si la ven mejor de lo que se ve.
    */
    const contraste = filas
      .map((fila) => {
        const propia = fila.ahora.porPerspectiva.SELF;
        const otras = (Object.entries(fila.ahora.porPerspectiva) as [Perspectiva, number][]).filter(([rol]) => rol !== 'SELF').map(([, nota]) => nota);
        if (propia === undefined || otras.length === 0) return null;
        const demas = otras.reduce((suma, nota) => suma + nota, 0) / otras.length;
        return { nombre: fila.name, propia: Math.round(propia), demas: Math.round(demas), diferencia: Math.round(propia - demas) };
      })
      .filter((fila): fila is NonNullable<typeof fila> => fila !== null);
    return {
      campana,
      anterior,
      grupos,
      puntosCiegos: contraste.filter((fila) => fila.diferencia >= 15).sort((a, b) => b.diferencia - a.diferencia),
      fortalezasOcultas: contraste.filter((fila) => fila.diferencia <= -15).sort((a, b) => a.diferencia - b.diferencia),
      fuertes: ordenadas.slice(0, 3),
      flojas: ordenadas.length > 3 ? ordenadas.slice(-3).reverse() : [],
    };
  }, [perfil, campanaId]);

  if (error) return <p className="text-sm text-ink-500">No se pudo cargar el perfil de competencias.</p>;
  if (!perfil) return <Skeleton className="h-48 w-full rounded-xl" />;
  if (perfil.campanas.length === 0 || !vista?.campana) {
    return (
      <p className="text-sm text-ink-500">
        {propio ? 'Todavía no tienes evaluaciones de desempeño con resultado.' : 'Todavía no tiene evaluaciones de desempeño con resultado.'}
      </p>
    );
  }

  const delta =
    vista.campana.notaFinal !== null && vista.anterior?.notaFinal != null
      ? Math.round((vista.campana.notaFinal - vista.anterior.notaFinal) * 10) / 10
      : null;

  return (
    <div className="space-y-5">
      {/* LA CAMPAÑA QUE SE MIRA, y la evolución de la nota final de una a otra. */}
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-xs text-ink-500">Nota final · {vista.campana.name}</p>
          <p className="mt-1 font-display text-[36px] font-bold leading-none tabular-nums" style={{ color: 'var(--brand-primary)' }}>
            {vista.campana.notaFinal === null ? '—' : `${Math.round(vista.campana.notaFinal)}%`}
          </p>
          {delta !== null ? (
            <p className={cn('mt-1 text-xs font-medium', delta >= 0 ? 'text-ok' : 'text-warn')}>
              {delta >= 0 ? '+' : ''}
              {delta} frente a {vista.anterior?.name}
            </p>
          ) : null}
        </div>
        {perfil.campanas.length > 1 ? (
          <div className="ml-auto flex flex-wrap gap-1.5" role="group" aria-label="Campaña">
            {perfil.campanas.map((campana) => (
              <button
                key={campana.cycleId}
                type="button"
                aria-pressed={campana.cycleId === campanaId}
                onClick={() => setCampanaId(campana.cycleId)}
                className={cn(
                  'focus-ring rounded-full border px-3 py-1 text-xs transition-colors duration-150',
                  campana.cycleId === campanaId ? 'font-semibold' : 'border-line text-ink-500 hover:text-ink-900',
                )}
                style={
                  campana.cycleId === campanaId
                    ? { borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }
                    : undefined
                }
              >
                {campana.name}
                {campana.notaFinal !== null ? ` · ${Math.round(campana.notaFinal)}%` : ''}
                {campana.isTest ? ' · prueba' : ''}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* FORTALEZAS Y PARA DESARROLLAR: lo que se lleva a la conversación. */}
      <div className="grid gap-3 md:grid-cols-2">
        <Destacadas
          titulo="Fortalezas"
          icono={Sparkles}
          color="var(--ok)"
          filas={vista.fuertes.map((fila) => ({ nombre: fila.name, nota: fila.ahora.nota }))}
        />
        {vista.flojas.length > 0 ? (
          <Destacadas
            titulo="Para desarrollar"
            icono={Target}
            color="var(--warn)"
            filas={vista.flojas.map((fila) => ({ nombre: fila.name, nota: fila.ahora.nota, formacion: fila.formacion }))}
          />
        ) : null}
      </div>

      {vista.puntosCiegos.length > 0 || vista.fortalezasOcultas.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {vista.puntosCiegos.length > 0 ? (
            <Contraste
              titulo="Puntos ciegos"
              explicacion={propio ? 'Te pusiste bastante más de lo que te ven los demás.' : 'Se puso bastante más de lo que la ven los demás.'}
              icono={EyeOff}
              color="var(--warn)"
              filas={vista.puntosCiegos}
              propio={propio}
            />
          ) : null}
          {vista.fortalezasOcultas.length > 0 ? (
            <Contraste
              titulo="Fortalezas ocultas"
              explicacion={propio ? 'Los demás te ven bastante mejor de lo que tú te ves.' : 'Los demás la ven bastante mejor de lo que se ve a sí misma.'}
              icono={Gem}
              color="var(--ok)"
              filas={vista.fortalezasOcultas}
              propio={propio}
            />
          ) : null}
        </div>
      ) : null}

      {/* POR GRUPO, y dentro cada competencia con lo que dijo cada perspectiva. */}
      <div className="space-y-4">
        {vista.grupos.map((grupo) => (
          <section key={grupo.nombre} className="overflow-hidden rounded-xl border border-line">
            <div
              className="flex items-center justify-between gap-3 px-4 py-2"
              style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
            >
              <h4 className="text-xs font-semibold uppercase tracking-[0.06em]">{grupo.nombre}</h4>
              <span className="text-sm font-semibold tabular-nums">{Math.round(grupo.promedio)}%</span>
            </div>
            <ul className="divide-y divide-line bg-surface">
              {grupo.filas.map((fila) => {
                const cambio =
                  fila.antes?.nota != null && fila.ahora.nota !== null ? Math.round(fila.ahora.nota - fila.antes.nota) : null;
                const perspectivas = Object.entries(fila.ahora.porPerspectiva) as [Perspectiva, number][];
                return (
                  <li key={fila.competencyId} className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{fila.name}</span>
                      {cambio !== null && cambio !== 0 ? (
                        <span className={cn('flex shrink-0 items-center text-xs font-medium', cambio > 0 ? 'text-ok' : 'text-warn')}>
                          {cambio > 0 ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />}
                          {cambio > 0 ? '+' : ''}
                          {cambio}
                        </span>
                      ) : null}
                      <span className="hidden h-2 w-40 shrink-0 overflow-hidden rounded-full bg-paper sm:block">
                        <span
                          className={cn('block h-full rounded-full', (fila.ahora.nota ?? 0) < 60 ? 'bg-danger' : (fila.ahora.nota ?? 0) < 80 ? 'bg-warn' : 'bg-ok')}
                          style={{ width: `${fila.ahora.nota ?? 0}%` }}
                        />
                      </span>
                      <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-900">
                        {Math.round(fila.ahora.nota ?? 0)}%
                      </span>
                    </div>
                    {perspectivas.length > 1 ? (
                      <p className="mt-1 text-xs text-ink-500">
                        {perspectivas
                          .map(([rol, nota]) => `${rol === 'SELF' ? (propio ? 'Tú' : 'Autoevaluación') : PERSPECTIVAS[rol].label} ${Math.round(nota)}`)
                          .join(' · ')}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Competencias donde la propia nota y la de los demas se separan 15 puntos o mas. */
function Contraste({
  titulo,
  explicacion,
  icono: Icono,
  color,
  filas,
  propio,
}: {
  titulo: string;
  explicacion: string;
  icono: typeof Sparkles;
  color: string;
  filas: { nombre: string; propia: number; demas: number }[];
  propio: boolean;
}) {
  return (
    <div className="rounded-xl border border-line p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
        <Icono className="h-4 w-4" style={{ color }} aria-hidden="true" />
        {titulo}
      </p>
      <p className="mt-0.5 text-xs text-ink-500">{explicacion}</p>
      <ul className="mt-2 space-y-1.5">
        {filas.slice(0, 5).map((fila) => (
          <li key={fila.nombre} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-ink-700">{fila.nombre}</span>
            <span className="shrink-0 text-xs tabular-nums text-ink-500">
              {propio ? 'tú' : 'propia'} <strong className="text-ink-900">{fila.propia}</strong> · los demás <strong className="text-ink-900">{fila.demas}</strong>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Destacadas({
  titulo,
  icono: Icono,
  color,
  filas,
}: {
  titulo: string;
  icono: typeof Sparkles;
  color: string;
  filas: { nombre: string; nota: number | null; formacion?: { id: string; name: string } | null }[];
}) {
  return (
    <div className="rounded-xl bg-paper p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
        <Icono className="h-4 w-4" style={{ color }} aria-hidden="true" />
        {titulo}
      </p>
      <ul className="mt-2 space-y-1.5">
        {filas.map((fila) => (
          <li key={fila.nombre}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-ink-700">{fila.nombre}</span>
              <span className="shrink-0 font-semibold tabular-nums text-ink-900">{Math.round(fila.nota ?? 0)}%</span>
            </div>
            {fila.formacion ? (
              <Link
                href={`/contenido-formativo/${fila.formacion.id}`}
                className="focus-ring block truncate text-xs text-ink-500 underline underline-offset-2 hover:text-ink-900"
              >
                La refuerza: {fila.formacion.name}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
