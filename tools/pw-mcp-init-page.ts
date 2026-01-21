import type { Page } from 'playwright'

export default async function initPage(page: Page) {
  await page.setViewportSize({ width: 1536, height: 768 })
}

