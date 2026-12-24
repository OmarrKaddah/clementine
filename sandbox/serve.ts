import { startSandbox } from './portal.ts'
const s = await startSandbox({ port: +(process.env.PORT ?? 4848), slotsOpen: true })
console.log(`Norvania practice portal: ${s.url}`)
