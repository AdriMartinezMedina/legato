<template>
  <div class="stack">
    <div class="toolbar">
      <div class="seg" role="group" aria-label="Tipo de plano">
        <button type="button" :aria-pressed="kind === 'auditorium'" @click="kind = 'auditorium'">
          Escenario
        </button>
        <button type="button" :aria-pressed="kind === 'parade'" @click="kind = 'parade'">
          Pasacalle
        </button>
      </div>
      <button type="button" class="btn btn--primary" @click="propose">
        <AppIcon name="sparkles" />Proponer disposición
      </button>
      <span class="toolbar__spacer" />
      <button type="button" class="btn btn--sm" @click="exportPng">
        <AppIcon name="image" :size="16" />Exportar PNG
      </button>
      <button type="button" class="btn btn--sm" @click="printPlan">
        <AppIcon name="printer" :size="16" />Imprimir / PDF
      </button>
    </div>
    <p class="muted">
      Arrastra a los músicos para colocarlos. Doble clic (o doble toque) sobre uno lo devuelve a la
      bandeja.
    </p>
    <p v-if="msg" :class="['notice', msgErr ? 'notice--danger' : 'notice--success']" role="status">
      <AppIcon :name="msgErr ? 'alert' : 'check'" />{{ msg }}
    </p>

    <div
      ref="stageEl"
      :class="['stage', kind]"
      data-testid="stage"
      @pointermove="move"
      @pointerup="drop"
      @pointercancel="drop"
    >
      <span class="front">{{ kind === 'auditorium' ? 'Público' : 'Cabeza ↑' }}</span>
      <span
        v-for="p in placed"
        :key="p.id"
        class="dot movable"
        :style="{
          left: pos[p.id]!.x + '%',
          top: pos[p.id]!.y + '%',
          background: sectionColor(p.mainInstrumentId),
        }"
        :title="`${p.displayName}${p.mainInstrumentId ? ' · ' + instrumentLabel(p.mainInstrumentId) : ''}`"
        @pointerdown.prevent="grab($event, p.id)"
        @dblclick="unplace(p.id)"
        ><span class="dot__name">{{ p.displayName }}</span
        ><span class="dot__ini" aria-hidden="true">{{ initials(p.displayName) }}</span></span
      >
    </div>
    <p class="legend" aria-label="Colores por familia">
      <span v-for="s in families" :key="s.name"
        ><i :style="{ background: s.color, borderColor: s.color }" />{{ s.name }}</span
      >
    </p>

    <div class="grid-2">
      <section class="card stack-sm">
        <h3>Sin colocar ({{ tray.length }})</h3>
        <div v-if="tray.length" class="tray">
          <button
            v-for="p in tray"
            :key="p.id"
            type="button"
            class="chip"
            :aria-label="`Colocar a ${p.displayName}`"
            @click="place(p.id)"
          >
            <span class="swatch" :style="{ background: sectionColor(p.mainInstrumentId) }" />
            {{ p.displayName }}
          </button>
        </div>
        <p v-else class="muted">Todos los convocados están colocados.</p>
      </section>

      <section class="card stack">
        <h3>Planos guardados</h3>
        <div class="field">
          <label for="layout-select">Abrir plano</label>
          <select id="layout-select" v-model="layoutId" @change="loadLayout">
            <option value="">Planos guardados…</option>
            <option v-for="l in layouts" :key="l.id" :value="l.id">
              {{ l.name }} ({{ l.kind === 'parade' ? 'pasacalle' : 'escenario' }})
            </option>
          </select>
        </div>
        <div v-if="layoutId" class="actions">
          <button type="button" class="btn btn--sm" @click="save(true)">
            <AppIcon name="check" :size="16" />Actualizar plano
          </button>
          <button type="button" class="btn btn--danger btn--sm" @click="removeLayout">
            <AppIcon name="trash" :size="16" />Eliminar plano
          </button>
        </div>
        <form class="inline-form" @submit.prevent="save(false)">
          <div class="field">
            <label for="layout-name">Guardar como nuevo</label>
            <input
              id="layout-name"
              v-model="newName"
              placeholder="Nombre del plano"
              maxlength="80"
            />
          </div>
          <button class="btn" :disabled="!newName.trim()">Guardar como nuevo</button>
        </form>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ groupId: string; eventId: string; players: EventPlayer[] }>()
const { ask } = useUi()
const kind = ref<StageKind>('auditorium')
const pos = reactive<Record<string, { x: number; y: number }>>({})
const layoutId = ref(''),
  msg = ref(''),
  msgErr = ref(false),
  newName = ref('')
const stageEl = ref<HTMLElement>()
const { data: layoutsRes, refresh: refreshLayouts } = await useFetch<Api<StageLayout[]>>(
  `/api/groups/${props.groupId}/layouts`,
  { headers: useRequestHeaders(['cookie']) },
)
const layouts = computed(() => layoutsRes.value?.data ?? [])

const convened = computed(() => props.players.filter((p) => p.forecast !== 'declined'))
const placed = computed(() => convened.value.filter((p) => pos[p.id]))
const tray = computed(() => convened.value.filter((p) => !pos[p.id]))
// Leyenda: solo las familias presentes entre los convocados
const families = computed(() => {
  const seen = new Map<string, string>()
  for (const p of convened.value) {
    const s = instrumentSection(p.mainInstrumentId) || 'Sin instrumento'
    if (!seen.has(s)) seen.set(s, sectionColor(p.mainInstrumentId))
  }
  return [...seen].map(([name, color]) => ({ name, color }))
})

