import { z } from 'zod'

const pagination = [
  {
    name: 'limit',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  },
  { name: 'cursor', in: 'query', schema: { type: 'string' } },
]
const groupId = { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
const ok = { 200: { description: 'OK' } }
const errors = {
  400: { description: 'Datos inválidos' },
  401: { description: 'No autenticado' },
  403: { description: 'Sin permiso' },
  429: { description: 'Rate limit' },
}

export function buildOpenApi() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Legato API',
      version: '1.0.0',
      description:
        'Respuestas { data } / { data, pagination }; errores { error, requestId }. Los permisos efectivos son los del usuario en el grupo.',
    },
    servers: [{ url: '/api/v1' }],
    security: [{ apiKey: [] }, { bearer: [] }],
    components: {
      securitySchemes: {
        apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' },
        bearer: {
          type: 'http',
          scheme: 'bearer',
          description: 'API key (lg_…) o token OAuth (lgo_…)',
        },
      },
      schemas: { EventInput: z.toJSONSchema(eventSchema) },
    },
    paths: {
      '/health': { get: { security: [], summary: 'Estado', responses: ok } },
      '/me/groups': {
        get: {
          summary: 'Mis grupos',
          parameters: ['q', 'role', 'sort', 'direction'].map((name) => ({
            name,
            in: 'query',
            schema: { type: 'string' },
          })),
          responses: { ...ok, ...errors },
        },
      },
      '/groups/{id}/events': {
        get: {
          summary: 'Eventos del grupo',
          parameters: [
            groupId,
            ...pagination,
            ...['startDate', 'endDate', 'updatedSince', 'type'].map((name) => ({
              name,
              in: 'query',
              schema: { type: 'string' },
            })),
          ],
          responses: { ...ok, ...errors },
        },
        post: {
          summary: 'Crear evento o serie (scope write; admite Idempotency-Key y ?dryRun=true)',
          parameters: [
            groupId,
            { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } },
            { name: 'dryRun', in: 'query', schema: { type: 'boolean' } },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/EventInput' } },
            },
          },
          responses: { 201: { description: 'Creado' }, ...errors },
        },
      },
      '/groups/{id}/events/{eventId}': {
        get: {
          summary: 'Detalle de evento',
          parameters: [
            groupId,
            { name: 'eventId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: { ...ok, 404: { description: 'No encontrado' } },
        },
      },
      '/groups/{id}/members': {
        get: {
          summary: 'Miembros',
          parameters: [
            groupId,
            ...pagination,
            { name: 'updatedSince', in: 'query', schema: { type: 'string' } },
          ],
          responses: ok,
        },
      },
      '/groups/{id}/repertoire': {
        get: { summary: 'Repertorio', parameters: [groupId, ...pagination], responses: ok },
      },
      '/groups/{id}/payments': {
        get: {
          summary: 'Pagos (propios o todos con permiso Payments)',
          parameters: [
            groupId,
            ...pagination,
            { name: 'status', in: 'query', schema: { type: 'string' } },
          ],
          responses: ok,
        },
      },
      '/groups/{id}/attendance': {
        get: {
          summary: 'Estadísticas de asistencia (un miembro raso solo ve las suyas)',
          parameters: [
            groupId,
            ...['from', 'to', 'type', 'memberId'].map((name) => ({
              name,
              in: 'query',
              schema: { type: 'string' },
            })),
          ],
          responses: { ...ok, ...errors },
        },
      },
      '/groups/{id}/inventory': {
        get: { summary: 'Inventario', parameters: [groupId], responses: { ...ok, ...errors } },
      },
      '/groups/{id}/communications': {
        get: {
          summary: 'Comunicados y encuestas',
          parameters: [groupId],
          responses: { ...ok, ...errors },
        },
      },
      '/groups/{id}/offers': {
        get: {
          summary: 'Vacantes del grupo',
          parameters: [groupId],
          responses: { ...ok, ...errors },
        },
      },
    },
  }
}
