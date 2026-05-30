"use client"

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { useSearchParams } from 'next/navigation'
import { AdminButton } from '@/components/AdminButton'
import { AdminCard } from '@/components/AdminCard'
import { ConfirmSubmitButton } from '@/components/ConfirmSubmitButton'
import { FieldHelp } from '@/components/ui/FieldHelp'
import type { TournamentCompetition, TournamentEventAddOn, TournamentMatch } from '@/lib/queries/admin'
import type { StrokeCompetitionResultSection } from '@/lib/tournamentCompetitionResults'
import type {
  CompetitionHandicapMode,
  CompetitionHolesMode,
  CompetitionScoringFormat,
  CompetitionScope,
  CompetitionTiebreakerMode,
} from '@/lib/tournamentCompetitions'
import {
  buildCompetitionDetailChips,
  buildCompetitionSummary,
  COMPETITION_HANDICAP_MODE_OPTIONS,
  COMPETITION_HOLES_MODE_OPTIONS,
  COMPETITION_SCORING_FORMAT_OPTIONS,
  COMPETITION_SCOPE_OPTIONS,
  COMPETITION_TIEBREAKER_MODE_OPTIONS,
} from '@/lib/tournamentCompetitions'
import {
  normalizeTournamentFieldType,
  parThreeHolesForCourse,
  resolveClosestToPinSetup,
  resolveLongestDriveSetup,
  type TournamentAddOnType,
} from '@/lib/tournaments/add-ons'

type CompetitionDraft = {
  competition_key?: string
  name: string
  description: string
  scoring_format: CompetitionScoringFormat
  competition_scope: CompetitionScope
  handicap_mode: CompetitionHandicapMode
  handicap_allowance?: number | null
  team_size?: number | null
  balls_to_count?: number | null
  holes_mode: CompetitionHolesMode
  hole_start?: number | null
  hole_end?: number | null
  tiebreaker_mode: CompetitionTiebreakerMode
  leaderboard_limit?: number | null
  sort_order?: number | null
  is_active: boolean
  config_json?: Record<string, any>
}

type CompetitionPreset = {
  key: string
  title: string
  description: string
  availability: 'ready' | 'setup_only' | 'coming_soon'
  availabilityNote: string
  draft: CompetitionDraft
}

const FIELD_HELP = {
  scoringFormat: 'The scoring engine used for this competition, such as Stroke Play, Stableford, Match Play, Skins, or a user-scored contest.',
  competitionScope: 'Who is competing against who. For example, every player against the field, players by flight, pair teams, foursome teams, or head-to-head matches.',
  handicapMode: 'Controls whether the competition uses gross scores, net scores, net scores against the lowest handicap, or match-play handicap differences.',
  handicapAllowance: 'The percentage of handicap used for this competition. Use 100 for full handicap, 90 for 90 percent, and so on.',
  holes: 'Which holes count for this competition: all 18, front 9, back 9, or a custom range.',
  ballsToCount: 'For team formats, this controls how many player scores count on each hole. For example, Best 2 Balls means the two best scores count.',
  teamSize: 'How many players are on each team for this competition.',
  tiebreaker: 'How ties are broken if players or teams finish with the same score.',
  leaderboardLimit: 'Limits how many places are shown on the leaderboard, such as only the top 10.',
  sortOrder: 'Controls the display order when a tournament has multiple competitions. Lower numbers show first.',
  active: 'Turn this off to keep the competition saved but hidden from scoring and leaderboards.',
  presetChooser: 'Choose the competition type first. The app will fill in the advanced settings for you.',
  customCompetition: 'Use this only when none of the presets match the tournament format.',
} as const

const COMPETITION_PRESETS: CompetitionPreset[] = [
  {
    key: 'stroke_gross',
    title: 'Main Low Gross',
    description: 'Primary gross leaderboard for the full tournament field.',
    availability: 'ready',
    availabilityNote: 'Ready. Results are derived from the existing tournament stroke-play leaderboard.',
    draft: {
      competition_key: 'stroke_gross',
      name: 'Main Low Gross',
      description: 'Primary gross leaderboard for the tournament.',
      scoring_format: 'stroke_play',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'golf_canada_countback',
      sort_order: 10,
      is_active: true,
    },
  },
  {
    key: 'stroke_net',
    title: 'Main Low Net',
    description: 'Net leaderboard using player handicaps across the full field.',
    availability: 'ready',
    availabilityNote: 'Ready. Net results are derived from existing stroke totals when player handicaps are available.',
    draft: {
      competition_key: 'stroke_net',
      name: 'Main Low Net',
      description: 'Primary net leaderboard for the tournament.',
      scoring_format: 'stroke_play',
      competition_scope: 'player_field',
      handicap_mode: 'net',
      handicap_allowance: 100,
      holes_mode: 'all_18',
      tiebreaker_mode: 'golf_canada_countback',
      sort_order: 20,
      is_active: true,
    },
  },
  {
    key: 'stableford_points',
    title: 'Stableford Points',
    description: 'Points-based competition using Stableford scoring.',
    availability: 'setup_only',
    availabilityNote: 'Setup only. Stableford scoring works at the tournament level, not from this competition record.',
    draft: {
      name: 'Stableford Points',
      description: 'Stableford points competition for the tournament field.',
      scoring_format: 'stableford',
      competition_scope: 'player_field',
      handicap_mode: 'net',
      handicap_allowance: 100,
      holes_mode: 'all_18',
      tiebreaker_mode: 'last_to_first',
      sort_order: 30,
      is_active: true,
    },
  },
  {
    key: 'match_play',
    title: 'Singles Match Play',
    description: 'Head-to-head match play using handicaps.',
    availability: 'ready',
    availabilityNote: 'Ready. Create matches here, then score them hole by hole on mobile.',
    draft: {
      competition_key: 'match_play',
      name: 'Singles Match Play',
      description: 'Head-to-head net match play using handicaps.',
      scoring_format: 'match_play',
      competition_scope: 'match_player_player',
      handicap_mode: 'handicap_difference',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 40,
      is_active: true,
    },
  },
  {
    key: 'match_play_bracket',
    title: 'Match Play Bracket',
    description: 'Seeded bracket competition using the shared match-play engine.',
    availability: 'ready',
    availabilityNote: 'Beta. Power-of-two bracket setup and winner advancement are wired. Byes and consolation rounds are not included yet.',
    draft: {
      competition_key: 'match_play_bracket',
      name: 'Match Play Bracket',
      description: 'Seeded bracket using handicapped match play.',
      scoring_format: 'match_play',
      competition_scope: 'match_player_player',
      handicap_mode: 'handicap_difference',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 50,
      is_active: true,
    },
  },
  {
    key: 'skins',
    title: 'Skins',
    description: 'Side-game skins competition across the field.',
    availability: 'coming_soon',
    availabilityNote: 'Coming soon. Tournament skins scoring and results are not wired yet.',
    draft: {
      name: 'Skins',
      description: 'Skins side game for the tournament field.',
      scoring_format: 'skins',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 60,
      is_active: true,
    },
  },
  {
    key: 'longest_drive',
    title: 'Longest Drive',
    description: 'User-scored prize competition for longest drive winners.',
    availability: 'ready',
    availabilityNote: 'Ready. Setup, winner entry, save, refresh, and summary display are wired in Competitions.',
    draft: {
      competition_key: 'longest_drive',
      name: 'Longest Drive',
      description: 'User-scored longest drive contest.',
      scoring_format: 'user_scored',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 70,
      is_active: true,
      config_json: {
        division: 'both',
        longest_drive_holes: { men: null, women: null },
        winners: {},
      },
    },
  },
  {
    key: 'closest_to_pin_prize',
    title: 'Closest to the Pin - Prize',
    description: 'User-scored prize competition for closest-to-the-pin winners.',
    availability: 'ready',
    availabilityNote: 'Ready. Division setup, per-hole winners, save, refresh, and summary display are wired in Competitions.',
    draft: {
      competition_key: 'closest_to_pin_prize',
      name: 'Closest to the Pin - Prize',
      description: 'User-scored closest to the pin prize contest.',
      scoring_format: 'user_scored',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 80,
      is_active: true,
      config_json: {
        division: 'both',
        closest_to_pin_holes: { men: [], women: [] },
        winners_by_hole: {},
      },
    },
  },
  {
    key: 'closest_to_pin_pot',
    title: 'Closest to the Pin - Pot',
    description: 'Paid-entry closest-to-the-pin pot competition with winners recorded per configured hole.',
    availability: 'ready',
    availabilityNote: 'Ready. Division setup, per-hole winners, paid-entry validation, save, refresh, and summary display are wired in Competitions.',
    draft: {
      competition_key: 'closest_to_pin_pot',
      name: 'Closest to the Pin - Pot',
      description: 'User-scored closest to the pin pot contest.',
      scoring_format: 'user_scored',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 90,
      is_active: true,
      config_json: {
        division: 'both',
        closest_to_pin_holes: { men: [], women: [] },
        winners_by_hole: {},
        buy_in_amount: null,
      },
    },
  },
  {
    key: 'ball_in_sand',
    title: 'Ball in the Sand',
    description: 'Manual qualifier contest with a random winner chosen from the recorded pool.',
    availability: 'ready',
    availabilityNote: 'Ready. Manual qualifiers and random winner selection save and reload from Competitions.',
    draft: {
      competition_key: 'ball_in_sand',
      name: 'Ball in the Sand',
      description: 'User-scored bunker qualifier contest.',
      scoring_format: 'user_scored',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 100,
      is_active: true,
      config_json: {
        qualifiers: [],
        winner: null,
      },
    },
  },
  {
    key: 'ball_in_water',
    title: 'Ball in the Water',
    description: 'Manual qualifier contest with a random winner chosen from the recorded pool.',
    availability: 'ready',
    availabilityNote: 'Ready. Manual qualifiers and random winner selection save and reload from Competitions.',
    draft: {
      competition_key: 'ball_in_water',
      name: 'Ball in the Water',
      description: 'User-scored water-ball qualifier contest.',
      scoring_format: 'user_scored',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 110,
      is_active: true,
      config_json: {
        qualifiers: [],
        winner: null,
      },
    },
  },
  {
    key: 'hit_the_dozer',
    title: 'Hit the Dozer',
    description: 'Shared-winner contest where every recorded qualifier shares the pot.',
    availability: 'ready',
    availabilityNote: 'Ready. Qualifiers and shared winners save and reload from Competitions.',
    draft: {
      competition_key: 'hit_the_dozer',
      name: 'Hit the Dozer',
      description: 'User-scored shared-winner dozer contest.',
      scoring_format: 'user_scored',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 120,
      is_active: true,
      config_json: {
        qualifiers: [],
        winners: [],
      },
    },
  },
  {
    key: 'custom_competition',
    title: 'Custom Competition',
    description: 'Start with a flexible template and tune the rules manually.',
    availability: 'coming_soon',
    availabilityNote: 'Coming soon. Advanced custom competition engines and results wiring are not ready yet.',
    draft: {
      name: 'Custom Competition',
      description: '',
      scoring_format: 'stroke_play',
      competition_scope: 'player_field',
      handicap_mode: 'gross',
      holes_mode: 'all_18',
      tiebreaker_mode: 'none',
      sort_order: 80,
      is_active: true,
    },
  },
]

