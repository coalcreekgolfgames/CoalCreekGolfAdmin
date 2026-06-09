'use client'

import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { ConfirmSubmitButton } from '@/components/ConfirmSubmitButton'
import { SearchableEntityPicker } from '@/components/tournaments/SearchableEntityPicker'
import { formatTournamentFormat, isMatchPlayTournamentFormat } from '@/lib/tournamentFormats'
import type { BirdiePotResultsSummary, TournamentEventAddOn } from '@/lib/queries/admin'
import {
  PAID_TOURNAMENT_ADD_ON_TYPES,
  TOURNAMENT_ADD_ON_DEFINITIONS,
  TOURNAMENT_ADD_ON_ORDER,
  allowedDivisionsForTournament,
  formatTournamentAddOnDivision,
  normalizeTournamentAddOnDivision,
  normalizeTournamentFieldType,
  parThreeHolesForCourse,
  resolveClosestToPinSetup,
  resolveLongestDriveSetup,
  supportsDivisionSelection,
  type TournamentAddOnType,
} from '@/lib/tournaments/add-ons'
import {
  applyDefaultCrossCardAssignmentsAction,
  assignSelectedPlayersAction,
  buildIndividualTeeTimesAction,
  bulkBuildSelectedTeeSheetAction,
  bulkCreateTeamsFromSelectedAction,
  deleteIndividualPlayGroupAction,
  deleteTournamentAction,
  deleteTournamentPairingAction,
  deleteTournamentTeamAction,
  saveCrossCardAssignmentsAction,
  deleteTournamentAddOnQualifierAction,
  deleteTournamentAddOnWinnerAction,
  drawTournamentAddOnWinnerAction,
  saveIndividualPlayGroupAction,
  saveTournamentAddOnQualifierAction,
  saveTournamentAddOnWinnerAction,
  saveTournamentEventAddOnAction,
  saveTournamentPairingAction,
  saveTournamentTeamAction,
  updateTournamentBasicsAction,
  updateTournamentDetailsAction,
  updateTournamentScoringAction,
} from '@/app/tournaments/[id]/actions'
import {
  addPlayerToTournamentAction,
  addPlayerToPaidEventAddOnAction,
  bulkUpdateTournamentPlayersAction,
  createManualPlayerToTournamentAction,
  removePlayerFromPaidEventAddOnAction,
  updateTournamentPlayerProfileAction,
} from '@/app/tournaments/[id]/players/actions'

type Props = {
  data: any
  view: string
  rosterTab?: string
  showNav?: boolean
  playersAddOnly?: boolean
  hidePlayerManagementTools?: boolean
  initialOpenAddOnType?: TournamentAddOnType | null
  initialOpenAddOnPanel?: 'setup' | 'winner' | 'eligible' | null
}

const HOLES = Array.from({ length: 18 }, (_, index) => index + 1)
const MEMBER_STATUS_OPTIONS = [
  { value: 'member', label: 'Member' },
  { value: 'guest', label: 'Guest' },
  { value: 'sub', label: 'Sub' },
  { value: 'league', label: 'League' },
]
const DEFAULT_TOURNAMENT_COURSE = 'Coal Creek Golf Resort'
const STABLEFORD_SCORE_PRESET_OPTIONS = [
  { value: 'standard', label: 'Standard Stableford' },
  { value: 'net', label: 'Net Stableford' },
  { value: 'modified', label: 'Modified Stableford' },
] as const
const SPECIAL_HOLE_NUMBER = 6
const STANDARD_STABLEFORD_BREAKDOWN = [
  { label: 'Condor or better', points: 6 },
  { label: 'Albatross', points: 5 },
  { label: 'Eagle', points: 4 },
  { label: 'Birdie', points: 3 },
  { label: 'Par', points: 2 },
  { label: 'Bogey', points: 1 },
  { label: 'Double bogey or worse', points: 0 },
] as const
const MODIFIED_STABLEFORD_BREAKDOWN = [
  { label: 'Albatross', points: 4 },
  { label: 'Eagle', points: 3 },
  { label: 'Birdie', points: 2 },
  { label: 'Par', points: 1 },
  { label: 'Bogey', points: 0 },
  { label: 'More than bogey', points: -1 },
] as const

type StablefordModeOption = typeof STABLEFORD_SCORE_PRESET_OPTIONS[number]['value']

function fmtRange(startDate: string | null | undefined, endDate: string | null | undefined) {
  if (!startDate && !endDate) return '-'
  if (startDate === endDate) return startDate
  return `${startDate ?? '-'} to ${endDate ?? '-'}`
}

function fmtFormat(value: string) {
  return formatTournamentFormat(value)
}

function fmtScoringFormat(value: string | null | undefined) {
  return value === 'stableford' ? 'Stableford' : 'Stroke Play'
}

function fmtStablefordMode(value: string | null | undefined) {
  if (value === 'net') return 'Net'
  if (value === 'modified') return 'Modified'
  return 'Standard'
}

function normalizeStablefordMode(value: string | null | undefined): StablefordModeOption {
  if (value === 'net' || value === 'modified') return value
  return 'standard'
}

function fmtScorePreset(value: StablefordModeOption) {
  if (value === 'net') return 'Net Stableford'
  if (value === 'modified') return 'Modified Stableford'
  return 'Standard Stableford'
}

function stablefordScoreBreakdown(value: StablefordModeOption) {
  return value === 'modified' ? MODIFIED_STABLEFORD_BREAKDOWN : STANDARD_STABLEFORD_BREAKDOWN
}

function stablefordScorePresetNote(value: StablefordModeOption) {
  if (value === 'net') return 'Uses net score after handicap strokes.'
  if (value === 'modified') return 'Uses the existing club default modified scoring values.'
  return 'Uses the standard Stableford point scale.'
}

function fmtTemplate(value: string) {
  const map: Record<string, string> = {
    standard_tournament: 'Standard Tournament',
    mens_night: "Men's Night",
    ladies_night: "Ladies' Night",
    mixed_night: 'Mixed Night',
    league_night: 'League Night',
    stableford_7_day: '7-Day Stableford',
  }
  return map[value] ?? value
}

function fmtStartMode(value: string) {
  return value === 'shotgun_start' ? 'Shotgun Start' : 'Sequential'
}

function fmtCurrency(value: number | string | null | undefined) {
  const numeric = typeof value === 'number' ? value : Number(value ?? 0)
  if (!Number.isFinite(numeric)) return '$0.00'
  return `$${numeric.toFixed(2)}`
}

function fmtTime(value: string | null | undefined) {
  return value ? String(value).slice(0, 5) : 'No tee time'
}

function fmtDisplayTime(value: string | null | undefined) {
  if (!value) return 'No tee time'
  const raw = String(value).slice(0, 5)
  const [hourText, minute = '00'] = raw.split(':')
  const hour = Number(hourText)
  if (Number.isNaN(hour)) return raw
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const normalizedHour = hour % 12 || 12
  return `${normalizedHour}:${minute} ${suffix}`
}

function looksLikeUuid(value: string | null | undefined) {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
}

function cleanPlayerName(value: string | null | undefined) {
  const trimmed = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  if (!trimmed || looksLikeUuid(trimmed)) return null
  return trimmed
}

function fullNameFromParts(entity: any) {
  return cleanPlayerName(`${entity?.first_name ?? ''} ${entity?.last_name ?? ''}`)
}

function playerName(playerOrProfile: any) {
  const player = playerOrProfile ?? {}
  const profile = player.profile ?? player.profiles ?? player

  return (
    cleanPlayerName(player.display_name) ??
    cleanPlayerName(player.guest_name) ??
    cleanPlayerName(profile?.display_name) ??
    fullNameFromParts(profile) ??
    cleanPlayerName(profile?.email) ??
    fullNameFromParts(player) ??
    'Guest Player'
  )
}

function splitDisplayName(name: string | null | undefined) {
  const normalized = cleanPlayerName(name) ?? ''
  if (!normalized) return { firstName: '', lastName: '' }
  const parts = normalized.split(' ').filter(Boolean)
  if (parts.length <= 1) return { firstName: normalized, lastName: '' }
  return {
    firstName: parts[0] ?? '',
    lastName: parts.slice(1).join(' '),
  }
}

function birdiePotPlayerName(player: any) {
  return playerName(player)
}

function eventAddOnLabel(type: TournamentAddOnType) {
  return TOURNAMENT_ADD_ON_DEFINITIONS[type].label
}

function eventAddOnHoles(addOn: TournamentEventAddOn | null | undefined) {
  const raw = addOn?.config_json?.hole_numbers
  if (!Array.isArray(raw)) return ''
  return raw.join(', ')
}

function eventAddOnTarget(addOn: TournamentEventAddOn | null | undefined) {
  return typeof addOn?.config_json?.target_description === 'string'
    ? addOn.config_json.target_description
    : ''
}

function eventAddOnDivision(addOn: TournamentEventAddOn | null | undefined, tournament: any) {
  return normalizeTournamentAddOnDivision(addOn?.config_json?.division, normalizeTournamentFieldType(tournament.event_template))
}

function eventAddOnLongestDriveSetup(addOn: TournamentEventAddOn | null | undefined, tournament: any) {
  return resolveLongestDriveSetup(addOn?.config_json ?? null, normalizeTournamentFieldType(tournament.event_template))
}

function eventAddOnClosestToPinSetup(addOn: TournamentEventAddOn | null | undefined, tournament: any) {
  return resolveClosestToPinSetup(addOn?.config_json ?? null, normalizeTournamentFieldType(tournament.event_template))
}

function normalizeSimpleAddOnWinner(value: any) {
  if (!value || typeof value !== 'object') return null
  const playerId = typeof value.player_id === 'string' && value.player_id.trim() ? value.player_id.trim() : null
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : null
  const hole = Number.isInteger(Number(value.hole)) ? Number(value.hole) : null
  const recordedAt = typeof value.recorded_at === 'string' && value.recorded_at.trim() ? value.recorded_at.trim() : null
  if (!playerId && !name && !hole && !recordedAt) return null
  return { playerId, name, hole, recordedAt }
}

function normalizeSimpleAddOnWinnersByHole(value: any) {
  const result: Record<'men' | 'women', Record<number, NonNullable<ReturnType<typeof normalizeSimpleAddOnWinner>>>> = {
    men: {},
    women: {},
  }

  for (const side of ['men', 'women'] as const) {
    const sideEntries = value?.[side]
    if (!sideEntries || typeof sideEntries !== 'object') continue

    for (const [holeKey, rawWinner] of Object.entries(sideEntries)) {
      const hole = Number(holeKey)
      if (!Number.isInteger(hole) || hole < 1 || hole > 18) continue
      const winner = normalizeSimpleAddOnWinner(rawWinner)
      if (!winner) continue
      result[side][hole] = {
        ...winner,
        hole: winner.hole ?? hole,
      }
    }
  }

  return result
}

function eventAddOnStoredWinners(addOn: TournamentEventAddOn | null | undefined, tournament: any) {
  const fieldType = normalizeTournamentFieldType(tournament.event_template)
  const division = eventAddOnDivision(addOn, tournament)
  const rawWinners = addOn?.config_json?.winners ?? {}
  let men = normalizeSimpleAddOnWinner(rawWinners.men)
  let women = normalizeSimpleAddOnWinner(rawWinners.women)

  for (const legacyWinner of addOn?.winners ?? []) {
    const legacyDivision = legacyWinner?.metadata_json?.division
    const legacyWinnerHole = Number.isInteger(Number(legacyWinner?.metadata_json?.hole))
      ? Number(legacyWinner?.metadata_json?.hole)
      : null
    const nextWinner = {
      playerId: legacyWinner.tournament_player_id ?? null,
      name: birdiePotPlayerName(legacyWinner),
      hole: legacyWinnerHole,
      recordedAt: legacyWinner.created_at ?? null,
    }

    if (legacyDivision === 'women' && !women) {
      women = nextWinner
      continue
    }

    if (legacyDivision === 'men' && !men) {
      men = nextWinner
      continue
    }

    if (!men && division !== 'women') {
      men = nextWinner
      continue
    }

    if (!women && division !== 'men') {
      women = nextWinner
    }
  }

  return { men, women }
}

function eventAddOnStoredWinnersByHole(addOn: TournamentEventAddOn | null | undefined, tournament: any) {
  const setup = eventAddOnClosestToPinSetup(addOn, tournament)
  const winnersByHole = normalizeSimpleAddOnWinnersByHole(addOn?.config_json?.winners_by_hole)
  const legacyDivisionWinners = eventAddOnStoredWinners(addOn, tournament)

  const seedLegacyWinner = (
    side: 'men' | 'women',
    holes: number[],
    winner: ReturnType<typeof normalizeSimpleAddOnWinner>,
  ) => {
    if (!winner) return
    const preferredHole = winner.hole && holes.includes(winner.hole) ? winner.hole : holes[0]
    if (!preferredHole) return
    if (!winnersByHole[side][preferredHole]) {
      winnersByHole[side][preferredHole] = {
        ...winner,
        hole: preferredHole,
      }
    }
  }

  seedLegacyWinner('men', setup.menHoles, legacyDivisionWinners.men)
  seedLegacyWinner('women', setup.womenHoles, legacyDivisionWinners.women)

  return winnersByHole
}

function winnerNameLabel(winner: ReturnType<typeof normalizeSimpleAddOnWinner>) {
  return winner?.name ?? 'Pending'
}

function normalizeConfigPersonEntry(value: any) {
  if (!value || typeof value !== 'object') return null
  const playerId = typeof value.player_id === 'string' && value.player_id.trim() ? value.player_id.trim() : null
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : null
  const recordedAt = typeof value.recorded_at === 'string' && value.recorded_at.trim() ? value.recorded_at.trim() : null
  if (!playerId && !name && !recordedAt) return null
  return { playerId, name, recordedAt }
}

function eventAddOnWorkflowQualifiers(addOn: TournamentEventAddOn | null | undefined) {
  const storedQualifiers = Array.isArray(addOn?.config_json?.qualifiers)
    ? addOn.config_json.qualifiers
        .map((value: any) => normalizeConfigPersonEntry(value))
        .filter((value): value is NonNullable<ReturnType<typeof normalizeConfigPersonEntry>> => Boolean(value))
    : []

  if (storedQualifiers.length > 0) {
    return storedQualifiers.map((qualifier, index) => ({
      id: qualifier.playerId ?? `stored-qualifier-${index}`,
      tournament_player_id: qualifier.playerId ?? null,
      name: qualifier.name ?? 'Player',
      recorded_at: qualifier.recordedAt ?? null,
    }))
  }

  return (addOn?.qualifiers ?? []).map((qualifier) => ({
    id: qualifier.id,
    tournament_player_id: qualifier.tournament_player_id,
    name: birdiePotPlayerName(qualifier),
    recorded_at: qualifier.created_at ?? null,
  }))
}

function eventAddOnWorkflowWinner(addOn: TournamentEventAddOn | null | undefined) {
  const storedWinner = normalizeConfigPersonEntry(addOn?.config_json?.winner)
  if (storedWinner) {
    return {
      playerId: storedWinner.playerId,
      name: storedWinner.name ?? 'Player',
      recordedAt: storedWinner.recordedAt ?? null,
      pickedFromCount: Number.isInteger(Number(addOn?.config_json?.winner?.picked_from_count))
        ? Number(addOn?.config_json?.winner?.picked_from_count)
        : null,
    }
  }

  const winner = addOn?.winners?.[0]
  if (!winner) return null
  return {
    playerId: winner.tournament_player_id,
    name: birdiePotPlayerName(winner),
    recordedAt: winner.created_at ?? null,
    pickedFromCount: null,
  }
}

function eventAddOnWorkflowShareWinners(addOn: TournamentEventAddOn | null | undefined) {
  const storedWinners = Array.isArray(addOn?.config_json?.winners)
    ? addOn.config_json.winners
        .map((value: any) => normalizeConfigPersonEntry(value))
        .filter((value): value is NonNullable<ReturnType<typeof normalizeConfigPersonEntry>> => Boolean(value))
    : []

  if (storedWinners.length > 0) {
    return storedWinners.map((winner) => ({
      playerId: winner.playerId ?? null,
      name: winner.name ?? 'Player',
      recordedAt: winner.recordedAt ?? null,
    }))
  }

  return []
}

function eventAddOnWinnerSummary(addOn: TournamentEventAddOn | null | undefined, addOnType: TournamentAddOnType, tournament: any) {
  if (addOnType !== 'longest_drive' && addOnType !== 'closest_to_pin_prize' && addOnType !== 'closest_to_pin_pot') {
    if (addOnType === 'ball_in_sand' || addOnType === 'ball_in_water') {
      return eventAddOnWorkflowWinner(addOn)?.name ?? 'Pending'
    }
    if (addOnType === 'hit_the_dozer') {
      const winners = eventAddOnWorkflowShareWinners(addOn)
      return winners.length > 0 ? `${winners.length} sharing pot` : 'Pending'
    }
    return addOn?.winners?.length ? `${addOn.winners.length} recorded` : 'Pending'
  }

  if (addOnType === 'longest_drive') {
    const division = eventAddOnDivision(addOn, tournament)
    const setup = eventAddOnLongestDriveSetup(addOn, tournament)
    const winners = eventAddOnStoredWinners(addOn, tournament)
    const menLabel = `Men: ${setup.menHole ? `Hole ${setup.menHole}` : 'Hole Pending'}, Winner: ${winnerNameLabel(winners.men)}`
    const womenLabel = `Women: ${setup.womenHole ? `Hole ${setup.womenHole}` : 'Hole Pending'}, Winner: ${winnerNameLabel(winners.women)}`

    if (division === 'men') return menLabel
    if (division === 'women') return womenLabel
    return `${menLabel} / ${womenLabel}`
  }

  const division = eventAddOnDivision(addOn, tournament)
  const setup = eventAddOnClosestToPinSetup(addOn, tournament)
  const winnersByHole = eventAddOnStoredWinnersByHole(addOn, tournament)
  const formatDivisionSummary = (side: 'men' | 'women', holes: number[]) => {
    const sideLabel = side === 'men' ? 'Men' : 'Women'
    if (holes.length === 0) return `${sideLabel}: Hole Pending, Winner: Pending`
    const parts = holes.map((hole) => `Hole ${hole}, Winner: ${winnerNameLabel(winnersByHole[side][hole])}`)
    return `${sideLabel}: ${parts.join(' · ')}`
  }

  if (division === 'men') return formatDivisionSummary('men', setup.menHoles)
  if (division === 'women') return formatDivisionSummary('women', setup.womenHoles)
  return `${formatDivisionSummary('men', setup.menHoles)} / ${formatDivisionSummary('women', setup.womenHoles)}`
}

