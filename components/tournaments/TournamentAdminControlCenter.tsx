'use client'

import { Fragment, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { ConfirmSubmitButton } from '@/components/ConfirmSubmitButton'
import { SearchableEntityPicker } from '@/components/tournaments/SearchableEntityPicker'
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
  saveIndividualPlayGroupAction,
  saveTournamentPairingAction,
  saveTournamentTeamAction,
  updateTournamentBasicsAction,
  updateTournamentDetailsAction,
  updateTournamentScoringAction,
} from '@/app/tournaments/[id]/actions'
import {
  addPlayerToTournamentAction,
  bulkUpdateTournamentPlayersAction,
  createManualPlayerToTournamentAction,
  updateTournamentPlayerProfileAction,
} from '@/app/tournaments/[id]/players/actions'

type Props = {
  data: any
  view: string
  rosterTab?: string
}

const HOLES = Array.from({ length: 18 }, (_, index) => index + 1)
const MEMBER_STATUS_OPTIONS = [
  { value: 'member', label: 'Member' },
  { value: 'guest', label: 'Guest' },
  { value: 'sub', label: 'Sub' },
  { value: 'league', label: 'League' },
]
const DEFAULT_TOURNAMENT_COURSE = 'Coal Creek Golf Resort'

function fmtRange(startDate: string | null | undefined, endDate: string | null | undefined) {
  if (!startDate && !endDate) return '-'
  if (startDate === endDate) return startDate
  return `${startDate ?? '-'} to ${endDate ?? '-'}`
}

function fmtFormat(value: string) {
  if (value === 'scramble') return 'Scramble'
  if (value === 'ironman_team_scramble') return 'Ironman Team Scramble'
  return 'Individual Stroke Play'
}

function fmtScoringFormat(value: string | null | undefined) {
  return value === 'stableford' ? 'Stableford' : 'Stroke Play'
}

function fmtStablefordMode(value: string | null | undefined) {
  if (value === 'net') return 'Net'
  if (value === 'modified') return 'Modified'
  return 'Standard'
}