function normalizeStoredWinner(value: any) {
  if (!value || typeof value !== 'object') return null
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : 'Pending'
  const hole = Number.isInteger(Number(value.hole)) ? Number(value.hole) : null
  return { name, hole }
}

function presetAvailabilityTone(status: CompetitionPreset['availability']) {
  if (status === 'ready') return 'bg-[#E5F5E8] text-[#1E6B34]'
  if (status === 'setup_only') return 'bg-[#FFF4E5] text-[#9A651F]'
  return 'bg-[#F1EEE6] text-[#5F655C]'
}

function presetAvailabilityLabel(status: CompetitionPreset['availability']) {
  if (status === 'ready') return 'Ready'
  if (status === 'setup_only') return 'Setup only'
  return 'Coming soon'
}

function isPresetSelectable(preset: CompetitionPreset) {
  return preset.availability === 'ready'
}

function presetGroupForKey(key: string) {
  if (['stroke_gross', 'stroke_net', 'stableford_points', 'match_play', 'singles_match_play', 'match_play_bracket', 'skins'].includes(key)) {
    return 'main_scoring'
  }
  if (['longest_drive', 'closest_to_pin_prize', 'closest_to_pin_pot', 'ball_in_sand', 'ball_in_water', 'hit_the_dozer'].includes(key)) {
    return 'prize'
  }
  return 'advanced'
}

function getCompetitionWorkflowStatus(competition: TournamentCompetition) {
  if (competition.scoring_format === 'user_scored' && isManagedUserScoredCompetition(competition.competition_key)) {
    return {
      label: 'Ready',
      tone: 'bg-[#E5F5E8] text-[#1E6B34]',
      note: 'Fully usable in Competitions today.',
    }
  }

  if (competition.competition_key === 'stroke_gross' || competition.competition_key === 'main_low_gross' || competition.competition_key === 'stroke_net' || competition.competition_key === 'main_low_net') {
    return {
      label: 'Ready',
      tone: 'bg-[#E5F5E8] text-[#1E6B34]',
      note: 'Results are wired to the existing tournament stroke-play leaderboard.',
    }
  }

  if (competition.competition_key === 'match_play' || competition.competition_key === 'singles_match_play') {
    return {
      label: 'Ready',
      tone: 'bg-[#E5F5E8] text-[#1E6B34]',
      note: 'Match creation, mobile scoring, and result save/reload are wired.',
    }
  }

  if (competition.competition_key === 'match_play_bracket') {
    return {
      label: 'Beta',
      tone: 'bg-[#E8F0FF] text-[#2D4F8C]',
      note: 'Bracket generation and winner advancement are wired. Power-of-two fields only.',
    }
  }

  if (competition.scoring_format === 'skins') {
    return {
      label: 'Coming soon',
      tone: 'bg-[#F1EEE6] text-[#5F655C]',
      note: 'Scoring and results are not wired for this competition yet.',
    }
  }

  return {
    label: 'Setup only',
    tone: 'bg-[#FFF4E5] text-[#9A651F]',
    note: 'Automatic scoring, leaderboard, and results are not wired for this competition yet.',
  }
}

function isManagedUserScoredCompetition(competitionKey: string | null | undefined) {
  return ['longest_drive', 'closest_to_pin_prize', 'closest_to_pin_pot', 'ball_in_sand', 'ball_in_water', 'hit_the_dozer'].includes(String(competitionKey ?? ''))
}

function isManagedMatchPlayCompetition(competitionKey: string | null | undefined) {
  return ['match_play', 'singles_match_play', 'match_play_bracket'].includes(String(competitionKey ?? ''))
}

function isManagedUserScoredPreset(preset: CompetitionPreset | null | undefined) {
  if (!preset) return false
  return isManagedUserScoredCompetition(preset.draft.competition_key ?? preset.key)
}

function isManagedMatchPlayPreset(preset: CompetitionPreset | null | undefined) {
  if (!preset) return false
  return isManagedMatchPlayCompetition(preset.draft.competition_key ?? preset.key)
}

function buildPrizeCompetitionSummary(
  competitionKey: string,
  config: Record<string, any> | null | undefined,
  tournament: { event_template?: string | null },
) {
  const fieldType = normalizeTournamentFieldType(tournament.event_template)
  const safeConfig = config ?? {}

  if (competitionKey === 'longest_drive') {
    const setup = resolveLongestDriveSetup(safeConfig, fieldType)
    const menWinner = normalizeStoredWinner(safeConfig.winners?.men)
    const womenWinner = normalizeStoredWinner(safeConfig.winners?.women)
    const parts: string[] = []

    if (setup.division === 'men' || setup.division === 'both') {
      parts.push(`Men Hole ${setup.menHole ?? 'Pending'}, Winner: ${menWinner?.name ?? 'Pending'}`)
    }
    if (setup.division === 'women' || setup.division === 'both') {
      parts.push(`Women Hole ${setup.womenHole ?? 'Pending'}, Winner: ${womenWinner?.name ?? 'Pending'}`)
    }

    return parts.join(' · ')
  }

  if (competitionKey === 'closest_to_pin_prize' || competitionKey === 'closest_to_pin_pot') {
    const setup = resolveClosestToPinSetup(safeConfig, fieldType)
    const winnersByHole = safeConfig.winners_by_hole ?? {}
    const legacyWinners = safeConfig.winners ?? {}
    const lines: string[] = []

    const winnerFor = (side: 'men' | 'women', hole: number) => {
      const direct = normalizeStoredWinner(winnersByHole?.[side]?.[String(hole)] ?? winnersByHole?.[side]?.[hole])
      if (direct) return direct
      const legacy = normalizeStoredWinner(legacyWinners?.[side])
      if (!legacy) return null
      if (legacy.hole === hole || (side === 'men' ? setup.menHoles.length : setup.womenHoles.length) === 1) {
        return { ...legacy, hole }
      }
      return null
    }

    if (setup.division === 'men' || setup.division === 'both') {
      for (const hole of setup.menHoles) lines.push(`Men Hole ${hole}, Winner: ${winnerFor('men', hole)?.name ?? 'Pending'}`)
    }
    if (setup.division === 'women' || setup.division === 'both') {
      for (const hole of setup.womenHoles) lines.push(`Women Hole ${hole}, Winner: ${winnerFor('women', hole)?.name ?? 'Pending'}`)
    }

    return lines.join(' · ')
  }

  if (competitionKey === 'ball_in_sand' || competitionKey === 'ball_in_water') {
    const qualifiers = Array.isArray(safeConfig.qualifiers) ? safeConfig.qualifiers.length : 0
    const winner = normalizeStoredWinner(safeConfig.winner)
    return `${qualifiers} qualified · Winner: ${winner?.name ?? 'Pending'}`
  }

  if (competitionKey === 'hit_the_dozer') {
    const winners = Array.isArray(safeConfig.winners) ? safeConfig.winners : []
    return winners.length > 0 ? `${winners.length} winners sharing pot` : 'No winners recorded yet'
  }

  return 'User-Scored'
}

function SubmitButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus()

  return (
    <AdminButton type="submit" disabled={pending}>
      {pending ? 'Saving...' : children}
    </AdminButton>
  )
}

function fieldClassName() {
  return 'mt-2 min-h-11 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-sm text-[#18341D] outline-none transition focus:border-[#2D6233] focus:ring-2 focus:ring-[#DDECDD]'
}

function labelClassName() {
  return 'text-sm font-semibold text-[#18341D]'
}

function LabelWithHelp({ label, help }: { label: string; help?: string }) {
  return (
    <span className="inline-flex items-center">
      <span>{label}</span>
      {help ? <FieldHelp text={help} label={`${label} help`} /> : null}
    </span>
  )
}

function draftFromCompetition(competition: TournamentCompetition): CompetitionDraft {
  return {
    competition_key: competition.competition_key,
    name: competition.name,
    description: competition.description ?? '',
    scoring_format: competition.scoring_format as CompetitionScoringFormat,
    competition_scope: competition.competition_scope as CompetitionScope,
    handicap_mode: competition.handicap_mode as CompetitionHandicapMode,
    handicap_allowance: competition.handicap_allowance ?? null,
    team_size: competition.team_size ?? null,
    balls_to_count: competition.balls_to_count ?? null,
    holes_mode: competition.holes_mode as CompetitionHolesMode,
    hole_start: competition.hole_start ?? null,
    hole_end: competition.hole_end ?? null,
    tiebreaker_mode: (competition.tiebreaker_mode ?? 'none') as CompetitionTiebreakerMode,
    leaderboard_limit: competition.leaderboard_limit ?? null,
    sort_order: competition.sort_order ?? 0,
    is_active: competition.is_active,
  }
}

