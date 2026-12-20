'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getEjecucionDeActividad, type FilaPersona } from '@/lib/reports-api';

/**
 * COMO VA ESTA FORMACION, ARRIBA DE SUS CONVOCATORIAS (2026-12-14, pedido del cliente).
 *
 * Con varias jornadas, cada convocatoria dice SUS numeros, y sumarlas a ojo engaña: con fechas para
 * elegir, las tres muestran al mismo grupo como proyectados. La pregunta del administrador es otra
 * —«¿cuantos la deben, cuantos van, a quien falta citar?»— y se responde POR PERSONA, con el mismo
 * dato del Seguimiento: una fila por persona, cuente en la jornada que cuente.
 */
export function ComoVaLaFormacion({
  activityId,
  recargar,
  haySinSesion = false,
}: {
  activityId: string;
  recargar?: number;
  /**
   * Hay una convocatoria «sin sesion» abierta (2026-12-16). Entonces quien no la ha empezado NO esta
   * «sin jornada»: la puede hacer en linea cuando quiera. Decirlo como un hueco hacia creer que habia
   * que citar a alguien.
   */
  haySinSesion?: boolean;
}) {
  const [filas, setFilas] = useState<FilaPersona[] | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);

  useEffect(() => {
    void getEjecucionDeActividad(activityId)
      .then((r) => setFilas(r.items))
      .catch(() => setSinPermiso(true));
  }, [activityId, recargar]);

  if (sinPermiso || !filas || filas.length === 0) return null;

  const deben = filas.filter((f) => f.estado !== 'EXIMIDA');
  const cumplieron = deben.filter((f) => f.estado === 'TERMINADA');
  const pendientes = deben.filter((f) => f.estado !== 'TERMINADA');
  const citadas = pendientes.filter((f) => f.convocatoriaId);
  const sinCitar = pendientes.filter((f) => !f.convocatoriaId);
  const pct = deben.length ? Math.round((cumplieron.length / deben.length) * 100) : 0;

  // Cuantas en cada jornada (solo las que aun la deben: lo cumplido ya no ocupa silla).
  const porJornada = new Map<string, number>();
  for (const fila of citadas) {
    const codigo = fila.convocatoria ?? 'Jornada';
    porJornada.set(codigo, (porJornada.get(codigo) ?? 0) + 1);
  }

  const cifra = (valor: number, texto: string, detalle?: string) => (
    <div className="min-w-0">
      <p className="font-display text-2xl font-semibold tabular-nums text-ink-900">{valor}</p>
      <p className="text-xs text-ink-700">{texto}</p>
      {detalle ? <p className="text-[11px] text-ink-500">{detalle}</p> : null}
    </div>
  );

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink-900">Cómo va esta formación</h3>
        <Link href="/reportes" className="focus-ring rounded text-xs font-medium text-ink-700 hover:underline">
          Ver detalle en Seguimiento
        </Link>
      </div>
      <p className="mt-0.5 text-xs text-ink-500">
        Por persona, sumando todas sus convocatorias: cada quien cuenta una vez.
      </p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper">
        <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: 'var(--brand-primary)' }} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {/* HOY, no la foto de ninguna jornada: los proyectados de cada una se congelan al publicarla. */}
        {cifra(deben.length, 'La deben hoy', 'Por «Quiénes» o a mano · cumplidas incluidas')}
        {cifra(cumplieron.length, 'Ya cumplieron', `${pct}%`)}
        {haySinSesion
          ? cifra(citadas.length, 'Empezadas o citadas', porJornada.size > 1 ? `En ${porJornada.size} convocatorias` : undefined)
          : cifra(citadas.length, 'Con jornada, sin terminar', porJornada.size > 1 ? `En ${porJornada.size} jornadas` : undefined)}
        {haySinSesion
          ? cifra(sinCitar.length, 'Sin empezar', sinCitar.length > 0 ? 'Pueden hacerla en línea cuando quieran' : 'Todas la empezaron')
          : cifra(sinCitar.length, 'Sin jornada', sinCitar.length > 0 ? 'Ni citadas ni apuntadas' : 'Nadie se quedó fuera')}
      </div>
      {porJornada.size > 1 ? (
        <p className="mt-3 text-xs text-ink-500">
          {[...porJornada.entries()].map(([codigo, n]) => `${codigo}: ${n}`).join(' · ')}
        </p>
      ) : null}
    </section>
  );
}
