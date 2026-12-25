// Adds one robot run (scripts/robot-tester.mjs) to the robot-results
// branch's folder and drops the oldest past KEEP. Used only by
// .github/workflows/robot-tester.yml:
//   node robot-publish.mjs <run folder> <results folder>
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const KEEP = 20
const [, , from, to] = process.argv
const id = String(process.env.RUN_ID || '').replace(/\D/g, '') || String(Date.now())
const read = (f, or) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return or } }
const report = read(join(from, 'report.json'), { what: process.env.WHAT || '', ok: false, checks: [{ name: 'Robot', ok: false, problems: ['The robot stopped before it could finish.'], notes: [], pics: [] }] })
mkdirSync(join(to, 'runs'), { recursive: true })
if (existsSync(from)) cpSync(from, join(to, 'runs', id), { recursive: true })
const list = [{ id, at: Date.now(), branch: process.env.BRANCH || '', sha: String(process.env.SHA || '').slice(0, 8), ...report }, ...read(join(to, 'index.json'), []).filter((r) => r.id !== id)]
for (const old of list.slice(KEEP)) rmSync(join(to, 'runs', String(old.id).replace(/\D/g, '') || 'x'), { recursive: true, force: true })
writeFileSync(join(to, 'index.json'), JSON.stringify(list.slice(0, KEEP)))
// This branch is only pictures: the website must not build it.
writeFileSync(join(to, 'vercel.json'), JSON.stringify({ git: { deploymentEnabled: false } }))
