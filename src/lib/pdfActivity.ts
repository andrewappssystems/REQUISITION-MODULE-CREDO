import {
  PDFDocument, StandardFonts, rgb,
  type Color, type PDFFont, type PDFImage, type PDFPage,
} from 'pdf-lib'
import type { AppAuditFilters } from '@/types'
import type { AuditDisplayGroup } from './auditFormat'
import { formatAuditDate, formatAuditDateTime } from './auditFormat'

const PAGE_WIDTH = 841.89
const PAGE_HEIGHT = 595.28
const MARGIN = 28
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
const FOOTER_SPACE = 25
const TABLE_HEADER_HEIGHT = 23
const FONT_SIZE = 7
const LINE_HEIGHT = 8.3
const CELL_PADDING = 5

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

const COLUMNS = [
  { label: 'Date and time (EAT)', width: 104 },
  { label: 'User', width: 112 },
  { label: 'Action', width: 52 },
  { label: 'Where', width: 190 },
  { label: 'What changed', width: 327 },
]

type ActivityPdfContext = {
  filters: AppAuditFilters
  userLabel: string
  areaLabel: string
  actionLabel: string
  generatedBy: string
  totalCount: number
  showingLatest: boolean
  groupBulk: boolean
}

function safeText(value: string) {
  return value
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\xFF]/g, '?')
}

function wrapText(value: string, font: PDFFont, size: number, maxWidth: number) {
  const text = safeText(value.trim())
  if (!text) return ['—']
  const lines: string[] = []
  for (const paragraph of text.split(/\n/)) {
    const words = paragraph.split(/\s+/)
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate
      } else {
        if (line) lines.push(line)
        if (font.widthOfTextAtSize(word, size) <= maxWidth) {
          line = word
        } else {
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
      }
    }
    if (line) lines.push(line)
  }
  return lines.length ? lines : ['—']
}

function detailsFor(group: AuditDisplayGroup) {
  if (group.events.length > 1) return [group.sentence]
  const item = group.events[0]
  const details = item.changes.map(change =>
    `${change.label}: ${change.oldValue} -> ${change.newValue}`)
  return [item.sentence, ...details]
}

