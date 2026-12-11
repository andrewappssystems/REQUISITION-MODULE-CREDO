import type { PeriodSummaryRow } from '@/types'
import { fmtCurrency } from './utils'
import { PdfKit, formatPdfPeriod } from './pdfKit'

export async function generateSummaryPDF(
  rows: PeriodSummaryRow[],
  from: string,
  to: string,
  estateName?: string,
  includeArrears = false,
) {
  const totals = rows.reduce((result, row) => ({
    rentCollected: result.rentCollected + row.rent_collected,
    requestsTotal: result.requestsTotal + row.requests_total,
    balance: result.balance + row.balance,
    arrearsOutstanding: result.arrearsOutstanding + (row.arrears_outstanding ?? 0),
  }), { rentCollected: 0, requestsTotal: 0, balance: 0, arrearsOutstanding: 0 })
  const columns = includeArrears ? [
    { label: 'Estate', width: 225 },
    { label: 'Rent collected', width: 135, align: 'right' as const },
    { label: 'Requests total', width: 135, align: 'right' as const },
    { label: 'Balance', width: 135, align: 'right' as const },
    { label: 'Arrears outstanding', width: 155, align: 'right' as const },
  ] : [
    { label: 'Estate', width: 285 },
    { label: 'Rent collected', width: 167, align: 'right' as const },
    { label: 'Requests total', width: 167, align: 'right' as const },
    { label: 'Balance', width: 166, align: 'right' as const },
  ]
  const tableRows = rows.map(row => [
    row.estate_name,
    fmtCurrency(row.rent_collected),
    fmtCurrency(row.requests_total),
    fmtCurrency(row.balance),
    ...(includeArrears ? [fmtCurrency(row.arrears_outstanding ?? 0)] : []),
  ])
  const totalRow = [
    'TOTAL',
    fmtCurrency(totals.rentCollected),
    fmtCurrency(totals.requestsTotal),
    fmtCurrency(totals.balance),
    ...(includeArrears ? [fmtCurrency(totals.arrearsOutstanding)] : []),
  ]

  const pdf = await PdfKit.create({
    title: 'CREDO MANAGEMENT - PERIOD SUMMARY',
    subtitle: 'RENT COLLECTIONS AND PENDING REQUESTS',
    from,
    to,
    estateFilter: estateName,
  })
  pdf.drawSectionTitle('Summary by estate')
  pdf.drawTable(columns, tableRows, { totals: totalRow, fontSize: 8 })
  const estatePart = estateName ? ` - ${estateName}` : ''
  await pdf.download(`Period Summary${estatePart} - ${formatPdfPeriod(from, to)}.pdf`)
}
