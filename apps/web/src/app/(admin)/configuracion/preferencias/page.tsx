'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { uploadMedia } from '@/lib/catalog-api';
import { useMediaUrl } from '@/lib/use-media-url';
import { avisarMarcaNueva } from '@/components/providers/tenant-provider';
import { Button } from '@/components/ui/button';
import { ColorField } from '@/components/ui/color-field';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import {
  getTenantBranding,
  getTenantSettings,
  putTenantBranding,
  putTenantSettings,
  type TenantBrandingSettings,
  type TenantSettings,
} from '@/lib/admin-api';
import { motivoDelError } from '@/lib/api';

/**
 * Preferencias del tenant: reglas academicas (nota minima, intentos) y marca (colores, nombre).
 * Recordatorio visible: cambiar la nota minima NO reinterpreta evaluaciones ya presentadas
 * (la version publicada congela su snapshot — Decision #27).
 */
export default function PreferenciasPage() {
  const { showToast } = useToast();
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [branding, setBranding] = useState<TenantBrandingSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);

  useEffect(() => {
    void getTenantSettings().then((r) => setSettings(r.settings)).catch((error: unknown) => showToast({ kind: 'danger', title: 'No se pudieron cargar las preferencias', description: motivoDelError(error) }));
    void getTenantBranding().then((r) => setBranding(r.branding)).catch(() => undefined);
  }, [showToast]);

  const saveSettings = async () => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const r = await putTenantSettings(settings);
      setSettings(r.settings);
      showToast({ kind: 'success', title: 'Preferencias guardadas' });
    } catch {
      showToast({ kind: 'danger', title: 'No se pudieron guardar las preferencias', description: 'Revisa los valores.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const saveBranding = async () => {
    if (!branding) return;
    setSavingBranding(true);
    try {
      const r = await putTenantBranding(branding);
      setBranding(r.branding);
      // La marca entera de inmediato —colores, nombre y logo en la barra—: se VE sin recargar.
      avisarMarcaNueva({ ...r.branding, logoKey: r.branding.logoKey });
      showToast({ kind: 'success', title: 'Marca actualizada' });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo guardar la marca', description: motivoDelError(error) });
    } finally {
      setSavingBranding(false);
    }
  };

  const num = (v: string, min: number, max: number, fallback: number): number => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fallback;
  };

  return (
    <div className="max-w-3xl">
      <Link href="/configuracion" className="focus-ring mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-700">
        <ArrowLeft size={14} />
        Configuración
      </Link>
      <h1 className="font-display text-[28px] font-semibold text-ink-900">Preferencias y marca</h1>
      <p className="mt-1 text-sm text-ink-500">Reglas del negocio y identidad visual de la empresa en la plataforma.</p>

      <section className="card mt-6 p-6">
        <h2 className="font-display text-lg font-semibold">Reglas académicas</h2>
        <p className="mb-4 mt-1 text-sm text-ink-500">
          Valores por defecto para las formaciones nuevas. Cada formación puede ajustarlos, y la versión publicada
          congela su copia: <strong className="font-medium text-ink-700">cambiar esto no reinterpreta lo ya presentado</strong>.
        </p>
        {!settings ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="pref-score"
              label="Nota mínima de aprobación (%)"
              hint="Transprensa exige 90."
              ayuda="Por debajo de esta nota la evaluación queda REPROBADA: la formación no se da por cumplida y no se emite constancia. Solo rige para las formaciones que se publiquen a partir de ahora — las publicadas llevan dentro la nota que tenían el día que se publicaron, para que un examen presentado el año pasado no cambie de resultado hoy."
            >
              <Input
                id="pref-score"
                type="number"
                min={1}
                max={100}
                value={settings.passingScoreDefault}
                onChange={(e) => setSettings({ ...settings, passingScoreDefault: num(e.target.value, 1, 100, 90) })}
              />
            </Field>
            {/*
              Cuanto hay que ver de un video para darlo por visto. Vive aqui y no clavado en el
              codigo porque no es lo mismo un procedimiento de SST —donde la empresa puede exigir
              el video entero— que una pildora cuyos ultimos segundos son creditos. Una formacion
              concreta puede pedir otra cosa; esto es lo que rige cuando no lo hace.
            */}
            <Field
              htmlFor="pref-watch"
              label="Mínimo de video visto (%)"
              hint="Se cuentan los segundos distintos reproducidos: adelantar no suma."
              ayuda="Es lo que hay que ver de un video para darlo por visto. Al 100% se exige el video entero, créditos incluidos; al 80% se acepta que los últimos segundos no aporten. Si no se llega, la pieza queda sin completar y la formación no cierra."
            >
              <Input
                id="pref-watch"
                type="number"
                min={50}
                max={100}
                value={settings.minWatchPctDefault}
                onChange={(e) => setSettings({ ...settings, minWatchPctDefault: num(e.target.value, 50, 100, 90) })}
              />
            </Field>
            <Field
              htmlFor="pref-attempts"
              label="Intentos máximos de evaluación"
              hint="Al agotarlos hace falta desbloquear a mano."
              ayuda="Cuántas veces puede presentar cada persona la misma evaluación. Al agotarlos queda BLOQUEADA: no puede volver a intentarlo hasta que alguien con permiso la desbloquee, y eso queda registrado. Ponerlo en 1 significa que un error de conexión a mitad del examen deja a esa persona esperando a que la desbloqueen."
            >
              <Input
                id="pref-attempts"
                type="number"
                min={1}
                max={10}
                value={settings.maxAttemptsDefault}
                onChange={(e) => setSettings({ ...settings, maxAttemptsDefault: num(e.target.value, 1, 10, 3) })}
              />
            </Field>
            <Field
              htmlFor="pref-wait"
              label="Espera entre intentos (horas)"
              hint="0 = sin espera."
              ayuda="Cuánto tiene que pasar antes de poder repetir la evaluación. Existe para que el segundo intento no sea el mismo examen contestado a ojo dos minutos después; con 24 horas, entre uno y otro cabe volver a estudiar."
            >
              <Input
                id="pref-wait"
                type="number"
                min={0}
                max={720}
                value={settings.retryWaitHours}
                onChange={(e) => setSettings({ ...settings, retryWaitHours: num(e.target.value, 0, 720, 0) })}
              />
            </Field>
            <Field
              htmlFor="pref-qr"
              label="Código QR de asistencia"
              hint="Quien abre la sesión puede elegir el otro."
              ayuda="Cambia cada 90 segundos: para proyectarlo en la sala; una foto enviada a quien no está deja de servir enseguida. Fijo el día de la jornada: para imprimirlo en la puerta o compartir el enlace, incluso desde antes; marca solo ese día, hasta las 11:59 p. m., o hasta cerrar la sesión o la convocatoria. En los dos casos solo pueden marcarse las personas citadas a esa jornada, y queda la hora exacta de cada marca."
            >
              <Select
                id="pref-qr"
                value={settings.asistenciaQrPorDefecto ?? 'ROTATIVO'}
                onChange={(e) =>
                  setSettings({ ...settings, asistenciaQrPorDefecto: e.target.value === 'FIJO' ? 'FIJO' : 'ROTATIVO' })
                }
              >
                <option value="ROTATIVO">Cambia cada 90 segundos</option>
                <option value="FIJO">Fijo el día de la jornada</option>
              </Select>
            </Field>
            <Field
              htmlFor="pref-efficacy"
              label="Evaluación de eficacia a los (días)"
              hint="El jefe la responde pasado este plazo."
              ayuda="La eficacia mide si la formación cambió algo en el puesto, y por eso no se pregunta el mismo día: se le pide al jefe pasados estos días. Solo aplica a las formaciones marcadas para medir eficacia, que son la excepción y no la regla."
            >
              <Input
                id="pref-efficacy"
                type="number"
                min={1}
                max={180}
                value={settings.efficacyDaysDefault}
                onChange={(e) => setSettings({ ...settings, efficacyDaysDefault: num(e.target.value, 1, 180, 30) })}
              />
            </Field>
            <Field
              htmlFor="pref-desempeno"
              label="Recordar el ciclo de desempeño (días antes)"
              hint="Solo a quien no ha respondido, y una vez. 0 = sin recordatorio."
              ayuda="Cuántos días antes de que cierre el ciclo se le recuerda a quien todavía no ha entregado sus evaluaciones. En una campaña de seis semanas, tres días llegan tarde; en una de dos, avisar con diez es avisar el primer día."
            >
              <Input
                id="pref-desempeno"
                type="number"
                min={0}
                max={30}
                value={settings.performanceReminderDays}
                onChange={(e) => setSettings({ ...settings, performanceReminderDays: num(e.target.value, 0, 30, 3) })}
              />
            </Field>
            <Field
              htmlFor="pref-vencimientos"
              label="Avisar de lo que vence (días antes)"
              hint="Un aviso semanal en la bandeja, los lunes, a quien puede ver Reportes. 0 = sin aviso."
              ayuda="Lo que se tarda en conseguir un cupo de alturas con la ARL no se parece a lo que se tarda en programar una charla propia: avisar con quince días de algo que necesita dos meses de gestión es avisar tarde. Va a la bandeja de la plataforma, nunca por correo."
            >
              <Input
                id="pref-vencimientos"
                type="number"
                min={0}
                max={180}
                value={settings.expirationDigestDays}
                onChange={(e) => setSettings({ ...settings, expirationDigestDays: num(e.target.value, 0, 180, 45) })}
              />
            </Field>
            <Field
              htmlFor="pref-escalones"
              label="Escalones de repaso (días)"
              hint={`Hoy: falla → vuelve en ${settings.reviewIntervalsDays[0]} día${settings.reviewIntervalsDays[0] === 1 ? '' : 's'}; acertar la aleja hasta ${settings.reviewIntervalsDays[settings.reviewIntervalsDays.length - 1]}.`}
              ayuda="Cuando alguien falla una pregunta, vuelve a aparecer en el primer número de días; si la acierta, sube al siguiente escalón (se aleja); si la vuelve a fallar, retrocede uno (nunca al principio de golpe). Acertar en el último escalón la da por dominada. Sepáralos con comas, de menor a mayor — cada uno tiene que tardar más días que el anterior. Entre 2 y 8 escalones, cada uno de 1 a 365 días. Una empresa que forma en algo crítico puede querer que una falla vuelva al día siguiente y machaque una semana entera; otra puede preferir un ciclo más relajado."
            >
              <EscalonesRepasoInput
                value={settings.reviewIntervalsDays}
                onChange={(reviewIntervalsDays) => setSettings({ ...settings, reviewIntervalsDays })}
                onInvalido={(mensaje) => showToast({ kind: 'danger', title: 'Escalones de repaso', description: mensaje })}
              />
            </Field>
            <Field
              htmlFor="pref-repaso"
              label="Avisar de repaso pendiente (mínimo de preguntas)"
              hint="Un aviso a la persona en su bandeja, nombrando el tema donde más falla. 0 = sin aviso."
              ayuda="El repaso reaparece cuando fallas una pregunta, según los escalones de arriba. Este número dice a partir de cuántas preguntas vencidas se avisa: con una sola no vale la pena interrumpir, pero con varias juntas sí. El aviso dice el tema con más preguntas pendientes, no solo el número."
            >
              <Input
                id="pref-repaso"
                type="number"
                min={0}
                max={20}
                value={settings.reviewDigestMinDue}
                onChange={(e) => setSettings({ ...settings, reviewDigestMinDue: num(e.target.value, 0, 20, 3) })}
              />
            </Field>
            <Field
              htmlFor="pref-pills"
              label="Píldoras por semana"
              hint="Cadencia gobernada por el sistema (2-3 recomendado)."
              ayuda="Cuántas píldoras como máximo se le ofrecen a una persona en una semana, aunque tenga diez pendientes. Es lo que impide que estrenar el catálogo le caiga encima a todo el mundo de golpe: lo que sobra espera a la semana siguiente."
            >
              <Input
                id="pref-pills"
                type="number"
                min={1}
                max={7}
                value={settings.pillCadencePerWeek}
                onChange={(e) => setSettings({ ...settings, pillCadencePerWeek: num(e.target.value, 1, 7, 3) })}
              />
            </Field>
            <Field
              htmlFor="pref-cap"
              label="Tope de notificaciones por semana"
              hint="Por persona, no por empresa."
              ayuda="El máximo de avisos que recibe una persona en una semana. Pasado el tope se dejan de enviar: más vale que se pierda el quinto recordatorio a que la gente aprenda a ignorarlos todos, incluido el que traía una habilitación por vencer."
            >
              <Input
                id="pref-cap"
                type="number"
                min={1}
                max={21}
                value={settings.notificationWeeklyCap}
                onChange={(e) => setSettings({ ...settings, notificationWeeklyCap: num(e.target.value, 1, 21, 5) })}
              />
            </Field>
            <Field
              htmlFor="pref-citar"
              label="Citar automáticamente: revisar cada"
              hint="Horas. 1 = cada hora."
              ayuda="En las jornadas con citación que tienen marcado «Citar automáticamente», la plataforma revisa quién empezó a deberla después de publicarla (un ingreso nuevo, un cambio de cargo) y lo cita, si la jornada no ha pasado y hay cupo. Aquí se decide cada cuánto se hace esa revisión."
            >
              <Input
                id="pref-citar"
                type="number"
                min={1}
                max={24}
                value={settings.citarNuevosCadaHoras ?? 1}
                onChange={(e) => setSettings({ ...settings, citarNuevosCadaHoras: num(e.target.value, 1, 24, 1) })}
              />
            </Field>
            <Field
              htmlFor="pref-aviso-jornada"
              label="Aviso «no tengo jornada»: uno cada"
              hint="Días, por persona y formación."
              ayuda="Quien debe una formación y no tiene jornada a la que ir puede avisar desde su tarjeta; le llega al responsable de la formación. Aquí se decide cada cuántos días puede volver a avisar por la misma formación, para que la bandeja del responsable no se llene."
            >
              <Input
                id="pref-aviso-jornada"
                type="number"
                min={1}
                max={30}
                value={settings.avisoSinJornadaDias ?? 3}
                onChange={(e) => setSettings({ ...settings, avisoSinJornadaDias: num(e.target.value, 1, 30, 3) })}
              />
            </Field>
          </div>
        )}
        <div className="mt-5 flex justify-end">
          <Button onClick={saveSettings} loading={savingSettings} disabled={!settings}>
            Guardar preferencias
          </Button>
        </div>
      </section>

      {/*
        A QUIEN ACUDE QUIEN NO PUEDE ENTRAR (Decision #97).

        Va aqui y no en el codigo porque cambia por empresa: en una lo lleva SST, en otra sistemas,
        en otra la persona que hace nomina. Lo que se escriba sale tal cual en la pantalla de
        ingreso, debajo de "No puedo entrar".

        Si se deja vacio no queda un hueco: sale nuestro contacto de plataforma. Funciona, pero es
        el camino largo —nosotros no podemos restablecer la contrasena de alguien de esta empresa
        sin pedirsela antes a esta empresa—, y por eso conviene llenarlo.
      */}
      <section className="card mt-6 p-6">
        <h2 className="font-display text-lg font-semibold">Ayuda para entrar</h2>
        <p className="mb-4 mt-1 text-sm text-ink-500">
          Lo que ve alguien de la empresa que abre &quot;No puedo entrar&quot; en la pantalla de ingreso.
        </p>

        {/*
          LA ADVERTENCIA VA ARRIBA, antes de los campos, no debajo en letra pequeña: es lo que
          cambia lo que la persona escribe. La pantalla de ingreso esta abierta a internet —no
          puede pedir sesion a quien todavia no ha entrado—, asi que esto lo lee cualquiera que
          conozca la direccion. Un area y una extension es informacion de la empresa; el movil
          personal de alguien no lo es.
        */}
        <p className="mb-5 rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-3 text-sm leading-relaxed text-ink-700">
          Esto se ve <strong>sin haber iniciado sesión</strong>. Pon un contacto del area (un correo
          corporativo, una extension), nunca el numero personal de nadie.
        </p>

        {!settings ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="sup-name"
              label="Área o cargo que atiende"
              hint="Un cargo, no un nombre propio: la persona cambia, el cargo se queda."
            >
              <Input
                id="sup-name"
                maxLength={120}
                placeholder="Coordinacion de SST"
                value={settings.support.contactName}
                onChange={(e) => setSettings({ ...settings, support: { ...settings.support, contactName: e.target.value } })}
              />
            </Field>

            <Field htmlFor="sup-email" label="Correo de contacto">
              <Input
                id="sup-email"
                type="email"
                maxLength={160}
                placeholder="sst@empresa.com"
                value={settings.support.contactEmail}
                onChange={(e) => setSettings({ ...settings, support: { ...settings.support, contactEmail: e.target.value } })}
              />
            </Field>

            <Field htmlFor="sup-phone" label="Teléfono o extensión">
              <Input
                id="sup-phone"
                maxLength={60}
                placeholder="(604) 000 0000 ext. 120"
                value={settings.support.contactPhone}
                onChange={(e) => setSettings({ ...settings, support: { ...settings.support, contactPhone: e.target.value } })}
              />
            </Field>

            <Field
              htmlFor="sup-note"
              label="Nota (opcional)"
              hint="Horario de atención, por ejemplo. Sale debajo del contacto."
            >
              <Input
                id="sup-note"
                maxLength={300}
                placeholder="Lunes a viernes, 7:00 a 17:00"
                value={settings.support.note}
                onChange={(e) => setSettings({ ...settings, support: { ...settings.support, note: e.target.value } })}
              />
            </Field>
          </div>
        )}

        <p className="mt-4 text-sm leading-relaxed text-ink-500">
          Quien tenga el permiso de gestionar usuarios recibe ademas un aviso en su bandeja cada vez
          que alguien pulsa &quot;Avisar a quien administra&quot; en esa pantalla.
        </p>

        <div className="mt-5 flex justify-end">
          <Button onClick={saveSettings} loading={savingSettings} disabled={!settings}>
            Guardar contacto
          </Button>
        </div>
      </section>

      <section className="card mt-6 p-6">
        <h2 className="font-display text-lg font-semibold">Marca</h2>
        <p className="mb-4 mt-1 text-sm text-ink-500">
          El color del tenant se aplica a botones, enlaces y progreso. La estructura (fondos, textos) es de la
          plataforma y garantiza legibilidad.
        </p>
        {!branding ? (
          <Skeleton className="h-28 w-full" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            {/*
              EL LOGO SE SUBE, no se pega un enlace (Decision #96). Un enlace a un archivo que vive
              en otro sitio se rompe el dia que alguien mueve esa carpeta, y entonces la pantalla de
              ingreso de la empresa aparece sin marca sin que nadie sepa por que. Subido, el archivo
              es nuestro y se sirve firmado como el resto de medios.
            */}
            <LogoDeLaMarca
              logoKey={branding.logoKey}
              nombre={branding.companyDisplayName}
              primario={branding.primaryColor}
              onChange={(logoKey) => setBranding({ ...branding, logoKey })}
            />
            <div className="grid gap-4">
            <Field htmlFor="brand-name" label="Nombre visible de la empresa">
              <Input
                id="brand-name"
                value={branding.companyDisplayName}
                maxLength={120}
                onChange={(e) => setBranding({ ...branding, companyDisplayName: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field htmlFor="brand-primary" label="Color primario">
                <ColorField
                  id="brand-primary"
                  value={branding.primaryColor}
                  onChange={(primaryColor) => setBranding({ ...branding, primaryColor })}
                />
              </Field>
              <Field htmlFor="brand-accent" label="Color de acento">
                <ColorField
                  id="brand-accent"
                  value={branding.accentColor}
                  onChange={(accentColor) => setBranding({ ...branding, accentColor })}
                />
              </Field>
            </div>
            </div>
          </div>
        )}
        <div className="mt-5 flex justify-end">
          <Button onClick={saveBranding} loading={savingBranding} disabled={!branding}>
            Guardar marca
          </Button>
        </div>
      </section>
    </div>
  );
}

/**
 * LOS ESCALONES DE REPASO, como texto separado por comas.
 *
 * No hay un editor de "N campos" porque N cambia — de 2 a 8 escalones — y un boton de
 * agregar/quitar fila para algo que se edita una vez cada mucho tiempo es mas ceremonia que la
 * tarea merece. Texto libre con validacion al escribir es lo que ya usa el resto de esta pantalla
 * para numeros sueltos (`num()`); aqui es una LISTA, asi que la validacion es mas que "es un
 * numero": tiene que ser creciente, con 2 a 8 pasos, cada uno de 1 a 365 dias.
 *
 * SOLO SE PROPAGA HACIA ARRIBA (`onChange`) CUANDO ES VALIDO. Mientras la persona esta escribiendo
 * "1, 2, 7, 1" a medio terminar el ultimo numero, no tiene sentido intentar guardar eso ni marcar
 * error todavia — se corrige solo al terminar de escribir. El error se avisa en el blur, que es
 * cuando de verdad se sabe si la persona ya termino.
 */
function EscalonesRepasoInput({
  value,
  onChange,
  onInvalido,
}: {
  value: number[];
  onChange: (escalones: number[]) => void;
  onInvalido: (mensaje: string) => void;
}) {
  const [texto, setTexto] = useState(value.join(', '));

  // Si el padre recibe un valor nuevo por fuera (recarga, u otro campo que reinicia todo el
  // objeto de settings), el texto se sincroniza — pero NUNCA mientras la persona esta escribiendo,
  // o cada tecla se pelearia con su propio cursor.
  const valorPrevio = useRef(value);
  useEffect(() => {
    if (valorPrevio.current !== value) {
      valorPrevio.current = value;
      setTexto(value.join(', '));
    }
  }, [value]);

  function validar(crudo: string): number[] | string {
    const partes = crudo
      .split(',')
      .map((parte) => parte.trim())
      .filter((parte) => parte.length > 0);

    if (partes.length < 2) return 'Hacen falta al menos 2 escalones.';
    if (partes.length > 8) return 'Como mucho 8 escalones: mas que eso no se distingue al mirarlo.';

    const numeros: number[] = [];
    for (const parte of partes) {
      const n = Number(parte);
      if (!Number.isInteger(n) || n < 1 || n > 365) return `"${parte}" no es un número entero de 1 a 365 días.`;
      numeros.push(n);
    }
    for (let i = 1; i < numeros.length; i += 1) {
      if ((numeros[i] as number) <= (numeros[i - 1] as number)) {
        return `Cada escalón debe tardar más días que el anterior (falló en "${numeros[i - 1]}, ${numeros[i]}").`;
      }
    }
    return numeros;
  }

  function alTerminar() {
    const resultado = validar(texto);
    if (typeof resultado === 'string') {
      onInvalido(resultado);
      setTexto(value.join(', ')); // se revierte al ultimo valor bueno: no se deja a medio romper
      return;
    }
    valorPrevio.current = resultado;
    setTexto(resultado.join(', '));
    onChange(resultado);
  }

  return (
    <Input
      id="pref-escalones"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={alTerminar}
      placeholder="1, 2, 7, 14, 30"
    />
  );
}

/**
 * EL LOGO DE LA EMPRESA: se sube el archivo y se guarda su clave.
 *
 * Se sube al mismo almacen que el resto de medios —con validacion de tipo real por magic bytes— y
 * se sirve con URL firmada. NO se acepta un enlace externo: se rompe el dia que alguien mueve esa
 * carpeta, y el sintoma es la pantalla de ingreso de la empresa sin marca y sin explicacion.
 *
 * Se ve donde de verdad importa —el ingreso— asi que la vista previa se pinta sobre el color
 * primario, que es el fondo que va a tener alli. Sobre blanco, un logo blanco parece que falta.
 */
function LogoDeLaMarca({
  logoKey,
  nombre,
  primario,
  onChange,
}: {
  logoKey: string | null;
  nombre: string;
  primario: string;
  onChange: (logoKey: string | null) => void;
}) {
  const { showToast } = useToast();
  const url = useMediaUrl(logoKey);
  const [subiendo, setSubiendo] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  return (
    <div className="w-40 shrink-0">
      <p className="mb-1.5 text-sm font-medium text-ink-700">Logo</p>
      <div
        className="flex h-28 w-full items-center justify-center rounded-xl border border-line p-3"
        style={{ backgroundColor: primario }}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={nombre} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-xs text-white/60">Sin logo</span>
        )}
      </div>
      <div className="mt-2 flex gap-1.5">
        <Button variant="outline" size="sm" loading={subiendo} onClick={() => input.current?.click()}>
          {logoKey ? 'Cambiar' : 'Subir'}
        </Button>
        {logoKey ? (
          <Button variant="ghost" size="sm" className="text-danger" onClick={() => onChange(null)}>
            Quitar
          </Button>
        ) : null}
      </div>
      <p className="mt-1.5 text-[11px] leading-tight text-ink-300">PNG o SVG con fondo transparente.</p>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setSubiendo(true);
          try {
            const subido = await uploadMedia(file, 'logo');
            onChange(subido.storageKey);
            showToast({ kind: 'success', title: 'Logo subido', description: 'Pulsa "Guardar marca" para aplicarlo.' });
          } catch (error) {
            showToast({ kind: 'danger', title: 'No se pudo subir el logo', description: motivoDelError(error) });
          } finally {
            setSubiendo(false);
          }
        }}
      />
    </div>
  );
}
