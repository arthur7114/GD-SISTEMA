import assert from "node:assert/strict"
import prisma from "@/lib/prisma"
import { conversoesPagina, registrarFormulario, formulariosSemConversa } from "@/services/leads/formulario-repo"
import { formularioSchema } from "@/services/leads/formulario"

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? "")
  assert(["localhost","127.0.0.1"].includes(url.hostname) && url.pathname === "/lp_test")
  assert.equal(await prisma.lead.count(), 0, "Banco de teste precisa estar vazio")
  const t = new Date("2026-01-10T10:00:00Z")
  const em = (min: number) => new Date(+t + min*60000)
  const pedido = (n: number, id=n) => formularioSchema.parse({
    event_id: "gd-simulacao-"+id, codigo:"AB4X", nome:"Teste",
    whatsapp:"558599999000"+n, tipo:"Garagem", cidade:"Fortaleza",
    fbp:"fb.1.1798495000000.123456", prazo:"pesquisa", largura:5, comprimento:4,
  })
  const fila=async (reativacoes=true,min=7)=>(await formulariosSemConversa({minutos:5,horas:24,reativacoes},em(min)))
  const a=await registrarFormulario(pedido(1), t)
  assert.equal((await registrarFormulario(pedido(1), t)).gravado,false)
  assert.equal((await conversoesPagina(em(1)))[0]?.event_id, pedido(1).event_id)
  assert.equal((await fila(true,4)).length,0)
  assert.equal((await fila()).length,1)
  await prisma.lead.update({where:{id:a.lead_id},data:{chatwoot_conversation_id:11}})
  await prisma.lead_evento.create({data:{lead_id:a.lead_id,origem:"ia",tipo:"CONVERSA_ABERTA",ocorrido_em:em(1)}})
  assert.equal((await fila()).length,0)
  const b=await registrarFormulario(pedido(1,2),em(20))
  assert.equal(b.lead_id,a.lead_id)
  assert.equal((await fila(false,26)).length,0)
  assert.equal((await fila(true,26))[0]?.conversa_anterior,11)
  await registrarFormulario(pedido(1,3),em(25))
  assert.equal((await fila(true,26)).length,0)
  assert.equal((await fila(true,31)).length,1)
  await prisma.lead_evento.create({data:{lead_id:a.lead_id,origem:"gd",tipo:"ORCAMENTO_CRIADO",ocorrido_em:em(32)}})
  assert.equal((await fila(true,33)).length,0)
  assert.equal((await fila(true,1500)).length,0)
  console.log("Fila da LP validada no PostgreSQL local")
}
main().finally(()=>prisma.$disconnect())
