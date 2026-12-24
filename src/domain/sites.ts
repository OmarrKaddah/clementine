/** Hosts where strangers share one address. Being next door there means nothing. */
const SHARED = /(^|\.)(github\.io|gitlab\.io|vercel\.app|netlify\.app|pages\.dev|workers\.dev|web\.app|firebaseapp\.com|herokuapp\.com|azurewebsites\.net|cloudfront\.net|amazonaws\.com|blogspot\.com|wordpress\.com|wixsite\.com|myshopify\.com)$/
const owner = (host: string) => { const p = host.toLowerCase().split('.'); return p.length > 2 && p.at(-1)!.length === 2 && /^(co|com|gov|gob|gouv|org|net|ac|edu|go|or)$/.test(p.at(-2)!) ? p.slice(-3).join('.') : p.slice(-2).join('.') }
/** Two addresses run by the same organisation: visas-de.tlscontact.com and auth.tlscontact.com. */
export const sameOwner = (a: string, b: string) => { const [x, y] = [a, b].map((h) => h.replace(/:\d+$/, '')); return /[a-z]/i.test(x) && x.includes('.') && !SHARED.test(x) && !SHARED.test(y) && owner(x) === owner(y) }
