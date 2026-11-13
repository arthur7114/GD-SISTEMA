import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { gerarPdfOrdemServico } from "@/services/ordem-servico/carregar-ordem-servico"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Params = Promise<{ id: string }>

function contentDisposition(titulo: string) {
    const ascii = titulo
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\x20-\x7e]/g, "")
        .replace(/["\\#]/g, "")
        .trim()
    return `inline; filename="${ascii}.pdf"; filename*=UTF-8''${encodeURIComponent(`${titulo}.pdf`)}`
}

/** O link abre numa aba nova, muitas vezes no celular da equipe: erro em texto, não em JSON. */
function erro(mensagem: string, status: number) {
    return new NextResponse(mensagem, {
        status,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    })
}

/**
 * GET /obras/:id/ordem-servico — a OS em PDF, montada na hora com os dados
 * atuais da obra. Fica sob /obras para herdar o login e o acesso ao módulo.
 */
export async function GET(_req: Request, { params }: { params: Params }) {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
        return erro("Sua sessão expirou. Entre no sistema de novo e abra a OS pela tela da obra.", 401)
    }

    const { id } = await params
    const obraId = Number(id)
    if (!Number.isSafeInteger(obraId) || obraId <= 0) {
        return erro("Link da OS inválido. Abra a OS pela tela da obra.", 400)
    }

    let gerada: Awaited<ReturnType<typeof gerarPdfOrdemServico>>
    try {
        gerada = await gerarPdfOrdemServico(obraId, session.user.name ?? session.user.email ?? "")
    } catch (error) {
        console.error("[ordem-servico] falha ao montar a OS", { obraId, error })
        return erro("Não foi possível montar a OS agora. Tente de novo em instantes.", 500)
    }
    if (!gerada) {
        return erro(`Obra #${obraId} não encontrada. Ela pode ter sido excluída; confira na lista de obras.`, 404)
    }

    return new NextResponse(Buffer.from(gerada.pdf), {
        headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": contentDisposition(gerada.os.titulo),
            "Cache-Control": "no-store",
        },
    })
}
