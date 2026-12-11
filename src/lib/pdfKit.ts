import {
  PDFDocument, StandardFonts, rgb,
  type Color, type PDFFont, type PDFImage, type PDFPage,
} from 'pdf-lib'

const PAGE_WIDTH = 841.89
const PAGE_HEIGHT = 595.28
const MARGIN = 28
const FOOTER_SPACE = 20
const HEADER_HEIGHT = 54
const FILTER_HEIGHT = 24
const TABLE_HEADER_HEIGHT = 23
const ROW_HEIGHT = 21

export const PDF_COLORS = {
  navy: rgb(0.106, 0.227, 0.420),
  darkNavy: rgb(0.071, 0.161, 0.322),
  lightNavy: rgb(0.910, 0.933, 0.969),
  white: rgb(1, 1, 1),
  black: rgb(0.102, 0.102, 0.102),
  gray: rgb(0.45, 0.45, 0.45),
  alternate: rgb(0.957, 0.961, 0.984),
} satisfies Record<string, Color>

export type PdfTableColumn = {
  label: string
  width: number
  align?: 'left' | 'right'
}

export type PdfMetric = {
  label: string
  value: string
}

type PdfKitOptions = {
  title: string
  subtitle: string
  from: string
  to: string
  estateFilter?: string
}

type TableOptions = {
  fontSize?: number
  totals?: Array<string | number>
}

function pdfText(value: string | number) {
  return String(value)
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\xFF]/g, '?')
}

