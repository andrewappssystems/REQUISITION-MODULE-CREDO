// ============================================================
// PDF generation — runs entirely in the browser
// Uses pdf-lib to build structured PDFs without any server call
// ============================================================
// NOTE: Add pdf-lib to package.json dependencies:
//   "pdf-lib": "^1.17.1"
// ============================================================

import { PDFDocument, StandardFonts, rgb, type Color } from 'pdf-lib'
import type { ReportEstate } from '@/types'
import { fmtCurrency } from './utils'

// Colour palette (matches navy theme)
const NAVY   = rgb(0.106, 0.227, 0.420)  // #1B3A6B
const DNAVY  = rgb(0.071, 0.161, 0.322)  // #122952
const LNAVY  = rgb(0.910, 0.933, 0.969)  // #E8EEF7
const WHITE  = rgb(1, 1, 1)
const BLACK  = rgb(0.102, 0.102, 0.102)
const GRAY   = rgb(0.6, 0.6, 0.6)
const ALTROW = rgb(0.957, 0.961, 0.984)  // #F4F6FB

// Column definitions: [header, width in points]
const COLS: [string, number][] = [
  ['REQ ID',        70],
  ['Category',      65],
  ['Description',  155],
  ['Reason',       110],
  ['Priority',      42],
  ['Qty',           30],
  ['Unit Cost',     73],
  ['Subtotal',      73],
  ['Vendor Cost',   73],
  ['Markup',        55],
  ['Vendor',        90],
  ['Status',        48],
  ['Notes',        125],
  ['Pmt Notes',    125],
]

const PAGE_W  = 1190.55 // A3 landscape
const PAGE_H  = 841.89
const MARGIN  = 28
const COL_W   = COLS.reduce((total, [, width]) => total + width, 0)
const HDR_H   = 58
const SUBHDR  = 25
const COLHDR  = 24
const ROW_H   = 23
const SUB_H   = 23
const ESTATE_H= 25

