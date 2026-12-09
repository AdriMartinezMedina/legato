// Agrupación abierta (la fija /groups/[id]) para que la navegación global muestre sus secciones.
export function useCurrentGroup() {
  return useState<GroupDetail | null>('current-group', () => null)
}

export interface GroupSection {
  key: string
  label: string
  icon: string
  to: string
}

// Secciones de una agrupación según el rol y los permisos de quien la ve (mismas reglas que antes)
export function groupSections(group: GroupDetail | null): GroupSection[] {
  if (!group) return []
  const m = group.membership
  const isAdmin = m?.role === 'admin'
  const perms: string[] = m?.permissions ?? []
  const isOwner = isAdmin && (!perms.length || perms.includes('Owner'))
  const hasSociety =
    isAdmin && (!perms.length || perms.includes('Owner') || perms.includes('Society'))
  const base = `/groups/${group.id}`
  const all: (GroupSection & { show: boolean })[] = [
    { key: 'agenda', label: 'Agenda', icon: 'calendar', to: base, show: true },
    { key: 'members', label: 'Músicos', icon: 'users', to: `${base}/members`, show: true },
    { key: 'repertoire', label: 'Repertorio', icon: 'music', to: `${base}/repertoire`, show: true },
    {
      key: 'communications',
      label: 'Comunicación',
      icon: 'megaphone',
      to: `${base}/communications`,
      show: true,
    },
    { key: 'stats', label: 'Estadísticas', icon: 'chart', to: `${base}/stats`, show: true },
    { key: 'payments', label: 'Pagos', icon: 'euro', to: `${base}/payments`, show: true },
    { key: 'inventory', label: 'Inventario', icon: 'box', to: `${base}/inventory`, show: true },
    { key: 'offers', label: 'Vacantes', icon: 'search_user', to: `${base}/offers`, show: isAdmin },
    {
      key: 'society',
      label: 'Sociedad',
      icon: 'landmark',
      to: `${base}/society`,
      show: hasSociety,
    },
    { key: 'audit', label: 'Registro', icon: 'clock', to: `${base}/audit`, show: isOwner },
    { key: 'billing', label: 'Plan', icon: 'card', to: `${base}/billing`, show: isOwner },
  ]
  return all.filter((s) => s.show)
}

// ¿La ruta actual corresponde a la sección? (Agenda incluye el detalle de evento)
export function sectionActive(path: string, s: GroupSection): boolean {
  if (s.key === 'agenda') return path === s.to || path.startsWith(s.to + '/events')
  return path === s.to || path.startsWith(s.to + '/')
}

export const GLOBAL_LINKS = [
  { to: '/offers', label: 'Bolsa de músicos', icon: 'briefcase' },
  { to: '/portal', label: 'Mi sociedad', icon: 'landmark' },
  { to: '/notifications', label: 'Avisos', icon: 'bell' },
  { to: '/account', label: 'Cuenta', icon: 'settings' },
]
