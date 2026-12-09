#!/usr/bin/env node
import ExcelJS from 'exceljs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const SYSTEM_START_DATE = '2027-01-01'
const args = parseArgs(process.argv.slice(2))
const config = {
  estateAliases: {},
  ...(args.config ? JSON.parse(fs.readFileSync(args.config, 'utf8')) : {}),
}
const issues = []
const plan = new Map()
const deposits = []
const renovations = []

function parseArgs(argv) {
  const parsed = { commit: false, out: 'import-report' }
  for (let i = 0; i < argv.length; i++) {
    const option = argv[i]
    if (option === '--commit') parsed.commit = true
    else if (option === '--occupancy') parsed.occupancy = argv[++i]
    else if (option === '--config') parsed.config = argv[++i]
    else if (option === '--out') parsed.out = argv[++i]
    else throw new Error(`Unknown option ${option}`)
  }
  if (!parsed.occupancy) throw new Error('--occupancy workbook path is required.')
  return parsed
}

function issue(sheet, row, estate, unit, text, blocking = false) {
  issues.push({
    sheet, row, estate: estate ?? '', unit: unit ?? '', issue: text,
    blocking: blocking ? 'YES' : 'NO',
  })
}

function cellValue(cell) {
  let value = cell?.value
  if (value == null) return null
  if (value instanceof Date) return value
  if (typeof value === 'object') {
    if ('result' in value) value = value.result
    else if (value.richText) value = value.richText.map(part => part.text).join('')
    else if ('text' in value) value = value.text
    else return null
    if (value instanceof Date) return value
    if (value && typeof value === 'object') return null
  }
  if (typeof value === 'string') {
    value = value.trim()
    if (!value || value === '#ERROR!' || value === '#REF!') return null
  }
  return value
}

const str = value => value == null ? null : String(value).trim() || null
const num = value => {
  if (typeof value === 'number') return value
  if (typeof value !== 'string') return null
  const text = value.replace(/ugx|,|\s/gi, '')
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null
}
const normName = value => String(value ?? '').toLowerCase()
  .replace(/\(.*?\)/g, '')
  .replace(/-\s*(commenced|increased|needs).*$/i, '')
  .replace(/\bestates?\b/g, '')
  .replace(/[^a-z0-9]/g, '')
const cleanEstate = value => String(value ?? '')
  .replace(/\(.*?\)/g, '')
  .replace(/\s*-\s*(commenced|increased|needs).*$/i, '')
  .replace(/\s+/g, ' ')
  .trim()
const unitKey = value => String(value ?? '').toLowerCase()
  .replace(/\b(unit|hse|house|room)\b/g, '')
  .replace(/[^a-z0-9]/g, '')
const isVacant = value => /^\W*(vacant|empty)\b/i.test(String(value ?? ''))
const normalizePhone = value => {
  if (value == null) return { phone: null, alt: null, note: null }
  const text = String(value)
  const digits = (text.match(/\+?\d[\d\s-]{7,}\d/g) ?? [])
    .map(group => group.replace(/\D/g, ''))
    .map(group => group.startsWith('256') && group.length >= 12
      ? `0${group.slice(3)}`
      : group.length === 9 && group.startsWith('7') ? `0${group}` : group)
  return {
    phone: digits[0] ?? null,
    alt: digits[1] ?? null,
    note: /^[\d\s/+-]+$/.test(text.trim()) ? null : `Original contact text: ${text}`,
  }
}
const normalizeIdentity = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

function parseDate(value, defaultYear = 2026) {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (!value) return null
  const text = String(value).toLowerCase()
  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (isoMatch) {
    const isoDate = new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])))
    if (
      isoDate.getUTCFullYear() === Number(isoMatch[1])
      && isoDate.getUTCMonth() === Number(isoMatch[2]) - 1
      && isoDate.getUTCDate() === Number(isoMatch[3])
    ) return `${isoMatch[1]}-${String(Number(isoMatch[2])).padStart(2, '0')}-${String(Number(isoMatch[3])).padStart(2, '0')}`
    return null
  }
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
  let match = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(\d{4})?/)
  let day, month, year
  if (match) {
    day = Number(match[1]); month = months[match[2]]; year = Number(match[3] ?? defaultYear)
  } else {
    match = text.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?/)
    if (!match) return null
    day = Number(match[2]); month = months[match[1]]; year = Number(match[3] ?? defaultYear)
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