function fmtModifiedStablefordPreset(value: string | null | undefined) {
  if (value === 'club_default') return 'Default preset: Albatross 4, Eagle 3, Birdie 2, Par 1, Bogey 0, More than bogey -1'
  return 'No preset selected'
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

function playerName(profile: any) {
  if (!profile) return 'Unknown player'
  const full = `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim()
  return full || profile.email || profile.id
}

function memberNames(members: any[]) {
  const names = members.map((member) => playerName(member.profile)).filter(Boolean)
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
            name={playerName(player.profile)}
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
                name={playerName(member.profile)}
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
  onClose,
}: {
  tournamentId: string
  view: string
  player: any | null
  onClose: () => void
}) {
  if (!player) return null

  const profile = player.profile ?? {}

  return (
    <AdminCard className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Player Detail</div>
          <div className="mt-1 text-xl font-black text-[#18341D]">{playerName(profile)}</div>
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
        <input type="hidden" name="user_id" value={player.user_id} />
        <ReturnViewInput view={view} />
        <div className="grid gap-3 md:grid-cols-2">
          <input name="first_name" defaultValue={profile.first_name ?? ''} placeholder="First name" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <input name="last_name" defaultValue={profile.last_name ?? ''} placeholder="Last name" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <input name="email" defaultValue={profile.email ?? ''} type="email" placeholder="player@example.com" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D] md:col-span-2" />
          <input name="flight" defaultValue={profile.flight ?? ''} placeholder="Flight" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <input name="handicap" defaultValue={profile.handicap ?? ''} type="number" step="0.1" min="-10" max="54" placeholder="Handicap" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]" />
          <select name="member_status" defaultValue={profile.member_status ?? ''} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
            <option value="">Member status</option>
            {MEMBER_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select name="tournament_is_active" defaultValue={player.is_active ? 'active' : 'removed'} className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D]">
            <option value="active">Active in Tournament</option>
            <option value="removed">Removed from Tournament</option>
          </select>
          <input name="phone_number" defaultValue={profile.phone_number ?? ''} placeholder="Phone number" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-3 text-sm text-[#18341D] md:col-span-2" />
          <textarea name="notes" defaultValue={profile.notes ?? ''} placeholder="Notes" rows={4} className="rounded-xl border border-[#D7D0C2] bg-white px-3 py-2 text-sm text-[#18341D] md:col-span-2" />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#CFC6B7] bg-white px-4 py-2 text-sm font-semibold text-[#18341D]">
            Cancel
          </button>
          <AdminButton type="submit">Save Player</AdminButton>
        </div>
      </form>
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
    label: playerName(player.profile ?? player),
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
        <form action={deleteTournamentAction}>
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <ReturnViewInput view={view} />
          <ConfirmSubmitButton type="submit" variant="danger" confirmMessage={`Delete "${tournament.name}"? This cannot be undone.`}>
            Delete Tournament
          </ConfirmSubmitButton>
        </form>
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

function Basics({ tournament, view }: { tournament: any; view: string }) {
  return (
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
          <select name="event_template" defaultValue={tournament.event_template} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="standard_tournament">Standard Tournament</option><option value="mens_night">Men&apos;s Night</option><option value="ladies_night">Ladies&apos; Night</option><option value="mixed_night">Mixed Night</option><option value="league_night">League Night</option><option value="stableford_7_day">7-Day Stableford</option></select>
          <select name="start_mode" defaultValue={tournament.start_mode} className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="sequential">Sequential</option><option value="shotgun_start">Shotgun Start</option></select>
        </div>
        <div><AdminButton type="submit">Save Basics</AdminButton></div>
      </form>
    </AdminCard>
  )
}

function ScoringSetup({ tournament, view, stablefordSpecialHoleRules }: { tournament: any; view: string; stablefordSpecialHoleRules: any[] }) {
  const specialHoleRules = stablefordSpecialHoleRules ?? []
  const specialRuleByHole = new Map(specialHoleRules.map((rule: any) => [Number(rule.hole_number), rule]))
  const stableford7Day = tournament.event_template === 'stableford_7_day'

  return (
    <div className="grid gap-5">
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Scoring Setup</div>
        <div className="mt-2 text-sm leading-6 text-[#5F655C]">
          Stableford v1 scaffolding only. This stores event-level scoring settings and special-hole flags without changing player scoring screens or leaderboard math yet.
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Scoring Format</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtScoringFormat(tournament.scoring_format)}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Stableford Mode</div><div className="mt-2 text-lg font-black text-[#18341D]">{fmtStablefordMode(tournament.stableford_mode)}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Modified Preset</div><div className="mt-2 text-sm font-black text-[#18341D]">{tournament.stableford_mode === 'modified' ? fmtModifiedStablefordPreset(tournament.stableford_modified_preset) : 'Not used'}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Handicap</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.handicap_enabled ? 'Enabled' : 'Disabled'}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Hole Count</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.hole_count ?? 18}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Rounds</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.unlimited_rounds_allowed ? 'Unlimited' : 'Single / limited'}</div></div>
          <div className="rounded-2xl bg-white p-4"><div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Best Rounds Count</div><div className="mt-2 text-lg font-black text-[#18341D]">{tournament.best_rounds_count ?? 'Not set'}</div></div>
        </div>
      </AdminCard>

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
              <select name="stableford_mode" defaultValue={tournament.stableford_mode ?? 'standard'} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                <option value="standard">Standard Stableford</option>
                <option value="net">Net Stableford</option>
                <option value="modified">Modified Stableford</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-bold text-[#18341D]">Modified Stableford Preset</label>
              <select name="stableford_modified_preset" defaultValue={tournament.stableford_modified_preset ?? 'club_default'} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                <option value="club_default">Default preset: Albatross 4, Eagle 3, Birdie 2, Par 1, Bogey 0, More than bogey -1</option>
              </select>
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
            Modified Stableford preset: Albatross 4, Eagle 3, Birdie 2, Par 1, Bogey 0, More than bogey -1.
          </div>
          <div>
            <div className="text-sm font-bold text-[#18341D]">Special Hole Rules</div>
            {stableford7Day ? (
              <>
                <div className="mt-2 text-sm leading-6 text-[#5F655C]">7-Day Stableford locks special-hole configuration to Hole 6 only. Saving this form preserves Hole 6 as must-hole-out plus stroke tally tracking.</div>
                <div className="mt-4 rounded-2xl border border-[#E7DFD1] bg-white p-4">
                  <div className="text-sm font-black text-[#18341D]">Hole 6</div>
                  <div className="mt-3 space-y-2 text-sm text-[#5F655C]">
                    <label className="flex items-center gap-2">
                      <input
                        name="must_hole_out_6"
                        type="checkbox"
                        defaultChecked={true}
                        className="h-4 w-4 rounded border-[#B9B1A3]"
                      />
                      Must hole out
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        name="track_stroke_tally_6"
                        type="checkbox"
                        defaultChecked={true}
                        className="h-4 w-4 rounded border-[#B9B1A3]"
                      />
                      Track stroke tally
                    </label>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="mt-2 text-sm leading-6 text-[#5F655C]">This is the saved baseline shape for hole-specific Stableford/event rules. Hole-level scoring behavior is not implemented yet.</div>
                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {HOLES.map((hole) => {
                    const rule = specialRuleByHole.get(hole)
                    return (
                      <div key={hole} className="rounded-2xl border border-[#E7DFD1] bg-white p-4">
                        <div className="text-sm font-black text-[#18341D]">Hole {hole}</div>
                        <div className="mt-3 space-y-2 text-sm text-[#5F655C]">
                          <label className="flex items-center gap-2">
                            <input
                              name={`must_hole_out_${hole}`}
                              type="checkbox"
                              defaultChecked={!!rule?.must_hole_out}
                              className="h-4 w-4 rounded border-[#B9B1A3]"
                            />
                            Must hole out
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              name={`track_stroke_tally_${hole}`}
                              type="checkbox"
                              defaultChecked={!!rule?.track_stroke_tally}
                              className="h-4 w-4 rounded border-[#B9B1A3]"
                            />
                            Track stroke tally
                          </label>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>
          <div><AdminButton type="submit">Save Scoring Setup</AdminButton></div>
        </form>
      </AdminCard>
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
          TODO: if these fields are not in `public.tournaments` yet, add the migration before relying on saves outside local/dev environments.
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
  availableProfiles,
  availableProfilesError,
  availableProfilesSource,
  rosterTab,
}: {
  tournament: any
  roster: any[]
  playGroups: any[]
  availableProfiles: any[]
  availableProfilesError?: string | null
  availableProfilesSource?: string | null
  rosterTab?: string
}) {
  const assignFormId = `assign-selected-${tournament.id}`
  const activeRoster = roster.filter((player: any) => player.is_active)
  const selectedRosterTab = rosterTab === 'unassigned' ? 'unassigned' : 'assigned'
  const assignedRoster = roster.filter((player: any) => player.isAssigned)
  const unassignedRoster = roster.filter((player: any) => !player.isAssigned)
  const visibleRoster = selectedRosterTab === 'assigned' ? assignedRoster : unassignedRoster
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const [detailPlayer, setDetailPlayer] = useState<any | null>(null)
  const availableProfileOptions = availableProfiles.map((profile: any) => ({
    id: profile.id,
    label: playerName(profile),
    searchText: profile.email ?? '',
  }))
  const selectedUserIdSet = useMemo(() => new Set(selectedUserIds), [selectedUserIds])
  const selectedVisibleCount = visibleRoster.filter((player: any) => selectedUserIdSet.has(player.user_id)).length
  const rosterByUserId = useMemo(() => new Map(roster.map((player: any) => [player.user_id, player])), [roster])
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

  function replaceSelection(userIds: string[]) {
    setSelectedUserIds(Array.from(new Set(userIds)))
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_22rem] lg:items-start">
      <AdminCard className="min-w-0 p-4 lg:min-h-[42rem]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Signed Up Players</div>
            <div className="mt-1 text-xl font-black text-[#18341D]">Roster and assignment status</div>
          </div>
          <div className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#18341D] shadow-sm">{activeRoster.length} active</div>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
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
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#F6F1E8] px-3 py-2 text-xs">
          <span className="font-bold text-[#18341D]">Selected: {selectedUserIds.length}</span>
          <button type="button" onClick={() => replaceSelection(visibleRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Visible</button>
          <button type="button" onClick={() => replaceSelection(assignedRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Assigned</button>
          <button type="button" onClick={() => replaceSelection(unassignedRoster.map((player: any) => player.user_id))} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Select All Not Assigned</button>
          <button type="button" onClick={() => setSelectedUserIds([])} className="rounded-lg border border-[#CFC6B7] bg-white px-2 py-1 font-semibold text-[#18341D]">Clear</button>
          <span className="text-[#5F655C]">Visible selected: {selectedVisibleCount}</span>
        </div>
        <div className="grid gap-2">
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
                    detailBuilder={(player) => player.assignmentLabel ?? `${group.name} (${fmtDisplayTime(group.tee_time)})`}
                    onOpenPlayer={setDetailPlayer}
                    selectedUserId={detailPlayer?.user_id ?? null}
                    renderEditor={(player) => (
                      <PlayerDetailEditor tournamentId={tournament.id} view="players" player={player} onClose={() => setDetailPlayer(null)} />
                    )}
                  />
                </div>
              ))}
              {assignedRoster.length === 0 ? <div className="text-sm text-[#5F655C]">No assigned players yet.</div> : null}
            </>
          ) : (
            <GroupedPlayerCardRow
              players={selectedRosterTab === 'assigned' ? assignedRoster : unassignedCards}
              detailBuilder={(player) => assignmentSummary(player)}
              onOpenPlayer={setDetailPlayer}
              selectedUserId={detailPlayer?.user_id ?? null}
              renderEditor={(player) => (
                <PlayerDetailEditor tournamentId={tournament.id} view="players" player={player} onClose={() => setDetailPlayer(null)} />
              )}
            />
          )}
          {roster.length === 0 ? <div className="text-sm text-[#5F655C]">No players added yet.</div> : null}
          {roster.length > 0 && visibleRoster.length === 0 && !(tournament.format_type === 'individual_stroke_play' && selectedRosterTab === 'assigned') ? (
            <div className="text-sm text-[#5F655C]">
              {selectedRosterTab === 'assigned' ? 'No assigned players yet.' : 'No unassigned players right now.'}
            </div>
          ) : null}
        </div>
      </AdminCard>

      <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
        <AdminCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Add Existing Player</div>
          <form action={addPlayerToTournamentAction} className="mt-5 grid gap-3">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <ReturnViewInput view="players" />
            <div className="rounded-2xl bg-[#F4EFE6] px-3 py-2 text-xs font-semibold text-[#5F655C]">
              Available players: {availableProfiles.length}. Source: {availableProfilesSource ?? 'unknown'}
            </div>
            {availableProfilesError ? (
              <div className="rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-3 py-2 text-xs font-semibold text-[#8E2C20]">
                Available player error: {availableProfilesError}
              </div>
            ) : null}
            <SearchableEntityPicker
              name="user_id"
              options={availableProfileOptions}
              placeholder="Type to search players"
              emptyMessage="No players match search."
              errorMessage={availableProfilesError}
            />
            <AdminButton type="submit">Add Existing Player</AdminButton>
          </form>
        </AdminCard>

        <AdminCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Create Manual Player</div>
          <form action={createManualPlayerToTournamentAction} className="mt-5 grid gap-3">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <ReturnViewInput view="players" />
            <input name="first_name" placeholder="First name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <input name="last_name" placeholder="Last name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <input name="email" type="email" placeholder="player@example.com" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <AdminButton type="submit">Create and Add</AdminButton>
          </form>
        </AdminCard>

        {tournament.format_type === 'individual_stroke_play' ? (
          <AdminCard className="p-4">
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
          <AdminCard className="p-4">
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
          <AdminCard className="p-4">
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
                  <div className="border-b border-[#E1D9CA] px-3 py-2 font-semibold text-[#18341D]">{playerName(member.profile)}</div>
                  <div className="border-b border-l border-[#E1D9CA] px-2 py-1.5">
                    <select name={`target_${member.id}`} defaultValue={member.cross_card_target_user_id ?? ''} className="min-h-9 w-full rounded-lg border border-[#D7D0C2] bg-white px-2.5 text-sm text-[#18341D]">
                      <option value="">No assignment</option>
                      {group.members.filter((candidate: any) => candidate.user_id !== member.user_id).map((candidate: any) => <option key={`${member.id}-${candidate.id}`} value={candidate.user_id}>{playerName(candidate.profile)}</option>)}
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

export function TournamentAdminControlCenter({ data, view, rosterTab = 'assigned' }: Props) {
  const tournament = data.tournament
  const roster = data.roster ?? []
  const availableProfiles = data.availableProfiles ?? []
  const availableProfilesError = data.availableProfilesError ?? null
  const availableProfilesSource = data.availableProfilesSource ?? null
  const loaderDebug = data.loaderDebug ?? []
  const teams = data.teams ?? []
  const pairings = data.pairings ?? []
  const playGroups = data.playGroups ?? []
  const stablefordSpecialHoleRules = data.stablefordSpecialHoleRules ?? []
  const activeRoster = roster.filter((player: any) => player.is_active)
  const successfulQueries = loaderDebug.filter((entry: any) => entry.ok).map((entry: any) => entry.query).join(', ') || 'none'
  const failedQueries = loaderDebug.filter((entry: any) => !entry.ok)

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
  if (view === 'basics') content = <Basics tournament={tournament} view={view} />
  if (view === 'details') content = <Details tournament={tournament} view={view} />
  if (view === 'scoring') content = <ScoringSetup tournament={tournament} view={view} stablefordSpecialHoleRules={stablefordSpecialHoleRules} />
  if (view === 'players') content = <SignedUpPlayers tournament={tournament} roster={roster} playGroups={playGroups} availableProfiles={availableProfiles} availableProfilesError={availableProfilesError} availableProfilesSource={availableProfilesSource} rosterTab={rosterTab} />
  if (view === 'groups') content = <TeamsAndGroups tournament={tournament} teams={teams} playGroups={playGroups} activeRoster={activeRoster} />
  if (view === 'pairings' && tournament.format_type === 'ironman_team_scramble') content = <Pairings tournament={tournament} pairings={pairings} teams={teams} />
  if (view === 'tee-sheet') content = tournament.format_type === 'individual_stroke_play' ? <IndividualTeeSheet tournament={tournament} playGroups={playGroups} activeRoster={activeRoster} /> : <TeamTeeSheet tournament={tournament} teams={teams} pairings={pairings} />
  if (view === 'cross-cards' && tournament.format_type === 'individual_stroke_play') content = <CrossCards tournament={tournament} playGroups={playGroups} />
  if (view === 'remove-players') content = <RemovePlayersSection tournament={tournament} roster={roster} />

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border-2 border-[#B42318] bg-[#FFF1F3] px-4 py-3 text-sm font-black text-[#B42318]">
        TEMP MARKER: LIVE `TournamentAdminControlCenter.tsx` render. View: {view}. Roster rows: {roster.length}. Available player rows: {availableProfiles.length}. {availableProfilesError ? `Available player query error: ${availableProfilesError}` : 'Available player query loaded.'}
      </div>
      <div className="rounded-2xl border border-[#D7D0C2] bg-[#FFFDF8] px-4 py-3 text-sm text-[#5F655C]">
        <div className="font-bold text-[#18341D]">Loader Debug</div>
        <div className="mt-1">Succeeded: {successfulQueries}</div>
        {failedQueries.length > 0 ? failedQueries.map((entry: any) => (
          <div key={entry.query} className="mt-1 text-[#8E2C20]">Failed `{entry.query}`: {entry.message}</div>
        )) : <div className="mt-1 text-[#1E6B34]">No failing subqueries.</div>}
      </div>
      <div className="flex flex-wrap gap-3">
        {nav.filter((item) => item[2]).map((item) => <SectionLink key={item[0]} tournamentId={tournament.id} currentView={view} view={item[0]} label={item[1]} />)}
      </div>
      {content}
    </div>
  )
}
