import {
  PDFDocument, StandardFonts, rgb,
  type Color, type PDFFont, type PDFImage, type PDFPage,
} from 'pdf-lib'
import { fmtCurrency } from './utils'
import { arrearsStatusText } from './arrearsMath'
import type { ArrearsPdfData, ArrearsPdfEstate, ArrearsPdfTenant } from '@/types'

const PAGE_WIDTH = 841.89
const PAGE_HEIGHT = 595.28
const MARGIN = 22
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
const FOOTER_SPACE = 24
const HEADER_HEIGHT = 75
const TABLE_HEADER_HEIGHT = 22
const LINE_HEIGHT = 7.4
const CELL_PADDING = 4
const FONT_SIZE = 6.3

const COLORS = {
  navy: rgb(0.106, 0.227, 0.420),
  darkNavy: rgb(0.071, 0.161, 0.322),
  lightNavy: rgb(0.910, 0.933, 0.969),
  white: rgb(1, 1, 1),
  black: rgb(0.102, 0.102, 0.102),
  gray: rgb(0.45, 0.45, 0.45),
  alternate: rgb(0.957, 0.961, 0.984),
  border: rgb(0.82, 0.85, 0.90),
}

const STATUS_COLORS: Record<ArrearsPdfTenant['status'], { fill: Color; text: Color; label: string }> = {
  red: { fill: rgb(0.99, 0.88, 0.88), text: rgb(0.55, 0.10, 0.10), label: 'RED' },
  amber: { fill: rgb(1, 0.94, 0.78), text: rgb(0.48, 0.30, 0.02), label: 'AMBER' },
  green: { fill: rgb(0.87, 0.95, 0.88), text: rgb(0.10, 0.38, 0.18), label: 'GREEN' },
  blue: { fill: rgb(0.87, 0.92, 0.99), text: rgb(0.10, 0.27, 0.55), label: 'BLUE' },
  not_set: { fill: rgb(0.91, 0.91, 0.91), text: rgb(0.30, 0.30, 0.30), label: 'NOT SET' },
}

const COLUMNS = [
  { label: 'Unit', width: 42 },
  { label: 'Tenant', width: 82 },
  { label: 'Phone', width: 59 },
  { label: 'Monthly rent', width: 58, align: 'right' as const },
  { label: 'Balance', width: 58, align: 'right' as const },
  { label: 'Months behind', width: 42, align: 'right' as const },
  { label: 'Paid till', width: 48 },
  { label: 'Status', width: 52 },
  { label: 'Rent-cycle note', width: 110 },
  { label: 'Latest follow-up', width: 246 },
]

type PdfMode = 'full' | 'agent' | 'all-agents'

export type ArrearsPdfOptions = {
  mode: PdfMode
  agentId?: string
  agentName?: string
  onlyMonthsBehind: boolean
  reportDate: string
  asOfDate: string
}

function safeText(value: string) {
  return value
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\xFF]/g, '?')
}

function dateLabel(value: string) {
  if (!value) return '—'
  const parsed = new Date(`${value}T12:00:00`)
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function wrapText(value: string, font: PDFFont, size: number, maxWidth: number) {
  const normalized = safeText(value.trim())
  if (!normalized) return ['—']
  const words = normalized.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate
      continue
    }
    if (line) lines.push(line)
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      line = word
      continue
    }
    let fragment = ''
    for (const character of word) {
      if (font.widthOfTextAtSize(fragment + character, size) > maxWidth && fragment) {
        lines.push(fragment)
        fragment = character
      } else {
        fragment += character
      }
    }
    line = fragment
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['—']
}

