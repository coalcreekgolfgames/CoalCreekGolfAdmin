'use client'

import Link from 'next/link'
import { useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { createTournamentAction } from '@/app/tournaments/new/actions'
import {
  formatTournamentFormat,
  isMatchPlayTournamentFormat,
  type AdminTournamentFormatType,
} from '@/lib/tournamentFormats'

type EventTemplate = 'standard_tournament' | 'mens_night' | 'ladies_night' | 'mixed_night' | 'league_night' | 'stableford_7_day' | 'ryder_cup'
type FormatType = AdminTournamentFormatType
type ScoringFormat = 'stroke_play' | 'stableford'
type StablefordMode = 'standard' | 'net' | 'modified'
type StablefordModifiedPreset = 'club_default'
type Visibility = 'public' | 'private'
type BirdieShareMode = 'single_share' | 'multiple_shares'
type RoundAcceptanceRule = 'scorekeeper_final' | 'one_other_app_user_confirms' | 'majority_app_users' | 'admin_finalizes' | 'all_app_users_confirm' | 'cross_card_compare'
type LiveScoringMode = 'hole_by_hole_live' | 'round_end_only'
type LeaderboardVisibility = 'participants_only' | 'tournament_public' | 'admin_only'
type StartMode = 'sequential' | 'shotgun_start'
type DateMode = 'single_day' | 'date_range'
type StepKey = 'basics' | 'format' | 'start' | 'setup' | 'review'

type TeamDraft = { id: string; name: string; startingHole: string }
type PairingDraft = { id: string; name: string; teamAId: string; teamBId: string; startingHole: string }
type BookingItem = { name: string; players: number; format: string }
type SpecialHoleRuleDraft = { holeNumber: number; mustHoleOut: boolean; trackStrokeTally: boolean }

type TemplateConfig = {
  label: string
  badge: string
  description: string
  defaults: {
    visibility: Visibility
    recurring: boolean
    playerCount: string
    startMode: StartMode
    liveScoringMode: LiveScoringMode
    leaderboardVisibility: LeaderboardVisibility
    birdiePotEnabled: boolean
    birdiePotAmount: string
    format?: FormatType
    roundAcceptanceRule?: RoundAcceptanceRule
    scoringFormat?: ScoringFormat
    stablefordMode?: StablefordMode
    stablefordModifiedPreset?: StablefordModifiedPreset
    handicapEnabled?: boolean
    holeCount?: string
    unlimitedRoundsAllowed?: boolean
    bestRoundsCount?: string
    specialHoleRules?: SpecialHoleRuleDraft[]
  }
}

type Answers = {
  template: EventTemplate
  format: FormatType
  startMode: StartMode
  name: string
  description: string
  dateMode: DateMode
  startDate: string
  endDate: string
  playerCount: string
  visibility: Visibility
  roundAcceptanceRule: RoundAcceptanceRule
  liveScoringMode: LiveScoringMode
  leaderboardVisibility: LeaderboardVisibility
  birdiePotEnabled: boolean
  birdiePotShareMode: BirdieShareMode
  birdiePotAmount: string
  recurring: boolean
  scoringFormat: ScoringFormat
  stablefordMode: StablefordMode
  stablefordModifiedPreset: StablefordModifiedPreset
  handicapEnabled: boolean
  holeCount: string
  unlimitedRoundsAllowed: boolean
  bestRoundsCount: string
  specialHoleRules: SpecialHoleRuleDraft[]
  teams: TeamDraft[]
  pairings: PairingDraft[]
}

const STEPS: StepKey[] = ['basics', 'format', 'start', 'setup', 'review']
const HOLES = Array.from({ length: 18 }, (_, i) => String(i + 1))
const BOOKINGS: Record<string, BookingItem[]> = {
  '2026-07-10': [{ name: 'Senior League Morning', players: 32, format: 'Stroke Play' }],
  '2026-07-12': [{ name: 'Member Invitational', players: 144, format: 'Stroke Play' }],
  '2026-07-13': [{ name: 'Corporate Scramble', players: 72, format: 'Scramble' }],
}

const TEMPLATES: Record<EventTemplate, TemplateConfig> = {
  standard_tournament: { label: 'Standard Tournament', badge: 'Flexible', description: 'Blank foundation for normal events.', defaults: { visibility: 'public', recurring: false, playerCount: '72', startMode: 'sequential', liveScoringMode: 'hole_by_hole_live', leaderboardVisibility: 'tournament_public', birdiePotEnabled: false, birdiePotAmount: '5' } },
  mens_night: { label: "Men's Night", badge: 'Template', description: 'Recurring evening shell using the same tournament system.', defaults: { visibility: 'private', recurring: true, playerCount: '36', startMode: 'sequential', liveScoringMode: 'hole_by_hole_live', leaderboardVisibility: 'participants_only', birdiePotEnabled: false, birdiePotAmount: '5', format: 'individual_stroke_play' } },
  ladies_night: { label: "Ladies' Night", badge: 'Template', description: 'Recurring evening shell with different defaults only.', defaults: { visibility: 'private', recurring: true, playerCount: '36', startMode: 'sequential', liveScoringMode: 'hole_by_hole_live', leaderboardVisibility: 'participants_only', birdiePotEnabled: false, birdiePotAmount: '5', format: 'individual_stroke_play' } },
  mixed_night: { label: 'Mixed Night', badge: 'Template', description: 'Prefills a mixed event that can still switch formats.', defaults: { visibility: 'private', recurring: true, playerCount: '32', startMode: 'shotgun_start', liveScoringMode: 'hole_by_hole_live', leaderboardVisibility: 'participants_only', birdiePotEnabled: false, birdiePotAmount: '5', format: 'scramble' } },
  league_night: { label: 'League Night', badge: 'Template', description: 'Foundation for recurring league scheduling and admin control.', defaults: { visibility: 'private', recurring: true, playerCount: '24', startMode: 'shotgun_start', liveScoringMode: 'round_end_only', leaderboardVisibility: 'participants_only', birdiePotEnabled: false, birdiePotAmount: '5', format: 'individual_stroke_play', roundAcceptanceRule: 'admin_finalizes' } },
  stableford_7_day: { label: '7-Day Stableford', badge: 'Stableford', description: 'Scaffold for a week-long Stableford event with best-round tracking and a special hole rule.', defaults: { visibility: 'public', recurring: false, playerCount: '144', startMode: 'sequential', liveScoringMode: 'round_end_only', leaderboardVisibility: 'tournament_public', birdiePotEnabled: false, birdiePotAmount: '5', format: 'individual_stroke_play', roundAcceptanceRule: 'scorekeeper_final', scoringFormat: 'stableford', stablefordMode: 'standard', handicapEnabled: false, holeCount: '18', unlimitedRoundsAllowed: true, bestRoundsCount: '4', specialHoleRules: [{ holeNumber: 6, mustHoleOut: true, trackStrokeTally: true }] } },
  ryder_cup: { label: 'Ryder Cup', badge: 'Team Match', description: 'Team A vs Team B tournament with sessions, matches, and a team scoreboard.', defaults: { visibility: 'private', recurring: false, playerCount: '24', startMode: 'sequential', liveScoringMode: 'round_end_only', leaderboardVisibility: 'participants_only', birdiePotEnabled: false, birdiePotAmount: '5', format: 'singles_match_play', roundAcceptanceRule: 'scorekeeper_final', scoringFormat: 'stroke_play', stablefordMode: 'standard', handicapEnabled: true, holeCount: '18', unlimitedRoundsAllowed: false, bestRoundsCount: '', specialHoleRules: [] } },
}

const prettyFormat = (v: FormatType) => formatTournamentFormat(v)
const prettyScoringFormat = (v: ScoringFormat) => v === 'stableford' ? 'Stableford' : 'Stroke Play'
const prettyStablefordMode = (v: StablefordMode) => v === 'net' ? 'Net' : v === 'modified' ? 'Modified' : 'Standard'
const prettyModifiedStablefordPreset = (v: StablefordModifiedPreset) => v === 'club_default' ? 'Default preset: Albatross 4, Eagle 3, Birdie 2, Par 1, Bogey 0, More than bogey -1' : v
const prettyStartMode = (v: StartMode) => v === 'shotgun_start' ? 'Shotgun Start' : 'Sequential'
const prettyLeaderboard = (v: LeaderboardVisibility) => v === 'tournament_public' ? 'Tournament Public' : v === 'admin_only' ? 'Admin Only' : 'Participants Only'
const prettyAcceptance = (v: RoundAcceptanceRule) => ({ scorekeeper_final: 'Scorekeeper Final', one_other_app_user_confirms: 'One Other App User Confirms', majority_app_users: 'Majority of App Users', admin_finalizes: 'Admin Finalizes', all_app_users_confirm: 'All App Users Confirm', cross_card_compare: 'Cross-Card Compare' }[v])
const prettyLive = (v: LiveScoringMode) => v === 'hole_by_hole_live' ? 'Hole-by-Hole Live' : 'Round-End Only'
const eventCategory = (t: EventTemplate) => t === 'stableford_7_day' || t === 'ryder_cup' ? 'standard_tournament' : t
const storedEventTemplate = (t: EventTemplate) => t === 'ryder_cup' ? 'standard_tournament' : t
const tournamentMode = (t: EventTemplate) => t === 'ryder_cup' ? 'ryder_cup' : 'standard'
const createId = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}`
const createTeam = (name: string, hole = '1'): TeamDraft => ({ id: createId('team'), name, startingHole: hole })
const createPairing = (teamAId = '', teamBId = '', hole = '1'): PairingDraft => ({ id: createId('pairing'), name: '', teamAId, teamBId, startingHole: hole })
const defaultAcceptance = (f: FormatType): RoundAcceptanceRule => f === 'ironman_team_scramble' ? 'cross_card_compare' : 'scorekeeper_final'
const DEFAULT_TOURNAMENT_COURSE = 'Coal Creek Golf Resort'

function defaultSpecialHoleRules() {
  return [] as SpecialHoleRuleDraft[]
}

function lockedSpecialHoleRules(template: EventTemplate) {
  return template === 'stableford_7_day'
    ? [{ holeNumber: 6, mustHoleOut: true, trackStrokeTally: true }]
    : null
}

function formatDateString(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function buildCalendarDays(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1)
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0)
  const days: Array<Date | null> = Array.from({ length: first.getDay() }, () => null)
  for (let day = 1; day <= last.getDate(); day += 1) days.push(new Date(date.getFullYear(), date.getMonth(), day))
  while (days.length % 7 !== 0) days.push(null)
  return days
}

function bookingSummary(dateKey: string) {
  const items = BOOKINGS[dateKey] || []
  const totalPlayers = items.reduce((sum, item) => sum + item.players, 0)
  return { items, totalPlayers, label: totalPlayers >= 144 ? 'Full-course event' : totalPlayers >= 72 ? 'Busy day' : items.length ? 'Partially booked' : 'Open date' }
}

function normalizeSetup(format: FormatType, teams: TeamDraft[], pairings: PairingDraft[]) {
  if (format === 'scramble') return { teams: teams.length ? teams : [createTeam('Team 1', '1'), createTeam('Team 2', '2')], pairings: [] as PairingDraft[] }
  if (format === 'ironman_team_scramble') {
    const nextTeams = teams.length >= 2 ? teams : [createTeam('Ironman Team A', '1'), createTeam('Ironman Team B', '1')]
    return { teams: nextTeams, pairings: pairings.length ? pairings : [createPairing(nextTeams[0].id, nextTeams[1].id, '1')] }
  }
  return { teams: [] as TeamDraft[], pairings: [] as PairingDraft[] }
}

function applyTemplateDefaults(current: Answers, template: EventTemplate): Answers {
  const config = TEMPLATES[template]
  const format = config.defaults.format ?? current.format
  const setup = normalizeSetup(format, current.teams, current.pairings)
  return {
    ...current,
    template,
    format,
    visibility: config.defaults.visibility,
    recurring: config.defaults.recurring,
    playerCount: config.defaults.playerCount,
    startMode: config.defaults.startMode,
    liveScoringMode: config.defaults.liveScoringMode,
    leaderboardVisibility: config.defaults.leaderboardVisibility,
    birdiePotEnabled: config.defaults.birdiePotEnabled,
    birdiePotAmount: config.defaults.birdiePotAmount,
    roundAcceptanceRule: config.defaults.roundAcceptanceRule ?? defaultAcceptance(format),
    scoringFormat: config.defaults.scoringFormat ?? 'stroke_play',
    stablefordMode: config.defaults.stablefordMode ?? 'standard',
    stablefordModifiedPreset: config.defaults.stablefordModifiedPreset ?? 'club_default',
    handicapEnabled: config.defaults.handicapEnabled ?? false,
    holeCount: config.defaults.holeCount ?? '18',
    unlimitedRoundsAllowed: config.defaults.unlimitedRoundsAllowed ?? false,
    bestRoundsCount: config.defaults.bestRoundsCount ?? '',
    specialHoleRules: config.defaults.specialHoleRules ?? defaultSpecialHoleRules(),
    teams: setup.teams,
    pairings: setup.pairings,
  }
}

function initialAnswers() {
  return applyTemplateDefaults({
    template: 'standard_tournament',
    format: 'individual_stroke_play',
    startMode: 'sequential',
    name: '',
    description: '',
    dateMode: 'single_day',
    startDate: '',
    endDate: '',
    playerCount: '72',
    visibility: 'public',
    roundAcceptanceRule: 'scorekeeper_final',
    liveScoringMode: 'hole_by_hole_live',
    leaderboardVisibility: 'tournament_public',
    birdiePotEnabled: false,
    birdiePotShareMode: 'single_share',
    birdiePotAmount: '5',
    recurring: false,
    scoringFormat: 'stroke_play',
    stablefordMode: 'standard',
    stablefordModifiedPreset: 'club_default',
    handicapEnabled: false,
    holeCount: '18',
    unlimitedRoundsAllowed: false,
    bestRoundsCount: '',
    specialHoleRules: defaultSpecialHoleRules(),
    teams: [],
    pairings: [],
  }, 'standard_tournament')
}

function Card({ active, onClick, title, description, children }: { active?: boolean; onClick?: () => void; title: string; description: string; children?: ReactNode }) {
  const classes = active ? 'border-[#B6924F] bg-[#FFF8EA] shadow-lg' : 'border-[#D7D0C2] bg-white hover:border-[#B6924F] hover:shadow-xl'
  return onClick ? (
    <button type="button" onClick={onClick} className={`rounded-[24px] border p-5 text-left shadow-sm transition ${classes}`}>
      <div className="text-lg font-black text-[#18341D]">{title}</div>
      <div className="mt-2 text-sm leading-6 text-[#666B63]">{description}</div>
      {children}
    </button>
  ) : (
    <div className={`rounded-[24px] border p-5 text-left shadow-sm ${classes}`}>
      <div className="text-lg font-black text-[#18341D]">{title}</div>
      <div className="mt-2 text-sm leading-6 text-[#666B63]">{description}</div>
      {children}
    </div>
  )
}

export function TournamentForm() {
  const today = new Date()
  const [answers, setAnswers] = useState<Answers>(initialAnswers)
  const [step, setStep] = useState<StepKey>('basics')
  const [calendarMonth, setCalendarMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const [selectedDay, setSelectedDay] = useState(formatDateString(today))
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isPending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)

  const calendarDays = buildCalendarDays(calendarMonth)
  const dayInfo = bookingSummary(selectedDay)
  const ryderCupMode = answers.template === 'ryder_cup'
  const visibleSteps: StepKey[] = ryderCupMode ? ['basics', 'review'] : STEPS
  const safeStep = visibleSteps.includes(step) ? step : 'basics'
  const stepIndex = visibleSteps.indexOf(safeStep)
  const teamFormat = answers.format === 'scramble' || answers.format === 'ironman_team_scramble'
  const matchPlayFormat = isMatchPlayTournamentFormat(answers.format)
  const submitDisabled = isSubmitting || isPending
  const canContinueBasics = Boolean(answers.name.trim() && answers.startDate && (answers.dateMode === 'single_day' || answers.endDate) && Number(answers.playerCount) >= 2 && Number(answers.playerCount) <= 144)
  const canContinueSetup = useMemo(() => {
    if (answers.format === 'scramble') return answers.teams.some((team) => team.name.trim())
    if (answers.format === 'ironman_team_scramble') return answers.teams.filter((team) => team.name.trim()).length >= 2 && answers.pairings.some((pairing) => pairing.teamAId && pairing.teamBId && pairing.teamAId !== pairing.teamBId)
    return true
  }, [answers])

  const summary = [
    ['Template', TEMPLATES[answers.template].label],
    ['Format', ryderCupMode ? 'Ryder Cup' : prettyFormat(answers.format)],
    ['Scoring', prettyScoringFormat(answers.scoringFormat)],
    ...(answers.scoringFormat === 'stableford' ? [['Stableford Mode', prettyStablefordMode(answers.stablefordMode)]] as const : []),
    ['Start Mode', prettyStartMode(answers.startMode)],
    ['Players', answers.playerCount || '—'],
    ['Visibility', answers.visibility === 'public' ? 'Public' : 'Private'],
    ['Round Acceptance', prettyAcceptance(answers.roundAcceptanceRule)],
    ['Live Scoring', prettyLive(answers.liveScoringMode)],
    ['Leaderboard', prettyLeaderboard(answers.leaderboardVisibility)],
  ]

  const setPatch = (patch: Partial<Answers>) => setAnswers((current) => ({ ...current, ...patch }))
  const applyTemplate = (template: EventTemplate) => {
    setAnswers((current) => applyTemplateDefaults(current, template))
    if (template === 'ryder_cup' && step !== 'basics' && step !== 'review') {
      setStep('basics')
    }
  }
  const chooseFormat = (format: FormatType) => setAnswers((current) => ({
    ...current,
    format,
    roundAcceptanceRule: defaultAcceptance(format),
    scoringFormat: format === 'singles_match_play' || format === 'match_play_bracket' ? 'stroke_play' : current.scoringFormat,
    handicapEnabled: format === 'singles_match_play' || format === 'match_play_bracket' ? true : current.handicapEnabled,
    ...normalizeSetup(format, current.teams, current.pairings),
  }))
  const setSpecialHoleRule = (holeNumber: number, patch: Partial<SpecialHoleRuleDraft>) => {
    setAnswers((current) => {
      const lockedRules = lockedSpecialHoleRules(current.template)
      if (lockedRules) {
        return { ...current, specialHoleRules: lockedRules }
      }
      const existing = current.specialHoleRules.find((rule) => rule.holeNumber === holeNumber) ?? {
        holeNumber,
        mustHoleOut: false,
        trackStrokeTally: false,
      }
      const nextRule = { ...existing, ...patch }
      const remaining = current.specialHoleRules.filter((rule) => rule.holeNumber !== holeNumber)
      if (!nextRule.mustHoleOut && !nextRule.trackStrokeTally) {
        return { ...current, specialHoleRules: remaining }
      }
      return { ...current, specialHoleRules: [...remaining, nextRule].sort((a, b) => a.holeNumber - b.holeNumber) }
    })
  }
  const addTeam = () => setAnswers((current) => ({ ...current, teams: [...current.teams, createTeam(`Team ${current.teams.length + 1}`, current.startMode === 'shotgun_start' ? String((current.teams.length % 18) + 1) : '1')] }))
  const updateTeam = (id: string, patch: Partial<TeamDraft>) => setAnswers((current) => ({ ...current, teams: current.teams.map((team) => team.id === id ? { ...team, ...patch } : team) }))
  const removeTeam = (id: string) => setAnswers((current) => ({ ...current, teams: current.teams.filter((team) => team.id !== id), pairings: current.pairings.filter((pairing) => pairing.teamAId !== id && pairing.teamBId !== id) }))
  const addPairing = () => setAnswers((current) => ({ ...current, pairings: [...current.pairings, createPairing(current.teams[0]?.id ?? '', current.teams[1]?.id ?? '', '1')] }))
  const updatePairing = (id: string, patch: Partial<PairingDraft>) => setAnswers((current) => ({ ...current, pairings: current.pairings.map((pairing) => pairing.id === id ? { ...pairing, ...patch } : pairing) }))
  const removePairing = (id: string) => setAnswers((current) => ({ ...current, pairings: current.pairings.filter((pairing) => pairing.id !== id) }))
  const preventImplicitSubmit = (event: FormEvent<HTMLFormElement>) => event.preventDefault()
  const submitTournament = () => {
    if (submitDisabled) return

    const form = formRef.current
    if (!form) return

    setIsSubmitting(true)
    startTransition(async () => {
      try {
        await createTournamentAction(new FormData(form))
      } finally {
        setIsSubmitting(false)
      }
    })
  }

  return (
    <form ref={formRef} onSubmit={preventImplicitSubmit} className="grid gap-6">
      <input type="hidden" name="tournament_mode" value={tournamentMode(answers.template)} />
      <input type="hidden" name="event_template" value={storedEventTemplate(answers.template)} />
      <input type="hidden" name="event_category" value={eventCategory(answers.template)} />
      <input type="hidden" name="format_type" value={answers.format} />
      <input type="hidden" name="start_mode" value={answers.startMode} />
      <input type="hidden" name="name" value={answers.name} />
      <input type="hidden" name="description" value={answers.description} />
      <input type="hidden" name="course_name" value={DEFAULT_TOURNAMENT_COURSE} />
      <input type="hidden" name="start_date" value={answers.startDate} />
      <input type="hidden" name="end_date" value={answers.dateMode === 'date_range' ? answers.endDate : answers.startDate} />
      <input type="hidden" name="max_active_players" value={answers.playerCount} />
      <input type="hidden" name="visibility" value={answers.visibility} />
      <input type="hidden" name="round_acceptance_rule" value={answers.roundAcceptanceRule} />
      <input type="hidden" name="scoring_format" value={answers.scoringFormat} />
      <input type="hidden" name="stableford_mode" value={answers.stablefordMode} />
      <input type="hidden" name="stableford_modified_preset" value={answers.stablefordModifiedPreset} />
      <input type="hidden" name="hole_count" value={answers.holeCount} />
      <input type="hidden" name="best_rounds_count" value={answers.bestRoundsCount} />
      <input type="hidden" name="special_hole_rules" value={JSON.stringify(answers.specialHoleRules)} />
      <input type="hidden" name="live_scoring_mode" value={answers.liveScoringMode} />
      <input type="hidden" name="leaderboard_visibility" value={answers.leaderboardVisibility} />
      <input type="hidden" name="birdie_pot_share_mode" value={answers.birdiePotShareMode} />
      <input type="hidden" name="birdie_pot_amount" value={answers.birdiePotAmount} />
      <input type="hidden" name="status" value="active" />
      <input type="hidden" name="default_payout_mode" value="pay_weekly" />
      <input type="hidden" name="invite_code" value="" />
      <input type="hidden" name="recurrence_rule" value={answers.recurring ? `template:${answers.template}` : ''} />
      <input type="hidden" name="builder_teams" value={JSON.stringify(answers.teams)} />
      <input type="hidden" name="builder_pairings" value={JSON.stringify(answers.pairings)} />
      <input type="checkbox" name="birdie_pot_enabled" checked={answers.birdiePotEnabled} readOnly className="hidden" />
      <input type="checkbox" name="is_recurring" checked={answers.recurring} readOnly className="hidden" />
      <input type="checkbox" name="handicap_enabled" checked={answers.handicapEnabled} readOnly className="hidden" />
      <input type="checkbox" name="unlimited_rounds_allowed" checked={answers.unlimitedRoundsAllowed} readOnly className="hidden" />
      <input type="checkbox" name="invite_code_active" checked readOnly className="hidden" />
      <input type="checkbox" name="allow_direct_add" checked readOnly className="hidden" />

      <div className="overflow-hidden rounded-[32px] border border-black/5 bg-[linear-gradient(135deg,#18341D,#2F5A35_55%,#1F4A29)] p-8 text-white shadow-2xl">
        <div className="text-xs font-bold uppercase tracking-[0.28em] text-[#D7C08A]">Coal Creek Admin</div>
        <h1 className="mt-3 text-4xl font-black tracking-tight">Build Tournament</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-white/85">Foundation builder for event templates, team formats, and shotgun starts. Templates prefill defaults without creating separate systems.</p>
        <div className={`mt-6 grid gap-3 ${ryderCupMode ? 'md:grid-cols-2' : 'md:grid-cols-5'}`}>
          {visibleSteps.map((item, idx) => (
            <button key={item} type="button" onClick={() => setStep(item)} className={`rounded-2xl border px-4 py-3 text-left ${step === item ? 'border-[#D7C08A] bg-white/15' : 'border-white/15 bg-black/10'}`}>
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#D7C08A]">Step {idx + 1}</div>
              <div className="mt-1 text-sm font-semibold capitalize text-white">{item}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-[30px] border border-[#D9D1C3] bg-[#FFFDF8] p-8 shadow-lg">
          {step === 'basics' ? (
            <div className="space-y-8">
              <div><div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Step 1</div><h2 className="mt-3 text-3xl font-black text-[#18341D]">Event Basics</h2></div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {Object.entries(TEMPLATES).map(([key, template]) => (
                  <Card key={key} active={answers.template === key} onClick={() => applyTemplate(key as EventTemplate)} title={template.label} description={template.description}>
                    <div className="mt-4 inline-flex rounded-full bg-[#F4F0E7] px-3 py-1 text-xs font-bold uppercase tracking-[0.18em] text-[#2F5A35]">{template.badge}</div>
                  </Card>
                ))}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div><label className="text-sm font-bold text-[#18341D]">Tournament Name</label><input value={answers.name} onChange={(e) => setPatch({ name: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" /></div>
                <div><label className="text-sm font-bold text-[#18341D]">Expected Players</label><input type="number" min="2" max="144" value={answers.playerCount} onChange={(e) => setPatch({ playerCount: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" /></div>
              </div>
              {!ryderCupMode ? <div><label className="text-sm font-bold text-[#18341D]">Description</label><textarea rows={4} value={answers.description} onChange={(e) => setPatch({ description: e.target.value })} className="mt-2 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-[#18341D]" /></div> : null}
              {!ryderCupMode ? <div className="grid gap-4 md:grid-cols-2">
                <Card title="Visibility" description={answers.visibility === 'public' ? 'Public tournament discovery enabled.' : 'Private access only.'}><div className="mt-4 flex gap-2"><button type="button" onClick={() => setPatch({ visibility: 'public' })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.visibility === 'public' ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Public</button><button type="button" onClick={() => setPatch({ visibility: 'private' })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.visibility === 'private' ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Private</button></div></Card>
                <Card title="Schedule Pattern" description={answers.recurring ? 'Recurring event container.' : 'One-time event container.'}><div className="mt-4 flex gap-2"><button type="button" onClick={() => setPatch({ recurring: false })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${!answers.recurring ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>One-time</button><button type="button" onClick={() => setPatch({ recurring: true })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.recurring ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Recurring</button></div></Card>
              </div> : null}
              <div className="grid gap-4 md:grid-cols-2">
                <Card active={answers.dateMode === 'single_day'} onClick={() => setPatch({ dateMode: 'single_day', endDate: '' })} title="Single Day" description="Use one date for the event." />
                <Card active={answers.dateMode === 'date_range'} onClick={() => setPatch({ dateMode: 'date_range' })} title="Date Range" description="Use start and end dates." />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div><label className="text-sm font-bold text-[#18341D]">{answers.dateMode === 'date_range' ? 'Start Date' : 'Tournament Date'}</label><input type="date" value={answers.startDate} onChange={(e) => setPatch({ startDate: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" /></div>
                {answers.dateMode === 'date_range' ? <div><label className="text-sm font-bold text-[#18341D]">End Date</label><input type="date" value={answers.endDate} onChange={(e) => setPatch({ endDate: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" /></div> : <Card title="Date Note" description="Single-day events reuse the selected day as the end date." />}
              </div>
            </div>
          ) : null}

          {step === 'format' ? (
            <div className="space-y-8">
              <div><div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Step 2</div><h2 className="mt-3 text-3xl font-black text-[#18341D]">Format</h2></div>
              {ryderCupMode ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <Card active title="Ryder Cup" description="Top-level team tournament mode: Team A vs Team B, sessions, Singles matches now, and Four-Ball, Foursomes, and Scramble planned later." />
                  <Card title="Setup Path" description="After creation, Admin opens the Ryder Cup setup page directly to name teams, assign players, create sessions, and build Singles matches." />
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  <Card active={answers.format === 'individual_stroke_play'} onClick={() => chooseFormat('individual_stroke_play')} title="Individual Stroke Play" description="Standard player-based event." />
                  <Card active={answers.format === 'scramble'} onClick={() => chooseFormat('scramble')} title="Scramble" description="Team creation and assigned starting holes." />
                  <Card active={answers.format === 'ironman_team_scramble'} onClick={() => chooseFormat('ironman_team_scramble')} title="Ironman Team Scramble" description="Teams, pairings, and manual matchup edits." />
                  <Card active={answers.format === 'singles_match_play'} onClick={() => chooseFormat('singles_match_play')} title="Singles Match Play" description="Head-to-head net match play using handicaps." />
                  <Card active={answers.format === 'match_play_bracket'} onClick={() => chooseFormat('match_play_bracket')} title="Match Play Bracket" description="Seeded bracket using handicapped match play." />
                </div>
              )}
              {!ryderCupMode ? <div className="grid gap-4 md:grid-cols-2">
                <Card title="Round Acceptance" description={prettyAcceptance(answers.roundAcceptanceRule)}><div className="mt-4 flex flex-wrap gap-2">{(answers.format === 'ironman_team_scramble' ? ['cross_card_compare'] : answers.format === 'scramble' ? ['scorekeeper_final'] : ['scorekeeper_final', 'one_other_app_user_confirms', 'majority_app_users', 'admin_finalizes', 'all_app_users_confirm']).map((value) => <button key={value} type="button" onClick={() => setPatch({ roundAcceptanceRule: value as RoundAcceptanceRule })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.roundAcceptanceRule === value ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>{prettyAcceptance(value as RoundAcceptanceRule)}</button>)}</div></Card>
                <Card title="Live Scoring" description={prettyLive(answers.liveScoringMode)}><div className="mt-4 flex gap-2"><button type="button" onClick={() => setPatch({ liveScoringMode: 'hole_by_hole_live' })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.liveScoringMode === 'hole_by_hole_live' ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Hole-by-Hole</button><button type="button" onClick={() => setPatch({ liveScoringMode: 'round_end_only' })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.liveScoringMode === 'round_end_only' ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Round-End Only</button></div></Card>
              </div> : null}
              {!ryderCupMode ? <div className="grid gap-4 md:grid-cols-2">
                <Card title="Leaderboard Visibility" description={prettyLeaderboard(answers.leaderboardVisibility)}><div className="mt-4 flex flex-wrap gap-2">{(['participants_only', 'tournament_public', 'admin_only'] as LeaderboardVisibility[]).map((value) => <button key={value} type="button" onClick={() => setPatch({ leaderboardVisibility: value })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.leaderboardVisibility === value ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>{prettyLeaderboard(value)}</button>)}</div></Card>
                <Card title="Optional Birdie Pot" description={answers.birdiePotEnabled ? `Explicitly enabled at $${answers.birdiePotAmount}` : 'No add-on will be created'}><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => setPatch({ birdiePotEnabled: false })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${!answers.birdiePotEnabled ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Off</button><button type="button" onClick={() => setPatch({ birdiePotEnabled: true })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.birdiePotEnabled ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>On</button>{answers.birdiePotEnabled ? <input type="number" min="1" value={answers.birdiePotAmount} onChange={(e) => setPatch({ birdiePotAmount: e.target.value })} className="min-h-10 w-24 rounded-xl border border-[#D7D0C2] bg-white px-3 text-[#18341D]" /> : null}</div></Card>
              </div> : null}
              {!ryderCupMode ? <div className="rounded-[24px] border border-[#D7D0C2] bg-white p-5 shadow-sm">
                <div className="text-lg font-black text-[#18341D]">Scoring Format</div>
                <div className="mt-2 text-sm leading-6 text-[#666B63]">
                  {matchPlayFormat
                    ? 'Match Play setup is managed in the mobile app for now. Net with Handicap Difference is the default scoring behavior for match-play events.'
                    : 'Stableford is modeled separately from team format so the event can still use the individual tournament flow.'}
                </div>
                {!matchPlayFormat ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(['stroke_play', 'stableford'] as ScoringFormat[]).map((value) => (
                      <button key={value} type="button" onClick={() => setPatch({ scoringFormat: value })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.scoringFormat === value ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>{prettyScoringFormat(value)}</button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl border border-[#D7D0C2] bg-[#FFF8EA] p-4 text-sm font-semibold text-[#18341D]">
                    Match Play setup is managed in the mobile app for now.
                  </div>
                )}
                {answers.scoringFormat === 'stableford' && !matchPlayFormat ? (
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="text-sm font-bold text-[#18341D]">Stableford Mode</label>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(['standard', 'net', 'modified'] as StablefordMode[]).map((value) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setPatch({
                              stablefordMode: value,
                              handicapEnabled: value === 'net' ? true : answers.handicapEnabled,
                              stablefordModifiedPreset: value === 'modified' ? 'club_default' : answers.stablefordModifiedPreset,
                            })}
                            className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.stablefordMode === value ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}
                          >
                            {value === 'standard' ? 'Standard Stableford' : value === 'net' ? 'Net Stableford' : 'Modified Stableford'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-bold text-[#18341D]">Hole Count</label>
                      <select value={answers.holeCount} onChange={(e) => setPatch({ holeCount: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                        <option value="9">9 holes</option>
                        <option value="18">18 holes</option>
                      </select>
                    </div>
                    <Card title="Handicap" description={answers.handicapEnabled ? 'Handicap support scaffolded on.' : 'Handicap support scaffolded off.'}>
                      <div className="mt-4 flex gap-2">
                        <button type="button" onClick={() => setPatch({ handicapEnabled: false })} disabled={answers.stablefordMode === 'net'} className={`rounded-xl px-3 py-2 text-sm font-semibold ${!answers.handicapEnabled ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'} ${answers.stablefordMode === 'net' ? 'cursor-not-allowed opacity-50' : ''}`}>Off</button>
                        <button type="button" onClick={() => setPatch({ handicapEnabled: true })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.handicapEnabled ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>On</button>
                      </div>
                      {answers.stablefordMode === 'net' ? <div className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#8A651F]">Net Stableford requires handicap support, so this stays on.</div> : null}
                    </Card>
                    {answers.stablefordMode === 'modified' ? (
                      <div className="md:col-span-2 rounded-2xl border border-[#D7D0C2] bg-[#FFF8EA] p-4">
                        <div className="text-sm font-black text-[#18341D]">Modified Stableford</div>
                        <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                          {prettyModifiedStablefordPreset(answers.stablefordModifiedPreset)}
                        </div>
                      </div>
                    ) : null}
                    <Card title="Round Limits" description={answers.unlimitedRoundsAllowed ? 'Unlimited rounds allowed.' : 'Single-round event scaffold.'}>
                      <div className="mt-4 flex gap-2">
                        <button type="button" onClick={() => setPatch({ unlimitedRoundsAllowed: false })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${!answers.unlimitedRoundsAllowed ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Single</button>
                        <button type="button" onClick={() => setPatch({ unlimitedRoundsAllowed: true })} className={`rounded-xl px-3 py-2 text-sm font-semibold ${answers.unlimitedRoundsAllowed ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Unlimited</button>
                      </div>
                    </Card>
                    <div className="md:col-span-2">
                      <label className="text-sm font-bold text-[#18341D]">Best Rounds Count</label>
                      <input type="number" min="1" value={answers.bestRoundsCount} onChange={(e) => setPatch({ bestRoundsCount: e.target.value })} placeholder="Leave blank for no best-round cap yet" className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
                    </div>
                  </div>
                ) : null}
              </div> : null}
              {answers.scoringFormat === 'stableford' && !matchPlayFormat ? (
                <div className="rounded-[24px] border border-[#D7D0C2] bg-white p-5 shadow-sm">
                  <div className="text-lg font-black text-[#18341D]">Special Hole Rules</div>
                  {answers.template === 'stableford_7_day' ? (
                    <>
                      <div className="mt-2 text-sm leading-6 text-[#666B63]">7-Day Stableford always tracks Hole 6 only. Other holes are not configurable for this event profile.</div>
                      <div className="mt-4 rounded-2xl border border-[#E7DFD1] bg-[#FFFDF8] p-4">
                        <div className="text-sm font-black text-[#18341D]">Hole 6</div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className="rounded-xl bg-[#18341D] px-3 py-2 text-xs font-semibold text-white">Must Hole Out</span>
                          <span className="rounded-xl bg-[#18341D] px-3 py-2 text-xs font-semibold text-white">Track Stroke Tally</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mt-2 text-sm leading-6 text-[#666B63]">Scaffold hole-specific behavior now so the player app and leaderboard logic can hook into it later.</div>
                      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {HOLES.map((hole) => {
                          const rule = answers.specialHoleRules.find((entry) => entry.holeNumber === Number(hole)) ?? { holeNumber: Number(hole), mustHoleOut: false, trackStrokeTally: false }
                          return (
                            <div key={hole} className="rounded-2xl border border-[#E7DFD1] bg-[#FFFDF8] p-4">
                              <div className="text-sm font-black text-[#18341D]">Hole {hole}</div>
                              <div className="mt-3 flex flex-wrap gap-2">
                                <button type="button" onClick={() => setSpecialHoleRule(Number(hole), { mustHoleOut: !rule.mustHoleOut })} className={`rounded-xl px-3 py-2 text-xs font-semibold ${rule.mustHoleOut ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Must Hole Out</button>
                                <button type="button" onClick={() => setSpecialHoleRule(Number(hole), { trackStrokeTally: !rule.trackStrokeTally })} className={`rounded-xl px-3 py-2 text-xs font-semibold ${rule.trackStrokeTally ? 'bg-[#18341D] text-white' : 'bg-[#F4F0E7] text-[#18341D]'}`}>Track Stroke Tally</button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}

          {step === 'start' ? (
            <div className="space-y-8">
              <div><div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Step 3</div><h2 className="mt-3 text-3xl font-black text-[#18341D]">Start Setup</h2></div>
              {ryderCupMode ? (
                <Card title="Ryder Cup Start" description="Ryder Cup uses sessions and matches instead of the regular League Night tee sheet setup. Session scheduling happens after creation in Ryder Cup setup." />
              ) : <div className="grid gap-4 md:grid-cols-2">
                <Card active={answers.startMode === 'sequential'} onClick={() => setPatch({ startMode: 'sequential' })} title="Sequential" description="Traditional tee sheet flow." />
                <Card active={answers.startMode === 'shotgun_start'} onClick={() => setPatch({ startMode: 'shotgun_start' })} title="Shotgun Start" description="Assign start holes to teams or pairings." />
              </div>}
              <div className="grid gap-4 md:grid-cols-3">
                <Card title="Template" description={TEMPLATES[answers.template].label} />
                <Card title="Format" description={ryderCupMode ? 'Ryder Cup' : prettyFormat(answers.format)} />
                <Card title="Start Style" description={prettyStartMode(answers.startMode)} />
              </div>
              <Card title="Foundation Note" description="This version captures start mode and assigned holes in the builder and stores them directly on the tournament records." />
            </div>
          ) : null}

          {step === 'setup' ? (
            <div className="space-y-8">
              <div><div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Step 4</div><h2 className="mt-3 text-3xl font-black text-[#18341D]">Team / Pairing Setup</h2></div>
              {ryderCupMode ? <Card title="Ryder Cup Teams" description="Team A and Team B are created automatically. Assign players, create sessions, and create Singles matches on the Ryder Cup setup page after tournament creation." /> : null}
              {!ryderCupMode && !teamFormat ? <Card title="No Team Setup Needed" description={matchPlayFormat ? 'Match Play events do not use the team and pairing builder in this admin flow.' : 'Individual stroke play keeps this step so the builder structure stays consistent for future templates.'} /> : null}
              {teamFormat ? <div className="space-y-4"><div className="flex items-center justify-between gap-3"><div className="text-xl font-black text-[#18341D]">Teams</div><button type="button" onClick={addTeam} className="rounded-2xl border border-[#CFC6B7] bg-white px-4 py-3 font-semibold text-[#18341D] shadow-sm hover:bg-[#FAF8F2]">Add Team</button></div>{answers.teams.map((team, idx) => <div key={team.id} className="rounded-[24px] border border-[#D7D0C2] bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between gap-3"><div className="text-lg font-black text-[#18341D]">Team {idx + 1}</div><button type="button" onClick={() => removeTeam(team.id)} className="rounded-xl border border-[#E0D3C7] px-3 py-2 text-sm font-semibold text-[#7A241A] hover:bg-[#FFF1EF]">Remove</button></div><div className="grid gap-4 md:grid-cols-2"><div><label className="text-sm font-bold text-[#18341D]">Team Name</label><input value={team.name} onChange={(e) => updateTeam(team.id, { name: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" /></div><div><label className="text-sm font-bold text-[#18341D]">{answers.startMode === 'shotgun_start' ? 'Assigned Starting Hole' : 'Default Start Hole'}</label><select value={team.startingHole} onChange={(e) => updateTeam(team.id, { startingHole: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{HOLES.map((hole) => <option key={hole} value={hole}>Hole {hole}</option>)}</select></div></div></div>)}</div> : null}
              {answers.format === 'ironman_team_scramble' ? <div className="space-y-4"><div className="flex items-center justify-between gap-3"><div className="text-xl font-black text-[#18341D]">Pairings</div><button type="button" onClick={addPairing} className="rounded-2xl border border-[#CFC6B7] bg-white px-4 py-3 font-semibold text-[#18341D] shadow-sm hover:bg-[#FAF8F2]">Add Pairing</button></div>{answers.pairings.map((pairing, idx) => <div key={pairing.id} className="rounded-[24px] border border-[#D7D0C2] bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between gap-3"><div className="text-lg font-black text-[#18341D]">Pairing {idx + 1}</div><button type="button" onClick={() => removePairing(pairing.id)} className="rounded-xl border border-[#E0D3C7] px-3 py-2 text-sm font-semibold text-[#7A241A] hover:bg-[#FFF1EF]">Remove</button></div><div className="grid gap-4 md:grid-cols-2"><div><label className="text-sm font-bold text-[#18341D]">Pairing Label</label><input value={pairing.name} onChange={(e) => updatePairing(pairing.id, { name: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" /></div><div><label className="text-sm font-bold text-[#18341D]">{answers.startMode === 'shotgun_start' ? 'Assigned Starting Hole' : 'Default Start Hole'}</label><select value={pairing.startingHole} onChange={(e) => updatePairing(pairing.id, { startingHole: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">{HOLES.map((hole) => <option key={hole} value={hole}>Hole {hole}</option>)}</select></div></div><div className="mt-4 grid gap-4 md:grid-cols-2"><div><label className="text-sm font-bold text-[#18341D]">Team A</label><select value={pairing.teamAId} onChange={(e) => updatePairing(pairing.id, { teamAId: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="">Choose team</option>{answers.teams.map((team) => <option key={team.id} value={team.id}>{team.name || 'Unnamed team'}</option>)}</select></div><div><label className="text-sm font-bold text-[#18341D]">Team B</label><select value={pairing.teamBId} onChange={(e) => updatePairing(pairing.id, { teamBId: e.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"><option value="">Choose team</option>{answers.teams.map((team) => <option key={team.id} value={team.id}>{team.name || 'Unnamed team'}</option>)}</select></div></div></div>)}</div> : null}
            </div>
          ) : null}

          {step === 'review' ? (
            <div className="space-y-8">
              <div><div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Step 5</div><h2 className="mt-3 text-3xl font-black text-[#18341D]">Review</h2></div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{summary.map(([label, value]) => <div key={label} className="rounded-[22px] border border-[#DDD4C5] bg-white p-5 shadow-sm"><div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#8A857B]">{label}</div><div className="mt-3 text-lg font-black text-[#18341D]">{value}</div></div>)}</div>
              {answers.teams.length > 0 ? <Card title="Teams" description={answers.teams.map((team) => `${team.name || 'Unnamed'} · Hole ${team.startingHole}`).join(' | ')} /> : null}
              {answers.pairings.length > 0 ? <Card title="Pairings" description={answers.pairings.map((pairing) => `${answers.teams.find((team) => team.id === pairing.teamAId)?.name || 'Team A'} vs ${answers.teams.find((team) => team.id === pairing.teamBId)?.name || 'Team B'} · Hole ${pairing.startingHole}`).join(' | ')} /> : null}
            </div>
          ) : null}

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#E7DFD1] pt-6">
            <div className="text-sm font-semibold text-[#5F655C]">Step {stepIndex + 1} of {visibleSteps.length}</div>
            <div className="flex flex-wrap gap-3">
              <Link href="/tournaments" className="rounded-2xl border border-[#CFC6B7] bg-white px-5 py-3 font-semibold text-[#18341D] shadow-sm hover:bg-[#FAF8F2]">
                Cancel
              </Link>
              <button type="button" onClick={() => { setAnswers(initialAnswers()); setStep('basics') }} className="rounded-2xl border border-[#CFC6B7] bg-white px-5 py-3 font-semibold text-[#18341D] shadow-sm hover:bg-[#FAF8F2]">Reset</button>
              {stepIndex > 0 ? <button type="button" onClick={() => setStep(visibleSteps[stepIndex - 1])} className="rounded-2xl border border-[#CFC6B7] bg-white px-5 py-3 font-semibold text-[#18341D] shadow-sm hover:bg-[#FAF8F2]">Back</button> : null}
              {safeStep !== 'review' ? <button type="button" onClick={() => setStep(visibleSteps[stepIndex + 1])} disabled={(safeStep === 'basics' && !canContinueBasics) || (safeStep === 'setup' && !canContinueSetup)} className={`rounded-2xl px-5 py-3 font-semibold text-white shadow-lg ${(safeStep === 'basics' && !canContinueBasics) || (safeStep === 'setup' && !canContinueSetup) ? 'cursor-not-allowed bg-[#97A297]' : 'bg-[#18341D] hover:bg-[#224828]'}`}>Next</button> : <button type="button" onClick={submitTournament} disabled={submitDisabled} className={`rounded-2xl px-5 py-3 font-semibold text-white shadow-lg ${submitDisabled ? 'cursor-not-allowed bg-[#97A297]' : 'bg-[#18341D] hover:bg-[#224828]'}`}>{submitDisabled ? 'Creating...' : ryderCupMode ? 'Create Ryder Cup' : 'Create Tournament'}</button>}
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-[28px] border border-[#D9D1C3] bg-[#FFFDF8] p-6 shadow-md">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tournament Calendar</div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))} className="rounded-xl border border-[#D7D0C2] px-3 py-2 font-semibold text-[#18341D]">←</button>
              <div className="text-lg font-black text-[#18341D]">{calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</div>
              <button type="button" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))} className="rounded-xl border border-[#D7D0C2] px-3 py-2 font-semibold text-[#18341D]">→</button>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-2 text-center text-[11px] font-bold uppercase tracking-[0.16em] text-[#8A857B]">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => <div key={label}>{label}</div>)}</div>
            <div className="mt-3 grid grid-cols-7 gap-2">
              {calendarDays.map((day, idx) => {
                if (!day) return <div key={idx} className="h-16 rounded-2xl bg-transparent" />
                const key = formatDateString(day)
                const info = bookingSummary(key)
                return <button key={key} type="button" onClick={() => { setSelectedDay(key); if (!answers.startDate) setPatch({ startDate: key }) }} className={`h-16 rounded-2xl border p-2 text-left shadow-sm ${selectedDay === key ? 'border-[#2F5A35] ring-2 ring-[#2F5A35]' : 'border-[#D7D0C2] bg-white text-[#18341D]'}`}><div className="text-sm font-black">{day.getDate()}</div><div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em]">{info.label}</div></button>
              })}
            </div>
          </div>

          <Card title={selectedDay} description={`${dayInfo.label} · ${dayInfo.totalPlayers} booked players`}>
            <div className="mt-4 space-y-2">{dayInfo.items.length ? dayInfo.items.map((item, idx) => <div key={`${item.name}-${idx}`} className="rounded-2xl bg-[#F4F0E7] p-3 text-sm font-semibold text-[#18341D]">{item.name} · {item.format} · {item.players} players</div>) : <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-[#FFFDF8] p-4 text-sm text-[#5F655C]">No tournament bookings yet.</div>}</div>
          </Card>

          <Card title="Live Builder Snapshot" description={`${TEMPLATES[answers.template].label} · ${prettyFormat(answers.format)} · ${prettyStartMode(answers.startMode)}`}>
            <div className="mt-4 space-y-2 text-sm text-[#5F655C]">
              <div><span className="font-bold text-[#18341D]">Teams:</span> {answers.teams.length}</div>
              <div><span className="font-bold text-[#18341D]">Pairings:</span> {answers.pairings.length}</div>
              <div><span className="font-bold text-[#18341D]">Dates:</span> {answers.dateMode === 'date_range' ? `${answers.startDate || '—'} to ${answers.endDate || '—'}` : answers.startDate || '—'}</div>
            </div>
          </Card>
        </div>
      </div>
    </form>
  )
}