function tournamentPlayerWinnerLabel(player: any) {
  return playerName(player)
}

function tournamentPlayerEligibleDetail(player: any) {
  const details = [player?.profile?.flight, player?.profile?.member_status].filter(Boolean)
  return details.length > 0 ? details.join(' - ') : 'Tournament player'
}

function eventAddOnHoleSummary(addOn: TournamentEventAddOn | null | undefined, addOnType: TournamentAddOnType, tournament: any) {
  if (addOnType === 'longest_drive') {
    const setup = eventAddOnLongestDriveSetup(addOn, tournament)
    if (setup.division === 'men') return setup.menHole ? `Men: Hole ${setup.menHole}` : 'Men hole not set'
    if (setup.division === 'women') return setup.womenHole ? `Women: Hole ${setup.womenHole}` : 'Women hole not set'

    return [
      setup.menHole ? `Men: Hole ${setup.menHole}` : 'Men hole not set',
      setup.womenHole ? `Women: Hole ${setup.womenHole}` : 'Women hole not set',
    ].join(' - ')
  }

  if (addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot') {
    const setup = eventAddOnClosestToPinSetup(addOn, tournament)
    const menLabel = setup.menHoles.length > 0 ? `Men: Hole${setup.menHoles.length === 1 ? '' : 's'} ${setup.menHoles.join(', ')}` : 'Men holes not set'
    const womenLabel = setup.womenHoles.length > 0 ? `Women: Hole${setup.womenHoles.length === 1 ? '' : 's'} ${setup.womenHoles.join(', ')}` : 'Women holes not set'
    if (setup.division === 'men') return menLabel
    if (setup.division === 'women') return womenLabel
    return `${menLabel} / ${womenLabel}`
  }

  const holes = eventAddOnHoles(addOn)
  if (!holes) return 'Hole not set'
  const holeCount = Array.isArray(addOn?.config_json?.hole_numbers) ? addOn.config_json.hole_numbers.length : 0
  return holeCount > 1 ? `${holeCount} holes selected` : `Hole ${holes} selected`
}

function shortEventAddOnDescription(addOnType: TournamentAddOnType) {
  if (addOnType === 'birdie_pot') return 'Paid entry birdie pool with score-detected results.'
  if (addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot') {
    return 'Choose one or two par 3 holes and configure whether the prize is for Men, Women, or both.'
  }
  if (addOnType === 'longest_drive') {
    return 'Choose who is eligible and select the Longest Drive hole for each division.'
  }
  if (addOnType === 'ball_in_sand') return 'Track bunker qualifiers and then draw or record the winner.'
  if (addOnType === 'ball_in_water') return 'Track water-ball qualifiers and then draw or record the winner.'
  return 'Track paid qualifiers and draw or record the winner.'
}

function joinStatusParts(parts: Array<string | null | false | undefined>) {
  return parts.filter(Boolean).join(' - ')
}

function eventAddOnStatusSummary(params: {
  addOn: TournamentEventAddOn | null
  addOnType: TournamentAddOnType
  tournament: any
  activeEntryCount: number
  winnersCount: number
}) {
  const { addOn, addOnType, tournament, activeEntryCount, winnersCount } = params
  if (!addOn?.enabled) return 'Not configured'

  const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]
  const division = supportsDivisionSelection(addOnType) ? formatTournamentAddOnDivision(eventAddOnDivision(addOn, tournament)) : null
  const holeSummary = eventAddOnHoleSummary(addOn, addOnType, tournament)

  if (addOnType === 'birdie_pot') {
    const holes = eventAddOnHoles(addOn)
    return joinStatusParts([
      'Enabled',
      addOn.buy_in_amount ? fmtCurrency(addOn.buy_in_amount) : null,
      holes ? `${addOn.config_json?.hole_numbers?.length ?? 0} holes` : null,
    ])
  }

  if (addOnType === 'longest_drive' || addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot') {
    return joinStatusParts([
      'Enabled',
      holeSummary,
      `Winner: ${eventAddOnWinnerSummary(addOn, addOnType, tournament)}`,
    ])
  }

  if (addOnType === 'ball_in_sand' || addOnType === 'ball_in_water') {
    const qualifiers = eventAddOnWorkflowQualifiers(addOn)
    const winner = eventAddOnWorkflowWinner(addOn)
    return joinStatusParts([
      `${qualifiers.length} qualified`,
      `Winner: ${winner?.name ?? 'Pending'}`,
    ])
  }

  if (addOnType === 'hit_the_dozer') {
    const winners = eventAddOnWorkflowShareWinners(addOn)
    return winners.length > 0 ? `${winners.length} winners sharing pot` : 'No dozer winners recorded yet'
  }

  return joinStatusParts([
    'Enabled',
    division,
    holeSummary,
    activeEntryCount > 0 && definition.paidEntry ? `${activeEntryCount} entries` : null,
    winnersCount > 0 ? `${winnersCount} winner${winnersCount === 1 ? '' : 's'} recorded` : null,
  ])
}

function memberNames(members: any[]) {
  const names = members.map((member) => playerName(member)).filter(Boolean)
  return names.length > 0 ? names.join(', ') : 'No players assigned.'
}

function assignmentSummary(player: any) {
  return player.isAssigned ? player.assignmentLabel ?? 'Assigned' : 'Unassigned'
}

function normalizeRosterPlayer(player: any, overrides?: Record<string, any>) {
  return {
    ...player,
    ...overrides,
    profile: overrides?.profile ?? player.profile ?? null,
    user_id: overrides?.user_id ?? player.user_id ?? player.id,
    is_active: overrides?.is_active ?? player.is_active ?? true,
    isAssigned: overrides?.isAssigned ?? player.isAssigned ?? false,
    assignmentLabel: overrides?.assignmentLabel ?? player.assignmentLabel ?? null,
  }
}

