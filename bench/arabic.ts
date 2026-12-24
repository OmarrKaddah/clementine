/** Prints an Arabic letter and bank statement beside the model's English, and what a strict second reading says about a made-up file. For a person to judge. */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { audit } from '../src/domain/audit.ts'
import { secondOpinion } from '../src/application/opinion.ts'
import { translate } from '../src/application/translate.ts'
import { LocalModel } from '../src/infrastructure/localmodel.ts'
import { demoDocuments, persona } from '../sandbox/documents.ts'
import { makeService } from '../tests/helpers.ts'
const LETTER = `شركة النور للتجارة والمقاولات ش.م.م
السجل التجاري رقم ٤٥٨٢١
شهادة مفردات مرتب
تشهد الشركة بأن السيدة / مارا إليز ليندن تعمل لدينا بوظيفة مهندسة مدنية منذ ١٥ مارس ٢٠١٩ وحتى تاريخه
وتتقاضى مرتبا شهريا إجماليا قدره ٣٢٬٥٠٠ جنيه مصري فقط اثنان وثلاثون ألفا وخمسمائة جنيه لا غير
وقد وافقت الشركة على منحها إجازة سنوية مدفوعة الأجر من ٢٤ فبراير ٢٠٢٧ إلى ٥ مارس ٢٠٢٧ على أن تعود إلى عملها بعد انتهائها
وقد أعطيت لها هذه الشهادة بناء على طلبها لتقديمها إلى سفارة ألمانيا بالقاهرة دون أدنى مسئولية على الشركة
مدير الموارد البشرية
تحريرا في ٣ يناير ٢٠٢٧`
const BANK = `البنك الأهلي النموذجي - فرع المهندسين
كشف حساب عن الفترة من ٠١/١٠/٢٠٢٦ إلى ٣١/١٢/٢٠٢٦
نوع الحساب: حساب توفير بالجنيه المصري
الرصيد الافتتاحي ١٢٠٬٤٥٠٫٧٥
إيداع نقدي ٣٢٬٥٠٠٫٠٠
سحب من ماكينة الصراف الآلي ٤٬٠٠٠٫٠٠
مصاريف إدارية ٣٥٫٠٠
الرصيد الختامي ١٤٨٬٩١٥٫٧٥
هذا الكشف مستخرج من الحاسب الآلي ولا يحتاج إلى توقيع`
const m = new LocalModel(join(homedir(), '.clementine', 'models')), llm = await m.llm()
for (const [n, t] of [['Letter', LETTER], ['Bank', BANK]] as const) { const t0 = Date.now(), r = await translate(llm, t, 'Mara Elise Linden'); console.log(`\n${n}, ${((Date.now() - t0) / 1000).toFixed(0)}s`); for (const l of r) console.log(`${l.doubt ? `[${l.doubt}] ` : ''}${l.to}`) }
const s = makeService(), c = s.create('norvania', 'x'); for (const d of await demoDocuments()) await s.addDocument(c.id, d.name, d.mime, d.data); s.setFacts(c.id, { ...persona().answers, 'work.occupation': 'Pilot' })
const x = s.get(c.id), t0 = Date.now(), o = await secondOpinion(llm, x, 'Norvania visitor visa', audit(s.pack(x), x.sheet, x.docs), (d) => (s as unknown as { vault: { read(k: string): string | null } }).vault.read(`texts/${d}`) ?? '')
console.log(`\nSecond opinion, ${((Date.now() - t0) / 1000).toFixed(0)}s\n${JSON.stringify(o, null, 1)}`); m.rest(); await s.close(); process.exit(0)