function CompetitionPresetCreateFields({ preset }: { preset: CompetitionPreset }) {
  const draft = preset.draft

  return (
    <>
      <input type="hidden" name="name" value={draft.name} />
      <input type="hidden" name="description" value={draft.description} />
      <input type="hidden" name="scoring_format" value={draft.scoring_format} />
      <input type="hidden" name="competition_scope" value={draft.competition_scope} />
      <input type="hidden" name="handicap_mode" value={draft.handicap_mode} />
      <input type="hidden" name="holes_mode" value={draft.holes_mode} />
      <input type="hidden" name="tiebreaker_mode" value={draft.tiebreaker_mode} />
      <input type="hidden" name="sort_order" value={String(draft.sort_order ?? 0)} />
      <input type="hidden" name="is_active" value={draft.is_active ? 'true' : 'false'} />
      {draft.handicap_allowance !== undefined && draft.handicap_allowance !== null ? (
        <input type="hidden" name="handicap_allowance" value={String(draft.handicap_allowance)} />
      ) : null}
      {draft.team_size !== undefined && draft.team_size !== null ? (
        <input type="hidden" name="team_size" value={String(draft.team_size)} />
      ) : null}
      {draft.balls_to_count !== undefined && draft.balls_to_count !== null ? (
        <input type="hidden" name="balls_to_count" value={String(draft.balls_to_count)} />
      ) : null}
      {draft.hole_start !== undefined && draft.hole_start !== null ? (
        <input type="hidden" name="hole_start" value={String(draft.hole_start)} />
      ) : null}
      {draft.hole_end !== undefined && draft.hole_end !== null ? (
        <input type="hidden" name="hole_end" value={String(draft.hole_end)} />
      ) : null}
      {draft.leaderboard_limit !== undefined && draft.leaderboard_limit !== null ? (
        <input type="hidden" name="leaderboard_limit" value={String(draft.leaderboard_limit)} />
      ) : null}
    </>
  )
}

function CompetitionFormFields({
  competition,
  draft,
  hideScoringFormatByDefault = false,
}: {
  competition?: TournamentCompetition | null
  draft?: CompetitionDraft | null
  hideScoringFormatByDefault?: boolean
}) {
  const fallbackDraft = COMPETITION_PRESETS.find((preset) => preset.draft)?.draft
  if (!draft && !competition && !fallbackDraft) {
    throw new Error('No competition draft presets are available.')
  }
  const initial = draft ?? (competition ? draftFromCompetition(competition) : fallbackDraft!)
  const [holesMode, setHolesMode] = useState(initial.holes_mode ?? 'all_18')

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className={labelClassName()} htmlFor={competition ? `name-${competition.id}` : 'name'}>Name</label>
          <input id={competition ? `name-${competition.id}` : 'name'} name="name" defaultValue={initial.name} required className={fieldClassName()} />
        </div>
        <div>
          <label className={labelClassName()} htmlFor={competition ? `sort-order-${competition.id}` : 'sort-order'}>
            <LabelWithHelp label="Sort Order" help={FIELD_HELP.sortOrder} />
          </label>
          <input id={competition ? `sort-order-${competition.id}` : 'sort-order'} name="sort_order" type="number" min={0} defaultValue={initial.sort_order ?? 0} className={fieldClassName()} />
        </div>
      </div>

      <div className="mt-4">
        <label className={labelClassName()} htmlFor={competition ? `description-${competition.id}` : 'description'}>Description</label>
        <textarea id={competition ? `description-${competition.id}` : 'description'} name="description" rows={3} defaultValue={initial.description} className={fieldClassName()} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <label className={labelClassName()} htmlFor={competition ? `competition-scope-${competition.id}` : 'competition-scope'}>
            <LabelWithHelp label="Competition Scope" help={FIELD_HELP.competitionScope} />
          </label>
          <select id={competition ? `competition-scope-${competition.id}` : 'competition-scope'} name="competition_scope" defaultValue={initial.competition_scope} className={fieldClassName()}>
            {COMPETITION_SCOPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClassName()} htmlFor={competition ? `handicap-mode-${competition.id}` : 'handicap-mode'}>
            <LabelWithHelp label="Handicap Mode" help={FIELD_HELP.handicapMode} />
          </label>
          <select id={competition ? `handicap-mode-${competition.id}` : 'handicap-mode'} name="handicap_mode" defaultValue={initial.handicap_mode} className={fieldClassName()}>
            {COMPETITION_HANDICAP_MODE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <label className={labelClassName()} htmlFor={competition ? `handicap-allowance-${competition.id}` : 'handicap-allowance'}>
            <LabelWithHelp label="Handicap Allowance" help={FIELD_HELP.handicapAllowance} />
          </label>
          <input id={competition ? `handicap-allowance-${competition.id}` : 'handicap-allowance'} name="handicap_allowance" type="number" step="0.1" min={0} defaultValue={initial.handicap_allowance ?? ''} className={fieldClassName()} />
        </div>
        <div>
          <label className={labelClassName()} htmlFor={competition ? `team-size-${competition.id}` : 'team-size'}>
            <LabelWithHelp label="Team Size" help={FIELD_HELP.teamSize} />
          </label>
          <input id={competition ? `team-size-${competition.id}` : 'team-size'} name="team_size" type="number" min={1} defaultValue={initial.team_size ?? ''} className={fieldClassName()} />
        </div>
        <div>
          <label className={labelClassName()} htmlFor={competition ? `balls-to-count-${competition.id}` : 'balls-to-count'}>
            <LabelWithHelp label="Balls to Count" help={FIELD_HELP.ballsToCount} />
          </label>
          <input id={competition ? `balls-to-count-${competition.id}` : 'balls-to-count'} name="balls_to_count" type="number" min={1} defaultValue={initial.balls_to_count ?? ''} className={fieldClassName()} />
        </div>
        <div>
          <label className={labelClassName()} htmlFor={competition ? `leaderboard-limit-${competition.id}` : 'leaderboard-limit'}>
            <LabelWithHelp label="Leaderboard Limit" help={FIELD_HELP.leaderboardLimit} />
          </label>
          <input id={competition ? `leaderboard-limit-${competition.id}` : 'leaderboard-limit'} name="leaderboard_limit" type="number" min={1} defaultValue={initial.leaderboard_limit ?? ''} className={fieldClassName()} />
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <label className={labelClassName()} htmlFor={competition ? `holes-mode-${competition.id}` : 'holes-mode'}>
            <LabelWithHelp label="Holes" help={FIELD_HELP.holes} />
          </label>
          <select
            id={competition ? `holes-mode-${competition.id}` : 'holes-mode'}
            name="holes_mode"
            value={holesMode}
            onChange={(event) => setHolesMode(event.target.value as CompetitionHolesMode)}
            className={fieldClassName()}
          >
            {COMPETITION_HOLES_MODE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClassName()} htmlFor={competition ? `tiebreaker-mode-${competition.id}` : 'tiebreaker-mode'}>
            <LabelWithHelp label="Tiebreaker" help={FIELD_HELP.tiebreaker} />
          </label>
          <select id={competition ? `tiebreaker-mode-${competition.id}` : 'tiebreaker-mode'} name="tiebreaker_mode" defaultValue={initial.tiebreaker_mode} className={fieldClassName()}>
            {COMPETITION_TIEBREAKER_MODE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClassName()} htmlFor={competition ? `active-${competition.id}` : 'active'}>
            <LabelWithHelp label="Active" help={FIELD_HELP.active} />
          </label>
          <div className="mt-2 flex min-h-11 items-center rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-sm text-[#18341D]">
            <input id={competition ? `active-${competition.id}` : 'active'} name="is_active" type="checkbox" value="true" defaultChecked={initial.is_active} className="h-4 w-4 rounded border-[#C7BEAF] text-[#21452A] focus:ring-[#DDECDD]" />
            <span className="ml-3">Competition is active</span>
          </div>
        </div>
      </div>

      {holesMode === 'custom_range' ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label className={labelClassName()} htmlFor={competition ? `hole-start-${competition.id}` : 'hole-start'}>Start Hole</label>
            <input id={competition ? `hole-start-${competition.id}` : 'hole-start'} name="hole_start" type="number" min={1} max={18} defaultValue={initial.hole_start ?? ''} className={fieldClassName()} />
          </div>
          <div>
            <label className={labelClassName()} htmlFor={competition ? `hole-end-${competition.id}` : 'hole-end'}>End Hole</label>
            <input id={competition ? `hole-end-${competition.id}` : 'hole-end'} name="hole_end" type="number" min={1} max={18} defaultValue={initial.hole_end ?? ''} className={fieldClassName()} />
          </div>
        </div>
      ) : null}

      {hideScoringFormatByDefault ? (
        <details className="mt-4 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
          <summary className="cursor-pointer list-none text-sm font-semibold text-[#21452A]">Advanced Settings</summary>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            Most tournaments do not need these settings. Use them only when the format requires custom rules.
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelClassName()} htmlFor={competition ? `scoring-format-${competition.id}` : 'scoring-format'}>
                <LabelWithHelp label="Scoring Format" help={FIELD_HELP.scoringFormat} />
              </label>
              <select id={competition ? `scoring-format-${competition.id}` : 'scoring-format'} name="scoring_format" defaultValue={initial.scoring_format} className={fieldClassName()}>
                {COMPETITION_SCORING_FORMAT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>
        </details>
      ) : (
        <input type="hidden" name="scoring_format" value={initial.scoring_format} />
      )}

      <div className="mt-4 rounded-2xl border border-dashed border-[#D7D0C2] bg-[#FAF7F0] px-4 py-3 text-sm leading-6 text-[#5F655C]">
        Setup only. Automatic scoring, leaderboard, payouts, and results are not wired for this competition yet.
      </div>
    </>
  )
}

