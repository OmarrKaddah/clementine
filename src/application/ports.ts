import type { Case, Gate, Run, Watch } from '../domain/case.ts'
import type { Llm } from '../infrastructure/llm.ts'
import type { Route } from './pilot.ts'
import type { Mapping } from '../domain/form.ts'
import type { Notice } from '../infrastructure/notify.ts'

export type AppEvent =
  | { type: 'case'; case: Case } | { type: 'case-removed'; id: string } | { type: 'run'; run: Run } | { type: 'gate'; gate: Gate } | { type: 'gate-closed'; id: string } | { type: 'watch'; caseId: string; watch: Watch } | { type: 'settings' } | { type: 'local' }
export interface Learned { [site: string]: { [signature: string]: { key: string | null; part?: Mapping['part']; via: 'model' | 'applicant' } } }
export interface Settings {
  model: { preset: string; baseUrl: string; model: string; apiKey?: string; /** The model can read pictures and may be shown the page. */ sees?: boolean } | null
  /** Ask the model to double-check the built-in matcher the first time a form is seen. */
  crossCheck: boolean
  /** Pause between fields, in ms, for watching along. 0 types a page at once. */
  pace: number
  /** The first-run page was finished or skipped. */
  welcomed?: boolean
  /** Look on GitHub once a day for a new version. */
  updates?: boolean
  channels: { kind: 'ntfy' | 'telegram' | 'webhook'; url?: string; token?: string; chatId?: string; /** Telegram only: also answer the form's questions from that chat. */ replies?: boolean }[]
}
export const DEFAULT_SETTINGS: Settings = { model: null, crossCheck: true, pace: 0, welcomed: false, updates: true, channels: [] }
export interface Deps {
  emit(e: AppEvent): void
  llm(): Llm | null
  settings(): Settings
  /** The visa's name, as its rules file gives it. */
  visa?(c: Case): string
  /** Other official addresses this visa's portal moves to. */
  hosts?(c: Case): string[]
  learned: { get(site: string, sig: string): Learned[string][string] | undefined; put(site: string, sig: string, v: Learned[string][string]): void }
  /** Moves that got past a page before, by site. */
  routes: { get(site: string, mark: string): Route[]; add(site: string, mark: string, r: Route): void; /** It did nothing this time: try it after the others. */ later(site: string, mark: string, text: string): void }
  notify(n: Notice): void
}
