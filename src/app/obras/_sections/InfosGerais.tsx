"use client"

import { useMemo, useRef, useState } from "react"
import {
  Hammer,
  User,
  MapPin,
  Pencil,
  FileCheck,
  Wrench,
  ShoppingCart,
  PlayCircle,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Copy,
} from "lucide-react"
import { toast } from "sonner"

import { Card, CardContent } from "@/components/ui/card"
import CopyLinkButton from "@/components/ui/CopyLinkButton"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { ComboboxAdd } from "@/components/ui/comboboxAdd"
import { calculateLShapeArea } from "@/lib/l-shape-area"

import type { ObraInfosVM, ObraStatus } from "../lib/types"
import { StatusSelect, type StatusOption } from "@/components/ui/StatusSelect"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { format } from "date-fns"
import type { CobrancaCartao } from "@/services/ordem-servico/ordem-servico-dados"
import { composeEnderecoObra } from "../lib/endereco-obra"
import type { EfeitosDaFinalizacao } from "../lib/finalizacao"
import FinalizarObraDialog from "./FinalizarObraDialog"
import ContatoClienteLinks from "@/components/contato/ContatoClienteLinks"

type Option = { value: string; label: string }

type Props = {
  value: ObraInfosVM
  onChange: (patch: Partial<ObraInfosVM>) => void
  isEditing: boolean
  tiposObraOptions: Option[]
  telhaOptions: Option[]
  onEditCliente: () => void
  obraId?: number | null
  /** Troca o status direto na tela de visualização, sem entrar em "Editar". */
  onQuickStatusChange?: (status: ObraStatus, dataConclusao: string | null) => Promise<void>
  /** Gravando a troca rápida (ou o "Desfazer" do aviso): o selo mostra "Salvando…". */
  savingStatus?: boolean
  /** O que muda ao finalizar, pela mesma regra que o servidor aplica. */
  efeitosFinalizacao?: EfeitosDaFinalizacao
  /** Quitação no cartão ainda não passada: vira aviso forte no diálogo de finalizar. */
  cartaoPendente?: CobrancaCartao | null
  /** Conversa do Chatwoot do cliente (achada pelo lead), para o atalho. */
  conversaChatwootId?: number | null
}

// Tons das semânticas do guia (brand.md), com texto e fundo a 4,5:1 ou mais.
// Execução e Finalizado dividem o verde, como na lista de obras; o ícone separa.
const STATUS_OPTIONS: StatusOption<ObraStatus>[] = [
  { label: "Assinatura de contrato", value: "Assinatura de contrato", color: "stone", icon: FileCheck },
  { label: "Aguardando validação técnica", value: "Aguardando validação técnica", color: "yellow", icon: Wrench },
  { label: "Compras", value: "Compras", color: "amber", icon: ShoppingCart },
  { label: "À iniciar", value: "À iniciar", color: "sky", icon: PlayCircle },
  { label: "Execução", value: "Execução", color: "emerald", icon: Hammer },
  { label: "Aguardando pagamento", value: "Aguardando pagamento", color: "orange", icon: CreditCard },
  { label: "Pendência", value: "Pendência", color: "red", icon: AlertTriangle },
  { label: "Finalizado", value: "Finalizado", color: "emerald", icon: CheckCircle2 },
]

const inputClass =
  "h-9 border-0 bg-cinza rounded-xl px-3 focus-visible:ring-2 focus-visible:ring-marromEscuro focus-visible:outline-none"

const labelText = "text-neutral-700 text-sm font-medium"

function parseDateValue(value: string | null | undefined): Date | null {
  if (!value) return null

  const normalized = String(value).trim()
  const dateLike = normalized.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/)
  if (dateLike) {
    const [, year, month, day] = dateLike
    return new Date(Number(year), Number(month) - 1, Number(day))
  }

  const direct = new Date(normalized)
  if (!Number.isNaN(direct.getTime())) return direct

  return null
}

function formatDateInputValue(value: string | null | undefined): string {
  const parsed = parseDateValue(value)
  return parsed ? format(parsed, "yyyy-MM-dd") : ""
}

