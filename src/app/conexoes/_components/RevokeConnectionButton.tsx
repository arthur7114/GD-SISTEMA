"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Unplug } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

import { revogarConexao } from "../actions"

type Props = {
  userId: number
  clientId: string
  clientName: string
  userName: string
  propria: boolean
}

export function RevokeConnectionButton({ userId, clientId, clientName, userName, propria }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function revogar() {
    startTransition(async () => {
      const result = await revogarConexao(userId, clientId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(`${clientName} desconectado.`)
      router.refresh()
    })
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          className="border-[#8F3F37]/25 text-[#8F3F37] hover:bg-[#fef2f2] hover:text-[#8F3F37]"
        >
          {pending ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Unplug className="mr-1.5 size-4" />}
          Revogar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revogar acesso de {clientName}?</AlertDialogTitle>
          <AlertDialogDescription>
            {propria
              ? "O conector para de funcionar na hora. Para usar de novo, é preciso conectar e autorizar outra vez."
              : `A conexão de ${userName} para de funcionar na hora. Para usar de novo, a pessoa precisa conectar e autorizar outra vez.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={revogar} className="bg-[#8F3F37] text-white hover:bg-[#8F3F37]/90">
            Revogar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
