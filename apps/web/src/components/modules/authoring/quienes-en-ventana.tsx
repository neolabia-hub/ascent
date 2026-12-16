'use client';

import { Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { readTypeConfig } from '@/lib/activity-type';
import { getActivity, type ActivityDetail } from '@/lib/catalog-api';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { ActivityAudienceTab } from './activity-audience-tab';

/**
 * «QUIÉNES», EN UNA VENTANA (2026-12-16, Decision #204, pedido del cliente).
 *
 * Quien empieza por la convocatoria —o por la disponibilidad de una formacion sin sesion— y ve
 * «nadie la debe todavia» tenia que salir a la pestaña Quiénes, marcar y volver. Aqui se abre la
 * MISMA pestaña, con todo lo que tiene segun el tipo (a quien alcanza, plazo, repeticion, cargos de
 * la matriz), sin salir de donde se estaba. Un solo sitio de verdad: lo que se guarda aqui es lo
 * que se ve en Quiénes, y no un campo aparte que pueda contradecirlo.
 */
export function QuienesEnVentana({
  activityId,
  open,
  onOpenChange,
}: {
  activityId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [activity, setActivity] = useState<ActivityDetail | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelado = false;
    void getActivity(activityId)
      .then((fila) => {
        if (!cancelado) setActivity(fila);
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [open, activityId]);

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      icon={Users}
      title="A quién se le exige"
      description={activity ? activity.name : 'Cargando...'}
      footer={
        <div className="flex justify-end">
          <Button onClick={() => onOpenChange(false)}>Listo</Button>
        </div>
      }
    >
      {activity ? (
        <ActivityAudienceTab
          activityId={activity.id}
          activityName={activity.name}
          typeConfig={readTypeConfig(activity.activityType.config)}
          hayContenidoPublicado={activity.versions.some((version) => version.status === 'PUBLISHED')}
        />
      ) : (
        <Skeleton className="h-72 w-full" />
      )}
    </Modal>
  );
}
