import { z } from 'zod'
import { FACT_BY_KEY } from './facts.ts'
const docType = z.enum(['passport', 'photo', 'bank', 'employment', 'hotel', 'flight', 'insurance', 'invitation', 'other'])
const source = z.string().optional()
export const RuleSchema = z.discriminatedUnion('id', [
  z.object({ id: z.literal('passport-valid-after'), months: z.number(), source }),
  z.object({ id: z.literal('passport-issued-within'), years: z.number(), source }),
  z.object({ id: z.literal('apply-window'), minDays: z.number(), maxMonths: z.number(), source }),
  z.object({ id: z.literal('max-stay'), days: z.number(), source }),
  z.object({ id: z.literal('insurance-minimum'), amount: z.number(), currency: z.string(), source }),
  z.object({ id: z.literal('insurance-covers-trip'), source }),
  z.object({ id: z.literal('stay-covers-trip'), source }),
  z.object({ id: z.literal('names-match'), source }),
  z.object({ id: z.literal('photo-size'), minWidth: z.number(), minHeight: z.number(), source }),
])
export const PackSchema = z.object({
  id: z.string().regex(/^[\w-]+$/), name: z.string(), checkedOn: z.string(), covers: z.array(z.string()), summary: z.string(), practice: z.boolean().optional(),
  fee: z.object({ text: z.string(), source: z.string() }), portals: z.array(z.object({ country: z.string(), name: z.string(), url: z.string() })), appointments: z.string().optional(), /** Other official addresses the portal moves to. */ hosts: z.array(z.string()).optional(),
  documents: z.array(z.object({ type: docType, level: z.enum(['required', 'advised']), why: z.string() })),
  facts: z.array(z.string().refine((k) => FACT_BY_KEY.has(k), 'unknown fact')), rules: z.array(RuleSchema),
})
export type Pack = z.infer<typeof PackSchema>
export type Rule = z.infer<typeof RuleSchema>
