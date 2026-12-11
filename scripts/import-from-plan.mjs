#!/usr/bin/env node
// ============================================================================
// IMPORT FROM THE PLAN WORKBOOK  (estates, units, tenants, tenancies only)
//
//   Dry run (writes nothing):
//     node scripts/import-from-plan.mjs --plan ./Estate_Tenant_Import_Plan.xlsx
//   Real run (after migrations 012-014 are applied and the plan is signed off):
//     node scripts/import-from-plan.mjs --plan ./Estate_Tenant_Import_Plan.xlsx --commit
//
//   Shell environment (never in .env / Vercel):
//     SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//
// What it does NOT import (by design): opening arrears, security deposits,
// renovations, follow-up comments. Those are kept in Records_Not_Imported.xlsx.
// Every tenancy is on a 1st-of-month rent cycle (rent_due_day = 1).
// ============================================================================
import ExcelJS from 'exceljs'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const argv = process.argv.slice(2)
const opt = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }
const plan = opt('--plan'), commit = argv.includes('--commit')
if (!plan) { console.error('Usage: node scripts/import-from-plan.mjs --plan <workbook.xlsx> [--commit]'); process.exit(1) }

const val = c => {
  let v = c?.value; if (v == null) return null
  if (typeof v === 'object' && !(v instanceof Date)) v = 'result' in v ? v.result : v.richText ? v.richText.map(t => t.text).join('') : v.text ?? null
  if (typeof v === 'string') { v = v.trim(); if (v === '') return null }
  return v
}
const num = v => (typeof v === 'number' ? v : typeof v === 'string' && /^-?[\d,]+(\.\d+)?$/.test(v.trim()) ? parseFloat(v.replace(/,/g, '')) : null)
const unitKey = s => String(s ?? '').toLowerCase().replace(/\b(unit|hse|house|room)\b/g, '').replace(/[^a-z0-9]/g, '')
const bool = v => String(v).toUpperCase() === 'TRUE'

async function readSheet(wb, name) {
  const ws = wb.getWorksheet(name); if (!ws) throw new Error(`Sheet "${name}" not found in the workbook.`)
  const head = {}; ws.getRow(1).eachCell((c, i) => { head[String(val(c)).trim().toUpperCase()] = i })
  const rows = []
  ws.eachRow((row, n) => { if (n === 1) return; const o = { _row: n }; for (const [h, i] of Object.entries(head)) o[h] = val(row.getCell(i)); rows.push(o) })
  return rows
}
const problems = []