function cleanFilename(value: string) {
  return value.replace(/[<>:"/\\|?*]/g, '_')
}

class ActivityPdf {
  private readonly document: PDFDocument
  private readonly logo: PDFImage
  private readonly regular: PDFFont
  private readonly bold: PDFFont
  private readonly context: ActivityPdfContext
  private page: PDFPage
  private y: number

  private constructor(
    document: PDFDocument,
    logo: PDFImage,
    regular: PDFFont,
    bold: PDFFont,
    context: ActivityPdfContext,
  ) {
    this.document = document
    this.logo = logo
    this.regular = regular
    this.bold = bold
    this.context = context
    this.page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    this.y = PAGE_HEIGHT - MARGIN
    this.drawHeader()
  }

  static async create(context: ActivityPdfContext) {
    const response = await fetch('/credo-logo.png')
    if (!response.ok) throw new Error('Could not load the Credo logo for the activity PDF.')
    const document = await PDFDocument.create()
    const [logo, regular, bold] = await Promise.all([
      document.embedPng(await response.arrayBuffer()),
      document.embedFont(StandardFonts.Helvetica),
      document.embedFont(StandardFonts.HelveticaBold),
    ])
    return new ActivityPdf(document, logo, regular, bold, context)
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
      while (text && font.widthOfTextAtSize(text, size) > options.maxWidth) text = text.slice(0, -1)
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
    const headerTop = PAGE_HEIGHT - MARGIN
    this.page.drawRectangle({
      x: MARGIN,
      y: headerTop - 47,
      width: CONTENT_WIDTH,
      height: 47,
      color: COLORS.navy,
    })
    this.page.drawImage(this.logo, {
      x: MARGIN + 8,
      y: headerTop - 42,
      width: 36,
      height: 36,
    })
    this.drawText('CREDO MANAGEMENT - ACTIVITY LOG', MARGIN + 54, headerTop - 15, {
      font: this.bold, size: 13, color: COLORS.white, maxWidth: CONTENT_WIDTH - 65,
    })

    const filters = this.context.filters
    const dateRange = `${formatAuditDate(filters.from)} to ${formatAuditDate(filters.to)}`
    const showing = this.context.showingLatest
      ? `Showing the latest 5,000 of ${this.context.totalCount.toLocaleString()} matching events`
      : `${this.context.totalCount.toLocaleString()} matching event${this.context.totalCount === 1 ? '' : 's'}`
    const paragraphs = [
      `Date range: ${dateRange}`,
      `User: ${this.context.userLabel}  |  Area: ${this.context.areaLabel}  |  Action: ${this.context.actionLabel}`,
      `Record name: ${filters.search || 'Any'}  |  Group bulk events: ${this.context.groupBulk ? 'Yes' : 'No'}`,
      `Generated by ${this.context.generatedBy} on ${formatAuditDateTime(new Date().toISOString())}`,
      showing,
    ]
    const infoLines = paragraphs.flatMap(paragraph =>
      wrapText(paragraph, this.regular, 6.8, CONTENT_WIDTH - 16))
    const infoHeight = Math.max(53, infoLines.length * 9 + 8)
    this.page.drawRectangle({
      x: MARGIN,
      y: headerTop - 47 - infoHeight,
      width: CONTENT_WIDTH,
      height: infoHeight,
      color: COLORS.lightNavy,
    })
    infoLines.forEach((line, index) => {
      this.drawText(line, MARGIN + 8, headerTop - 53 - index * 9, {
        font: index === infoLines.length - 1 ? this.bold : this.regular,
        size: 6.8,
        color: COLORS.darkNavy,
        maxWidth: CONTENT_WIDTH - 16,
      })
    })
    this.y = headerTop - 47 - infoHeight - 10
  }

  private addPage() {
    this.page = this.document.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    this.y = PAGE_HEIGHT - MARGIN
    this.drawHeader()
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
        font: this.bold, size: 6.7, color: COLORS.white, maxWidth: column.width - CELL_PADDING * 2,
      })
      x += column.width
    }
    this.y -= TABLE_HEADER_HEIGHT
  }

  private ensureSpace(height: number) {
    if (this.y - height < MARGIN + FOOTER_SPACE) {
      this.addPage()
      this.drawTableHeader()
    }
  }

  private drawGroup(group: AuditDisplayGroup, rowIndex: number) {
    const values = [
      formatAuditDateTime(group.event.created_at),
      group.actor,
      group.action,
      group.where,
      detailsFor(group).join('\n'),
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
      let availableLines = Math.floor((this.y - (MARGIN + FOOTER_SPACE) - 6) / LINE_HEIGHT)
      if (availableLines < 1) {
        this.addPage()
        this.drawTableHeader()
        availableLines = Math.floor((this.y - (MARGIN + FOOTER_SPACE) - 6) / LINE_HEIGHT)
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
        for (let index = 0; index < count; index += 1) {
          const text = lines[columnIndex][lineOffset + index]
          if (text) {
            this.drawText(text, x + CELL_PADDING, this.y - 3 - index * LINE_HEIGHT, {
              size: FONT_SIZE,
              font: columnIndex === 2 ? this.bold : this.regular,
              color: COLORS.black,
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

  draw(groups: AuditDisplayGroup[]) {
    this.drawTableHeader()
    if (!groups.length) {
      this.drawText('No activity matched the selected filters.', MARGIN + 6, this.y - 8, {
        size: 8, color: COLORS.gray, maxWidth: CONTENT_WIDTH - 12,
      })
      return
    }
    groups.forEach((group, index) => this.drawGroup(group, index))
  }

  async download() {
    const pages = this.document.getPages()
    pages.forEach((page, index) => {
      page.drawText('Confidential - audit log', {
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
    link.download = cleanFilename(`Activity Log - ${this.context.filters.from} to ${this.context.filters.to}.pdf`)
    document.body.appendChild(link)
    link.click()
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
      link.remove()
    }, 5000)
  }
}

export async function generateActivityPDF(groups: AuditDisplayGroup[], context: ActivityPdfContext) {
  const pdf = await ActivityPdf.create(context)
  pdf.draw(groups)
  await pdf.download()
}
