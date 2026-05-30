import { createClient } from '@/lib/supabase/server'

export type RegularRoundPlayerSearchResult = {
  source_type: 'profile' | 'guest_profile' | 'round_participant' | 'round_participant_guest' | 'tournament_player'
  source_priority: number
  user_id: string | null
  guest_profile_id: string | null
  display_name: string
  first_name: string
  last_name: string
  is_guest: boolean
}

export type RecurringRoundGroupRow = {
  id: string
  owner_user_id: string
  name: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export type RecurringRoundGroupMemberRow = {
  id: string
  recurring_group_id: string
  seat_order: number
  user_id: string | null
  guest_profile_id: string | null
  display_name: string | null
  created_at: string
}

export async function getOwnedPlayGroups(ownerUserId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('play_groups')
    .select(`
      id,
      owner_user_id,
      tournament_id,
      name,
      group_type,
      default_size,
      is_active,
      created_at,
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
    .eq('owner_user_id', ownerUserId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function getOwnedRecurringRoundGroups(ownerUserId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('recurring_round_groups')
    .select(`
      id,
      owner_user_id,
      name,
      is_active,
      created_at,
      updated_at
    `)
    .eq('owner_user_id', ownerUserId)
    .eq('is_active', true)
    .order('updated_at', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as RecurringRoundGroupRow[]
}

export async function getOwnedRecurringRoundGroupMembers(ownerUserId: string, recurringGroupId: string) {
  const supabase = await createClient()

  const { data: group, error: groupError } = await supabase
    .from('recurring_round_groups')
    .select('id')
    .eq('id', recurringGroupId)
    .eq('owner_user_id', ownerUserId)
    .eq('is_active', true)
    .maybeSingle()

  if (groupError) throw groupError
  if (!group) throw new Error('Recurring round group not found.')

  const { data, error } = await supabase
    .from('recurring_round_group_members')
    .select(`
      id,
      recurring_group_id,
      seat_order,
      user_id,
      guest_profile_id,
      display_name,
      created_at
    `)
    .eq('recurring_group_id', recurringGroupId)
    .order('seat_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) throw error
  return (data ?? []) as RecurringRoundGroupMemberRow[]
}

export async function getOwnedGuestProfiles(ownerUserId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_user_guest_profiles_usage')
    .select(`
      id,
      owner_user_id,
      first_name,
      last_name,
      display_name,
      claimed_by_user_id,
      claimed_at,
      is_active,
      rounds_count,
      last_round_date
    `)
    .eq('owner_user_id', ownerUserId)
    .order('last_round_date', { ascending: false, nullsFirst: false })

  if (error) throw error
  return data ?? []
}

export async function findGuestClaimCandidates(firstName: string, lastName: string) {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('get_guest_claim_candidates', {
    p_first_name: firstName,
    p_last_name: lastName,
  })

  if (error) throw error
  return data ?? []
}

export async function searchRegularRoundPlayers(
  ownerUserId: string,
  search: string,
  limit = 25,
): Promise<RegularRoundPlayerSearchResult[]> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('search_regular_round_players', {
    p_owner_user_id: ownerUserId,
    p_search: search,
    p_limit: limit,
  })

  if (error) throw error
  return (data ?? []) as RegularRoundPlayerSearchResult[]
}
