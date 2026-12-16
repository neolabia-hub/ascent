import { expect, test, type APIRequestContext } from '@playwright/test';
import { E2E_DOCUMENT, E2E_PASSWORD, TENANT_SLUG, loginAsAdmin, unique } from './helpers';

/**
 * CONVOCAR A OTRA PERSONA (2026-12-14, Decision #176).
 *
 * A una jornada publicada solo se podia citar a quien salia en «Faltan por convocar». Quien ingreso
 * despues —o no entra en la tajada— no salia ahi, y la unica salida era ir a Quienes y volver.
 *
 * Lo que fija esta prueba, por la pantalla:
 *  1. el boton aparece en una jornada con fecha y publicada,
 *  2. se elige a una persona que NO debe la formacion, por su cedula,
 *  3. queda en la lista de inscritos y el aviso dice que se le exigio la formacion.
 */

// La API de las pruebas: la propia (3002) o la de dev si se corre contra ella (E2E_API_URL).
const API = process.env.E2E_API_URL ?? 'http://localhost:3002/v1';

async function montarJornada(request: APIRequestContext, suffix: string) {
  const login = await request.post(`${API}/auth/login`, {
    data: { tenantSlug: TENANT_SLUG, identifier: E2E_DOCUMENT, password: E2E_PASSWORD },
  });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const auth = { Authorization: `Bearer ${accessToken}` };
  const get = async (ruta: string) => (await request.get(`${API}${ruta}`, { headers: auth })).json();
  const post = async (ruta: string, data: unknown) =>
    (await request.post(`${API}${ruta}`, { headers: auth, data })).json();

  const tipos = (await get('/catalogs/activity-types')) as Array<{ id: string; code: string }>;
  const extra = tipos.find((t) => t.code === 'EXTRA');
  const lista = (await get(`/activities?activityTypeId=${extra?.id}&active=true&pageSize=100`)) as {
    items: Array<{ id: string; currentVersionId: string | null }>;
  };
  const actividad = lista.items.find((a) => a.currentVersionId);
  test.skip(!actividad, 'no hay ninguna capacitacion extraordinaria publicada en esta base');

  const conv = (await post('/offerings', {
    activityVersionId: actividad?.currentVersionId,
    kind: 'EVENT',
    modality: 'PRESENCIAL',
    scheduledDate: '2031-04-08',
    startTime: '08:00',
    endTime: '10:00',
    location: `Sala E2E${suffix}`,
    executedBy: 'PROPIOS',
    capacity: 30,
    intensityTheoryHours: 2,
  })) as { id: string };
  await post(`/offerings/${conv.id}/publish`, { confirm: true });

  const cargo = ((await get('/catalogs/job-titles')) as Array<{ id: string; active: boolean }>).find((c) => c.active);
  // Un area PROPIA: si la prueba toma una existente, una regla de «Quiénes» sobre ella le daria la
  // formacion sola a la persona, y ya no habria nada que exigir al convocarla.
  const area = (await post('/catalogs/areas', { code: `E2E_OTRA_${suffix}`, name: `Area convocar otra E2E${suffix}` })) as { id: string };
  const persona = (await post('/users', {
    documentNumber: `69${suffix}`,
    fullName: `Recien ingresada E2E${suffix}`,
    jobTitleId: cargo?.id,
    areaId: area?.id,
    // Ingreso hace una semana, calculado: una fecha escrita a mano caduca sola.
    hiredAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  })) as { id: string };

  const cancelar = async () => {
    await request.post(`${API}/offerings/${conv.id}/cancel`, {
      headers: auth,
      data: { cancelledReason: `Prueba automatizada E2E${suffix}` },
    });
  };
  return { offeringId: conv.id, personaId: persona.id, cancelar };
}

test.describe('Convocar a otra persona', () => {
  test('cita desde la jornada a quien no la debe, y se le exige en el acto', async ({ page, request }) => {
    const suffix = unique();
    const { offeringId, cancelar } = await montarJornada(request, suffix);
    try {
      await loginAsAdmin(page);
      await page.goto(`/convocatorias/${offeringId}`);

      await page.getByRole('button', { name: 'Convocar a otra persona' }).click();
      const cajon = page.getByRole('dialog');
      await expect(cajon.getByText('Si alguna no tiene esta formación exigida')).toBeVisible();

      await page.locator('#o-people').click();
      await page.getByLabel('Buscar en la lista').fill(`69${suffix}`);
      await page.getByRole('option', { name: new RegExp(`Recien ingresada E2E${suffix}`) }).click();
      // Cerrar la lista sin cerrar el cajon: se pulsa su titulo, no Escape.
      await cajon.getByRole('heading', { name: 'Convocar a otra persona' }).click();

      await cajon.getByRole('button', { name: 'Convocar', exact: true }).click();
      await expect(page.getByText('1 convocada')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('a 1 se le exigió la formación')).toBeVisible();
      await expect(page.getByText(`Recien ingresada E2E${suffix}`)).toBeVisible();
    } finally {
      await cancelar();
    }
  });
});
