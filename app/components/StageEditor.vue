<template>
  <div class="card" style="margin-top: 1rem">
    <h3>Plano de colocación</h3>
    <div class="row wrap">
      <select v-model="kind">
        <option value="auditorium">Escenario</option>
        <option value="parade">Pasacalle</option>
      </select>
      <button @click="propose">Proponer disposición</button>
      <select v-model="layoutId" @change="loadLayout">
        <option value="">Planos guardados…</option>
        <option v-for="l in layouts" :key="l.id" :value="l.id">
          {{ l.name }} ({{ l.kind === 'parade' ? 'pasacalle' : 'escenario' }})
        </option>
      </select>
      <input
        v-model="newName"
        placeholder="Nombre del plano"
        maxlength="80"
        aria-label="Nombre del plano"
      />
      <button :disabled="!newName.trim()" @click="save(false)">Guardar como nuevo</button>
      <button v-if="layoutId" @click="save(true)">Actualizar plano</button>
      <button v-if="layoutId" class="danger" @click="removeLayout">Eliminar plano</button>
      <button @click="exportPng">Exportar PNG</button>
      <button @click="printPlan">Imprimir / PDF</button>
    </div>
    <p class="muted">
      Arrastra a los músicos para colocarlos. Doble clic sobre uno lo devuelve a la bandeja.
    </p>
    <p v-if="msg" class="muted">{{ msg }}</p>

    <div
      ref="stageEl"
      :class="['stage', kind]"
      data-testid="stage"
      @pointermove="move"
      @pointerup="drop"
      @pointercancel="drop"
    >
      <span v-if="kind === 'auditorium'" class="front">Público</span>
      <span v-else class="front">Cabeza ↑</span>
      <span
        v-for="p in placed"
        :key="p.id"
        class="dot movable"
        :style="{
          left: pos[p.id].x + '%',
          top: pos[p.id].y + '%',
          background: color(p.mainInstrumentId),
        }"
        :title="p.mainInstrumentId || ''"
        @pointerdown.prevent="grab($event, p.id)"
        @dblclick="unplace(p.id)"
        >{{ p.displayName }}</span
      >
    </div>

    <div class="tray">
      <strong>Sin colocar ({{ tray.length }})</strong>
      <button v-for="p in tray" :key="p.id" class="chip" @click="place(p.id)">
        {{ p.displayName }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ groupId: string; eventId: string; players: any[] }>()
const kind = ref<'auditorium' | 'parade'>('auditorium')
const pos = reactive<Record<string, { x: number; y: number }>>({})
const layoutId = ref(''),
  msg = ref(''),
  newName = ref('')
const stageEl = ref<HTMLElement>()
const { data: layoutsRes, refresh: refreshLayouts } = await useFetch<any>(
  `/api/groups/${props.groupId}/layouts`,
  { headers: useRequestHeaders(['cookie']) },
)
const layouts = computed(() => (layoutsRes.value?.data as any[]) ?? [])

const convened = computed(() => props.players.filter((p) => p.forecast !== 'declined'))
const placed = computed(() => convened.value.filter((p) => pos[p.id]))
const tray = computed(() => convened.value.filter((p) => !pos[p.id]))
const color = (s?: string) =>
  `hsl(${[...(s || 'x')].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360} 55% 42%)`

function setPositions(list: { membershipId: string; x: number; y: number }[]) {
  for (const k of Object.keys(pos)) delete pos[k]
  for (const p of list) pos[p.membershipId] = { x: p.x, y: p.y }
}
async function propose() {
  const r = await $fetch<any>(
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
      const r = await $fetch<any>(`/api/groups/${props.groupId}/layouts`, {
        method: 'POST',
        body: { name: newName.value.trim(), kind: kind.value, positions },
      })
      newName.value = ''
      await refreshLayouts()
      layoutId.value = r.data.id
    }
    await refreshLayouts()
    msg.value = '✔ Plano guardado'
  } catch (e) {
    msg.value = errorMessage(e)
  }
}
async function removeLayout() {
  if (!confirm('¿Eliminar este plano?')) return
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
  g.strokeStyle = '#999'
  g.setLineDash([8, 6])
  g.strokeRect(10, 10, W - 20, H - 20)
  g.setLineDash([])
  g.fillStyle = '#666'
  g.font = '20px sans-serif'
  g.textAlign = 'center'
  g.fillText(kind.value === 'parade' ? 'Cabeza ↑' : 'Público', W / 2, H - 24)
  g.font = '18px sans-serif'
  for (const p of placed.value) {
    const x = (pos[p.id].x / 100) * W,
      y = (pos[p.id].y / 100) * H,
      w = g.measureText(p.displayName).width + 24
    g.fillStyle = color(p.mainInstrumentId)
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
    msg.value = 'El navegador bloqueó la ventana de impresión'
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
.row.wrap {
  flex-wrap: wrap;
  gap: 0.5rem;
}
.stage {
  height: 420px;
  touch-action: none;
  user-select: none;
}
.stage.parade {
  height: 560px;
  max-width: 420px;
}
.front {
  position: absolute;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.75rem;
  color: var(--muted);
}
.movable {
  cursor: grab;
  touch-action: none;
}
.tray {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
  margin-top: 0.75rem;
}
.chip {
  padding: 0.15rem 0.6rem;
  font-size: 0.8rem;
  border-radius: 99px;
}
</style>
