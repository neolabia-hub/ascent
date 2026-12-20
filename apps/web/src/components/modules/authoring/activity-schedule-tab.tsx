'use client';

import { CalendarDays, CalendarPlus, Info, MoreVertical } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, Fragment } from 'react';
import { ApiError, motivoDelError } from '@/lib/api';
import { listCatalog, listPickableUsers, type PickableUser } from '@/lib/admin-api';
import {
  createOffering,
  enrollOffering,
  duplicateOffering,
  getOffering,
  isOutdatedVersion,
  listOfferings,
  publishOffering,
  updateOffering,
  listPlans,
  addPlanItem,
  type OfferingDetail,
  type OfferingKind,
  type OfferingListItem, cambiarEnLinea } from '@/lib/delivery-api';
import { NOMBRE_DE_LA_FORMA, cuandoEsLaConvocatoria } from '@/lib/offering-kind';
import type { Modality } from '@/lib/catalog-api';
import type { ActivityTypeConfig } from '@/lib/activity-type';
import { monthName } from '@/lib/format';
import {
  convocatoriaExistente,
  cuerpoDeConvocatoria,
  loQueFaltaEnLaConvocatoria,
  convocatoriasDeLasOtrasFechas,
  AsistenteDeConvocatoria,
  bloqueosDeLaConvocatoria,
  hoyEnBogota,
  nuevaConvocatoria,
  quienDictoLaAnterior,
  OfferingForm,
  type OfferingFormCatalogs,
  type OfferingFormValue,
} from '@/components/modules/delivery/offering-form';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { Popover } from '@/components/ui/popover';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { useToast } from '@/components/ui/toast';
import { seHaceEnLinea } from '@neo-pulse/shared';
import { ComoVaLaFormacion } from './como-va-la-formacion';
import { TarjetaDisponibilidad } from './tarjeta-disponibilidad';

/**
 * CONVOCATORIAS de una formacion: cuando se dicta, donde, quien y a quienes atiende.
 *
 * El formulario vive en `offering-form.tsx` y es el MISMO que usan el modulo de Convocatorias y
 * el plan. Antes habia dos, y divergieron: el de aqui pedia instructor y el otro no, asi que
 * quien programaba desde el plan no podia ponerlo nunca —tampoco despues, porque no existia
 * pantalla de edicion—.
 *
 * Una formacion virtual de autoservicio tambien necesita convocatoria: es la PERMANENTE, sin
 * fecha, que habilita a la gente a empezarla por su cuenta. Sin ninguna, la formacion se ve con
 * candado y no se puede empezar.
 */