async function loadSheets(file, prefixes) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(file)
  const sheets = {}
  for (const prefix of prefixes) {
    const sheet = workbook.worksheets.find(item =>
      item.name.trim().toUpperCase().startsWith(prefix.toUpperCase())
    )
    if (!sheet) {
      sheets[prefix] = null
      continue
    }
    const rows = []
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      rows[rowNumber - 1] = Array.from({ length: 14 }, (_, index) => cellValue(row.getCell(index + 1)))
    })
    sheets[prefix] = rows
  }
  return sheets
}

function aliasesFor(name) {
  const match = Object.entries(config.estateAliases ?? {})
    .find(([source]) => normName(source) === normName(name))
  return match?.[1] ?? cleanEstate(name)
}

function ensureEstate(rawName, source) {
  const name = aliasesFor(rawName)
  const key = normName(name)
  if (!key) return null
  if (!plan.has(key)) plan.set(key, { name, source, dbId: null, units: new Map() })
  return plan.get(key)
}

function ensureUnit(estate, label, source) {
  const key = unitKey(label)
  if (!key) return null
  if (!estate.units.has(key)) {
    estate.units.set(key, {
      key, label, source, tenant: null, phone: null, alt: null, phoneNote: null,
      rent: null, vacant: false, listedRent: null, description: null, dueDay: 1,
      moveIn: null, handover: null, initialFeedback: null, followupFeedback: null,
    })
  }
  return estate.units.get(key)
}

function parseRoll(rows) {
  let currentEstate = null
  rows.forEach((row, index) => {
    if (!row) return
    const unitLabel = str(row[1])
    const tenantName = str(row[2])
    const contact = row[3]
    const rent = num(row[4])
    const looksLikePhone = /\d{7,}/.test(String(contact ?? '').replace(/[\s-]/g, ''))
    if (!unitLabel && tenantName && !looksLikePhone && rent == null) {
      currentEstate = ensureEstate(tenantName, 'occupancy')
      return
    }
    if (!currentEstate || (!unitLabel && !(tenantName && (contact != null || rent != null)))) return
    if (!unitLabel) {
      issue('ESTATES AND UNITS', index + 1, currentEstate.name, '', 'Occupied row has no unit label.', true)
      return
    }
    const unit = ensureUnit(currentEstate, unitLabel, 'occupancy')
    if (!unit) {
      issue('ESTATES AND UNITS', index + 1, currentEstate.name, unitLabel, 'Unit label cannot be normalized.', true)
      return
    }
    if (unit.tenant || unit.vacant) {
      issue('ESTATES AND UNITS', index + 1, currentEstate.name, unitLabel, 'Duplicate unit label; review the workbook.', true)
      return
    }
    if (isVacant(tenantName)) {
      unit.vacant = true
      unit.listedRent = rent
      return
    }
    if (!tenantName) {
      issue('ESTATES AND UNITS', index + 1, currentEstate.name, unitLabel, 'Occupied unit has no tenant name.', true)
      return
    }
    const parsedPhone = normalizePhone(contact)
    Object.assign(unit, {
      tenant: tenantName,
      phone: parsedPhone.phone,
      alt: parsedPhone.alt,
      phoneNote: parsedPhone.note,
      rent,
    })
    if (rent == null || rent <= 0) {
      issue('ESTATES AND UNITS', index + 1, currentEstate.name, unitLabel, 'Monthly rent is missing or not positive.', true)
    }
    if (!parsedPhone.phone) issue('ESTATES AND UNITS', index + 1, currentEstate.name, unitLabel, 'No usable phone number.', false)
  })
}

function parseVacant(rows) {
  rows.forEach((row, index) => {
    if (!row || num(row[1]) == null) return
    const estateName = str(row[2])
    const label = str(row[3])
    if (!estateName || !label) return
    const estate = ensureEstate(estateName, 'vacant-sheet')
    const unit = ensureUnit(estate, label, 'vacant-sheet')
    if (!unit) {
      issue('VACANT UNITS', index + 1, estateName, label, 'Unit label cannot be normalized.', true)
      return
    }
    if (unit.tenant) {
      issue('VACANT UNITS', index + 1, estate.name, label, 'Listed vacant but the tenant roll shows a tenant.', true)
      return
    }
    unit.vacant = true
    unit.listedRent = num(row[4]) ?? unit.listedRent
    unit.description = str(row[5]) ?? unit.description
  })
}

