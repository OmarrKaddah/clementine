export type Channel =
  | { kind: 'ntfy'; url: string }
  | { kind: 'telegram'; token: string; chatId: string }
  | { kind: 'webhook'; url: string }
export interface Notice { title: string; body: string; urgent?: boolean; /** A form question, which a channel with replies turned on asks by itself. */ question?: boolean }

/** Messages say what to do, never personal details: they pass through someone else's server. */
export async function send(ch: Channel, n: Notice): Promise<void> {
  const post = async (url: string, init: RequestInit) => {
    const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(10_000), ...init })
    if (!r.ok) throw new Error(`${ch.kind} answered ${r.status}`)
  }
  if (ch.kind === 'ntfy') return post(ch.url, { headers: { Title: n.title.replace(/[^\x20-\x7e]/g, ''), Priority: n.urgent ? '5' : '3' }, body: n.body })
  const json = { 'content-type': 'application/json' }
  if (ch.kind === 'telegram') return post(`https://api.telegram.org/bot${ch.token}/sendMessage`, { headers: json, body: JSON.stringify({ chat_id: ch.chatId, text: `${n.title}\n${n.body}` }) })
  return post(ch.url, { headers: json, body: JSON.stringify(n) })
}
