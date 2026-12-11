import type { PeriodMarkupAnalysis } from '@/types'
import { fmtCurrency } from './utils'
import { PdfKit, formatPdfDate, formatPdfPeriod } from './pdfKit'

function percentage(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

export async function generateMarkupPDF(
  analysis: PeriodMarkupAnalysis,
  from: string,
  to: string,
  estateName?: string,
  includeRejected = false,
) {
  const pdf = await PdfKit.create({
    title: 'CREDO MANAGEMENT - MARKUP ANALYSIS',
    subtitle: `REQUESTS: PENDING AND PAID${includeRejected ? ' AND REJECTED' : ''}`,
    from,
    to,
    estateFilter: estateName,
  })

  pdf.drawSectionTitle('Markup overview')
  pdf.drawMetrics([
    { label: 'Total charged', value: fmtCurrency(analysis.metrics.total_charged) },
    { label: 'Total vendor cost', value: fmtCurrency(analysis.metrics.total_vendor_cost) },
    { label: 'Total markup', value: fmtCurrency(analysis.metrics.total_markup) },
    { label: 'Markup % of vendor cost', value: percentage(analysis.metrics.markup_percent) },
    { label: 'Margin % of charged amount', value: percentage(analysis.metrics.margin_percent) },
    { label: 'Requests without vendor cost', value: String(analysis.metrics.requests_without_vendor_cost) },
  ])
  pdf.drawNote('Requests without a positive vendor cost are excluded from markup percentage calculations.')

  const groupColumns = [
    { label: 'Group', width: 245 },
    { label: 'Charged', width: 120, align: 'right' as const },
    { label: 'Vendor cost', width: 120, align: 'right' as const },
    { label: 'Markup', width: 120, align: 'right' as const },
    { label: 'Markup %', width: 115, align: 'right' as const },
    { label: 'Count', width: 65, align: 'right' as const },
  ]
  const groupRows = (rows: PeriodMarkupAnalysis['by_estate']) => rows.map(row => [
    row.label,
    fmtCurrency(row.charged),
    fmtCurrency(row.vendor_cost),
    fmtCurrency(row.markup),
    percentage(row.markup_percent),
    String(row.count),
  ])

  pdf.drawSectionTitle('By estate')
  pdf.drawTable(groupColumns, groupRows(analysis.by_estate))
  pdf.drawSectionTitle('By category')
  pdf.drawTable(groupColumns, groupRows(analysis.by_category))
  pdf.drawSectionTitle('By vendor')
  pdf.drawTable(groupColumns, groupRows(analysis.by_vendor))
  pdf.drawSectionTitle('By month')
  pdf.drawTable(groupColumns, groupRows(analysis.by_month))

  pdf.drawSectionTitle('10 highest-markup requests')
  pdf.drawTable([
    { label: 'REQ ID', width: 60 },
    { label: 'Date', width: 63 },
    { label: 'Estate', width: 105 },
    { label: 'Category', width: 100 },
    { label: 'Vendor', width: 110 },
    { label: 'Status', width: 60 },
    { label: 'Charged', width: 95, align: 'right' },
    { label: 'Vendor cost', width: 95, align: 'right' },
    { label: 'Markup', width: 97, align: 'right' },
  ], analysis.top_requests.map(row => [
    row.req_code,
    formatPdfDate(row.submitted_at.slice(0, 10)),
    row.estate_name,
    row.category_name || 'Uncategorized',
    row.vendor_name || 'No vendor recorded',
    row.status,
    fmtCurrency(row.subtotal),
    fmtCurrency(row.vendor_cost),
    fmtCurrency(row.markup),
  ]), { fontSize: 6.5 })

  const estatePart = estateName ? ` - ${estateName}` : ''
  await pdf.download(`Markup Analysis${estatePart} - ${formatPdfPeriod(from, to)}.pdf`)
}
