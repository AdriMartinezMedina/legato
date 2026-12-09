import type { z } from 'zod'

type EventInput = z.infer<typeof eventSchema>

/** Crea un evento o una serie. Con dryRun devuelve la vista previa sin escribir. */
export function createEvents(m: Member, b: EventInput, dryRun = false) {
  let memberIds = b.memberIds
  if (b.templateId) {
    if (
      !one(
        'SELECT 1 FROM musician_templates WHERE id = ? AND group_id = ?',
        b.templateId,
        m.group_id,
      )
    ) {
      throw createError({ statusCode: 404, statusMessage: 'Plantilla no encontrada' })
    }
    memberIds = all(
      'SELECT membership_id FROM template_members WHERE template_id = ?',
      b.templateId,
    ).map((r) => r.membership_id)
  }
  if (memberIds) {
    const valid = all(
      `SELECT id FROM memberships WHERE group_id = ? AND left_at IS NULL`,
      m.group_id,
    ).map((r) => r.id)
    memberIds = memberIds.filter((id) => valid.includes(id))
  } else {
    memberIds = all(
      `SELECT id FROM memberships WHERE group_id = ? AND left_at IS NULL AND role != 'guest'`,
      m.group_id,
    ).map((r) => r.id)
  }

  const dates = b.repeat
    ? expandRecurrence(b.startsAt, b.repeat.frequency, b.repeat.until)
    : [b.startsAt]
  if (!dates.length)
    throw createError({ statusCode: 400, statusMessage: 'La fecha final es anterior al inicio' })
  if (dryRun)
    return { preview: { count: dates.length, startsAt: dates, players: memberIds.length } }
  for (const block of ['confirm', 'decline']) {
    if ((b.questions ?? []).filter((q) => q.block === block).length > 20) {
      throw createError({ statusCode: 400, statusMessage: 'Máximo 20 preguntas por bloque' })
    }
  }

  const seriesId = dates.length > 1 ? uid() : null
  const durationMs = b.endsAt
    ? new Date(b.endsAt + 'Z').getTime() - new Date(b.startsAt + 'Z').getTime()
    : null

  const db = useDb()
  const ids: string[] = []
  db.exec('BEGIN')
  try {
    for (const startsAt of dates) {
      const id = uid()
      const endsAt =
        durationMs && durationMs > 0
          ? new Date(new Date(startsAt + 'Z').getTime() + durationMs).toISOString().slice(0, 19)
          : null
      run(
        `INSERT INTO events (id, group_id, series_id, type, title, description, starts_at, ends_at, timezone, locality,
                               online, video_url, max_attendance, created_by, lat, lng, qr_token, template_id)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        m.group_id,
        seriesId,
        b.type,
        b.title,
        b.description ?? null,
        startsAt,
        endsAt,
        b.timezone,
        b.locality ?? null,
        b.online ? 1 : 0,
        b.videoURL ?? null,
        b.maxAttendance ?? null,
        m.id,
        b.location?.lat ?? null,
        b.location?.lng ?? null,
        uid().replace(/-/g, ''),
        b.templateId ?? null,
      )
      for (const mid of memberIds)
        run('INSERT INTO event_players (event_id, membership_id) VALUES (?,?)', id, mid)
      ;(b.questions ?? []).forEach((q, pos) =>
        run(
          'INSERT INTO event_questions (id, event_id, block, position, title, options, allow_notes, multiselect) VALUES (?,?,?,?,?,?,?,?)',
          uid(),
          id,
          q.block,
          pos,
          q.title,
          JSON.stringify(q.options),
          q.allowNotes ? 1 : 0,
          q.multiselect ? 1 : 0,
        ),
      )
      ids.push(id)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  if (!dryRun) {
    notifyMemberships(
      memberIds,
      {
        groupId: m.group_id,
        type: 'event_created',
        title: `${dates.length > 1 ? 'Nueva serie' : 'Nuevo evento'}: ${b.title}`,
        body:
          dates.length > 1
            ? `${dates.length} fechas desde ${dates[0]!.slice(0, 16).replace('T', ' ')}`
            : dates[0]!.slice(0, 16).replace('T', ' '),
        link: `/groups/${m.group_id}/events/${ids[0]}`,
      },
      m.user_id,
    )
  }
  return { ids, seriesId }
}

export function eventDetail(m: Member, eventId: string) {
  const e = one(
    `SELECT id, type, title, description, starts_at AS startsAt, ends_at AS endsAt, timezone, locality, online,
                        video_url AS videoURL, max_attendance AS maxAttendance, series_id AS seriesId,
                        lat, lng, created_at AS createdAt, updated_at AS updatedAt, cancelled_at AS cancelledAt
                 FROM events WHERE id = ? AND group_id = ?`,
    eventId,
    m.group_id,
  )
  if (!e) throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  const players = all(
    `
    SELECT mb.id, mb.display_name AS displayName, mb.main_instrument_id AS mainInstrumentId, p.forecast,
           p.decline_reason AS declineReason, p.decline_note AS declineNote,
           p.attended, p.attended_at AS attendedAt, p.attended_via AS attendedVia, p.remarks
    FROM event_players p JOIN memberships mb ON mb.id = p.membership_id
    WHERE p.event_id = ? ORDER BY mb.main_instrument_id, mb.display_name`,
    eventId,
  )
  const isAdmin = m.role === 'admin'
  const questions = all(
    `SELECT id, block, title, options, allow_notes AS allowNotes, multiselect FROM event_questions
                         WHERE event_id = ? ORDER BY block, position`,
    eventId,
  ).map((q) => ({
    ...q,
    options: JSON.parse(q.options),
    allowNotes: !!q.allowNotes,
    multiselect: !!q.multiselect,
  }))
  const answerRows = questions.length
    ? all(
        `
    SELECT a.question_id AS questionId, a.membership_id AS membershipId, a.answers, a.note
    FROM event_answers a JOIN event_questions q ON q.id = a.question_id WHERE q.event_id = ?`,
        eventId,
      )
    : []
  const answersOf = (mid: string) =>
    answerRows
      .filter((a) => a.membershipId === mid)
      .map((a) => ({ questionId: a.questionId, answers: JSON.parse(a.answers), note: a.note }))
  return {
    ...e,
    online: !!e.online,
    questions,
    players: players.map((p) => ({
      ...p,
      attended: p.attended === null ? null : !!p.attended,
      remarks: isAdmin ? p.remarks : undefined,
      answers: isAdmin || p.id === m.id ? answersOf(p.id) : undefined,
    })),
  }
}