export function formatPdfDate(value: string) {
  if (!value) return ''
  const date = new Date(`${value}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatPdfPeriod(from: string, to: string) {
  const fromLabel = formatPdfDate(from)
  const toLabel = formatPdfDate(to)
  return from === to ? fromLabel : `${fromLabel} - ${toLabel}`
}

export function safePdfFilename(value: string) {
  return value.replace(/[<>:"/\\|?*]/g, '_')
}

export class PdfKit {
  private readonly document: PDFDocument
  private readonly logo: PDFImage
  private readonly fontRegular: PDFFont
  private readonly fontBold: PDFFont
  private readonly options: PdfKitOptions
  private readonly pageWidth = PAGE_WIDTH
  private readonly pageHeight = PAGE_HEIGHT
  private readonly contentWidth = PAGE_WIDTH - MARGIN * 2
  private page: PDFPage
  private y: number

  private constructor(
    document: PDFDocument,
    logo: PDFImage,
    fontRegular: PDFFont,
    fontBold: PDFFont,
    options: PdfKitOptions,
  ) {
    this.document = document
    this.logo = logo
    this.fontRegular = fontRegular
    this.fontBold = fontBold
    this.options = options
    this.page = document.addPage([this.pageWidth, this.pageHeight])
    this.y = this.pageHeight - MARGIN
    this.drawHeader()
  }

  static async create(options: PdfKitOptions) {
    const logoResponse = await fetch('/credo-logo.png')
    if (!logoResponse.ok) throw new Error('Could not load the Credo logo for the PDF.')
    const document = await PDFDocument.create()
    const [logo, fontRegular, fontBold] = await Promise.all([
      document.embedPng(await logoResponse.arrayBuffer()),
      document.embedFont(StandardFonts.Helvetica),
      document.embedFont(StandardFonts.HelveticaBold),
    ])
    return new PdfKit(document, logo, fontRegular, fontBold, options)
  }

  private drawRectangle(x: number, top: number, width: number, height: number, color: Color) {
    this.page.drawRectangle({ x, y: top - height, width, height, color })
  }

  private fitText(value: string | number, font: PDFFont, size: number, maxWidth: number) {
    let text = pdfText(value)
    if (font.widthOfTextAtSize(text, size) <= maxWidth) return text
    const ellipsis = '...'
    while (text && font.widthOfTextAtSize(`${text}${ellipsis}`, size) > maxWidth) {
      text = text.slice(0, -1)
    }
    return text ? `${text}${ellipsis}` : ellipsis
  }

  private drawText(
    value: string | number,
    x: number,
    top: number,
    options: { font?: PDFFont; size?: number; color?: Color; maxWidth?: number } = {},
  ) {
    const font = options.font ?? this.fontRegular
    const size = options.size ?? 8
    const text = options.maxWidth === undefined
      ? pdfText(value)
      : this.fitText(value, font, size, options.maxWidth)
    this.page.drawText(text, {
      x,
      y: top - size,
      font,
      size,
      color: options.color ?? PDF_COLORS.black,
    })
    return text
  }

  private drawHeader() {
    this.drawRectangle(MARGIN, this.y, this.contentWidth, HEADER_HEIGHT, PDF_COLORS.navy)
    this.page.drawImage(this.logo, {
      x: MARGIN + 8,
      y: this.y - 49,
      width: 44,
      height: 44,
    })
    this.drawText(this.options.title, MARGIN + 62, this.y - 12, {
      font: this.fontBold,
      size: 14,
      color: PDF_COLORS.white,
      maxWidth: this.contentWidth - 75,
    })
    this.drawText(this.options.subtitle, MARGIN + 62, this.y - 34, {
      size: 8,
      color: PDF_COLORS.lightNavy,
      maxWidth: this.contentWidth - 75,
    })
    this.y -= HEADER_HEIGHT

    this.drawRectangle(MARGIN, this.y, this.contentWidth, FILTER_HEIGHT, PDF_COLORS.darkNavy)
    const period = formatPdfPeriod(this.options.from, this.options.to)
    const estate = this.options.estateFilter || 'All estates'
    this.drawText(`PERIOD  ${period}     |     ESTATE FILTER  ${estate}`, MARGIN + 9, this.y - 7, {
      font: this.fontBold,
      size: 8,
      color: PDF_COLORS.white,
      maxWidth: this.contentWidth - 18,
    })
    this.y -= FILTER_HEIGHT + 10
  }

  private addPage() {
    this.page = this.document.addPage([this.pageWidth, this.pageHeight])
    this.y = this.pageHeight - MARGIN
    this.drawHeader()
  }

  private ensureSpace(height: number) {
    if (this.y - height < MARGIN + FOOTER_SPACE) this.addPage()
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(31)
    this.drawRectangle(MARGIN, this.y, this.contentWidth, 23, PDF_COLORS.lightNavy)
    this.drawText(title, MARGIN + 8, this.y - 7, {
      font: this.fontBold,
      size: 9,
      color: PDF_COLORS.darkNavy,
      maxWidth: this.contentWidth - 16,
    })
    this.y -= 31
  }

  drawNote(note: string) {
    this.ensureSpace(20)
    this.drawText(note, MARGIN + 2, this.y - 1, {
      size: 7.5,
      color: PDF_COLORS.gray,
      maxWidth: this.contentWidth - 4,
    })
    this.y -= 17
  }

  drawMetrics(metrics: PdfMetric[], columns = 3) {
    const rows = Math.ceil(metrics.length / columns)
    const gap = 8
    const cardHeight = 42
    const rowHeight = cardHeight + gap
    this.ensureSpace(rows * rowHeight)
    const cardWidth = (this.contentWidth - gap * (columns - 1)) / columns

    metrics.forEach((metric, index) => {
      const column = index % columns
      const row = Math.floor(index / columns)
      const x = MARGIN + column * (cardWidth + gap)
      const top = this.y - row * rowHeight
      this.drawRectangle(x, top, cardWidth, cardHeight, PDF_COLORS.alternate)
      this.drawText(metric.label, x + 7, top - 7, {
        size: 7,
        color: PDF_COLORS.gray,
        maxWidth: cardWidth - 14,
      })
      this.drawText(metric.value, x + 7, top - 22, {
        font: this.fontBold,
        size: 10,
        color: PDF_COLORS.darkNavy,
        maxWidth: cardWidth - 14,
      })
    })
    this.y -= rows * rowHeight
  }

  drawTable(
    columns: PdfTableColumn[],
    rows: Array<Array<string | number>>,
    options: TableOptions = {},
  ) {
    const fontSize = options.fontSize ?? 7.5
    const tableWidth = columns.reduce((total, column) => total + column.width, 0)
    const drawColumnHeader = () => {
      this.drawRectangle(MARGIN, this.y, tableWidth, TABLE_HEADER_HEIGHT, PDF_COLORS.navy)
      let x = MARGIN
      columns.forEach(column => {
        this.drawText(column.label, x + 5, this.y - 7, {
          font: this.fontBold,
          size: 7,
          color: PDF_COLORS.white,
          maxWidth: column.width - 10,
        })
        x += column.width
      })
      this.y -= TABLE_HEADER_HEIGHT
    }

    if (this.y - TABLE_HEADER_HEIGHT < MARGIN + FOOTER_SPACE) this.addPage()
    drawColumnHeader()
    rows.forEach((row, rowIndex) => {
      if (this.y - ROW_HEIGHT < MARGIN + FOOTER_SPACE) {
        this.addPage()
        drawColumnHeader()
      }
      this.drawRectangle(
        MARGIN,
        this.y,
        tableWidth,
        ROW_HEIGHT,
        rowIndex % 2 === 0 ? PDF_COLORS.white : PDF_COLORS.alternate,
      )
      this.page.drawLine({
        start: { x: MARGIN, y: this.y - ROW_HEIGHT },
        end: { x: MARGIN + tableWidth, y: this.y - ROW_HEIGHT },
        thickness: 0.35,
        color: PDF_COLORS.lightNavy,
      })
      let x = MARGIN
      columns.forEach((column, columnIndex) => {
        const text = this.fitText(row[columnIndex] ?? '', this.fontRegular, fontSize, column.width - 12)
        const textWidth = this.fontRegular.widthOfTextAtSize(text, fontSize)
        const textX = column.align === 'right'
          ? x + column.width - textWidth - 6
          : x + 6
        this.drawText(text, textX, this.y - 6, { size: fontSize })
        x += column.width
      })
      this.y -= ROW_HEIGHT
    })

    if (options.totals) {
      if (this.y - ROW_HEIGHT < MARGIN + FOOTER_SPACE) {
        this.addPage()
        drawColumnHeader()
      }
      this.drawRectangle(MARGIN, this.y, tableWidth, ROW_HEIGHT, PDF_COLORS.lightNavy)
      let x = MARGIN
      columns.forEach((column, columnIndex) => {
        const text = this.fitText(options.totals?.[columnIndex] ?? '', this.fontBold, fontSize, column.width - 12)
        const textWidth = this.fontBold.widthOfTextAtSize(text, fontSize)
        const textX = column.align === 'right'
          ? x + column.width - textWidth - 6
          : x + 6
        this.drawText(text, textX, this.y - 6, {
          font: this.fontBold,
          size: fontSize,
          color: PDF_COLORS.darkNavy,
        })
        x += column.width
      })
      this.y -= ROW_HEIGHT
    }
    this.y -= 8
  }

  async download(filename: string) {
    const pages = this.document.getPages()
    pages.forEach((page, index) => {
      page.drawText(`Page ${index + 1} of ${pages.length}`, {
        x: this.pageWidth - MARGIN - 76,
        y: MARGIN - 13,
        font: this.fontRegular,
        size: 8,
        color: PDF_COLORS.gray,
      })
    })

    const bytes = await this.document.save()
    const buffer = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(buffer).set(bytes)
    const blob = new Blob([buffer], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = safePdfFilename(filename)
    document.body.appendChild(link)
    link.click()
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
      link.remove()
    }, 5000)
  }
}
