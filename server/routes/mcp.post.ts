// Servidor MCP (HTTP, JSON-RPC 2.0). Cada herramienta delega en la API REST v1, así comparte autenticación, permisos y cuota.
import { z } from 'zod'

const str = { type: 'string' }
const pag = { limit: { type: 'integer', minimum: 1, maximum: 100 }, cursor: str }

interface Tool {
  name: string
  description: string
  write?: boolean
  inputSchema: any
  call: (a: any) => { method?: string; path: string; query?: any; body?: any }
}

const tools: Tool[] = [
  {
    name: 'list_my_groups',
    description: 'Lista las agrupaciones a las que pertenece el usuario.',
    inputSchema: { type: 'object', properties: { q: str } },
    call: (a) => ({ path: '/me/groups', query: a }),
  },
  {
    name: 'list_group_events',
    description:
      'Lista eventos de un grupo (rango máx. 366 días; updatedSince incluye cancelados).',
    inputSchema: {
      type: 'object',
      required: ['groupId'],
      properties: {
        groupId: str,
        startDate: str,
        endDate: str,
        updatedSince: str,
        type: str,
        ...pag,
      },
    },
    call: ({ groupId, ...q }) => ({ path: `/groups/${groupId}/events`, query: q }),
  },
  {
    name: 'get_group_event',
    description: 'Detalle de un evento con convocados, previsión y asistencia.',
    inputSchema: {
      type: 'object',
      required: ['groupId', 'eventId'],
      properties: { groupId: str, eventId: str },
    },
    call: (a) => ({ path: `/groups/${a.groupId}/events/${a.eventId}` }),
  },
  {
    name: 'list_members',
    description: 'Lista los miembros de un grupo.',
    inputSchema: { type: 'object', required: ['groupId'], properties: { groupId: str, ...pag } },
    call: ({ groupId, ...q }) => ({ path: `/groups/${groupId}/members`, query: q }),
  },
  {
    name: 'list_repertoire',
    description: 'Lista las obras del repertorio.',
    inputSchema: { type: 'object', required: ['groupId'], properties: { groupId: str, ...pag } },
    call: ({ groupId, ...q }) => ({ path: `/groups/${groupId}/repertoire`, query: q }),
  },
  {
    name: 'list_payments',
    description: 'Lista pagos (los propios, o todos con permiso Payments).',
    inputSchema: {
      type: 'object',
      required: ['groupId'],
      properties: { groupId: str, status: str, ...pag },
    },
    call: ({ groupId, ...q }) => ({ path: `/groups/${groupId}/payments`, query: q }),
  },
  {
    name: 'get_attendance_stats',
    description: 'Estadísticas de asistencia (un miembro raso solo ve las suyas).',
    inputSchema: {
      type: 'object',
      required: ['groupId'],
      properties: { groupId: str, from: str, to: str, type: str, memberId: str },
    },
    call: ({ groupId, ...q }) => ({ path: `/groups/${groupId}/attendance`, query: q }),
  },
  {
    name: 'list_inventory',
    description: 'Inventario del grupo.',
    inputSchema: { type: 'object', required: ['groupId'], properties: { groupId: str } },
    call: (a) => ({ path: `/groups/${a.groupId}/inventory` }),
  },
  {
    name: 'list_communications',
    description: 'Comunicados y encuestas del grupo.',
    inputSchema: { type: 'object', required: ['groupId'], properties: { groupId: str } },
    call: (a) => ({ path: `/groups/${a.groupId}/communications` }),
  },
  {
    name: 'list_offers',
    description: 'Vacantes publicadas por el grupo.',
    inputSchema: { type: 'object', required: ['groupId'], properties: { groupId: str } },
    call: (a) => ({ path: `/groups/${a.groupId}/offers` }),
  },
  {
    name: 'create_group_event',
    description: 'Crea un evento o serie. Usa dryRun=true para previsualizar.',
    write: true,
    inputSchema: {
      type: 'object',
      required: ['groupId', 'type', 'title', 'startsAt'],
      properties: {
        groupId: str,
        dryRun: { type: 'boolean' },
        ...(z.toJSONSchema(eventSchema) as any).properties,
      },
    },
    call: ({ groupId, dryRun, ...body }) => ({
      method: 'POST',
      path: `/groups/${groupId}/events`,
      query: dryRun ? { dryRun: 'true' } : undefined,
      body,
    }),
  },
]

const rpcError = (id: any, code: number, message: string) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
})

export default defineEventHandler(async (event) => {
  const msg = await readBody(event)
  const id = msg?.id
  try {
    authenticateApi(event, false)
  } catch (e: any) {
    setResponseStatus(event, e.statusCode ?? 401)
    return rpcError(id, -32001, e.statusMessage || 'No autorizado')
  }
  if (id === undefined) {
    setResponseStatus(event, 202)
    return ''
  } // notificaciones

  const canWrite = (event.context as any).apiScope === 'write'
  switch (msg.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: { name: 'legato', version: '1.0.0' },
        },
      }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} }
    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: tools
            .filter((t) => !t.write || canWrite)
            .map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        },
      }
    case 'tools/call': {
      const tool = tools.find((t) => t.name === msg.params?.name && (!t.write || canWrite))
      if (!tool) return rpcError(id, -32602, 'Herramienta desconocida o no permitida')
      const req = tool.call(msg.params.arguments ?? {})
      const headers: Record<string, string> = {
        'x-api-key':
          getHeader(event, 'x-api-key') ?? getHeader(event, 'authorization')!.slice(7).trim(),
      }
      try {
        const res = await $fetch<any>('/api/v1' + req.path, {
          method: (req.method ?? 'GET') as any,
          query: req.query,
          body: req.body,
          headers,
        })
        return {
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: JSON.stringify(res) }] },
        }
      } catch (e: any) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify(e.data ?? { error: e.message }) }],
          },
        }
      }
    }
    default:
      return rpcError(id, -32601, 'Método no soportado')
  }
})