function parseNewTenants(rows) {
  rows.forEach((row, index) => {
    if (!row || num(row[1]) == null) return
    const estateName = str(row[2])
    const label = str(row[3])
    const tenantName = str(row[4])
    if (!estateName || !label) return
    const estate = plan.get(normName(aliasesFor(estateName)))
    const unit = estate?.units.get(unitKey(label))
    if (!unit || !unit.tenant) {
      issue('NEW TENANTS LIST', index + 1, estateName, label, 'Row does not match an occupied unit; onboarding details not imported.', false)
      return
    }
    if (!tenantName || normalizeIdentity(unit.tenant).slice(0, 6) !== normalizeIdentity(tenantName).slice(0, 6)) {
      issue('NEW TENANTS LIST', index + 1, estate.name, label, 'Tenant name does not match the current tenant roll.', false)
      return
    }
    unit.moveIn = parseDate(row[7])
    if (row[7] && !unit.moveIn) {
      issue('NEW TENANTS LIST', index + 1, estate.name, label, `Could not read move-in date "${row[7]}"; date left blank.`, false)
    }
    unit.initialFeedback = str(row[8])
    unit.followupFeedback = str(row[9])
    unit.handover = str(row[10])
  })
}

function parseDeposits(rows) {
  rows.forEach((row, index) => {
    if (!row || num(row[1]) == null || (!str(row[3]) && !str(row[4]))) return
    const estateName = str(row[2])
    if (estateName) ensureEstate(estateName, 'deposit')
    const dateText = str(row[9])
    deposits.push({
      row_number: index + 1,
      estate_name: estateName,
      unit_label: str(row[3]),
      tenant_name: str(row[4]),
      contact: normalizePhone(row[5]).phone ?? str(row[5]),
      deposit_amount: num(row[6]),
      amount_deducted: num(row[7]),
      balance_to_refund: num(row[8]),
      date_refunded: parseDate(dateText),
      status: str(row[10]),
      notes: dateText && !parseDate(dateText) ? `Refund date text: ${dateText}` : null,
      source: 'import',
    })
  })
}

function parseRenovations(rows) {
  rows.forEach((row, index) => {
    if (!row || num(row[1]) == null) return
    const estateName = str(row[2])
    const label = str(row[3])
    if (!estateName || !label) return
    ensureEstate(estateName, 'renovation')
    renovations.push({
      row_number: index + 1,
      estate_name: estateName,
      unit_label: label,
      size: str(row[4]),
      effective_date: parseDate(row[5]),
      status: /renovated and occupied|occupied/i.test(row[6] ?? '') ? 'Occupied' : 'Needs renovation',
      comment: str(row[6]),
      source: 'import',
    })
  })
}

