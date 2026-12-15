export interface OnboardUnitDraft {
  unit_label: string
  monthly_rent: string
  tenant_name: string
  phone: string
  move_in_date: string
  amount_owed: string
  paid_till_month: string
}

export type OnboardUnitField = keyof OnboardUnitDraft

export function emptyOnboardUnitDraft(): OnboardUnitDraft {
  return {
    unit_label: '',
    monthly_rent: '',
    tenant_name: '',
    phone: '',
    move_in_date: '',
    amount_owed: '',
    paid_till_month: '',
  }
}

export function normalizeUnitKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/\b(unit|hse|house|room)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateOnboardUnitDrafts(
  drafts: OnboardUnitDraft[],
  existingUnitKeys: string[],
  canViewArrears: boolean
): Record<number, string[]> {
  const errors: Record<number, string[]> = {}
  const seenKeys = new Set(existingUnitKeys)

  drafts.forEach((draft, index) => {
    const rowErrors: string[] = []
    const hasContent = Object.values(draft).some(value => value.trim() !== '')
    if (!hasContent) return

    const unitLabel = draft.unit_label.trim()
    if (!unitLabel) {
      rowErrors.push('Unit is required.')
    } else {
      const key = normalizeUnitKey(unitLabel)
      if (!key) rowErrors.push('Unit label must contain letters or numbers.')
      else if (seenKeys.has(key)) rowErrors.push('This unit label already exists after normalization.')
      else seenKeys.add(key)
    }

    const rentText = draft.monthly_rent.trim()
    const rent = Number(rentText)
    if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(rentText)
      || !Number.isFinite(rent)
      || rent <= 0
      || rent > 999999999999.99) {
      rowErrors.push('Monthly rent is required and must be greater than zero.')
    }

    if (draft.tenant_name.trim() && draft.phone.trim()) {
      const phone = draft.phone.trim()
      const digits = phone.replace(/\D/g, '')
      if (!/^\+?[0-9][0-9 ()-]*$/.test(phone) || digits.length < 7 || digits.length > 15) {
        rowErrors.push('Enter a valid phone number.')
      }
    }

    if (draft.move_in_date && !isValidDate(draft.move_in_date)) {
      rowErrors.push('Move-in date is not a valid calendar date.')
    }

    if (canViewArrears) {
      if ((draft.amount_owed.trim() || draft.paid_till_month) && !draft.tenant_name.trim()) {
        rowErrors.push('Opening arrears data requires a tenant name.')
      }
      if (draft.amount_owed.trim()) {
        const amountText = draft.amount_owed.trim()
        const amount = Number(amountText)
        if (!/^-?[0-9]+(\.[0-9]{1,2})?$/.test(amountText)
          || !Number.isFinite(amount)
          || Math.abs(amount) > 999999999999.99) {
          rowErrors.push('Amount owed must be a valid amount with up to two decimals.')
        }
      } else if (draft.paid_till_month
        && (!/^\d{4}-\d{2}$/.test(draft.paid_till_month)
          || draft.paid_till_month < '2024-01'
          || draft.paid_till_month > '2028-12')) {
        rowErrors.push('Paid-till month must be between January 2024 and December 2028.')
      }
    }

    if (rowErrors.length) errors[index] = rowErrors
  })

  return errors
}
