import { getFixedFinancialGroups } from "@/lib/financial/fixed-category-taxonomy"
import { prisma } from "@/lib/prisma"

// A taxonomia fixa vem do código e só muda com deploy. Antes ela rodava ~30 queries
// sequenciais (com UPDATEs) em toda leitura de categorias, segurando Contas a Pagar
// e Lançamentos em ~500 ms. Agora roda uma vez por processo; criar/editar categoria
// passa `force` para corrigir na hora qualquer desvio que a edição tenha causado.
let synced: Promise<void> | null = null

export function syncFixedFinancialCategoryTaxonomy(options: { force?: boolean } = {}) {
  if (options.force || !synced) {
    synced = runSync().catch((error) => {
      synced = null
      throw error
    })
  }
  return synced
}

async function runSync() {
  const groups = getFixedFinancialGroups()

  for (const group of groups) {
    const existingParent = await prisma.categoria.findFirst({
      where: {
        nome: group.name,
        categoria_pai_id: null,
      },
    })

    const parent = existingParent
      ? await prisma.categoria.update({
          where: { id: existingParent.id },
          data: {
            tipo: group.tipo,
            ativo: true,
          },
        })
      : await prisma.categoria.create({
          data: {
            nome: group.name,
            tipo: group.tipo,
            ativo: true,
          },
        })

    const parentWasCreated = !existingParent

    for (const childName of group.defaultChildren) {
      const existingChild = await prisma.categoria.findFirst({
        where: {
          nome: childName,
          categoria_pai_id: parent.id,
        },
      })

      if (existingChild) {
        await prisma.categoria.update({
          where: { id: existingChild.id },
          data: {
            tipo: group.tipo,
          },
        })
        continue
      }

      const childUnderAnotherGroup = await prisma.categoria.findFirst({
        where: {
          nome: childName,
          categoria_pai_id: { not: null },
        },
        orderBy: { id: "asc" },
      })

      if (childUnderAnotherGroup) {
        await prisma.categoria.update({
          where: { id: childUnderAnotherGroup.id },
          data: {
            tipo: group.tipo,
            categoria_pai_id: parent.id,
          },
        })
        continue
      }

      if (!parentWasCreated) {
        continue
      }

      await prisma.categoria.create({
        data: {
          nome: childName,
          tipo: group.tipo,
          categoria_pai_id: parent.id,
          ativo: true,
        },
      })
    }
  }
}
