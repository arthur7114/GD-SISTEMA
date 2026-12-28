import { canPay } from "../financeiro-utils"
import type { PayableListItem } from "../../types/financeiro"

type Amounts = Pick<PayableListItem, "status" | "valor_total" | "valor_pago">

export function canSumPayable(status: string) {
    return status === "PAGO" || canPay(status)
}

// O filtro recebe grupos por status e a seleção recebe as linhas da página.
export function payableTotals(rows: Amounts[]) {
    let total = 0
    let open = 0
    for (const row of rows) {
        if (!canSumPayable(row.status)) continue
        const cents = Math.round(Number(row.valor_total) * 100)
        total += cents
        if (canPay(row.status)) open += cents - Math.round(Number(row.valor_pago) * 100)
    }
    return { total: total / 100, open: open / 100 }
}

export function payableSelection(rows: (Amounts & { id: number })[], selectedIds: number[]) {
    const selectable = rows.filter(row => canSumPayable(row.status))
    const ids = new Set(selectedIds)
    const selected = selectable.filter(row => ids.has(row.id))
    // Uma seleção com contas pagas serve apenas para consulta.
    const bulkIds = selected.every(row => canPay(row.status)) ? selected.map(row => row.id) : []
    return { selectable, selected, bulkIds, ...payableTotals(selected) }
}
