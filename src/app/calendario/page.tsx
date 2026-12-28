"use client"
import { canEditCalendar } from "@/lib/access/modules"
import { useSession } from "next-auth/react"

import { useEffect, useState, useCallback, useRef, useMemo } from "react"
import Link from "next/link"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { PageLayout } from "@/components/ui/pageLayout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Toaster, toast } from "sonner"
import { AgendaEditor } from "@/components/agenda/AgendaEditor"
import type { AgendaSegmentInput } from "@/actions/obras/update-agenda"
import { getLastAgendaUpdate } from "@/actions/calendar-stats"
import { addDaysToDateOnly, parseDateOnlyInput, subtractDaysFromDateOnly } from "@/lib/date-only"
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Loader2,
  GripVertical,
  MapPin,
  User,
  ChevronLeft,
  ChevronRight,
  Wrench,
  SlidersHorizontal,
  Search,
  AlertTriangle,
  ExternalLink,
} from "lucide-react"

// FullCalendar imports
import FullCalendar from "@fullcalendar/react"
import dayGridPlugin from "@fullcalendar/daygrid"
import interactionPlugin, { Draggable } from "@fullcalendar/interaction"
import type { EventClickArg, DateSelectArg, EventDropArg, EventContentArg, DatesSetArg } from "@fullcalendar/core"
import type { EventResizeDoneArg } from "@fullcalendar/interaction"
import ptBrLocale from "@fullcalendar/core/locales/pt-br"

// Types
type SegmentoDTO = {
  id: number
  inicio: string
  fim: string
  observacoes: string | null
  tipo: string | null
  status: string | null
  obra: {
    id: number
    titulo: string | null
    status: string
    tipoObra: string
    cliente: string | null
    clienteBairro: string | null
    clienteCidade: string | null
    clienteCidadeCor: string | null
    dataUltimaAlteracao: string | null
  }
  equipe: {
    id: number
    nome: string
    cor: string | null
  } | null
}


type ObraSemAgenda = {
  id: number
  titulo: string | null
  status: string
  cliente: { nome: string } | null
  data_criacao: string | null
  data_contrato: string | null
}

type EquipeDTO = {
  id: number
  nome: string
  cor: string | null
}

type LoadState = "loading" | "error" | "ready"

// Cor usada quando a equipe ou a cidade não tem cor cadastrada.
const SEM_COR = "#6B7280"

// Obras esperando mais do que isso vão para o grupo de atrasadas na lateral.
const DIAS_ALERTA = 7

// Um único mapa de status da obra: rótulo do selo, cor do selo e opção do filtro.
const OBRA_STATUS: Record<string, { label: string; badge: string }> = {
  ASSINATURA_DE_CONTRATO: { label: "Assinatura de contrato", badge: "bg-amber-50 text-amber-800 border-amber-200" },
  AGUARDANDO_VALIDACAO_TECNICA: { label: "Aguardando validação técnica", badge: "bg-amber-50 text-amber-800 border-amber-200" },
  COMPRAS: { label: "Compras", badge: "bg-amber-50 text-amber-800 border-amber-200" },
  A_INICIAR: { label: "A iniciar", badge: "bg-blue-50 text-blue-700 border-blue-200" },
  EXECUCAO: { label: "Execução", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  AGUARDANDO_PAGAMENTO: { label: "Aguardando pagamento", badge: "bg-rose-50 text-rose-700 border-rose-200" },
  PENDENCIA: { label: "Pendência", badge: "bg-rose-50 text-rose-700 border-rose-200" },
  FINALIZADO: { label: "Finalizado", badge: "bg-green-50 text-green-700 border-green-200" },
}

function obraStatusLabel(status: string) {
  return OBRA_STATUS[status]?.label ?? status
}

function obraStatusBadge(status: string) {
  return OBRA_STATUS[status]?.badge ?? "bg-gray-50 text-gray-600 border-gray-200"
}

// Cache for API responses
const apiCache = new Map<string, { data: any; timestamp: number }>()
const CACHE_TTL = 30000 // 30 seconds

async function fetchWithCache(url: string, bustCache = false): Promise<any> {
  const cached = apiCache.get(url)
  const now = Date.now()

  if (!bustCache && cached && now - cached.timestamp < CACHE_TTL) {
    return cached.data
  }

  const fetchUrl = bustCache ? (url.includes("?") ? `${url}&_t=${Date.now()}` : `${url}?_t=${Date.now()}`) : url
  const res = await fetch(fetchUrl)
  if (!res.ok) throw new Error(`Failed to fetch ${url}`)

  const data = await res.json()
  apiCache.set(url, { data, timestamp: now })
  return data
}

function addDay(dateStr: string): string {
  return addDaysToDateOnly(dateStr)
}

function subtractDay(dateStr: string): string {
  return subtractDaysFromDateOnly(dateStr)
}

async function saveAgendaSegments(obraId: number, segments: AgendaSegmentInput[]) {
  const response = await fetch(`/api/obras/${obraId}/segmentos`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ segments }),
  })

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    return { success: false, error: payload?.error || "Erro ao salvar agenda" }
  }

  return { success: payload?.success === true, error: payload?.error as string | undefined }
}