function CompetitionSummary({ competition }: { competition: TournamentCompetition }) {
  const summary = useMemo(() => buildCompetitionSummary(competition), [competition])
  const detailChips = useMemo(() => buildCompetitionDetailChips(competition), [competition])

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-lg font-black text-[#18341D]">{competition.name}</div>
          <div className="mt-1 text-sm text-[#5F655C]">{summary}</div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${competition.is_active ? 'bg-[#E5F5E8] text-[#1E6B34]' : 'bg-[#F1EEE6] text-[#5F655C]'}`}>
          {competition.is_active ? 'Active' : 'Inactive'}
        </span>
      </div>
      {detailChips.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {detailChips.map((chip) => (
            <span key={chip} className="rounded-full border border-[#E1D9CA] bg-[#FAF7F0] px-3 py-1 text-xs font-semibold text-[#5F655C]">
              {chip}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function playerOptionLabel(player: any) {
  const profile = player?.profile ?? {}
  const full = `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim()
  return player?.display_name || player?.guest_name || profile.display_name || full || profile.email || 'Guest Player'
}

function matchPlayerLabelFromRoster(participantId: string | null | undefined, roster: any[]) {
  if (!participantId) return 'Awaiting player'
  const player = roster.find((entry: any) => entry.id === participantId) ?? null
  return player ? playerOptionLabel(player) : 'Awaiting player'
}

function matchPlayStatusLabel(match: TournamentMatch, roster: any[]) {
  const playerAName = matchPlayerLabelFromRoster(match.player_a_participant_id, roster)
  const playerBName = matchPlayerLabelFromRoster(match.player_b_participant_id, roster)

  if (match.final_result_label && match.winner_participant_id) {
    const winnerName =
      match.winner_participant_id === match.player_a_participant_id
        ? playerAName
        : match.winner_participant_id === match.player_b_participant_id
          ? playerBName
          : 'Winner'
    return `${winnerName} wins ${match.final_result_label}`.trim()
  }

  const margin = Number(match.current_margin ?? 0)
  if (!margin) return 'All Square'

  const leaderName =
    match.current_leader_participant_id === match.player_a_participant_id
      ? playerAName
      : match.current_leader_participant_id === match.player_b_participant_id
        ? playerBName
        : 'Leader'

  return `${leaderName} ${Math.abs(margin)} Up`
}

function unorderedMatchPairKey(match: Pick<TournamentMatch, 'match_type' | 'player_a_participant_id' | 'player_b_participant_id'>) {
  const a = match.player_a_participant_id ?? 'missing-a'
  const b = match.player_b_participant_id ?? 'missing-b'
  return `${match.match_type}:${[a, b].sort().join(':')}`
}

function deriveRosterPlayerHandicap(player: any) {
  if (!player) return null
  if (typeof player.handicap === 'number') return player.handicap
  if (typeof player.playing_handicap === 'number') return player.playing_handicap
  if (typeof player.profile?.handicap === 'number') return player.profile.handicap
  return null
}

function handicapInputValue(value: number | null) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  return String(value)
}

function matchDuplicatePriority(match: TournamentMatch) {
  const savedHoleCount = Number(match.saved_hole_count ?? 0)
  const status = String(match.status ?? '').toLowerCase()
  const statusPriority =
    status === 'active'
      ? 5
      : status === 'complete' || status === 'conceded' || status === 'tied'
        ? 4
        : status === 'scheduled'
          ? 3
          : status === 'cancelled'
            ? 1
            : 2
  const updatedScore = Date.parse(String(match.updated_at ?? match.created_at ?? '')) || 0
  return { savedHoleCount, statusPriority, updatedScore }
}

function resolveDuplicateMatchGroups(matches: TournamentMatch[], tournamentId: string, competitionId: string) {
  const grouped = matches.reduce((map, match) => {
    const key = unorderedMatchPairKey(match)
    const next = map.get(key) ?? []
    next.push(match)
    map.set(key, next)
    return map
  }, new Map<string, TournamentMatch[]>())

  const canonicalMatches: TournamentMatch[] = []
  const duplicateMatches: TournamentMatch[] = []

  for (const [pairKey, pairMatches] of grouped.entries()) {
    const sorted = [...pairMatches].sort((a, b) => {
      const aPriority = matchDuplicatePriority(a)
      const bPriority = matchDuplicatePriority(b)
      if (bPriority.savedHoleCount != aPriority.savedHoleCount) return bPriority.savedHoleCount - aPriority.savedHoleCount
      if (bPriority.statusPriority != aPriority.statusPriority) return bPriority.statusPriority - aPriority.statusPriority
      if (bPriority.updatedScore != aPriority.updatedScore) return bPriority.updatedScore - aPriority.updatedScore
      return String(b.id).localeCompare(String(a.id))
    })

    const canonical = sorted[0]
    const duplicates = sorted.slice(1)

    console.info('[match-play-duplicate-resolution-debug]', {
      tournamentId,
      competitionId,
      pairKey,
      canonicalMatchId: canonical?.id ?? null,
      duplicateMatchIds: duplicates.map((match) => match.id),
      canonicalStatus: canonical?.status ?? null,
      duplicateStatuses: duplicates.map((match) => match.status ?? null),
      canonicalSavedHoleCount: canonical?.saved_hole_count ?? 0,
      duplicateSavedHoleCounts: duplicates.map((match) => match.saved_hole_count ?? 0),
    })

    if (canonical) canonicalMatches.push(canonical)
    duplicateMatches.push(...duplicates)
  }

  return { canonicalMatches, duplicateMatches }
}

function matchPlayRoundLabel(round: number, maxRound: number) {
  const remainingRounds = maxRound - round + 1
  if (remainingRounds === 1) return 'Final'
  if (remainingRounds === 2) return 'Semifinal'
  if (remainingRounds === 3) return 'Quarterfinal'
  if (remainingRounds === 4) return 'Round of 16'
  if (remainingRounds === 5) return 'Round of 32'
  return `Round ${round}`
}

function currentUserScoredConfig(
  competition: TournamentCompetition,
  fallbackAddOn: TournamentEventAddOn | null,
) {
  const competitionConfig = competition.config_json ?? {}
  if (Object.keys(competitionConfig).length > 0) return competitionConfig
  return fallbackAddOn?.config_json ?? {}
}

function BasicCompetitionActions({
  competition,
  tournamentId,
  deactivateAction,
  removeAction,
}: {
  competition: TournamentCompetition
  tournamentId: string
  deactivateAction: (formData: FormData) => Promise<void>
  removeAction: (formData: FormData) => Promise<void>
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      <form action={deactivateAction}>
        <input type="hidden" name="competition_id" value={competition.id} />
        <input type="hidden" name="tournament_id" value={tournamentId} />
        <input type="hidden" name="return_view" value="competitions" />
        <AdminButton type="submit" variant="secondary">
          {competition.is_active ? 'Deactivate Competition' : 'Keep Inactive'}
        </AdminButton>
      </form>
      <form action={removeAction}>
        <input type="hidden" name="competition_id" value={competition.id} />
        <input type="hidden" name="tournament_id" value={tournamentId} />
        <input type="hidden" name="return_view" value="competitions" />
        <ConfirmSubmitButton
          type="submit"
          variant="danger"
          confirmMessage="Remove this competition? This will remove the competition setup from this tournament. This cannot be undone."
        >
          Remove Competition
        </ConfirmSubmitButton>
      </form>
    </div>
  )
}

