'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getFriendlyAdminErrorMessage } from '@/lib/admin/errors'
import {
  type TournamentAddOnType,
  formatTournamentAddOnLabel,
  isPaidTournamentAddOnType,
  isTournamentAddOnType,
} from '@/lib/tournaments/add-ons'

function clean(value: FormDataEntryValue | null) {
  return String(value ?? '').trim()
}

function getReturnView(formData: FormData, fallback = 'players') {
  return clean(formData.get('return_view')) || fallback
}

function getErrorMessage(error: unknown) {
  return getFriendlyAdminErrorMessage(error, 'Something went wrong while saving.')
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

async function loadActiveTournamentPlayerRow(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  userId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_players')
    .select('id, tournament_id, user_id, is_active')
    .eq('tournament_id', tournamentId)
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new Error('Only active tournament players can be managed in paid event add-ons.')
  }

  return data
}

async function loadBirdiePotAddOn(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_add_ons')
    .select('id, enabled')
    .eq('tournament_id', tournamentId)
    .eq('add_on_type', 'birdie_pot')
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new Error('Birdie Pot has not been configured for this tournament yet.')
  }
  if (!data.enabled) {
    throw new Error('Birdie Pot is currently disabled for this tournament.')
  }

  return data
}

function normalizeTournamentAddOnType(value: string): TournamentAddOnType {
  if (!isTournamentAddOnType(value)) {
    throw new Error('Event add-on type is invalid.')
  }
  return value
}

async function loadPaidEventAddOn(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  addOnType: TournamentAddOnType,
) {
  if (!isPaidTournamentAddOnType(addOnType)) {
    throw new Error(`${formatTournamentAddOnLabel(addOnType)} does not use paid player entries.`)
  }

  const { data, error } = await adminSupabase
    .from('tournament_add_ons')
    .select('id, enabled')
    .eq('tournament_id', tournamentId)
    .eq('add_on_type', addOnType)
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new Error(`${formatTournamentAddOnLabel(addOnType)} has not been configured for this tournament yet.`)
  }
  if (!data.enabled) {
    throw new Error(`${formatTournamentAddOnLabel(addOnType)} is currently disabled for this tournament.`)
  }

  return data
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
    if (existing.is_active) {
      throw new Error('That player is already in this tournament.')
    }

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

