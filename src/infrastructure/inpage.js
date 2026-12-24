/* Runs inside the portal's page. Plain JavaScript, evaluated as text, no dependencies. Reads structure; types what it is told. */
(() => {
  if (window.__clem) return
  const reg = [], btn = []
  const T = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const CONTROLS = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea,[role=combobox]:not(input):not(select),[role=radio]:not(input),[role=checkbox]:not(input)'
  const deep = (root, sel, out = []) => {
    root.querySelectorAll(sel).forEach((e) => out.push(e))
    root.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) deep(e.shadowRoot, sel, out) })
    return out
  }
  const up = (e) => e.parentElement || (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null)
  const shown = (e) => {
    if (!e) return false
    const r = e.getBoundingClientRect(), s = getComputedStyle(e)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
  }
  const text = (n) => {
    if (n.nodeType === 3) return n.data
    if (n.nodeType !== 1 || /^(SELECT|TEXTAREA|SCRIPT|STYLE|BUTTON|OPTION)$/.test(n.tagName) || getComputedStyle(n).display === 'none') return ''
    return [...n.childNodes].map(text).join(' ')
  }
  const has = (n) => n.nodeType === 1 && (n.matches(CONTROLS) || !!n.querySelector(CONTROLS))
  const byIds = (e, attr) => T((e.getAttribute(attr) || '').split(/\s+/).filter(Boolean).map((i) => { const x = e.getRootNode().getElementById?.(i); return x ? text(x) : '' }).join(' '))
  const before = (e, levels, max = 160) => {
    // Nearest text before an element, climbing out of wrappers that hold only this control.
    for (let n = e, i = 0; n && i < levels; i++, n = up(n)) {
      let acc = ''
      for (let p = n.previousSibling; p; p = p.previousSibling) {
        if (has(p)) break
        const t = T(text(p)); if (t) { acc = t; break }
      }
      if (acc && acc.length <= max) return acc
      const par = up(n); if (!par || par.querySelectorAll(CONTROLS).length > 1 && i >= levels - 1) break
    }
    return ''
  }
  const ownLabel = (e) => {
    const l = byIds(e, 'aria-labelledby') || (e.labels && e.labels.length ? T([...e.labels].map(text).join(' ')) : '') || T(e.getAttribute('aria-label'))
    if (l) return l
    if (e.type === 'radio' || e.type === 'checkbox' || /radio|checkbox/.test(e.getAttribute('role') || '')) {
      let t = ''; for (let n = e.nextSibling; n && !t; n = n.nextSibling) { if (has(n)) break; t = T(text(n)) }
      return t || T(text(e)) || T(e.value !== 'on' ? e.value : '')
    }
    return ''
  }
  const fontPx = (e) => parseFloat(getComputedStyle(e).fontSize) || 16
  const isHead = (e, base) => /^(H[1-6]|LEGEND|CAPTION)$/.test(e.tagName) || e.getAttribute('role') === 'heading' || (/(^|[-_ ])(head(er|ing)?|title|legend|caption|section-name)([-_ ]|$)/i.test(typeof e.className === 'string' ? e.className : '')) || fontPx(e) >= base * 1.15
  const sections = (e) => {
    const out = [], base = Math.max(fontPx(e), fontPx((e.labels && e.labels[0]) || up(e) || e))
    const add = (t) => { if (t && t.length <= 140 && !out.includes(t)) out.push(t) }
    for (let n = e, i = 0; n && i < 14 && out.length < 4; i++, n = up(n)) {
      if (n.tagName === 'FIELDSET') { const l = n.querySelector(':scope > legend'); if (l) add(T(text(l))) }
      const named = n !== e && (n.getAttribute('role') === 'group' || n.tagName === 'SECTION') ? byIds(n, 'aria-labelledby') || T(n.getAttribute('aria-label')) : ''
      add(named)
      for (let p = n.previousElementSibling, k = 0; p && k < 30; p = p.previousElementSibling, k++) {
        if (has(p) || p.tagName === 'LABEL' || [...p.querySelectorAll('label')].some((l) => l.control || l.htmlFor) || p.tagName === 'NAV' || !shown(p)) continue
        const h = isHead(p, base) ? p : p.querySelector('h1,h2,h3,h4,h5,h6,[role=heading]')
        if (h && T(text(h))) { add(T(text(h))); break }
      }
    }
    return out
  }
  const groupName = (els) => {
    const e = els[0]
    const rg = e.closest('[role=radiogroup],[role=group]')
    if (rg) { const t = byIds(rg, 'aria-labelledby') || T(rg.getAttribute('aria-label')); if (t) return t }
    let c = up(e); while (c && !els.every((x) => c.contains(x))) c = up(c)
    if (!c) return ''
    const fs = e.closest('fieldset')
    if (fs && fs.querySelector(':scope > legend') && fs.querySelectorAll(CONTROLS).length === els.length) {
      // The legend may name the question, or a whole section that happens to hold one question.
      const legend = fs.querySelector(':scope > legend')
      for (let n = c; n && n !== fs; n = up(n)) {
        let near = ''; for (const k of n.childNodes) { if (has(k)) break; near = T(text(k)) || near }
        for (let p = n.previousSibling; !near && p; p = p.previousSibling) if (p !== legend && !has(p)) near = T(text(p))
        if (near && !/^\(?(please |bitte )?(select|choose|tick|check|mark|wahlen)/i.test(near)) return near
      }
      return T(text(legend))
    }
    // Text inside the container ahead of the first option.
    let lead = ''
    const branch = [...c.childNodes]
    for (const n of branch) { if (has(n)) break; const t = T(text(n)); if (t) lead = t }
    return lead || before(c, 3, 300)
  }
  const skip = (e) => {
    // A date picker often locks its box so that people must use the calendar. It still needs an answer.
    const picker = e.readOnly && e.tagName === 'INPUT' && /date|calend|picker|dob/i.test(`${e.className} ${e.name} ${e.id} ${ownLabel(e) || before(e, 3)}`)
    if (e.disabled || (e.readOnly && !picker) || e.closest('nav,[role=search],[aria-hidden=true]')) return true
    if (e.tagName === 'SELECT') { const o = [...e.options].map((x) => x.text); if (o.length < 40 && o.some((x) => /^english/i.test(x)) && o.some((x) => /deutsch|français|العربية|español/i.test(x))) return true }
    return false
  }
  const CAPTCHA_TEXT = /captcha|(enter|type) (the )?(above|below) (text|code|characters|image)|(text|code) (in|from) the (image|picture)|characters? (you see|shown|in the (image|picture))|not a robot|code shown|security code from the (image|picture)/i

  const observe = () => {
    reg.length = 0; btn.length = 0
    // A pop-up that asks for something comes first. What lies behind it cannot be used yet.
    const pop = deep(document, '[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true]').filter((d) => shown(d) && [...d.querySelectorAll(CONTROLS)].some(shown)).pop(), inPop = (e) => !pop || pop.contains(e)
    const fields = [], all = deep(document, CONTROLS).filter((e) => !skip(e) && inPop(e))
    const push = (f, els) => { reg.push(els); fields.push({ id: reg.length - 1, label: '', group: '', sections: sections(els[0]), hint: '', name: els[0].name || els[0].id || '', autocomplete: els[0].autocomplete && !/^(on|off)$/.test(els[0].autocomplete) ? els[0].autocomplete.split(' ').pop() : '', options: [], required: false, value: '', maxLength: 0, invalid: '', ...f }); const x = fields[fields.length - 1]; x.sections = x.sections.filter((t) => t !== x.group && t !== x.label) }
    const invalid = (e) => {
      const d = byIds(e, 'aria-errormessage') || (e.getAttribute('aria-invalid') === 'true' ? byIds(e, 'aria-describedby') || 'This field was rejected' : '')
      if (d) return d
      const near = up(e)?.querySelector('.error,.invalid-feedback,.field-error,[role=alert]')
      if (near && shown(near)) return T(text(near))
      return e.value && (e.classList.contains('is-invalid') || (e.classList.contains('ng-invalid') && e.classList.contains('ng-dirty'))) ? 'The form marked this answer as wrong' : ''
    }
    // Some forms draw the asterisk with styling, so it is in no text at all.
    const starred = (l) => !!l && (/(^|[-_ ])(mandatory|required|pflicht\w*)([-_ ]|$)/i.test(l.className || '') || /\*/.test(getComputedStyle(l, '::before').content + getComputedStyle(l, '::after').content))
    const req = (e, l) => e.required || starred(e.labels && e.labels[0]) || e.getAttribute('aria-required') === 'true' || /\*/.test(l) || /\(required\)/i.test(l)
    const done = new Set()
    for (const e of all) {
      if (done.has(e)) continue
      const role = e.getAttribute('role'), type = (e.type || '').toLowerCase()
      const lab = e.labels && e.labels[0]
      if (!shown(e) && !((type === 'radio' || type === 'checkbox' || type === 'file') && (shown(lab) || shown(up(e))))) continue
      if (type === 'password' || type === 'search') continue
      if (type === 'radio' || role === 'radio') {
        const root = e.closest('[role=radiogroup]') || e.form || document
        const set = type === 'radio' ? all.filter((x) => x.type === 'radio' && x.name === e.name && x.form === e.form) : all.filter((x) => x.getAttribute('role') === 'radio' && (x.closest('[role=radiogroup]') || document) === root)
        set.forEach((x) => done.add(x))
        const g = groupName(set), on = set.find((x) => x.checked || x.getAttribute('aria-checked') === 'true')
        push({ kind: 'choice', group: g, options: set.map((x) => ({ label: ownLabel(x), value: x.value || '' })), required: set.some((x) => req(x, g)) || e.closest('[role=radiogroup]')?.getAttribute('aria-required') === 'true', value: on ? ownLabel(on) : '', invalid: invalid(e) }, set)
        continue
      }
      if (type === 'checkbox' || role === 'checkbox') {
        // Two or more boxes under one question behave as a single choice, as on several consular forms.
        let c = up(e), set = [e]
        for (let i = 0; c && i < 5; i++, c = up(c)) { const s = all.filter((x) => c.contains(x)); if (s.length > 1) {
          // A lone box, such as a declaration, does not belong to a neighbouring question's boxes.
          const flat = s.every((x) => { if (done.has(x)) return false; for (let n = up(x); n && n !== c; n = up(n)) if (s.filter((y) => n.contains(y)).length > 1) return false; return true })
          set = flat && s.every((x) => x.type === 'checkbox') ? s : [e]; break
        } }
        const labels = set.map(ownLabel), q = set.length > 1 ? groupName(set) : ''
        const yesNo = labels.some((l) => /^(yes|ja|oui|s[iíì]|sim|evet)(\b|$)/i.test(l)) && labels.some((l) => /^(no|nein|non|n[aã]o|hay[ıi]r)(\b|$)/i.test(l))
        if (set.length > 1 && q && (yesNo || /[:?]\s*(\*|\(required\))?$/i.test(q))) {
          set.forEach((x) => done.add(x)); const on = set.find((x) => x.checked)
          push({ kind: 'choice', group: q, options: set.map((x, i) => ({ label: labels[i], value: x.value })), required: req(e, q), value: on ? ownLabel(on) : '', invalid: invalid(e) }, set); continue
        }
        const own = ownLabel(e), lead = own.length < 5 ? before(e, 4, 300) : ''
        push({ kind: 'checkbox', label: lead || own, group: '', required: req(e, own), value: (e.checked || e.getAttribute('aria-checked') === 'true') ? 'on' : '', invalid: invalid(e) }, [e]); continue
      }
      let label = ownLabel(e), group = ''
      let c = up(e), mates = []
      for (let i = 0; c && i < 3; i++, c = up(c)) { mates = all.filter((x) => c.contains(x)); if (mates.length > 1) break }
      const small = (x) => (x.tagName === 'SELECT' ? /\b(1|01|jan|2026|2025|day|month|year)\b/i.test(x.innerText.slice(0, 400)) && x.options.length > 9 : x.maxLength > 0 && x.maxLength <= 4)
      if ((mates.length === 2 || mates.length === 3) && mates.every(small)) {
        const bare = /^(day|month|year|dd|mm|yyyy|tag|monat|jahr|jour|mois|année)$/i
        const lead = groupName(mates); const first = ownLabel(mates[0])
        group = lead && !bare.test(T(lead)) ? lead : bare.test(first) ? before(c, 3) : first
        if (label === group) label = ''
      }
      if (!label && !group) label = e.closest('td') && e.closest('td').previousElementSibling && !has(e.closest('td').previousElementSibling) ? T(text(e.closest('td').previousElementSibling)) : before(e, 3)
      // "(DD/MM/YYYY)" is often printed after the box, in a cell of its own.
      let tail = ''; for (let n = e, i = 0; n && i < 3 && !tail; i++, n = up(n)) { if (i && n.querySelectorAll(CONTROLS).length > 1) break; for (let p = n.nextSibling; p; p = p.nextSibling) { if (has(p)) break; const t = T(text(p)); if (t) { tail = t; break } } }
      tail = /^\(?[dmyjta\d]{1,4}[-./ ][dmyjta\d]{1,4}[-./ ][dmyjta\d]{2,4}\)?$/i.test(tail) ? tail : ''
      const hint = T([e.placeholder, tail, byIds(e, 'aria-describedby'), e.title].filter(Boolean).join(' '))
      if (!label && !group) label = T(e.placeholder || e.title)
      const list = e.list ? [...e.list.options].map((o) => ({ label: o.label || o.value, value: o.value })) : []
      const kind = e.tagName === 'SELECT' ? 'select' : e.tagName === 'TEXTAREA' ? 'textarea' : type === 'file' ? 'file' : type === 'date' ? 'date' : role === 'combobox' || e.getAttribute('aria-autocomplete') === 'list' ? 'combobox' : 'text'
      const options = kind === 'select' ? [...e.options].map((o) => ({ label: T(o.text), value: o.value })) : list
      const sel = kind === 'select' && e.selectedIndex >= 0 ? e.options[e.selectedIndex] : null
      const blank = sel && (!sel.value || /^(-+|please|select|choose|bitte|sélection)/i.test(T(sel.text)) || !T(sel.text))
      push({ kind, label, group, hint, options, required: req(e, label + group), value: sel ? (blank ? '' : T(sel.text)) : kind === 'file' ? (e.files.length ? e.files[0].name : '') : e.value !== undefined ? e.value : T(e.innerText), maxLength: e.maxLength > 0 ? e.maxLength : 0, invalid: invalid(e) }, [e])
    }
    // A box added under the same label borrows its asterisk. It is only required if it says so itself.
    const told = new Set()
    for (const f of fields) { const k = `${f.sections[0] || ''}|${f.label || f.group}|${f.kind}`, e = reg[f.id][0], part = f.group && f.label !== f.group && f.label; if (told.has(k) && !part) f.required = !!e.required || e.getAttribute('aria-required') === 'true'; told.add(k) }
    const buttons = deep(document, 'button,input[type=submit],input[type=button],input[type=image],a[role=button],a.btn,a.button,[role=button]').filter((e) => shown(e) && !e.closest('nav,[role=dialog][aria-hidden=true]') && inPop(e)).map((e) => {
      btn.push(e); return { id: btn.length - 1, text: T(e.tagName === 'INPUT' ? e.value || e.alt : e.innerText || e.getAttribute('aria-label')), disabled: e.disabled || e.getAttribute('aria-disabled') === 'true', submit: e.type === 'submit', to: e.form ? `form ${[...document.forms].indexOf(e.form)}` : (e.closest('a[href]') || {}).href || '' }
    }).filter((b) => b.text)
    const body = document.body ? document.body.innerText : ''
    // The reCAPTCHA badge in a corner watches quietly and asks nothing.
    const frames = [...document.querySelectorAll('iframe')].filter((f) => shown(f) && !/size=invisible/.test(f.src) && !f.closest('.grecaptcha-badge')).map((f) => f.src)
    const token = document.querySelector('[name="g-recaptcha-response"],[name="h-captcha-response"],[name="cf-turnstile-response"]')
    const capField = fields.find((f) => CAPTCHA_TEXT.test(`${f.label} ${f.group} ${f.name} ${f.hint}`))
    const capFrame = frames.some((s) => /recaptcha|hcaptcha|turnstile|challenges\.cloudflare|arkose|funcaptcha/i.test(s))
    const alerts = deep(document, '[role=alert],.error-summary,.validation-summary-errors,.alert-danger').filter(shown).map((e) => T(text(e))).filter(Boolean)
    return {
      fields, buttons,
      signals: {
        captcha: (capFrame && !(token && token.value)) || (!!capField && !capField.value), captchaField: capField ? capField.id : -1,
        password: deep(document, 'input[type=password]').some(shown),
        otp: fields.some((f) => /one[- ]time (code|password)|verification code|\botp\b|code (we )?sent|einmalcode/i.test(`${f.label} ${f.group}`) || f.autocomplete === 'one-time-code'),
        payment: fields.some((f) => /^cc-/.test(f.autocomplete) || /card number|kartennummer|cvv|cvc/i.test(f.label)) || frames.some((s) => /stripe|checkout|adyen|paytabs|paymob/i.test(s)),
        checking: fields.length === 0 && (/^just a moment/i.test(document.title) || /performing security verification|checking (if the site connection is secure|your browser)|verify(ing)? (that )?you are (a )?human/i.test(body.slice(0, 1500))),
        refused: /access denied|your request (was|has been) blocked|too many requests|you have been blocked|unusual traffic/i.test(body.slice(0, 1500)) && fields.length === 0,
        missing: fields.length === 0 && /\/page-?not-?found\b|\/404\b|\bsession (has )?(expired or invalid|(has )?expired or become invalid)\b|\b(page|site)( you requested| you are looking for)? (was |is |could |can ?)?(not|not be) (found|available)\b|\berror 404\b|\b404 (error|not found)\b/i.test(`${location.pathname} ${document.title} ${body.slice(0, 700)}`),
        reference: (body.match(/(?:(?:reference|application|confirmation|booking)\s*(?:number|no\.?|id|code|reference)|reference)\s*(?:is\b)?\s*[:#]?\s*([A-Z0-9-]*\d[A-Z0-9-]{3,}|[A-Z]{2,}-[A-Z0-9-]{4,})/i) || [])[1] || '',
        thanks: /(application|appointment|booking|request)[^.]{0,40}(submitted|received|confirmed|booked|complete)/i.test(body),
        alerts,
      },
      title: document.title, heading: T((deep(document, 'h1').filter(shown)[0] || {}).innerText), lang: document.documentElement.lang || '',
    }
  }

  const fire = (e, ...types) => types.forEach((t) => e.dispatchEvent(new Event(t, { bubbles: true, composed: true })))
  const setValue = (e, v) => {
    const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    e.focus({ preventScroll: true }); Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, v)
    e.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: v, inputType: 'insertText' })); fire(e, 'change'); e.blur()
  }
  const read = (id) => {
    const els = reg[id]; if (!els || !els[0].isConnected) return null
    const e = els[0]
    if (els.length > 1 || e.type === 'radio' || e.getAttribute('role') === 'radio') { const i = els.findIndex((x) => x.checked || x.getAttribute('aria-checked') === 'true'); return String(i) }
    if (e.type === 'checkbox' || e.getAttribute('role') === 'checkbox') return String(e.checked || e.getAttribute('aria-checked') === 'true')
    if (e.tagName === 'SELECT') return String(e.selectedIndex)
    return e.value !== undefined ? e.value : T(e.innerText)
  }
  /** Types a whole page of answers in one round trip. Returns what each control holds afterwards. */
  const apply = (acts) => {
    for (const { id, action } of acts) {
      const els = reg[id]; if (!els || !els[0].isConnected) continue
      const e = els[0]
      if (action.type === 'text') setValue(e, action.value)
      else if (action.type === 'check') { if ((e.checked || e.getAttribute('aria-checked') === 'true') !== action.on) e.click() }
      else if (e.tagName === 'SELECT') { if (e.selectedIndex !== action.index) { e.selectedIndex = action.index; fire(e, 'input', 'change'); } }
      else if (els.length > 1 || e.type === 'radio' || e.getAttribute('role') === 'radio') { const x = els[action.index]; if (x && !(x.checked || x.getAttribute('aria-checked') === 'true')) x.click() }
      else if (e.list) setValue(e, e.list.options[action.index].value)
    }
    return acts.map((a) => read(a.id))
  }
  /** Each room or fare on a page that lists several: its button and the words around it. */
  let picks = []
  const offers = () => {
    picks = deep(document, 'button,a,[role=button],input[type=submit]').filter((e) => shown(e) && !e.disabled && /^(select|choose|reserve|book|pick)( (now|this|room|rate|offer|this room|this rate))?$/i.test(T(e.innerText || e.value || '')))
    return picks.map((b) => { let n = b, box = b; for (let k = 0; k < 9 && (n = up(n)); k++) { if (picks.some((x) => x !== b && n.contains(x))) break; box = n } return box.innerText || '' })
  }
  /** Waits until the page stops changing. No fixed sleeps. */
  const settle = (quiet, max) => new Promise((res) => {
    let t = setTimeout(end, quiet); const cap = setTimeout(end, max)
    const o = new MutationObserver(() => { clearTimeout(t); t = setTimeout(end, quiet) })
    function end() { clearTimeout(t); clearTimeout(cap); o.disconnect(); res(true) }
    // Components with their own shadow tree change without the document noticing.
    const what = { subtree: true, childList: true, attributes: true, characterData: true }, roots = (r) => { o.observe(r, what); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) roots(e.shadowRoot) }) }; roots(document)
  })

  /** Changes whenever the applicant would see something different. */
  const print = () => { let h = 0; const s = (document.body ? document.body.innerText : '') + deep(document, CONTROLS).map((e) => e.name || e.id).join(); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return location.href + h }
  /** Turns down optional cookies, so the banner stops covering the form. Never accepts anything. */
  const declineCookies = () => {
    const no = deep(document, 'button,a,[role=button]').find((b) => shown(b) && /^(deny|decline|refuse|reject)( all| optional| additional| non-?essential)?( cookies)?$|^accept (only )?(strictly )?(necessary|essential)( cookies)?( only)?$|^(only|use)? ?(strictly )?(necessary|essential)( cookies)?( only)?$|^(alle )?ablehnen$|^(tout )?refuser( tout)?$|^rechazar( todo| todas)?$|^rifiuta( tutto)?$/i.test(T(b.innerText || b.getAttribute('aria-label'))) && (() => { for (let n = up(b), i = 0; n && i < 6; i++, n = up(n)) if (/cookie/i.test((n.innerText || '').slice(0, 1500)) && n !== document.body) return true; return false })())
    if (no) no.click(); return !!no
  }
  /** Our lists of labels are strongest in English. If the page offers it in its own language menu, take it before anything is typed. */
  const english = () => {
    const lang = (document.documentElement.lang || '').toLowerCase()
    for (const e of deep(document, 'select').filter(shown)) {
      const o = [...e.options].map((x) => T(x.text)), i = o.findIndex((x) => /^english( \((uk|us|gb)\))?$/i.test(x))
      if (i < 0 || e.selectedIndex === i || !o.some((x) => /^(deutsch|français|العربية|español|italiano|türkçe|português|русский|中文)$/i.test(x))) continue
      e.selectedIndex = i; fire(e, 'input', 'change'); return true
    }
    if (!lang || lang.startsWith('en')) return false
    const a = deep(document, 'a[hreflang^=en],a[lang^=en]').find(shown) || deep(document, 'header a,nav a').find((x) => shown(x) && /^(english|en)$/i.test(T(x.innerText)))
    if (a) a.click(); return !!a
  }
  /** A custom dropdown shows its options only once it is opened. */
  const options = () => deep(document, '[role=option]').filter(shown)
  const openCombo = async (id, typed) => {
    const e = reg[id] && reg[id][0]; if (!e) return []
    const wait = async (ms) => { for (let t = 0; t < ms && !options().length; t += 40) await new Promise((r) => setTimeout(r, 40)) }
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) e.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true })); e.click(); e.focus?.(); await wait(800)
    if (!options().length && e.tagName === 'INPUT') { setValue(e, typed.slice(0, 12)); e.focus(); await wait(1500) }
    await settle(40, 1000); return options().map((o) => T(o.innerText))
  }
  const pickCombo = async (i) => { const o = options()[i]; if (!o) return false; for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) o.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true })); o.click(); await settle(40, 1000); return true }
  const slotEls = []
  const slots = () => {
    slotEls.length = 0
    const out = [], off = (e) => e.disabled || e.getAttribute('aria-disabled') === 'true' || /(^|[-_ ])(disabled|unavailable|full|booked|inactive|closed|off|past)([-_ ]|$)/i.test(typeof e.className === 'string' ? e.className : '')
    const month = (e) => { for (let n = up(e), i = 0; n && i < 8; i++, n = up(n)) { const m = (n.innerText || '').slice(0, 400).match(/([A-Za-zÀ-ÿ]{3,10})\.?\s+(20\d\d)/); if (m) return `${m[1]} ${m[2]}` } return '' }
    for (const e of deep(document, 'button,a,td,[role=gridcell],[role=button],[role=option]')) {
      if (!shown(e) || off(e) || (e.tagName === 'TD' && e.querySelector('button,a')) || (up(e) && off(up(e)))) continue
      const t = T(e.innerText)
      if (/^\d{1,2}[:.]\d{2}(\s?[ap]m)?$/i.test(t)) { slotEls.push(e); out.push({ id: slotEls.length - 1, kind: 'time', raw: t, month: '' }); continue }
      const d = e.dataset.date || e.getAttribute('datetime') || e.getAttribute('aria-label') || e.title || ''
      if (/\d/.test(d) && /(20\d\d)/.test(d)) { slotEls.push(e); out.push({ id: slotEls.length - 1, kind: 'date', raw: d, month: '' }) }
      else if (/^\d{1,2}$/.test(t) && +t >= 1 && +t <= 31) { const m = month(e); if (m && (e.tagName !== 'TD' || getComputedStyle(e).cursor === 'pointer')) { slotEls.push(e); out.push({ id: slotEls.length - 1, kind: 'date', raw: t, month: m }) } }
    }
    const next = deep(document, 'button,a,[role=button]').find((e) => shown(e) && !off(e) && /^(next( month)?|›|»|>|nächster monat|mois suivant)$/i.test(T(e.getAttribute('aria-label') || e.innerText)))
    return { slots: out, next: !!next, clickNext: undefined }
  }
  /** Everything a person could press right now. Things under a pop-up are left out, because a click would not reach them. */
  let items = []
  const DIALOG = '[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true]'
  const hit = (e) => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true
    let t = document.elementFromPoint(x, y); while (t && t.shadowRoot && t.shadowRoot.elementFromPoint(x, y) && t.shadowRoot.elementFromPoint(x, y) !== t) t = t.shadowRoot.elementFromPoint(x, y)
    for (let n = t; n; n = up(n)) if (n === e) return true
    return !!t && e.contains(t)
  }
  const nameOf = (e) => T(e.tagName === 'INPUT' ? e.value || e.alt || e.title : (e.innerText || '').slice(0, 200) || e.getAttribute('aria-label') || e.title || (e.querySelector('img[alt]') || {}).alt || '')
  const roleOf = (e) => e.getAttribute('role') || (e.tagName === 'A' ? 'link' : e.tagName === 'SUMMARY' ? 'expander' : 'button')
  const survey = () => {
    // Of several pop-ups, only the one on top can be pressed. If something else covers them all, that comes first.
    let box = deep(document, DIALOG).filter(shown).reverse().find((d) => deep(d, 'button,a,[onclick],[role=button],summary').some((e) => shown(e) && hit(e)))
    const named = 'a[href],button,summary,input[type=submit],input[type=button],input[type=image],[role=button],[role=link],[role=tab],[role=menuitem],[onclick]'
    const sure = deep(document, named), extra = deep(document, 'div,span,li,td,img,svg,p,h2,h3,h4,label,a:not([href])').filter((e) => getComputedStyle(e).cursor === 'pointer' && !(up(e) && getComputedStyle(up(e)).cursor === 'pointer') && !sure.some((x) => x.contains(e) || e.contains(x)) && !has(e) && !(e.tagName === 'LABEL' && e.control))
    items = [...sure, ...extra].filter((e) => shown(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true' && (!box || box.contains(e)) && hit(e))
    return {
      items: items.map((e, id) => { const head = sections(e)[0] || ''; return { id, role: roleOf(e), text: nameOf(e).slice(0, 160), to: e.tagName === 'A' ? e.href : '', download: e.hasAttribute('download'), state: e.getAttribute('aria-expanded') === 'false' ? 'closed' : e.getAttribute('aria-expanded') === 'true' ? 'open' : e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-current') ? 'current' : '', near: head } }).filter((i) => i.text),
      text: T((box || document.body || {}).innerText).slice(0, 9000), dialog: box ? T(box.innerText).slice(0, 1200) : '', title: document.title, more: scrollY + innerHeight < document.documentElement.scrollHeight - 40,
    }
  }
  /** The pressable thing at a point, for a press seen on a picture. */
  const at = (x, y) => { let e = document.elementFromPoint(x, y); while (e && e.shadowRoot && e.shadowRoot.elementFromPoint(x, y) && e.shadowRoot.elementFromPoint(x, y) !== e) e = e.shadowRoot.elementFromPoint(x, y); for (let n = e, i = 0; n && i < 8; i++, n = up(n)) { const k = items.indexOf(n); if (k >= 0) return k } return -1 }
  /** A notice with nothing to decide: one way out, and no word of sending, paying or agreeing. */
  const notice = () => {
    const box = deep(document, DIALOG).filter(shown).pop(); if (!box || [...box.querySelectorAll(CONTROLS)].some(shown)) return false
    if (/\b(submit|sign|pay|delete|agree|accept|terms|consent|declar|confirm|cookie|are you sure)/i.test(box.innerText)) return false
    const out = deep(box, 'button,a,[role=button]').filter(shown).find((b) => /^(close|ok|okay|got it|dismiss|continue|understood|x|×|✕|no thanks|not now|stay signed in|keep me signed in|continue session|schlie(ß|ss)en|verstanden|fermer|cerrar|chiudi|fechar|kapat)$/i.test(T(b.innerText || b.getAttribute('aria-label'))))
    if (out) out.click(); return !!out
  }
  /** A link that would open a second tab opens here instead, so the work goes on in one place. */
  const stay = (e) => { const a = e && e.closest && e.closest('a[target],form[target]'); if (a && a.target !== '_self') a.target = '_self'; return e }
  /** A press that waits its turn: scrolled into view, and only if nothing lies on top. */
  const tap = (e) => {
    if (!e || !e.isConnected) return 'gone'
    e.scrollIntoView({ block: 'center', behavior: 'instant' }); if (!hit(e)) return 'covered'
    stay(e); setTimeout(() => e.click(), 0); return 'ok'
  }
  // The person's own clicks and keys in this page mean they want the wheel.
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, (e) => { if (e.isTrusted) window.__clemTouched = true }, true)
  window.__clem = {
    survey, at, notice, english, touched: () => { const t = !!window.__clemTouched; window.__clemTouched = false; return t },
    // The same presses for a page reached through the companion, which has no hand of its own.
    pressButton: (i) => tap(btn[i]), pressItem: (i) => tap(items[i]), pressOffer: (i) => tap(picks[i]),
    escape: () => { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true },
    scrollDown: () => { const y = scrollY; scrollBy(0, innerHeight * 0.8); return scrollY !== y }, words: () => (document.body ? document.body.innerText : '').slice(0, 60000),
    putFile: (id, name, type, b64) => { const e = reg[id] && reg[id][0]; if (!e) return false; const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type })); e.files = d.files; fire(e, 'input', 'change'); return true },
 item: (i) => stay(items[i]), offers, offer: (i) => picks[i], observe, apply, settle, slots, print, read, declineCookies, openCombo, pickCombo,
    el: (id, i = 0) => reg[id] && reg[id][i], button: (id) => stay(btn[id]), slot: (id) => slotEls[id],
    nextMonth: () => { const e = deep(document, 'button,a,[role=button]').find((x) => shown(x) && /^(next( month)?|›|»|>|nächster monat|mois suivant)$/i.test(T(x.getAttribute('aria-label') || x.innerText))); if (e) e.click(); return !!e },
  }
})()