function writeCsv(directory, name, rows) {
  const file = path.join(directory, name)
  if (!rows.length) {
    fs.writeFileSync(file, '')
    return
  }
  const columns = Object.keys(rows[0])
  const escape = value => {
    const text = value == null ? '' : String(value)
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  fs.writeFileSync(file, [columns.join(','), ...rows.map(row => columns.map(column => escape(row[column])).join(','))].join('\n'))
}

function stableUuid(value) {
  const bytes = crypto.createHash('sha1').update(`credo-dec-2026:${value}`).digest().subarray(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

async function readAll(query) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query.range(from, from + 999)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return rows
}

async function writeChunks(db, table, rows, options) {
  for (let start = 0; start < rows.length; start += 200) {
    const { error } = await db.from(table).upsert(rows.slice(start, start + 200), options)
    if (error) throw error
  }
}

async function main() {
  console.log('Reading occupancy workbook…')
  const sheets = await loadSheets(args.occupancy, [
    'ESTATES AND UNITS', 'VACANT UNITS', 'SECURITY DEPOSIT',
    'NEW TENANTS LIST', 'UNITS THAT NEED',
  ])
  if (!sheets['ESTATES AND UNITS']) throw new Error('Could not find the "ESTATES AND UNITS" sheet.')
  parseRoll(sheets['ESTATES AND UNITS'])
  if (sheets['VACANT UNITS']) parseVacant(sheets['VACANT UNITS'])
  if (sheets['NEW TENANTS LIST']) parseNewTenants(sheets['NEW TENANTS LIST'])
  if (sheets['SECURITY DEPOSIT']) parseDeposits(sheets['SECURITY DEPOSIT'])
  if (sheets['UNITS THAT NEED']) parseRenovations(sheets['UNITS THAT NEED'])
  if (!plan.size) throw new Error('No estate or unit rows were found; refusing to create an empty import report.')

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const db = url && key
    ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    : null
  if (args.commit && !db) {
    throw new Error('--commit requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell.')
  }

  let dbEstates = []
  const dbEstateByKey = new Map()
  if (db) {
    const { data, error } = await db.from('estates').select('id,name').order('name')
    if (error) throw error
    dbEstates = data ?? []
    for (const estate of dbEstates) {
      const key = normName(estate.name)
      if (dbEstateByKey.has(key)) {
        issue('DATABASE', '', estate.name, '', 'Multiple existing estates normalize to the same name; add an explicit alias or resolve the duplicate.', true)
      } else {
        dbEstateByKey.set(key, estate)
      }
    }
    for (const [key, estate] of plan) {
      const match = dbEstateByKey.get(key)
      if (match) {
        estate.dbId = match.id
        estate.dbName = match.name
      } else {
        issue('ESTATE MATCHING', '', estate.name, '', 'No existing estate matched. Add an estateAliases entry that targets an existing estate; this importer never creates estates.', true)
      }
    }
  } else {
    for (const estate of plan.values()) {
      issue('ESTATE MATCHING', '', estate.name, '', 'Could not verify against the app: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for a useful dry run.', false)
    }
  }

  const estateRows = [...plan.values()].map(estate => ({
    estate: estate.name,
    matched_in_app: estate.dbId ? `YES (${estate.dbName})` : 'UNVERIFIED / NO MATCH',
    units_in_workbook: estate.units.size,
    occupied: [...estate.units.values()].filter(unit => unit.tenant).length,
    vacant: [...estate.units.values()].filter(unit => !unit.tenant).length,
  }))
  const unitRows = [...plan.values()].flatMap(estate => [...estate.units.values()].map(unit => ({
    estate: estate.name,
    unit: unit.label,
    status: unit.tenant ? 'Occupied' : 'Vacant',
    tenant: unit.tenant ?? '',
    phone: unit.phone ?? '',
    monthly_rent: unit.rent ?? '',
    rent_due_day: unit.dueDay,
    move_in_date: unit.moveIn ?? '',
    due_day_note: 'Defaults to 1; verify in Occupancy before 1 January 2027.',
  })))
  const tenancyRows = [...plan.values()].flatMap(estate => [...estate.units.values()]
    .filter(unit => unit.tenant)
    .map(unit => ({
      estate: estate.name,
      unit: unit.label,
      tenant: unit.tenant,
      monthly_rent: unit.rent ?? '',
      rent_due_day: unit.dueDay,
      move_in_date: unit.moveIn ?? '',
      opening_arrears: 'NOT IMPORTED - enter manually in Arrears',
      paid_till: 'NOT IMPORTED - enter manually in Arrears',
    })))
  const blockingIssues = issues.filter(item => item.blocking === 'YES')
  const unitList = [...plan.values()].flatMap(estate =>
    [...estate.units.values()].map(unit => ({ estate, unit }))
  )
  const summary = [
    `Mode: ${args.commit ? 'COMMIT' : 'DRY RUN'}   System start: ${SYSTEM_START_DATE}`,
    `Existing estates matched: ${[...plan.values()].filter(estate => estate.dbId).length}/${plan.size}`,
    `Units: ${unitList.length}   Occupied: ${unitList.filter(item => item.unit.tenant).length}   Vacant: ${unitList.filter(item => !item.unit.tenant).length}`,
    `Opening arrears, paid-till dates, historical rent payments, and arrears follow-ups: NOT IMPORTED`,
    `Security deposits: ${deposits.length}   Renovation records: ${renovations.length}`,
    `Blocking issues: ${blockingIssues.length}   Warnings: ${issues.length - blockingIssues.length}`,
  ].join('\n')
  fs.mkdirSync(args.out, { recursive: true })
  writeCsv(args.out, 'estates.csv', estateRows)
  writeCsv(args.out, 'units.csv', unitRows)
  writeCsv(args.out, 'tenancies-to-import.csv', tenancyRows)
  writeCsv(args.out, 'security-deposits.csv', deposits)
  writeCsv(args.out, 'renovations.csv', renovations)
  writeCsv(args.out, 'issues-to-review.csv', issues)
  fs.writeFileSync(path.join(args.out, 'summary.txt'), summary)
  console.log(`\n${summary}\n\nReports written to ./${args.out}/`)

  if (!args.commit) return
  if (blockingIssues.length) {
    throw new Error(`Commit blocked: resolve the ${blockingIssues.length} blocking issue(s) in issues-to-review.csv first.`)
  }

  const estateIds = [...new Set([...plan.values()].map(estate => estate.dbId))]
  const existingUnits = await readAll(
    db.from('units').select('id,estate_id,unit_label,unit_key,description,listed_rent,active').in('estate_id', estateIds)
  )
  const existingUnitByKey = new Map(existingUnits.map(unit =>
    [`${unit.estate_id}|${unitKey(unit.unit_label)}`, unit]
  ))
  for (const { estate, unit } of unitList) {
    const existing = existingUnitByKey.get(`${estate.dbId}|${unit.key}`)
    if (existing && existing.unit_key !== unitKey(existing.unit_label)) {
      issue('DATABASE CONFLICT', '', estate.name, unit.label, 'The existing unit key does not match the app normalization rule. Resolve it before importing.', true)
    } else if (existing && !existing.active) {
      issue('DATABASE CONFLICT', '', estate.name, unit.label, 'Matching unit exists but is inactive. Review it in the app before importing.', true)
    }
  }
  if (issues.some(item => item.blocking === 'YES')) {
    writeCsv(args.out, 'issues-to-review.csv', issues)
    throw new Error('Commit blocked by inactive unit conflicts. Review issues-to-review.csv; no import writes have been made.')
  }
  const unitIdByKey = new Map([...existingUnitByKey].map(([key, unit]) => [key, unit.id]))
  const knownUnitIds = [...unitIdByKey.values()]
  const existingOccupancy = knownUnitIds.length
    ? await readAll(db.from('v_occupancy_unit_roll')
      .select('unit_id,tenant_name,phone,monthly_rent,move_in_date')
      .in('unit_id', knownUnitIds))
    : []
  const occupiedByUnit = new Map(existingOccupancy
    .filter(row => row.tenant_name)
    .map(row => [row.unit_id, row]))
  const existingTenants = await readAll(db.from('tenants').select('id,full_name,phone,phone_alt'))
  const existingTenantIdByIdentity = new Map()
  for (const tenant of existingTenants) {
    const name = normalizeIdentity(tenant.full_name)
    const phones = [tenant.phone, tenant.phone_alt].filter(Boolean)
      .map(phone => normalizePhone(phone).phone)
    if (phones.length) {
      for (const phone of phones) existingTenantIdByIdentity.set(`${name}|${phone}`, tenant.id)
    } else {
      existingTenantIdByIdentity.set(`${name}|`, tenant.id)
    }
  }

  const alreadyOpen = new Set()
  for (const { estate, unit } of unitList) {
    if (!unit.tenant) continue
    const unitId = unitIdByKey.get(`${estate.dbId}|${unit.key}`)
    if (!unitId) continue
    const existing = occupiedByUnit.get(unitId)
    if (!existing) continue
    const sameTenant = normalizeIdentity(existing.tenant_name) === normalizeIdentity(unit.tenant)
      && (!unit.phone || !existing.phone || normalizePhone(existing.phone).phone === unit.phone)
    const sameRent = Number(existing.monthly_rent) === Number(unit.rent)
    const sameMoveIn = !unit.moveIn || existing.move_in_date === unit.moveIn
    if (sameTenant && sameRent && sameMoveIn) {
      alreadyOpen.add(`${estate.dbId}|${unit.key}`)
    } else {
      issue('DATABASE CONFLICT', '', estate.name, unit.label, `Existing open tenancy is ${existing.tenant_name} at rent ${existing.monthly_rent}; workbook says ${unit.tenant} at rent ${unit.rent}. Resolve in the app before importing.`, true)
    }
  }
  if (issues.some(item => item.blocking === 'YES')) {
    writeCsv(args.out, 'issues-to-review.csv', issues)
    throw new Error('Commit blocked by existing unit/tenancy conflicts. Review issues-to-review.csv; no import writes have been made.')
  }

  const unitPayload = unitList.map(({ estate, unit }) => ({
    estate_id: estate.dbId,
    unit_label: unit.label,
    unit_key: unit.key,
    description: unit.description ?? existingUnitByKey.get(`${estate.dbId}|${unit.key}`)?.description ?? null,
    listed_rent: unit.vacant
      ? unit.listedRent ?? existingUnitByKey.get(`${estate.dbId}|${unit.key}`)?.listed_rent ?? null
      : existingUnitByKey.get(`${estate.dbId}|${unit.key}`)?.listed_rent ?? null,
    active: true,
  }))
  for (let start = 0; start < unitPayload.length; start += 200) {
    const { data, error } = await db.from('units')
      .upsert(unitPayload.slice(start, start + 200), { onConflict: 'estate_id,unit_key' })
      .select('id,estate_id,unit_label')
    if (error) throw error
    for (const unit of data ?? []) unitIdByKey.set(`${unit.estate_id}|${unitKey(unit.unit_label)}`, unit.id)
  }

  const tenantRows = []
  const tenancyRowsToWrite = []
  const importTenantIdByIdentity = new Map()
  for (const { estate, unit } of unitList) {
    if (!unit.tenant || alreadyOpen.has(`${estate.dbId}|${unit.key}`)) continue
    const identity = `${normalizeIdentity(unit.tenant)}|${unit.phone ?? ''}`
    let tenantId = importTenantIdByIdentity.get(identity)
    if (!tenantId) {
      tenantId = existingTenantIdByIdentity.get(identity)
      tenantId ??= stableUuid(`tenant|${identity}`)
      importTenantIdByIdentity.set(identity, tenantId)
      tenantRows.push({
        id: tenantId,
        full_name: unit.tenant,
        phone: unit.phone,
        phone_alt: unit.alt,
        notes: unit.phoneNote,
      })
    }
    const unitId = unitIdByKey.get(`${estate.dbId}|${unit.key}`)
    if (!unitId) throw new Error(`Unit ${estate.name} / ${unit.label} was not returned after upsert.`)
    tenancyRowsToWrite.push({
      id: stableUuid(`tenancy|${unitId}|${tenantId}`),
      unit_id: unitId,
      tenant_id: tenantId,
      monthly_rent: unit.rent,
      move_in_date: unit.moveIn,
      rent_due_day: unit.dueDay,
      handover_form_status: unit.handover,
      initial_feedback: unit.initialFeedback,
      followup_feedback: unit.followupFeedback,
    })
  }

  await writeChunks(db, 'tenants', tenantRows, { onConflict: 'id', ignoreDuplicates: true })
  await writeChunks(db, 'tenancies', tenancyRowsToWrite, { onConflict: 'id', ignoreDuplicates: true })

  const attachEstate = row => {
    const estate = row.estate_name
      ? dbEstateByKey.get(normName(aliasesFor(row.estate_name)))
      : null
    return {
      ...row,
      id: stableUuid(`${row.source}|${estate?.id ?? 'unassigned'}|${row.row_number}`),
      estate_id: estate?.id ?? null,
      row_number: undefined,
    }
  }
  await writeChunks(db, 'security_deposits', deposits.map(attachEstate), { onConflict: 'id' })
  await writeChunks(db, 'unit_renovations', renovations.map(attachEstate), { onConflict: 'id' })

  console.log(`\nCOMMIT DONE: ${tenancyRowsToWrite.length} tenancies, ${tenantRows.length} tenant rows, ${deposits.length} deposits, ${renovations.length} renovation rows.`)
  console.log('No estates were created. Historical arrears and paid-till values were not imported.')
}

main().catch(error => {
  console.error('\nIMPORT FAILED:', error.message ?? error)
  process.exitCode = 1
})
