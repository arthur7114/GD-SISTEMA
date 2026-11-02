import assert from "node:assert/strict"

import {
    DEFAULT_FILTERS,
    DEFAULT_VIEW,
    buildFilterChips,
    countActiveFilters,
    countCollapsedFilters,
    filterPurchaseOrders,
    filtersKey,
    keepVisibleSelection,
    mapListItemsToOrders,
    paginationWindow,
    parseStoredState,
    removeFilter,
    resetFilters,
    selectionScopeKey,
    type PedidoCompraFilters,
} from "../src/app/pedido_compra/_components/list/pedido-compra-list-state"
import { collectAllPages } from "../src/lib/pedido-compra-client"
import type { PedidoCompraListItem } from "../src/types/pedido-compra"

function item(id: number, extra: Partial<PedidoCompraListItem> = {}): PedidoCompraListItem {
    return {
        id,
        descricao: `Pedido ${id}`,
        categoria: "MADEIRA",
        status: "ENTREGUE",
        valor_orcado: "100.00",
        valor_pedido: "120.00",
        valor_realizado: null,
        data_entrega: null,
        fornecedor: { id: 7, nome: "Madeireira Ceará" },
        obra_id: 137,
        obra_status: "Execução",
        obra_titulo: "Telhado da Varanda",
        obra_cidade: "Fortaleza",
        created_at: new Date(Date.UTC(2026, 0, 1) + id * 60_000).toISOString(),
        financeiro_integracao_status: "NAO_INTEGRADO",
        financeiro_conta_pagar_id: null,
        financeiro_conta_pagar_status: null,
        financeiro_conta_pagar_valor_total: null,
        financeiro_conta_pagar_valor_pago: null,
        ...extra,
    }
}

/** Base de 221 pedidos como a da auditoria: 193 de obras finalizadas, PC-0053 entre eles. */
function base221() {
    return Array.from({ length: 221 }, (_, index) => {
        const id = 221 - index
        const finalizada = id <= 193
        return item(id, {
            obra_id: finalizada ? 40 : 137,
            obra_status: finalizada ? "Finalizado" : "Execução",
            obra_titulo: finalizada ? "Cobertura Colonial" : "Telhado da Varanda",
            status: id % 10 === 0 ? "RASCUNHO" : "ENTREGUE",
        })
    })
}

function paginar(items: PedidoCompraListItem[], pageSize = 100) {
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
    const chamadas: number[] = []
    const fetchPage = async (page: number) => {
        chamadas.push(page)
        return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, totalPages }
    }
    return { fetchPage, chamadas }
}

function filtros(extra: Partial<PedidoCompraFilters> = {}): PedidoCompraFilters {
    return { ...DEFAULT_FILTERS, ...extra }
}

