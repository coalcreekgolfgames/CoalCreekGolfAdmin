export const TOURNAMENT_ADD_ON_TYPES = [
  'birdie_pot',
  'closest_to_pin_prize',
  'closest_to_pin_pot',
  'longest_drive',
  'ball_in_sand',
  'ball_in_water',
  'hit_the_dozer',
] as const

export type TournamentAddOnType = (typeof TOURNAMENT_ADD_ON_TYPES)[number]

export const TOURNAMENT_ADD_ON_RESULT_MODES = [
  'score_detected',
  'manual_winner',
  'qualifier_draw',
  'qualifier_paid',
] as const

export type TournamentAddOnResultMode = (typeof TOURNAMENT_ADD_ON_RESULT_MODES)[number]

export const TOURNAMENT_ADD_ON_DIVISIONS = ['men', 'women', 'both'] as const

export type TournamentAddOnDivision = (typeof TOURNAMENT_ADD_ON_DIVISIONS)[number]

export type TournamentFieldType = 'men' | 'women' | 'mixed'

export type TournamentLongestDriveSetup = {
  division: TournamentAddOnDivision
  menHole: number | null
  womenHole: number | null
  holeNumbers: number[]
}

export type TournamentClosestToPinSetup = {
  division: TournamentAddOnDivision
  menHoles: number[]
  womenHoles: number[]
  holeNumbers: number[]
}

export type TournamentAddOnDefinition = {
  type: TournamentAddOnType
  label: string
  resultMode: TournamentAddOnResultMode
  paidEntry: boolean
  supportsEntries: boolean
  supportsQualifiers: boolean
  supportsWinnerDraw: boolean
  supportsManualWinners: boolean
  supportsTargetDescription: boolean
  defaultHoleNumbers: number[]
  defaultTargetDescription?: string | null
  notes: string
}

export const TOURNAMENT_ADD_ON_DEFINITIONS: Record<TournamentAddOnType, TournamentAddOnDefinition> = {
  birdie_pot: {
    type: 'birdie_pot',
    label: 'Birdie Pot',
    resultMode: 'score_detected',
    paidEntry: true,
    supportsEntries: true,
    supportsQualifiers: false,
    supportsWinnerDraw: false,
    supportsManualWinners: false,
    supportsTargetDescription: false,
    defaultHoleNumbers: [3, 7, 12, 16],
    notes: 'Paid entry. Birdie Pot winners are score-detected from submitted tournament rounds and exact birdies only.',
  },
  closest_to_pin_prize: {
    type: 'closest_to_pin_prize',
    label: 'Closest to the Pin Prize',
    resultMode: 'manual_winner',
    paidEntry: false,
    supportsEntries: false,
    supportsQualifiers: false,
    supportsWinnerDraw: false,
    supportsManualWinners: true,
    supportsTargetDescription: false,
    defaultHoleNumbers: [4],
    notes: 'Designated hole. All active tournament players are eligible automatically, and admin records the winner directly.',
  },
  closest_to_pin_pot: {
    type: 'closest_to_pin_pot',
    label: 'Closest to the Pin Pot',
    resultMode: 'manual_winner',
    paidEntry: true,
    supportsEntries: true,
    supportsQualifiers: false,
    supportsWinnerDraw: false,
    supportsManualWinners: true,
    supportsTargetDescription: false,
    defaultHoleNumbers: [4],
    notes: 'Designated hole. Paid entry with a manual winner workflow.',
  },
  longest_drive: {
    type: 'longest_drive',
    label: 'Longest Drive',
    resultMode: 'manual_winner',
    paidEntry: false,
    supportsEntries: false,
    supportsQualifiers: false,
    supportsWinnerDraw: false,
    supportsManualWinners: true,
    supportsTargetDescription: false,
    defaultHoleNumbers: [9],
    notes: 'Designated hole. All active tournament players are eligible automatically, and admin records the winner directly.',
  },
  ball_in_sand: {
    type: 'ball_in_sand',
    label: 'Ball in the Sand',
    resultMode: 'qualifier_draw',
    paidEntry: false,
    supportsEntries: false,
    supportsQualifiers: true,
    supportsWinnerDraw: true,
    supportsManualWinners: true,
    supportsTargetDescription: true,
    defaultHoleNumbers: [4],
    defaultTargetDescription: 'Front-left greenside bunker',
    notes: 'Designated hole plus bunker description. All active tournament players are eligible automatically. Admin records qualifiers, then draws or assigns the winner from that pool.',
  },
  ball_in_water: {
    type: 'ball_in_water',
    label: 'Ball in the Water',
    resultMode: 'qualifier_draw',
    paidEntry: false,
    supportsEntries: false,
    supportsQualifiers: true,
    supportsWinnerDraw: true,
    supportsManualWinners: true,
    supportsTargetDescription: true,
    defaultHoleNumbers: [8],
    defaultTargetDescription: 'Creek right of fairway',
    notes: 'Designated hole plus water target description. All active tournament players are eligible automatically. Admin records qualifiers, then draws or assigns the winner from that pool.',
  },
  hit_the_dozer: {
    type: 'hit_the_dozer',
    label: 'Hit the Dozer',
    resultMode: 'qualifier_paid',
    paidEntry: true,
    supportsEntries: true,
    supportsQualifiers: true,
    supportsWinnerDraw: true,
    supportsManualWinners: true,
    supportsTargetDescription: true,
    defaultHoleNumbers: [5, 17],
    defaultTargetDescription: 'Course dozer target',
    notes: 'Paid entry on the configured hole(s). Admin records qualified paid entrants, then draws or assigns the winner from that qualified pool.',
  },
}

