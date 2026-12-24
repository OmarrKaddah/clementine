export type FieldKind = 'text' | 'textarea' | 'date' | 'select' | 'choice' | 'checkbox' | 'combobox' | 'file'
export interface FieldOption { label: string; value: string }
/** What the browser reports about one control. Labels and options only: a page never sees more of the applicant than what is typed. */
export interface Field {
  id: number
  kind: FieldKind
  label: string
  /** Question or legend shared by several controls: a radio group, or day/month/year boxes. */
  group: string
  /** Headings above the control, nearest first. */
  sections: string[]
  hint: string
  name: string
  autocomplete: string
  options: FieldOption[]
  required: boolean
  value: string
  maxLength: number
  invalid: string
}
export type DatePart = 'day' | 'month' | 'year'
export interface Mapping { key: string | null; part?: DatePart; confidence: number; via: 'learned' | 'lexicon' | 'model' | 'none'; reason?: string }

export type Action =
  | { type: 'text'; value: string }
  | { type: 'option'; index: number }
  | { type: 'check'; on: boolean }

export const fieldTitle = (f: Field) => {
  const own = f.label.replace(/[*:]/g, '').trim(), g = f.group.replace(/[*:]/g, '').trim()
  if (!own) return g || f.name || 'Unlabelled field'
  return g && g !== own && own.length < 14 ? `${g}: ${own}` : own
}