async function patchSegmento(id: number, body: { inicio?: string; fim?: string }) {
  const res = await fetch(`/api/segmentos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  return {
    ok: res.ok,
    warning: (json?.warning as string | undefined) ?? null,
    error: (json?.error as string | undefined) ?? null,
  }
}

// Calculate days since a date (uses contract date if available, otherwise creation date)
function calcDaysSinceDate(dataCriacao: string | null, dataContrato: string | null): { days: number, source: 'assinatura' | 'criação' } {
  const refDate = dataContrato || dataCriacao
  if (!refDate) return { days: 0, source: 'criação' }
  const now = new Date()
  const created = new Date(refDate)
  const diffMs = now.getTime() - created.getTime()
  return {
    days: Math.floor(diffMs / (1000 * 60 * 60 * 24)),
    source: dataContrato ? 'assinatura' : 'criação'
  }
}

function pluralDias(n: number) {
  return n === 1 ? "1 dia" : `${n} dias`
}

// "setembro de 2026" -> "Setembro de 2026" (o CSS capitalize deixava "De" maiúsculo)
function capitalizeFirst(text: string) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

// Format date as "Qui (06/02)"
function formatDateShort(dateStr: string) {
  const date = parseDateOnlyInput(dateStr) || new Date(dateStr + "T12:00:00")
  const days = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
  const day = days[date.getDay()]
  const dd = String(date.getDate()).padStart(2, "0")
  const mm = String(date.getMonth() + 1).padStart(2, "0")
  return `${day} (${dd}/${mm})`
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(true)
  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)")
    const update = () => setIsDesktop(mql.matches)
    update()
    mql.addEventListener("change", update)
    return () => mql.removeEventListener("change", update)
  }, [])
  return isDesktop
}


export default function CalendarioPage() {
  const calendarRef = useRef<FullCalendar>(null)
  const calendarBoxRef = useRef<HTMLDivElement>(null)
  const draggableContainerRef = useRef<HTMLDivElement>(null)
  const isDesktop = useIsDesktop()

  // State
  const [segmentos, setSegmentos] = useState<SegmentoDTO[]>([])
  const [obrasSemAgenda, setObrasSemAgenda] = useState<ObraSemAgenda[]>([])
  const [obrasTotal, setObrasTotal] = useState(0)
  const [obrasLoad, setObrasLoad] = useState<LoadState>("loading")
  const [obrasBusca, setObrasBusca] = useState("")
  const [equipes, setEquipes] = useState<EquipeDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [calendarTitle, setCalendarTitle] = useState("")
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [highlightObraId, setHighlightObraId] = useState<number | null>(null)

  // Date range for calendar view
  const [currentRange, setCurrentRange] = useState({ from: "", to: "" })

  // Filters
  const [filterEquipe, setFilterEquipe] = useState<string>("ALL")
  const [filterStatus, setFilterStatus] = useState<string>("ALL")
  const filtrosAtivos = (filterEquipe !== "ALL" ? 1 : 0) + (filterStatus !== "ALL" ? 1 : 0)

  // Modal state
  // create: agendar uma obra (formulário rápido, com editor completo opcional)
  // details: ver um agendamento existente
  // manage: editar todos os períodos de uma obra
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<"create" | "details" | "manage">("create")
  const [selectedSegmento, setSelectedSegmento] = useState<SegmentoDTO | null>(null)
  const [advancedMode, setAdvancedMode] = useState(false)

  // Color Mode
  const [colorMode, setColorMode] = useState<"equipe" | "cidade">("equipe")

  // Editor state
  const [existingAgenda, setExistingAgenda] = useState<AgendaSegmentInput[]>([])
  const [editorObraStatus, setEditorObraStatus] = useState<string>("")
  const [isFetchingAgenda, setIsFetchingAgenda] = useState(false)

  // Save/Validation state
  const [draftAgenda, setDraftAgenda] = useState<AgendaSegmentInput[]>([])
  const [draftValid, setDraftValid] = useState(true)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [savingAgenda, setSavingAgenda] = useState(false)

  // Form state
  const [formObraId, setFormObraId] = useState<string>("")
  const [formEquipeId, setFormEquipeId] = useState<number | null>(null)
  const [formInicio, setFormInicio] = useState("")
  const [formFim, setFormFim] = useState("")

  // Sidebar collapsed state (só existe em telas largas; no celular a lista fica sempre aberta)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const collapsed = sidebarCollapsed && isDesktop

  // Permissions logic
  const { data: session } = useSession()
  const canEdit = canEditCalendar(session?.user)

  // Initialize external draggable - stable initialization
  useEffect(() => {
    if (collapsed || !canEdit || !draggableContainerRef.current) {
      return
    }

    const draggable = new Draggable(draggableContainerRef.current, {
      itemSelector: ".draggable-obra",
      eventData: (eventEl) => ({
        title: eventEl.getAttribute("data-titulo") || "Nova Obra",
        duration: { days: 1 },
        extendedProps: {
          obraId: eventEl.getAttribute("data-obra-id"),
          isNew: true
        },
      }),
    })

    return () => draggable.destroy()
  }, [collapsed, canEdit])

  // O FullCalendar só se remede quando a janela muda de tamanho. Recolher a lateral
  // (ou o menu do app) alarga o card sem mexer na janela e a grade ficava com a
  // largura antiga, sobrando um vão à direita.
  useEffect(() => {
    const box = calendarBoxRef.current
    if (!box) return

    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => calendarRef.current?.getApi().updateSize())
    })
    observer.observe(box)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])

  // Load equipes (cached)
  const loadEquipes = useCallback(async () => {
    try {
      const json = await fetchWithCache("/api/equipes")
      setEquipes(json.data || [])
    } catch (err) {
      console.error("Failed to load equipes:", err)
    }
  }, [])

  // Load obras sem agenda (cached)
  const loadObrasSemAgenda = useCallback(async (bustCache = false) => {
    try {
      setObrasLoad((prev) => (prev === "ready" ? "ready" : "loading"))
      // Use server-side filter for better performance
      const json = await fetchWithCache("/api/obras/table-search?status=!FINALIZADO&semAgenda=true&page=1&perPage=100", bustCache)
      // Sort by oldest first (data_contrato if available, else data_criacao)
      const sorted = (json.dados || []).sort((a: ObraSemAgenda, b: ObraSemAgenda) => {
        const dateA = new Date(a.data_contrato || a.data_criacao || 0).getTime()
        const dateB = new Date(b.data_contrato || b.data_criacao || 0).getTime()
        return dateA - dateB // ascending = oldest first
      })
      setObrasSemAgenda(sorted)
      setObrasTotal(Number(json.total ?? sorted.length))
      setObrasLoad("ready")
    } catch (err) {
      console.error("Failed to load obras:", err)
      setObrasLoad("error")
    }
  }, [])

  // Load agenda
  const loadAgenda = useCallback(async (from: string, to: string, bustCache = false) => {
    if (!from || !to) return

    try {
      setLoading(true)
      const params = new URLSearchParams({ from, to })
      if (filterEquipe && filterEquipe !== "ALL") params.append("equipe_id", filterEquipe)
      if (filterStatus && filterStatus !== "ALL") params.append("status", filterStatus)

      const url = `/api/agenda?${params}`
      const json = await fetchWithCache(url, bustCache)

      setSegmentos(json.segmentos || [])
    } catch (err) {
      toast.error("Não foi possível carregar a agenda. Verifique a conexão e tente de novo.")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [filterEquipe, filterStatus])

  const reloadAgenda = useCallback(() => {
    loadAgenda(currentRange.from, currentRange.to, true)
  }, [currentRange, loadAgenda])

  // Load last update time
  const refreshLastUpdate = useCallback(async () => {
    const date = await getLastAgendaUpdate()
    if (date) setLastUpdated(date)
  }, [])

  useEffect(() => {
    refreshLastUpdate()
  }, [refreshLastUpdate])

  // Unique cities for legend
  const cidadesLegend = useMemo(() => {
    const uniqueCidades = new Map<string, string>()
    segmentos.forEach(s => {
      if (s.obra.clienteCidade) {
        uniqueCidades.set(s.obra.clienteCidade, s.obra.clienteCidadeCor || SEM_COR)
      }
    })
    return Array.from(uniqueCidades.entries())
      .map(([nome, cor]) => ({ nome, cor }))
      .sort((a, b) => a.nome.localeCompare(b.nome))
  }, [segmentos])

  // Initial load
  useEffect(() => {
    loadEquipes()
    loadObrasSemAgenda()
  }, [loadEquipes, loadObrasSemAgenda])

  // Reload when filters change
  useEffect(() => {
    if (currentRange.from && currentRange.to) {
      loadAgenda(currentRange.from, currentRange.to, true)
    }
  }, [filterEquipe, filterStatus]) // eslint-disable-line react-hooks/exhaustive-deps

  // O destaque da barra recém-agendada some sozinho.
  useEffect(() => {
    if (highlightObraId == null) return
    const timer = setTimeout(() => setHighlightObraId(null), 3000)
    return () => clearTimeout(timer)
  }, [highlightObraId])

  // Lista lateral: dias de espera calculados uma vez, busca e grupos.
  const obrasLista = useMemo(() => {
    const termo = obrasBusca.trim().toLowerCase()
    return obrasSemAgenda
      .map((obra) => ({ obra, espera: calcDaysSinceDate(obra.data_criacao, obra.data_contrato) }))
      .filter(({ obra }) => {
        if (!termo) return true
        return [obra.titulo, obra.cliente?.nome, String(obra.id)]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(termo))
      })
  }, [obrasSemAgenda, obrasBusca])
  const obrasAtrasadas = obrasLista.filter((o) => o.espera.days > DIAS_ALERTA)
  const obrasRecentes = obrasLista.filter((o) => o.espera.days <= DIAS_ALERTA)

  const formObra = useMemo(
    () => obrasSemAgenda.find((o) => String(o.id) === formObraId) ?? null,
    [obrasSemAgenda, formObraId]
  )
  const formEquipe = equipes.find((e) => e.id === formEquipeId) ?? null
  const quickDatesValid = Boolean(formInicio && formFim && formFim >= formInicio)
  const quickReady = Boolean(formObraId && formEquipeId && quickDatesValid)

  const openCreate = (obraId: string, inicio: string, fim: string) => {
    setModalMode("create")
    setAdvancedMode(false)
    setSelectedSegmento(null)
    setFormObraId(obraId)
    setFormEquipeId(null)
    setEditorObraStatus("")
    setFormInicio(inicio)
    setFormFim(fim)
    setModalOpen(true)
  }

  const afterAgendaSaved = (obraId: number) => {
    setModalOpen(false)
    setHighlightObraId(obraId)
    reloadAgenda()
    loadObrasSemAgenda(true)
    refreshLastUpdate()
  }

  const handleSaveAgendaModal = async () => {
    if (!formObraId) return
    if (!draftValid) {
      toast.error(draftError || "Há períodos que se sobrepõem. Ajuste as datas antes de salvar.")
      return
    }

    try {
      setSavingAgenda(true)
      const obId = Number(formObraId)
      const res = await saveAgendaSegments(obId, draftAgenda)

      if (res.success) {
        toast.success("Agenda salva.")
        afterAgendaSaved(obId)
      } else {
        toast.error(`Não foi possível salvar: ${res.error || "erro desconhecido"}`)
      }
    } catch (err: any) {
      toast.error(`Não foi possível salvar: ${err.message || "erro inesperado"}`)
    } finally {
      setSavingAgenda(false)
    }
  }

  const handleQuickSave = async () => {
    if (!quickReady || !formEquipeId) return

    try {
      setSavingAgenda(true)
      const obId = Number(formObraId)
      const segments: AgendaSegmentInput[] = [
        ...existingAgenda,
        {
          id: -Date.now(),
          start: formInicio,
          end: formFim,
          equipeId: formEquipeId,
          tipo: "EXECUCAO",
          status: "AGENDADO",
          observacoes: "",
        },
      ]
      const res = await saveAgendaSegments(obId, segments)

      if (res.success) {
        const periodo = formInicio === formFim
          ? formatDateShort(formInicio)
          : `${formatDateShort(formInicio)} a ${formatDateShort(formFim)}`
        toast.success(`Agendado com ${formEquipe?.nome ?? "a equipe"}: ${periodo}`)
        afterAgendaSaved(obId)
      } else {
        toast.error(`Não foi possível agendar: ${res.error || "erro desconhecido"}`)
      }
    } catch (err: any) {
      toast.error(`Não foi possível agendar: ${err.message || "erro inesperado"}`)
    } finally {
      setSavingAgenda(false)
    }
  }

  const barColor = useCallback((s: SegmentoDTO) => (
    colorMode === "equipe" ? (s.equipe?.cor || SEM_COR) : (s.obra.clienteCidadeCor || SEM_COR)
  ), [colorMode])

  // Convert segmentos to FullCalendar events with inclusive end dates
  const events = useMemo(() => {
    const list: any[] = segmentos.map((s) => ({
      id: String(s.id),
      title: s.obra.titulo || `Obra #${s.obra.id}`,
      start: s.inicio,
      end: addDay(s.fim), // FullCalendar uses exclusive end, so add 1 day
      backgroundColor: barColor(s),
      borderColor: barColor(s),
      extendedProps: { segmento: s },
      classNames: [
        ...(s.tipo === "MANUTENCAO" ? ["maintenance-event"] : []),
        ...(s.obra.id === highlightObraId ? ["ring-2", "ring-offset-1", "ring-amber-500", "transition-shadow"] : []),
      ],
    }))

    // Enquanto o agendamento está sendo preenchido, a obra fica marcada no dia escolhido.
    if (modalOpen && modalMode === "create" && formObraId && quickDatesValid) {
      list.push({
        id: "pendente",
        title: formObra?.titulo || `Obra #${formObraId}`,
        start: formInicio,
        end: addDay(formFim),
        backgroundColor: "transparent",
        borderColor: formEquipe?.cor || SEM_COR,
        textColor: "var(--foreground)",
        editable: false,
        extendedProps: { pendente: true },
        classNames: ["!border-2", "!border-dashed"],
      })
    }

    return list
  }, [segmentos, barColor, highlightObraId, modalOpen, modalMode, formObraId, formObra, formInicio, formFim, formEquipe, quickDatesValid])

  // Calendar handlers
  const handleDatesSet = useCallback((arg: DatesSetArg) => {
    setCalendarTitle(capitalizeFirst(arg.view.title))

    const from = arg.startStr.split("T")[0]
    const to = arg.endStr.split("T")[0]

    if (from !== currentRange.from || to !== currentRange.to) {
      setCurrentRange({ from, to })
      loadAgenda(from, to)
    }
  }, [currentRange, loadAgenda])

  const handleDateSelect = (arg: DateSelectArg) => {
    calendarRef.current?.getApi().unselect()

    if (!canEdit) {
      toast.error("Você não tem permissão para criar agendamentos")
      return
    }

    // Subtract 1 day from end since FullCalendar uses exclusive end
    openCreate("", arg.startStr.split("T")[0], subtractDay(arg.endStr))
  }

  const handleEventClick = (arg: EventClickArg) => {
    const segmento = arg.event.extendedProps.segmento as SegmentoDTO | undefined
    if (!segmento) return

    setModalMode("details")
    setSelectedSegmento(segmento)
    setModalOpen(true)
  }

  const openManage = (segmento: SegmentoDTO) => {
    setModalMode("manage")
    setSelectedSegmento(segmento)
    setFormObraId(String(segmento.obra.id))
    setEditorObraStatus(segmento.obra.status || "")
    setFormInicio(segmento.inicio)
    setFormFim(segmento.fim)
  }

  // Handle external drop (from sidebar)
  const handleEventReceive = (info: any) => {
    // A barra solta é descartada; quem marca o dia é o evento "pendente" até salvar.
    info.event.remove()

    if (!canEdit) {
      toast.error("Você não tem permissão para agendar")
      return
    }

    const obraId = String(info.event.extendedProps.obraId ?? "")
    const start = info.event.startStr.split("T")[0]
    // Calculate end date (subtract 1 since FullCalendar uses exclusive end)
    const end = info.event.endStr ? subtractDay(info.event.endStr) : start

    openCreate(obraId, start, end)
  }

  // Arrastar e esticar salvam na hora, então o aviso de sucesso oferece desfazer.
  const commitSegmentoChange = async (
    segmento: SegmentoDTO,
    body: { inicio?: string; fim?: string },
    revert: () => void,
    verbo: "Reagendado" | "Alterado"
  ) => {
    const anterior = { inicio: segmento.inicio, fim: segmento.fim }
    const res = await patchSegmento(segmento.id, body)

    if (!res.ok) {
      revert()
      toast.error(`Não foi possível salvar a mudança: ${res.error || "erro desconhecido"}`)
      return
    }

    const desfazer = {
      label: "Desfazer",
      onClick: async () => {
        const back = await patchSegmento(segmento.id, anterior)
        if (back.ok) {
          toast.success("Mudança desfeita.")
        } else {
          toast.error(`Não foi possível desfazer: ${back.error || "erro desconhecido"}`)
        }
        reloadAgenda()
        refreshLastUpdate()
      },
    }

    if (res.warning) {
      toast.warning(res.warning, { action: desfazer })
    } else {
      toast.success(`${verbo}: ${segmento.obra.titulo || `Obra #${segmento.obra.id}`}`, { action: desfazer })
    }

    reloadAgenda()
    refreshLastUpdate()
  }

  const handleEventDrop = async (arg: EventDropArg) => {
    if (!canEdit) {
      arg.revert()
      toast.error("Você não tem permissão para reagendar")
      return
    }

    const segmento = arg.event.extendedProps.segmento as SegmentoDTO
    const newStart = arg.event.startStr.split("T")[0]
    // Calculate new end (subtract 1 from FullCalendar's exclusive end)
    const newEnd = arg.event.endStr ? subtractDay(arg.event.endStr) : newStart

    await commitSegmentoChange(segmento, { inicio: newStart, fim: newEnd }, arg.revert, "Reagendado")
  }

  const handleEventResize = async (arg: EventResizeDoneArg) => {
    if (!canEdit) {
      arg.revert()
      toast.error("Você não tem permissão para alterar")
      return
    }

    const segmento = arg.event.extendedProps.segmento as SegmentoDTO
    // Calculate new end (subtract 1 from FullCalendar's exclusive end)
    const newEnd = arg.event.endStr ? subtractDay(arg.event.endStr) : segmento.fim

    await commitSegmentoChange(segmento, { fim: newEnd }, arg.revert, "Alterado")
  }

  // Custom event content with tooltip and actions
  const renderEventContent = (eventInfo: EventContentArg) => {
    if (eventInfo.event.extendedProps.pendente) {
      return (
        <div className="px-1.5 py-0.5 text-xs font-medium flex items-center gap-1 min-w-0">
          <span className="truncate">{eventInfo.event.title}</span>
        </div>
      )
    }

    const segmento = eventInfo.event.extendedProps.segmento as SegmentoDTO
    if (!segmento) {
      return <div className="px-1.5 py-0.5 text-xs truncate font-medium">{eventInfo.event.title}</div>
    }

    return (
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className={`px-1.5 py-0.5 text-xs cursor-pointer w-full min-w-0 font-medium flex items-center gap-1 ${segmento.tipo === 'MANUTENCAO' ? 'italic' : ''}`}>
              {segmento.tipo === "MANUTENCAO" && <Wrench className="w-3 h-3 flex-shrink-0" />}
              {/* A equipe vai escrita na barra: a cor sozinha não basta para quem confunde cores */}
              <span className="font-bold flex-shrink-0">{segmento.equipe?.nome ?? "Sem equipe"}</span>
              <span aria-hidden className="opacity-70 flex-shrink-0">·</span>
              <span className="truncate">{eventInfo.event.title}</span>
            </div>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            sideOffset={6}
            // O TooltipContent do projeto é escuro com texto claro; aqui ele vira um cartão.
            className="w-64 p-0 bg-card text-foreground text-left border border-border shadow-md rounded-lg overflow-hidden [&_.fill-primary]:!fill-card [&_.fill-primary]:!bg-card"
          >
            <div className="h-1.5 w-full" style={{ backgroundColor: barColor(segmento) }} />
            <div className="p-3 space-y-2">
              <p className="font-semibold text-sm text-foreground leading-tight">
                {`#${segmento.obra.id} · ${segmento.obra.titulo ?? 'Obra'}`}
              </p>
              <SegmentoResumo segmento={segmento} />
              <p className="text-xs text-muted-foreground pt-1 border-t border-border/50">
                Clique na barra para ver as opções
              </p>
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  // A gravação substitui todos os períodos. Só habilite a edição após ler a obra atual.
  useEffect(() => {
    setExistingAgenda([])
    setEditorObraStatus("")
    if (!canEdit || !modalOpen || modalMode === "details" || !(Number(formObraId) > 0)) {
      setIsFetchingAgenda(false)
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    setIsFetchingAgenda(true)
    async function loadEditor() {
      try {
        const response = await fetch(`/api/obras/${formObraId}/segmentos`, { signal, cache: "no-store" })
        if (!response.ok) throw new Error(`API error: ${response.status}`)
        const { data, obraStatus } = await response.json()
        if (signal.aborted) return
        if (!Array.isArray(data)) throw new Error("Agenda inválida")
        setExistingAgenda(data.map((s) => ({
          id: s.id,
          start: s.inicio,
          end: s.fim,
          tipo: s.tipo,
          status: s.status,
          equipeId: s.equipe_id,
          observacoes: s.observacoes,
        })))
        setEditorObraStatus(obraStatus)
      } catch {
        if (signal.aborted) return
        setModalOpen(false)
        toast.error("Não foi possível carregar a agenda desta obra. Tente de novo.")
      } finally {
        if (!signal.aborted) setIsFetchingAgenda(false)
      }
    }
    void loadEditor()
    return () => controller.abort()
  }, [canEdit, formObraId, modalOpen, modalMode])

  // No editor completo de um agendamento novo, o período escolhido entra como rascunho.
  const editorSegments = useMemo<AgendaSegmentInput[]>(() => {
    if (modalMode !== "create") return existingAgenda
    if (!formInicio || !formFim) return existingAgenda
    return [
      ...existingAgenda,
      {
        id: -1,
        start: formInicio,
        end: formFim,
        equipeId: formEquipeId,
        tipo: "EXECUCAO",
        status: "AGENDADO",
        observacoes: "",
      },
    ]
    // O rascunho só é montado ao abrir o editor; depois o próprio editor guarda as edições.
  }, [existingAgenda, modalMode, advancedMode]) // eslint-disable-line react-hooks/exhaustive-deps

  const showEditor = modalMode === "manage" || (modalMode === "create" && advancedMode)

  const obraCard = (obra: ObraSemAgenda, espera: { days: number; source: string }) => {
    const atrasada = espera.days > DIAS_ALERTA
    return (
      <div
        key={obra.id}
        className={`p-3 rounded-lg border border-border bg-card group shadow-sm ${canEdit ? "draggable-obra cursor-grab active:cursor-grabbing hover:bg-accent/50 hover:shadow-md" : ""}`}
        data-obra-id={obra.id}
        data-titulo={obra.titulo || `Obra #${obra.id}`}
      >
        <div className="flex items-start gap-2">
          {canEdit && (
            <GripVertical aria-hidden className="w-4 h-4 text-muted-foreground/50 mt-0.5 group-hover:text-muted-foreground transition-colors flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm truncate leading-tight" title={obra.titulo || undefined}>
              {obra.titulo || `Obra #${obra.id}`}
            </p>
            <span
              className={`inline-block mt-1.5 px-1.5 py-0.5 rounded border text-xs font-medium leading-tight ${obraStatusBadge(obra.status)}`}
            >
              {obraStatusLabel(obra.status)}
            </span>
            <div className="flex items-center gap-1.5 mt-1.5">
              <User aria-hidden className="w-3 h-3 text-muted-foreground flex-shrink-0" />
              <p className="text-xs text-muted-foreground truncate">
                {obra.cliente?.nome || "Sem cliente"}
              </p>
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <Clock aria-hidden className={`w-3 h-3 flex-shrink-0 ${atrasada ? "text-red-700" : "text-amber-800"}`} />
              <span className={`text-xs font-semibold ${atrasada ? "text-red-700" : "text-amber-800"}`}>
                {pluralDias(espera.days)} esperando
              </span>
              <span className="text-xs text-muted-foreground">desde a {espera.source}</span>
            </div>
            <div className="flex items-center justify-between gap-2 mt-2.5">
              <Link
                href={`/obras/${obra.id}`}
                target="_blank"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                Ver obra
                <ExternalLink aria-hidden className="w-3 h-3" />
              </Link>
              {canEdit && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => {
                    const hoje = new Date()
                    const ymd = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`
                    openCreate(String(obra.id), ymd, ymd)
                  }}
                >
                  <CalendarPlus aria-hidden className="w-3.5 h-3.5" />
                  Agendar
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <PageLayout pageBackground="bg-bege-pagina">
      <Toaster position="bottom-right" duration={6000} closeButton richColors />

      <div className="flex flex-col lg:flex-row gap-4 lg:h-[calc(100vh-120px)]">
        {/* Lateral - Obras sem agenda */}
        <div
          className={`flex-shrink-0 transition-all duration-300 w-full ${collapsed ? "lg:w-12" : "lg:w-80"}`}
        >
          <Card className="bg-card h-full flex flex-col shadow-sm py-0 gap-0 max-h-[28rem] lg:max-h-none">
            <CardHeader className={`border-b py-3 flex-shrink-0 ${collapsed ? "px-1" : "px-3"}`}>
              <div className="flex items-center justify-between">
                {!collapsed && (
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-semibold">Sem agenda</CardTitle>
                    {obrasLoad === "ready" && (
                      <Badge variant="outline" className="text-xs h-5">
                        {obrasTotal}
                      </Badge>
                    )}
                  </div>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className={`hidden lg:inline-flex h-8 w-8 ${collapsed ? "mx-auto" : ""}`}
                  aria-label={collapsed ? "Mostrar obras sem agenda" : "Recolher lista"}
                  aria-expanded={!collapsed}
                  onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                >
                  {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                </Button>
              </div>
              {!collapsed && (
                <p className="text-xs text-muted-foreground mt-1">
                  {canEdit
                    ? "Arraste para um dia do calendário ou clique em Agendar"
                    : "Obras aguardando agendamento"}
                </p>
              )}
              {!collapsed && obrasSemAgenda.length > 5 && (
                <div className="relative mt-2">
                  <Search aria-hidden className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    aria-label="Buscar obra ou cliente"
                    value={obrasBusca}
                    onChange={(e) => setObrasBusca(e.target.value)}
                    placeholder="Buscar obra ou cliente"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              )}
            </CardHeader>

            {collapsed ? (
              <CardContent className="flex-1 flex flex-col items-center py-4 px-1">
                <button
                  type="button"
                  className="flex flex-col items-center gap-2 rounded-lg p-1 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => setSidebarCollapsed(false)}
                  aria-label={`Mostrar ${obrasTotal} obras sem agenda`}
                >
                  <span className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
                    <Clock aria-hidden className="w-4 h-4 text-amber-800" />
                  </span>
                  <Badge variant="secondary" className="text-xs font-bold">
                    {obrasTotal}
                  </Badge>
                  <span className="text-xs text-muted-foreground font-medium" style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}>
                    Sem agenda
                  </span>
                </button>
              </CardContent>
            ) : (
              <CardContent className="p-2 flex-1 overflow-y-auto">
                <div ref={draggableContainerRef} className="space-y-2" aria-live="polite">
                  {obrasLoad === "loading" && (
                    <>
                      <span className="sr-only">Carregando obras sem agenda</span>
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="p-3 rounded-lg border border-border space-y-2">
                          <Skeleton className="h-4 w-3/4" />
                          <Skeleton className="h-4 w-1/3" />
                          <Skeleton className="h-3 w-1/2" />
                        </div>
                      ))}
                    </>
                  )}

                  {obrasLoad === "error" && (
                    <div className="text-center py-8 px-2 space-y-3">
                      <AlertTriangle aria-hidden className="w-7 h-7 mx-auto text-rose-600" />
                      <p className="text-sm font-medium">Não foi possível carregar as obras</p>
                      <p className="text-xs text-muted-foreground">Verifique a conexão e tente de novo.</p>
                      <Button size="sm" variant="secondary" onClick={() => loadObrasSemAgenda(true)}>
                        Tentar de novo
                      </Button>
                    </div>
                  )}

                  {obrasLoad === "ready" && obrasSemAgenda.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <CheckCircle2 aria-hidden className="w-8 h-8 mx-auto mb-2 text-emerald-600" />
                      <p className="text-sm font-medium text-foreground">Todas as obras estão agendadas</p>
                    </div>
                  )}

                  {obrasLoad === "ready" && obrasSemAgenda.length > 0 && obrasLista.length === 0 && (
                    <p className="text-center py-6 text-xs text-muted-foreground">
                      Nenhuma obra encontrada para “{obrasBusca}”.
                    </p>
                  )}

                  {obrasLoad === "ready" && obrasAtrasadas.length > 0 && (
                    <>
                      <h3 className="px-1 pt-1 text-xs font-semibold text-red-700">
                        Esperando há mais de {DIAS_ALERTA} dias · {obrasAtrasadas.length}
                      </h3>
                      {obrasAtrasadas.map(({ obra, espera }) => obraCard(obra, espera))}
                    </>
                  )}

                  {obrasLoad === "ready" && obrasRecentes.length > 0 && (
                    <>
                      {obrasAtrasadas.length > 0 && (
                        <h3 className="px-1 pt-3 text-xs font-semibold text-muted-foreground">
                          Recentes · {obrasRecentes.length}
                        </h3>
                      )}
                      {obrasRecentes.map(({ obra, espera }) => obraCard(obra, espera))}
                    </>
                  )}

                  {obrasLoad === "ready" && obrasTotal > obrasSemAgenda.length && (
                    <p className="px-1 pt-2 text-xs text-muted-foreground">
                      Mostrando as {obrasSemAgenda.length} mais antigas de {obrasTotal}.
                    </p>
                  )}
                </div>
              </CardContent>
            )}
          </Card>
        </div>

        {/* Calendário */}
        <Card className="bg-card flex-1 flex flex-col min-w-0 min-h-0 shadow-sm py-0 gap-0">
          <CardHeader className="border-b py-2.5 px-3 flex-shrink-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  aria-label="Mês anterior"
                  onClick={() => calendarRef.current?.getApi().prev()}
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  aria-label="Próximo mês"
                  onClick={() => calendarRef.current?.getApi().next()}
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs"
                  onClick={() => calendarRef.current?.getApi().today()}
                >
                  Hoje
                </Button>
              </div>

              <CardTitle className="text-base font-semibold flex items-center gap-2" aria-live="polite">
                {calendarTitle}
                {loading && <Loader2 aria-label="Carregando" className="w-4 h-4 animate-spin text-muted-foreground" />}
              </CardTitle>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {lastUpdated && (
                  <span
                    className="text-xs text-muted-foreground mr-1"
                    title={lastUpdated.toLocaleString("pt-BR")}
                  >
                    Agenda alterada {formatDistanceToNow(lastUpdated, { addSuffix: true, locale: ptBR })}
                  </span>
                )}

                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="secondary" size="sm" className="h-9 gap-1.5 text-xs">
                      <SlidersHorizontal aria-hidden className="w-3.5 h-3.5" />
                      Filtros
                      {filtrosAtivos > 0 && (
                        <Badge className="h-5 min-w-5 px-1.5 text-xs">{filtrosAtivos}</Badge>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-64 space-y-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Equipe</Label>
                      <Select value={filterEquipe} onValueChange={setFilterEquipe}>
                        <SelectTrigger className="h-9 text-sm w-full">
                          <SelectValue placeholder="Equipe" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">Todas as equipes</SelectItem>
                          {equipes.map((eq) => (
                            <SelectItem key={eq.id} value={String(eq.id)}>
                              <div className="flex items-center gap-2">
                                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: eq.cor || SEM_COR }} />
                                {eq.nome}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Status da obra</Label>
                      <Select value={filterStatus} onValueChange={setFilterStatus}>
                        <SelectTrigger className="h-9 text-sm w-full">
                          <SelectValue placeholder="Status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">Todos os status</SelectItem>
                          {Object.entries(OBRA_STATUS).map(([value, { label }]) => (
                            <SelectItem key={value} value={value}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {filtrosAtivos > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full text-xs"
                        onClick={() => {
                          setFilterEquipe("ALL")
                          setFilterStatus("ALL")
                        }}
                      >
                        Limpar filtros
                      </Button>
                    )}
                  </PopoverContent>
                </Popover>

                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Cor por</span>
                  <div className="bg-muted p-1 rounded-lg flex items-center gap-1">
                    {([
                      ["equipe", "Equipe", User],
                      ["cidade", "Cidade", MapPin],
                    ] as const).map(([mode, label, Icon]) => (
                      <Button
                        key={mode}
                        variant={colorMode === mode ? "secondary" : "ghost"}
                        size="sm"
                        className="h-7 px-2.5 gap-1.5 text-xs"
                        aria-pressed={colorMode === mode}
                        onClick={() => setColorMode(mode)}
                      >
                        <Icon aria-hidden className="w-3.5 h-3.5" />
                        {label}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Legenda do modo de cor atual */}
            {colorMode === "cidade" && cidadesLegend.length > 0 && (
              <ul className="flex flex-wrap gap-x-3 gap-y-1 mt-2 px-1" aria-label="Legenda: cidades">
                {cidadesLegend.map((cid) => (
                  <li key={cid.nome} className="flex items-center gap-1.5">
                    <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cid.cor }} />
                    <span className="text-xs text-muted-foreground">{cid.nome}</span>
                  </li>
                ))}
              </ul>
            )}
            {colorMode === "equipe" && equipes.length > 0 && (
              <ul className="flex flex-wrap gap-x-3 gap-y-1 mt-2 px-1" aria-label="Legenda: equipes">
                {equipes.map((eq) => (
                  <li key={eq.id} className="flex items-center gap-1.5">
                    <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: eq.cor || SEM_COR }} />
                    <span className="text-xs text-muted-foreground">{eq.nome}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardHeader>

          <CardContent className="p-2 flex-1 overflow-hidden">
            <div ref={calendarBoxRef} className="h-full">
              <FullCalendar
                ref={calendarRef}
                plugins={[dayGridPlugin, interactionPlugin]}
                initialView="dayGridMonth"
                locale={ptBrLocale}
                headerToolbar={false}
                fixedWeekCount={false}
                events={events}
                editable={canEdit}
                selectable={canEdit}
                droppable={canEdit}
                selectMirror={true}
                dayMaxEvents={3}
                datesSet={handleDatesSet}
                select={handleDateSelect}
                eventClick={handleEventClick}
                eventDrop={handleEventDrop}
                eventResize={handleEventResize}
                eventReceive={handleEventReceive}
                eventContent={renderEventContent}
                height={isDesktop ? "100%" : "auto"}
                eventDisplay="block"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className={`grid-cols-[minmax(0,1fr)] ${showEditor ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
          {/* Ver um agendamento */}
          {modalMode === "details" && selectedSegmento && (
            <>
              <DialogHeader>
                <DialogTitle className="leading-snug">
                  {selectedSegmento.obra.titulo || `Obra #${selectedSegmento.obra.id}`}
                </DialogTitle>
                <DialogDescription asChild>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className={`inline-block px-1.5 py-0.5 rounded border text-xs font-medium ${obraStatusBadge(selectedSegmento.obra.status)}`}>
                      {obraStatusLabel(selectedSegmento.obra.status)}
                    </span>
                    {selectedSegmento.tipo === "MANUTENCAO" && (
                      <Badge variant="secondary" className="gap-1 text-xs"><Wrench className="w-3 h-3" /> Manutenção</Badge>
                    )}
                  </div>
                </DialogDescription>
              </DialogHeader>
              <SegmentoResumo segmento={selectedSegmento} />
              <DialogFooter className="gap-2 sm:gap-2">
                <Button variant="secondary" asChild>
                  <Link href={`/obras/${selectedSegmento.obra.id}`} target="_blank">
                    Abrir obra
                    <ExternalLink aria-hidden className="w-3.5 h-3.5" />
                  </Link>
                </Button>
                {canEdit && (
                  <Button onClick={() => openManage(selectedSegmento)}>
                    Editar agendamento
                  </Button>
                )}
              </DialogFooter>
            </>
          )}

          {/* Agendar uma obra: formulário rápido */}
          {canEdit && modalMode === "create" && !advancedMode && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle>Agendar obra</DialogTitle>
                {formObra ? (
                  <DialogDescription asChild>
                    <div className="space-y-0.5 pt-1">
                      <p className="text-sm font-medium text-foreground leading-snug line-clamp-2">
                        {formObra.titulo || `Obra #${formObra.id}`}
                      </p>
                      {formObra.cliente?.nome && (
                        <p className="text-xs text-muted-foreground truncate">{formObra.cliente.nome}</p>
                      )}
                    </div>
                  </DialogDescription>
                ) : (
                  <DialogDescription>Escolha a obra, a equipe e o período.</DialogDescription>
                )}
              </DialogHeader>

              <div className="space-y-5 min-w-0">
                {!formObraId && (
                  <div className="space-y-1.5">
                    <Label>Obra</Label>
                    <Select value={formObraId} onValueChange={setFormObraId}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Selecione uma obra sem agenda" />
                      </SelectTrigger>
                      <SelectContent>
                        {obrasSemAgenda.map((obra) => (
                          <SelectItem key={obra.id} value={String(obra.id)}>
                            {obra.titulo || `Obra #${obra.id}`}{obra.cliente?.nome ? ` · ${obra.cliente.nome}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="space-y-2">
                  <p id="agendar-equipe" className="text-sm font-medium">Equipe</p>
                  {equipes.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhuma equipe cadastrada.</p>
                  ) : (
                    <div
                      role="radiogroup"
                      aria-labelledby="agendar-equipe"
                      className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2"
                    >
                      {equipes.map((eq) => {
                        const ativa = formEquipeId === eq.id
                        return (
                          <button
                            key={eq.id}
                            type="button"
                            role="radio"
                            aria-checked={ativa}
                            onClick={() => setFormEquipeId(eq.id)}
                            className={`flex min-w-0 items-center gap-2 rounded-lg border bg-white px-3 h-10 text-sm text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${ativa
                              ? "border-marromEscuro ring-1 ring-marromEscuro font-semibold text-marromEscuro"
                              : "border-border text-foreground hover:border-marromEscuro/40"
                              }`}
                          >
                            <span aria-hidden className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: eq.cor || SEM_COR }} />
                            <span className="truncate flex-1">{eq.nome}</span>
                            {ativa && <CheckCircle2 aria-hidden className="w-4 h-4 flex-shrink-0" />}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="agendar-inicio">Início</Label>
                    <Input
                      id="agendar-inicio"
                      type="date"
                      value={formInicio}
                      onChange={(e) => {
                        const v = e.target.value
                        setFormInicio(v)
                        if (v && (!formFim || formFim < v)) setFormFim(v)
                      }}
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="agendar-fim">Término</Label>
                    <Input
                      id="agendar-fim"
                      type="date"
                      min={formInicio || undefined}
                      value={formFim}
                      onChange={(e) => setFormFim(e.target.value)}
                    />
                  </div>
                </div>

                <p className={`text-xs -mt-2 ${formInicio && formFim && formFim < formInicio ? "text-rose-700" : "text-muted-foreground"}`}>
                  {formInicio && formFim && formFim < formInicio
                    ? "O término precisa ser no mesmo dia ou depois do início."
                    : quickDatesValid
                      ? `${pluralDias(Math.round((new Date(formFim).getTime() - new Date(formInicio).getTime()) / 86400000) + 1)} de obra`
                      : "Escolha as datas."}
                  {existingAgenda.length > 0 && ` · a obra já tem ${existingAgenda.length === 1 ? "1 período" : `${existingAgenda.length} períodos`}, este será somado`}
                </p>

                <button
                  type="button"
                  disabled={!formObraId}
                  onClick={() => setAdvancedMode(true)}
                  className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50 disabled:no-underline"
                >
                  Precisa de vários períodos ou pausas? Use o editor completo
                </button>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setModalOpen(false)}>Cancelar</Button>
                <Button onClick={handleQuickSave} disabled={!quickReady || savingAgenda || isFetchingAgenda}>
                  {savingAgenda ? "Agendando..." : formEquipeId ? "Agendar" : "Escolha a equipe"}
                </Button>
              </DialogFooter>
            </>
          )}

          {/* Editor completo de períodos */}
          {canEdit && showEditor && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {modalMode === "manage" && selectedSegmento
                    ? selectedSegmento.obra.titulo || `Obra #${selectedSegmento.obra.id}`
                    : formObra?.titulo || "Agenda da obra"}
                </DialogTitle>
                <DialogDescription>
                  Ajuste os períodos, adicione pausas ou troque a equipe. Nada é salvo até você clicar em Salvar.
                </DialogDescription>
              </DialogHeader>

              <div className="py-2">
                {isFetchingAgenda ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 aria-label="Carregando agenda" className="w-8 h-8 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <AgendaEditor
                    key={`${formObraId}-${modalMode}`} // Force remount on obra change
                    obraId={Number(formObraId)}
                    initialSegments={editorSegments}
                    equipes={equipes}
                    obraStatus={editorObraStatus}
                    onChange={setDraftAgenda}
                    onValidationChange={(v, e) => {
                      setDraftValid(v)
                      setDraftError(e || null)
                    }}
                  />
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setModalOpen(false)}>Cancelar</Button>
                <Button onClick={handleSaveAgendaModal} disabled={savingAgenda || isFetchingAgenda}>
                  {savingAgenda ? "Salvando..." : "Salvar"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}

function SegmentoResumo({ segmento }: { segmento: SegmentoDTO }) {
  const local = [segmento.obra.clienteBairro, segmento.obra.clienteCidade].filter(Boolean).join(" - ")
  return (
    <div className="space-y-1.5 text-sm">
      <p className="flex items-center gap-2">
        <Calendar aria-hidden className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        <span className="sr-only">Período:</span>
        {segmento.inicio === segmento.fim
          ? formatDateShort(segmento.inicio)
          : `${formatDateShort(segmento.inicio)} → ${formatDateShort(segmento.fim)}`}
      </p>
      <p className="flex items-center gap-2 font-medium">
        <span
          aria-hidden
          className="w-3 h-3 mx-0.5 rounded-full flex-shrink-0"
          style={{ backgroundColor: segmento.equipe?.cor || SEM_COR }}
        />
        <span className="sr-only">Equipe:</span>
        {segmento.equipe?.nome ?? "Sem equipe definida"}
      </p>
      {segmento.obra.cliente && (
        <p className="flex items-center gap-2 text-muted-foreground min-w-0">
          <User aria-hidden className="w-4 h-4 flex-shrink-0" />
          <span className="sr-only">Cliente:</span>
          <span className="truncate">{segmento.obra.cliente}</span>
        </p>
      )}
      {local && (
        <p className="flex items-center gap-2 text-muted-foreground min-w-0">
          <MapPin aria-hidden className="w-4 h-4 flex-shrink-0" />
          <span className="sr-only">Local:</span>
          <span className="truncate">{local}</span>
        </p>
      )}
      {segmento.obra.dataUltimaAlteracao && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
          <Clock aria-hidden className="w-3.5 h-3.5 flex-shrink-0" />
          Obra alterada em {new Date(segmento.obra.dataUltimaAlteracao).toLocaleDateString("pt-BR")}
        </p>
      )}
    </div>
  )
}
