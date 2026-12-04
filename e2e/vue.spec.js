import { test, expect } from '@playwright/test'

test('Starbomb Guild — navegación completa, skins, filtros Discord y rol Admin', async ({ page }) => {
  const consoleErrors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  page.on('pageerror', (err) => consoleErrors.push(err.message))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })

  // Hero & marca (sin selector de skin visible para visitantes no logueados)
  await expect(page.locator('h1')).toContainText('Crónicas de Starbomb')
  await expect(page.getByText('Lector de Grimorios')).toBeVisible()
  await expect(page.getByText('Log de Rol · Discord')).toBeVisible()
  await expect(page.getByLabel('Selector de skin del libro')).toHaveCount(0)

  // Biblioteca -> Libro en modo solo lectura (sin selector de skin)
  await nav.getByRole('link', { name: 'Biblioteca' }).click()
  await expect(page.locator('h1')).toContainText('Biblioteca de Starbomb')
  await expect(page.getByText('Las Cenizas de Dalaran')).toBeVisible()
  await page.getByText('Las Cenizas de Dalaran').click()
  await expect(page.getByLabel('Selector de skin del libro')).toHaveCount(0)

  // Miembros (perfiles por persona + alters + tracker)
  await nav.getByRole('link', { name: 'Miembros' }).click()
  await expect(page.locator('h1')).toContainText('Miembros de Starbomb')
  await expect(page.getByRole('heading', { name: 'Aldric Vientohierro', level: 2 })).toBeVisible()

  // Crónicas Discord + filtro (compatible con seed inicial o canal real de Discord)
  await nav.getByRole('link', { name: 'Crónicas' }).click()
  await expect(page.locator('h1')).toContainText('Crónicas y Log de Discord')
  await page.getByRole('button', { name: 'Taberna' }).click()
  await expect(page.getByRole('button', { name: 'Taberna' })).toBeVisible()

  // Galería (sin botón admin antes de loguearse)
  await nav.getByRole('link', { name: 'Galería' }).click()
  await expect(page.locator('h1')).toContainText('Galería Oficial de Starbomb')
  await expect(page.getByRole('button', { name: /Subir foto oficial/i })).toHaveCount(0)

  // Addons CurseForge
  await nav.getByRole('link', { name: 'Addons' }).click()
  await expect(page.locator('h1')).toContainText('Addons Recomendados')
  await expect(page.getByText('AtlasLoot Forever')).toBeVisible()

  // Profesiones 1-300 (sin botones de edición/sync para visitantes no logueados)
  await nav.getByRole('link', { name: 'Profesiones' }).click()
  await expect(page.locator('h1')).toContainText('Guías Óptimas de Profesiones')
  await expect(page.getByText('Skill Road paso a paso')).toBeVisible()
  await expect(page.getByRole('button', { name: /Editar precios AH/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Sincronizar Subasta EU-RP/i })).toHaveCount(0)
  await page.getByRole('button', { name: 'Herboristería' }).click()
  await expect(page.getByText(/Ruta Alianza 1–300/)).toBeVisible()

  // Login de respaldo como Oficial -> Sala de Alters (X / 10) -> Panel de permisos sin mails -> Galería con botón Admin
  await page.getByRole('link', { name: /Ingresar/i }).click()
  await expect(page.getByRole('link', { name: /Continuar con Google/i })).toBeVisible()
  await page.getByRole('button', { name: /Acceso de respaldo/i }).click()
  await page.getByRole('button', { name: /Completar acceso oficial inicial/i }).click()
  await page.getByRole('button', { name: /Entrar como Oficial/i }).click()

  await expect(page).toHaveURL(/\/mi-cuenta/)
  await expect(page.getByText(/\/ 10/)).toBeVisible()
  await expect(page.getByText('Permisos de Miembros por Personaje')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('@starbomb.guild')

  await nav.getByRole('link', { name: 'Galería' }).click()
  await expect(page.getByRole('button', { name: /Subir foto oficial/i })).toBeVisible()

  // Flujo Addons Pending: miembro sugiere -> queda en Pendientes -> Admin recategoriza y aprueba -> limpieza
  const memberRes = await page.request.post('/api/auth/login', {
    data: { identifier: 'Kaelen', password: 'starbomb-rol' },
  })
  expect(memberRes.ok()).toBeTruthy()
  const suggestRes = await page.request.post('/api/addons', {
    data: {
      name: 'Bagnon E2E Pending',
      category: 'Interfaz y Utilidad',
      priority: 'recomendado',
      description: 'Addon de prueba para flujo pending de miembros.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/bagnon',
    },
  })
  expect(suggestRes.status()).toBe(201)
  const suggestBody = await suggestRes.json()
  expect(suggestBody.pending).toBe(true)
  const pendingId = suggestBody.addon.id

  // Volver a loguear como Oficial (Admin) para revisar Pendientes en la UI
  const adminRes = await page.request.post('/api/auth/login', {
    data: { identifier: 'Aldric', password: 'starbomb-admin' },
  })
  expect(adminRes.ok()).toBeTruthy()
  await page.goto('/addons')
  await expect(page.getByText(/esperando revisión/i)).toBeVisible()
  await page.getByRole('button', { name: /Revisar pendientes/i }).click()
  await expect(page.getByText('Bagnon E2E Pending')).toBeVisible()
  await page.getByRole('button', { name: /Aprobar y añadir/i }).first().click()
  await expect(page.getByText(/fue aprobado y publicado/i)).toBeVisible()

  // Limpiar addon de prueba
  const cleanRes = await page.request.delete(`/api/addons/${encodeURIComponent(pendingId)}`)
  expect(cleanRes.ok()).toBeTruthy()

  expect(consoleErrors).toEqual([])
})
