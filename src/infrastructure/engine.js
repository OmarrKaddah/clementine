// Runs one downloaded model on this computer and answers the same chat calls a hosted model does.
// It is a process of its own, so a model that crashes or runs out of memory does not take the application with it.
//   node engine.js ENGINE_FOLDER MODEL_FILE      (the key comes in CLEMENTINE_ENGINE_KEY)
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const [, , home, file] = process.argv, key = process.env.CLEMENTINE_ENGINE_KEY
const tell = (m) => process.stdout.write(JSON.stringify(m) + '\n')
const { getLlama, LlamaCompletion, LlamaLogLevel } = await import(pathToFileURL(join(home, 'node_modules/node-llama-cpp/dist/index.js')).href)
const quiet = { build: 'never', progressLogs: false, logLevel: LlamaLogLevel.error, logger: (_l, m) => process.stderr.write(m + '\n') }
/** The graphics card first. If the model does not fit or the driver fails, the processor. */
async function load(gpu) {
  const llama = await getLlama({ ...quiet, ...(gpu ? {} : { gpu: false }) })
  const model = await llama.loadModel({ modelPath: file }), context = await model.createContext({ contextSize: { min: 4096, max: 12288 } })
  return { llama, model, context, gpu: llama.gpu || 'cpu' }
}
let on; try { on = await load(true) } catch (e) { process.stderr.write(`Graphics card: ${e?.message ?? e}\n`); on = await load(false) }
const { llama, model, context } = on, sequence = context.getSequence(), completion = new LlamaCompletion({ contextSequence: sequence }), grammars = new Map()
// Markers are written by us and text is never read as a marker, so a web page cannot start a turn of its own.
const mark = (t) => model.tokenize(t, true), text = (t) => model.tokenize(t, false)
const prompt = (messages) => [...messages.flatMap((m) => [...mark('<|im_start|>'), ...text(`${m.role}\n${typeof m.content === 'string' ? m.content : m.content.map((c) => c.text ?? '').join('')}`), ...mark('<|im_end|>'), ...text('\n')]), ...mark('<|im_start|>'), ...text('assistant\n'), ...mark('<think>'), ...text('\n\n'), ...mark('</think>'), ...text('\n\n')]
let turn = Promise.resolve()
async function answer(b, signal) {
  const schema = b.response_format?.json_schema?.schema, id = JSON.stringify(schema ?? null)
  if (schema && !grammars.has(id)) { if (grammars.size > 40) grammars.clear(); grammars.set(id, await llama.createGrammarForJsonSchema(schema)) }
  const max = Math.min(b.max_tokens ?? 1000, 4000); let input = prompt(b.messages); const room = context.contextSize - max - 16
  if (input.length > room) { const cut = b.messages.map((m) => m.role === 'user' && typeof m.content === 'string' ? { ...m, content: m.content.slice(0, Math.max(400, Math.floor(m.content.length * room / input.length * 0.92))) } : m); input = prompt(cut) }
  await sequence.clearHistory()
  return completion.generateCompletion(input, { maxTokens: max, temperature: 0, signal, ...(schema ? { grammar: grammars.get(id) } : {}) })
}
const server = createServer(async (q, r) => {
  const send = (s, v) => { if (!r.writableEnded) { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)) } }
  if (q.headers.authorization !== `Bearer ${key}`) return send(401, { error: 'key' })
  if (q.method !== 'POST') return send(200, { data: [{ id: 'clementine' }] })
  const stop = new AbortController(); r.on('close', () => { if (!r.writableEnded) stop.abort() })
  try {
    const parts = []; for await (const c of q) parts.push(c); const b = JSON.parse(Buffer.concat(parts).toString())
    const mine = turn.then(() => { stop.signal.throwIfAborted(); return answer(b, stop.signal) }); turn = mine.then(() => {}, () => {})
    send(200, { choices: [{ message: { role: 'assistant', content: await mine } }] })
  } catch (e) { process.stderr.write(String(e?.stack ?? e) + '\n'); send(500, { error: String(e?.message ?? e).slice(0, 200) }) }
})
server.listen(0, '127.0.0.1', () => tell({ port: server.address().port, gpu: on.gpu }))
// If Clementine goes away, so does the model.
process.stdin.resume(); process.stdin.on('end', () => process.exit(0)); process.on('disconnect', () => process.exit(0))
