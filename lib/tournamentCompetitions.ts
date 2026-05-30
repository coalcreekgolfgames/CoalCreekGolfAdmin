import type { TournamentCompetition } from '@/lib/queries/admin'

export const COMPETITION_SCORING_FORMAT_OPTIONS = [
  { value: 'stroke_play', label: 'Stroke Play' },
  { value: 'stableford', label: 'Stableford' },
  { value: 'match_play', label: 'Match Play' },
  { value: 'skins', label: 'Skins' },
  { value: 'user_scored', label: 'User-Scored' },
] as const

export const COMPETITION_SCOPE_OPTIONS = [
  { value: 'player_field', label: 'Player vs Field' },
  { value: 'player_flight', label: 'Player vs Flight' },
  { value: 'pair_field', label: 'Pair Teams vs Field' },
  { value: 'pair_flight', label: 'Pair Teams vs Flight' },
  { value: 'foursome_field', label: 'Foursome Teams vs Field' },
  { value: 'foursome_flight', label: 'Foursome Teams vs Flight' },
  { value: 'match_player_player', label: 'Player vs Player Match' },
  { value: 'match_pair_pair', label: 'Pair vs Pair Match' },
] as const

export const COMPETITION_HANDICAP_MODE_OPTIONS = [
  { value: 'gross', label: 'Gross' },
  { value: 'net', label: 'Net' },
  { value: 'net_off_lowest', label: 'Net off Lowest Handicap' },
  { value: 'handicap_difference', label: 'Match Play Handicap Difference' },
] as const

export const COMPETITION_HOLES_MODE_OPTIONS = [
  { value: 'all_18', label: 'All 18 Holes' },
  { value: 'front_9', label: 'Front 9' },
  { value: 'back_9', label: 'Back 9' },
  { value: 'custom_range', label: 'Custom Range' },
] as const

export const COMPETITION_TIEBREAKER_MODE_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'golf_canada_countback', label: 'Golf Canada Countback' },
  { value: 'last_to_first', label: 'Last-to-First Holes' },
  { value: 'stroke_index_desc', label: 'Stroke Index Tiebreaker' },
  { value: 'tee_time', label: 'Tee Time Tiebreaker' },
] as const

export const COMPETITION_POINTS_MODE_OPTIONS = [
  { value: 'none', label: 'None' },
] as const

export const COMPETITION_PURSE_MODE_OPTIONS = [
  { value: 'none', label: 'None' },
] as const

export type CompetitionScoringFormat = typeof COMPETITION_SCORING_FORMAT_OPTIONS[number]['value']
export type CompetitionScope = typeof COMPETITION_SCOPE_OPTIONS[number]['value']
export type CompetitionHandicapMode = typeof COMPETITION_HANDICAP_MODE_OPTIONS[number]['value']
export type CompetitionHolesMode = typeof COMPETITION_HOLES_MODE_OPTIONS[number]['value']
export type CompetitionTiebreakerMode = typeof COMPETITION_TIEBREAKER_MODE_OPTIONS[number]['value']
export type CompetitionPointsMode = typeof COMPETITION_POINTS_MODE_OPTIONS[number]['value']
export type CompetitionPurseMode = typeof COMPETITION_PURSE_MODE_OPTIONS[number]['value']

function optionLabel<T extends readonly { value: string; label: string }[]>(options: T, value: string | null | undefined) {
  return options.find((option) => option.value === value)?.label ?? value ?? 'Unknown'
}

export function isCompetitionScoringFormat(value: string): value is CompetitionScoringFormat {
  return COMPETITION_SCORING_FORMAT_OPTIONS.some((option) => option.value === value)
}

export function isCompetitionScope(value: string): value is CompetitionScope {
  return COMPETITION_SCOPE_OPTIONS.some((option) => option.value === value)
}

export function isCompetitionHandicapMode(value: string): value is CompetitionHandicapMode {
  return COMPETITION_HANDICAP_MODE_OPTIONS.some((option) => option.value === value)
}

export function isCompetitionHolesMode(value: string): value is CompetitionHolesMode {
  return COMPETITION_HOLES_MODE_OPTIONS.some((option) => option.value === value)
}

export function isCompetitionTiebreakerMode(value: string): value is CompetitionTiebreakerMode {
  return COMPETITION_TIEBREAKER_MODE_OPTIONS.some((option) => option.value === value)
}

export function isCompetitionPointsMode(value: string): value is CompetitionPointsMode {
  return COMPETITION_POINTS_MODE_OPTIONS.some((option) => option.value === value)
}

export function isCompetitionPurseMode(value: string): value is CompetitionPurseMode {
  return COMPETITION_PURSE_MODE_OPTIONS.some((option) => option.value === value)
}

export function formatCompetitionScoringFormat(value: string | null | undefined) {
  return optionLabel(COMPETITION_SCORING_FORMAT_OPTIONS, value)
}

export function formatCompetitionScope(value: string | null | undefined) {
  return optionLabel(COMPETITION_SCOPE_OPTIONS, value)
}

export function formatCompetitionHandicapMode(value: string | null | undefined) {
  return optionLabel(COMPETITION_HANDICAP_MODE_OPTIONS, value)
}

export function formatCompetitionHolesMode(value: string | null | undefined) {
  return optionLabel(COMPETITION_HOLES_MODE_OPTIONS, value)
}

export function formatCompetitionTiebreakerMode(value: string | null | undefined) {
  return optionLabel(COMPETITION_TIEBREAKER_MODE_OPTIONS, value)
}

export function formatCompetitionHolesLabel(competition: Pick<TournamentCompetition, 'holes_mode' | 'hole_start' | 'hole_end'>) {
  if (competition.holes_mode === 'custom_range') {
    if (competition.hole_start && competition.hole_end) {
      return `Custom Holes ${competition.hole_start}-${competition.hole_end}`
    }
    return 'Custom Holes'
  }

  return formatCompetitionHolesMode(competition.holes_mode)
}

export function buildCompetitionSummary(competition: Pick<TournamentCompetition, 'scoring_format' | 'handicap_mode' | 'holes_mode' | 'hole_start' | 'hole_end'>) {
  return [
    formatCompetitionScoringFormat(competition.scoring_format),
    formatCompetitionHandicapMode(competition.handicap_mode),
    formatCompetitionHolesLabel(competition),
  ].filter(Boolean).join(' · ')
}

export function buildCompetitionDetailChips(
  competition: Pick<
    TournamentCompetition,
    'competition_scope' | 'balls_to_count' | 'team_size' | 'holes_mode' | 'hole_start' | 'hole_end' | 'tiebreaker_mode' | 'leaderboard_limit'
  >,
) {
  const chips: string[] = []

  if (competition.competition_scope && competition.competition_scope !== 'player_field') {
    chips.push(formatCompetitionScope(competition.competition_scope))
  }

  if (competition.team_size) {
    chips.push(`${competition.team_size}-Player Teams`)
  }

  if (competition.balls_to_count) {
    chips.push(`Best ${competition.balls_to_count} Balls`)
  }

  if (competition.holes_mode === 'custom_range') {
    chips.push(formatCompetitionHolesLabel(competition))
  }

  if (competition.tiebreaker_mode && competition.tiebreaker_mode !== 'none') {
    chips.push(formatCompetitionTiebreakerMode(competition.tiebreaker_mode))
  }

  if (competition.leaderboard_limit) {
    chips.push(`Top ${competition.leaderboard_limit} shown`)
  }

  return chips
}

export function slugifyCompetitionKey(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

  return slug || 'competition'
}
