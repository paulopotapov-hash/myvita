import { expect, test } from '@playwright/test'
import { authState, expectNoHorizontalOverflow, loadSeed, seedAppointment } from './support'

// Patient home (dashboard): greeting, booking button and the cards, at 375px (one column).
const seed = loadSeed()

test.describe('patient home', () => {
  test.use({ storageState: authState('patient'), viewport: { width: 375, height: 812 } })

  test.beforeAll(async () => {
    await seedAppointment(2, 'Consulta inicial E2E')
  })

  test('greets by first name and stacks the cards in one column', async ({ page }) => {
    await page.goto('/patient')
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`^(Bom dia|Boa tarde|Boa noite), ${seed.names.patient.split(' ')[0]}$`) })).toBeVisible()
    const book = page.getByRole('link', { name: 'Marcar consulta', exact: true })
    expect((await book.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    for (const name of ['Resultados recentes', 'Mensagens', 'As minhas consultas', 'Calendário', 'A minha atividade', 'Tratamento']) {
      await expect(page.getByRole('region', { name, exact: true })).toBeVisible()
    }
    await expectNoHorizontalOverflow(page, 'patient home @ 375px')
  })

  test('lists the next appointment and opens its detail', async ({ page }) => {
    await page.goto('/patient')
    const card = page.getByRole('region', { name: 'As minhas consultas' })
    const next = card.getByRole('link', { name: new RegExp(seed.names.doctor) }).first()
    await expect(next).toBeVisible()
    await next.click()
    await expect(page).toHaveURL(/\/patient\/consultas\/[0-9a-f-]{36}$/)
    await expect(page.getByRole('region', { name: 'Detalhes da consulta' })).toContainText(seed.names.doctor)
  })

  test('Marcar consulta opens the booking flow, and Ver medicação the medication list', async ({ page }) => {
    await page.goto('/patient')
    await page.getByRole('link', { name: 'Marcar consulta', exact: true }).click()
    await expect(page).toHaveURL(/\/patient\/consultas\/marcar$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Marcar consulta' })).toBeVisible()

    await page.goto('/patient')
    await page.getByRole('region', { name: 'Tratamento' }).getByRole('link', { name: 'Ver medicação' }).click()
    await expect(page).toHaveURL(/\/patient\/medicacao$/)
    await expect(page.getByRole('heading', { level: 1, name: 'A minha medicação' })).toBeVisible()
  })
})