function followupText(tenant: ArrearsPdfTenant) {
  const followup = tenant.latest_followup
  if (!followup) return 'No follow-up recorded'
  const parts = [`${dateLabel(followup.followed_up_on)}${followup.note ? ` - ${followup.note}` : ''}`]
  if (followup.promise_date || followup.promise_amount !== null) {
    const promise = [
      followup.promise_date ? `Promise date ${dateLabel(followup.promise_date)}` : '',
      followup.promise_amount !== null ? `amount ${fmtCurrency(followup.promise_amount)}` : '',
    ].filter(Boolean).join(', ')
    parts.push(promise)
  }
  return parts.join('\n')
}

function tenantRows(estate: ArrearsPdfEstate, onlyMonthsBehind: boolean) {
  return estate.tenants
    .filter(tenant => tenant.balance > 0 && (!onlyMonthsBehind || tenant.months_behind >= 1))
    .sort((a, b) => b.months_behind - a.months_behind ||
      b.balance - a.balance ||
      a.unit_label.localeCompare(b.unit_label) ||
      a.tenant_name.localeCompare(b.tenant_name))
}

function estateTotal(tenants: ArrearsPdfTenant[]) {
  return tenants.reduce((total, tenant) => total + tenant.balance, 0)
}

function cleanFilename(value: string) {
  return value.replace(/[<>:"/\\|?*]/g, '_')
}

class ArrearsPdf {
  private readonly document: PDFDocument
  private readonly logo: PDFImage
  private readonly regular: PDFFont
  private readonly bold: PDFFont
  private readonly options: ArrearsPdfOptions
  private page: PDFPage
  private y: number

  private constructor(
    document: PDFDocument,
    logo: PDFImage,
    regular: PDFFont,
    bold: PDFFont,
    options: ArrearsPdfOptions,
  ) {
    this.document = document
    this.logo = logo
    this.regular = regular
    this.bold = bold
    this.options = options
    this.page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    this.y = PAGE_HEIGHT - MARGIN
    this.drawHeader()
  }

  static async create(options: ArrearsPdfOptions) {
    const response = await fetch('/credo-logo.png')
    if (!response.ok) throw new Error('Could not load the Credo logo for the arrears PDF.')
    const document = await PDFDocument.create()
    const [logo, regular, bold] = await Promise.all([
      document.embedPng(await response.arrayBuffer()),
      document.embedFont(StandardFonts.Helvetica),
      document.embedFont(StandardFonts.HelveticaBold),
    ])
    return new ArrearsPdf(document, logo, regular, bold, options)
  }

  private drawText(
    value: string,
    x: number,
    top: number,
    options: { size?: number; font?: PDFFont; color?: Color; maxWidth?: number } = {},
  ) {
    const font = options.font ?? this.regular
    const size = options.size ?? 8
    let text = safeText(value)
    if (options.maxWidth !== undefined) {
      while (text && font.widthOfTextAtSize(text, size) > options.maxWidth) {
        text = text.slice(0, -1)
      }
    }
    this.page.drawText(text, {
      x,
      y: top - size,
      font,
      size,
      color: options.color ?? COLORS.black,
    })
  }

  private drawHeader() {
    this.page.drawRectangle({
      x: MARGIN,
      y: PAGE_HEIGHT - MARGIN - HEADER_HEIGHT,
      width: CONTENT_WIDTH,
      height: HEADER_HEIGHT,
      color: COLORS.navy,
    })
    this.page.drawImage(this.logo, {
      x: MARGIN + 9,
      y: PAGE_HEIGHT - MARGIN - 57,
      width: 42,
      height: 42,
    })
    const title = this.options.mode === 'full'
      ? 'CREDO MANAGEMENT - FULL ARREARS REPORT'
      : this.options.mode === 'all-agents'
        ? 'CREDO MANAGEMENT - ARREARS BY AGENT'
        : `CREDO MANAGEMENT - ARREARS: ${this.options.agentName ?? 'AGENT'}`
    const monthsFilter = this.options.onlyMonthsBehind
      ? 'Only tenants 1 or more months behind'
      : 'All tenants with a positive balance'
    this.drawText(title, MARGIN + 60, PAGE_HEIGHT - MARGIN - 17, {
      font: this.bold, size: 12, color: COLORS.white, maxWidth: CONTENT_WIDTH - 72,
    })
    this.drawText(monthsFilter, MARGIN + 60, PAGE_HEIGHT - MARGIN - 37, {
      size: 8, color: COLORS.lightNavy, maxWidth: CONTENT_WIDTH - 72,
    })
    this.drawText(
      `Report date: ${dateLabel(this.options.reportDate)}    Balances as of: ${dateLabel(this.options.asOfDate)}    Opening balances as of: 31 Dec 2026`,
      MARGIN + 60,
      PAGE_HEIGHT - MARGIN - 56,
      { size: 7, color: COLORS.white, maxWidth: CONTENT_WIDTH - 72 },
    )
    this.y = PAGE_HEIGHT - MARGIN - HEADER_HEIGHT - 12
  }

  private addPage() {
    this.page = this.document.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    this.y = PAGE_HEIGHT - MARGIN
    this.drawHeader()
  }

  private ensureSpace(height: number) {
    if (this.y - height < MARGIN + FOOTER_SPACE) this.addPage()
  }

  private drawSectionHeading(title: string, subtitle?: string) {
    this.ensureSpace(subtitle ? 34 : 24)
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - 21,
      width: CONTENT_WIDTH,
      height: 21,
      color: COLORS.lightNavy,
    })
    this.drawText(title, MARGIN + 7, this.y - 6, {
      font: this.bold, size: 8.5, color: COLORS.darkNavy, maxWidth: CONTENT_WIDTH - 14,
    })
    this.y -= 24
    if (subtitle) {
      this.drawText(subtitle, MARGIN + 3, this.y, { size: 7, color: COLORS.gray, maxWidth: CONTENT_WIDTH - 6 })
      this.y -= 10
    }
  }

  private drawTableHeader() {
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - TABLE_HEADER_HEIGHT,
      width: CONTENT_WIDTH,
      height: TABLE_HEADER_HEIGHT,
      color: COLORS.navy,
    })
    let x = MARGIN
    for (const column of COLUMNS) {
      this.drawText(column.label, x + CELL_PADDING, this.y - 7, {
        font: this.bold, size: 6.1, color: COLORS.white, maxWidth: column.width - CELL_PADDING * 2,
      })
      x += column.width
    }
    this.y -= TABLE_HEADER_HEIGHT
  }

  private drawTenant(tenant: ArrearsPdfTenant, rowIndex: number) {
    const values = [
      tenant.unit_label,
      `${tenant.tenant_name}${tenant.is_vacated ? ' (VACATED)' : ''}`,
      tenant.phone || '—',
      fmtCurrency(tenant.monthly_rent),
      fmtCurrency(tenant.balance),
      String(Math.max(0, Math.ceil(Number(tenant.months_behind)))),
      dateLabel(tenant.paid_till_month),
      arrearsStatusText(tenant),
      tenant.rent_cycle_note || '—',
      followupText(tenant),
    ]
    const lines = values.map((value, index) => wrapText(
      value,
      this.regular,
      FONT_SIZE,
      COLUMNS[index].width - CELL_PADDING * 2,
    ))
    const lineCount = Math.max(...lines.map(cell => cell.length))
    let lineOffset = 0

    while (lineOffset < lineCount) {
      const availableLines = Math.floor((this.y - (MARGIN + FOOTER_SPACE) - 6) / LINE_HEIGHT)
      if (availableLines < 1) {
        this.addPage()
        this.drawTableHeader()
        continue
      }
      const count = Math.min(lineCount - lineOffset, availableLines)
      const rowHeight = count * LINE_HEIGHT + 6
      if (this.y - rowHeight < MARGIN + FOOTER_SPACE) {
        this.addPage()
        this.drawTableHeader()
        continue
      }
      this.page.drawRectangle({
        x: MARGIN,
        y: this.y - rowHeight,
        width: CONTENT_WIDTH,
        height: rowHeight,
        color: rowIndex % 2 === 0 ? COLORS.white : COLORS.alternate,
      })
      let x = MARGIN
      COLUMNS.forEach((column, columnIndex) => {
        if (columnIndex === 7) {
          const status = STATUS_COLORS[tenant.status]
          this.page.drawRectangle({
            x: x + 2,
            y: this.y - rowHeight + 2,
            width: column.width - 4,
            height: Math.max(12, rowHeight - 4),
            color: status.fill,
          })
        }
        for (let index = 0; index < count; index += 1) {
          const text = lines[columnIndex][lineOffset + index]
          if (text) {
            const textWidth = this.regular.widthOfTextAtSize(text, FONT_SIZE)
            const textX = COLUMNS[columnIndex].align === 'right'
              ? x + column.width - textWidth - CELL_PADDING
              : x + CELL_PADDING
            this.drawText(text, textX, this.y - 3 - index * LINE_HEIGHT, {
              size: FONT_SIZE,
              font: columnIndex === 7 ? this.bold : this.regular,
              color: columnIndex === 7 ? STATUS_COLORS[tenant.status].text : COLORS.black,
              maxWidth: column.width - CELL_PADDING * 2,
            })
          }
        }
        x += column.width
      })
      this.page.drawLine({
        start: { x: MARGIN, y: this.y - rowHeight },
        end: { x: MARGIN + CONTENT_WIDTH, y: this.y - rowHeight },
        thickness: 0.35,
        color: COLORS.border,
      })
      this.y -= rowHeight
      lineOffset += count
      if (lineOffset < lineCount) {
        this.addPage()
        this.drawTableHeader()
      }
    }
  }

  private drawEstate(estate: ArrearsPdfEstate, tenants: ArrearsPdfTenant[]) {
    const subtotal = estateTotal(tenants)
    this.drawSectionHeading(
      `${estate.estate_name} - Estate subtotal: ${fmtCurrency(subtotal)}`,
      estate.agent_name ? `Collection agent: ${estate.agent_name}` : undefined,
    )
    this.ensureSpace(TABLE_HEADER_HEIGHT + 12)
    this.drawTableHeader()
    if (!tenants.length) {
      this.drawText('No tenants match the selected report filter.', MARGIN + 5, this.y - 7, {
        size: 7, color: COLORS.gray, maxWidth: CONTENT_WIDTH - 10,
      })
      this.y -= 19
      return subtotal
    }
    tenants.forEach((tenant, index) => this.drawTenant(tenant, index))
    this.y -= 6
    return subtotal
  }

  private drawTotal(label: string, value: number) {
    this.ensureSpace(24)
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - 21,
      width: CONTENT_WIDTH,
      height: 21,
      color: COLORS.darkNavy,
    })
    this.drawText(label, MARGIN + 8, this.y - 6, {
      font: this.bold, size: 8.5, color: COLORS.white, maxWidth: CONTENT_WIDTH / 2,
    })
    const amount = fmtCurrency(value)
    const width = this.bold.widthOfTextAtSize(safeText(amount), 8.5)
    this.drawText(amount, MARGIN + CONTENT_WIDTH - width - 8, this.y - 6, {
      font: this.bold, size: 8.5, color: COLORS.white, maxWidth: width,
    })
    this.y -= 27
  }

  private drawAgentSection(name: string, estates: ArrearsPdfEstate[], onlyMonthsBehind: boolean) {
    const sectionTotal = estates.reduce((sum, estate) => {
      const filtered = tenantRows(estate, onlyMonthsBehind)
      this.drawEstate(estate, filtered)
      return sum + estateTotal(filtered)
    }, 0)
    this.drawTotal(`${name} - Section total`, sectionTotal)
    return sectionTotal
  }

  draw(data: ArrearsPdfData) {
    const filteredEstates = data.estates.map(estate => ({
      ...estate,
      tenants: tenantRows(estate, this.options.onlyMonthsBehind),
    }))
    let grandTotal = 0

    if (this.options.mode === 'full') {
      const estatesWithArrears = filteredEstates.filter(estate => estate.tenants.length > 0)
      if (!estatesWithArrears.length) {
        this.drawSectionHeading('No tenants match the selected report filter.')
      }
      for (const estate of estatesWithArrears) {
        grandTotal += this.drawEstate(estate, estate.tenants)
      }
      this.drawTotal('GRAND TOTAL', grandTotal)
      return
    }

    const assignedAgentNames = new Map<string, string>()
    for (const estate of filteredEstates) {
      if (estate.agent_id && estate.agent_name?.trim()) {
        assignedAgentNames.set(estate.agent_id, estate.agent_name.trim())
      }
    }
    const assignedAgents = [...assignedAgentNames.entries()]
      .sort(([, a], [, b]) => a.localeCompare(b))
    const unassignedEstates = filteredEstates.filter(estate => !estate.agent_id)
    if (this.options.mode === 'agent') {
      const selectedAgentId = this.options.agentId
      const selectedAgentName = this.options.agentName?.trim()
      if (!selectedAgentId || !selectedAgentName) {
        throw new Error('Choose a collection agent before downloading this report.')
      }
      const estates = filteredEstates.filter(estate =>
        estate.agent_id === selectedAgentId)
      this.drawSectionHeading(`Agent: ${selectedAgentName}`)
      grandTotal = this.drawAgentSection(selectedAgentName, estates, this.options.onlyMonthsBehind)
      this.drawTotal('GRAND TOTAL', grandTotal)
      return
    }

    if (!assignedAgents.length && !unassignedEstates.length) {
      this.drawSectionHeading('No estates are available for this report.')
    }
    for (const [agentId, name] of assignedAgents) {
      const estates = filteredEstates.filter(estate =>
        estate.agent_id === agentId)
      this.drawSectionHeading(`Agent: ${name}`)
      grandTotal += this.drawAgentSection(name, estates, this.options.onlyMonthsBehind)
    }
    if (unassignedEstates.length) {
      this.drawSectionHeading('Unassigned')
      grandTotal += this.drawAgentSection('Unassigned', unassignedEstates, this.options.onlyMonthsBehind)
    }
    this.drawTotal('GRAND TOTAL', grandTotal)
  }

  async download(filename: string) {
    const pages = this.document.getPages()
    pages.forEach((page, index) => {
      page.drawText(`Confidential - arrears`, {
        x: MARGIN,
        y: MARGIN - 13,
        font: this.regular,
        size: 7,
        color: COLORS.gray,
      })
      page.drawText(`Page ${index + 1} of ${pages.length}`, {
        x: PAGE_WIDTH - MARGIN - 76,
        y: MARGIN - 13,
        font: this.regular,
        size: 7,
        color: COLORS.gray,
      })
    })
    const bytes = await this.document.save()
    const buffer = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(buffer).set(bytes)
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/pdf' }))
    const link = document.createElement('a')
    link.href = url
    link.download = cleanFilename(filename)
    document.body.appendChild(link)
    link.click()
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
      link.remove()
    }, 5000)
  }
}

export async function generateArrearsPDF(data: ArrearsPdfData, options: ArrearsPdfOptions) {
  const pdf = await ArrearsPdf.create(options)
  pdf.draw(data)
  const modeName = options.mode === 'full'
    ? 'Full Arrears Report'
    : options.mode === 'all-agents'
      ? 'Arrears by All Agents'
      : `Arrears - ${options.agentName ?? 'Agent'}`
  const date = dateLabel(options.reportDate).replace(/\s/g, '-')
  await pdf.download(`${modeName} - ${date}.pdf`)
}
