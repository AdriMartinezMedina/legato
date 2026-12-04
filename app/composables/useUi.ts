// Diálogos de confirmación y avisos emergentes propios (sustituyen a alert/confirm/prompt del navegador).
// Solo se usan desde manejadores de eventos en el cliente.

export interface AskOptions {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  // Si se indica, el diálogo pide un texto (obligatorio salvo required: false)
  input?: { label: string; placeholder?: string; hint?: string; required?: boolean }
}
interface Pending extends AskOptions {
  resolve: (v: string | boolean | null) => void
}

const pending = ref<Pending | null>(null)
const toasts = ref<{ id: number; text: string; error?: boolean }[]>([])
let seq = 0

export function useUi() {
  function ask(
    opts: AskOptions & { input: NonNullable<AskOptions['input']> },
  ): Promise<string | null>
  function ask(opts: AskOptions): Promise<boolean>
  function ask(opts: AskOptions): Promise<string | boolean | null> {
    pending.value?.resolve(opts.input ? null : false)
    return new Promise((resolve) => (pending.value = { ...opts, resolve }))
  }
  function settle(v: string | boolean | null) {
    const p = pending.value
    pending.value = null
    p?.resolve(v)
  }
  function toast(text: string, error = false) {
    const id = ++seq
    toasts.value.push({ id, text, error })
    setTimeout(() => (toasts.value = toasts.value.filter((t) => t.id !== id)), error ? 6000 : 3500)
  }
  return { pending, toasts, ask, settle, toast }
}