function setPositions(list: StagePosition[]) {
  for (const k of Object.keys(pos)) delete pos[k]
  for (const p of list) pos[p.membershipId] = { x: p.x, y: p.y }
}
async function propose() {
  const r = await $fetch<Api<{ kind: StageKind; positions: StagePosition[] }>>(
    `/api/groups/${props.groupId}/events/${props.eventId}/stage-proposal`,
    { query: { kind: kind.value } },
  )
  setPositions(r.data.positions)
  layoutId.value = ''
}
function loadLayout() {
  const l = layouts.value.find((x) => x.id === layoutId.value)
  if (!l) return
  kind.value = l.kind
  setPositions(l.positions)
}
function place(id: string) {
  pos[id] = { x: 50, y: 50 }
}
function unplace(id: string) {
  delete pos[id]
}

let dragging: string | null = null
function grab(e: PointerEvent, id: string) {
  dragging = id
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
}
function move(e: PointerEvent) {
  if (!dragging || !stageEl.value) return
  const r = stageEl.value.getBoundingClientRect()
  const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v * 10) / 10))
  pos[dragging] = {
    x: clamp(((e.clientX - r.left) / r.width) * 100),
    y: clamp(((e.clientY - r.top) / r.height) * 100),
  }
}
function drop() {
  dragging = null
}

async function save(update: boolean) {
  const positions = Object.entries(pos).map(([membershipId, p]) => ({
    membershipId,
    x: p.x,
    y: p.y,
  }))
  try {
    if (update) {
      await $fetch(`/api/groups/${props.groupId}/layouts/${layoutId.value}`, {
        method: 'PATCH',
        body: { kind: kind.value, positions },
      })
    } else {
      const r = await $fetch<Api<Created>>(`/api/groups/${props.groupId}/layouts`, {
        method: 'POST',
        body: { name: newName.value.trim(), kind: kind.value, positions },
      })
      newName.value = ''
      await refreshLayouts()
      layoutId.value = r.data.id
    }
    await refreshLayouts()
    msgErr.value = false
    msg.value = 'Plano guardado.'
  } catch (e) {
    msgErr.value = true
    msg.value = errorMessage(e)
  }
}
async function removeLayout() {
  const l = layouts.value.find((x) => x.id === layoutId.value)
  const ok = await ask({
    title: `¿Eliminar el plano «${l?.name ?? ''}»?`,
    message: 'La colocación actual no se pierde hasta que salgas de la página.',
    confirmLabel: 'Eliminar',
    danger: true,
  })
  if (!ok) return
  await $fetch(`/api/groups/${props.groupId}/layouts/${layoutId.value}`, { method: 'DELETE' })
  layoutId.value = ''
  await refreshLayouts()
}

function render(): HTMLCanvasElement {
  const W = 1200,
    H = 800,
    c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, W, H)
  g.strokeStyle = '#8f897d'
  g.setLineDash([8, 6])
  g.strokeRect(10, 10, W - 20, H - 20)
  g.setLineDash([])
  g.fillStyle = '#5f5a66'
  g.font = '20px Inter Variable, system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText(kind.value === 'parade' ? 'Cabeza ↑' : 'Público', W / 2, H - 24)
  g.font = '600 18px Inter Variable, system-ui, sans-serif'
  for (const p of placed.value) {
    const x = (pos[p.id]!.x / 100) * W,
      y = (pos[p.id]!.y / 100) * H,
      w = g.measureText(p.displayName).width + 24
    g.fillStyle = sectionColor(p.mainInstrumentId)
    g.beginPath()
    g.roundRect(x - w / 2, y - 16, w, 32, 16)
    g.fill()
    g.fillStyle = '#fff'
    g.fillText(p.displayName, x, y + 6)
  }
  return c
}
function exportPng() {
  render().toBlob((b) => {
    if (!b) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(b)
    a.download = 'plano.png'
    a.click()
    URL.revokeObjectURL(a.href)
  })
}
function printPlan() {
  const w = window.open('')
  if (!w) {
    msgErr.value = true
    msg.value = 'El navegador bloqueó la ventana de impresión.'
    return
  }
  const img = w.document.createElement('img')
  img.src = render().toDataURL('image/png')
  img.style.width = '100%'
  w.document.body.appendChild(img)
  img.onload = () => w.print()
}
</script>

<style scoped>
.toolbar {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  align-items: center;
}
.toolbar__spacer {
  flex: 1;
}
.stage {
  height: 460px;
}
.stage.parade {
  height: 560px;
  max-width: 440px;
  margin: 0 auto;
  width: 100%;
}
.front {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.movable {
  cursor: grab;
  touch-action: none;
}
.movable:active {
  cursor: grabbing;
}
.dot__ini {
  display: none;
}
.tray {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.tray .chip {
  min-height: 44px;
}
.swatch {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
@media (max-width: 639px) {
  .stage {
    height: 380px;
  }
  .stage.parade {
    height: 520px;
  }
  /* En móvil, círculos de iniciales de 30 px con área táctil de 44 px */
  .stage .dot {
    width: 30px;
    height: 30px;
    padding: 0;
    display: grid;
    place-items: center;
    font-size: 11px;
  }
  .stage .dot::before {
    content: '';
    position: absolute;
    inset: -7px;
  }
  .dot__name {
    display: none;
  }
  .dot__ini {
    display: inline;
  }
  .toolbar__spacer {
    display: none;
  }
}
</style>
