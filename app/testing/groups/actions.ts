'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createClient } from '@/lib/supabase/server'

function clean(value: FormDataEntryValue | null) {
  return String(value ?? '').trim()
}

export async function createPlayGroupAction(formData: FormData) {
  const { user } = await requireAdmin()
  const supabase = await createClient()

  const name = clean(formData.get('name'))
  const groupType = clean(formData.get('group_type')) || 'casual'
  const defaultSize = Number(clean(formData.get('default_size')) || '4')

  if (!name) throw new Error('Group name is required.')
  if (!Number.isFinite(defaultSize) || defaultSize < 1 || defaultSize > 4) {
    throw new Error('Group size must be between 1 and 4.')
  }

  const { error } = await supabase.from('play_groups').insert({
    owner_user_id: user.id,
    name,
    group_type: groupType,
    default_size: defaultSize,
  })

  if (error) throw new Error(error.message)
  revalidatePath('/testing/groups')
}

export async function addGuestToGroupAction(formData: FormData) {
  const { user } = await requireAdmin()
  const supabase = await createClient()

  const groupId = clean(formData.get('group_id'))
  const firstName = clean(formData.get('first_name'))
  const lastName = clean(formData.get('last_name'))
  const seatOrder = Number(clean(formData.get('seat_order')) || '1')
  const isScorekeeper = clean(formData.get('is_scorekeeper')) === 'on'

  if (!groupId) throw new Error('Group is required.')
  if (!firstName || !lastName) throw new Error('Guest first and last name are required.')
  if (!Number.isFinite(seatOrder) || seatOrder < 1 || seatOrder > 4) {
    throw new Error('Seat order must be between 1 and 4.')
  }

  const { data: existingGuest, error: guestLookupError } = await supabase
    .from('user_guest_profiles')
    .select('id')
    .eq('owner_user_id', user.id)
    .ilike('first_name', firstName)
    .ilike('last_name', lastName)
    .maybeSingle()

  if (guestLookupError) throw new Error(guestLookupError.message)

  let guestProfileId = existingGuest?.id ?? null

  if (!guestProfileId) {
    const { data: createdGuest, error: createGuestError } = await supabase
      .from('user_guest_profiles')
      .insert({
        owner_user_id: user.id,
        first_name: firstName,
        last_name: lastName,
      })
      .select('id')
      .single()

    if (createGuestError) throw new Error(createGuestError.message)
    guestProfileId = createdGuest.id
  }

  const { error } = await supabase.from('play_group_members').insert({
    group_id: groupId,
    guest_profile_id: guestProfileId,
    guest_first_name: firstName,
    guest_last_name: lastName,
    seat_order: seatOrder,
    role: isScorekeeper ? 'scorekeeper' : 'player',
  })

  if (error) throw new Error(error.message)
  revalidatePath('/testing/groups')
}

export async function snapshotRoundFromGroupAction(formData: FormData) {
  const { user } = await requireAdmin()
  const supabase = await createClient()

  const groupId = clean(formData.get('group_id'))
  const courseName = clean(formData.get('course_name')) || 'Weekend Round'

  if (!groupId) throw new Error('Group is required.')

  const { data: group, error: groupError } = await supabase
    .from('play_groups')
    .select(`
      id,
      tournament_id,
      group_type,
      play_group_members (
        id,
        user_id,
        guest_profile_id,
        guest_first_name,
        guest_last_name,
        seat_order,
        role,
        is_active
      )
    `)
    .eq('id', groupId)
    .eq('owner_user_id', user.id)
    .single()

  if (groupError || !group) throw new Error(groupError?.message || 'Group not found.')

  const members = (group.play_group_members ?? [])
    .filter((m: any) => m.is_active)
    .sort((a: any, b: any) => a.seat_order - b.seat_order)

  if (members.length === 0) throw new Error('Group has no active members.')

  const roundMode =
    group.tournament_id && group.group_type === 'tournament' ? 'tournament' : 'solo'

  const scoringMember = members.find((m: any) => m.role === 'scorekeeper' && m.user_id) ?? members.find((m: any) => m.user_id)

  const { data: round, error: roundError } = await supabase
    .from('rounds')
    .insert({
      tournament_id: group.tournament_id,
      group_id: group.id,
      course_name: courseName,
      round_date: new Date().toISOString().slice(0, 10),
      created_by_user_id: user.id,
      scoring_user_id: scoringMember?.user_id ?? user.id,
      round_mode: roundMode,
      player_count: members.length,
      status: 'draft',
    })
    .select('id')
    .single()

  if (roundError) throw new Error(roundError.message)

  const participantRows = members.map((member: any) => ({
    round_id: round.id,
    user_id: member.user_id,
    guest_profile_id: member.guest_profile_id,
    guest_first_name: member.guest_first_name,
    guest_last_name: member.guest_last_name,
    participant_order: member.seat_order,
    is_scorer: member.role === 'scorekeeper',
  }))

  const { error: participantsError } = await supabase
    .from('round_participants')
    .insert(participantRows)

  if (participantsError) throw new Error(participantsError.message)

  const playerRows = members
    .filter((member: any) => member.user_id)
    .map((member: any) => ({
      round_id: round.id,
      user_id: member.user_id,
      player_order: member.seat_order,
      is_scorer: member.role === 'scorekeeper',
    }))

  if (playerRows.length > 0) {
    const { error: playersError } = await supabase.from('round_players').insert(playerRows)
    if (playersError) throw new Error(playersError.message)
  }

  const guestProfileIds = members
    .map((m: any) => m.guest_profile_id)
    .filter(Boolean)

  if (guestProfileIds.length > 0) {
    const uniqueGuestIds = Array.from(new Set(guestProfileIds))
    const { data: guestProfiles } = await supabase
      .from('user_guest_profiles')
      .select('id, times_used')
      .in('id', uniqueGuestIds)

    for (const profile of guestProfiles ?? []) {
      await supabase
        .from('user_guest_profiles')
        .update({
          times_used: Number(profile.times_used ?? 0) + 1,
          last_used_at: new Date().toISOString(),
        })
        .eq('id', profile.id)
    }
  }

  revalidatePath('/testing/groups')
  revalidatePath('/testing/guest-claims')
}