function compactBadge(label: string, tone: 'neutral' | 'success' | 'warning' | 'info' | 'danger' = 'neutral') {
  const styles: Record<string, string> = {
    neutral: 'bg-[#F1ECE3] text-[#786F61]',
    success: 'bg-[#E8F3E9] text-[#1E6B34]',
    warning: 'bg-[#FFF4E5] text-[#9A651F]',
    info: 'bg-[#EEF2FF] text-[#2E4B9A]',
    danger: 'bg-[#FFF1F3] text-[#B42318]',
  }

  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold leading-none ${styles[tone]}`}>{label}</span>
}

function PlayerMiniCard({
  name,
  primaryBadge,
  secondaryBadge,
  detail,
  selected = false,
  onOpen,
}: {
  name: string
  primaryBadge?: ReactNode
  secondaryBadge?: ReactNode
  detail: string
  selected?: boolean
  onOpen?: () => void
}) {
  return (
    <div
      className={`min-w-0 rounded-xl border px-3 py-2 text-left shadow-sm ${
        selected
          ? 'border-[#18341D] bg-[#F3F7F1]'
          : 'border-[#E1D9CA] bg-white'
      }`}
    >
      <button type="button" onClick={onOpen} className="block w-full min-w-0 text-left">
          <div className="flex items-center justify-between gap-2">
            <div className="truncate text-sm font-black text-[#18341D]">{name}</div>
            <div className="shrink-0">{primaryBadge}</div>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <div className="truncate text-xs text-[#5F655C]">{detail}</div>
            <div className="shrink-0">{secondaryBadge}</div>
          </div>
      </button>
    </div>
  )
}

function GroupedPlayerCardRow({
  players,
  detailBuilder,
  onOpenPlayer,
  selectedUserId,
  renderEditor,
}: {
  players: any[]
  detailBuilder?: (player: any) => string
  onOpenPlayer?: (player: any) => void
  selectedUserId?: string | null
  renderEditor?: (player: any) => ReactNode
}) {
  return (
    <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
      {players.map((player: any) => (
        <Fragment key={player.id}>
          {selectedUserId === player.user_id && renderEditor ? (
            <div className="md:col-span-2 xl:col-span-4">
              {renderEditor(player)}
            </div>
          ) : null}
          <PlayerMiniCard
            name={playerName(player)}
            detail={detailBuilder ? detailBuilder(player) : assignmentSummary(player)}
            primaryBadge={player.is_active ? compactBadge('Active', 'success') : compactBadge('Removed')}
            secondaryBadge={player.isAssigned ? compactBadge('Assigned', 'info') : compactBadge('Unassigned', 'warning')}
            selected={selectedUserId === player.user_id}
            onOpen={onOpenPlayer ? () => onOpenPlayer(player) : undefined}
          />
        </Fragment>
      ))}
    </div>
  )
}

function GroupMemberMiniRow({
  members,
  label,
  fallback,
  detail,
  onOpenPlayer,
  selectedUserId,
  renderEditor,
}: {
  members: any[]
  label: string
  fallback: string
  detail?: string
  onOpenPlayer?: (player: any) => void
  selectedUserId?: string | null
  renderEditor?: (player: any) => ReactNode
}) {
  return (
    <div className="space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">{label}</div>
      {members.length > 0 ? (
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {members.map((member: any) => (
            <Fragment key={member.id}>
              {selectedUserId === member.user_id && renderEditor ? (
                <div className="md:col-span-2 xl:col-span-4">
                  {renderEditor(member)}
                </div>
              ) : null}
              <PlayerMiniCard
                name={playerName(member)}
                detail={detail ?? 'Assigned'}
                primaryBadge={compactBadge('Active', 'success')}
                secondaryBadge={compactBadge('Assigned', 'info')}
                selected={selectedUserId === member.user_id}
                onOpen={onOpenPlayer ? () => onOpenPlayer(member) : undefined}
              />
            </Fragment>
          ))}
        </div>
      ) : (
        <div className="text-xs text-[#5F655C]">{fallback}</div>
      )}
    </div>
  )
}

function PlayerDetailEditor({
  tournamentId,
  view,
  player,
  eventAddOns,
  onClose,
}: {
  tournamentId: string
  view: string
  player: any | null
  eventAddOns?: TournamentEventAddOn[]
  onClose: () => void
}) {
  if (!player) return null

  const profile = player.profile ?? {}
  const selectedDisplayName =
    cleanPlayerName(player.display_name) ??
    cleanPlayerName(player.guest_name) ??
    cleanPlayerName(profile?.display_name) ??
    fullNameFromParts(profile) ??
    cleanPlayerName(profile?.email) ??
    'Guest Player'
  const fallbackNameParts = splitDisplayName(selectedDisplayName)
  const firstNameValue = cleanPlayerName(profile.first_name) ?? fallbackNameParts.firstName
  const lastNameValue = cleanPlayerName(profile.last_name) ?? fallbackNameParts.lastName
  const emailValue = typeof (player.email ?? profile.email) === 'string' ? String(player.email ?? profile.email).trim() : ''
  const handicapValue = player.handicap ?? profile.handicap ?? ''
  const flightValue = player.flight ?? profile.flight ?? ''
  const memberStatusValue = player.member_status ?? profile.member_status ?? ''
  const phoneNumberValue = player.phone_number ?? profile.phone_number ?? ''
  const notesValue = player.notes ?? profile.notes ?? ''
  const paidAddOns = (eventAddOns ?? []).filter((addOn) => TOURNAMENT_ADD_ON_DEFINITIONS[addOn.add_on_type].paidEntry)

  return (
    <AdminCard className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Player Detail</div>
          <div className="mt-1 text-xl font-black text-[#18341D]">{playerName(player)}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {player.is_active ? compactBadge('Active', 'success') : compactBadge('Removed')}
            {player.isAssigned ? compactBadge('Assigned', 'info') : compactBadge('Unassigned', 'warning')}
          </div>
          <div className="mt-2 text-sm text-[#5F655C]">{player.assignmentLabel ?? 'No current assignment'}</div>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg border border-[#CFC6B7] bg-white px-3 py-1.5 text-xs font-semibold text-[#18341D]">
          Close
        </button>
      </div>
      <form action={updateTournamentPlayerProfileAction} className="mt-4 grid gap-3">
        <input type="hidden" name="tournament_id" value={tournamentId} />
        <input type="hidden" name="tournament_player_id" value={player.id} />
        <input type="hidden" name="user_id" value={player.user_id ?? ''} />
        <ReturnViewInput view={view} />
        <div className="grid gap-3 md:grid-cols-2">
          <input name="first_name" defaultValue={firstNameValue} placeholder="First name" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <input name="last_name" defaultValue={lastNameValue} placeholder="Last name" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <input name="email" defaultValue={emailValue} type="email" placeholder="player@example.com (optional for guest players)" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D] md:col-span-2" />
          <input name="flight" defaultValue={flightValue} placeholder="Flight" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <input name="handicap" defaultValue={handicapValue} type="number" step="0.1" min="-10" max="54" placeholder="Handicap" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <select name="member_status" defaultValue={memberStatusValue} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
            <option value="">Member status</option>
            {MEMBER_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select name="tournament_is_active" defaultValue={player.is_active ? 'active' : 'removed'} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
            <option value="active">Active in Tournament</option>
            <option value="removed">Removed from Tournament</option>
          </select>
          <input name="phone_number" defaultValue={phoneNumberValue} placeholder="Phone number" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D] md:col-span-2" />
          <textarea name="notes" defaultValue={notesValue} placeholder="Notes" rows={4} className="rounded-xl border border-[#D7D0C2] bg-white px-3 py-2 text-sm text-[#18341D] md:col-span-2" />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#CFC6B7] bg-white px-4 py-2 text-sm font-semibold text-[#18341D]">
            Cancel
          </button>
          <AdminButton type="submit">Save Player</AdminButton>
        </div>
      </form>
      <div className="mt-4 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Paid Event Add-Ons</div>
        <div className="mt-2 text-sm text-[#5F655C]">
          Manage paid-entry add-ons directly from the player card. Birdie Pot remains score-detected; the other paid add-ons use admin winner workflows.
        </div>
        <div className="mt-4 grid gap-3">
          {paidAddOns.length > 0 ? paidAddOns.map((addOn) => {
            const isActive = player.paidAddOnEntryStates?.[addOn.add_on_type] === true
            const action = isActive ? removePlayerFromPaidEventAddOnAction : addPlayerToPaidEventAddOnAction
            return (
              <div key={`player-add-on-${addOn.add_on_type}`} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-black text-[#18341D]">{eventAddOnLabel(addOn.add_on_type)}</div>
                    <div className="mt-1 text-xs text-[#5F655C]">
                      {addOn.enabled
                        ? `${fmtCurrency(addOn.buy_in_amount)} buy-in • Holes ${eventAddOnHoles(addOn) || 'not set'}`
                        : 'Disabled'}
                    </div>
                  </div>
                  <div>{isActive ? compactBadge('Entered', 'success') : compactBadge('Not Entered', 'warning')}</div>
                </div>
                {addOn.enabled ? (
                  <form action={action} className="mt-3">
                    <input type="hidden" name="tournament_id" value={tournamentId} />
                    <input type="hidden" name="user_id" value={player.user_id} />
                    <input type="hidden" name="add_on_type" value={addOn.add_on_type} />
                    <ReturnViewInput view={view} />
                    <AdminButton type="submit" variant={isActive ? 'secondary' : 'primary'}>
                      {isActive ? `Remove from ${eventAddOnLabel(addOn.add_on_type)}` : `Add to ${eventAddOnLabel(addOn.add_on_type)}`}
                    </AdminButton>
                  </form>
                ) : null}
              </div>
            )
          }) : (
            <div className="text-sm text-[#5F655C]">No paid event add-ons are configured yet.</div>
          )}
        </div>
      </div>
    </AdminCard>
  )
}

function SectionLink({ tournamentId, currentView, view, label }: { tournamentId: string; currentView: string; view: string; label: string }) {
  const active = currentView === view
  return (
    <Link
      href={`/tournaments/${tournamentId}?view=${view}`}
      className={`rounded-2xl px-4 py-3 text-sm font-semibold shadow-sm ${
        active ? 'bg-[#18341D] text-white' : 'border border-[#CFC6B7] bg-white text-[#18341D]'
      }`}
    >
      {label}
    </Link>
  )
}

function PlayerSlot({
  prefix,
  slot,
  players,
  selected,
}: {
  prefix: string
  slot: number
  players: any[]
  selected?: string | null
}) {
  const options = players.map((player) => ({
    id: player.user_id ?? player.id,
    label: playerName(player),
    searchText: player.profile?.email ?? player.email ?? '',
  }))

  return (
    <SearchableEntityPicker
      name={`${prefix}${slot}`}
      options={options}
      defaultSelectedId={selected ?? ''}
      placeholder={`Search player for slot ${slot}`}
      emptyMessage="No signed-up players match search."
    />
  )
}

function ReturnViewInput({ view }: { view: string }) {
  return <input type="hidden" name="return_view" value={view} />
}

function EventAddOnContextInputs({ addOnType }: { addOnType: TournamentAddOnType }) {
  return <input type="hidden" name="open_add_on_type" value={addOnType} />
}

function EventAddOnPanelContextInputs({ panel }: { panel: 'setup' | 'winner' | 'eligible' }) {
  return <input type="hidden" name="open_add_on_panel" value={panel} />
}

function SelectedUserInputs({ userIds }: { userIds: string[] }) {
  return (
    <>
      {userIds.map((userId) => <input key={userId} type="hidden" name="selected_user_ids" value={userId} />)}
    </>
  )
}

function Overview({ tournament, view }: { tournament: any; view: string }) {
  return (
    <AdminCard>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Control Center</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">Admin tournament home</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Manage the roster, tee sheet, teams, pairings, and scoring setup from this page after the tournament is created.
          </div>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Date</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtRange(tournament.start_date, tournament.end_date)}</div></div>
        <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Format</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtFormat(tournament.format_type)}</div></div>
        <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Scoring</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtScoringFormat(tournament.scoring_format)}</div></div>
        <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Status</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.status}</div></div>
        <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Event Template</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtTemplate(tournament.event_template)}</div></div>
        <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Start Mode</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtStartMode(tournament.start_mode)}</div></div>
      </div>
    </AdminCard>
  )
}

function Basics({ tournament, view, deleteMeta }: { tournament: any; view: string; deleteMeta: { players: number; competitions: number; matches: number; addOns: number; playGroups: number; teams: number; pairings: number; rounds: number; hasRelatedData: boolean } }) {
  return (
    <div className="grid gap-5">
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Edit Basics</div>
        <form action={updateTournamentBasicsAction} className="mt-5 grid gap-4">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <ReturnViewInput view={view} />
          <div className="grid gap-4 md:grid-cols-2">
            <input name="name" defaultValue={tournament.name} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <select name="status" defaultValue={tournament.status} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="draft">Draft</option><option value="active">Active</option><option value="closed">Closed</option></select>
            <input type="date" name="start_date" defaultValue={tournament.start_date} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <input type="date" name="end_date" defaultValue={tournament.end_date} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <select name="format_type" defaultValue={tournament.format_type ?? 'individual_stroke_play'} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
              <option value="individual_stroke_play">Individual Stroke Play</option>
              <option value="scramble">Scramble</option>
              <option value="ironman_team_scramble">Ironman Team Scramble</option>
              <option value="singles_match_play">Singles Match Play</option>
              <option value="match_play_bracket">Match Play Bracket</option>
            </select>
            <select name="event_template" defaultValue={tournament.event_template} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="standard_tournament">Standard Tournament</option><option value="mens_night">Men&apos;s Night</option><option value="ladies_night">Ladies&apos; Night</option><option value="mixed_night">Mixed Night</option><option value="league_night">League Night</option><option value="stableford_7_day">7-Day Stableford</option></select>
            <select name="start_mode" defaultValue={tournament.start_mode} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="sequential">Sequential</option><option value="shotgun_start">Shotgun Start</option></select>
          </div>
          <div><AdminButton type="submit">Save Basics</AdminButton></div>
        </form>
      </AdminCard>

      <AdminCard className="border border-[#E7B0A8] bg-[#FFF5F3]">
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#A33A2B]">Danger Zone</div>
        <div className="mt-2 text-2xl font-black text-[#18341D]">Delete Tournament</div>
        <div className="mt-2 text-sm leading-6 text-[#5F655C]">
          Delete this tournament if it was created by mistake or is only test data.
        </div>
        {deleteMeta.hasRelatedData ? (
          <div className="mt-4 rounded-2xl border border-[#E7B0A8] bg-white px-4 py-4 text-sm leading-6 text-[#7A3024]">
            This tournament has related data. Deleting it will also remove its players, competitions, matches, tee sheet, and scoring records.
            <div className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#8E2C20]">
              Players {deleteMeta.players} · Competitions {deleteMeta.competitions} · Matches {deleteMeta.matches} · Rounds {deleteMeta.rounds}
            </div>
          </div>
        ) : null}
        <form action={deleteTournamentAction} className="mt-5 grid gap-4">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <ReturnViewInput view={view} />
          {deleteMeta.hasRelatedData ? (
            <div>
              <label className="text-sm font-bold text-[#18341D]">Type DELETE to confirm</label>
              <input
                name="confirm_delete"
                placeholder="DELETE"
                className="mt-2 min-h-12 w-full rounded-2xl border border-[#E7B0A8] bg-white px-4 text-[#18341D]"
              />
            </div>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <ConfirmSubmitButton
              type="submit"
              variant="danger"
              confirmMessage={deleteMeta.hasRelatedData
                ? 'Delete tournament? This tournament has related data. Deleting it will also remove its players, competitions, matches, tee sheet, and scoring records.'
                : 'Delete tournament? This will permanently remove this tournament and its setup data. This cannot be undone.'}
            >
              Delete Tournament
            </ConfirmSubmitButton>
          </div>
        </form>
      </AdminCard>
    </div>
  )
}

function ScoringSetup({ tournament, view, stablefordSpecialHoleRules }: { tournament: any; view: string; stablefordSpecialHoleRules: any[] }) {
  const matchPlayFormat = isMatchPlayTournamentFormat(tournament.format_type)
  const specialHoleRules = stablefordSpecialHoleRules ?? []
  const specialRuleByHole = new Map(specialHoleRules.map((rule: any) => [Number(rule.hole_number), rule]))
  const stableford7Day = tournament.event_template === 'stableford_7_day'
  const initialStablefordMode = normalizeStablefordMode(tournament.stableford_mode)
  const [stablefordModeSelection, setStablefordModeSelection] = useState<StablefordModeOption>(initialStablefordMode)
  const hole6Rule = specialRuleByHole.get(SPECIAL_HOLE_NUMBER)
  const hole6MustHoleOut = stableford7Day ? hole6Rule?.must_hole_out ?? true : !!hole6Rule?.must_hole_out
  const hole6TrackStrokeTally = stableford7Day ? hole6Rule?.track_stroke_tally ?? true : !!hole6Rule?.track_stroke_tally
  const scorePresetSelection = stablefordModeSelection
  const scorePresetBreakdown = stablefordScoreBreakdown(scorePresetSelection)

  const syncStablefordSelection = (nextValue: StablefordModeOption) => {
    setStablefordModeSelection(nextValue)
  }

  return (
    <div className="grid gap-5">
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Scoring Setup</div>
        <div className="mt-2 text-sm leading-6 text-[#5F655C]">
          {matchPlayFormat
            ? 'Match Play competitions are managed from the Competitions tab. Use that workflow to create matches, generate brackets, and review results.'
            : 'Stableford v1 scaffolding only. This stores event-level scoring settings and special-hole flags without changing player scoring screens or leaderboard math yet.'}
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Scoring Format</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtScoringFormat(tournament.scoring_format)}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Stableford Mode</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtStablefordMode(tournament.stableford_mode)}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Score Preset</div><div className="mt-2 text-sm font-black text-[#18341D]">{fmtScorePreset(normalizeStablefordMode(tournament.stableford_mode))}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Handicap</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.handicap_enabled ? 'Enabled' : 'Disabled'}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Hole Count</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.hole_count ?? 18}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Rounds</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.unlimited_rounds_allowed ? 'Unlimited' : 'Single / limited'}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Best Rounds Count</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.best_rounds_count ?? 'Not set'}</div></div>
        </div>
      </AdminCard>

      {matchPlayFormat ? (
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Match Play</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Match Play setup now lives in the Competitions tab.
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Default Scoring</div><div className="mt-2 text-lg font-black text-[#18341D]">Net with Handicap Difference</div></div>
            <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Format</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtFormat(tournament.format_type)}</div></div>
            <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Current Setup</div><div className="mt-2 text-lg font-black text-[#18341D]">Competition-managed</div></div>
          </div>
        </AdminCard>
      ) : (
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Edit Scoring Setup</div>
        <form action={updateTournamentScoringAction} className="mt-5 grid gap-4">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <ReturnViewInput view={view} />
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-bold text-[#18341D]">Scoring Format</label>
              <select name="scoring_format" defaultValue={tournament.scoring_format ?? 'stroke_play'} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                <option value="stroke_play">Stroke Play</option>
                <option value="stableford">Stableford</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Stableford Mode</label>
              <select
                name="stableford_mode"
                value={stablefordModeSelection}
                onChange={(e) => syncStablefordSelection(normalizeStablefordMode(e.target.value))}
                className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
              >
                <option value="standard">Standard Stableford</option>
                <option value="net">Net Stableford</option>
                <option value="modified">Modified Stableford</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Score Preset</label>
              <div className="mt-2 rounded-2xl border border-[#D7D0C2] bg-white p-4">
                <div className="text-sm font-black text-[#18341D]">{fmtScorePreset(scorePresetSelection)}</div>
                <div className="mt-1 text-xs leading-5 text-[#5F655C]">{stablefordScorePresetNote(scorePresetSelection)}</div>
                <div className="mt-4 grid gap-2">
                  {scorePresetBreakdown.map((entry) => (
                    <div key={entry.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl bg-[#F8F5EE] px-3 py-2 text-sm">
                      <span className="text-[#18341D]">{entry.label}</span>
                      <span className="font-black text-[#18341D]">{entry.points} pts</span>
                    </div>
                  ))}
                </div>
              </div>
              <input
                type="hidden"
                name="stableford_modified_preset"
                value={scorePresetSelection === 'modified' ? (tournament.stableford_modified_preset ?? 'club_default') : 'club_default'}
              />
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Hole Count</label>
              <select name="hole_count" defaultValue={String(tournament.hole_count ?? 18)} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                <option value="9">9 holes</option>
                <option value="18">18 holes</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Best Rounds Count</label>
              <input name="best_rounds_count" defaultValue={tournament.best_rounds_count ?? ''} type="number" min="1" placeholder="Optional" className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex items-center gap-3 rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-sm font-semibold text-[#18341D]">
              <input name="handicap_enabled" type="checkbox" defaultChecked={!!tournament.handicap_enabled || tournament.stableford_mode === 'net'} className="h-4 w-4 rounded border-[#B9B1A3]" />
              Handicap enabled
            </label>
            <label className="flex items-center gap-3 rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-sm font-semibold text-[#18341D]">
              <input name="unlimited_rounds_allowed" type="checkbox" defaultChecked={!!tournament.unlimited_rounds_allowed} className="h-4 w-4 rounded border-[#B9B1A3]" />
              Unlimited rounds allowed
            </label>
          </div>
          <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8A651F]">
            Net Stableford implies handicap support. If Net is selected, the save action keeps handicap enabled automatically.
          </div>
          <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8A651F]">
            Score Preset follows Stableford Mode so saved tournaments stay aligned with the supported scoring types.
          </div>
          <div>
            <div className="text-sm font-bold text-[#18341D]">Special Hole Rules</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              {stableford7Day
                ? '7-Day Stableford uses Hole 6 only. Saving this form preserves the supported Hole 6 scoring options.'
                : 'Only the supported Hole 6 scoring options are shown here. Older unsupported hole rules are ignored in this editor.'}
            </div>
            <div className="mt-4 rounded-2xl border border-[#E7DFD1] bg-white p-4">
              <div className="text-sm font-black text-[#18341D]">Hole 6</div>
              <div className="mt-3 space-y-2 text-sm text-[#5F655C]">
                <label className="flex items-center gap-2">
                  <input
                    name="must_hole_out_6"
                    type="checkbox"
                    defaultChecked={hole6MustHoleOut}
                    className="h-4 w-4 rounded border-[#B9B1A3]"
                  />
                  Must hole out
                </label>
                <label className="flex items-center gap-2">
                  <input
                    name="track_stroke_tally_6"
                    type="checkbox"
                    defaultChecked={hole6TrackStrokeTally}
                    className="h-4 w-4 rounded border-[#B9B1A3]"
                  />
                  Track stroke tally
                </label>
              </div>
            </div>
          </div>
          <div><AdminButton type="submit">Save Scoring Setup</AdminButton></div>
        </form>
      </AdminCard>
      )}
    </div>
  )
}

function Details({ tournament, view }: { tournament: any; view: string }) {
  const resolvedCourseName = tournament.course_name || DEFAULT_TOURNAMENT_COURSE
  const detailsCards = [
    ['Course', resolvedCourseName],
    ['Format Label', tournament.format_label || fmtFormat(tournament.format_type)],
    ['Rules', tournament.rules || 'No rules added yet.'],
    ['Check-In', tournament.check_in_info || 'No check-in info added yet.'],
    ['Prizing', tournament.prizing_notes || 'No prizing notes added yet.'],
    ['Sponsors', tournament.sponsor_notes || 'No sponsor notes added yet.'],
    ['Public Notes', tournament.public_notes || 'No public notes added yet.'],
  ] as const

  return (
    <div className="grid gap-5">
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tournament Details</div>
        <div className="mt-2 text-sm leading-6 text-[#5F655C]">
          Descriptive tournament metadata for ops, printed materials, public messaging, and player-facing follow-up.
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {detailsCards.map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-white p-4">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">{label}</div>
              <div className="mt-2 text-sm leading-6 text-[#18341D]">{value}</div>
            </div>
          ))}
        </div>
      </AdminCard>

      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Edit Tournament Details</div>
        <div className="mt-2 text-sm leading-6 text-[#5F655C]">
          Update the saved tournament details used across staff views, player setup, and leaderboard context.
        </div>
        <form action={updateTournamentDetailsAction} className="mt-5 grid gap-4">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <ReturnViewInput view={view} />
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-bold text-[#18341D]">Course Name</label>
              <input name="course_name" defaultValue={resolvedCourseName} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Format Label</label>
              <input name="format_label" defaultValue={tournament.format_label ?? ''} placeholder={fmtFormat(tournament.format_type)} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            </div>
          </div>
          <div>
            <label className="text-sm font-bold text-[#18341D]">Description</label>
            <textarea name="description" defaultValue={tournament.description ?? ''} rows={4} className="mt-2 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-[#18341D]" />
          </div>
          <div>
            <label className="text-sm font-bold text-[#18341D]">Rules</label>
            <textarea name="rules" defaultValue={tournament.rules ?? ''} rows={5} className="mt-2 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-[#18341D]" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-bold text-[#18341D]">Check-In Info</label>
              <textarea name="check_in_info" defaultValue={tournament.check_in_info ?? ''} rows={4} className="mt-2 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-[#18341D]" />
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Prizing Notes</label>
              <textarea name="prizing_notes" defaultValue={tournament.prizing_notes ?? ''} rows={4} className="mt-2 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-[#18341D]" />
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Sponsor Notes</label>
              <textarea name="sponsor_notes" defaultValue={tournament.sponsor_notes ?? ''} rows={4} className="mt-2 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-[#18341D]" />
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Public Notes</label>
              <textarea name="public_notes" defaultValue={tournament.public_notes ?? ''} rows={4} className="mt-2 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-[#18341D]" />
            </div>
          </div>
          <div><AdminButton type="submit">Save Details</AdminButton></div>
        </form>
      </AdminCard>
    </div>
  )
}

function SignedUpPlayers({
  tournament,
  roster,
  playGroups,
  eventAddOns,
  availableProfiles,
  availableProfilesError,
  availableProfilesSource,
  rosterTab,
  addOnly = false,
  hidePlayerManagementTools = false,
}: {
  tournament: any
  roster: any[]
  playGroups: any[]
  eventAddOns?: TournamentEventAddOn[]
  availableProfiles: any[]
  availableProfilesError?: string | null
  availableProfilesSource?: string | null
  rosterTab?: string
  addOnly?: boolean
  hidePlayerManagementTools?: boolean
}) {
  const assignFormId = `assign-selected-${tournament.id}`
  const activeRoster = roster.filter((player: any) => player.is_active)
  const selectedRosterTab = rosterTab === 'unassigned' ? 'unassigned' : 'assigned'
  const assignedRoster = roster.filter((player: any) => player.isAssigned)
  const unassignedRoster = roster.filter((player: any) => !player.isAssigned)
  const visibleRoster = selectedRosterTab === 'assigned' ? assignedRoster : unassignedRoster
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const [detailPlayer, setDetailPlayer] = useState<any | null>(null)
  const [addExistingPlayerError, setAddExistingPlayerError] = useState<string | null>(null)
  const selectedUserIdSet = useMemo(() => new Set(selectedUserIds), [selectedUserIds])
  const selectedVisibleCount = visibleRoster.filter((player: any) => selectedUserIdSet.has(player.user_id)).length
  const rosterByUserId = useMemo(() => new Map(roster.map((player: any) => [player.user_id, player])), [roster])
  const activeRosterUserIds = useMemo(
    () => new Set(activeRoster.map((player: any) => String(player.user_id ?? '').trim()).filter(Boolean)),
    [activeRoster],
  )
  const availableProfileOptions = availableProfiles.map((profile: any) => ({
    id: profile.id,
    label: playerName(profile),
    searchText: profile.email ?? '',
  }))
  const teeTimeGroups = useMemo(
    () => playGroups.map((group: any) => ({
      ...group,
      rosterMembers: (group.members ?? []).map((member: any) => {
        const rosterPlayer = rosterByUserId.get(member.user_id)
        const detail = `${group.name} (${fmtDisplayTime(group.tee_time)})`
        return normalizeRosterPlayer(rosterPlayer ?? member, {
          id: rosterPlayer?.id ?? member.id,
          user_id: member.user_id,
          profile: rosterPlayer?.profile ?? member.profile ?? null,
          is_active: rosterPlayer?.is_active ?? true,
          isAssigned: true,
          assignmentLabel: detail,
        })
      }),
    })),
    [playGroups, rosterByUserId],
  )
  const unassignedCards = useMemo(
    () => unassignedRoster.map((player: any) => normalizeRosterPlayer(player)),
    [unassignedRoster],
  )

  function playerRosterDetail(player: any) {
    const base = assignmentSummary(player)
    const paidLabels = PAID_TOURNAMENT_ADD_ON_TYPES.filter((addOnType) => player.paidAddOnEntryStates?.[addOnType]).map((addOnType) => eventAddOnLabel(addOnType))
    if (paidLabels.length > 0) return `${base} • ${paidLabels.join(', ')}`
    return base
  }

  function replaceSelection(userIds: string[]) {
    setSelectedUserIds(Array.from(new Set(userIds)))
  }

  function handleAddExistingPlayerSubmit(event: FormEvent<HTMLFormElement>) {
    const formData = new FormData(event.currentTarget)
    const selectedPlayerId = String(formData.get('user_id') ?? '').trim()

    if (!selectedPlayerId) {
      event.preventDefault()
      setAddExistingPlayerError('Please choose a player first.')
      return
    }

    if (activeRosterUserIds.has(selectedPlayerId)) {
      event.preventDefault()
      setAddExistingPlayerError('That player is already in this tournament.')
      return
    }

    setAddExistingPlayerError(null)
  }

  return (
    <div className="space-y-5">
      <AdminCard className="min-w-0 p-4 lg:p-5">
        {!addOnly ? <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Signed Up Players</div>
            <div className="mt-1 text-xl font-black text-[#18341D]">Roster and assignment status</div>
          </div>
          <div className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#18341D] shadow-sm">{activeRoster.length} active</div>
        </div> : null}
        {!addOnly ? <div className="mb-4 flex flex-wrap gap-2">
          <Link
            href={`/tournaments/${tournament.id}?view=players&roster_tab=assigned`}
            className={`rounded-xl px-3 py-2 text-xs font-semibold shadow-sm ${
              selectedRosterTab === 'assigned' ? 'bg-[#18341D] text-white' : 'border border-[#CFC6B7] bg-white text-[#18341D]'
            }`}
          >
            Assigned Players ({assignedRoster.length})
          </Link>
          <Link
            href={`/tournaments/${tournament.id}?view=players&roster_tab=unassigned`}
            className={`rounded-xl px-3 py-2 text-xs font-semibold shadow-sm ${
              selectedRosterTab === 'unassigned' ? 'bg-[#18341D] text-white' : 'border border-[#CFC6B7] bg-white text-[#18341D]'
            }`}
          >
            Not Assigned Players ({unassignedRoster.length})
          </Link>
        </div> : null}
        {!addOnly ? <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#F6F1E8] px-3 py-2 text-xs">
          <span className="font-bold text-[#18341D]">Selected: {selectedUserIds.length}</span>
          <button type="button" onClick={() => replaceSelection(visibleRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Visible</button>
          <button type="button" onClick={() => replaceSelection(assignedRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Assigned</button>
          <button type="button" onClick={() => replaceSelection(unassignedRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Not Assigned</button>
          <button type="button" onClick={() => setSelectedUserIds([])} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Clear</button>
          <span className="text-[#5F655C]">Visible selected: {selectedVisibleCount}</span>
        </div> : null}
        {!addOnly ? <div className="grid gap-2">
          {tournament.format_type === 'individual_stroke_play' && selectedRosterTab === 'assigned' ? (
            <>
              {teeTimeGroups.map((group: any) => (
                <div key={group.id} className="rounded-2xl border border-[#E1D9CA] bg-white px-3 py-3 shadow-sm">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-black text-[#18341D]">{fmtDisplayTime(group.tee_time)}</div>
                    <div className="text-xs text-[#5F655C]">{group.name} · Hole {group.starting_hole ?? 1}</div>
                  </div>
                  <GroupedPlayerCardRow
                    players={group.rosterMembers}
                    detailBuilder={(player) => {
                      const base = player.assignmentLabel ?? `${group.name} (${fmtDisplayTime(group.tee_time)})`
                      const paidLabels = PAID_TOURNAMENT_ADD_ON_TYPES.filter((addOnType) => player.paidAddOnEntryStates?.[addOnType]).map((addOnType) => eventAddOnLabel(addOnType))
                      if (paidLabels.length > 0) return `${base} • ${paidLabels.join(', ')}`
                      return base
                    }}
                    onOpenPlayer={setDetailPlayer}
                    selectedUserId={detailPlayer?.user_id ?? null}
                    renderEditor={(player) => (
                      <PlayerDetailEditor tournamentId={tournament.id} view="players" player={player} eventAddOns={eventAddOns} onClose={() => setDetailPlayer(null)} />
                    )}
                  />
                </div>
              ))}
              {assignedRoster.length === 0 ? <div className="text-sm text-[#5F655C]">No assigned players yet.</div> : null}
            </>
          ) : (
            <GroupedPlayerCardRow
              players={selectedRosterTab === 'assigned' ? assignedRoster : unassignedCards}
              detailBuilder={playerRosterDetail}
              onOpenPlayer={setDetailPlayer}
              selectedUserId={detailPlayer?.user_id ?? null}
              renderEditor={(player) => (
                <PlayerDetailEditor tournamentId={tournament.id} view="players" player={player} eventAddOns={eventAddOns} onClose={() => setDetailPlayer(null)} />
              )}
            />
          )}
          {roster.length === 0 ? <div className="text-sm text-[#5F655C]">No players added yet.</div> : null}
          {roster.length > 0 && visibleRoster.length === 0 && !(tournament.format_type === 'individual_stroke_play' && selectedRosterTab === 'assigned') ? (
            <div className="text-sm text-[#5F655C]">
              {selectedRosterTab === 'assigned' ? 'No assigned players yet.' : 'No unassigned players right now.'}
            </div>
          ) : null}
        </div> : null}

        <div className={`${addOnly ? '' : 'mt-5'} grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,520px)_minmax(0,520px)] xl:justify-start`}>
          <section className="h-fit rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Add Existing Player</div>
            <form action={addPlayerToTournamentAction} onSubmit={handleAddExistingPlayerSubmit} className="mt-4 grid gap-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="players" />
              <div className="rounded-2xl bg-[#F4EFE6] px-3 py-2 text-xs font-semibold text-[#5F655C]">
                Player directory: {availableProfiles.length}. Source: {availableProfilesSource ?? 'unknown'}
              </div>
              {availableProfilesError ? (
                <div className="rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-3 py-2 text-xs font-semibold text-[#8E2C20]">
                  Available player error: {availableProfilesError}
                </div>
              ) : null}
              <SearchableEntityPicker
                name="user_id"
                options={availableProfileOptions}
                placeholder="Search players to add to this tournament"
                emptyMessage="No players match search."
                errorMessage={availableProfilesError}
              />
              {addExistingPlayerError ? (
                <div className="rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-3 py-2 text-sm font-semibold text-[#8E2C20]">
                  {addExistingPlayerError}
                </div>
              ) : null}
              <AdminButton type="submit">Add Existing Player</AdminButton>
            </form>
          </section>

          <section className="h-fit rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Create Manual Player</div>
            <form action={createManualPlayerToTournamentAction} className="mt-4 grid gap-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="players" />
              <input name="first_name" placeholder="First name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <input name="last_name" placeholder="Last name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <input name="email" type="email" placeholder="player@example.com (optional)" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <input name="handicap" type="number" step="0.1" min="-10" max="54" placeholder="Handicap (optional)" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <div className="rounded-2xl bg-[#F4EFE6] px-3 py-2 text-xs font-semibold text-[#5F655C]">
                Email is optional for guest/manual bracket players. Name-only players will be added as guests.
              </div>
              <AdminButton type="submit">Create and Add</AdminButton>
            </form>
          </section>
        </div>
      </AdminCard>

      {!hidePlayerManagementTools ? <AdminCard className="p-4 lg:p-5">
        <div className="mb-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Player Management</div>
          <div className="mt-1 text-xl font-black text-[#18341D]">Roster Tools</div>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,520px)_minmax(0,520px)] xl:justify-start">

        {tournament.format_type === 'individual_stroke_play' ? (
          <AdminCard className="h-fit p-4">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Auto-Build Tee Sheet</div>
            <div className="mt-2 text-sm text-[#5F655C]">Build saved tee groups directly from the signed-up player pool.</div>
            <form action={buildIndividualTeeTimesAction} className="mt-5 grid gap-3 md:grid-cols-4">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="tee-sheet" />
              <input type="time" name="first_tee_time" defaultValue="08:00" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <input type="number" name="gap_minutes" defaultValue="10" min="1" max="60" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <select name="group_size" defaultValue="4" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="3">3 Players</option><option value="4">4 Players</option></select>
              <AdminButton type="submit">Build Tee Sheet from Signed Up Players</AdminButton>
            </form>
          </AdminCard>
        ) : null}

        <AdminCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Assign Selected Players</div>
          <div className="mt-2 text-sm text-[#5F655C]">
            {tournament.format_type === 'individual_stroke_play'
              ? 'Create a saved tee-time group from the selected signed-up players.'
              : 'Create a saved team from the selected signed-up players.'}
          </div>
          <form id={assignFormId} action={assignSelectedPlayersAction} className="mt-5 grid gap-3">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <ReturnViewInput view="tee-sheet" />
            <SelectedUserInputs userIds={selectedUserIds} />
            <div className={`grid gap-3 ${tournament.format_type === 'individual_stroke_play' ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
              <input
                name="name"
                placeholder={tournament.format_type === 'individual_stroke_play' ? 'Group name' : 'Team name'}
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
              />
              {tournament.format_type === 'individual_stroke_play' ? (
                <input type="time" name="tee_time" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              ) : null}
              <select name="starting_hole" defaultValue="1" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                {HOLES.map((hole) => <option key={`assign-hole-${hole}`} value={hole}>Hole {hole}</option>)}
              </select>
            </div>
            <AdminButton type="submit">Assign Selected Players</AdminButton>
          </form>
        </AdminCard>

        <AdminCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Bulk Player Actions</div>
          <div className="mt-2 text-sm text-[#5F655C]">Apply roster status changes to the current selection.</div>
          <div className="mt-4 grid gap-3">
            <form action={bulkUpdateTournamentPlayersAction}>
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="players" />
              <input type="hidden" name="operation" value="remove" />
              <SelectedUserInputs userIds={selectedUserIds} />
              <AdminButton type="submit" variant="secondary" className="w-full">Remove Selected Players</AdminButton>
            </form>
            <form action={bulkUpdateTournamentPlayersAction}>
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="players" />
              <input type="hidden" name="operation" value="reactivate" />
              <SelectedUserInputs userIds={selectedUserIds} />
              <AdminButton type="submit" className="w-full">Reactivate Selected Players</AdminButton>
            </form>
          </div>
        </AdminCard>

        {tournament.format_type === 'individual_stroke_play' ? (
          <AdminCard className="h-fit p-4">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Bulk Tee Sheet Build</div>
            <div className="mt-2 text-sm text-[#5F655C]">Build tee groups from the current selection or all unassigned players.</div>
            <form action={bulkBuildSelectedTeeSheetAction} className="mt-4 grid gap-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="players" />
              <SelectedUserInputs userIds={selectedUserIds} />
              <select name="build_scope" defaultValue="selected" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
                <option value="selected">Build from Selected</option>
                <option value="unassigned">Build from All Unassigned</option>
              </select>
              <div className="grid gap-3 md:grid-cols-3">
                <input type="time" name="first_tee_time" defaultValue="08:00" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
                <input type="number" name="gap_minutes" defaultValue="10" min="1" max="60" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
                <select name="group_size" defaultValue="4" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"><option value="3">3 Players</option><option value="4">4 Players</option></select>
              </div>
              <AdminButton type="submit">Build Tee Sheet from Selected or Unassigned</AdminButton>
            </form>
          </AdminCard>
        ) : (
          <AdminCard className="h-fit p-4">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Bulk Team Creation</div>
            <div className="mt-2 text-sm text-[#5F655C]">Create multiple new teams from the current selection. Starting holes can be assigned afterward.</div>
            <form action={bulkCreateTeamsFromSelectedAction} className="mt-4 grid gap-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="groups" />
              <SelectedUserInputs userIds={selectedUserIds} />
              <select name="group_size" defaultValue="4" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"><option value="4">4 Players per Team</option><option value="3">3 Players per Team</option></select>
              <AdminButton type="submit">Assign Selected to New Group/Team</AdminButton>
            </form>
          </AdminCard>
        )}

        </div>
      </AdminCard> : null}
    </div>
  )
}

