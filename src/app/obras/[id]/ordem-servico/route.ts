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

/**
 * GET /obras/:id/ordem-servico — a OS em PDF, montada na hora com os dados
 * atuais da obra. Fica sob /obras para herdar o login e o acesso ao módulo.
 */
export async function GET(_req: Request, { params }: { params: Params }) {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
        return NextResponse.json({ error: "unauthorized" }, { status: 401 })
    }

    const { id } = await params
    const obraId = Number(id)
    if (!Number.isSafeInteger(obraId) || obraId <= 0) {
        return NextResponse.json({ error: "ID inválido" }, { status: 400 })
    }

    const gerada = await gerarPdfOrdemServico(obraId, session.user.name ?? session.user.email ?? "")
    if (!gerada) {
        return NextResponse.json({ error: "Obra não encontrada" }, { status: 404 })
    }

    return new NextResponse(Buffer.from(gerada.pdf), {
        headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": contentDisposition(gerada.os.titulo),
            "Cache-Control": "no-store",
        },
    })
}
