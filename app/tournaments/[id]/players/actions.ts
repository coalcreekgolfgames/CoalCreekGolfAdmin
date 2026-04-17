'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const TEMP_PLAYER_PASSWORD = 'TempGolf123!'

function clean(value: FormDataEntryValue | null) {
  return String(value ?? '').trim()
}

function getReturnView(formData: FormData, fallback = 'players') {
  return clean(formData.get('return_view')) || fallback
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong while saving.'
}

function redirectToTournamentResult(
  tournamentId: string,
  view: string,
  kind: 'notice' | 'error',
  message: string,
) {
  const search = new URLSearchParams({ view, [kind]: message })
  redirect(`/tournaments/${tournamentId}?${search.toString()}`)
}

function parseSelectedUserIds(formData: FormData) {
  return Array.from(
    new Set(
      formData
        .getAll('selected_user_ids')
        .map((value) => String(value).trim())
        .filter(Boolean),
    ),
  )
}

async function requireAdminUser() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, is_admin')
    .eq('id', user.id)
    .single()

  if (!profile?.is_admin) redirect('/login?reason=not-admin')

  return { supabase, user }
}

async function verifyTournamentOwnership(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tournamentId: string,
  ownerUserId: string
) {
  const { data } = await supabase
    .from('tournaments')
    .select('id')
    .eq('id', tournamentId)
    .eq('owner_user_id', ownerUserId)
    .single()

  if (!data) {
    throw new Error('Tournament not found or not owned by this admin.')
  }
}

async function addOrReactivateTournamentPlayer(
  supabase: {
    from: (table: string) => any
  },
  tournamentId: string,
  userId: string,
) {
  const { data: existing } = await supabase
    .from('tournament_players')
    .select('id, is_active')
    .eq('tournament_id', tournamentId)
    .eq('user_id', userId)
    .maybeSingle()

  if (existing) {
    const { error } = await supabase
      .from('tournament_players')
      .update({ is_active: true })
      .eq('id', existing.id)

    if (error) throw error
    return
  }

  const { error } = await supabase.from('tournament_players').insert({
    tournament_id: tournamentId,
    user_id: userId,
    joined_at: new Date().toISOString(),
    is_active: true,
  })

  if (error) throw error
}

export async function addPlayerToTournamentAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData)

  try {
  const { supabase, user } = await requireAdminUser()
  const userId = clean(formData.get('user_id'))

  if (!tournamentId || !userId) {
    throw new Error('Tournament and player are required.')
  }

  await verifyTournamentOwnership(supabase, tournamentId, user.id)
  const adminSupabase = createAdminClient()
  await addOrReactivateTournamentPlayer(adminSupabase, tournamentId, userId)

  revalidatePath('/tournaments')
  revalidatePath(`/tournaments/${tournamentId}/players`)
  revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Player added to tournament.')
}

export async function removePlayerFromTournamentAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData)

  try {
  const { supabase, user } = await requireAdminUser()
  const userId = clean(formData.get('user_id'))

  if (!tournamentId || !userId) {
    throw new Error('Tournament and player are required.')
  }

  await verifyTournamentOwnership(supabase, tournamentId, user.id)
  const adminSupabase = createAdminClient()
  const { error } = await adminSupabase
    .from('tournament_players')
    .update({ is_active: false })
    .eq('tournament_id', tournamentId)
    .eq('user_id', userId)

  if (error) throw error

  revalidatePath('/tournaments')
  revalidatePath(`/tournaments/${tournamentId}/players`)
  revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Player removed from tournament.')
}

export async function createManualPlayerToTournamentAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData)

  try {
  const { supabase, user } = await requireAdminUser()
  const firstName = clean(formData.get('first_name'))
  const lastName = clean(formData.get('last_name'))
  const email = clean(formData.get('email')).toLowerCase()

  if (!tournamentId || !firstName || !lastName || !email) {
    throw new Error('Tournament, first name, last name, and email are required.')
  }

  await verifyTournamentOwnership(supabase, tournamentId, user.id)

  const adminSupabase = createAdminClient()
  const { data: existingProfile, error: profileError } = await adminSupabase
    .from('profiles')
    .select('id, email')
    .ilike('email', email)
    .maybeSingle()

  if (profileError) throw profileError

  let userId = existingProfile?.id ?? null

  if (!userId) {
    const { data: createdUser, error: createError } = await adminSupabase.auth.admin.createUser({
      email,
      password: TEMP_PLAYER_PASSWORD,
      email_confirm: true,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
      },
    })

    if (createError) throw new Error(createError.message)
    userId = createdUser.user?.id ?? null
  }

  if (!userId) {
    throw new Error('Failed to create or locate the player account.')
  }

  await addOrReactivateTournamentPlayer(adminSupabase, tournamentId, userId)

  revalidatePath('/tournaments')
  revalidatePath(`/tournaments/${tournamentId}/players`)
  revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Manual player created and added.')
}

export async function bulkUpdateTournamentPlayersAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData)

  try {
    const { supabase, user } = await requireAdminUser()
    const operation = clean(formData.get('operation'))
    const userIds = parseSelectedUserIds(formData)

    if (!tournamentId || userIds.length === 0) {
      throw new Error('Tournament and selected players are required.')
    }

    if (!['remove', 'reactivate'].includes(operation)) {
      throw new Error('Bulk player operation is invalid.')
    }

    await verifyTournamentOwnership(supabase, tournamentId, user.id)

    const adminSupabase = createAdminClient()
    const { error } = await adminSupabase
      .from('tournament_players')
      .update({ is_active: operation === 'reactivate' })
      .eq('tournament_id', tournamentId)
      .in('user_id', userIds)

    if (error) throw error

    revalidatePath('/tournaments')
    revalidatePath(`/tournaments/${tournamentId}/players`)
    revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(
    tournamentId,
    view,
    'notice',
    clean(formData.get('operation')) === 'reactivate' ? 'Selected players reactivated.' : 'Selected players removed.',
  )
}

export async function updateTournamentPlayerProfileAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData)

  try {
    const { supabase, user } = await requireAdminUser()
    const userId = clean(formData.get('user_id'))
    const firstName = clean(formData.get('first_name'))
    const lastName = clean(formData.get('last_name'))
    const email = clean(formData.get('email')).toLowerCase()
    const flight = clean(formData.get('flight')) || null
    const handicapRaw = clean(formData.get('handicap'))
    const memberStatus = clean(formData.get('member_status')) || null
    const phoneNumber = clean(formData.get('phone_number')) || null
    const notes = clean(formData.get('notes')) || null
    const tournamentIsActive = clean(formData.get('tournament_is_active'))

    if (!tournamentId || !userId || !firstName || !lastName || !email) {
      throw new Error('Tournament, player, first name, last name, and email are required.')
    }

    if (memberStatus && !['member', 'guest', 'sub', 'league'].includes(memberStatus)) {
      throw new Error('Member status is invalid.')
    }

    let handicap: number | null = null
    if (handicapRaw) {
      const parsedHandicap = Number(handicapRaw)
      if (Number.isNaN(parsedHandicap) || parsedHandicap < -10 || parsedHandicap > 54) {
        throw new Error('Handicap must be between -10.0 and 54.0.')
      }
      handicap = parsedHandicap
    }

    await verifyTournamentOwnership(supabase, tournamentId, user.id)

    const adminSupabase = createAdminClient()

    const { error: authError } = await adminSupabase.auth.admin.updateUserById(userId, {
      email,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
      },
    })

    if (authError) throw new Error(authError.message)

    const { data: existingProfile, error: profileLookupError } = await adminSupabase
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .maybeSingle()

    if (profileLookupError) throw profileLookupError

    if (existingProfile) {
      const { error: updateError } = await adminSupabase
        .from('profiles')
        .update({
          first_name: firstName,
          last_name: lastName,
          email,
          flight,
          handicap,
          member_status: memberStatus,
          phone_number: phoneNumber,
          notes,
        })
        .eq('id', userId)

      if (updateError) throw updateError
    } else {
      const { error: insertError } = await adminSupabase
        .from('profiles')
        .insert({
          id: userId,
          first_name: firstName,
          last_name: lastName,
          email,
          flight,
          handicap,
          member_status: memberStatus,
          phone_number: phoneNumber,
          notes,
        })

      if (insertError) throw insertError
    }

    if (tournamentIsActive) {
      const { error: rosterUpdateError } = await adminSupabase
        .from('tournament_players')
        .update({ is_active: tournamentIsActive === 'active' })
        .eq('tournament_id', tournamentId)
        .eq('user_id', userId)

      if (rosterUpdateError) throw rosterUpdateError
    }

    revalidatePath('/tournaments')
    revalidatePath(`/tournaments/${tournamentId}/players`)
    revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Player details updated.')
}
