export interface ModelConfig { baseUrl: string; model: string; apiKey?: string }
export interface Llm { readonly label: string; readonly calls: number; json<T>(system: string, user: string, schema: object, opts?: { signal?: AbortSignal; maxTokens?: number; /** A JPEG, as base64, for models that can see. */ image?: string }): Promise<T> }

/** Anything that speaks the OpenAI chat API: Ollama, vLLM, llama.cpp, LM Studio, OpenRouter, or a hosted model. */
export const PRESETS = [
  { id: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434/v1', local: true, needsKey: false },
  { id: 'lmstudio', name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', local: true, needsKey: false },
  { id: 'llamacpp', name: 'llama.cpp server', baseUrl: 'http://localhost:8080/v1', local: true, needsKey: false },
  { id: 'vllm', name: 'vLLM', baseUrl: 'http://localhost:8000/v1', local: true, needsKey: false },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', local: false, needsKey: true },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', local: false, needsKey: true },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', local: false, needsKey: true },
  { id: 'anthropic', name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', local: false, needsKey: true },
  { id: 'custom', name: 'Other', baseUrl: '', local: false, needsKey: false },
]
export const isLocalUrl = (u: string) => { try { return /^(localhost|127\.0\.0\.1|\[::1\]|.*\.local)$/.test(new URL(u).hostname) } catch { return false } }

export function extractJson(text: string): unknown {
  const t = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? t
  const start = fenced.search(/[[{]/)
  if (start < 0) throw new Error('The model did not return JSON')
  let depth = 0, inStr = false, esc = false, whole = -1
  for (let i = start; i < fenced.length; i++) {
    const c = fenced[i]
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') { if (--depth === 0) return JSON.parse(fenced.slice(start, i + 1)); if (c === '}' && depth === 2) whole = i }
  }
  // A list that was cut short still holds every entry before the cut.
  if (whole > 0 && /^\{\s*"\w+"\s*:\s*\[/.test(fenced.slice(start))) return JSON.parse(fenced.slice(start, whole + 1) + ']}')
  throw new Error('The model returned incomplete JSON')
}

export class OpenAiCompatible implements Llm {
  calls = 0
  private strict = true
  constructor(private cfg: ModelConfig, /** A model on this computer may need minutes for a long page. */ private timeoutMs = isLocalUrl(cfg.baseUrl) ? 300_000 : 60_000) {}
  get label() { return this.cfg.model }
  async json<T>(system: string, user: string, schema: object, opts: { signal?: AbortSignal; maxTokens?: number; image?: string } = {}): Promise<T> {
    const body = (strict: boolean) => ({
      model: this.cfg.model, temperature: 0, max_tokens: opts.maxTokens ?? 2000,
      messages: [{ role: 'system', content: strict ? system : `${system}\n\nReply with JSON only, matching this schema:\n${JSON.stringify(schema)}` }, { role: 'user', content: opts.image ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${opts.image}` } }] : user }],
      ...(strict ? { response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } } } : {}),
    })
    const post = (strict: boolean) => {
      this.calls++
      return fetch(this.cfg.baseUrl.replace(/\/$/, '') + '/chat/completions', {
        method: 'POST', headers: { 'content-type': 'application/json', ...(this.cfg.apiKey ? { authorization: `Bearer ${this.cfg.apiKey}` } : {}) },
        body: JSON.stringify(body(strict)), signal: AbortSignal.any([AbortSignal.timeout(this.timeoutMs), ...(opts.signal ? [opts.signal] : [])]),
      })
    }
    let res = await post(this.strict)
    if (this.strict && (res.status === 400 || res.status === 422)) { this.strict = false; res = await post(false) }
    for (let i = 0; i < 2 && (res.status === 429 || res.status >= 500); i++) { await new Promise((r) => setTimeout(r, 800 * 2 ** i)); res = await post(this.strict) }
    if (!res.ok) throw new Error(`${this.cfg.model} answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    return extractJson(data.choices?.[0]?.message?.content ?? '') as T
  }
}
