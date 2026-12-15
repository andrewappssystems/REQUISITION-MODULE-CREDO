import { Select } from '@/components/ui/Input'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function MonthYearPicker({
  idPrefix,
  value,
  onChange,
  minYear = 2025,
  maxYear = 2027,
}: {
  idPrefix: string
  value: string
  onChange: (month: string) => void
  minYear?: number
  maxYear?: number
}) {
  const [yearText, monthText] = value ? value.slice(0, 7).split('-') : ['', '']
  const year = Number(yearText)
  const month = Number(monthText)

  function chooseMonth(nextMonth: number) {
    const nextYear = year || minYear
    onChange(`${nextYear}-${String(nextMonth).padStart(2, '0')}`)
  }

  function chooseYear(nextYear: number) {
    const nextMonth = month || 1
    onChange(`${nextYear}-${String(nextMonth).padStart(2, '0')}`)
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <Select
        aria-label="Month"
        id={`${idPrefix}-month`}
        value={month || ''}
        onChange={event => chooseMonth(Number(event.target.value))}
      >
        <option value="">Month</option>
        {MONTHS.map((name, index) => (
          <option key={name} value={index + 1}>{name}</option>
        ))}
      </Select>
      <Select
        aria-label="Year"
        id={`${idPrefix}-year`}
        value={year || ''}
        onChange={event => chooseYear(Number(event.target.value))}
      >
        <option value="">Year</option>
        {Array.from({ length: maxYear - minYear + 1 }, (_, index) => minYear + index)
          .map(item => <option key={item} value={item}>{item}</option>)}
      </Select>
    </div>
  )
}
