export const TOURNAMENT_FORMAT_OPTIONS = [
  {
    value: 'individual_stroke_play',
    label: 'Individual Stroke Play',
    description: 'Standard player-based event.',
  },
  {
    value: 'scramble',
    label: 'Scramble',
    description: 'Team creation and assigned starting holes.',
  },
  {
    value: 'ironman_team_scramble',
    label: 'Ironman Team Scramble',
    description: 'Teams, pairings, and manual matchup edits.',
  },
  {
    value: 'singles_match_play',
    label: 'Singles Match Play',
    description: 'Head-to-head net match play using handicaps.',
  },
  {
    value: 'match_play_bracket',
    label: 'Match Play Bracket',
    description: 'Seeded bracket using handicapped match play.',
  },
] as const

export type AdminTournamentFormatType = (typeof TOURNAMENT_FORMAT_OPTIONS)[number]['value']

export function formatTournamentFormat(value: string | null | undefined) {
  return TOURNAMENT_FORMAT_OPTIONS.find((option) => option.value === value)?.label
    ?? value
    ?? 'Tournament'
}

export function isTeamTournamentFormat(value: string | null | undefined) {
  return value === 'scramble' || value === 'ironman_team_scramble'
}

export function isMatchPlayTournamentFormat(value: string | null | undefined) {
  return value === 'singles_match_play' || value === 'match_play_bracket'
}