async function main() {
    // ── Lista inteira, não os 100 mais recentes ──────────────────────────────
    {
        const base = base221()
        const { fetchPage, chamadas } = paginar(base)
        const lista = await collectAllPages(fetchPage)
        assert.equal(lista.items.length, 221, "as três páginas chegam")
        assert.equal(lista.total, 221)
        assert.deepEqual([...chamadas].sort(), [1, 2, 3])
        assert.ok(lista.items.some((pedido) => pedido.id === 53), "PC-0053 está na base carregada")
    }

    // Base pequena: uma chamada só.
    {
        const { fetchPage, chamadas } = paginar(base221().slice(0, 40))
        const lista = await collectAllPages(fetchPage)
        assert.equal(lista.items.length, 40)
        assert.deepEqual(chamadas, [1])
    }

    // Base vazia continua sendo uma lista (vazia), não erro.
    {
        const { fetchPage } = paginar([])
        assert.deepEqual(await collectAllPages(fetchPage), { items: [], total: 0 })
    }

    // Passou da trava de páginas: carrega até ela e o total denuncia o "N de M".
    {
        const { fetchPage } = paginar(base221())
        const lista = await collectAllPages(fetchPage, 2)
        assert.equal(lista.items.length, 200)
        assert.equal(lista.total, 221)
    }

    // Uma página falhou: fica o que veio, e o corte aparece no total.
    {
        const { fetchPage } = paginar(base221())
        const lista = await collectAllPages(async (page) => {
            if (page === 3) throw new Error("timeout")
            return fetchPage(page)
        })
        assert.equal(lista.items.length, 200)
        assert.equal(lista.total, 221)
    }

    // A primeira página falhou: não há o que mostrar, o erro sobe para a tela.
    await assert.rejects(() => collectAllPages(async () => Promise.reject(new Error("fora do ar"))))

    // Pedido criado no meio da carga empurra a paginação e repete um item: sai repetido uma vez só.
    {
        const base = base221()
        const lista = await collectAllPages(async (page) => {
            const comNovo = page === 1 ? base : [item(222), ...base]
            return { items: comNovo.slice((page - 1) * 100, page * 100), total: 221, totalPages: 3 }
        })
        assert.equal(new Set(lista.items.map((pedido) => pedido.id)).size, lista.items.length, "sem pedido repetido")
        assert.equal(lista.items.length, 221)
    }

    // ── Da API para a tela: obra vem do JOIN, sem busca por obra ──────────────
    {
        const [pedido] = mapListItemsToOrders([item(53, { obra_id: 40, obra_titulo: "  Cobertura Colonial " })])
        assert.equal(pedido.number, "PC-0053")
        assert.equal(pedido.project, "Obra #40 — Cobertura Colonial")
        const [semTitulo] = mapListItemsToOrders([item(54, { obra_titulo: null })])
        assert.equal(semTitulo.project, "Obra #137")
    }

    const pedidos = mapListItemsToOrders(base221())

    // ── O padrão esconde obra finalizada, mas diz quantos ────────────────────
    {
        const resultado = filterPurchaseOrders(pedidos, DEFAULT_FILTERS)
        assert.equal(resultado.visible.length, 28)
        assert.equal(resultado.hiddenByActiveObras, 193)
        assert.equal(resultado.statusCounts.todos, 28)

        const tudo = filterPurchaseOrders(pedidos, filtros({ onlyActiveObras: false }))
        assert.equal(tudo.visible.length, 221, "sem a chave, aparece a base inteira")
        assert.equal(tudo.hiddenByActiveObras, 0)
    }

    // Buscar PC-0053 (obra finalizada): com a chave ligada, nada na lista e 1 oculto
    // para o "Mostrar"; com a chave desligada, ele aparece.
    {
        const ligada = filterPurchaseOrders(pedidos, filtros({ searchTerm: "PC-0053" }))
        assert.equal(ligada.visible.length, 0)
        assert.equal(ligada.hiddenByActiveObras, 1)

        const desligada = filterPurchaseOrders(pedidos, filtros({ searchTerm: "PC-0053", onlyActiveObras: false }))
        assert.deepEqual(desligada.visible.map((pedido) => pedido.number), ["PC-0053"])

        // Número solto e minúscula também acham.
        assert.ok(filterPurchaseOrders(pedidos, filtros({ searchTerm: "pc-0053", onlyActiveObras: false })).visible.length === 1)
        assert.ok(filterPurchaseOrders(pedidos, filtros({ searchTerm: "0053", onlyActiveObras: false })).visible.length === 1)
    }

    // Busca não liga para acento: "ceara" acha "Madeireira Ceará".
    assert.equal(filterPurchaseOrders(pedidos, filtros({ searchTerm: "ceara", onlyActiveObras: false })).visible.length, 221)

    // As abas contam tudo menos o status; o oculto respeita a aba escolhida.
    {
        const rascunho = filterPurchaseOrders(pedidos, filtros({ selectedStatus: "rascunho" }))
        // Ids 194–221 ativos: 200, 210 e 220 são rascunho.
        assert.deepEqual(rascunho.visible.map((pedido) => pedido.id).sort(), ["200", "210", "220"])
        assert.equal(rascunho.statusCounts.todos, 28)
        assert.equal(rascunho.statusCounts.rascunho, 3)
        assert.equal(rascunho.statusCounts.entregue, 25)
        // Rascunhos de obra finalizada (10, 20, …, 190) são os ocultos desta aba.
        assert.equal(rascunho.hiddenByActiveObras, 19)
    }

    // ── O padrão é neutro: não conta como filtro ────────────────────────────
    assert.equal(countActiveFilters(DEFAULT_FILTERS), 0, "sem 'Limpar filtros' na tela recém-aberta")
    assert.equal(countActiveFilters(filtros({ onlyActiveObras: false })), 0, "a chave tem controle próprio")
    assert.equal(countActiveFilters(filtros({ searchTerm: "  " })), 0, "busca só com espaço não filtra")
    assert.equal(countActiveFilters(filtros({ searchTerm: "telha", selectedStatus: "rascunho", selectedProjectId: 40 })), 3)

    // "Mais filtros" (computador) só guarda a obra; "Filtros" (celular) guarda categoria e fornecedor também.
    assert.equal(countCollapsedFilters(DEFAULT_FILTERS, "desktop"), 0)
    assert.equal(countCollapsedFilters(filtros({ onlyActiveObras: false }), "desktop"), 0)
    assert.equal(countCollapsedFilters(filtros({ selectedCategory: "Telha", selectedSupplierId: 7 }), "desktop"), 0)
    assert.equal(countCollapsedFilters(filtros({ selectedCategory: "Telha", selectedSupplierId: 7 }), "mobile"), 2)
    assert.equal(countCollapsedFilters(filtros({ selectedProjectId: 40 }), "desktop"), 1)

    // "Limpar filtros" não liga nem desliga a chave das obras ativas.
    assert.deepEqual(
        resetFilters(filtros({ searchTerm: "x", selectedStatus: "aprovado", selectedCategory: "Telha", selectedSupplierId: 7, selectedProjectId: 40, onlyActiveObras: false })),
        filtros({ onlyActiveObras: false })
    )
    assert.deepEqual(resetFilters(filtros({ searchTerm: "x" })), DEFAULT_FILTERS)

    // ── Chips: status e busca entram, para o kanban não esconder filtro ─────
    {
        const chips = buildFilterChips(
            filtros({ searchTerm: " telha ", selectedStatus: "aguardando-pagamento", selectedSupplierId: 7, selectedProjectId: 40 }),
            { fornecedores: [{ id: 7, nome: "Madeireira Ceará" }], obraTitulo: "Cobertura Colonial" }
        )
        assert.deepEqual(chips, [
            { key: "search", label: "Busca: “telha”" },
            { key: "status", label: "Status: Aguardando Pagamento" },
            { key: "supplier", label: "Fornecedor: Madeireira Ceará" },
            { key: "project", label: "Obra: #40 — Cobertura Colonial" },
        ])
        assert.deepEqual(buildFilterChips(DEFAULT_FILTERS, { fornecedores: [] }), [], "padrão não vira chip")
        // Fornecedor fora da lista (carregando ou apagado) ainda aparece.
        assert.deepEqual(buildFilterChips(filtros({ selectedSupplierId: 99 }), { fornecedores: [] }), [
            { key: "supplier", label: "Fornecedor: #99" },
        ])
    }
    assert.deepEqual(removeFilter(filtros({ selectedStatus: "rascunho", searchTerm: "x" }), "status"), filtros({ searchTerm: "x" }))
    assert.deepEqual(removeFilter(filtros({ searchTerm: "x" }), "search"), DEFAULT_FILTERS)

    // ── Seleção não sobrevive a pedido escondido ────────────────────────────
    {
        const comChave = filterPurchaseOrders(pedidos, filtros({ onlyActiveObras: false }))
        const selecionados = [comChave.visible[0].id, comChave.visible[comChave.visible.length - 1].id] // um ativo, um finalizado
        const semChave = filterPurchaseOrders(pedidos, DEFAULT_FILTERS)
        assert.deepEqual(
            keepVisibleSelection(selecionados, semChave.visible.map((pedido) => pedido.id)),
            [selecionados[0]],
            "o pedido de obra finalizada some da seleção quando some da tela"
        )

        // O bug: ligar "Apenas obras ativas" não mudava a chave e a seleção ficava.
        const escopo = { viewMode: "list" as const, currentPage: 1, sortBy: "date" as const, sortOrder: "desc" as const }
        const antes = selectionScopeKey(filtros({ onlyActiveObras: false }), escopo)
        assert.notEqual(antes, selectionScopeKey(DEFAULT_FILTERS, escopo))
        // Qualquer filtro, aba, modo, página ou ordenação muda a chave.
        const variacoes: Array<Partial<PedidoCompraFilters>> = [
            { searchTerm: "x" },
            { selectedStatus: "rascunho" },
            { selectedCategory: "Telha" },
            { selectedSupplierId: 7 },
            { selectedProjectId: 40 },
            { onlyActiveObras: false },
        ]
        for (const variacao of variacoes) {
            assert.notEqual(filtersKey(filtros(variacao)), filtersKey(DEFAULT_FILTERS), JSON.stringify(variacao))
        }
        const base = selectionScopeKey(DEFAULT_FILTERS, escopo)
        assert.notEqual(selectionScopeKey(DEFAULT_FILTERS, { ...escopo, viewMode: "kanban" }), base)
        assert.notEqual(selectionScopeKey(DEFAULT_FILTERS, { ...escopo, currentPage: 2 }), base)
        assert.notEqual(selectionScopeKey(DEFAULT_FILTERS, { ...escopo, sortBy: "value" }), base)
        assert.notEqual(selectionScopeKey(DEFAULT_FILTERS, { ...escopo, sortOrder: "asc" }), base)
        assert.equal(selectionScopeKey(filtros(), escopo), base, "mesmo estado, mesma chave")
    }

    // ── Paginação: com a base inteira são 15 páginas, a fileira não cabe mais inteira ──
    assert.deepEqual(paginationWindow(1, 1), [1])
    assert.deepEqual(paginationWindow(2, 7), [1, 2, 3, 4, 5, 6, 7], "até 7 mostra todas")
    assert.deepEqual(paginationWindow(1, 15), [1, 2, 3, 4, "…", 15])
    assert.deepEqual(paginationWindow(8, 15), [1, "…", 7, 8, 9, "…", 15])
    assert.deepEqual(paginationWindow(15, 15), [1, "…", 12, 13, 14, 15])
    // Reticência no lugar de uma página só vira a própria página.
    assert.deepEqual(paginationWindow(4, 15), [1, 2, 3, 4, 5, "…", 15])
    assert.deepEqual(paginationWindow(12, 15), [1, "…", 11, 12, 13, 14, 15])

    // ── Estado guardado: modo de ver no localStorage, filtros na aba (PR #24) ──
    {
        const salvo = parseStoredState(
            JSON.stringify({ viewMode: "kanban", kanbanGroupBy: "category", showEmptyColumns: false, sortBy: "value", sortOrder: "asc" }),
            JSON.stringify({ searchTerm: "telha", selectedStatus: "rascunho", selectedCategory: "Telha", selectedSupplierId: 7, selectedProjectId: 40, onlyActiveObras: false })
        )
        assert.deepEqual(salvo.view, { viewMode: "kanban", kanbanGroupBy: "category", showEmptyColumns: false, sortBy: "value", sortOrder: "asc" })
        assert.deepEqual(salvo.filters, filtros({ searchTerm: "telha", selectedStatus: "rascunho", selectedCategory: "Telha", selectedSupplierId: 7, selectedProjectId: 40, onlyActiveObras: false }))

        // Aba nova (sessionStorage vazio): filtros no padrão, modo de ver lembrado.
        const abaNova = parseStoredState(JSON.stringify({ viewMode: "kanban" }), null)
        assert.equal(abaNova.view.viewMode, "kanban")
        assert.deepEqual(abaNova.filters, DEFAULT_FILTERS)

        // Lixo não vira filtro fantasma.
        assert.deepEqual(parseStoredState("{quebrado", "[]"), { view: DEFAULT_VIEW, filters: DEFAULT_FILTERS })
        assert.deepEqual(
            parseStoredState(
                JSON.stringify({ viewMode: "grade", sortBy: "cor" }),
                JSON.stringify({ selectedStatus: "cancelado", selectedCategory: "Vidro", selectedSupplierId: "7", selectedProjectId: -3, onlyActiveObras: "sim" })
            ),
            { view: DEFAULT_VIEW, filters: DEFAULT_FILTERS }
        )
    }

    console.log("pedido compra lista: ok")
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