function MatchPlayCompetitionCard({
  competition,
  tournamentId,
  roster,
  matches,
  createMatchAction,
  generateBracketAction,
  overrideBracketWinnerAction,
  removeMatchAction,
  deactivateAction,
  removeAction,
}: {
  competition: TournamentCompetition
  tournamentId: string
  roster: any[]
  matches: TournamentMatch[]
  createMatchAction: (formData: FormData) => Promise<void>
  generateBracketAction: (formData: FormData) => Promise<void>
  overrideBracketWinnerAction: (formData: FormData) => Promise<void>
  removeMatchAction: (formData: FormData) => Promise<void>
  deactivateAction: (formData: FormData) => Promise<void>
  removeAction: (formData: FormData) => Promise<void>
}) {
  const searchParams = useSearchParams()
  const activeRoster = roster.filter((player: any) => player.is_active)
  const matchType = competition.competition_key === 'match_play_bracket' ? 'bracket' : 'singles'
  const competitionMatches = matches
    .filter((match) => match.match_type === matchType)
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
  const matchFormPlayerA = searchParams.get('mp_player_a') ?? ''
  const matchFormPlayerB = searchParams.get('mp_player_b') ?? ''
  const matchFormPlayerAHandicap = searchParams.get('mp_player_a_hcp') ?? ''
  const matchFormPlayerBHandicap = searchParams.get('mp_player_b_hcp') ?? ''
  const matchFormScoringMode = searchParams.get('mp_scoring_mode') === 'gross' ? 'gross' : 'net'
  const [selectedMatchPlayerA, setSelectedMatchPlayerA] = useState(matchFormPlayerA)
  const [selectedMatchPlayerB, setSelectedMatchPlayerB] = useState(matchFormPlayerB)
  const [playerAHandicapInput, setPlayerAHandicapInput] = useState(matchFormPlayerAHandicap)
  const [playerBHandicapInput, setPlayerBHandicapInput] = useState(matchFormPlayerBHandicap)
  const { canonicalMatches, duplicateMatches } = matchType === 'singles'
    ? resolveDuplicateMatchGroups(competitionMatches, tournamentId, competition.id)
    : { canonicalMatches: competitionMatches, duplicateMatches: [] as TournamentMatch[] }
  const [bracketSize, setBracketSize] = useState<number>(() => {
    const configured = Number(competition.config_json?.bracket_size ?? 4)
    return [2, 4, 8, 16, 32].includes(configured) ? configured : 4
  })
  const bracketRounds = competitionMatches.reduce((max, match) => Math.max(max, Number(match.bracket_round ?? 0)), 0)
  const selectedMatchPlayerARow = activeRoster.find((player: any) => player.id === selectedMatchPlayerA) ?? null
  const selectedMatchPlayerBRow = activeRoster.find((player: any) => player.id === selectedMatchPlayerB) ?? null
  const availableMatchPlayerAOptions = activeRoster.filter((player: any) => player.id === selectedMatchPlayerA || player.id !== selectedMatchPlayerB)
  const availableMatchPlayerBOptions = activeRoster.filter((player: any) => player.id === selectedMatchPlayerB || player.id !== selectedMatchPlayerA)
  const selectedMatchPlayerAHandicap = deriveRosterPlayerHandicap(selectedMatchPlayerARow)
  const selectedMatchPlayerBHandicap = deriveRosterPlayerHandicap(selectedMatchPlayerBRow)

  useEffect(() => {
    setPlayerAHandicapInput(!selectedMatchPlayerA ? matchFormPlayerAHandicap : handicapInputValue(selectedMatchPlayerAHandicap))
  }, [selectedMatchPlayerA, selectedMatchPlayerAHandicap, matchFormPlayerAHandicap])

  useEffect(() => {
    setPlayerBHandicapInput(!selectedMatchPlayerB ? matchFormPlayerBHandicap : handicapInputValue(selectedMatchPlayerBHandicap))
  }, [selectedMatchPlayerB, selectedMatchPlayerBHandicap, matchFormPlayerBHandicap])

  useEffect(() => {
    console.info('[match-play-handicap-autofill-debug]', {
      selectedPlayerAId: selectedMatchPlayerA || null,
      selectedPlayerAName: selectedMatchPlayerARow ? playerOptionLabel(selectedMatchPlayerARow) : null,
      selectedPlayerAHandicap: selectedMatchPlayerAHandicap,
      selectedPlayerBId: selectedMatchPlayerB || null,
      selectedPlayerBName: selectedMatchPlayerBRow ? playerOptionLabel(selectedMatchPlayerBRow) : null,
      selectedPlayerBHandicap: selectedMatchPlayerBHandicap,
      playerAInputValue: playerAHandicapInput,
      playerBInputValue: playerBHandicapInput,
    })
  }, [
    playerAHandicapInput,
    playerBHandicapInput,
    selectedMatchPlayerA,
    selectedMatchPlayerAHandicap,
    selectedMatchPlayerARow,
    selectedMatchPlayerB,
    selectedMatchPlayerBHandicap,
    selectedMatchPlayerBRow,
  ])

  return (
    <AdminCard key={competition.id}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-[#E5F5E8] px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#1E6B34]">
          {competition.competition_key === 'match_play_bracket' ? 'Beta' : 'Ready'}
        </span>
        <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${competition.is_active ? 'bg-[#E5F5E8] text-[#1E6B34]' : 'bg-[#F1EEE6] text-[#5F655C]'}`}>
          {competition.is_active ? 'Active' : 'Inactive'}
        </span>
        <span className="text-sm text-[#5F655C]">
          {competition.competition_key === 'match_play_bracket'
            ? 'Power-of-two bracket generation and automatic winner advancement are wired. Byes and consolation rounds are not included yet.'
            : 'Create head-to-head matches here, then score them hole by hole on mobile.'}
        </span>
      </div>

      <CompetitionSummary competition={competition} />

      {competition.competition_key === 'match_play_bracket' ? (
        <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.1fr)]">
          <form action={generateBracketAction} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <input type="hidden" name="competition_id" value={competition.id} />
            <input type="hidden" name="tournament_id" value={tournamentId} />
            <input type="hidden" name="return_view" value="competitions" />
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Bracket Setup</div>
            <div className="mt-4">
              <label className={labelClassName()}>Bracket Size</label>
              <select value={bracketSize} onChange={(event) => setBracketSize(Number(event.target.value))} name="bracket_size" className={fieldClassName()}>
                {[2, 4, 8, 16, 32].map((size) => <option key={`${competition.id}-bracket-size-${size}`} value={size}>{size} players</option>)}
              </select>
            </div>
            <div className="mt-4 grid gap-3">
              {Array.from({ length: bracketSize }, (_, index) => (
                <div key={`${competition.id}-seed-${index + 1}`}>
                  <label className={labelClassName()}>Seed {index + 1}</label>
                  <select
                    name={`seed_slot_${index + 1}`}
                    defaultValue={competition.config_json?.seeded_participant_ids?.[index] ?? ''}
                    className={fieldClassName()}
                  >
                    <option value="">Select player</option>
                    {activeRoster.map((player: any) => (
                      <option key={`${competition.id}-seed-${index + 1}-${player.id}`} value={player.id}>
                        {playerOptionLabel(player)} {typeof (player.handicap ?? player.profile?.handicap) === 'number' ? `· Hcp ${player.handicap ?? player.profile?.handicap}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="mt-4"><SubmitButton>Generate Bracket</SubmitButton></div>
          </form>

          <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Bracket Matches</div>
            <div className="mt-4 grid gap-4">
              {competitionMatches.length > 0 ? Array.from({ length: bracketRounds }, (_, roundIndex) => roundIndex + 1).map((round) => {
                const roundMatches = competitionMatches.filter((match) => Number(match.bracket_round ?? 0) === round)
                if (roundMatches.length === 0) return null
                return (
                  <div key={`${competition.id}-round-${round}`}>
                    <div className="text-sm font-black text-[#18341D]">{matchPlayRoundLabel(round, bracketRounds)}</div>
                    <div className="mt-3 grid gap-3">
                      {roundMatches.map((match) => (
                        <div key={match.id} className="rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-4">
                          <div className="text-sm font-black text-[#18341D]">
                            {matchPlayerLabelFromRoster(match.player_a_participant_id, roster)} vs {matchPlayerLabelFromRoster(match.player_b_participant_id, roster)}
                          </div>
                          <div className="mt-1 text-sm text-[#5F655C]">
                            {match.player_a_participant_id && match.player_b_participant_id ? matchPlayStatusLabel(match, roster) : 'Awaiting opponent'}
                          </div>
                          <div className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                            {match.status ?? 'scheduled'}
                          </div>
                          {!match.winner_participant_id && match.player_a_participant_id && match.player_b_participant_id ? (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <form action={overrideBracketWinnerAction}>
                                <input type="hidden" name="competition_id" value={competition.id} />
                                <input type="hidden" name="tournament_id" value={tournamentId} />
                                <input type="hidden" name="return_view" value="competitions" />
                                <input type="hidden" name="match_id" value={match.id} />
                                <input type="hidden" name="winner_participant_id" value={match.player_a_participant_id} />
                                <AdminButton type="submit" variant="secondary" className="px-3 py-2 text-xs">Advance {matchPlayerLabelFromRoster(match.player_a_participant_id, roster)}</AdminButton>
                              </form>
                              <form action={overrideBracketWinnerAction}>
                                <input type="hidden" name="competition_id" value={competition.id} />
                                <input type="hidden" name="tournament_id" value={tournamentId} />
                                <input type="hidden" name="return_view" value="competitions" />
                                <input type="hidden" name="match_id" value={match.id} />
                                <input type="hidden" name="winner_participant_id" value={match.player_b_participant_id} />
                                <AdminButton type="submit" variant="secondary" className="px-3 py-2 text-xs">Advance {matchPlayerLabelFromRoster(match.player_b_participant_id, roster)}</AdminButton>
                              </form>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )
              }) : (
                <div className="text-sm text-[#5F655C]">No bracket has been generated yet.</div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.1fr)]">
          <form action={createMatchAction} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <input type="hidden" name="competition_id" value={competition.id} />
            <input type="hidden" name="tournament_id" value={tournamentId} />
            <input type="hidden" name="return_view" value="competitions" />
            <input type="hidden" name="handicap_mode" value="full_difference" />
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Create Match</div>
            <div className="mt-4 grid gap-4">
              <div>
                <label className={labelClassName()}>Player A</label>
                <div className="mt-2 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] px-3 py-2 text-sm font-semibold text-[#18341D]">
                  {selectedMatchPlayerARow ? playerOptionLabel(selectedMatchPlayerARow) : 'Select Player A'}
                </div>
                <select
                  name="player_a_participant_id"
                  value={selectedMatchPlayerA}
                  onChange={(event) => setSelectedMatchPlayerA(event.target.value)}
                  className={`mt-2 ${fieldClassName()}`}
                >
                  <option value="">Select player</option>
                  {availableMatchPlayerAOptions.map((player: any) => (
                    <option key={`${competition.id}-player-a-${player.id}`} value={player.id}>
                      {playerOptionLabel(player)} {typeof (player.handicap ?? player.profile?.handicap) === 'number' ? `· Hcp ${player.handicap ?? player.profile?.handicap}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClassName()}>Player B</label>
                <div className="mt-2 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] px-3 py-2 text-sm font-semibold text-[#18341D]">
                  {selectedMatchPlayerBRow ? playerOptionLabel(selectedMatchPlayerBRow) : 'Select Player B'}
                </div>
                <select
                  name="player_b_participant_id"
                  value={selectedMatchPlayerB}
                  onChange={(event) => setSelectedMatchPlayerB(event.target.value)}
                  className={`mt-2 ${fieldClassName()}`}
                >
                  <option value="">Select player</option>
                  {availableMatchPlayerBOptions.map((player: any) => (
                    <option key={`${competition.id}-player-b-${player.id}`} value={player.id}>
                      {playerOptionLabel(player)} {typeof (player.handicap ?? player.profile?.handicap) === 'number' ? `· Hcp ${player.handicap ?? player.profile?.handicap}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className={labelClassName()}>Player A Playing Handicap</label>
                  <input name="player_a_playing_handicap" type="number" step="0.1" min={0} value={playerAHandicapInput} onChange={(event) => setPlayerAHandicapInput(event.target.value)} className={fieldClassName()} />
                </div>
                <div>
                  <label className={labelClassName()}>Player B Playing Handicap</label>
                  <input name="player_b_playing_handicap" type="number" step="0.1" min={0} value={playerBHandicapInput} onChange={(event) => setPlayerBHandicapInput(event.target.value)} className={fieldClassName()} />
                </div>
              </div>
              <div>
                <label className={labelClassName()}>Scoring Mode</label>
                <select name="scoring_mode" defaultValue={matchFormScoringMode} className={fieldClassName()}>
                  <option value="net">Net with Handicap Difference</option>
                  <option value="gross">Gross Match Play</option>
                </select>
              </div>
            </div>
            <div className="mt-4"><SubmitButton>Create Match</SubmitButton></div>
          </form>

          <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Existing Matches</div>
            <div className="mt-4 grid gap-3">
              {canonicalMatches.length > 0 ? canonicalMatches.map((match) => (
                <div key={match.id} className="rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-4">
                  <div className="text-sm font-black text-[#18341D]">
                    {matchPlayerLabelFromRoster(match.player_a_participant_id, roster)} vs {matchPlayerLabelFromRoster(match.player_b_participant_id, roster)}
                  </div>
                  <div className="mt-1 text-sm text-[#5F655C]">{matchPlayStatusLabel(match, roster)}</div>
                  <div className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                    {(match.status ?? 'scheduled')} - {(match.scoring_mode ?? 'net') === 'net' ? 'Net with Handicap Difference' : 'Gross Match Play'}
                  </div>
                  <div className="mt-1 text-sm text-[#5F655C]">
                    HCP {match.player_a_playing_handicap ?? '--'} vs {match.player_b_playing_handicap ?? '--'}
                  </div>
                  <div className="mt-3">
                    <div className="flex flex-wrap gap-2">
                      <AdminButton
                        type="button"
                        variant="secondary"
                        className="px-3 py-2 text-xs"
                        onClick={() => window.alert('Score or view this match in the mobile app from Tournament > Match Play.')}
                      >
                        Score / View Match
                      </AdminButton>
                      <form action={removeMatchAction}>
                        <input type="hidden" name="competition_id" value={competition.id} />
                        <input type="hidden" name="tournament_id" value={tournamentId} />
                        <input type="hidden" name="match_id" value={match.id} />
                        <input type="hidden" name="return_view" value="competitions" />
                        <ConfirmSubmitButton
                          type="submit"
                          variant="danger"
                          confirmMessage="Remove this match? This will remove the match and any saved hole results. This cannot be undone."
                        >
                          Remove Match
                        </ConfirmSubmitButton>
                      </form>
                    </div>
                  </div>
                </div>
              )) : (
                <div className="text-sm text-[#5F655C]">No matches have been created yet.</div>
              )}
              {duplicateMatches.length > 0 ? (
                <div className="rounded-2xl border border-[#F0C9C1] bg-[#FFF5F2] px-4 py-4">
                  <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#8E2C20]">Duplicate cleanup</div>
                  <div className="mt-2 text-sm text-[#6D3127]">Duplicate match found. Keep the scored or active match and remove the extra row below.</div>
                  <div className="mt-3 grid gap-3">
                    {duplicateMatches.map((match) => (
                      <div key={`duplicate-${match.id}`} className="rounded-2xl border border-[#F0C9C1] bg-white px-4 py-4">
                        <div className="text-sm font-black text-[#18341D]">
                          {matchPlayerLabelFromRoster(match.player_a_participant_id, roster)} vs {matchPlayerLabelFromRoster(match.player_b_participant_id, roster)}
                        </div>
                        <div className="mt-1 text-sm text-[#5F655C]">{matchPlayStatusLabel(match, roster)}</div>
                        <div className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                          Duplicate - {(match.status ?? 'scheduled')} - Match {String(match.id).slice(0, 8)}
                        </div>
                        <div className="mt-1 text-sm text-[#5F655C]">Saved holes: {Number(match.saved_hole_count ?? 0)}</div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <form action={removeMatchAction}>
                            <input type="hidden" name="competition_id" value={competition.id} />
                            <input type="hidden" name="tournament_id" value={tournamentId} />
                            <input type="hidden" name="match_id" value={match.id} />
                            <input type="hidden" name="return_view" value="competitions" />
                            <ConfirmSubmitButton
                              type="submit"
                              variant="danger"
                              confirmMessage={Number(match.saved_hole_count ?? 0) > 0
                                ? 'Remove this duplicate? This duplicate has saved scores. Remove it anyway?'
                                : 'Remove this duplicate match? This will remove the match and any saved hole results. This cannot be undone.'}
                            >
                              Remove Duplicate
                            </ConfirmSubmitButton>
                          </form>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      <BasicCompetitionActions competition={competition} tournamentId={tournamentId} deactivateAction={deactivateAction} removeAction={removeAction} />
    </AdminCard>
  )
}

function UserScoredCompetitionCard({
  competition,
  fallbackAddOn,
  isInitiallyOpen,
  tournamentId,
  tournament,
  roster,
  saveUserScoredSetupAction,
  saveUserScoredWinnersAction,
  addQualifierAction,
  removeQualifierAction,
  pickRandomWinnerAction,
  deactivateAction,
  removeAction,
}: {
  competition: TournamentCompetition
  fallbackAddOn: TournamentEventAddOn | null
  isInitiallyOpen: boolean
  tournamentId: string
  tournament: { event_template?: string | null; course_name?: string | null }
  roster: any[]
  saveUserScoredSetupAction: (formData: FormData) => Promise<void>
  saveUserScoredWinnersAction: (formData: FormData) => Promise<void>
  addQualifierAction: (formData: FormData) => Promise<void>
  removeQualifierAction: (formData: FormData) => Promise<void>
  pickRandomWinnerAction: (formData: FormData) => Promise<void>
  deactivateAction: (formData: FormData) => Promise<void>
  removeAction: (formData: FormData) => Promise<void>
}) {
  const [isOpen, setIsOpen] = useState(isInitiallyOpen)
  useEffect(() => {
    setIsOpen(isInitiallyOpen)
  }, [isInitiallyOpen])

  const config = currentUserScoredConfig(competition, fallbackAddOn)
  const fieldType = normalizeTournamentFieldType(tournament.event_template)
  const activeRoster = roster.filter((player: any) => player.is_active)
  const summary = buildPrizeCompetitionSummary(competition.competition_key, config, tournament)

  if (competition.competition_key === 'longest_drive') {
    const setup = resolveLongestDriveSetup(config, fieldType)
    const divisionOptions =
      fieldType === 'men' ? ['men'] : fieldType === 'women' ? ['women'] : ['men', 'women', 'both']

    return (
      <AdminCard key={competition.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-lg font-black text-[#18341D]">{competition.name}</div>
            <div className="mt-1 text-sm text-[#5F655C]">User-Scored · {competition.is_active ? 'Active' : 'Inactive'}</div>
            <div className="mt-2 text-sm text-[#5F655C]">{summary}</div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${competition.is_active ? 'bg-[#E5F5E8] text-[#1E6B34]' : 'bg-[#F1EEE6] text-[#5F655C]'}`}>{competition.is_active ? 'Active' : 'Inactive'}</span>
            <AdminButton type="button" variant="secondary" onClick={() => setIsOpen((current) => !current)}>
              {isOpen ? 'Collapse' : 'Manage Competition'}
            </AdminButton>
          </div>
        </div>
        {isOpen ? (
        <div className="mt-4 grid gap-5 xl:grid-cols-2">
          <form action={saveUserScoredSetupAction} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <input type="hidden" name="competition_id" value={competition.id} />
            <input type="hidden" name="tournament_id" value={tournamentId} />
            <input type="hidden" name="return_view" value="competitions" />
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Setup</div>
            <div className="mt-4 grid gap-4">
              <div>
                <label className={labelClassName()}>Division</label>
                <select name="division" defaultValue={setup.division} className={fieldClassName()}>
                  {divisionOptions.map((option) => <option key={`${competition.id}-division-${option}`} value={option}>{option === 'men' ? 'Men only' : option === 'women' ? 'Women only' : 'Men and Women'}</option>)}
                </select>
              </div>
              {(setup.division === 'men' || setup.division === 'both') && fieldType !== 'women' ? (
                <div>
                  <label className={labelClassName()}>Men&apos;s Longest Drive hole</label>
                  <select name="men_hole" defaultValue={setup.menHole ?? ''} className={fieldClassName()}>
                    <option value="">Select hole</option>
                    {Array.from({ length: 18 }, (_, index) => index + 1).map((hole) => <option key={`${competition.id}-men-hole-${hole}`} value={hole}>Hole {hole}</option>)}
                  </select>
                </div>
              ) : null}
              {(setup.division === 'women' || setup.division === 'both') && fieldType !== 'men' ? (
                <div>
                  <label className={labelClassName()}>Women&apos;s Longest Drive hole</label>
                  <select name="women_hole" defaultValue={setup.womenHole ?? ''} className={fieldClassName()}>
                    <option value="">Select hole</option>
                    {Array.from({ length: 18 }, (_, index) => index + 1).map((hole) => <option key={`${competition.id}-women-hole-${hole}`} value={hole}>Hole {hole}</option>)}
                  </select>
                </div>
              ) : null}
            </div>
            <div className="mt-4"><SubmitButton>Save Setup</SubmitButton></div>
          </form>
          <form action={saveUserScoredWinnersAction} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <input type="hidden" name="competition_id" value={competition.id} />
            <input type="hidden" name="tournament_id" value={tournamentId} />
            <input type="hidden" name="return_view" value="competitions" />
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Record Winners</div>
            <div className="mt-4 grid gap-4">
              {(setup.division === 'men' || setup.division === 'both') && fieldType !== 'women' ? (
                <div>
                  <label className={labelClassName()}>Men&apos;s winner</label>
                  <select name="men_tournament_player_id" defaultValue={config.winners?.men?.player_id ?? ''} className={fieldClassName()}>
                    <option value="">Select men&apos;s winner</option>
                    {activeRoster.map((player: any) => <option key={`${competition.id}-men-winner-${player.id}`} value={player.id}>{playerOptionLabel(player)}</option>)}
                  </select>
                </div>
              ) : null}
              {(setup.division === 'women' || setup.division === 'both') && fieldType !== 'men' ? (
                <div>
                  <label className={labelClassName()}>Women&apos;s winner</label>
                  <select name="women_tournament_player_id" defaultValue={config.winners?.women?.player_id ?? ''} className={fieldClassName()}>
                    <option value="">Select women&apos;s winner</option>
                    {activeRoster.map((player: any) => <option key={`${competition.id}-women-winner-${player.id}`} value={player.id}>{playerOptionLabel(player)}</option>)}
                  </select>
                </div>
              ) : null}
            </div>
            <div className="mt-4"><SubmitButton>Save Winners</SubmitButton></div>
          </form>
        </div>
        ) : null}
        <BasicCompetitionActions competition={competition} tournamentId={tournamentId} deactivateAction={deactivateAction} removeAction={removeAction} />
      </AdminCard>
    )
  }

  if (competition.competition_key === 'closest_to_pin_prize' || competition.competition_key === 'closest_to_pin_pot') {
    const setup = resolveClosestToPinSetup(config, fieldType)
    const parThreeHoles = parThreeHolesForCourse(tournament.course_name)
    const divisionOptions =
      fieldType === 'men' ? ['men'] : fieldType === 'women' ? ['women'] : ['men', 'women', 'both']
    const winnersByHole = config.winners_by_hole ?? {}
    return (
      <AdminCard key={competition.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-lg font-black text-[#18341D]">{competition.name}</div>
            <div className="mt-1 text-sm text-[#5F655C]">User-Scored · {competition.is_active ? 'Active' : 'Inactive'}</div>
            <div className="mt-2 text-sm text-[#5F655C]">{summary}</div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${competition.is_active ? 'bg-[#E5F5E8] text-[#1E6B34]' : 'bg-[#F1EEE6] text-[#5F655C]'}`}>{competition.is_active ? 'Active' : 'Inactive'}</span>
            <AdminButton type="button" variant="secondary" onClick={() => setIsOpen((current) => !current)}>
              {isOpen ? 'Collapse' : 'Manage Competition'}
            </AdminButton>
          </div>
        </div>
        {isOpen ? (
        <div className="mt-4 grid gap-5 xl:grid-cols-2">
          <form action={saveUserScoredSetupAction} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <input type="hidden" name="competition_id" value={competition.id} />
            <input type="hidden" name="tournament_id" value={tournamentId} />
            <input type="hidden" name="return_view" value="competitions" />
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Setup</div>
            <div className="mt-4 grid gap-4">
              <div>
                <label className={labelClassName()}>Division</label>
                <select name="division" defaultValue={setup.division} className={fieldClassName()}>
                  {divisionOptions.map((option) => <option key={`${competition.id}-division-${option}`} value={option}>{option === 'men' ? 'Men only' : option === 'women' ? 'Women only' : 'Men and Women'}</option>)}
                </select>
              </div>
              {competition.competition_key === 'closest_to_pin_pot' ? (
                <div>
                  <label className={labelClassName()}>Buy-in Amount</label>
                  <input name="buy_in_amount" type="number" step="0.01" min={0} defaultValue={config.buy_in_amount ?? ''} className={fieldClassName()} />
                </div>
              ) : null}
              {(setup.division === 'men' || setup.division === 'both') && fieldType !== 'women' ? (
                <div className="grid gap-2">
                  <div className={labelClassName()}>Men&apos;s par-3 holes</div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {parThreeHoles.map((hole) => (
                      <label key={`${competition.id}-men-hole-${hole}`} className="flex items-center gap-2 rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-3 py-2">
                        <input type="checkbox" name="men_holes" value={hole} defaultChecked={setup.menHoles.includes(hole)} className="h-4 w-4 rounded border-[#CFC6B7]" />
                        <span>Hole {hole}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
              {(setup.division === 'women' || setup.division === 'both') && fieldType !== 'men' ? (
                <div className="grid gap-2">
                  <div className={labelClassName()}>Women&apos;s par-3 holes</div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {parThreeHoles.map((hole) => (
                      <label key={`${competition.id}-women-hole-${hole}`} className="flex items-center gap-2 rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-3 py-2">
                        <input type="checkbox" name="women_holes" value={hole} defaultChecked={setup.womenHoles.includes(hole)} className="h-4 w-4 rounded border-[#CFC6B7]" />
                        <span>Hole {hole}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="mt-4"><SubmitButton>Save Setup</SubmitButton></div>
          </form>
          <form action={saveUserScoredWinnersAction} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <input type="hidden" name="competition_id" value={competition.id} />
            <input type="hidden" name="tournament_id" value={tournamentId} />
            <input type="hidden" name="return_view" value="competitions" />
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Record Winners</div>
            <div className="mt-4 grid gap-4">
              {(setup.division === 'men' || setup.division === 'both') ? setup.menHoles.map((hole) => (
                <div key={`${competition.id}-winner-men-${hole}`}>
                  <label className={labelClassName()}>Men Hole {hole} winner</label>
                  <select name={`men_tournament_player_id_${hole}`} defaultValue={winnersByHole?.men?.[String(hole)]?.player_id ?? ''} className={fieldClassName()}>
                    <option value="">Select winner</option>
                    {activeRoster.map((player: any) => <option key={`${competition.id}-men-hole-${hole}-player-${player.id}`} value={player.id}>{playerOptionLabel(player)}</option>)}
                  </select>
                </div>
              )) : null}
              {(setup.division === 'women' || setup.division === 'both') ? setup.womenHoles.map((hole) => (
                <div key={`${competition.id}-winner-women-${hole}`}>
                  <label className={labelClassName()}>Women Hole {hole} winner</label>
                  <select name={`women_tournament_player_id_${hole}`} defaultValue={winnersByHole?.women?.[String(hole)]?.player_id ?? ''} className={fieldClassName()}>
                    <option value="">Select winner</option>
                    {activeRoster.map((player: any) => <option key={`${competition.id}-women-hole-${hole}-player-${player.id}`} value={player.id}>{playerOptionLabel(player)}</option>)}
                  </select>
                </div>
              )) : null}
            </div>
            <div className="mt-4"><SubmitButton>Save Winners</SubmitButton></div>
          </form>
        </div>
        ) : null}
        <BasicCompetitionActions competition={competition} tournamentId={tournamentId} deactivateAction={deactivateAction} removeAction={removeAction} />
      </AdminCard>
    )
  }

  const qualifiers = Array.isArray(config.qualifiers) ? config.qualifiers : []
  const winner = config.winner ?? null
  const sharedWinners = Array.isArray(config.winners) ? config.winners : []
  return (
    <AdminCard key={competition.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-lg font-black text-[#18341D]">{competition.name}</div>
          <div className="mt-1 text-sm text-[#5F655C]">User-Scored · {competition.is_active ? 'Active' : 'Inactive'}</div>
          <div className="mt-2 text-sm text-[#5F655C]">{summary}</div>
        </div>
        <div className="flex items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${competition.is_active ? 'bg-[#E5F5E8] text-[#1E6B34]' : 'bg-[#F1EEE6] text-[#5F655C]'}`}>{competition.is_active ? 'Active' : 'Inactive'}</span>
          <AdminButton type="button" variant="secondary" onClick={() => setIsOpen((current) => !current)}>
            {isOpen ? 'Collapse' : 'Manage Competition'}
          </AdminButton>
        </div>
      </div>
      {isOpen ? (
      <div className="mt-4 grid gap-5 xl:grid-cols-2">
        <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Qualifier Pool</div>
          <form action={addQualifierAction} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
            <input type="hidden" name="competition_id" value={competition.id} />
            <input type="hidden" name="tournament_id" value={tournamentId} />
            <input type="hidden" name="return_view" value="competitions" />
            <select name="tournament_player_id" defaultValue="" className={fieldClassName()}>
              <option value="" disabled>Select player</option>
              {activeRoster.map((player: any) => <option key={`${competition.id}-qualifier-${player.id}`} value={player.id}>{playerOptionLabel(player)}</option>)}
            </select>
            <AdminButton type="submit">Add Qualifier</AdminButton>
          </form>
          <div className="mt-4 grid gap-2">
            {qualifiers.length > 0 ? qualifiers.map((qualifier: any) => (
              <div key={`${competition.id}-qualifier-${qualifier.player_id}`} className="rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-black text-[#18341D]">{qualifier.name}</div>
                  <form action={removeQualifierAction}>
                    <input type="hidden" name="competition_id" value={competition.id} />
                    <input type="hidden" name="tournament_id" value={tournamentId} />
                    <input type="hidden" name="return_view" value="competitions" />
                    <input type="hidden" name="qualifier_player_id" value={qualifier.player_id} />
                    <AdminButton type="submit" variant="secondary" className="px-3 py-2 text-xs">Remove</AdminButton>
                  </form>
                </div>
              </div>
            )) : <div className="text-sm text-[#5F655C]">No qualifiers recorded yet.</div>}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Winner State</div>
          {competition.competition_key === 'hit_the_dozer' ? (
            <div className="mt-4 grid gap-2">
              {sharedWinners.length > 0 ? sharedWinners.map((winnerEntry: any, index: number) => (
                <div key={`${competition.id}-winner-${winnerEntry.player_id ?? index}`} className="rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-3 text-sm text-[#18341D]">
                  {winnerEntry.name ?? 'Player'}
                </div>
              )) : <div className="text-sm text-[#5F655C]">No shared winners recorded yet.</div>}
            </div>
          ) : (
            <>
              <div className="mt-4 rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-3 text-sm text-[#18341D]">
                Winner: {normalizeStoredWinner(winner)?.name ?? 'Pending'}
              </div>
              <div className="mt-4">
                <form action={pickRandomWinnerAction}>
                  <input type="hidden" name="competition_id" value={competition.id} />
                  <input type="hidden" name="tournament_id" value={tournamentId} />
                  <input type="hidden" name="return_view" value="competitions" />
                  <AdminButton type="submit">Pick Winner</AdminButton>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
      ) : null}
      <BasicCompetitionActions competition={competition} tournamentId={tournamentId} deactivateAction={deactivateAction} removeAction={removeAction} />
    </AdminCard>
  )
}

function PresetPicker({ onSelect }: { onSelect: (preset: CompetitionPreset) => void }) {
  const groups = [
    { key: 'main_scoring', label: 'Main Scoring' },
    { key: 'prize', label: 'Prize & User-Scored' },
    { key: 'advanced', label: 'Advanced' },
  ] as const

  return (
    <div className="space-y-6">
      {groups.map((group) => {
        const presets = COMPETITION_PRESETS.filter((preset) => presetGroupForKey(preset.key) === group.key)
        if (presets.length === 0) return null

        return (
          <div key={group.key}>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">{group.label}</div>
            <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {presets.map((preset) => (
                <article
                  key={preset.key}
                  className="rounded-[24px] border border-[#DDD4C5] bg-white p-5 text-left shadow-sm transition hover:border-[#21452A] hover:bg-[#FCFAF4]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Preset</div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] ${presetAvailabilityTone(preset.availability)}`}>
                        {presetAvailabilityLabel(preset.availability)}
                      </span>
                      {preset.key === 'custom_competition' ? <FieldHelp text={FIELD_HELP.customCompetition} label="Custom Competition help" /> : null}
                    </div>
                  </div>
                  <div className="mt-2 text-xl font-black text-[#18341D]">{preset.title}</div>
                  <div className="mt-2 text-sm leading-6 text-[#5F655C]">{preset.description}</div>
                  <div className="mt-3 text-sm leading-6 text-[#5F655C]">{preset.availabilityNote}</div>
                  <div className="mt-4">
                    <AdminButton
                      type="button"
                      variant="secondary"
                      onClick={() => onSelect(preset)}
                      disabled={!isPresetSelectable(preset)}
                    >
                      {isPresetSelectable(preset) ? 'Choose this preset' : preset.availability === 'setup_only' ? 'Setup only' : 'Coming soon'}
                    </AdminButton>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function TournamentCompetitionsBuilder({
  tournamentId,
  competitions,
  eventAddOns,
  tournament,
  roster,
  strokeCompetitionResults = [],
  matchPlayMatches = [],
  legacyEventAddOnsRedirect = false,
  createAction,
  updateAction,
  createMatchPlayMatchAction,
  generateBracketAction,
  overrideBracketWinnerAction,
  removeMatchAction,
  saveUserScoredSetupAction,
  saveUserScoredWinnersAction,
  addQualifierAction,
  removeQualifierAction,
  pickRandomWinnerAction,
  deactivateAction,
  removeAction,
}: {
  tournamentId: string
  competitions: TournamentCompetition[]
  eventAddOns: TournamentEventAddOn[]
  tournament: { event_template?: string | null; course_name?: string | null }
  roster: any[]
  strokeCompetitionResults?: StrokeCompetitionResultSection[]
  matchPlayMatches?: TournamentMatch[]
  legacyEventAddOnsRedirect?: boolean
  createAction: (formData: FormData) => Promise<void>
  updateAction: (formData: FormData) => Promise<void>
  createMatchPlayMatchAction: (formData: FormData) => Promise<void>
  generateBracketAction: (formData: FormData) => Promise<void>
  overrideBracketWinnerAction: (formData: FormData) => Promise<void>
  removeMatchAction: (formData: FormData) => Promise<void>
  saveUserScoredSetupAction: (formData: FormData) => Promise<void>
  saveUserScoredWinnersAction: (formData: FormData) => Promise<void>
  addQualifierAction: (formData: FormData) => Promise<void>
  removeQualifierAction: (formData: FormData) => Promise<void>
  pickRandomWinnerAction: (formData: FormData) => Promise<void>
  deactivateAction: (formData: FormData) => Promise<void>
  removeAction: (formData: FormData) => Promise<void>
}) {
  const searchParams = useSearchParams()
  const [showCreate, setShowCreate] = useState(competitions.length === 0)
  const [selectedPreset, setSelectedPreset] = useState<CompetitionPreset | null>(null)
  const openCompetitionId = searchParams.get('open_competition') || ''
  const addOnByKey = useMemo(() => new Map(eventAddOns.map((addOn) => [addOn.add_on_type, addOn])), [eventAddOns])
  const strokeResultByCompetitionId = useMemo(
    () => new Map(strokeCompetitionResults.map((section) => [section.competitionId, section])),
    [strokeCompetitionResults],
  )
  const userScoredCompetitions = useMemo(
    () => competitions.filter((competition) => competition.scoring_format === 'user_scored' && isManagedUserScoredCompetition(competition.competition_key)),
    [competitions],
  )
  const standardCompetitions = useMemo(
    () => competitions.filter((competition) => !(competition.scoring_format === 'user_scored' && isManagedUserScoredCompetition(competition.competition_key))),
    [competitions],
  )

  return (
    <div className="space-y-5">
      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Competitions</div>
            <div className="mt-2 text-2xl font-black text-[#18341D]">Competition Builder</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Define the scoring competitions this tournament will run, from the main gross board to side games and match-play containers.
            </div>
            {legacyEventAddOnsRedirect ? (
              <div className="mt-3 rounded-2xl border border-[#E1D9CA] bg-[#FAF7F0] px-4 py-3 text-sm leading-6 text-[#5F655C]">
                Prize contests are now managed under Competitions.
              </div>
            ) : null}
          </div>
          <AdminButton
            type="button"
            variant="secondary"
            onClick={() => {
              setShowCreate((current) => !current)
              setSelectedPreset(null)
            }}
          >
            {showCreate ? 'Hide Add Competition' : 'Add Competition'}
          </AdminButton>
        </div>
      </AdminCard>

      {showCreate ? (
        selectedPreset ? (
          <AdminCard>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Add Competition</div>
                <div className="mt-2 text-xl font-black text-[#18341D]">{selectedPreset.title}</div>
                <div className="mt-2 text-sm leading-6 text-[#5F655C]">{selectedPreset.description}</div>
              </div>
              <AdminButton type="button" variant="secondary" onClick={() => setSelectedPreset(null)}>
                Back to Presets
              </AdminButton>
            </div>
            <form action={createAction} className="mt-5">
              <input type="hidden" name="tournament_id" value={tournamentId} />
              <input type="hidden" name="return_view" value="competitions" />
              <input type="hidden" name="competition_key" value={selectedPreset.draft.competition_key ?? selectedPreset.key} />
              <input type="hidden" name="config_json" value={JSON.stringify(selectedPreset.draft.config_json ?? {})} />
              <CompetitionPresetCreateFields preset={selectedPreset} />
              {isManagedUserScoredPreset(selectedPreset) || isManagedMatchPlayPreset(selectedPreset) ? (
                <div className="rounded-3xl border border-[#E1D9CA] bg-[#FCFBF7] px-5 py-5">
                  <div className="text-sm font-semibold text-[#21452A]">Dedicated competition editor</div>
                  <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                    {isManagedMatchPlayPreset(selectedPreset)
                      ? 'This match play competition uses its own manager inside Competitions. Create it first, then manage matches, handicaps, and bracket flow from the dedicated card.'
                      : 'This prize contest uses its own setup and results editor inside Competitions. Create it first, then manage holes, qualifiers, and winners from the dedicated card.'}
                  </div>
                </div>
              ) : (
                <CompetitionFormFields draft={selectedPreset.draft} hideScoringFormatByDefault />
              )}
              <div className="mt-5 flex flex-wrap gap-3">
                <SubmitButton>{isManagedUserScoredPreset(selectedPreset) || isManagedMatchPlayPreset(selectedPreset) ? 'Create Competition and Open Editor' : 'Create Competition'}</SubmitButton>
              </div>
            </form>
          </AdminCard>
        ) : (
          <AdminCard>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Add Competition</div>
            <div className="mt-2 text-xl font-black text-[#18341D]">Choose a competition preset</div>
            <div className="mt-2 inline-flex items-start text-sm leading-6 text-[#5F655C]">
              <span>Start with a preset card. The builder will open with the most common settings already filled in.</span>
              <FieldHelp text={FIELD_HELP.presetChooser} label="Preset chooser help" />
            </div>
            <div className="mt-5">
              <PresetPicker onSelect={setSelectedPreset} />
            </div>
          </AdminCard>
        )
      ) : null}

      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Main Scoring Competitions</div>
            <div className="mt-2 text-xl font-black text-[#18341D]">Main scoring competitions appear first.</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Manage the tournament’s primary stroke, points, and match-style competition definitions here.
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-4">
          {standardCompetitions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
              No main scoring competitions have been added yet.
            </div>
          ) : (
            standardCompetitions.map((competition) => (
              isManagedMatchPlayCompetition(competition.competition_key) ? (
                <MatchPlayCompetitionCard
                  key={competition.id}
                  competition={competition}
                  tournamentId={tournamentId}
                  roster={roster}
                  matches={matchPlayMatches}
                  createMatchAction={createMatchPlayMatchAction}
                  generateBracketAction={generateBracketAction}
                  overrideBracketWinnerAction={overrideBracketWinnerAction}
                  removeMatchAction={removeMatchAction}
                  deactivateAction={deactivateAction}
                  removeAction={removeAction}
                />
              ) : (
              <AdminCard key={competition.id}>
                {(() => {
                  const workflowStatus = getCompetitionWorkflowStatus(competition)
                  const strokePreview = strokeResultByCompetitionId.get(competition.id)
                  const leader = strokePreview?.rows?.[0]
                  return (
                    <>
                      <div className="mb-4 flex flex-wrap items-center gap-3">
                        <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${workflowStatus.tone}`}>
                          {workflowStatus.label}
                        </span>
                        <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${competition.is_active ? 'bg-[#E5F5E8] text-[#1E6B34]' : 'bg-[#F1EEE6] text-[#5F655C]'}`}>
                          {competition.is_active ? 'Active' : 'Inactive'}
                        </span>
                        <span className="text-sm text-[#5F655C]">{workflowStatus.note}</span>
                      </div>
                      <CompetitionSummary competition={competition} />
                      <div className="mt-3 rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-3 text-sm text-[#5F655C]">
                        {strokePreview
                          ? strokePreview.state === 'ready' && leader
                            ? `Leader: ${leader.name} · ${leader.total}`
                            : strokePreview.message
                          : 'No scores yet'}
                      </div>
                    </>
                  )
                })()}
                <details className="mt-4 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
                  <summary className="cursor-pointer list-none text-sm font-semibold text-[#21452A]">Edit Competition</summary>
                  <form action={updateAction} className="mt-4">
                    <input type="hidden" name="competition_id" value={competition.id} />
                    <input type="hidden" name="competition_key" value={competition.competition_key} />
                    <input type="hidden" name="tournament_id" value={tournamentId} />
                    <input type="hidden" name="return_view" value="competitions" />
                    <CompetitionFormFields competition={competition} draft={draftFromCompetition(competition)} hideScoringFormatByDefault />
                    <div className="mt-5 flex flex-wrap gap-3">
                      <SubmitButton>Save Competition</SubmitButton>
                    </div>
                  </form>
                </details>
                <div className="mt-4 flex flex-wrap gap-3">
                  <form action={deactivateAction}>
                    <input type="hidden" name="competition_id" value={competition.id} />
                    <input type="hidden" name="tournament_id" value={tournamentId} />
                    <input type="hidden" name="return_view" value="competitions" />
                    <AdminButton type="submit" variant="secondary">
                      {competition.is_active ? 'Deactivate Competition' : 'Keep Inactive'}
                    </AdminButton>
                  </form>
                  <form action={removeAction}>
                    <input type="hidden" name="competition_id" value={competition.id} />
                    <input type="hidden" name="tournament_id" value={tournamentId} />
                    <input type="hidden" name="return_view" value="competitions" />
                    <ConfirmSubmitButton
                      type="submit"
                      variant="danger"
                      confirmMessage="Remove this competition? This will remove the competition setup from this tournament. This cannot be undone."
                    >
                      Remove Competition
                    </ConfirmSubmitButton>
                  </form>
                </div>
              </AdminCard>
              )
            ))
          )}
        </div>
      </AdminCard>

      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Prize & User-Scored Competitions</div>
            <div className="mt-2 text-xl font-black text-[#18341D]">Prize contests are managed here in Competitions.</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Configure setup, qualifiers, winners, and user-scored results from this section.
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-4">
          {userScoredCompetitions.length > 0 ? userScoredCompetitions.map((competition) => (
            <UserScoredCompetitionCard
              key={competition.id}
              competition={competition}
              fallbackAddOn={addOnByKey.get(competition.competition_key as TournamentAddOnType) ?? null}
              isInitiallyOpen={competition.id === openCompetitionId}
              tournamentId={tournamentId}
              tournament={tournament}
              roster={roster}
              saveUserScoredSetupAction={saveUserScoredSetupAction}
              saveUserScoredWinnersAction={saveUserScoredWinnersAction}
              addQualifierAction={addQualifierAction}
              removeQualifierAction={removeQualifierAction}
              pickRandomWinnerAction={pickRandomWinnerAction}
              deactivateAction={deactivateAction}
              removeAction={removeAction}
            />
          )) : (
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
              No prize competitions have been added yet.
            </div>
          )}
        </div>
      </AdminCard>
    </div>
  )
}