export default function InfosGerais({
  value,
  onChange,
  isEditing,
  tiposObraOptions,
  telhaOptions,
  onEditCliente,
  obraId,
  onQuickStatusChange,
  savingStatus = false,
  efeitosFinalizacao,
  cartaoPendente,
  conversaChatwootId = null,
}: Props) {
  const dims = useMemo(
    () => ({
      L: Number(value.largura || 0).toFixed(2),
      C: Number(value.comprimento || 0).toFixed(2),
    }),
    [value.largura, value.comprimento]
  )

  const isL = !!value.isLShape

  const lAreaTotal = useMemo(
    () =>
      calculateLShapeArea({
        larguraMaior: value.larguraMaior,
        larguraMenor: value.larguraMenor,
        comprimentoMaior: value.comprimentoMaior,
        comprimentoMenor: value.comprimentoMenor,
      }),
    [value.larguraMaior, value.larguraMenor, value.comprimentoMaior, value.comprimentoMenor]
  )

  const [isConclusionModalOpen, setIsConclusionModalOpen] = useState(false)
  const [conclusionDate, setConclusionDate] = useState<Date | undefined>(new Date())
  // Status escolhido ao sair de "Finalizado", esperando a confirmação de reabrir.
  const [reabrirPara, setReabrirPara] = useState<ObraStatus | null>(null)
  const statusTriggerRef = useRef<HTMLButtonElement>(null)

  // Fora da edição, o status grava na hora; na edição, entra no "Salvar" como antes.
  const quickStatus = !isEditing && !!onQuickStatusChange && !!obraId

  const applyStatus = async (status: ObraStatus, dataConclusao: string | null) => {
    if (isEditing || !onQuickStatusChange) {
      onChange(status === "Finalizado" ? { status, dataConclusao } : { status })
      return
    }
    await onQuickStatusChange(status, dataConclusao)
  }

  const handleStatusChange = (newStatus: ObraStatus) => {
    if (newStatus === value.status) return
    if (newStatus === "Finalizado") {
      // Obra reaberta e finalizada de novo volta com a data que já estava gravada.
      setConclusionDate(parseDateValue(value.dataConclusao) ?? new Date())
      setIsConclusionModalOpen(true)
    } else if (quickStatus && value.status === "Finalizado") {
      // Reabrir com um toque era fácil demais: pede confirmação.
      setReabrirPara(newStatus)
    } else {
      void applyStatus(newStatus, null)
    }
  }

  const confirmConclusion = () => {
    setIsConclusionModalOpen(false)
    void applyStatus("Finalizado", conclusionDate ? format(conclusionDate, "yyyy-MM-dd") : null)
  }

  const confirmarReabertura = () => {
    const status = reabrirPara
    setReabrirPara(null)
    if (status) void applyStatus(status, null)
  }

  const dataConclusaoGravada = parseDateValue(value.dataConclusao)

  const handleCopyClientInfo = async () => {
    const text = [
      value.cliente?.nome,
      value.cliente?.telefone,
      composeEnderecoObra({
        logradouro: value.endereco?.logradouro,
        bairro: value.endereco?.bairro,
        cidade: value.endereco?.cidade,
      }),
      value.endereco?.mapsUrl
    ].filter(Boolean).join("\n")

    if (!text.trim()) {
      toast.error("Sem dados para copiar")
      return
    }

    try {
      await navigator.clipboard.writeText(text)
      toast.success("Dados copiados!")
    } catch {
      toast.error("Erro ao copiar")
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* SECTION 1: IDENTITY (Header) */}
      <Card className="rounded-2xl shadow-sm bg-white border-0 overflow-hidden">
        {/* Removed top green line as requested */}
        <CardContent className="p-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex-1 w-full">
              <Label className="text-xs font-semibold text-green uppercase tracking-wider mb-1 block">
                Obra
              </Label>
              {isEditing ? (
                <div className="flex flex-col gap-2">
                  <Input
                    className="text-2xl font-bold h-auto py-2 px-0 border-0 border-b border-input rounded-none focus-visible:ring-0 focus-visible:border-marromEscuro bg-transparent placeholder:text-muted-foreground/50"
                    value={value.titulo ?? ""}
                    placeholder="Nome do Cliente [Bairro - Cidade]"
                    onChange={(e) => onChange({ titulo: e.target.value ?? "" })}
                  />
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">Tipo:</span>
                    <ComboboxAdd
                      widthClass="w-[200px]"
                      placeholder="Tipo de obra..."
                      buttonText={value.tipoObra || "Selecione"}
                      items={tiposObraOptions}
                      colorVariant="gray-green"
                      onSelect={(val) => onChange({ tipoObra: val })}
                      showEmptyOption={false}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-2xl font-bold text-marromEscuro leading-tight">
                      {value.titulo || "Sem título definido"}
                    </h1>
                    {obraId && obraId > 0 ? (
                      <div className="flex items-center gap-1">
                        <span className="bg-secondary text-secondary-foreground inline-flex items-center rounded-md border px-2.5 py-0.5 text-sm font-normal">
                          ID: {obraId}
                        </span>
                        <CopyLinkButton value={String(obraId)} label="Copiar ID da obra" />
                      </div>
                    ) : null}
                  </div>
                  <p className="text-muted-foreground text-sm mt-1 flex items-center gap-2">
                    <Hammer className="w-3 h-3" />
                    {value.tipoObra || "Tipo não informado"}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col items-end gap-2 min-w-[200px]">
              {/* Rótulo sem controle próprio: nomeia o selo via aria-labelledby. */}
              <span id="obra-status-rotulo" className="text-xs font-medium text-muted-foreground">
                Status Atual
              </span>
              <StatusSelect<ObraStatus>
                options={STATUS_OPTIONS}
                value={value.status ?? null}
                onChange={handleStatusChange}
                mode={isEditing || quickStatus ? "dynamic" : "static"}
                staticVariant="badge"
                size="lg"
                align="end"
                // 8 opções: sem busca, para o teclado do celular não cobrir a lista.
                searchable={false}
                aria-labelledby="obra-status-rotulo"
                listLabel="Status da obra"
                pending={savingStatus}
                triggerRef={statusTriggerRef}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION 2: THE GRID (Asymmetric) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN: TECHNICAL SPECS (7 cols) */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <Card className="rounded-2xl shadow-sm bg-white border-0 h-full">
            <CardContent className="p-6">
              <h2 className="text-base font-semibold text-marromEscuro mb-6 flex items-center gap-2 pb-2 border-b border-marromClaro/20">
                <Wrench className="w-4 h-4 text-green" aria-hidden="true" />
                Especificações Técnicas
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                {/* Dimensions Group */}
                <div className="col-span-full bg-cinza/50 rounded-xl p-4 border border-marromClaro/10">
                  <div className="flex items-center justify-between mb-3">
                    <Label className="text-xs font-medium text-muted-foreground block">Dimensões (m)</Label>
                    
                    {isEditing && (
                      <div className="flex items-center space-x-2">
                        <Checkbox 
                          id="is-l-shape" 
                          checked={isL} 
                          onCheckedChange={(checked) => {
                            if (!checked) {
                              onChange({ isLShape: false, larguraMaior: null, larguraMenor: null, comprimentoMaior: null, comprimentoMenor: null })
                            } else {
                              onChange({ isLShape: true })
                            }
                          }}
                        />
                        <Label htmlFor="is-l-shape" className="text-xs font-medium text-marromEscuro cursor-pointer">
                          Coberta em L
                        </Label>
                      </div>
                    )}
                    {!isEditing && isL && (
                      <span className="text-[10px] bg-green/10 text-green px-2 py-0.5 rounded-full font-medium">
                        Formato L
                      </span>
                    )}
                  </div>

                  {!isL ? (
                    <div className="flex items-center gap-4">
                      <div className="flex-1">
                        <Label className="text-xs text-marromEscuro mb-1 block">Largura</Label>
                        {isEditing ? (
                          <Input
                            type="number"
                            step={0.01}
                            className="bg-white"
                            value={value.largura ?? 0}
                            onChange={(e) => onChange({ largura: Number(e.target.value || 0) })}
                          />
                        ) : (
                          <div className="text-xl font-medium text-marromEscuro">{dims.L}</div>
                        )}
                      </div>
                      <span className="text-muted-foreground pt-4">x</span>
                      <div className="flex-1">
                        <Label className="text-xs text-marromEscuro mb-1 block">Comprimento</Label>
                        {isEditing ? (
                          <Input
                            type="number"
                            step={0.01}
                            className="bg-white"
                            value={value.comprimento ?? 0}
                            onChange={(e) => onChange({ comprimento: Number(e.target.value || 0) })}
                          />
                        ) : (
                          <div className="text-xl font-medium text-marromEscuro">{dims.C}</div>
                        )}
                      </div>
                      <div className="flex-1 pl-4 border-l border-marromClaro/20">
                        <Label className="text-xs text-muted-foreground mb-1 block">Área Total</Label>
                        <div className="text-xl font-bold text-green">
                          {(Number(value.largura || 0) * Number(value.comprimento || 0)).toFixed(2)} m²
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                      <div className="flex-1">
                        <Label className="text-xs text-marromEscuro mb-1 block">Largura Maior</Label>
                        {isEditing ? (
                          <Input
                            type="number"
                            step={0.01}
                            className="bg-white"
                            value={value.larguraMaior ?? 0}
                            onChange={(e) => onChange({ larguraMaior: Number(e.target.value || 0) })}
                          />
                        ) : (
                          <div className="text-lg font-medium text-marromEscuro">{Number(value.larguraMaior || 0).toFixed(2)}</div>
                        )}
                      </div>
                      <div className="flex-1">
                        <Label className="text-xs text-marromEscuro mb-1 block">Largura Menor</Label>
                        {isEditing ? (
                          <Input
                            type="number"
                            step={0.01}
                            className="bg-white"
                            value={value.larguraMenor ?? 0}
                            onChange={(e) => onChange({ larguraMenor: Number(e.target.value || 0) })}
                          />
                        ) : (
                          <div className="text-lg font-medium text-marromEscuro">{Number(value.larguraMenor || 0).toFixed(2)}</div>
                        )}
                      </div>
                      <div className="flex-1">
                        <Label className="text-xs text-marromEscuro mb-1 block">Compr. Maior</Label>
                        {isEditing ? (
                          <Input
                            type="number"
                            step={0.01}
                            className="bg-white"
                            value={value.comprimentoMaior ?? 0}
                            onChange={(e) => onChange({ comprimentoMaior: Number(e.target.value || 0) })}
                          />
                        ) : (
                          <div className="text-lg font-medium text-marromEscuro">{Number(value.comprimentoMaior || 0).toFixed(2)}</div>
                        )}
                      </div>
                      <div className="flex-1">
                        <Label className="text-xs text-marromEscuro mb-1 block">Compr. Menor</Label>
                        {isEditing ? (
                          <Input
                            type="number"
                            step={0.01}
                            className="bg-white"
                            value={value.comprimentoMenor ?? 0}
                            onChange={(e) => onChange({ comprimentoMenor: Number(e.target.value || 0) })}
                          />
                        ) : (
                          <div className="text-lg font-medium text-marromEscuro">{Number(value.comprimentoMenor || 0).toFixed(2)}</div>
                        )}
                      </div>
                      <div className="col-span-2 lg:col-span-1 flex-1 lg:pl-4 lg:border-l border-marromClaro/20">
                        <Label className="text-xs text-muted-foreground mb-1 block">Área Total</Label>
                        <div className="text-xl font-bold text-green">
                          {lAreaTotal.toFixed(2)} m²
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className={labelText}>Telha Escolhida</Label>
                  {isEditing ? (
                    <ComboboxAdd
                      widthClass="w-full"
                      placeholder="Selecionar telha…"
                      buttonText={value.telhaEscolhida || "Selecione"}
                      items={telhaOptions}
                      colorVariant="gray-green"
                      onSelect={(val) => onChange({ telhaEscolhida: val })}
                      showEmptyOption={false}
                    />
                  ) : (
                    <div className="flex items-center gap-2 p-2 rounded-lg bg-green/5 text-green text-sm font-medium border border-green/10">
                      <Hammer className="w-4 h-4" />
                      {value.telhaEscolhida || "Não definida"}
                    </div>
                  )}
                </div>

                <div className="col-span-full mt-2">
                  <div className="flex items-center gap-2 mb-4">
                    <FileCheck className="w-4 h-4 text-marromEscuro" />
                    <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Auditoria de Datas</Label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {/* Dates */}
                    {[
                      { label: "Criação da Obra", val: value.dataCriacao, key: "dataCriacao" },
                      { label: "Contrato", val: value.dataContrato, key: "dataContrato" },
                      { label: "Data de Conclusão", val: value.dataConclusao, key: "dataConclusao" }
                    ].map((item: any) => (
                      <div key={item.label} className="flex flex-col gap-1">
                        <Label className="text-[10px] text-muted-foreground">{item.label}</Label>
                        {isEditing ? (
                          <Input
                            type="date"
                            className="h-8 text-xs bg-cinza border-0"
                            value={formatDateInputValue(item.val)}
                            onChange={(e: any) => onChange({ [item.key]: e.target.value || null })}
                          />
                        ) : (
                          <div className="text-sm font-medium text-marromEscuro">
                            {(() => {
                              const parsed = parseDateValue(item.val)
                              return parsed ? format(parsed, "dd/MM/yyyy") : "-"
                            })()}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: CONTEXT (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {/* Client Card */}
          <Card className="rounded-2xl shadow-sm bg-white border-0">
            <CardContent className="p-5">
              <div className="flex justify-between items-start mb-4">
                <h2 className="text-sm font-semibold text-marromEscuro flex items-center gap-2">
                  <User className="w-4 h-4" aria-hidden="true" />
                  Cliente
                </h2>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-marromEscuro hover:bg-marromClaro/20"
                    onClick={handleCopyClientInfo}
                    title="Copiar dados do cliente"
                  >
                    <Copy className="w-3 h-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-marromEscuro hover:bg-marromClaro/20"
                    onClick={onEditCliente}
                    disabled={!value.cliente?.nome}
                  >
                    <Pencil className="w-3 h-3" />
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="text-base font-bold text-marromEscuro">
                    {value.cliente?.nome || "Cliente não vinculado"}
                  </div>
                  {value.cliente?.cpf && (
                    <div className="text-xs text-muted-foreground font-mono mt-0.5">
                      CPF: {value.cliente.cpf}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 pt-2 border-t border-marromEscuro/10">
                  <div className="flex-1">
                    <Label className="text-[10px] text-muted-foreground">Telefone</Label>
                    <div className="text-sm">{value.cliente?.telefone || "-"}</div>
                  </div>
                </div>
                <ContatoClienteLinks telefone={value.cliente?.telefone} conversaChatwootId={conversaChatwootId} />
              </div>
            </CardContent>
          </Card>

          {/* Location Card */}
          <Card className="rounded-2xl shadow-sm bg-white border-0 flex-1">
            <CardContent className="p-5 h-full flex flex-col">
              <h2 className="text-sm font-semibold text-marromEscuro mb-4 flex items-center gap-2">
                <MapPin className="w-4 h-4" aria-hidden="true" />
                Localização
              </h2>

              <div className="space-y-4 flex-1">
                <div className="flex flex-col gap-1">
                  <Label className="text-xs text-muted-foreground">Logradouro</Label>
                  {isEditing ? (
                    <Input
                      className={inputClass}
                      value={value.endereco?.logradouro ?? ""}
                      onChange={(e) => onChange({ endereco: { ...value.endereco, logradouro: e.target.value } })}
                    />
                  ) : (
                    <div className="text-sm font-medium">{value.endereco?.logradouro || "-"}</div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <Label className="text-xs text-muted-foreground">Bairro</Label>
                    <div className="text-sm text-marromEscuro">{value.endereco?.bairro || "-"}</div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label className="text-xs text-muted-foreground">Cidade</Label>
                    <div className="text-sm text-marromEscuro">{value.endereco?.cidade || "-"}</div>
                  </div>
                </div>

                {/* Google Maps Link */}
                <div className="pt-2">
                  {isEditing ? (
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Link do Maps</Label>
                      <Input
                        className={inputClass}
                        value={value.endereco?.mapsUrl ?? ""}
                        onChange={(e) => onChange({ endereco: { ...value.endereco, mapsUrl: e.target.value } })}
                        placeholder="https://maps.google.com..."
                      />
                    </div>
                  ) : value.endereco?.mapsUrl ? (
                    <a
                      href={value.endereco.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 text-xs text-green hover:underline bg-green/5 p-2 rounded-lg border border-green/10 transition-colors hover:bg-green/10"
                    >
                      <MapPin className="w-3 h-3" />
                      Abrir no Google Maps
                    </a>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Finalizar: lista com valores o que muda, pela mesma regra do servidor. */}
      <FinalizarObraDialog
        open={isConclusionModalOpen}
        onOpenChange={setIsConclusionModalOpen}
        dataConclusao={conclusionDate}
        onDataConclusaoChange={setConclusionDate}
        onConfirm={confirmConclusion}
        efeitos={efeitosFinalizacao}
        cartaoPendente={cartaoPendente}
        retornoFoco={statusTriggerRef}
      />

      {/* Reabrir: sair de "Finalizado" pede confirmação. */}
      <AlertDialog open={!!reabrirPara} onOpenChange={(open) => !open && setReabrirPara(null)}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            if (!statusTriggerRef.current) return
            event.preventDefault()
            statusTriggerRef.current.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Reabrir a obra?</AlertDialogTitle>
            <AlertDialogDescription className="text-foreground">
              A obra sai de Finalizado e volta para “{reabrirPara}”.{" "}
              {dataConclusaoGravada
                ? `A data de conclusão (${format(dataConclusaoGravada, "dd/MM/yyyy")}) fica guardada e volta preenchida se ela for finalizada de novo.`
                : null}{" "}
              Pagamentos e pedidos de compra não mudam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarReabertura}>Reabrir obra</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
