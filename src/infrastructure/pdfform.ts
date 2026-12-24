import { PDFCheckBox, PDFDocument, PDFDropdown, PDFHexString, PDFName, PDFString, PDFOptionList, PDFRadioGroup, PDFSignature, PDFTextField, type PDFField } from 'pdf-lib'
import { withDerived, type FactSheet } from '../domain/facts.ts'
import type { Field, FieldKind } from '../domain/form.ts'
import { isDeclaration, mapField } from '../domain/lexicon.ts'
import { resolve } from '../domain/resolve.ts'
import { norm } from '../domain/text.ts'

export interface PaperForm { pdf: Uint8Array; filled: { question: string; typed: string }[]; left: string[] }
type Word = { s: string; x: number; y: number; x1: number; h: number }
type Box = { page: number; x: number; y: number; w: number; h: number }

async function wordsOf(data: Uint8Array): Promise<Word[][]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: data.slice(), verbosity: 0 }).promise, out: Word[][] = []
  for (let p = 1; p <= Math.min(doc.numPages, 20); p++) out.push((await (await doc.getPage(p)).getTextContent()).items.flatMap((i) => ('str' in i && i.str.trim() ? [{ s: i.str.trim(), x: i.transform[4], y: i.transform[5], x1: i.transform[4] + i.width, h: i.height || 10 }] : [])))
  return out
}
/** The printed question beside a blank: just left on the same line, else just above. */
const leftOf = (w: Word[], b: Box, reach = 260) => { const l = w.filter((t) => Math.abs(t.y + t.h / 2 - (b.y + b.h / 2)) < Math.max(7, b.h * 0.6) && t.x1 <= b.x + 3 && b.x - t.x1 < reach).sort((a, c) => a.x - c.x); let i = l.length - 1; while (i > 0 && l[i].x - l[i - 1].x1 < 14) i--; return l.slice(Math.max(0, i)).map((t) => t.s).join(' ') }
const above = (w: Word[], b: Box, reach = 26) => { const l = w.filter((t) => t.y >= b.y + b.h - 2 && t.y - (b.y + b.h) < reach && t.x < b.x + Math.max(b.w, 40) && t.x1 > b.x - 4); if (!l.length) return ''; const y = Math.min(...l.map((t) => t.y)); return l.filter((t) => Math.abs(t.y - y) < 4).sort((a, c) => a.x - c.x).map((t) => t.s).join(' ') }
const rightOf = (w: Word[], b: Box) => { const l = w.filter((t) => Math.abs(t.y + t.h / 2 - (b.y + b.h / 2)) < Math.max(6, b.h * 0.6) && t.x >= b.x + b.w - 2 && t.x - (b.x + b.w) < 200).sort((a, c) => a.x - c.x); let s = l[0]?.s ?? ''; for (let i = 1; i < l.length && l[i].x - l[i - 1].x1 < 7; i++) s += ' ' + l[i].s; return s }
const human = (n: string) => n.split('.').at(-1)!.replace(/\[\d+\]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim()

/** Fills the blanks of a fillable PDF from the applicant's file. Signature, declarations and anything unclear stay empty and are listed. */
export async function fillPdfForm(data: Uint8Array, sheet: FactSheet): Promise<PaperForm> {
  const doc = await PDFDocument.load(data).catch(() => { throw new Error('This PDF is locked or damaged, so it cannot be filled.') }), form = doc.getForm(), all = form.getFields()
  if (!all.length) throw new Error('This PDF has no fillable fields. Print it, or look for the online version of the form.')
  const words = await wordsOf(data), pages = doc.getPages(), facts = withDerived(sheet), filled: PaperForm['filled'] = [], left: string[] = []
  const boxOf = (f: PDFField, i = 0): Box | null => { const w = f.acroField.getWidgets()[i]; if (!w) return null; const r = w.getRectangle(), p = w.P(), page = pages.findIndex((x) => x.ref === p || x.node.Annots()?.asArray().some((a) => doc.context.lookup(a) === w.dict)); return { page: Math.max(0, page), x: r.x, y: r.y, w: r.width, h: r.height } }
  const tip = (f: PDFField) => { try { const t = f.acroField.dict.lookup(PDFName.of('TU')); return t instanceof PDFString || t instanceof PDFHexString ? t.decodeText().trim() : '' } catch { return '' } }
  const make = (kind: FieldKind, label: string, group = '', options: string[] = [], maxLength = 0): Field => ({ id: 0, kind, label, group, sections: [], hint: '', name: '', autocomplete: '', options: options.map((o) => ({ label: o, value: o })), required: false, value: '', maxLength, invalid: '' })
  const leave = (q: string) => { const s = q.replace(/\s+/g, ' ').trim(); if (s && !left.includes(s)) left.push(s) }
  const answer = (f: Field) => { const m = mapField(f), fact = m.key ? facts[m.key] : undefined; if (!fact) return null; const r = resolve(f, fact, m.part); return r.ok ? r : null }

  const boxes: { f: PDFCheckBox; own: string; q: string }[] = []
  for (const f of all) {
    const b = boxOf(f); if (!b) continue; const w = words[b.page] ?? []
    if (f instanceof PDFSignature || f.isReadOnly()) { if (f instanceof PDFSignature) leave('Signature'); continue }
    if (f instanceof PDFCheckBox) {
      // The question is whatever precedes the first box of the row, on its line or above it.
      const row = all.filter((x): x is PDFCheckBox => x instanceof PDFCheckBox).map((x) => ({ x, b: boxOf(x)! })).filter((x) => x.b && x.b.page === b.page && Math.abs(x.b.y - b.y) < 6).sort((x, y) => x.b.x - y.b.x)[0].b
      boxes.push({ f, own: rightOf(w, b) || tip(f) || human(f.getName()), q: leftOf(w, row) || above(w, row) }); continue
    }
    const label = tip(f) || leftOf(w, b) || above(w, b) || human(f.getName())
    if (/signature/i.test(label)) { leave(label); continue }
    if (f instanceof PDFTextField) {
      if (f.getText()) continue
      const a = answer(make(f.isMultiline() ? 'textarea' : 'text', label, '', [], f.getMaxLength() ?? 0)); if (!a) { leave(label); continue }
      try { f.setText(a.typed); f.updateAppearances(await helvetica(doc)) } catch { const plain = a.typed.normalize('NFKD').replace(/[^\x20-\xff]/g, ''); if (!plain.trim()) { f.setText(''); leave(label); continue } f.setText(plain) }
      filled.push({ question: label, typed: f.getText() ?? '' })
    } else if (f instanceof PDFDropdown || f instanceof PDFOptionList || f instanceof PDFRadioGroup) {
      const opts = f.getOptions(), a = answer(make(f instanceof PDFRadioGroup ? 'choice' : 'select', label, f instanceof PDFRadioGroup ? label : '', opts)); if (!a || a.action.type !== 'option') { leave(label); continue }
      f.select(opts[a.action.index]); filled.push({ question: label, typed: opts[a.action.index] })
    }
  }
  for (const q of [...new Set(boxes.map((b) => b.q))]) {
    const set = boxes.filter((b) => b.q === q), field = set.length > 1 ? make('choice', '', q, set.map((b) => b.own)) : make('checkbox', set[0].own || q)
    if (isDeclaration(field) || set.length === 1) { leave(set[0].own || q); continue }
    const a = answer(field); if (!a || a.action.type !== 'option') { leave(q); continue }
    set[a.action.index].f.check(); filled.push({ question: q, typed: set[a.action.index].own })
  }
  return { pdf: await doc.save(), filled, left: left.filter((q) => !filled.some((x) => norm(x.question) === norm(q))) }
}
const fonts = new WeakMap<PDFDocument, Promise<Awaited<ReturnType<PDFDocument['embedFont']>>>>()
const helvetica = (d: PDFDocument) => { let f = fonts.get(d); if (!f) fonts.set(d, (f = d.embedFont('Helvetica'))); return f }