export async function generateReportPDF(
  data:          ReportEstate[],
  from:          string,
  to:            string,
  grandTotal:    number,
  totalRequests: number,
  estateName?:   string
) {
  const doc      = await PDFDocument.create()
  const fontR    = await doc.embedFont(StandardFonts.Helvetica)
  const fontB    = await doc.embedFont(StandardFonts.HelveticaBold)
  const fontI    = await doc.embedFont(StandardFonts.HelveticaOblique)
  const logoResponse = await fetch('/credo-logo.png')
  if (!logoResponse.ok) throw new Error('Could not load the Credo logo for the PDF.')
  const logo = await doc.embedPng(await logoResponse.arrayBuffer())

  let page       = doc.addPage([PAGE_W, PAGE_H])
  let y          = PAGE_H - MARGIN

  const fromLabel= formatDate(from)
  const toLabel  = formatDate(to)
  const periodLbl= from === to ? fromLabel : `${fromLabel} – ${toLabel}`

  // ── Helpers ──────────────────────────────────────────────────
  function newPage() {
    page = doc.addPage([PAGE_W, PAGE_H])
    y    = PAGE_H - MARGIN
    drawPageHeader()
  }

  function ensureSpace(needed: number) {
    if (y - needed < MARGIN + 20) newPage()
  }

  function rect(x: number, yy: number, w: number, h: number, color: Color) {
    page.drawRectangle({ x, y: yy - h, width: w, height: h, color })
  }

  function text(
    str: string, x: number, yy: number,
    opts: { font?: any; size?: number; color?: Color; maxWidth?: number } = {}
  ) {
    const { font=fontR, size=8, color=BLACK, maxWidth } = opts
    let s = String(str ?? '')
    if (maxWidth) {
      while (s.length > 0 && font.widthOfTextAtSize(s, size) > maxWidth) {
        s = s.slice(0, -1)
      }
    }
    page.drawText(s, { x, y: yy - size, font, size, color })
  }

  function drawPageHeader() {
    // Title bar
    rect(MARGIN, y, COL_W, HDR_H, NAVY)
    page.drawImage(logo, { x: MARGIN + 5, y: y - 53, width: 50, height: 50 })
    text('CREDO MANAGEMENT — REQUISITION REPORT',
      MARGIN + 67, y - 13, { font: fontB, size: 16, color: WHITE })
    text('PROPERTY MAINTENANCE & EXPENDITURE',
      MARGIN + 67, y - 34, { font: fontR, size: 8, color: LNAVY })
    y -= HDR_H

    // Subtitle
    rect(MARGIN, y, COL_W, SUBHDR, DNAVY)
    const estateLabel = estateName ? `   |   Estate: ${estateName}` : ''
    const sub = `REPORT PERIOD  ${periodLbl}       |       PENDING REQUESTS  ${totalRequests}       |       TOTAL VALUE  ${fmtCurrency(grandTotal)}${estateLabel}`
    text(sub, MARGIN + 10, y - 7, { font: fontB, size: 8, color: WHITE })
    y -= SUBHDR + 8

    rect(MARGIN, y, COL_W, COLHDR, NAVY)
    let cx = MARGIN + 3
    COLS.forEach(([h, w]) => {
      text(h, cx, y - 7, { font: fontB, size: 7.5, color: WHITE, maxWidth: w - 4 })
      cx += w
    })
    y -= COLHDR
  }

  // ── Draw page 1 header ────────────────────────────────────────
  drawPageHeader()

  // ── Draw data ─────────────────────────────────────────────────
  data.forEach((estate, ei) => {
    ensureSpace(ESTATE_H + ROW_H * 2)

    // Rent collected line
    if (estate.rent_collected > 0) {
      rect(MARGIN, y, COL_W, 19, DNAVY)
      text(
        `  Rent Collected: ${fmtCurrency(estate.rent_collected)}`,
        MARGIN + 8, y - 5, { font: fontI, size: 8, color: WHITE }
      )
      y -= 19
    }

    // Estate heading
    rect(MARGIN, y, COL_W, ESTATE_H, NAVY)
    text(
      `  ${estate.estate_name}   (${estate.req_count} request${Number(estate.req_count) !== 1 ? 's' : ''})`,
      MARGIN + 8, y - 7, { font: fontB, size: 10, color: WHITE }
    )
    y -= ESTATE_H

    // Request rows
    estate.requests.forEach((r, ri) => {
      ensureSpace(ROW_H + 2)
      const bg = ri % 2 === 0 ? WHITE : ALTROW
      rect(MARGIN, y, COL_W, ROW_H, bg)
      page.drawLine({
        start: { x: MARGIN, y: y - ROW_H },
        end: { x: MARGIN + COL_W, y: y - ROW_H },
        thickness: 0.35,
        color: LNAVY,
      })

      const cells = [
        r.req_code, r.category_name ?? '', r.description, r.reason ?? '',
        r.priority, String(r.quantity),
        Number(r.unit_cost).toLocaleString(),
        Number(r.subtotal).toLocaleString(),
        Number(r.vendor_cost).toLocaleString(),
        Number(r.markup).toLocaleString(),
        r.vendor_name ?? '', r.status,
        r.notes ?? '', r.payment_notes ?? ''
      ]
      let cx = MARGIN + 3
      cells.forEach((val, ci) => {
        const w = COLS[ci][1]
        text(String(val), cx + 1, y - 7, { size: 8, maxWidth: w - 6 })
        cx += w
      })
      y -= ROW_H
    })

    // Subtotal row
    ensureSpace(SUB_H)
    rect(MARGIN, y, COL_W, SUB_H, LNAVY)
    let cx = MARGIN + 3
    COLS.forEach(([_, w], ci) => {
      if (ci === 6) {
        text('Subtotal:', cx, y - 7, { font: fontB, size: 8.5, color: DNAVY, maxWidth: w - 4 })
      } else if (ci === 7) {
        text(fmtCurrency(estate.estate_total), cx, y - 7, { font: fontB, size: 8.5, color: DNAVY, maxWidth: w - 4 })
      }
      cx += w
    })
    y -= SUB_H + 4  // spacer
  })

  // Grand total
  if (data.length > 0) {
    ensureSpace(38)
    rect(MARGIN, y, COL_W, 38, NAVY)
    text('GRAND TOTAL', MARGIN + 12, y - 11, { font: fontB, size: 12, color: WHITE })
    text(fmtCurrency(grandTotal), MARGIN + COL_W - 210, y - 11,
      { font: fontB, size: 12, color: WHITE })
    y -= 38
  }

  // ── Page numbers ──────────────────────────────────────────────
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    p.drawText(`Page ${i + 1} of ${pages.length}`, {
      x: PAGE_W - MARGIN - 76,
      y: MARGIN - 14,
      font: fontR, size: 8, color: GRAY
    })
  })

  // ── Download ──────────────────────────────────────────────────
  const bytes  = await doc.save()
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  const blob   = new Blob([buffer], { type: 'application/pdf' })
  const url    = URL.createObjectURL(blob)
  const a      = document.createElement('a')
  const safeEstate = estateName ? ` - ${estateName.replace(/[<>:"/\\|?*]/g, '_')}` : ''
  const fname  = `Requisition Report${safeEstate} - ${periodLbl.replace(/[–—]/g, 'to')}.pdf`
  a.href       = url
  a.download   = fname
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(url); a.remove() }, 5000)
}

function formatDate(d: string): string {
  if (!d) return ''
  return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric'
  })
}
