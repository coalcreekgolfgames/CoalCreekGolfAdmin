import { createClient } from '@/lib/supabase/server'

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
