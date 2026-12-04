import { Children, isValidElement } from 'react'
import type { ChangeEvent, ReactElement, ReactNode } from 'react'
import { ClinicalSelect, type ClinicalOption } from './ClinicalSelect'

interface Props {
  label: string
  value: string | number
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void
  children: ReactNode
  error?: string
  id?: string
  className?: string
  required?: boolean
  disabled?: boolean
  'aria-label'?: string
}

type OptionElement = ReactElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>

function text(node: ReactNode): string {
  return Children.toArray(node).map((child) => (typeof child === 'string' || typeof child === 'number' ? String(child) : isValidElement<{ children?: ReactNode }>(child) ? text(child.props.children) : '')).join('')
}

/**
 * Form select field. Same API as before (`<option>` children, `onChange` event), rendered
 * with the clinical listbox (ClinicalSelect) instead of the native, platform-grey menu.
 * Callers keep reading `event.target.value`, so their validation and state stay unchanged.
 */
export function SelectField({ label, value, onChange, children, error, id, className = '', required, disabled, 'aria-label': ariaLabel }: Props) {
  const options: ClinicalOption[] = Children.toArray(children)
    .filter((child): child is OptionElement => isValidElement(child))
    .map((child) => ({
      value: String(child.props.value ?? text(child.props.children)),
      label: text(child.props.children),
      disabled: Boolean(child.props.disabled),
    }))
  // Empty-valued options ("Nenhum", "Escolher…") stay selectable, exactly as in a native select.
  return (
    <ClinicalSelect
      id={id}
      label={label}
      ariaLabel={ariaLabel}
      value={String(value)}
      options={options}
      onValueChange={(next) => onChange({ target: { value: next }, currentTarget: { value: next } } as unknown as ChangeEvent<HTMLSelectElement>)}
      error={error}
      required={required}
      disabled={disabled}
      className={className}
    />
  )
}
