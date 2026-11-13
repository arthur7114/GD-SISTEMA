/* ----------------------------------------------
   Estúdio de orçamento – preço da lista do motor

   Pega a lista que o motor calculou e devolve no formato das tabelas do
   orçamento: soma as receitas fixas do tipo de obra e busca os preços do
   fornecedor, do mesmo jeito que o calcularMateriais faz hoje.
   scripts/test-estudio-paridade.ts compara os dois, preço incluído.
   ---------------------------------------------- */
import {
    getMateriaisByDescricoes,
    getMateriaisByIds,
    getReceitasFixas,
} from "@/actions/calcular-materiais/calcularMateriais-db"
import type { MaterialCalculado } from "@/actions/calcular-materiais/calcularMateriais"
import { calcularProjeto, tipoObraDoProjeto, type LinhaLista, type Projeto, type ResultadoMotor } from "./motor"

// Stain antigo das receitas fixas: hoje o stain entra pela cor escolhida.
const ID_STAIN_LEGADO = 9

export type ProjetoPrecificado = {
    motor: ResultadoMotor
    madeira: MaterialCalculado[]
    materiais: MaterialCalculado[]
    telhas: MaterialCalculado[]
}

export async function precificarProjeto(projeto: Projeto, fornecedorId: number): Promise<ProjetoPrecificado> {
    if (typeof fornecedorId !== "number" || !Number.isFinite(fornecedorId)) {
        throw new Error("fornecedorId obrigatório")
    }
    const motor = calcularProjeto(projeto)

    // Receitas fixas entram antes do stain, como na lista de hoje.
    const ehStain = (m: LinhaLista) => m.descricao.startsWith("Stain ")
    const materiais: LinhaLista[] = motor.materiais.filter((m) => !ehStain(m))
    try {
        const receitas = await getReceitasFixas(tipoObraDoProjeto(projeto))
        const fixos = await getMateriaisByIds(receitas.map((r) => r.material_id), fornecedorId)
        for (const { material_id, quantidade } of receitas) {
            if (material_id === ID_STAIN_LEGADO) continue
            const material = fixos.find((m) => m.id === material_id)
            if (material && !materiais.some((m) => m.descricao === material.descricao)) {
                materiais.push({ descricao: material.descricao, componente: "", quantidade: Number(quantidade) })
            }
        }
    } catch (err) {
        console.error("Erro ao carregar receitas fixas:", err)
    }
    materiais.push(...motor.materiais.filter(ehStain))

    const descricoes = [...motor.madeira, ...materiais, ...motor.telhas]
        .map((r) => r.descricao)
        .filter((v, i, a) => a.indexOf(v) === i)
    const precos = await getMateriaisByDescricoes(descricoes, fornecedorId)
    const mapaPrecos = new Map<string, number>(precos.map((row) => [row.descricao, Number(row.preco_unitario) || 0]))

    const comPreco = (r: LinhaLista): MaterialCalculado => ({
        descricao: r.descricao,
        componente: r.componente,
        quantidade: r.quantidade,
        preco_unitario:
            r.descricao === "Impermeabilizante"
                ? (mapaPrecos.get(r.descricao) ?? 0) * (motor.colunas || 0)
                : (mapaPrecos.get(r.descricao) ?? 0),
        ...(r.tamanho ? { tamanho: r.tamanho } : {}),
    })

    // Telha: uma linha por fornecedor que vende; sem cadastro, fica com preço zero.
    const ofertasTelha = precos.filter((row) => (row.tipo ?? "").toLowerCase() === "telha")
    const telhas = motor.telhas.flatMap((r) => {
        const ofertas = ofertasTelha.filter((p) => p.descricao === r.descricao)
        if (ofertas.length === 0) return [{ ...comPreco(r), fornecedorId: null, fornecedorNome: null }]
        return ofertas.map((p) => ({
            descricao: r.descricao,
            componente: r.componente,
            quantidade: r.quantidade,
            preco_unitario: Number(p.preco_unitario) || 0,
            fornecedorId: p.fornecedorId ?? null,
            fornecedorNome: p.fornecedorNome ?? null,
        }))
    })

    return { motor, madeira: motor.madeira.map(comPreco), materiais: materiais.map(comPreco), telhas }
}