export function ActivityScheduleTab({
  activityId,
  publishedVersionId,
  draftVersionId,
  activityModality,
  typeConfig,
  seHaceEnLineaDeLaFormacion = null,
  onCambioDeFormacion,
}: {
  activityId: string;
  publishedVersionId: string | null;
  /**
   * La version en BORRADOR, si la hay. Se programa sobre ella cuando todavia no hay ninguna
   * publicada (Decision #77): planear el año en enero es reservar el sitio en el calendario,
   * y el contenido se termina despues.
   */
  draftVersionId: string | null;
  activityModality: Modality;
  typeConfig: ActivityTypeConfig;
  /** ¿Se puede hacer en linea? null = lo del tipo (#205). */
  seHaceEnLineaDeLaFormacion?: boolean | null;
  onCambioDeFormacion?: () => void;
}) {
  /**
   * Sobre que version se programa: la publicada si la hay, y si no, el borrador.
   *
   * Se prefiere la PUBLICADA a proposito: es la que la gente va a cursar. Programar sobre un
   * borrador teniendo una publicada dejaria la convocatoria sin poder abrirse hasta publicar la
   * siguiente version, que no es lo que nadie quiere decir al programar una jornada.
   */
  const versionId = publishedVersionId ?? draftVersionId;
  const sinPublicar = publishedVersionId === null;
  const { showToast } = useToast();
  /** Cambiando si la formacion se hace en linea (#205). Arriba: va antes de cualquier return. */
  const [cambiandoEnLinea, setCambiandoEnLinea] = useState(false);
  const [rows, setRows] = useState<OfferingListItem[] | null>(null);
  const [people, setPeople] = useState<PickableUser[]>([]);
  const [catalogs, setCatalogs] = useState<OfferingFormCatalogs>({
    regionals: [],
    jobTitles: [],
    areas: [],
    services: [],
  });
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  /** La convocatoria que se esta corrigiendo. `null` = se esta creando una nueva. */
  const [editing, setEditing] = useState<OfferingDetail | null>(null);
  const [form, setForm] = useState<OfferingFormValue>(() => nuevaConvocatoria(typeConfig, activityModality));
  /**
   * Quien dicto la jornada anterior de ESTA formacion. Lo normal es que la siguiente la de el mismo,
   * y escribirlo cada vez es teclear un dato que ya esta tres lineas mas arriba en la pantalla.
   */
  const heredaEjecutor = () => quienDictoLaAnterior(rows ?? []);

  /*
    PROGRAMAR AQUI ENTRA AL PLAN, TAMBIEN CON EL PLAN APROBADO (2026-09-04).

    La Decision #75 ya metia la jornada en el plan del año al programarla... pero solo si ese plan
    estaba en BORRADOR. Con el plan aprobado la jornada quedaba fuera: se dicta, la gente asiste, y
    no cuenta para el cumplimiento de nadie. Eso obligaba a tener un SEGUNDO boton en la ficha —el
    de la tarjeta del plan— que si sabia pedir el motivo, y a que el usuario adivinara cual usar.

    Ahora hay un solo camino. Con el plan vivo se pide la novedad aqui mismo, que es lo que exige la
    Decision #55, y el renglon entra por la misma via.
  */
  const [planDelAno, setPlanDelAno] = useState<{ id: string; year: number; status: string } | null>(null);
  /** Todos los planes abiertos: el de cada jornada sale del año de SU fecha. */
  const [planesAbiertos, setPlanesAbiertos] = useState<Array<{ id: string; year: number; status: string }>>([]);
  const [motivoDelPlan, setMotivoDelPlan] = useState('');

  useEffect(() => {
    if (!typeConfig.participatesInPlan) return;
    void listPlans()
      .then((filas) => {
        const enCurso = new Date().getFullYear();
        const abiertos = filas.filter((row) => row.status !== 'CLOSED');
        setPlanesAbiertos(abiertos.map((row) => ({ id: row.id, year: row.year, status: row.status })));
        // Para los avisos de la ficha («falta aprobar el plan de…»): el del año en curso, o el proximo.
        const elegido =
          abiertos.find((row) => row.year === enCurso) ??
          abiertos.filter((row) => row.year > enCurso).sort((a, b) => a.year - b.year)[0] ??
          null;
        setPlanDelAno(elegido ? { id: elegido.id, year: elegido.year, status: elegido.status } : null);
      })
      .catch(() => setPlanDelAno(null));
  }, [typeConfig.participatesInPlan]);

  /*
    EL PLAN DE ESTA JORNADA SALE DEL AÑO DE SU FECHA (2026-12-14). Hay un solo plan por año (#71),
    asi que la fecha ya dice a cual entra y no hay nada que elegir. Antes se usaba el plan del año EN
    CURSO: con 2026 en ejecucion, una jornada de marzo de 2027 pedia motivo y entraba al plan 2026,
    mientras el servidor la metia ademas en el 2027 si estaba en borrador.
  */
  const anoDeLaJornada = Number((form.scheduledDate || form.windowStart || String(new Date().getFullYear())).slice(0, 4));
  const planDeLaJornada = typeConfig.participatesInPlan
    ? (planesAbiertos.find((plan) => plan.year === anoDeLaJornada) ?? null)
    : null;
  /** VIVO = ya aprobado. Es el unico caso en que el renglon no entra solo y hay que dar un motivo. */
  const planVivo = planDeLaJornada && planDeLaJornada.status !== 'DRAFT' ? planDeLaJornada : null;

  const load = useCallback(async () => {
    try {
      const page = await listOfferings({ activityId, pageSize: 50 });
      setRows(page.items);
    } catch {
      setRows([]);
    }
  }, [activityId]);

  const router = useRouter();
  /** Duplicar en el sitio: la copia queda en borrador en esta misma lista, lista para corregir. */
  const duplicar = async (offeringId: string) => {
    setBusy(true);
    try {
      const copia = await duplicateOffering(offeringId);
      showToast({
        kind: 'success',
        title: `Copia creada: ${copia.code}`,
        description: 'Está en borrador y sin acotamiento: ajusta la fecha y a quién atiende antes de publicarla.',
      });
      await load();
      // Se abre lista para corregir: una copia se hace para cambiarle algo, casi siempre la fecha.
      await corregir(copia.id);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo duplicar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
    // `listUsers({ pageSize: 200 })` devolvia 422 SIEMPRE (el servidor topa en 100) y el catch
    // vacio lo escondia: el desplegable salia sin nadie dentro y parecia que no habia personas.
    void listPickableUsers().then(setPeople).catch(() => undefined);
    void Promise.all([
      listCatalog('regionals'),
      listCatalog('job-titles'),
      listCatalog('areas'),
      listCatalog('services'),
    ])
      .then(([regionals, jobTitles, areas, services]) =>
        setCatalogs({
          regionals: regionals.filter((row) => row.active),
          jobTitles: jobTitles.filter((row) => row.active),
          areas: areas.filter((row) => row.active),
          services: services.filter((row) => row.active),
        }),
      )
      .catch(() => undefined);
  }, [load]);

  const falta = loQueFaltaEnLaConvocatoria(form);

  /** Una jornada con fecha (presencial o en vivo) en una formacion «sin sesion»: el formulario ya en «Jornada con fecha». */
  const abrirJornadaPresencial = () => {
    setForm({ ...nuevaConvocatoria(typeConfig, activityModality, heredaEjecutor()), kind: 'EVENT', startTime: '08:00', endTime: '12:00' });
    setCreating(true);
  };

  const cerrarFormulario = () => {
    setCreating(false);
    setEditing(null);
    setForm(nuevaConvocatoria(typeConfig, activityModality, heredaEjecutor()));
  };

  /**
   * CORREGIR una convocatoria. No existia: el servidor tenia el `PATCH` y el cliente web la
   * funcion, pero ninguna pantalla la llamaba. Programar con el instructor equivocado obligaba a
   * CANCELAR la jornada y crear otra, lo que ademas deja el renglon del plan como cancelado.
   */
  const corregir = async (id: string) => {
    setBusy(true);
    try {
      const offering = await getOffering(id);
      setEditing(offering);
      setForm(convocatoriaExistente(offering));
      setCreating(true);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo abrir la convocatoria', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  /*
    LLEGAR PARA CORREGIR (2026-12-14): la pantalla de una convocatoria en borrador —o la copia recien
    duplicada desde ella— manda aqui con `?corregir=<id>`, porque este es el unico formulario de
    edicion. Se abre una vez y el parametro se quita de la direccion para que recargar no lo reabra.
  */
  const searchParams = useSearchParams();
  const corregirPedido = useRef(searchParams.get('corregir'));
  useEffect(() => {
    const id = corregirPedido.current;
    if (!id) return;
    corregirPedido.current = null;
    void corregir(id);
    const url = new URL(window.location.href);
    url.searchParams.delete('corregir');
    window.history.replaceState(null, '', url.toString());
    // Solo al montar: es la llegada desde otra pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Crear, publicar y convocar en un paso (2026-12-14): el mismo boton que en Convocatorias. */
  const [publicando, setPublicando] = useState(false);
  /*
    CONVOCAR AL PUBLICAR, solo donde tiene sentido. En una capacitacion del PLAN las obligaciones
    las crea el plan al aprobarse (Decision #76): con el plan en borrador no hay a quien convocar, y
    convocar «a todos» citaria a gente que todavia no la debe. Ahi se publica y se convoca despues.
  */
  const convocaAlPublicar = (kind: OfferingKind) => kind === 'EVENT' && !typeConfig.participatesInPlan;
  const publicarYConvocar = async (offeringId: string, kind: OfferingKind) => {
    try {
      const pub = await publishOffering(offeringId, {});
      if (!pub.executed) {
        showToast({ kind: 'info', title: 'Enviada a aprobación', description: 'Un administrador debe autorizar la publicación.' });
      } else if (convocaAlPublicar(kind)) {
        const r = await enrollOffering(offeringId, { allAssigned: true });
        showToast({
          kind: r.sinCupo > 0 ? 'warning' : 'success',
          title: `Publicada: ${r.enrolled} ${r.enrolled === 1 ? 'persona convocada' : 'personas convocadas'}`,
          description: r.sinCupo > 0 ? `Faltan ${r.sinCupo} por cupo: programa otra jornada.` : undefined,
        });
      } else {
        showToast({
          kind: 'success',
          title: 'Publicada',
          description: kind === 'HYBRID' ? 'Quienes la deben ya pueden elegirla.' : 'Los proyectados quedaron congelados.',
        });
      }
    } catch (error) {
      // Con el contenido en borrador, decir QUE va a pasar y no solo que no se pudo (2026-12-14).
      const sinContenido = error instanceof ApiError && error.code === 'VERSION_NOT_PUBLISHED';
      showToast({
        kind: 'warning',
        title: 'Guardada en borrador, sin publicar',
        description: sinContenido
          ? kind === 'PERMANENT'
            ? 'El contenido todavía está en borrador. Cuando lo publiques, esta convocatoria se abre sola.'
            : 'El contenido todavía está en borrador. Publícalo y después publica la convocatoria.'
          : error instanceof ApiError
            ? error.message
            : undefined,
      });
    }
  };
  const submit = async (publicar = false) => {
    if (!versionId) return;
    setBusy(true);
    setPublicando(publicar);
    try {
      if (editing) {
        await updateOffering(editing.id, cuerpoDeConvocatoria(form));
        if (publicar && editing.status === 'DRAFT') await publicarYConvocar(editing.id, form.kind);
        else showToast({ kind: 'success', title: 'Convocatoria corregida' });
      } else {
        const creada = await createOffering(cuerpoDeConvocatoria(form, versionId));
        /*
          CON EL PLAN VIVO, el servidor no mete el renglon solo (Decision #55: hay que decir por
          que). Se hace aqui, con el motivo que se acaba de pedir, para que programar signifique lo
          mismo con el plan en borrador y con el plan aprobado.

          El mes sale de la fecha de la jornada, igual que lo deduce el servidor cuando entra sola.
        */
        // Las otras fechas para elegir, con lo mismo salvo lo de cada turno.
        const otras = [];
        for (const valor of convocatoriasDeLasOtrasFechas(form)) {
          otras.push(await createOffering(cuerpoDeConvocatoria(valor, versionId)));
        }
        const todas = [{ oferta: creada, fecha: form.scheduledDate }, ...otras.map((oferta, i) => ({ oferta, fecha: convocatoriasDeLasOtrasFechas(form)[i]?.scheduledDate ?? '' }))];
        let entroAlPlan = false;
        if (planVivo) {
          for (const { oferta, fecha } of todas) {
            if (!fecha) continue;
            await addPlanItem(planVivo.id, {
              offeringId: oferta.id,
              plannedMonth: Number(fecha.slice(5, 7)),
              justification: motivoDelPlan.trim(),
            });
            entroAlPlan = true;
          }
        }
        if (publicar) {
          for (const { oferta } of todas) await publicarYConvocar(oferta.id, oferta.kind);
        } else {
          showToast({
            kind: 'success',
            title:
              todas.length > 1
                ? `${todas.length} fechas creadas en borrador`
                : entroAlPlan
                  ? `Convocatoria creada y agregada al plan ${planVivo?.year}`
                  : 'Convocatoria creada en borrador',
            description: sinPublicar
              ? 'Al publicar el contenido se te ofrece publicarla en el mismo paso.'
              : typeConfig.participatesInPlan
                ? 'Al publicarla se congelan sus proyectados.'
                : 'Publícala cuando esté lista: ahí se cita a quienes la deben.',
          });
        }
      }
      cerrarFormulario();
      await load();
    } catch (error) {
      showToast({
        kind: 'danger',
        title:
          error instanceof ApiError && error.code === 'OFFERING_NOT_EDITABLE'
            ? 'Una convocatoria publicada no se edita: cancelala y programa otra'
            : 'No se pudo guardar la convocatoria',
      });
    } finally {
      setBusy(false);
    }
  };

  /**
   * DEJARLA DISPONIBLE DE UN CLIC.
   *
   * Sin convocatoria no se puede ejecutar NADA: los obligados ven la formacion en sus pendientes
   * con un candado y "todavia no esta abierta". Para una induccion o una pildora —que son de
   * autoservicio y solo necesitan UNA convocatoria permanente que dura años— rellenar el
   * formulario entero era ceremonia pura: no hay fecha, ni lugar, ni instructor, ni cupo que
   * decidir.
   *
   * Crea la convocatoria permanente y la PUBLICA en el mismo acto, porque una convocatoria en
   * borrador deja el candado exactamente igual y el usuario no tiene forma de saberlo.
   */
  const abrirParaTodos = async () => {
    if (!versionId) return;
    setBusy(true);
    try {
      const offering = await createOffering({
        activityVersionId: versionId,
        kind: 'PERMANENT',
        modality: activityModality,
        executedBy: 'PROPIOS',
      });
      const result = await publishOffering(offering.id, {});
      await load();
      showToast({
        kind: 'success',
        title: result.executed ? 'Ya esta disponible' : 'Solicitud enviada a aprobación',
        description: result.executed
          ? 'Quien la tenga exigida puede empezarla cuando quiera.'
          : 'Un administrador debe aprobarla antes de que se abra.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo dejar disponible', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  /**
   * Antes esto era un muro: "primero publica una version". Y sobraba, porque la compuerta de
   * verdad esta al PUBLICAR la convocatoria —ahi es donde se cita a la gente y se congelan los
   * proyectados—, no al crearla. Obligaba a publicar contenido vacio para poder planear el año.
   */
  if (!versionId) {
    return (
      <div className="card">
        <EmptyState
          icon={CalendarDays}
          title="Esta formación todavía no tiene contenido"
          description="Agrega su contenido en la pestana Contenido y vuelve aquí para programarla."
        />
      </div>
    );
  }

  /**
   * Una formacion sin convocatoria PUBLICADA no la puede hacer nadie. Los borradores no cuentan:
   * dejan el candado igual.
   */
  /*
    "TODAVIA NADIE PUEDE HACERLA" SOLO APLICA SI EL CONTENIDO YA ESTA PUBLICADO (2026-09-03).

    Le faltaba esa mitad: con el contenido en borrador salian los DOS avisos a la vez, y el segundo
    decia "el contenido esta publicado" justo debajo del que decia que no lo estaba. Dos frases que
    se contradicen en la misma pantalla, y una de las dos mintiendo.

    Con el contenido en borrador no falta la convocatoria: falta publicar. Eso ya lo dice el aviso
    de arriba.
  */
  const sinAbrir =
    !sinPublicar && rows !== null && !rows.some((row) => row.status === 'PUBLISHED' || row.status === 'IN_PROGRESS');
  /*
    Y CUAL DE LOS TRES CASOS ES (2026-09-04).

    "Sin convocatoria nadie puede empezarla · programa la jornada" se ensenaba igual en los tres, y
    en dos de ellos es falso: la convocatoria existe. Lo reporto el cliente viendola en borrador.

      ninguna    -> falta programarla, que es lo que decia
      BORRADOR   -> ya esta programada; lo que falta es PUBLICARLA
      CANCELADA  -> la que habia se cancelo; hace falta otra

    Mandar a "programar" a quien ya programo es mandarlo a crear una segunda convocatoria para el
    mismo contenido, que es justo el estado que deja `409 OFFERING_NOT_OPEN` (ver RUNBOOK).
  */
  const enBorrador = (rows ?? []).filter((row) => row.status === 'DRAFT');
  const soloCanceladas = (rows ?? []).length > 0 && (rows ?? []).every((row) => row.status === 'CANCELLED');
  /*
    ¿SE HACE EN LINEA? Lo dice la FORMACION y, si no dice nada, su tipo (2026-12-17, #205). Antes
    solo el tipo: una especifica de montacargas que solo se hace en practica presencial abria igual
    la convocatoria sin sesion.
  */
  const esPermanente = seHaceEnLinea(typeConfig, seHaceEnLineaDeLaFormacion);
  const tipoEsSinSesion = typeConfig.defaultOfferingKind === 'PERMANENT';
  const cambiarDondeSeHace = async (valor: boolean) => {
    setCambiandoEnLinea(true);
    try {
      const r = await cambiarEnLinea(activityId, valor === (tipoEsSinSesion) ? null : valor);
      await load();
      onCambioDeFormacion?.();
      showToast(
        valor
          ? { kind: 'success', title: 'Se puede hacer en línea', description: r.seAbrioAhora ? 'Se abrió la convocatoria sin sesión.' : 'Al publicar el contenido se abre la convocatoria sin sesión.' }
          : r.cerradaALosNuevos
            ? { kind: 'success', title: 'Solo en jornadas con fecha', description: r.siguenTerminando > 0 ? `Ya nadie nuevo la empieza en línea. ${r.siguenTerminando === 1 ? 'La persona que ya la empezó puede terminarla' : `Las ${r.siguenTerminando} que ya la empezaron pueden terminarla`}.` : 'Ya nadie la empieza en línea.' }
            : { kind: 'success', title: 'Solo en jornadas con fecha', description: 'No se abrirá ninguna convocatoria sin sesión.' },
      );
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cambiar', description: motivoDelError(error) });
    } finally {
      setCambiandoEnLinea(false);
    }
  };

  /*
    Y EN UNA CAPACITACION DEL PLAN FALTA UN PASO MAS (2026-09-04).

    Publicar la convocatoria no basta: las obligaciones de una capacitacion del plan nacen al
    APROBAR EL PLAN (Decision #76). Antes de eso nadie esta obligado, nadie la ve en sus pendientes
    y no hay a quien convocar — la formacion existe, la jornada existe, y no le llega a nadie.

    Es un estado que el aviso de arriba no cubria, porque ahi la convocatoria SI esta publicada:
    todo se ve correcto y no pasa nada. Lo pregunto el cliente con estas palabras: "programar le
    sale al aprendiz pero no hasta que este aprobado".
  */
  const hayPublicada = (rows ?? []).some((row) => row.status === 'PUBLISHED' || row.status === 'IN_PROGRESS');
  /*
    LA CONVOCATORIA EN LINEA VIVE EN UN SOLO SITIO: la tarjeta (2026-12-17). Salia dos veces —en la
    tarjeta y en la lista— y al pasar a «solo en jornadas» la tarjeta desaparecia mientras la lista
    la seguia enseñando «Publicada» al lado de «no hay convocatoria en linea». Ahora la tarjeta se
    queda mientras exista (abierta o cerrada a nuevos) y la lista solo tiene las jornadas con fecha.
  */
  const sinSesionViva = (rows ?? []).some((row) => row.kind === 'PERMANENT' && (row.status === 'PUBLISHED' || row.status === 'IN_PROGRESS'));
  const conTarjeta = esPermanente || sinSesionViva;
  const filasDeLaLista = conTarjeta ? (rows ?? []).filter((row) => row.kind !== 'PERMANENT') : (rows ?? []);
  const faltaAprobarElPlan =
    typeConfig.participatesInPlan && !sinPublicar && hayPublicada && planDelAno !== null && planDelAno.status === 'DRAFT';

  return (
    <div className="space-y-6">
      <ComoVaLaFormacion
        activityId={activityId}
        recargar={rows?.length ?? 0}
        // Cerrada a nuevos («dejar de ofrecer en linea») ya no es «pueden hacerla en linea».
        haySinSesion={esPermanente && (rows ?? []).some((row) => row.kind === 'PERMANENT' && (row.status === 'PUBLISHED' || row.status === 'IN_PROGRESS'))}
      />
      {/*
        FORMACIONES «SIN SESION» (2026-12-14): su convocatoria la crea la plataforma al publicar. Lo
        que se ve primero es su disponibilidad, no un boton de programar que invita a duplicarla. Lo
        decide el TIPO (Configuracion > Tipos de formacion), no el nombre de la formacion.
      */}
      {/* Una formacion de tipo «sin sesion» que esta solo se hace en jornadas: se dice, y se deshace. */}
      {!esPermanente && !sinSesionViva && (tipoEsSinSesion || seHaceEnLineaDeLaFormacion === false) ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-paper px-4 py-3 text-sm text-ink-700">
          <span>
            <strong className="font-medium text-ink-900">Se hace solo en jornadas con fecha:</strong> no hay convocatoria en línea.
          </span>
          <button
            type="button"
            onClick={() => void cambiarDondeSeHace(true)}
            disabled={cambiandoEnLinea}
            className="focus-ring rounded text-sm font-medium text-info hover:underline"
          >
            Permitir también en línea
          </button>
        </p>
      ) : null}
      {conTarjeta && rows ? (
        <TarjetaDisponibilidad
          onSoloJornadas={() => void cambiarDondeSeHace(false)}
          enLinea={esPermanente}
          onEnLinea={() => void cambiarDondeSeHace(true)}
          activityId={activityId}
          exigeSola={typeConfig.defaultAssignmentMode === 'ON_HIRE'}
          rows={rows} sinPublicar={sinPublicar} versionId={versionId} modality={activityModality} onCambio={load} />
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink-900">Convocatorias</h2>
          <p className="mt-1 text-sm text-ink-500">
            {esPermanente
              ? 'Además de la disponible sin sesión, puedes agregar una jornada con fecha, presencial o en vivo: una bienvenida a un grupo, una práctica con instructor, una charla por videollamada.'
              : 'Cada vez que esta formación se dicta o se abre, es una convocatoria.'}
          </p>
        </div>
        {!creating ? (
          esPermanente ? (
            <Button variant="outline" onClick={abrirJornadaPresencial}>
              <CalendarPlus size={16} />
              Agregar una jornada con fecha
            </Button>
          ) : (
            <Button onClick={() => setCreating(true)}>
              <CalendarPlus size={16} />
              Programar
            </Button>
          )
        ) : null}
      </div>

      {/*
        SE PUEDE PROGRAMAR SIN PUBLICAR, y hay que decir hasta donde llega eso (Decision #77).
        Reservar el sitio en el calendario mientras se arma el contenido es lo normal al planear un
        ano; lo que no se puede es ABRIRLA a la gente. Sin esta linea, alguien programa, se va, y
        descubre el limite al pulsar publicar.
      */}
      {sinPublicar && !esPermanente ? (
        <p className="flex items-start gap-2 rounded-lg border border-line-strong bg-paper px-4 py-3 text-sm text-ink-700">
          <Info size={15} className="mt-0.5 shrink-0 text-ink-500" strokeWidth={2} />
          <span>
            El contenido todavia esta en borrador. Puedes dejar la convocatoria <strong>programada</strong> —queda
            apartada en el calendario— pero no se podra <strong>publicar</strong> hasta que publiques el contenido:
            nadie puede cursar algo que aun puede cambiar.
          </span>
        </p>
      ) : null}

      {/*
        LA TRAMPA DEL CANDADO, dicha donde se resuelve.

        Publicar el contenido NO abre la formacion: sin convocatoria publicada, quien la tiene
        exigida la ve con candado y no puede empezarla. Es el estado roto mas facil de alcanzar
        —publicar y marcharse— y no habia nada en pantalla que lo dijera.
      */}
      {sinAbrir && !esPermanente ? (
        <section className="card border-warn bg-warn-soft p-5">
          <h3 className="font-display text-base font-semibold text-warn">Todavía nadie puede hacerla</h3>
          <p className="mt-1 text-sm text-ink-700">
            El contenido esta publicado, pero a quien la tenga exigida le sale con{' '}
            <strong>candado</strong>.{' '}
            {enBorrador.length > 0 ? (
              <>
                La convocatoria <strong>{enBorrador[0]?.code}</strong> esta en borrador: ya esta programada, lo que
                falta es <strong>publicarla</strong>. Abrela abajo y publicala — no hace falta crear otra.
              </>
            ) : soloCanceladas ? (
              <>
                La convocatoria que habia se <strong>cancelo</strong>, asi que hace falta{' '}
                {esPermanente ? 'volver a dejarla disponible' : 'programar otra jornada'}.
              </>
            ) : esPermanente ? (
              'Esta formación es de autoservicio, así que solo necesita quedar disponible.'
            ) : (
              'Programa la jornada con su fecha, lugar e instructor.'
            )}
            {/*
              Y en una del plan, publicar la convocatoria TAMPOCO basta. Se dice aqui para que no
              se descubra despues, cuando ya se dio todo por hecho.
            */}
            {typeConfig.participatesInPlan && planDelAno?.status === 'DRAFT' ? (
              <>
                {' '}
                Y despues hay que <strong>aprobar el plan de {planDelAno.year}</strong>: las obligaciones de una
                capacitacion del plan nacen ahi, no al publicar.
              </>
            ) : null}
          </p>
          {/* Con una en borrador el atajo seria un error: crearia una SEGUNDA para lo mismo. */}
          {esPermanente && enBorrador.length === 0 ? (
            <Button className="mt-4" onClick={() => void abrirParaTodos()} loading={busy}>
              <CalendarPlus size={16} />
              Dejarla disponible
            </Button>
          ) : null}
          {enBorrador.length > 0 ? (
            <Link
              href={`/convocatorias/${enBorrador[0]?.id}?desde=formacion`}
              className="focus-ring mt-4 inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-medium text-white"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              <CalendarPlus size={16} />
              Abrir {enBorrador[0]?.code} para publicarla
            </Link>
          ) : null}
        </section>
      ) : null}

      {/*
        EL ESTADO QUE NO CUBRIA NINGUN AVISO: todo publicado y el plan sin aprobar.

        Aqui `sinAbrir` es falso —la convocatoria ESTA publicada— asi que la pantalla no decia nada,
        y sin embargo no le llega a nadie: las obligaciones de una capacitacion del plan nacen al
        aprobar el plan. Todo se ve bien y no pasa nada, que es la peor forma de estar roto.
      */}
      {faltaAprobarElPlan && planDelAno ? (
        <section className="card border-warn bg-warn-soft p-5">
          <h3 className="font-display text-base font-semibold text-warn">Falta aprobar el plan</h3>
          <p className="mt-1 text-sm text-ink-700">
            La jornada esta publicada, pero <strong>todavía no le llega a nadie</strong>: las obligaciones de una
            capacitacion del plan nacen al <strong>aprobar el plan de {planDelAno.year}</strong>. Hasta entonces nadie
            la tiene en sus pendientes y no hay a quien convocar.
          </p>
          <Link
            href={`/plan/${planDelAno.id}`}
            className="focus-ring mt-4 inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-medium text-white"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            <CalendarPlus size={16} />
            Abrir el plan de {planDelAno.year}
          </Link>
        </section>
      ) : null}

      {creating ? (
        <section className="card p-6">
          <h3 className="font-display text-base font-semibold text-ink-900">
            {editing ? `Corregir ${editing.code}` : 'Nueva convocatoria'}
          </h3>
          <p className="mb-5 mt-1 text-sm text-ink-500">
            {editing
              ? 'Se corrige mientras esta en borrador. Publicada, solo se ajusta la logistica.'
              : 'Guárdala en borrador, o créala y publícala en un solo paso.'}
          </p>

          <OfferingForm
            value={form}
            onChange={setForm}
            catalogs={catalogs}
            people={people}
            suggestedAreaId={null}
            soloLogistica={editing !== null && editing.status !== 'DRAFT'}
            activityVersionId={versionId}
            activityId={activityId}
            esEdicion={editing !== null}
            sinOpcionSinSesion={esPermanente && editing === null}
            delPlan={typeConfig.participatesInPlan}
            modos={{ citacion: typeConfig.permiteCitacion, abierta: typeConfig.permiteInscripcionAbierta, voluntaria: typeConfig.permiteVoluntaria }}
            borrador={editing?.status === 'DRAFT'}
          />

          {/*
            LA NOVEDAD DEL PLAN, aqui y no en otra pantalla. Solo al CREAR y solo con el plan vivo:
            en borrador el renglon entra solo y pedir un motivo por cada jornada del año seria ruido.
          */}
          {planVivo && !editing ? (
            <div className="mt-4">
              <Field
                htmlFor="prog-motivo"
                label={`Por que entra al plan ${planVivo.year}`}
                required
                hint="El plan ya esta aprobado: una jornada nueva obliga a personas reales y queda en el registro."
              >
                <Textarea
                  id="prog-motivo"
                  rows={2}
                  maxLength={500}
                  value={motivoDelPlan}
                  onChange={(event) => setMotivoDelPlan(event.target.value)}
                  placeholder="Mínimo 10 caracteres"
                />
              </Field>
            </div>
          ) : null}

          {/*
            A QUE PLAN ENTRA, dicho antes de guardar (2026-12-14). Sin esto, que la jornada no
            entrara a ningun plan —no habia plan de ese año, o estaba cerrado— solo se descubria
            despues, mirando el plan vacio.
          */}
          {typeConfig.participatesInPlan && !editing ? (
            planDeLaJornada ? (
              planDeLaJornada.status === 'DRAFT' ? (
                <p className="mt-4 rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">
                  Entra al plan {planDeLaJornada.year}, que está en borrador
                  {form.scheduledDate ? `, en ${monthName(Number(form.scheduledDate.slice(5, 7))).toLowerCase()}` : ''}. Las
                  obligaciones nacen al aprobar el plan.
                </p>
              ) : null
            ) : (
              <p className="mt-4 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
                No hay un plan de {anoDeLaJornada} abierto: esta jornada no entrará a ningún plan ni contará para su
                cumplimiento. Crea el plan de {anoDeLaJornada} en «Plan anual» antes de programarla, o cambia la fecha.
              </p>
            )
          ) : null}

          <div className="mt-4">
            <AsistenteDeConvocatoria
              value={form}
              titulo={editing && editing.status !== 'DRAFT' ? 'Revisión de la jornada' : 'Antes de publicar'}
            />
          </div>
          {planVivo && !editing ? <p className="mt-2 text-xs text-ink-500">Al crearla entra en el plan {planVivo.year}.</p> : null}
          {!editing || editing.status === 'DRAFT' ? (
            <p className="mt-3 text-right text-xs text-ink-500">
              {sinPublicar
                ? 'Queda en borrador. Al publicar el contenido se publica con él.'
                : convocaAlPublicar(form.kind)
                ? 'Publicar también cita a quienes la deben y no están en otra jornada, hasta llenar el cupo.'
                : form.kind === 'HYBRID'
                  ? 'Al publicar, quienes la deben pueden elegirla en sus pendientes.'
                  : 'Al publicar se congelan los proyectados.'}
            </p>
          ) : null}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" onClick={cerrarFormulario} disabled={busy}>
              Cancelar
            </Button>
            <Button
              variant={editing && editing.status !== 'DRAFT' ? 'primary' : 'outline'}
              onClick={() => void submit(false)}
              loading={busy && !publicando}
              disabled={busy || falta.length > 0 || (planVivo !== null && !editing && motivoDelPlan.trim().length < 10)}
            >
              {editing
                ? editing.status === 'DRAFT'
                  ? 'Guardar'
                  : 'Guardar cambios'
                : sinPublicar
                  ? 'Crear borrador'
                  : 'Guardar borrador'}
            </Button>
            {/*
              CON EL CONTENIDO EN BORRADOR NO SE OFRECE «CREAR Y PUBLICAR» (2026-12-17). Prometia publicar y
              solo podia guardar: una jornada no se publica sobre un contenido que todavia puede cambiar.
              Se guarda, y al publicar el contenido se ofrece publicarla con el en el mismo paso.
            */}
            {(editing && editing.status !== 'DRAFT') || sinPublicar ? null : (
              <Button
                onClick={() => void submit(true)}
                loading={busy && publicando}
                disabled={
                  busy ||
                  falta.length > 0 ||
                  bloqueosDeLaConvocatoria(form, hoyEnBogota()).impidePublicar ||
                  (planVivo !== null && !editing && motivoDelPlan.trim().length < 10)
                }
              >
                {editing ? 'Guardar y publicar' : 'Crear y publicar'}
              </Button>
            )}
          </div>
        </section>
      ) : null}

      {!rows ? (
        <Skeleton className="h-48 w-full" />
      ) : filasDeLaLista.length === 0 && !creating ? (
        conTarjeta ? null : (
        <div className="card">
          <EmptyState
            icon={CalendarDays}
            title="Sin programar"
            description="Nadie puede empezar esta formación hasta que exista una convocatoria. Para autoservicio, crea una permanente."
            action={
              <Button onClick={() => setCreating(true)}>
                <CalendarPlus size={16} />
                Programar
              </Button>
            }
          />
        </div>
        )
      ) : (
        <ul className="space-y-2">
          {ordenarPorGrupo(filasDeLaLista).map((offering) => {
            const grupo = grupoDeFechas(filasDeLaLista, offering);
            const encabezado = grupo && grupo[0]?.id === offering.id ? grupo : null;
            return (
            <Fragment key={offering.id}>
            {encabezado ? <EncabezadoDeFechas fechas={encabezado} /> : null}
            <li className={cn('flex items-stretch gap-2', grupo ? 'ml-4 border-l-2 border-line pl-3' : '')}>
              <Link href={`/convocatorias/${offering.id}?desde=formacion`} className="focus-ring card card-hover flex flex-1 items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink-900">
                    {offering.name ? `${offering.name} · ` : ''}
                    {offering.code} · {kindLabel(offering.kind)}
                  </p>
                  <p className="mt-0.5 truncate text-sm text-ink-500">
                    {cuandoEsLaConvocatoria(offering)}
                    {offering.regional ? ` · ${offering.regional.name}` : ''}
                    {offering.location ? ` · ${offering.location}` : ''}
                    {` · ${offering._count.enrollments} inscritos`}
                    {/* Los proyectados congelados solo significan algo en el plan (#207). */}
                    {offering.projectedCount !== null && typeConfig.participatesInPlan ? ` de ${offering.projectedCount} proyectados` : ''}
                  </p>
                  {/*
                    Es EL sitio donde se nota: se acaba de publicar una version desde la pestana de
                    al lado y esta convocatoria sigue entregando la anterior.
                  */}
                  {isOutdatedVersion(offering.activityVersion) &&
                  offering.status !== 'COMPLETED' &&
                  offering.status !== 'CANCELLED' ? (
                    <p className="mt-1 text-xs font-medium text-warn">
                      Entrega la version {offering.activityVersion.versionNumber}. Hay una mas nueva: abrela para
                      actualizarla.
                    </p>
                  ) : null}
                </div>
                <StatusPill
                  kind={offering.status === 'PUBLISHED' ? 'ok' : offering.status === 'DRAFT' ? 'neutral' : 'info'}
                  label={statusLabel(offering.status)}
                />
              </Link>
              {/*
                CORREGIR, que hasta hoy no existia en ninguna pantalla: el `PATCH` estaba en el
                servidor y en el cliente web, sin un solo uso. Equivocarse de instructor obligaba
                a CANCELAR la jornada y crear otra —y eso deja el renglon del plan cancelado—.
              */}
              {/*
                LAS MISMAS ACCIONES QUE EN LA CONVOCATORIA (2026-12-14): desde aqui tambien se
                gestionan las jornadas de esta formacion. Duplicar se hace en el sitio; reprogramar,
                cancelar y eliminar abren la convocatoria con su cajon ya abierto, para que haya un
                solo cajon de cada cosa y no dos que acaben pidiendo cosas distintas.
              */}
              <Popover
                etiqueta={`Más acciones de ${offering.code}`}
                ancho="w-64"
                className="p-1.5"
                botonClassName="focus-ring card flex w-11 shrink-0 items-center justify-center text-ink-500 transition-colors duration-150 hover:text-ink-900"
                boton={() => <MoreVertical size={18} strokeWidth={1.75} aria-hidden="true" />}
              >
                {(cerrar) => (
                  <div role="menu" className="flex flex-col">
                    {/* CORREGIR, dentro del menu (2026-12-14): todas las acciones de la jornada en un sitio. */}
                    {offering.status === 'DRAFT' ? (
                      <AccionDeJornada
                        texto="Corregir"
                        detalle="Es un borrador: se cambia todo, también a quién atiende"
                        onClick={() => {
                          cerrar();
                          void corregir(offering.id);
                        }}
                      />
                    ) : null}
                    {offering.status === 'PUBLISHED' || offering.status === 'IN_PROGRESS' ? (
                      <AccionDeJornada
                        texto="Reprogramar"
                        detalle="Fecha, lugar, quién la dicta, horas o cupo, sin desconvocar a nadie"
                        onClick={() => {
                          cerrar();
                          router.push(`/convocatorias/${offering.id}?desde=formacion&accion=reprogramar`);
                        }}
                      />
                    ) : null}
                    <AccionDeJornada
                      texto="Duplicar"
                      detalle="Una copia en borrador, sin el acotamiento"
                      onClick={() => {
                        cerrar();
                        void duplicar(offering.id);
                      }}
                    />
                    {offering.status === 'DRAFT' ? (
                      <AccionDeJornada
                        texto="Eliminar"
                        detalle="Es un borrador: no citó a nadie"
                        peligro
                        onClick={() => {
                          cerrar();
                          router.push(`/convocatorias/${offering.id}?desde=formacion&accion=eliminar`);
                        }}
                      />
                    ) : offering.status !== 'CANCELLED' && offering.status !== 'COMPLETED' ? (
                      <AccionDeJornada
                        texto="Cancelar"
                        detalle="No se va a dictar: retira a los citados, con motivo"
                        peligro
                        onClick={() => {
                          cerrar();
                          router.push(`/convocatorias/${offering.id}?desde=formacion&accion=cancelar`);
                        }}
                      />
                    ) : null}
                  </div>
                )}
              </Popover>
            </li>
            </Fragment>
            );
          })}
        </ul>
      )}
    </div>
  );
}
/** Una fila del menu de una jornada: que hace y para que sirve. */
function AccionDeJornada({
  texto,
  detalle,
  peligro = false,
  onClick,
}: {
  texto: string;
  detalle: string;
  peligro?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        'focus-ring rounded-lg px-3 py-2.5 text-left transition-colors duration-150',
        peligro ? 'hover:bg-danger-soft' : 'hover:bg-paper',
      )}
    >
      <span className={cn('block text-sm font-medium', peligro ? 'text-danger' : 'text-ink-900')}>{texto}</span>
      <span className="block text-xs text-ink-500">{detalle}</span>
    </button>
  );
}

/** El rotulo dice COMO entra la gente. Nunca "autoservicio" a secas: suena a opcional y no lo es. */
function kindLabel(kind: OfferingKind): string {
  return NOMBRE_DE_LA_FORMA[kind];
}

function statusLabel(status: string): string {
  const map: Record<string, string> = {
    DRAFT: 'BORRADOR',
    PUBLISHED: 'PUBLICADA',
    IN_PROGRESS: 'EN CURSO',
    COMPLETED: 'COMPLETADA',
    CANCELLED: 'CANCELADA',
  };
  return map[status] ?? status;
}

/*
  FECHAS PARA ELEGIR, AGRUPADAS (2026-12-14, pedido del cliente). Las fechas para elegir con el mismo
  grupo (alcance, o sede si no tiene) son UNA oferta en varias fechas: se pintan juntas, bajo un
  encabezado que dice cuantos se apuntaron y cuantos faltan por elegir, en vez de tres filas que
  repiten «30 proyectados» y obligan a sumar a ojo. Es solo la vista: no hay entidad nueva.
*/
function claveDeGrupo(offering: OfferingListItem): string | null {
  if (offering.kind !== 'HYBRID' || offering.status === 'CANCELLED') return null;
  return `${offering.audienceId ?? `sede:${offering.regional?.id ?? 'todas'}`}`;
}

const momento = (row: OfferingListItem) => `${row.scheduledDate?.slice(0, 10) ?? ''} ${row.startTime ?? ''}`;
const diasEntre = (a: string, b: string) => Math.abs(new Date(b).getTime() - new Date(a).getTime()) / 86_400_000;

/**
 * Los grupos de fechas: misma clave y fechas CERCANAS. Si entre una fecha y la siguiente hay mas de
 * 30 dias, es otra campaña (la de agosto y la de octubre no son la misma oferta) y abre otro grupo.
 */
function gruposDeFechas(rows: OfferingListItem[]): OfferingListItem[][] {
  const porClave = new Map<string, OfferingListItem[]>();
  for (const row of rows) {
    const clave = claveDeGrupo(row);
    if (clave) porClave.set(clave, [...(porClave.get(clave) ?? []), row]);
  }
  const grupos: OfferingListItem[][] = [];
  for (const miembros of porClave.values()) {
    const ordenados = [...miembros].sort((a, b) => momento(a).localeCompare(momento(b)));
    let actual: OfferingListItem[] = [];
    for (const row of ordenados) {
      const anterior = actual[actual.length - 1];
      if (anterior && anterior.scheduledDate && row.scheduledDate && diasEntre(anterior.scheduledDate, row.scheduledDate) > 30) {
        grupos.push(actual);
        actual = [];
      }
      actual.push(row);
    }
    if (actual.length) grupos.push(actual);
  }
  return grupos.filter((grupo) => grupo.length > 1);
}

function grupoDeFechas(rows: OfferingListItem[], offering: OfferingListItem): OfferingListItem[] | null {
  return gruposDeFechas(rows).find((grupo) => grupo.some((row) => row.id === offering.id)) ?? null;
}

/** Junta los miembros de cada grupo donde aparece el primero, sin mover lo demas. */
function ordenarPorGrupo(rows: OfferingListItem[]): OfferingListItem[] {
  const grupos = gruposDeFechas(rows);
  const vistos = new Set<string>();
  const salida: OfferingListItem[] = [];
  for (const row of rows) {
    if (vistos.has(row.id)) continue;
    const grupo = grupos.find((g) => g.some((miembro) => miembro.id === row.id)) ?? [row];
    for (const miembro of grupo) {
      vistos.add(miembro.id);
      salida.push(miembro);
    }
  }
  return salida;
}

function EncabezadoDeFechas({ fechas }: { fechas: OfferingListItem[] }) {
  const grupo = Math.max(0, ...fechas.map((fecha) => fecha.projectedCount ?? 0));
  const apuntados = fechas.reduce((suma, fecha) => suma + fecha._count.enrollments, 0);
  const sinElegir = Math.max(0, grupo - apuntados);
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-2 pt-2">
      <p className="text-sm font-semibold text-ink-900">
        Fechas para elegir · {fechas.length} fechas
        <span className="ml-2 text-xs font-normal text-ink-500">el mismo grupo{grupo ? ` de ${grupo} personas` : ''}</span>
      </p>
      <p className="text-xs text-ink-700">
        {apuntados} {apuntados === 1 ? 'apuntada' : 'apuntadas'}
        {grupo ? ` · ${sinElegir} sin elegir` : ''}
      </p>
    </li>
  );
}