async function main() {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(plan)
  const estRows = (await readSheet(wb, 'Estates')).filter(r => r['PLAN ID'] && String(r['PLAN ID']).toUpperCase() !== 'TOTAL')
  const unitRows = (await readSheet(wb, 'Units')).filter(r => r['PLAN ID'])
  const estates = new Map(estRows.map(r => [r['PLAN ID'], r]))

  // validate
  for (const r of estRows) {
    if (!['Update existing', 'Create new', 'Hold (do not import)', 'Leave untouched'].includes(r['ACTION'])) problems.push(`Estates row ${r._row}: unknown ACTION "${r['ACTION']}"`)
    if (['Update existing', 'Create new'].includes(r['ACTION']) && !r['FINAL NAME']) problems.push(`Estates row ${r._row}: FINAL NAME is empty`)
    if (r['ACTION'] === 'Update existing' && !r['SYSTEM ESTATE ID']) problems.push(`Estates row ${r._row} (${r['FINAL NAME']}): "Update existing" needs the system estate ID`)
  }
  const keys = new Set(), todo = []
  for (const u of unitRows) {
    const e = estates.get(u['PLAN ID'])
    if (!e) { problems.push(`Units row ${u._row}: Plan ID "${u['PLAN ID']}" is not on the Estates sheet`); continue }
    const as = u['IMPORT AS']
    if (as === 'Skip' || !['Update existing', 'Create new'].includes(e['ACTION'])) continue
    if (!u['UNIT']) { problems.push(`Units row ${u._row}: UNIT is empty`); continue }
    if (as === 'Tenant' && !u['TENANT']) { problems.push(`Units row ${u._row}: IMPORT AS = Tenant but TENANT is empty`); continue }
    const k = `${u['PLAN ID']}|${unitKey(u['UNIT'])}`
    if (keys.has(k)) { problems.push(`Units row ${u._row}: duplicate unit "${u['UNIT']}" in ${e['FINAL NAME']}`); continue }
    keys.add(k); todo.push(u)
  }
  const held = unitRows.filter(u => estates.get(u['PLAN ID'])?.['ACTION'] === 'Hold (do not import)').length
  const tenants = todo.filter(u => u['IMPORT AS'] === 'Tenant'), vacant = todo.filter(u => u['IMPORT AS'] === 'Vacant unit')
  const cnt = a => estRows.filter(r => r['ACTION'] === a).length
  console.log(`\nPlan: ${plan}\nMode: ${commit ? 'COMMIT' : 'DRY RUN (nothing written)'}`)
  console.log(`Estates: create ${cnt('Create new')}, update ${cnt('Update existing')}, hold ${cnt('Hold (do not import)')}, untouched ${cnt('Leave untouched')}`)
  console.log(`Units to import: ${todo.length}  (tenants ${tenants.length}, vacant ${vacant.length})   Held back: ${held}`)
  console.log(`Tenants with no phone: ${tenants.filter(t => !t['PHONE']).length}   with a rent-cycle note: ${tenants.filter(t => t['RENT-CYCLE NOTE (SAVED ON THE TENANCY)']).length}`)
  if (problems.length) { console.log(`\nPROBLEMS (${problems.length}) - fix these in the workbook first:`); problems.forEach(p => console.log('  - ' + p)); if (commit) process.exit(1) }
  if (!commit) { console.log('\nDry run only. Re-run with --commit once the workbook is signed off.'); return }

  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell first.')
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const must = r => { if (r.error) throw new Error(r.error.message); return r.data }
  const chunk = (a, n = 150) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

  // 0. preflight: refuse to write anything if the new tables are missing
  for (const t of ['units', 'tenants', 'tenancies']) {
    const { error } = await db.from(t).select('id', { count: 'exact', head: true })
    if (error) throw new Error(`Table "${t}" is not available (${error.message}). Run migrations 013 and 014 first. Nothing was changed.`)
  }

  // 1. estates
  const dbEstates = must(await db.from('estates').select('id,name,notes,active,estate_code'))
  const byId = new Map(dbEstates.map(e => [e.id, e]))
  let next = Math.max(0, ...dbEstates.map(e => +(/^PROP-(\d+)$/.exec(e.estate_code ?? '')?.[1] ?? 0))) + 1
  const estId = new Map()
  for (const r of estRows) {
    const note = r['NOTE TO ADD TO THE ESTATE'], active = bool(r['FINAL ACTIVE'])
    const same = dbEstates.find(e => e.name.trim().toLowerCase() === String(r['FINAL NAME']).trim().toLowerCase())
    if (r['ACTION'] === 'Create new' && same) {
      estId.set(r['PLAN ID'], same.id)   // already created by an earlier run: reuse it, never duplicate
    } else if (r['ACTION'] === 'Create new') {
      const row = must(await db.from('estates').insert({ name: r['FINAL NAME'], estate_code: `PROP-${String(next++).padStart(3, '0')}`, property_type: 'Residential', active, notes: note }).select('id').single())
      estId.set(r['PLAN ID'], row.id)
    } else if (r['ACTION'] === 'Update existing') {
      const cur = byId.get(r['SYSTEM ESTATE ID']); if (!cur) throw new Error(`Estate ID ${r['SYSTEM ESTATE ID']} (${r['FINAL NAME']}) not found in the database.`)
      const notes = note && !(cur.notes ?? '').includes(note) ? [cur.notes, note].filter(Boolean).join(' | ') : cur.notes
      must(await db.from('estates').update({ name: r['FINAL NAME'], active, notes }).eq('id', cur.id))
      estId.set(r['PLAN ID'], cur.id)
    }
  }

  // 2. units
  const unitPayload = todo.map(u => ({ estate_id: estId.get(u['PLAN ID']), unit_label: u['UNIT'], unit_key: unitKey(u['UNIT']), listed_rent: u['IMPORT AS'] === 'Vacant unit' ? num(u['MONTHLY RENT (UGX)']) : null, notes: u['UNIT NOTE'], active: true }))
  const unitId = new Map()
  for (const part of chunk(unitPayload)) must(await db.from('units').upsert(part, { onConflict: 'estate_id,unit_key' }).select('id,estate_id,unit_key')).forEach(r => unitId.set(`${r.estate_id}|${r.unit_key}`, r.id))

  // 3. tenants + tenancies (skip units that already have an open tenancy)
  const open = new Set(must(await db.from('tenancies').select('unit_id').is('move_out_date', null)).map(r => r.unit_id))
  const tRows = [], tcyRows = []
  for (const u of tenants) {
    const uid = unitId.get(`${estId.get(u['PLAN ID'])}|${unitKey(u['UNIT'])}`)
    if (open.has(uid)) continue
    const tid = crypto.randomUUID()
    tRows.push({ id: tid, full_name: u['TENANT'], phone: u['PHONE'] ? String(u['PHONE']) : null, phone_alt: u['PHONE 2'] ? String(u['PHONE 2']) : null })
    tcyRows.push({ unit_id: uid, tenant_id: tid, monthly_rent: num(u['MONTHLY RENT (UGX)']) ?? 0, rent_due_day: 1, notes: u['RENT-CYCLE NOTE (SAVED ON THE TENANCY)'] })
  }
  for (const p of chunk(tRows)) must(await db.from('tenants').insert(p))
  for (const p of chunk(tcyRows)) must(await db.from('tenancies').insert(p))
  console.log(`\nCOMMIT DONE: ${estRows.filter(r => r['ACTION'] === 'Create new').length} estates created, ${estRows.filter(r => r['ACTION'] === 'Update existing').length} updated, ${unitPayload.length} units, ${tRows.length} tenants/tenancies.`)
}
main().catch(e => { console.error('\nIMPORT FAILED:', e.message ?? e); process.exit(1) })
