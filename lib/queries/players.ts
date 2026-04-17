import { createClient } from '@/lib/supabase/server'

export async function getTournamentPlayers(tournamentId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('tournament_players')
    .select(`
      id,
      tournament_id,
      user_id,
      joined_at,
      is_active,
      profiles:profiles!tournament_players_user_id_fkey (
        id,
        first_name,
        last_name,
        email,
        is_active
      )
    `)
    .eq('tournament_id', tournamentId)
    .order('joined_at', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function searchUsersForTournamentAdd(searchTerm: string) {
  const supabase = await createClient()
  const term = searchTerm.trim()

  if (!term) return []

  const { data, error } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, email, is_active')
    .or(`email.ilike.%${term}%,first_name.ilike.%${term}%,last_name.ilike.%${term}%`)
    .order('first_name', { ascending: true })
    .limit(20)

  if (error) throw error
  return data ?? []
}