function normalizeGuestPlayerName(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

async function addOrReactivateManualTournamentPlayer(
  supabase: {
    from: (table: string) => any
  },
  tournamentId: string,
  params: {
    displayName: string
    email?: string | null
    handicap?: number | null
    linkedUserId?: string | null
  },
) {
  const guestName = normalizeGuestPlayerName(params.displayName)
  const email = clean(params.email ?? null).toLowerCase() || null
  const linkedUserId = clean(params.linkedUserId ?? null) || null
  const handicap = typeof params.handicap === 'number' && Number.isFinite(params.handicap) ? params.handicap : null

  if (!guestName) {
    throw new Error('Player name is required.')
  }

  const { data: existingRows, error: existingError } = await supabase
    .from('tournament_players')
    .select('id, user_id, is_active, display_name, guest_name, email')
    .eq('tournament_id', tournamentId)

  if (existingError) throw existingError

  const existing = (existingRows ?? []).find((row: any) => {
    const existingName = normalizeGuestPlayerName(String(row.display_name ?? row.guest_name ?? ''))
    const existingEmail = clean(row.email).toLowerCase()
    if (linkedUserId && clean(row.user_id) === linkedUserId) return true
    if (email && existingEmail && existingEmail === email) return true
    return !clean(row.user_id) && existingName.toLowerCase() === guestName.toLowerCase()
  })

  if (existing) {
    const { error } = await supabase
      .from('tournament_players')
      .update({
        is_active: true,
        display_name: guestName,
        guest_name: guestName,
        email,
        handicap,
        user_id: linkedUserId ?? (clean(existing.user_id) || null),
      })
      .eq('id', existing.id)

    if (error) throw error
    return
  }

  const { error } = await supabase.from('tournament_players').insert({
    tournament_id: tournamentId,
    user_id: linkedUserId,
    display_name: guestName,
    guest_name: guestName,
    email,
    handicap,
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

  if (!tournamentId) {
    throw new Error('Tournament is required.')
  }
  if (!userId) {
    throw new Error('Please choose a player first.')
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
  const handicapRaw = clean(formData.get('handicap'))
  const displayName = `${firstName} ${lastName}`.trim()

  if (!tournamentId || !displayName) {
    throw new Error('Tournament and player name are required.')
  }

  await verifyTournamentOwnership(supabase, tournamentId, user.id)

  const adminSupabase = createAdminClient()
  let handicap: number | null = null
  if (handicapRaw) {
    const parsedHandicap = Number(handicapRaw)
    if (Number.isNaN(parsedHandicap) || parsedHandicap < -10 || parsedHandicap > 54) {
      throw new Error('Handicap must be between -10.0 and 54.0.')
    }
    handicap = parsedHandicap
  }

  if (!email) {
    await addOrReactivateManualTournamentPlayer(adminSupabase, tournamentId, {
      displayName,
      email: null,
      handicap,
      linkedUserId: null,
    })

    revalidatePath('/tournaments')
    revalidatePath(`/tournaments/${tournamentId}/players`)
    revalidatePath(`/tournaments/${tournamentId}`)
    redirectToTournamentResult(tournamentId, view, 'notice', 'Guest player created and added.')
  }

  const { data: existingProfile, error: profileError } = await adminSupabase
    .from('profiles')
    .select('id, email')
    .ilike('email', email)
    .maybeSingle()

  if (profileError) throw profileError

  const matchedUserId = existingProfile?.id ?? null
  await addOrReactivateManualTournamentPlayer(adminSupabase, tournamentId, {
    displayName,
    email,
    handicap,
    linkedUserId: matchedUserId,
  })

  console.info('[guest-player-link-debug]', {
    tournamentPlayerId: null,
    guestEmail: email,
    targetUserId: matchedUserId,
    matchedProfileId: matchedUserId,
    beforeUserId: null,
    afterUserId: matchedUserId,
    success: true,
    error: null,
  })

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
    'Manual player created and added.',
  )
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
    const tournamentPlayerId = clean(formData.get('tournament_player_id'))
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

    if (!tournamentId || (!userId && !tournamentPlayerId) || !firstName || !lastName) {
      throw new Error('Tournament, player, first name, and last name are required.')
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
    const { data: tournamentPlayerRow, error: tournamentPlayerLookupError } = await adminSupabase
      .from('tournament_players')
      .select('id, tournament_id, user_id, display_name, guest_name, is_active')
      .eq('id', tournamentPlayerId)
      .eq('tournament_id', tournamentId)
      .maybeSingle()

    if (tournamentPlayerLookupError) throw tournamentPlayerLookupError
    if (!tournamentPlayerRow) {
      throw new Error('Tournament player not found.')
    }

    const dbUserId = clean(tournamentPlayerRow.user_id)
    const isGuestManual = !dbUserId

    console.info('[player-detail-save-debug]', {
      tournamentId,
      tournamentPlayerId,
      formUserId: userId || null,
      dbUserId: dbUserId || null,
      isGuestManual,
      firstName,
      lastName,
      emailProvided: !!email,
      handicap,
      branch: isGuestManual ? 'guest_manual' : 'registered',
      success: null,
      error: null,
    })

    if (isGuestManual) {
      const guestDisplayName = `${firstName} ${lastName}`.trim()
      let linkedUserId: string | null = null

      if (email) {
        const { data: matchedProfile, error: matchedProfileError } = await adminSupabase
          .from('profiles')
          .select('id, email')
          .ilike('email', email)
          .maybeSingle()

        if (matchedProfileError) throw matchedProfileError
        linkedUserId = matchedProfile?.id ?? null

        if (linkedUserId) {
          const { data: conflictingRosterRow, error: conflictingRosterError } = await adminSupabase
            .from('tournament_players')
            .select('id, user_id')
            .eq('tournament_id', tournamentId)
            .eq('user_id', linkedUserId)
            .neq('id', tournamentPlayerId)
            .maybeSingle()

          if (conflictingRosterError) throw conflictingRosterError
          if (conflictingRosterRow) {
            throw new Error('That user is already linked to another tournament player in this tournament.')
          }
        }
      }

      const { error: guestUpdateError } = await adminSupabase
        .from('tournament_players')
        .update({
          display_name: guestDisplayName,
          guest_name: guestDisplayName,
          email: email || null,
          handicap,
          flight,
          member_status: memberStatus,
          phone_number: phoneNumber,
          notes,
          user_id: linkedUserId,
          claimed_at: linkedUserId ? new Date().toISOString() : null,
          claimed_by_user_id: linkedUserId,
          is_active: tournamentIsActive ? tournamentIsActive === 'active' : true,
        })
        .eq('id', tournamentPlayerId)
        .eq('tournament_id', tournamentId)

      if (guestUpdateError) throw guestUpdateError

      if (linkedUserId) {
        console.info('[guest-player-link-debug]', {
          tournamentPlayerId,
          guestEmail: email,
          targetUserId: linkedUserId,
          matchedProfileId: linkedUserId,
          beforeUserId: dbUserId || null,
          afterUserId: linkedUserId,
          success: true,
          error: null,
        })
      }

      console.info('[player-detail-save-debug]', {
        tournamentId,
        tournamentPlayerId,
        formUserId: userId || null,
        dbUserId: linkedUserId ?? dbUserId ?? null,
        isGuestManual: !linkedUserId,
        firstName,
        lastName,
        emailProvided: !!email,
        handicap,
        branch: linkedUserId ? 'guest_linked_to_registered' : 'guest_manual',
        success: true,
        error: null,
      })

      revalidatePath('/tournaments')
      revalidatePath(`/tournaments/${tournamentId}/players`)
      revalidatePath(`/tournaments/${tournamentId}`)
      return redirectToTournamentResult(tournamentId, view, 'notice', 'Player details updated.')
    }

    if (!email) {
      throw new Error('Email is required for registered players.')
    }

    const { error: authError } = await adminSupabase.auth.admin.updateUserById(dbUserId, {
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
      .eq('id', dbUserId)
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
        .eq('id', dbUserId)

      if (updateError) throw updateError
    } else {
      const { error: insertError } = await adminSupabase
        .from('profiles')
        .insert({
          id: dbUserId,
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
        .update({
          is_active: tournamentIsActive === 'active',
          display_name: `${firstName} ${lastName}`.trim(),
          guest_name: `${firstName} ${lastName}`.trim(),
          email,
          handicap,
          flight,
          member_status: memberStatus,
          phone_number: phoneNumber,
          notes,
        })
        .eq('id', tournamentPlayerId)
        .eq('tournament_id', tournamentId)

      if (rosterUpdateError) throw rosterUpdateError
    }

    console.info('[player-detail-save-debug]', {
      tournamentId,
      tournamentPlayerId,
      formUserId: userId || null,
      dbUserId: dbUserId || null,
      isGuestManual: false,
      firstName,
      lastName,
      emailProvided: !!email,
      handicap,
      branch: 'registered',
      success: true,
      error: null,
    })

    revalidatePath('/tournaments')
    revalidatePath(`/tournaments/${tournamentId}/players`)
    revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    console.info('[player-detail-save-debug]', {
      tournamentId,
      tournamentPlayerId: clean(formData.get('tournament_player_id')) || null,
      formUserId: clean(formData.get('user_id')) || null,
      dbUserId: null,
      isGuestManual: null,
      firstName: clean(formData.get('first_name')),
      lastName: clean(formData.get('last_name')),
      emailProvided: !!clean(formData.get('email')),
      handicap: clean(formData.get('handicap')) || null,
      branch: 'error',
      success: false,
      error: getErrorMessage(error),
    })
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Player details updated.')
}

export async function addPlayerToBirdiePotAction(formData: FormData) {
  formData.set('add_on_type', 'birdie_pot')
  return addPlayerToPaidEventAddOnAction(formData)
}

export async function removePlayerFromBirdiePotAction(formData: FormData) {
  formData.set('add_on_type', 'birdie_pot')
  return removePlayerFromPaidEventAddOnAction(formData)
}

export async function addPlayerToPaidEventAddOnAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData)
  let addOnLabel = 'paid event add-on'

  try {
    const { supabase, user } = await requireAdminUser()
    const userId = clean(formData.get('user_id'))
    const addOnType = normalizeTournamentAddOnType(clean(formData.get('add_on_type')))
    addOnLabel = formatTournamentAddOnLabel(addOnType)

    if (!tournamentId || !userId) {
      throw new Error('Tournament and player are required.')
    }

    await verifyTournamentOwnership(supabase, tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const [tournamentPlayer, addOn] = await Promise.all([
      loadActiveTournamentPlayerRow(adminSupabase, tournamentId, userId),
      loadPaidEventAddOn(adminSupabase, tournamentId, addOnType),
    ])

    const { error } = await adminSupabase
      .from('tournament_add_on_entries')
      .upsert({
        tournament_add_on_id: addOn.id,
        tournament_player_id: tournamentPlayer.id,
        user_id: userId,
        is_active: true,
      }, {
        onConflict: 'tournament_add_on_id,tournament_player_id',
      })

    if (error) throw error

    revalidatePath('/tournaments')
    revalidatePath(`/tournaments/${tournamentId}/players`)
    revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', `Player added to ${addOnLabel}.`)
}

export async function removePlayerFromPaidEventAddOnAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData)
  let addOnLabel = 'paid event add-on'

  try {
    const { supabase, user } = await requireAdminUser()
    const userId = clean(formData.get('user_id'))
    const addOnType = normalizeTournamentAddOnType(clean(formData.get('add_on_type')))
    addOnLabel = formatTournamentAddOnLabel(addOnType)

    if (!tournamentId || !userId) {
      throw new Error('Tournament and player are required.')
    }

    await verifyTournamentOwnership(supabase, tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const [tournamentPlayer, addOn] = await Promise.all([
      loadActiveTournamentPlayerRow(adminSupabase, tournamentId, userId),
      loadPaidEventAddOn(adminSupabase, tournamentId, addOnType),
    ])

    const { error } = await adminSupabase
      .from('tournament_add_on_entries')
      .update({ is_active: false })
      .eq('tournament_add_on_id', addOn.id)
      .eq('tournament_player_id', tournamentPlayer.id)

    if (error) throw error

    revalidatePath('/tournaments')
    revalidatePath(`/tournaments/${tournamentId}/players`)
    revalidatePath(`/tournaments/${tournamentId}`)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', `Player removed from ${addOnLabel}.`)
}
