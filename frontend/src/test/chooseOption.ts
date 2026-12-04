import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

/**
 * Picks an option of a ClinicalSelect the way a user does: open the field, click the
 * option with the given value. Replaces `user.selectOptions`, which only works on a
 * native <select>.
 */
export async function chooseOption(user: UserEvent, field: HTMLElement, value: string) {
  await user.click(field)
  const listId = field.getAttribute('aria-controls')
  const list = listId ? document.getElementById(listId) : null
  if (!list) throw new Error(`No listbox opened for ${field.getAttribute('aria-label') ?? field.id}`)
  const option = list.querySelector<HTMLElement>(`[role="option"][data-value="${CSS.escape(value)}"]`)
  if (!option) throw new Error(`Option "${value}" not found in ${screen.getByRole('listbox').textContent}`)
  await user.click(option)
}
