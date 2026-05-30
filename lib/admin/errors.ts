export function getFriendlyAdminErrorMessage(error: unknown, fallback = 'Something went wrong while saving.') {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : fallback

  const normalized = message.toLowerCase()

  if (!message) return fallback
  if (normalized.includes('not found or not owned')) return 'That tournament is no longer available for this admin account.'
  if (normalized.includes('duplicate')) return 'That record already exists.'
  if (normalized.includes('already exists')) return 'That record already exists.'
  if (normalized.includes('violates unique constraint')) return 'That record already exists.'
  if (normalized.includes('row-level security')) return 'You do not have permission to perform that action.'
  if (normalized.includes('tournaments_event_category_check')) {
    return 'This database still uses the older tournament event-category rules. Choose a supported template or run the latest tournament migrations.'
  }
  if (normalized.includes('tournaments_format_type_check')) {
    return 'This database does not yet support the selected tournament format. Run the latest tournament format migration before using it.'
  }
  if (normalized.includes('violates check constraint')) {
    return 'One of the selected tournament settings was rejected by the database rules. Review the template, format, and scoring choices and try again.'
  }
  if (normalized.includes('invalid input syntax')) return 'Some values were invalid. Please review the form and try again.'
  if (normalized.includes('failed to fetch')) return 'The admin portal could not reach Supabase. Please try again.'

  return message
}