function EventAddOnsSection({
  tournament,
  roster,
  eventAddOns,
  birdiePotResults,
  initialOpenAddOnType,
  initialOpenAddOnPanel,
}: {
  tournament: any
  roster: any[]
  eventAddOns: TournamentEventAddOn[]
  birdiePotResults: BirdiePotResultsSummary
  initialOpenAddOnType?: TournamentAddOnType | null
  initialOpenAddOnPanel?: 'setup' | 'winner' | 'eligible' | null
}) {
  const activeRoster = roster.filter((player: any) => player.is_active)
  const eligibilityPreviewLimit = 6
  const [openAddOnType, setOpenAddOnType] = useState<TournamentAddOnType | null>(initialOpenAddOnType ?? null)
  const [panelModeByAddOn, setPanelModeByAddOn] = useState<Record<string, 'setup' | 'winner'>>({})
  const [showEligibleByAddOn, setShowEligibleByAddOn] = useState<Record<string, boolean>>({})
  const [draftDivisionByAddOn, setDraftDivisionByAddOn] = useState<Record<string, string>>({})
  const tournamentFieldType = normalizeTournamentFieldType(tournament.event_template)
  const divisionOptions = allowedDivisionsForTournament(tournamentFieldType)
  const parThreeHoles = parThreeHolesForCourse(tournament.course_name)

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    const longestDrive = eventAddOns.find((item) => item.add_on_type === 'longest_drive') ?? null
    const closestToPinPrize = eventAddOns.find((item) => item.add_on_type === 'closest_to_pin_prize') ?? null
    const closestToPinPot = eventAddOns.find((item) => item.add_on_type === 'closest_to_pin_pot') ?? null
    const longestDriveSetup = eventAddOnLongestDriveSetup(longestDrive, tournament)
    const closestToPinPrizeSetup = eventAddOnClosestToPinSetup(closestToPinPrize, tournament)
    const closestToPinPotSetup = eventAddOnClosestToPinSetup(closestToPinPot, tournament)
    console.log('[event-addons-render-debug]', {
      tournamentId: tournament.id,
      renderedComponent: 'EventAddOnsSection@TournamentAdminControlCenter',
      longestDriveConfig: longestDrive?.config_json ?? null,
      closestToPinPrizeConfig: closestToPinPrize?.config_json ?? null,
      closestToPinPotConfig: closestToPinPot?.config_json ?? null,
      longestDriveDivision: longestDriveSetup.division,
      longestDriveMenHole: longestDriveSetup.menHole,
      longestDriveWomenHole: longestDriveSetup.womenHole,
      closestToPinPrizeDivision: closestToPinPrizeSetup.division,
      closestToPinPrizeMenHoles: closestToPinPrizeSetup.menHoles,
      closestToPinPrizeWomenHoles: closestToPinPrizeSetup.womenHoles,
      closestToPinPotDivision: closestToPinPotSetup.division,
      closestToPinPotMenHoles: closestToPinPotSetup.menHoles,
      closestToPinPotWomenHoles: closestToPinPotSetup.womenHoles,
    })
  }, [eventAddOns, tournament.id])

  useEffect(() => {
    setOpenAddOnType(initialOpenAddOnType ?? null)
  }, [initialOpenAddOnType])

  useEffect(() => {
    if (!initialOpenAddOnType || !initialOpenAddOnPanel) return
    if (initialOpenAddOnPanel === 'winner') {
      setPanelModeByAddOn((existing) => ({ ...existing, [initialOpenAddOnType]: 'winner' }))
      setShowEligibleByAddOn((existing) => ({ ...existing, [initialOpenAddOnType]: false }))
      return
    }
    if (initialOpenAddOnPanel === 'eligible') {
      setPanelModeByAddOn((existing) => ({ ...existing, [initialOpenAddOnType]: 'setup' }))
      setShowEligibleByAddOn((existing) => ({ ...existing, [initialOpenAddOnType]: true }))
      return
    }
    setPanelModeByAddOn((existing) => ({ ...existing, [initialOpenAddOnType]: 'setup' }))
    setShowEligibleByAddOn((existing) => ({ ...existing, [initialOpenAddOnType]: false }))
  }, [initialOpenAddOnPanel, initialOpenAddOnType])

  return (
    <div className="grid gap-5">
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Event Add-On Engine</div>
        <div className="mt-2 text-2xl font-black text-[#18341D]">Tournament Add-On Operations</div>
        <div className="mt-2 text-sm leading-6 text-[#5F655C]">Each add-on stays collapsed until opened so staff can scan setup status quickly.</div>
        <div className="mt-3 rounded-2xl border border-[#E1D9CA] bg-[#FAF7F0] px-4 py-3 text-sm leading-6 text-[#5F655C]">
          Prize contests now also appear in the Competitions tab.
        </div>
      </AdminCard>

      <div className="grid gap-3">
        {TOURNAMENT_ADD_ON_ORDER.map((addOnType) => {
          const addOn = eventAddOns.find((item) => item.add_on_type === addOnType) ?? null
          const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]
          const activeEntries = addOn?.entries.filter((entry) => entry.is_active) ?? []
          const activeEntryCount = activeEntries.length
          const qualifiers = addOn?.qualifiers ?? []
          const winners = addOn?.winners ?? []
          const workflowQualifiers = eventAddOnWorkflowQualifiers(addOn)
          const workflowWinner = eventAddOnWorkflowWinner(addOn)
          const workflowShareWinners = eventAddOnWorkflowShareWinners(addOn)
          const enabled = addOn?.enabled === true
          const usesAutomaticRosterEligibility = !definition.paidEntry
          const defaultEligiblePlayers = usesAutomaticRosterEligibility ? activeRoster : []
          const scoreDetectedMode = definition.resultMode === 'score_detected'
          const manualWinnerMode = definition.resultMode === 'manual_winner'
          const qualifierDrawMode = definition.resultMode === 'qualifier_draw'
          const qualifierPaidMode = definition.resultMode === 'qualifier_paid'
          const qualifiedPaidEntries = qualifierPaidMode
            ? qualifiers.filter((qualifier) => activeEntries.some((entry) => entry.tournament_player_id === qualifier.tournament_player_id))
            : []
          const qualifierCountDisplay = definition.supportsQualifiers
            ? addOnType === 'ball_in_sand' || addOnType === 'ball_in_water' || addOnType === 'hit_the_dozer'
              ? workflowQualifiers.length
              : (qualifierPaidMode ? qualifiedPaidEntries.length : qualifiers.length)
            : 0
          const winnerStateLabel = addOnType === 'hit_the_dozer'
            ? (workflowShareWinners.length > 0 ? `${workflowShareWinners.length} sharing pot` : 'Pending')
            : addOnType === 'ball_in_sand' || addOnType === 'ball_in_water'
              ? (workflowWinner?.name ?? 'Pending')
              : winners.length > 0
                ? `${winners.length} recorded`
                : 'Pending'
          const fieldCountLabel = usesAutomaticRosterEligibility ? defaultEligiblePlayers.length : activeEntryCount
          const eligibilityPreviewPlayers = defaultEligiblePlayers.slice(0, eligibilityPreviewLimit)
          const additionalEligibleCount = Math.max(defaultEligiblePlayers.length - eligibilityPreviewPlayers.length, 0)
          const summaryLabel = eventAddOnStatusSummary({
            addOn,
            addOnType,
            tournament,
            activeEntryCount,
            winnersCount: winners.length,
          })
          const isOpen = openAddOnType === addOnType
          const simpleSetupAddOn = addOnType === 'longest_drive' || addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot'
          const panelMode = panelModeByAddOn[addOnType] ?? 'setup'
          const showEligiblePlayers = showEligibleByAddOn[addOnType] === true
          const currentDivision = eventAddOnDivision(addOn, tournament)
          const liveDivision = (draftDivisionByAddOn[addOnType] as typeof currentDivision | undefined) ?? currentDivision
          const closestToPinSetup = eventAddOnClosestToPinSetup(addOn, tournament)
          const longestDriveSetup = eventAddOnLongestDriveSetup(addOn, tournament)
          const simpleAddOnWinners = eventAddOnStoredWinners(addOn, tournament)
          const simpleAddOnWinnersByHole = eventAddOnStoredWinnersByHole(addOn, tournament)
          const holeLabel = eventAddOnHoleSummary(addOn, addOnType, tournament)
          const winnerSummaryLabel = eventAddOnWinnerSummary(addOn, addOnType, tournament)
          const eligibleWinnerPlayers = definition.supportsQualifiers
            ? activeRoster.filter((player: any) => {
                const sourceQualifiers = qualifierPaidMode ? qualifiedPaidEntries : qualifiers
                return sourceQualifiers.some((qualifier) => qualifier.tournament_player_id === player.id)
              })
            : definition.paidEntry
              ? activeRoster.filter((player: any) => activeEntries.some((entry) => entry.tournament_player_id === player.id))
              : activeRoster

          return (
            <AdminCard key={`event-add-on-${addOnType}`} className="overflow-hidden p-0">
              <button
                type="button"
                onClick={() => setOpenAddOnType((current) => {
                  if (current === addOnType) return null
                  setPanelModeByAddOn((existing) => ({ ...existing, [addOnType]: 'setup' }))
                  setDraftDivisionByAddOn((existing) => ({ ...existing, [addOnType]: currentDivision }))
                  return addOnType
                })}
                className={`flex w-full flex-col gap-3 px-4 py-4 text-left transition md:flex-row md:items-center md:justify-between ${
                  isOpen ? 'bg-[#F3F7F1]' : 'bg-white hover:bg-[#F8F5EE]'
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className={`mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-black ${isOpen ? 'border-[#1E6B34] bg-[#E8F3E9] text-[#1E6B34]' : 'border-[#D7D0C2] bg-[#F8F5EE] text-[#5F655C]'}`}>
                    {isOpen ? '-' : '+'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-base font-black text-[#18341D]">{definition.label}</div>
                      {enabled ? compactBadge('Enabled', 'success') : compactBadge('Disabled')}
                    </div>
                    <div className="mt-1 text-sm text-[#5F655C]">{shortEventAddOnDescription(addOnType)}</div>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2 md:justify-end">
                  <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#8A857B]">Status</div>
                  <div className="rounded-full bg-[#F1ECE3] px-3 py-1 text-xs font-semibold text-[#5F655C]">{summaryLabel}</div>
                </div>
              </button>

              {isOpen ? (
                <div className="border-t border-[#E9E2D6] bg-[#FCFBF7] px-4 py-4">
                  {simpleSetupAddOn ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] px-4 py-3">
                          <div className="text-sm font-semibold text-[#18341D]">
                          Current setup: {enabled ? holeLabel : 'Not configured'}
                          {manualWinnerMode ? ` - Winner: ${winnerSummaryLabel}` : ''}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setPanelModeByAddOn((existing) => ({ ...existing, [addOnType]: 'setup' }))}
                            className={`rounded-xl px-3 py-2 text-sm font-semibold ${panelMode === 'setup' ? 'bg-[#18341D] text-white' : 'border border-[#D7D0C2] bg-white text-[#18341D]'}`}
                          >
                            Setup
                          </button>
                          <button
                            type="button"
                            onClick={() => setPanelModeByAddOn((existing) => ({ ...existing, [addOnType]: 'winner' }))}
                            className={`rounded-xl px-3 py-2 text-sm font-semibold ${panelMode === 'winner' ? 'bg-[#18341D] text-white' : 'border border-[#D7D0C2] bg-white text-[#18341D]'}`}
                          >
                            Record Winner
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowEligibleByAddOn((existing) => ({ ...existing, [addOnType]: !showEligiblePlayers }))}
                            className="rounded-xl border border-[#D7D0C2] bg-white px-3 py-2 text-sm font-semibold text-[#18341D]"
                          >
                            {showEligiblePlayers ? 'Hide eligible players' : 'Show eligible players'}
                          </button>
                        </div>
                      </div>

                      {panelMode === 'setup' ? (
                        <form action={saveTournamentEventAddOnAction} className="mt-4 grid gap-4 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                          <input type="hidden" name="tournament_id" value={tournament.id} />
                          <input type="hidden" name="add_on_type" value={addOnType} />
                          <ReturnViewInput view="event-add-ons" />
                          <EventAddOnContextInputs addOnType={addOnType} />
                          <EventAddOnPanelContextInputs panel="setup" />
                          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                            <label className="flex items-center gap-2 text-sm font-semibold text-[#18341D]">
                              <input type="checkbox" name={`enabled_${addOnType}`} defaultChecked={enabled} className="h-4 w-4 rounded border-[#CFC6B7]" />
                              Enable {definition.label}
                            </label>
                            {definition.paidEntry ? (
                              <input
                                type="number"
                                name={`buy_in_amount_${addOnType}`}
                                min="0"
                                step="0.01"
                                defaultValue={addOn?.buy_in_amount ?? ''}
                                placeholder="Buy-in"
                                className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                              />
                            ) : (
                              <div className="min-h-11 rounded-xl border border-dashed border-[#D7D0C2] bg-white px-3 py-3 text-xs text-[#5F655C]">
                                All active tournament players are eligible automatically.
                              </div>
                            )}
                            <select
                              name={`division_${addOnType}`}
                              value={liveDivision}
                              onChange={(event) => setDraftDivisionByAddOn((existing) => ({ ...existing, [addOnType]: event.target.value }))}
                              className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                            >
                              {divisionOptions.map((option) => (
                                <option key={`${addOnType}-division-${option}`} value={option}>{formatTournamentAddOnDivision(option)}</option>
                              ))}
                            </select>
                            <div className="min-h-11 rounded-xl border border-dashed border-[#D7D0C2] bg-white px-3 py-3 text-xs text-[#5F655C]">
                              {addOnType === 'longest_drive' ? 'Choose separate Longest Drive holes when needed.' : 'Choose one or two par 3 holes.'}
                            </div>

                            {addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot' ? (
                              <div className="rounded-xl border border-[#D7D0C2] bg-white px-3 py-3 text-sm text-[#18341D] md:col-span-2 xl:col-span-4">
                                <div className="font-semibold text-[#18341D]">Eligible holes: Par 3 holes only</div>
                                {parThreeHoles.length > 0 ? (
                                  <>
                                    <div className="mt-1 text-xs text-[#5F655C]">Choose up to two Closest to the Pin holes for each active division.</div>
                                    <div className={`mt-3 grid gap-4 ${liveDivision === 'both' ? 'md:grid-cols-2' : 'md:grid-cols-1'}`}>
                                      {(liveDivision === 'men' || liveDivision === 'both') ? (
                                        <div className="grid gap-2">
                                          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">Men&apos;s Closest to the Pin holes</div>
                                          <div className="grid gap-2 sm:grid-cols-2">
                                            {parThreeHoles.map((hole) => (
                                              <label key={`${addOnType}-men-hole-${hole}`} className="flex items-center gap-2 rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-3 py-2">
                                                <input
                                                  type="checkbox"
                                                  name={`men_holes_${addOnType}`}
                                                  value={hole}
                                                  defaultChecked={closestToPinSetup.menHoles.includes(hole)}
                                                  className="h-4 w-4 rounded border-[#CFC6B7]"
                                                />
                                                <span>Hole {hole}</span>
                                              </label>
                                            ))}
                                          </div>
                                        </div>
                                      ) : null}
                                      {(liveDivision === 'women' || liveDivision === 'both') ? (
                                        <div className="grid gap-2">
                                          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">Women&apos;s Closest to the Pin holes</div>
                                          <div className="grid gap-2 sm:grid-cols-2">
                                            {parThreeHoles.map((hole) => (
                                              <label key={`${addOnType}-women-hole-${hole}`} className="flex items-center gap-2 rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-3 py-2">
                                                <input
                                                  type="checkbox"
                                                  name={`women_holes_${addOnType}`}
                                                  value={hole}
                                                  defaultChecked={closestToPinSetup.womenHoles.includes(hole)}
                                                  className="h-4 w-4 rounded border-[#CFC6B7]"
                                                />
                                                <span>Hole {hole}</span>
                                              </label>
                                            ))}
                                          </div>
                                        </div>
                                      ) : null}
                                    </div>
                                  </>
                                ) : (
                                  <div className="mt-2 text-xs text-[#B42318]">Par-3 hole data is not available for this course yet.</div>
                                )}
                              </div>
                            ) : (
                              <div className="rounded-xl border border-[#D7D0C2] bg-white px-3 py-3 text-sm text-[#18341D] md:col-span-2 xl:col-span-4">
                                <div className="font-semibold text-[#18341D]">Longest Drive hole setup</div>
                                <div className="mt-1 text-xs text-[#5F655C]">
                                  {liveDivision === 'both'
                                    ? 'Men and Women can use different Longest Drive holes.'
                                    : 'Choose the Longest Drive hole for the active division.'}
                                </div>
                                <div className={`mt-3 grid gap-3 ${liveDivision === 'both' ? 'md:grid-cols-2' : 'md:grid-cols-1'}`}>
                                  {(liveDivision === 'men' || liveDivision === 'both') ? (
                                    <label className="grid gap-1">
                                      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">Men&apos;s Longest Drive hole</span>
                                      <select
                                        name={`men_hole_${addOnType}`}
                                        defaultValue={longestDriveSetup.menHole ?? ''}
                                        className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                                      >
                                        <option value="">Select hole</option>
                                        {HOLES.map((hole) => <option key={`${addOnType}-men-hole-${hole}`} value={hole}>Hole {hole}</option>)}
                                      </select>
                                    </label>
                                  ) : null}
                                  {(liveDivision === 'women' || liveDivision === 'both') ? (
                                    <label className="grid gap-1">
                                      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">Women&apos;s Longest Drive hole</span>
                                      <select
                                        name={`women_hole_${addOnType}`}
                                        defaultValue={longestDriveSetup.womenHole ?? ''}
                                        className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                                      >
                                        <option value="">Select hole</option>
                                        {HOLES.map((hole) => <option key={`${addOnType}-women-hole-${hole}`} value={hole}>Hole {hole}</option>)}
                                      </select>
                                    </label>
                                  ) : null}
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="flex justify-end">
                            <AdminButton type="submit">Save {definition.label}</AdminButton>
                          </div>
                        </form>
                      ) : (
                        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
                          <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Record Winner</div>
                            <div className="mt-1 text-sm text-[#5F655C]">
                              Select winners from tournament players. Division-specific player data is not available here yet, so the tournament roster is shown for selection.
                            </div>
                            <form action={saveTournamentAddOnWinnerAction} className="mt-4 grid gap-3">
                              <input type="hidden" name="tournament_id" value={tournament.id} />
                              <input type="hidden" name="add_on_type" value={addOnType} />
                              <ReturnViewInput view="event-add-ons" />
                              <EventAddOnContextInputs addOnType={addOnType} />
                              <EventAddOnPanelContextInputs panel="winner" />
                              {(liveDivision === 'men' || liveDivision === 'both') ? (
                                <div className="grid gap-2 rounded-xl border border-[#D7D0C2] bg-white px-3 py-3">
                                  <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                                    Men&apos;s winner
                                    {addOnType === 'longest_drive' && longestDriveSetup.menHole ? ` for Hole ${longestDriveSetup.menHole}` : ''}
                                    {addOnType !== 'longest_drive' && closestToPinSetup.menHoles.length === 1 ? ` for Hole ${closestToPinSetup.menHoles[0]}` : ''}
                                  </div>
                                  {addOnType === 'longest_drive' ? (
                                    <select name="men_tournament_player_id" defaultValue={simpleAddOnWinners.men?.playerId ?? ''} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
                                      <option value="">Select men's winner</option>
                                      {eligibleWinnerPlayers.map((player: any) => (
                                        <option key={`${addOnType}-men-winner-${player.id}`} value={player.id}>{tournamentPlayerWinnerLabel(player)}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <div className="grid gap-2">
                                      {closestToPinSetup.menHoles.map((hole) => (
                                        <div key={`${addOnType}-men-hole-winner-${hole}`} className="grid gap-1 rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-3 py-3">
                                          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">Men&apos;s Hole {hole}</div>
                                          <select name={`men_tournament_player_id_${hole}`} defaultValue={simpleAddOnWinnersByHole.men[hole]?.playerId ?? ''} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
                                            <option value="">Select winner for Hole {hole}</option>
                                            {eligibleWinnerPlayers.map((player: any) => (
                                              <option key={`${addOnType}-men-winner-${hole}-${player.id}`} value={player.id}>{tournamentPlayerWinnerLabel(player)}</option>
                                            ))}
                                          </select>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ) : null}
                              {(liveDivision === 'women' || liveDivision === 'both') ? (
                                <div className="grid gap-2 rounded-xl border border-[#D7D0C2] bg-white px-3 py-3">
                                  <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                                    Women&apos;s winner
                                    {addOnType === 'longest_drive' && longestDriveSetup.womenHole ? ` for Hole ${longestDriveSetup.womenHole}` : ''}
                                    {addOnType !== 'longest_drive' && closestToPinSetup.womenHoles.length === 1 ? ` for Hole ${closestToPinSetup.womenHoles[0]}` : ''}
                                  </div>
                                  {addOnType === 'longest_drive' ? (
                                    <select name="women_tournament_player_id" defaultValue={simpleAddOnWinners.women?.playerId ?? ''} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
                                      <option value="">Select women's winner</option>
                                      {eligibleWinnerPlayers.map((player: any) => (
                                        <option key={`${addOnType}-women-winner-${player.id}`} value={player.id}>{tournamentPlayerWinnerLabel(player)}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <div className="grid gap-2">
                                      {closestToPinSetup.womenHoles.map((hole) => (
                                        <div key={`${addOnType}-women-hole-winner-${hole}`} className="grid gap-1 rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-3 py-3">
                                          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">Women&apos;s Hole {hole}</div>
                                          <select name={`women_tournament_player_id_${hole}`} defaultValue={simpleAddOnWinnersByHole.women[hole]?.playerId ?? ''} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
                                            <option value="">Select winner for Hole {hole}</option>
                                            {eligibleWinnerPlayers.map((player: any) => (
                                              <option key={`${addOnType}-women-winner-${hole}-${player.id}`} value={player.id}>{tournamentPlayerWinnerLabel(player)}</option>
                                            ))}
                                          </select>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ) : null}
                              <div className="flex justify-end">
                                <AdminButton type="submit">{liveDivision === 'both' ? 'Save Winners' : 'Save Winner'}</AdminButton>
                              </div>
                            </form>
                          </div>
                          <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4 text-sm text-[#5F655C]">
                            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Current State</div>
                            <div className="mt-3 rounded-xl bg-white px-3 py-3">Current setup: {enabled ? holeLabel : 'Not configured'}</div>
                            <div className="mt-3 rounded-xl bg-white px-3 py-3">Winner: {winnerSummaryLabel}</div>
                          </div>
                        </div>
                      )}

                      {showEligiblePlayers ? (
                        <div className="mt-4 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Eligible Players</div>
                              <div className="mt-1 text-sm text-[#5F655C]">Eligible players stay hidden until staff asks to view them.</div>
                            </div>
                            <div>{compactBadge(`${eligibleWinnerPlayers.length} eligible`, eligibleWinnerPlayers.length > 0 ? 'success' : 'neutral')}</div>
                          </div>
                          <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                            {eligibleWinnerPlayers.slice(0, eligibilityPreviewLimit).map((player: any) => (
                              <div key={`${addOnType}-eligible-${player.id}`} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                                <div className="text-sm font-black text-[#18341D]">{tournamentPlayerWinnerLabel(player)}</div>
                                <div className="mt-1 text-xs text-[#5F655C]">{tournamentPlayerEligibleDetail(player)}</div>
                              </div>
                            ))}
                            {eligibleWinnerPlayers.length === 0 ? <div className="text-sm text-[#5F655C]">No eligible players available yet.</div> : null}
                          </div>
                          {Math.max(eligibleWinnerPlayers.length - eligibilityPreviewLimit, 0) > 0 ? (
                            <div className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                              Plus {Math.max(eligibleWinnerPlayers.length - eligibilityPreviewLimit, 0)} more eligible player{Math.max(eligibleWinnerPlayers.length - eligibilityPreviewLimit, 0) === 1 ? '' : 's'}.
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="mt-4 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] px-4 py-3 text-sm text-[#5F655C]">
                        {enabled ? `Division: ${formatTournamentAddOnDivision(currentDivision)} - ${holeLabel}` : 'This add-on is currently disabled.'}
                      </div>
                    </>
                  ) : (
                    <>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Workflow</div>
                      <div className="mt-2 text-sm font-black text-[#18341D]">
                        {scoreDetectedMode
                          ? 'Settings, entry pool, and detected results'
                          : manualWinnerMode
                            ? 'Record a winner from the eligible field'
                            : qualifierDrawMode
                                ? 'Eligible field, qualifiers, then draw/select winner'
                                : 'Paid entries, qualifiers, then draw/select winner'}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Holes</div>
                      <div className="mt-2 text-sm font-black text-[#18341D]">{holeLabel}</div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Division</div>
                      <div className="mt-2 text-sm font-black text-[#18341D]">{supportsDivisionSelection(addOnType) ? formatTournamentAddOnDivision(currentDivision) : 'Not used'}</div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">
                        {usesAutomaticRosterEligibility ? 'Eligible Players' : 'Entries'}
                      </div>
                      <div className="mt-2 text-lg font-black text-[#18341D]">{fieldCountLabel}</div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Qualifiers</div>
                      <div className="mt-2 text-lg font-black text-[#18341D]">{definition.supportsQualifiers || qualifierPaidMode ? qualifierCountDisplay : '-'}</div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Winner State</div>
                      <div className="mt-2 text-sm font-black text-[#18341D]">{winnerStateLabel}</div>
                    </div>
                  </div>

                  <form action={saveTournamentEventAddOnAction} className="mt-4 grid gap-4 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                    <input type="hidden" name="tournament_id" value={tournament.id} />
                    <input type="hidden" name="add_on_type" value={addOnType} />
                    <ReturnViewInput view="event-add-ons" />
                    <EventAddOnContextInputs addOnType={addOnType} />
                    <EventAddOnPanelContextInputs panel="setup" />
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                      <label className="flex items-center gap-2 text-sm font-semibold text-[#18341D]">
                        <input type="checkbox" name={`enabled_${addOnType}`} defaultChecked={enabled} className="h-4 w-4 rounded border-[#CFC6B7]" />
                        Enable {definition.label}
                      </label>
                      {definition.paidEntry ? (
                        <input
                          type="number"
                          name={`buy_in_amount_${addOnType}`}
                          min="0"
                          step="0.01"
                          defaultValue={addOn?.buy_in_amount ?? ''}
                          placeholder="Buy-in"
                          className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                        />
                      ) : (
                        <div className="min-h-11 rounded-xl border border-dashed border-[#D7D0C2] bg-white px-3 py-3 text-xs text-[#5F655C]">
                          All active tournament players are eligible automatically.
                        </div>
                      )}

                      {supportsDivisionSelection(addOnType) ? (
                        <select
                          name={`division_${addOnType}`}
                          defaultValue={currentDivision}
                          className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                        >
                          {divisionOptions.map((option) => (
                            <option key={`${addOnType}-division-${option}`} value={option}>{formatTournamentAddOnDivision(option)}</option>
                          ))}
                        </select>
                      ) : (
                        <div className="min-h-11 rounded-xl border border-dashed border-[#D7D0C2] bg-white px-3 py-3 text-xs text-[#5F655C]">
                          Division selection is not used for this add-on.
                        </div>
                      )}

                      <input
                        name={`hole_numbers_${addOnType}`}
                        defaultValue={eventAddOnHoles(addOn)}
                        placeholder="Hole numbers: 5,17"
                        className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                      />

                      {definition.supportsTargetDescription ? (
                        <input
                          name={`target_description_${addOnType}`}
                          defaultValue={eventAddOnTarget(addOn)}
                          placeholder="Target description"
                          className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]"
                        />
                      ) : (
                        <div className="min-h-11 rounded-xl border border-dashed border-[#D7D0C2] bg-white px-3 py-3 text-xs text-[#5F655C]">
                          No target description needed.
                        </div>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <AdminButton type="submit">Save {definition.label}</AdminButton>
                    </div>
                  </form>

                  {usesAutomaticRosterEligibility ? (
                    <div className="mt-4 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Eligibility Preview</div>
                      <div className="mt-1 text-sm text-[#5F655C]">
                        All active tournament players are automatically eligible for this add-on. No paid entry records are used.
                      </div>
                    </div>
                    <div>{compactBadge(`${defaultEligiblePlayers.length} active players`, defaultEligiblePlayers.length > 0 ? 'success' : 'neutral')}</div>
                  </div>
                  <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                    {eligibilityPreviewPlayers.length > 0 ? eligibilityPreviewPlayers.map((player: any) => (
                      <div key={`${addOnType}-eligible-${player.id}`} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                        <div className="text-sm font-black text-[#18341D]">{playerName(player.profile)}</div>
                        <div className="mt-1 text-xs text-[#5F655C]">Active tournament player</div>
                      </div>
                    )) : <div className="text-sm text-[#5F655C]">No active tournament players are currently eligible.</div>}
                  </div>
                  {additionalEligibleCount > 0 ? (
                    <div className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                      Plus {additionalEligibleCount} more active player{additionalEligibleCount === 1 ? '' : 's'}.
                    </div>
                  ) : null}
                    </div>
                  ) : null}

                  {scoreDetectedMode ? (
                    <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
                  <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Birdie Pot Results</div>
                    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Buy-In</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtCurrency(birdiePotResults.buy_in_amount)}</div></div>
                      <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Entries</div><div className="mt-2 text-lg font-black text-[#18341D]">{birdiePotResults.entered_players_count}</div></div>
                      <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Birdie Makers</div><div className="mt-2 text-lg font-black text-[#18341D]">{birdiePotResults.birdie_makers.length}</div></div>
                      <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Winner Group</div><div className="mt-2 text-lg font-black text-[#18341D]">{birdiePotResults.winner_group.length}</div></div>
                    </div>
                    <div className="mt-4 grid gap-4 xl:grid-cols-3">
                      <div>
                        <div className="text-sm font-black text-[#18341D]">Entered Players</div>
                        <div className="mt-3 grid gap-2">
                          {birdiePotResults.entered_players.length > 0 ? birdiePotResults.entered_players.map((player) => (
                            <div key={`event-add-on-entered-${player.user_id}`} className="rounded-xl border border-[#E1D9CA] bg-white px-3 py-2">
                              <div className="text-sm font-black text-[#18341D]">{birdiePotPlayerName(player)}</div>
                              <div className="mt-1 text-xs text-[#5F655C]">Birdies detected: {player.birdie_count ?? 0}</div>
                            </div>
                          )) : <div className="text-sm text-[#5F655C]">No active entries yet.</div>}
                        </div>
                      </div>
                      <div>
                        <div className="text-sm font-black text-[#18341D]">Birdie Makers</div>
                        <div className="mt-3 grid gap-2">
                          {birdiePotResults.birdie_makers.length > 0 ? birdiePotResults.birdie_makers.map((player) => (
                            <div key={`event-add-on-maker-${player.user_id}`} className="rounded-xl border border-[#E1D9CA] bg-white px-3 py-2">
                              <div className="text-sm font-black text-[#18341D]">{birdiePotPlayerName(player)}</div>
                              <div className="mt-1 text-xs text-[#5F655C]">Birdies detected: {player.birdie_count ?? 0}</div>
                            </div>
                          )) : <div className="text-sm text-[#5F655C]">No submitted birdies yet.</div>}
                        </div>
                      </div>
                      <div>
                        <div className="text-sm font-black text-[#18341D]">Winner Group</div>
                        <div className="mt-2 text-sm leading-6 text-[#5F655C]">Any entered player with one or more birdies shares the pot equally.</div>
                        <div className="mt-3 grid gap-2">
                          {birdiePotResults.winner_group.length > 0 ? birdiePotResults.winner_group.map((player) => (
                            <div key={`event-add-on-winner-${player.user_id}`} className="rounded-xl border border-[#E1D9CA] bg-white px-3 py-2">
                              <div className="text-sm font-black text-[#18341D]">{birdiePotPlayerName(player)}</div>
                              <div className="mt-1 text-xs text-[#5F655C]">Shares pot with all eligible birdie makers.</div>
                            </div>
                          )) : <div className="text-sm text-[#5F655C]">Winner group appears after the first submitted birdie.</div>}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Staff Workflow</div>
                    <div className="mt-3 grid gap-3 text-sm text-[#5F655C]">
                      <div className="rounded-xl bg-white px-3 py-3">Manage paid entries from player cards for Birdie Pot buy-ins.</div>
                      <div className="rounded-xl bg-white px-3 py-3">Birdies are detected only from submitted tournament scoring on the configured holes.</div>
                      <div className="rounded-xl bg-white px-3 py-3">No manual qualifier or manual winner actions are used for Birdie Pot.</div>
                    </div>
                  </div>
                    </div>
                  ) : null}

                  {(qualifierDrawMode || qualifierPaidMode) ? (
                    <div className={`mt-4 grid gap-5 ${qualifierPaidMode ? 'xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)_minmax(0,0.9fr)]' : 'xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]'}`}>
                  {qualifierPaidMode ? (
                    <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Paid Entry Pool</div>
                          <div className="mt-1 text-sm text-[#5F655C]">Entries are managed from player cards. Only active paid entrants can move into the qualifier or winner workflow.</div>
                        </div>
                        <div>{compactBadge(`${activeEntryCount} active`, activeEntryCount > 0 ? 'success' : 'neutral')}</div>
                      </div>
                      <div className="mt-4 grid gap-2">
                        {activeEntries.length > 0 ? activeEntries.map((entry) => {
                          const player = activeRoster.find((rosterPlayer: any) => rosterPlayer.id === entry.tournament_player_id)
                          const qualified = qualifiedPaidEntries.some((qualifier) => qualifier.tournament_player_id === entry.tournament_player_id)
                          return (
                            <div key={entry.id} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                              <div className="flex items-center justify-between gap-3">
                                <div className="text-sm font-black text-[#18341D]">{playerName(player?.profile)}</div>
                                <div>{qualified ? compactBadge('Qualified', 'success') : compactBadge('Waiting', 'neutral')}</div>
                              </div>
                            </div>
                          )
                        }) : <div className="text-sm text-[#5F655C]">No active paid entries yet.</div>}
                      </div>
                    </div>
                  ) : null}

                  {(qualifierDrawMode || qualifierPaidMode) ? (
                    <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Qualifier Pool</div>
                          <div className="mt-1 text-sm text-[#5F655C]">
                            {qualifierPaidMode
                              ? 'Record the qualified paid entrants here, then draw or select the winner from that qualified pool.'
                              : 'All active tournament players are eligible automatically. Record the players who hit the target condition, then draw or select the winner from that list.'}
                          </div>
                        </div>
                        <div>{compactBadge(`${workflowQualifiers.length} recorded`, workflowQualifiers.length > 0 ? 'success' : 'neutral')}</div>
                      </div>
                      <form action={saveTournamentAddOnQualifierAction} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                        <input type="hidden" name="tournament_id" value={tournament.id} />
                        <input type="hidden" name="add_on_type" value={addOnType} />
                        <ReturnViewInput view="event-add-ons" />
                        <EventAddOnContextInputs addOnType={addOnType} />
                        <EventAddOnPanelContextInputs panel="setup" />
                        <select name="tournament_player_id" defaultValue="" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
                          <option value="" disabled>{qualifierPaidMode ? 'Select qualified paid entrant' : 'Select qualifier player'}</option>
                          {(qualifierPaidMode
                            ? activeRoster.filter((player: any) => activeEntries.some((entry) => entry.tournament_player_id === player.id))
                            : activeRoster
                          ).map((player: any) => (
                            <option key={`${addOnType}-qualifier-${player.id}`} value={player.id}>{playerName(player.profile)}</option>
                          ))}
                        </select>
                        <input name="qualifier_notes" placeholder={qualifierPaidMode ? 'Optional qualifier note' : 'Optional qualifier note'} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
                        <AdminButton type="submit">{qualifierPaidMode ? 'Mark Qualified' : 'Add Qualifier'}</AdminButton>
                      </form>
                      <div className="mt-4 grid gap-2">
                        {workflowQualifiers.length > 0 ? workflowQualifiers.map((qualifier) => (
                          <div key={qualifier.id} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="truncate text-sm font-black text-[#18341D]">{qualifier.name}</div>
                                <div className="mt-1 text-xs text-[#5F655C]">{qualifierPaidMode ? 'Qualified from the paid entry pool.' : 'Qualified from the active tournament field.'}</div>
                              </div>
                              <form action={deleteTournamentAddOnQualifierAction}>
                                <input type="hidden" name="tournament_id" value={tournament.id} />
                                <input type="hidden" name="qualifier_id" value={qualifier.tournament_player_id ?? qualifier.id} />
                                <ReturnViewInput view="event-add-ons" />
                                <EventAddOnContextInputs addOnType={addOnType} />
                                <EventAddOnPanelContextInputs panel="setup" />
                                <AdminButton type="submit" variant="secondary" className="px-3 py-2 text-xs">Remove</AdminButton>
                              </form>
                            </div>
                          </div>
                        )) : <div className="text-sm text-[#5F655C]">{qualifierPaidMode ? 'No qualified paid entrants recorded yet.' : 'No qualifiers recorded yet.'}</div>}
                      </div>
                    </div>
                  ) : null}

                  <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Winner Workflow</div>
                    <div className="mt-1 text-sm text-[#5F655C]">
                      {addOnType === 'hit_the_dozer'
                        ? 'All qualified players share the pot. There is no random single winner.'
                        : 'Pick Winner randomly chooses one winner from the qualified player list.'}
                    </div>
                    {addOnType === 'hit_the_dozer' ? (
                      <div className="mt-4 rounded-xl bg-white px-4 py-3 text-sm text-[#5F655C]">
                        {workflowShareWinners.length > 0
                          ? `${workflowShareWinners.length} qualified player${workflowShareWinners.length === 1 ? '' : 's'} currently sharing the pot.`
                          : 'No dozer winners recorded yet.'}
                      </div>
                    ) : (
                      <div className="mt-4 flex flex-wrap gap-3">
                        <form action={drawTournamentAddOnWinnerAction}>
                          <input type="hidden" name="tournament_id" value={tournament.id} />
                          <input type="hidden" name="add_on_type" value={addOnType} />
                          <ReturnViewInput view="event-add-ons" />
                          <EventAddOnContextInputs addOnType={addOnType} />
                          <EventAddOnPanelContextInputs panel="setup" />
                          <AdminButton type="submit">Pick Winner</AdminButton>
                        </form>
                      </div>
                    )}
                  </div>
                    </div>
                  ) : null}

                  {manualWinnerMode ? (
                    <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
                  <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Winner Entry</div>
                    <div className="mt-1 text-sm text-[#5F655C]">
                      {definition.paidEntry ? 'Select the winner from active paid entrants for this add-on.' : 'All active tournament players are eligible automatically. Record the winner directly from the active tournament field.'}
                    </div>
                    <form action={saveTournamentAddOnWinnerAction} className="mt-4 grid gap-3">
                      <input type="hidden" name="tournament_id" value={tournament.id} />
                      <input type="hidden" name="add_on_type" value={addOnType} />
                      <ReturnViewInput view="event-add-ons" />
                      <EventAddOnContextInputs addOnType={addOnType} />
                      <EventAddOnPanelContextInputs panel="winner" />
                      <select name="tournament_player_id" defaultValue="" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
                        <option value="" disabled>Select winner player</option>
                        {eligibleWinnerPlayers.map((player: any) => (
                          <option key={`${addOnType}-manual-winner-${player.id}`} value={player.id}>{playerName(player.profile)}</option>
                        ))}
                      </select>
                      <input name="winner_notes" placeholder="Optional winner note" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
                      <div className="flex justify-end">
                        <AdminButton type="submit">Save Winner</AdminButton>
                      </div>
                    </form>
                  </div>
                  <div className="rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Current State</div>
                    <div className="mt-3 grid gap-3 text-sm text-[#5F655C]">
                      <div className="rounded-xl bg-white px-3 py-3">Hole: {holeLabel}</div>
                      {definition.paidEntry
                        ? <div className="rounded-xl bg-white px-3 py-3">Active paid entries: {activeEntryCount}</div>
                        : <div className="rounded-xl bg-white px-3 py-3">Eligible players: {defaultEligiblePlayers.length} active tournament players</div>}
                      <div className="rounded-xl bg-white px-3 py-3">Winner status: {winnerStateLabel}</div>
                    </div>
                  </div>
                    </div>
                  ) : null}

                  {!scoreDetectedMode ? (
                    <div className="mt-4 rounded-2xl border border-[#E1D9CA] bg-[#F8F5EE] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Winner Records</div>
                      <div className="mt-1 text-sm text-[#5F655C]">Final recorded winner state for this add-on.</div>
                    </div>
                    <div>{compactBadge(
                      addOnType === 'hit_the_dozer'
                        ? (workflowShareWinners.length > 0 ? `${workflowShareWinners.length} sharing pot` : 'No winners yet')
                        : addOnType === 'ball_in_sand' || addOnType === 'ball_in_water'
                          ? (workflowWinner?.name ?? 'No winners yet')
                          : (winners.length > 0 ? `${winners.length} recorded` : 'No winners yet'),
                      addOnType === 'hit_the_dozer'
                        ? (workflowShareWinners.length > 0 ? 'success' : 'neutral')
                        : addOnType === 'ball_in_sand' || addOnType === 'ball_in_water'
                          ? (workflowWinner ? 'success' : 'neutral')
                          : (winners.length > 0 ? 'success' : 'neutral'),
                    )}</div>
                  </div>
                  <div className="mt-4 grid gap-2">
                    {addOnType === 'hit_the_dozer'
                      ? (
                        workflowShareWinners.length > 0 ? workflowShareWinners.map((winner, index) => (
                          <div key={`${addOnType}-share-winner-${winner.playerId ?? index}`} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                            <div className="truncate text-sm font-black text-[#18341D]">{winner.name}</div>
                            <div className="mt-1 text-xs text-[#5F655C]">Shares the pot.</div>
                          </div>
                        )) : <div className="text-sm text-[#5F655C]">No dozer winners recorded yet.</div>
                      )
                      : addOnType === 'ball_in_sand' || addOnType === 'ball_in_water'
                        ? (
                          workflowWinner ? (
                            <div className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                              <div className="truncate text-sm font-black text-[#18341D]">{workflowWinner.name}</div>
                              <div className="mt-1 text-xs text-[#5F655C]">
                                {workflowWinner.pickedFromCount ? `Picked randomly from ${workflowWinner.pickedFromCount} qualified players.` : 'Winner recorded.'}
                              </div>
                            </div>
                          ) : <div className="text-sm text-[#5F655C]">No winners recorded yet.</div>
                        )
                        : simpleSetupAddOn ? (
                          <div className="grid gap-2">
                            {addOnType === 'longest_drive' ? (
                              <>
                                {(liveDivision === 'men' || liveDivision === 'both') ? (
                                  <div className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                                    <div className="text-sm font-black text-[#18341D]">Men&apos;s Longest Drive</div>
                                    <div className="mt-1 text-xs text-[#5F655C]">
                                      {longestDriveSetup.menHole ? `Hole ${longestDriveSetup.menHole}` : 'Hole Pending'} · Winner: {winnerNameLabel(simpleAddOnWinners.men)}
                                    </div>
                                  </div>
                                ) : null}
                                {(liveDivision === 'women' || liveDivision === 'both') ? (
                                  <div className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                                    <div className="text-sm font-black text-[#18341D]">Women&apos;s Longest Drive</div>
                                    <div className="mt-1 text-xs text-[#5F655C]">
                                      {longestDriveSetup.womenHole ? `Hole ${longestDriveSetup.womenHole}` : 'Hole Pending'} · Winner: {winnerNameLabel(simpleAddOnWinners.women)}
                                    </div>
                                  </div>
                                ) : null}
                              </>
                            ) : (
                              <>
                                {(liveDivision === 'men' || liveDivision === 'both') ? closestToPinSetup.menHoles.map((hole) => (
                                  <div key={`${addOnType}-winner-record-men-${hole}`} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                                    <div className="text-sm font-black text-[#18341D]">Men&apos;s Hole {hole}</div>
                                    <div className="mt-1 text-xs text-[#5F655C]">Winner: {winnerNameLabel(simpleAddOnWinnersByHole.men[hole])}</div>
                                  </div>
                                )) : null}
                                {(liveDivision === 'women' || liveDivision === 'both') ? closestToPinSetup.womenHoles.map((hole) => (
                                  <div key={`${addOnType}-winner-record-women-${hole}`} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                                    <div className="text-sm font-black text-[#18341D]">Women&apos;s Hole {hole}</div>
                                    <div className="mt-1 text-xs text-[#5F655C]">Winner: {winnerNameLabel(simpleAddOnWinnersByHole.women[hole])}</div>
                                  </div>
                                )) : null}
                              </>
                            )}
                          </div>
                        )
                        : winners.length > 0 ? winners.map((winner) => (
                            <div key={winner.id} className="rounded-xl border border-[#E1D9CA] bg-white px-4 py-3">
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-black text-[#18341D]">{birdiePotPlayerName(winner)}</div>
                                  <div className="mt-1 text-xs text-[#5F655C]">{winner.notes ?? 'Winner recorded.'}</div>
                                </div>
                                <form action={deleteTournamentAddOnWinnerAction}>
                                  <input type="hidden" name="tournament_id" value={tournament.id} />
                                  <input type="hidden" name="winner_id" value={winner.id} />
                                  <ReturnViewInput view="event-add-ons" />
                                  <EventAddOnContextInputs addOnType={addOnType} />
                                  <EventAddOnPanelContextInputs panel="winner" />
                                  <AdminButton type="submit" variant="secondary" className="px-3 py-2 text-xs">Remove</AdminButton>
                                </form>
                              </div>
                            </div>
                          )) : <div className="text-sm text-[#5F655C]">No winners recorded yet.</div>}
                  </div>
                    </div>
                  ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </AdminCard>
          )
        })}
      </div>
    </div>
  )
}

function RemovePlayersSection({ tournament, roster }: { tournament: any; roster: any[] }) {
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const activeRoster = roster.filter((player: any) => player.is_active)
  const removedRoster = roster.filter((player: any) => !player.is_active)
  const selectedSet = useMemo(() => new Set(selectedUserIds), [selectedUserIds])

  function toggleUser(userId: string) {
    setSelectedUserIds((current) => current.includes(userId) ? current.filter((value) => value !== userId) : [...current, userId])
  }

  function replaceSelection(userIds: string[]) {
    setSelectedUserIds(Array.from(new Set(userIds)))
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_20rem] lg:items-start">
      <AdminCard className="min-w-0 p-4">
        <div className="mb-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B42318]">Remove Players</div>
          <div className="mt-1 text-xl font-black text-[#18341D]">Destructive roster changes</div>
          <div className="mt-2 text-sm text-[#8E2C20]">Use this area only when players truly need to be removed from or restored to the tournament roster.</div>
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#FFF4F1] px-3 py-2 text-xs">
          <span className="font-bold text-[#18341D]">Selected: {selectedUserIds.length}</span>
          <button type="button" onClick={() => replaceSelection(activeRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#E0B4AD] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Active</button>
          <button type="button" onClick={() => replaceSelection(removedRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#E0B4AD] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Removed</button>
          <button type="button" onClick={() => setSelectedUserIds([])} className="rounded-lg border border-[#E0B4AD] bg-white px-2 py-1 font-semibold text-[#18341D]">Clear</button>
        </div>
        <div className="grid gap-2">
          {roster.map((player: any) => (
            <div key={player.id} className="rounded-xl border border-[#E1D9CA] bg-white px-3 py-2.5 shadow-sm">
              <div className="grid gap-2 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
                <div className="flex items-center justify-center">
                  <input type="checkbox" checked={selectedSet.has(player.user_id)} onChange={() => toggleUser(player.user_id)} className="h-5 w-5 rounded border-[#CFC6B7]" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="truncate text-sm font-black text-[#18341D]">{playerName(player.profile)}</div>
                    {player.is_active ? compactBadge('Active', 'success') : compactBadge('Removed')}
                    {player.isAssigned ? compactBadge('Assigned', 'info') : compactBadge('Unassigned', 'warning')}
                  </div>
                  <div className="mt-1 truncate text-xs text-[#5F655C]">{player.profile?.email ?? '-'}</div>
                </div>
              </div>
            </div>
          ))}
          {roster.length === 0 ? <div className="text-sm text-[#5F655C]">No players added yet.</div> : null}
        </div>
      </AdminCard>

      <div className="space-y-4 lg:sticky lg:top-4">
        <AdminCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B42318]">Confirm Removal</div>
          <div className="mt-2 text-sm text-[#5F655C]">This removes selected players from active roster workflows. They can be reactivated later below.</div>
          <form action={bulkUpdateTournamentPlayersAction} className="mt-4 grid gap-3">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <ReturnViewInput view="remove-players" />
            <input type="hidden" name="operation" value="remove" />
            <SelectedUserInputs userIds={selectedUserIds} />
            <ConfirmSubmitButton type="submit" variant="danger" confirmMessage={`Remove ${selectedUserIds.length} selected player(s) from the tournament roster?`} className="w-full">
              Remove Selected Players
            </ConfirmSubmitButton>
          </form>
        </AdminCard>

        <AdminCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Restore Removed Players</div>
          <div className="mt-2 text-sm text-[#5F655C]">Reactivate selected removed players if they need to return to the event.</div>
          <form action={bulkUpdateTournamentPlayersAction} className="mt-4 grid gap-3">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <ReturnViewInput view="remove-players" />
            <input type="hidden" name="operation" value="reactivate" />
            <SelectedUserInputs userIds={selectedUserIds} />
            <AdminButton type="submit" className="w-full">Reactivate Selected Players</AdminButton>
          </form>
        </AdminCard>
      </div>
    </div>
  )
}

function TeamsAndGroups({ tournament, teams, playGroups, activeRoster }: { tournament: any; teams: any[]; playGroups: any[]; activeRoster: any[] }) {
  const [detailPlayer, setDetailPlayer] = useState<any | null>(null)

  if (tournament.format_type === 'individual_stroke_play') {
    return (
      <div className="grid gap-5">
        <AdminCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Manual Tee Group</div>
          <div className="mt-2 text-sm text-[#5F655C]">Use this when you want to create or edit saved tee groups outside the roster tab.</div>
          <form action={saveIndividualPlayGroupAction} className="mt-5 grid gap-3">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <ReturnViewInput view="groups" />
            <div className="grid gap-3 md:grid-cols-3">
              <input name="name" placeholder="Group name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <input type="time" name="tee_time" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <select name="starting_hole" defaultValue="1" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{HOLES.map((hole) => <option key={`play-group-hole-${hole}`} value={hole}>Hole {hole}</option>)}</select>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => <PlayerSlot key={`play-group-slot-${index + 1}`} prefix="member_" slot={index + 1} players={activeRoster} />)}
            </div>
            <div><AdminButton type="submit">Save Group</AdminButton></div>
          </form>
        </AdminCard>

        <div className="grid gap-3">
          {playGroups.map((group) => (
            <details key={group.id} className="rounded-[24px] border border-[#DDD4C5] bg-[#FFFDF8] p-4 shadow-sm" open>
              <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#B6924F]">Saved Tee Group</div>
                  <div className="mt-1 truncate text-lg font-black text-[#18341D]">{group.name}</div>
                  <div className="mt-1 text-xs text-[#5F655C]">{fmtDisplayTime(group.tee_time)} · Hole {group.starting_hole ?? 1}</div>
                </div>
                <form action={deleteIndividualPlayGroupAction}>
                  <input type="hidden" name="tournament_id" value={tournament.id} />
                  <ReturnViewInput view="groups" />
                  <input type="hidden" name="group_id" value={group.id} />
                  <AdminButton type="submit" variant="danger" className="px-3 py-2 text-xs">Delete</AdminButton>
                </form>
              </summary>
              <form action={saveIndividualPlayGroupAction} className="mt-4 grid gap-3">
                <input type="hidden" name="tournament_id" value={tournament.id} />
                <ReturnViewInput view="groups" />
                <input type="hidden" name="group_id" value={group.id} />
                <div className="grid gap-3 md:grid-cols-3">
                  <input name="name" defaultValue={group.name} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
                  <input type="time" name="tee_time" defaultValue={fmtTime(group.tee_time) === 'No tee time' ? '' : fmtTime(group.tee_time)} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
                  <select name="starting_hole" defaultValue={String(group.starting_hole ?? 1)} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{HOLES.map((hole) => <option key={`${group.id}-${hole}`} value={hole}>Hole {hole}</option>)}</select>
                </div>
                <GroupMemberMiniRow
                  members={group.members}
                  label="Players"
                  fallback="No players assigned."
                  detail={`${group.name} (${fmtDisplayTime(group.tee_time)})`}
                  onOpenPlayer={setDetailPlayer}
                  selectedUserId={detailPlayer?.user_id ?? null}
                  renderEditor={(player) => (
                    <PlayerDetailEditor tournamentId={tournament.id} view="groups" player={player} onClose={() => setDetailPlayer(null)} />
                  )}
                />
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  {Array.from({ length: 4 }, (_, index) => <PlayerSlot key={`${group.id}-member-${index + 1}`} prefix="member_" slot={index + 1} players={activeRoster} selected={group.members[index]?.user_id ?? ''} />)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#5F655C]">Saved members shown above as mini-cards.</div>
                  <AdminButton type="submit" className="px-3 py-2 text-xs">Save Group</AdminButton>
                </div>
              </form>
            </details>
          ))}
          {playGroups.length === 0 ? <div className="text-sm text-[#5F655C]">No saved tee groups yet.</div> : null}
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-5">
      <AdminCard className="p-4">
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Manage Groups / Teams</div>
        <form action={saveTournamentTeamAction} className="mt-5 grid gap-3">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <ReturnViewInput view="groups" />
          <div className="grid gap-3 md:grid-cols-2">
            <input name="name" placeholder="Team name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <select name="starting_hole" defaultValue="1" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
              {HOLES.map((hole) => <option key={`new-team-hole-${hole}`} value={hole}>Hole {hole}</option>)}
            </select>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => <PlayerSlot key={`team-slot-${index + 1}`} prefix="member_" slot={index + 1} players={activeRoster} />)}
          </div>
          <div><AdminButton type="submit">Save Team</AdminButton></div>
        </form>
      </AdminCard>

      <div className="grid gap-3 lg:grid-cols-2">
        {teams.map((team) => (
          <details key={team.id} className="rounded-[24px] border border-[#DDD4C5] bg-[#FFFDF8] p-4 shadow-sm" open>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#B6924F]">Team</div>
                <div className="mt-1 truncate text-lg font-black text-[#18341D]">{team.name}</div>
                <div className="mt-1 text-xs text-[#5F655C]">Hole {team.starting_hole ?? 1}</div>
              </div>
              <form action={deleteTournamentTeamAction}>
                <input type="hidden" name="tournament_id" value={tournament.id} />
                <ReturnViewInput view="groups" />
                <input type="hidden" name="team_id" value={team.id} />
                <AdminButton type="submit" variant="danger" className="px-3 py-2 text-xs">Delete</AdminButton>
              </form>
            </summary>
            <form action={saveTournamentTeamAction} className="mt-4 grid gap-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="groups" />
              <input type="hidden" name="team_id" value={team.id} />
              <div className="grid gap-3 md:grid-cols-2">
                <input name="name" defaultValue={team.name} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
                <select name="starting_hole" defaultValue={String(team.starting_hole ?? 1)} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                  {HOLES.map((hole) => <option key={`${team.id}-${hole}`} value={hole}>Hole {hole}</option>)}
                </select>
              </div>
              <GroupMemberMiniRow members={team.members} label="Players" fallback="No players assigned." detail={`${team.name} · Hole ${team.starting_hole ?? 1}`} />
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => <PlayerSlot key={`${team.id}-slot-${index + 1}`} prefix="member_" slot={index + 1} players={activeRoster} selected={team.members[index]?.user_id ?? ''} />)}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#5F655C]">Saved members shown above as mini-cards.</div>
                <AdminButton type="submit" className="px-3 py-2 text-xs">Save Team</AdminButton>
              </div>
            </form>
          </details>
        ))}
        {teams.length === 0 ? <div className="text-sm text-[#5F655C]">No saved teams yet.</div> : null}
      </div>
    </div>
  )
}

function Pairings({ tournament, pairings, teams }: { tournament: any; pairings: any[]; teams: any[] }) {
  const teamsById = new Map(teams.map((team: any) => [team.id, team]))

  return (
    <div className="grid gap-5">
      <AdminCard className="p-4">
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Manage Pairings</div>
        <form action={saveTournamentPairingAction} className="mt-5 grid gap-3 md:grid-cols-4">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <ReturnViewInput view="pairings" />
          <select name="team_a_id" defaultValue="" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="" disabled>Team A</option>{teams.map((team: any) => <option key={`new-pair-a-${team.id}`} value={team.id}>{team.name}</option>)}</select>
          <select name="team_b_id" defaultValue="" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="" disabled>Team B</option>{teams.map((team: any) => <option key={`new-pair-b-${team.id}`} value={team.id}>{team.name}</option>)}</select>
          <select name="starting_hole" defaultValue="1" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{HOLES.map((hole) => <option key={`new-pair-hole-${hole}`} value={hole}>Hole {hole}</option>)}</select>
          <AdminButton type="submit">Save Pairing</AdminButton>
        </form>
      </AdminCard>

      <div className="grid gap-3 lg:grid-cols-2">
        {pairings.map((pairing: any) => (
          <details key={pairing.id} className="rounded-[24px] border border-[#DDD4C5] bg-[#FFFDF8] p-4 shadow-sm" open>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#B6924F]">Pairing</div>
                <div className="mt-1 truncate text-lg font-black text-[#18341D]">{teamsById.get(pairing.team_a_id)?.name ?? 'Team A'} vs {teamsById.get(pairing.team_b_id)?.name ?? 'Team B'}</div>
                <div className="mt-1 text-xs text-[#5F655C]">Hole {pairing.starting_hole ?? 1}</div>
              </div>
              <form action={deleteTournamentPairingAction}>
                <input type="hidden" name="tournament_id" value={tournament.id} />
                <ReturnViewInput view="pairings" />
                <input type="hidden" name="pairing_id" value={pairing.id} />
                <AdminButton type="submit" variant="danger" className="px-3 py-2 text-xs">Delete</AdminButton>
              </form>
            </summary>
            <form action={saveTournamentPairingAction} className="mt-4 grid gap-3 md:grid-cols-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="pairings" />
              <input type="hidden" name="pairing_id" value={pairing.id} />
              <select name="team_a_id" defaultValue={pairing.team_a_id} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{teams.map((team: any) => <option key={`${pairing.id}-a-${team.id}`} value={team.id}>{team.name}</option>)}</select>
              <select name="team_b_id" defaultValue={pairing.team_b_id} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{teams.map((team: any) => <option key={`${pairing.id}-b-${team.id}`} value={team.id}>{team.name}</option>)}</select>
              <select name="starting_hole" defaultValue={String(pairing.starting_hole ?? 1)} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{HOLES.map((hole) => <option key={`${pairing.id}-${hole}`} value={hole}>Hole {hole}</option>)}</select>
              <div className="md:col-span-3 grid gap-3">
                <GroupMemberMiniRow members={teamsById.get(pairing.team_a_id)?.members ?? []} label={teamsById.get(pairing.team_a_id)?.name ?? 'Team A'} fallback="No players assigned." detail={`Hole ${pairing.starting_hole ?? 1}`} />
                <GroupMemberMiniRow members={teamsById.get(pairing.team_b_id)?.members ?? []} label={teamsById.get(pairing.team_b_id)?.name ?? 'Team B'} fallback="No players assigned." detail={`Hole ${pairing.starting_hole ?? 1}`} />
              </div>
              <div className="md:col-span-3"><AdminButton type="submit" className="px-3 py-2 text-xs">Save Pairing</AdminButton></div>
            </form>
          </details>
        ))}
        {pairings.length === 0 ? <div className="text-sm text-[#5F655C]">No saved pairings yet.</div> : null}
      </div>
    </div>
  )
}

function IndividualTeeSheet({ tournament, playGroups, activeRoster }: { tournament: any; playGroups: any[]; activeRoster: any[] }) {
  const [detailPlayer, setDetailPlayer] = useState<any | null>(null)

  return (
    <div className="grid gap-5">
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tee Sheet</div>
        <div className="mt-2 text-sm text-[#5F655C]">Saved tee times render here from `play_groups` and `play_group_members`.</div>
      </AdminCard>

        <div className="grid gap-4">
        {playGroups.map((group) => (
          <AdminCard key={group.id}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tee Time</div>
                <div className="mt-2 text-2xl font-black text-[#18341D]">{fmtDisplayTime(group.tee_time)}</div>
                <div className="mt-1 text-sm text-[#5F655C]">Hole {group.starting_hole ?? 1} · {group.name}</div>
              </div>
              <form action={deleteIndividualPlayGroupAction}>
                <input type="hidden" name="tournament_id" value={tournament.id} />
                <ReturnViewInput view="tee-sheet" />
                <input type="hidden" name="group_id" value={group.id} />
                <AdminButton type="submit" variant="danger">Delete</AdminButton>
              </form>
            </div>
            <form action={saveIndividualPlayGroupAction} className="grid gap-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="tee-sheet" />
              <input type="hidden" name="group_id" value={group.id} />
              <div className="grid gap-3 md:grid-cols-3">
                <input name="name" defaultValue={group.name} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
                <input type="time" name="tee_time" defaultValue={fmtTime(group.tee_time) === 'No tee time' ? '' : fmtTime(group.tee_time)} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
                <select name="starting_hole" defaultValue={String(group.starting_hole ?? 1)} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{HOLES.map((hole) => <option key={`${group.id}-${hole}`} value={hole}>Hole {hole}</option>)}</select>
              </div>
              <GroupMemberMiniRow
                members={group.members}
                label="Players"
                fallback="No players assigned."
                detail={`${group.name} (${fmtDisplayTime(group.tee_time)})`}
                onOpenPlayer={setDetailPlayer}
                selectedUserId={detailPlayer?.user_id ?? null}
                renderEditor={(player) => (
                  <PlayerDetailEditor tournamentId={tournament.id} view="tee-sheet" player={player} onClose={() => setDetailPlayer(null)} />
                )}
              />
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => <PlayerSlot key={`${group.id}-tee-sheet-member-${index + 1}`} prefix="member_" slot={index + 1} players={activeRoster} selected={group.members[index]?.user_id ?? ''} />)}
              </div>
              <div className="flex justify-end">
                <AdminButton type="submit">Save Tee Group</AdminButton>
              </div>
            </form>
          </AdminCard>
        ))}
        {playGroups.length === 0 ? <div className="text-sm text-[#5F655C]">No tee times built yet.</div> : null}
      </div>
    </div>
  )
}

function TeamTeeSheet({ tournament, teams, pairings }: { tournament: any; teams: any[]; pairings: any[] }) {
  const teamsById = new Map(teams.map((team: any) => [team.id, team]))

  return (
    <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
      {HOLES.map((hole) => {
        const items = tournament.format_type === 'ironman_team_scramble'
          ? pairings.filter((pairing: any) => (pairing.starting_hole ?? 1) === hole)
          : teams.filter((team: any) => (team.starting_hole ?? 1) === hole)

        return (
          <AdminCard key={`tee-hole-${hole}`} className="p-4">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-[#B6924F]">Hole {hole}</div>
            <div className="mt-3 grid gap-3">
              {items.map((item: any) =>
                tournament.format_type === 'ironman_team_scramble' ? (
                  <form key={item.id} action={saveTournamentPairingAction} className="rounded-2xl bg-white p-3 shadow-sm">
                    <input type="hidden" name="tournament_id" value={tournament.id} />
                    <ReturnViewInput view="tee-sheet" />
                    <input type="hidden" name="pairing_id" value={item.id} />
                    <input type="hidden" name="team_a_id" value={item.team_a_id} />
                    <input type="hidden" name="team_b_id" value={item.team_b_id} />
                    <div className="text-sm font-black text-[#18341D]">{teamsById.get(item.team_a_id)?.name ?? 'Team A'} vs {teamsById.get(item.team_b_id)?.name ?? 'Team B'}</div>
                    <div className="mt-2 grid gap-2">
                      <GroupMemberMiniRow members={teamsById.get(item.team_a_id)?.members ?? []} label={teamsById.get(item.team_a_id)?.name ?? 'Team A'} fallback="No players assigned." detail={`Hole ${item.starting_hole ?? hole}`} />
                      <GroupMemberMiniRow members={teamsById.get(item.team_b_id)?.members ?? []} label={teamsById.get(item.team_b_id)?.name ?? 'Team B'} fallback="No players assigned." detail={`Hole ${item.starting_hole ?? hole}`} />
                    </div>
                    <select name="starting_hole" defaultValue={String(item.starting_hole ?? hole)} className="mt-3 min-h-10 w-full rounded-xl border border-[#D7D0C2] bg-white px-3 text-[#18341D]">{HOLES.map((optionHole) => <option key={`${item.id}-${optionHole}`} value={optionHole}>Hole {optionHole}</option>)}</select>
                    <AdminButton type="submit" className="mt-3 w-full">Move Pairing</AdminButton>
                  </form>
                ) : (
                  <form key={item.id} action={saveTournamentTeamAction} className="rounded-2xl bg-white p-3 shadow-sm">
                    <input type="hidden" name="tournament_id" value={tournament.id} />
                    <ReturnViewInput view="tee-sheet" />
                    <input type="hidden" name="team_id" value={item.id} />
                    <input type="hidden" name="name" value={item.name} />
                    {Array.from({ length: 4 }, (_, index) => <input key={`${item.id}-member-${index + 1}`} type="hidden" name={`member_${index + 1}`} value={item.members[index]?.user_id ?? ''} />)}
                    <div className="text-sm font-black text-[#18341D]">{item.name}</div>
                    <div className="mt-2">
                      <GroupMemberMiniRow members={item.members} label="Players" fallback="No players assigned." detail={`${item.name} · Hole ${item.starting_hole ?? hole}`} />
                    </div>
                    <select name="starting_hole" defaultValue={String(item.starting_hole ?? hole)} className="mt-3 min-h-10 w-full rounded-xl border border-[#D7D0C2] bg-white px-3 text-[#18341D]">{HOLES.map((optionHole) => <option key={`${item.id}-${optionHole}`} value={optionHole}>Hole {optionHole}</option>)}</select>
                    <AdminButton type="submit" className="mt-3 w-full">Move Team</AdminButton>
                  </form>
                ),
              )}
              {items.length === 0 ? <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-3 py-4 text-sm text-[#5F655C]">No assignment</div> : null}
            </div>
          </AdminCard>
        )
      })}
    </div>
  )
}

function CrossCards({ tournament, playGroups }: { tournament: any; playGroups: any[] }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {playGroups.map((group) => (
        <AdminCard key={group.id} className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Cross-Card Group</div>
              <div className="mt-1 text-lg font-black text-[#18341D]">{group.name}</div>
            </div>
            <form action={applyDefaultCrossCardAssignmentsAction}>
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <ReturnViewInput view="cross-cards" />
              <input type="hidden" name="group_id" value={group.id} />
              <AdminButton type="submit" variant="secondary" className="px-3 py-2 text-xs">Auto-Assign Defaults</AdminButton>
            </form>
          </div>
          <form action={saveCrossCardAssignmentsAction} className="grid gap-3">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <ReturnViewInput view="cross-cards" />
            <input type="hidden" name="group_id" value={group.id} />
            <div className="overflow-x-auto rounded-xl border border-[#E1D9CA] bg-white">
              <div className="grid min-w-[26rem] grid-cols-[minmax(9rem,1fr)_minmax(11rem,1fr)] gap-0 text-xs">
                <div className="border-b border-[#E1D9CA] bg-[#F6F1E8] px-3 py-2 font-bold uppercase tracking-[0.16em] text-[#8A857B]">Player</div>
                <div className="border-b border-l border-[#E1D9CA] bg-[#F6F1E8] px-3 py-2 font-bold uppercase tracking-[0.16em] text-[#8A857B]">Tracks Opponent</div>
              </div>
              {group.members.map((member: any) => (
                <div key={member.id} className="grid min-w-[26rem] grid-cols-[minmax(9rem,1fr)_minmax(11rem,1fr)] text-sm">
                  <div className="border-b border-[#E1D9CA] px-3 py-2 font-semibold text-[#18341D]">{playerName(member)}</div>
                  <div className="border-b border-l border-[#E1D9CA] px-2 py-1.5">
                    <select name={`target_${member.id}`} defaultValue={member.cross_card_target_user_id ?? ''} className="min-h-9 w-full rounded-lg border border-[#D7D0C2] bg-white px-2.5 text-sm text-[#18341D]">
                      <option value="">No assignment</option>
                      {group.members.filter((candidate: any) => candidate.user_id !== member.user_id).map((candidate: any) => <option key={`${member.id}-${candidate.id}`} value={candidate.user_id}>{playerName(candidate)}</option>)}
                    </select>
                  </div>
                </div>
              ))}
            </div>
            <div><AdminButton type="submit" className="px-3 py-2 text-xs">Save Cross-Card Assignments</AdminButton></div>
          </form>
        </AdminCard>
      ))}
      {playGroups.length === 0 ? <div className="text-sm text-[#5F655C]">Build tee groups first.</div> : null}
    </div>
  )
}

export function TournamentAdminControlCenter({ data, view, rosterTab = 'assigned', showNav = true, playersAddOnly = false, hidePlayerManagementTools = false, initialOpenAddOnType = null, initialOpenAddOnPanel = null }: Props) {
  const tournament = data.tournament
  const roster = data.roster ?? []
  const availableProfiles = data.availableProfiles ?? []
  const availableProfilesError = data.availableProfilesError ?? null
  const availableProfilesSource = data.availableProfilesSource ?? null
  const teams = data.teams ?? []
  const pairings = data.pairings ?? []
  const playGroups = data.playGroups ?? []
  const stablefordSpecialHoleRules = data.stablefordSpecialHoleRules ?? []
  const eventAddOns = data.eventAddOns ?? []
  const matchPlayMatches = data.matchPlayMatches ?? []
  const birdiePotAddon = data.birdiePotAddon ?? null
  const birdiePotResults = data.birdiePotResults ?? {
    enabled: birdiePotAddon?.enabled === true,
    buy_in_amount: Number(birdiePotAddon?.buy_in_amount ?? tournament.birdie_pot_amount ?? 0),
    entered_players_count: 0,
    total_pot_size: 0,
    entered_players: [],
    birdie_makers: [],
    winner_group: [],
  }
  const activeRoster = roster.filter((player: any) => player.is_active)
  const deleteMeta = {
    players: roster.length,
    competitions: (data.competitions ?? []).length,
    matches: matchPlayMatches.length,
    addOns: eventAddOns.length,
    playGroups: playGroups.length,
    teams: teams.length,
    pairings: pairings.length,
    rounds: Number(data.roundCount ?? 0),
    hasRelatedData:
      roster.length > 0
      || (data.competitions ?? []).length > 0
      || matchPlayMatches.length > 0
      || eventAddOns.length > 0
      || playGroups.length > 0
      || teams.length > 0
      || pairings.length > 0
      || Number(data.roundCount ?? 0) > 0,
  }

  const nav = [
    ['overview', 'Overview', true],
    ['basics', 'Edit Basics', true],
    ['details', 'Tournament Details', true],
    ['scoring', 'Scoring Setup', true],
    ['players', 'Signed Up Players', true],
    ['groups', 'Groups / Teams', true],
    ['pairings', 'Manage Pairings', tournament.format_type === 'ironman_team_scramble'],
    ['tee-sheet', 'Tee Sheet', true],
    ['cross-cards', 'Cross-Card Assignments', tournament.format_type === 'individual_stroke_play'],
    ['remove-players', 'Remove Players', true],
  ] as const

  let content: ReactNode = <Overview tournament={tournament} view={view} />
  if (view === 'basics') content = <Basics tournament={tournament} view={view} deleteMeta={deleteMeta} />
  if (view === 'details') content = <Details tournament={tournament} view={view} />
  if (view === 'scoring') content = <ScoringSetup tournament={tournament} view={view} stablefordSpecialHoleRules={stablefordSpecialHoleRules} />
  if (view === 'players') content = <SignedUpPlayers tournament={tournament} roster={roster} playGroups={playGroups} eventAddOns={eventAddOns} availableProfiles={availableProfiles} availableProfilesError={availableProfilesError} availableProfilesSource={availableProfilesSource} rosterTab={rosterTab} addOnly={playersAddOnly} hidePlayerManagementTools={hidePlayerManagementTools} />
  if (view === 'groups') content = <TeamsAndGroups tournament={tournament} teams={teams} playGroups={playGroups} activeRoster={activeRoster} />
  if (view === 'pairings' && tournament.format_type === 'ironman_team_scramble') content = <Pairings tournament={tournament} pairings={pairings} teams={teams} />
  if (view === 'tee-sheet') content = tournament.format_type === 'individual_stroke_play' ? <IndividualTeeSheet tournament={tournament} playGroups={playGroups} activeRoster={activeRoster} /> : <TeamTeeSheet tournament={tournament} teams={teams} pairings={pairings} />
  if (view === 'cross-cards' && tournament.format_type === 'individual_stroke_play') content = <CrossCards tournament={tournament} playGroups={playGroups} />
  if (view === 'remove-players') content = <RemovePlayersSection tournament={tournament} roster={roster} />

  return (
    <div className="space-y-6">
      {showNav ? (
        <div className="flex flex-wrap gap-3">
          {nav.filter((item) => item[2]).map((item) => <SectionLink key={item[0]} tournamentId={tournament.id} currentView={view} view={item[0]} label={item[1]} />)}
        </div>
      ) : null}
      {content}
    </div>
  )
}
