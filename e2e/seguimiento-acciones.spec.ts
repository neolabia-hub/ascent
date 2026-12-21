import { expect, test, type APIRequestContext } from '@playwright/test';
import { E2E_DOCUMENT, E2E_PASSWORD, TENANT_SLUG, loginAsAdmin, unique } from './helpers';

/**
 * ACCIONES POR PERSONA EN SEGUIMIENTO (2026-12-20, Decision #218).
 *
 * Dentro de una formación, en Seguimiento, cada fila tiene su menú de acciones y se puede marcar a
 * varias para eximirlas de una vez. Lo que fija esta prueba, por la pantalla:
 *  1. eximir a una persona desde el menú de su fila: queda «Eximida»;
 *  2. «Seleccionar» (la eximida no lleva casilla), marcar a otra y «Citar a otra jornada» creando una
 *     jornada nueva desde la misma ventana.
 */

const API = process.env.E2E_API_URL ?? 'http://localhost:3002/v1';

async function montar(request: APIRequestContext, suffix: string) {
  const login = await request.post(`${API}/auth/login`, {
    data: { tenantSlug: TENANT_SLUG, identifier: E2E_DOCUMENT, password: E2E_PASSWORD },
  });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const auth = { Authorization: `Bearer ${accessToken}` };
  const get = async (ruta: string) => (await request.get(`${API}${ruta}`, { headers: auth })).json();
  const post = async (ruta: string, data: unknown) => (await request.post(`${API}${ruta}`, { headers: auth, data })).json();

  const tipos = (await get('/catalogs/activity-types')) as Array<{ id: string; code: string }>;
  const extra = tipos.find((t) => t.code === 'EXTRA');
  const lista = (await get(`/activities?activityTypeId=${extra?.id}&active=true&pageSize=100`)) as {
    items: Array<{ id: string; name: string; currentVersionId: string | null }>;
  };
  const actividad = lista.items.find((a) => a.currentVersionId);
  test.skip(!actividad, 'no hay ninguna capacitacion extraordinaria publicada en esta base');

  const cargos = (await get('/catalogs/job-titles')) as Array<{ id: string; active: boolean }>;
  const area = (await post('/catalogs/areas', { code: `SEGACC_${suffix}`, name: `Seguimiento acciones ${suffix}` })) as { id: string };
  const personas: Array<{ id: string; documento: string; nombre: string }> = [];
  for (const n of [1, 2]) {
    const documento = `SA${n}${suffix}`;
    const nombre = `Acciones${n} Seguimiento ${suffix}`;
    const alta = (await post('/users', { documentNumber: documento, fullName: nombre, jobTitleId: cargos.find((c) => c.active)?.id, areaId: area.id })) as {
      id?: string;
      user?: { id: string };
    };
    personas.push({ id: alta.id ?? alta.user?.id ?? '', documento, nombre });
  }
  await post('/assignments', { targetType: 'ACTIVITY', targetId: actividad?.id, userIds: personas.map((p) => p.id), dueAt: '2031-12-31' });
  return { activityId: actividad?.id ?? '', personas };
}

test('Seguimiento: eximir desde el menú de la fila y marcando a varias', async ({ page, request }) => {
  const suffix = unique();
  const { activityId, personas } = await montar(request, suffix);
  await loginAsAdmin(page);
  await page.goto(`/reportes?formacion=${activityId}`);

  const buscar = page.getByPlaceholder('Buscar por nombre, cedula o area');
  await buscar.fill(suffix);
  const fila = (nombre: string) => page.getByRole('row').filter({ hasText: nombre });
  await expect(fila(personas[0].nombre)).toBeVisible({ timeout: 20_000 });
  await expect(fila(personas[1].nombre)).toBeVisible();

  // 1. Desde el menú de la fila.
  await page.getByRole('button', { name: `Acciones sobre ${personas[0].nombre}` }).click();
  await page.getByRole('menuitem', { name: /Eximir/ }).click();
  await page.getByRole('dialog').getByLabel('Motivo').fill('Prueba de eximir desde Seguimiento');
  await page.getByRole('dialog').getByRole('button', { name: /^Eximir a/ }).click();
  await expect(fila(personas[0].nombre)).toContainText('Eximida', { timeout: 15_000 });

  // 2. «Seleccionar», marcar a la otra y citarla a una jornada NUEVA creada desde aqui.
  await page.getByRole('button', { name: 'Seleccionar' }).click();
  await expect(page.getByLabel(`Marcar a ${personas[0].nombre}`)).toHaveCount(0); // eximida: sin casilla
  await page.getByLabel(`Marcar a ${personas[1].nombre}`).check();
  await page.getByRole('button', { name: 'Citar a otra jornada (1)' }).click();
  const ventana = page.getByRole('dialog');
  await expect(ventana.getByText('Buscando jornadas abiertas...')).toHaveCount(0, { timeout: 15_000 });
  // Crear una nueva abre EL MISMO formulario de jornada de siempre (#221), y al publicar cita solo a
  // la marcada.
  // Con jornadas abiertas, «Crear una nueva» arriba; sin ninguna, «Crear una jornada nueva» en el aviso.
  await ventana.getByRole('button', { name: /^Crear una (jornada )?nueva$/ }).click();
  await expect(page.getByText(/Publicar cita solo a/)).toBeVisible({ timeout: 15_000 });
  await page.locator('#o-date').fill('2031-05-20');
  await page.locator('#o-start').fill('08:00');
  await page.locator('#o-end').fill('10:00');
  if (await page.locator('#o-location').count()) await page.locator('#o-location').fill(`Sala Seguimiento ${suffix}`);
  await page.getByRole('button', { name: 'Crear y publicar' }).click();
  await expect(page.getByText('Publicada: 1 persona citada')).toBeVisible({ timeout: 20_000 });

  // 3. A la eximida se le vuelve a exigir desde su menú: deja de estar «Eximida» y ya se puede citar.
  await page.getByRole('button', { name: `Acciones sobre ${personas[0].nombre}` }).click();
  await page.getByRole('menuitem', { name: /Volver a exigir/ }).click();
  await page.getByRole('dialog').getByLabel('Motivo').fill('Volvió de su incapacidad y debe hacerla');
  await page.getByRole('dialog').getByRole('button', { name: 'Volver a exigir' }).click();
  await expect(fila(personas[0].nombre)).not.toContainText('Eximida', { timeout: 15_000 });
  await page.getByRole('button', { name: `Acciones sobre ${personas[0].nombre}` }).click();
  await expect(page.getByRole('menuitem', { name: /Citar a otra jornada/ })).toBeVisible();
});