export const TOURNAMENT_ADD_ON_ORDER = TOURNAMENT_ADD_ON_TYPES

export const PAID_TOURNAMENT_ADD_ON_TYPES = TOURNAMENT_ADD_ON_TYPES.filter(
  (type) => TOURNAMENT_ADD_ON_DEFINITIONS[type].paidEntry,
)

export function isTournamentAddOnType(value: string): value is TournamentAddOnType {
  return TOURNAMENT_ADD_ON_TYPES.includes(value as TournamentAddOnType)
}

export function isPaidTournamentAddOnType(value: string): value is TournamentAddOnType {
  return PAID_TOURNAMENT_ADD_ON_TYPES.includes(value as TournamentAddOnType)
}

export function formatTournamentAddOnLabel(type: TournamentAddOnType) {
  return TOURNAMENT_ADD_ON_DEFINITIONS[type].label
}

export function parseHoleNumbersInput(value: string) {
  const numbers = Array.from(
    new Set(
      value
        .split(',')
        .map((part) => Number(part.trim()))
        .filter((hole) => Number.isInteger(hole) && hole >= 1 && hole <= 18),
    ),
  )

  return numbers.sort((a, b) => a - b)
}

export function normalizeTournamentFieldType(eventTemplate: string | null | undefined): TournamentFieldType {
  if (eventTemplate === 'mens_night') return 'men'
  if (eventTemplate === 'ladies_night') return 'women'
  return 'mixed'
}

export function supportsDivisionSelection(addOnType: TournamentAddOnType) {
  return addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot' || addOnType === 'longest_drive'
}

export function allowedDivisionsForTournament(fieldType: TournamentFieldType): TournamentAddOnDivision[] {
  if (fieldType === 'men') return ['men']
  if (fieldType === 'women') return ['women']
  return ['men', 'women', 'both']
}

export function normalizeTournamentAddOnDivision(
  value: string | null | undefined,
  fieldType: TournamentFieldType,
): TournamentAddOnDivision {
  const allowed = allowedDivisionsForTournament(fieldType)
  if (value && allowed.includes(value as TournamentAddOnDivision)) {
    return value as TournamentAddOnDivision
  }
  if (fieldType === 'mixed') return 'both'
  return allowed[0]
}

export function formatTournamentAddOnDivision(value: string | null | undefined) {
  if (value === 'men') return 'Men'
  if (value === 'women') return 'Women'
  return 'Men and Women'
}

function normalizeHoleNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 18 ? parsed : null
}

function normalizeHoleNumbers(value: unknown) {
  if (!Array.isArray(value)) return [] as number[]
  return Array.from(new Set(value.map((item) => normalizeHoleNumber(item)).filter((item): item is number => item !== null)))
    .sort((a, b) => a - b)
}

export function resolveLongestDriveSetup(
  config: Record<string, any> | null | undefined,
  fieldType: TournamentFieldType,
): TournamentLongestDriveSetup {
  const division = normalizeTournamentAddOnDivision(config?.division, fieldType)
  const legacyHoleNumbers = normalizeHoleNumbers(config?.hole_numbers)
  const storedMenHole = normalizeHoleNumber(config?.longest_drive_holes?.men)
  const storedWomenHole = normalizeHoleNumber(config?.longest_drive_holes?.women)

  const menHole = storedMenHole
    ?? (division === 'women' ? null : legacyHoleNumbers[0] ?? null)
  const womenHole = storedWomenHole
    ?? (
      division === 'men'
        ? null
        : legacyHoleNumbers[1] ?? legacyHoleNumbers[0] ?? null
    )

  const holeNumbers = Array.from(
    new Set(
      [menHole, womenHole].filter((hole): hole is number => hole !== null),
    ),
  ).sort((a, b) => a - b)

  return {
    division,
    menHole,
    womenHole,
    holeNumbers,
  }
}

export function resolveClosestToPinSetup(
  config: Record<string, any> | null | undefined,
  fieldType: TournamentFieldType,
): TournamentClosestToPinSetup {
  const division = normalizeTournamentAddOnDivision(config?.division, fieldType)
  const legacyHoleNumbers = normalizeHoleNumbers(config?.hole_numbers)
  const storedMenHoles = normalizeHoleNumbers(config?.closest_to_pin_holes?.men)
  const storedWomenHoles = normalizeHoleNumbers(config?.closest_to_pin_holes?.women)

  const menHoles = storedMenHoles.length > 0
    ? storedMenHoles
    : division === 'women'
      ? []
      : legacyHoleNumbers

  const womenHoles = storedWomenHoles.length > 0
    ? storedWomenHoles
    : division === 'men'
      ? []
      : legacyHoleNumbers

  const holeNumbers = Array.from(
    new Set([...menHoles, ...womenHoles]),
  ).sort((a, b) => a - b)

  return {
    division,
    menHoles,
    womenHoles,
    holeNumbers,
  }
}

const COURSE_PAR_THREE_HOLES: Array<{ courseNames: string[]; holes: number[] }> = [
  {
    courseNames: ['Coal Creek Golf Resort', 'Coal Creek Resort', 'Coal Creek'],
    holes: [4, 8, 13, 17],
  },
]

export function parThreeHolesForCourse(courseName: string | null | undefined) {
  const normalizedCourseName = String(courseName ?? '').trim().toLowerCase()
  if (!normalizedCourseName) return [] as number[]

  const match = COURSE_PAR_THREE_HOLES.find((entry) =>
    entry.courseNames.some((name) => name.trim().toLowerCase() === normalizedCourseName),
  )

  return match ? [...match.holes] : []
}
