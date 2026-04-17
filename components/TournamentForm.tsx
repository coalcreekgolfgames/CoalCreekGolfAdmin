"use client"

import { useFormStatus } from 'react-dom'

function SubmitButton() {
  const { pending } = useFormStatus()

  return (
    <button className="button" type="submit" disabled={pending}>
      {pending ? 'Saving...' : 'Create Tournament'}
    </button>
  )
}

export function TournamentForm({
  action,
}: {
  action: (formData: FormData) => Promise<void>
}) {
  return (
    <form action={action} className="form">
      <div className="field">
        <label htmlFor="name">Tournament name</label>
        <input id="name" name="name" required className="input" />
      </div>

      <div className="field">
        <label htmlFor="description">Description</label>
        <textarea id="description" name="description" rows={4} className="textarea" />
      </div>

      <div className="grid grid-2">
        <div className="field">
          <label htmlFor="start_date">Start date</label>
          <input id="start_date" name="start_date" type="date" required className="input" />
        </div>
        <div className="field">
          <label htmlFor="end_date">End date</label>
          <input id="end_date" name="end_date" type="date" required className="input" />
        </div>
      </div>

      <div className="grid grid-2">
        <div className="field">
          <label htmlFor="invite_code">Invite code</label>
          <input id="invite_code" name="invite_code" className="input" placeholder="Optional" />
        </div>
        <div className="field">
          <label htmlFor="confirmation_rule">Confirmation rule</label>
          <select id="confirmation_rule" name="confirmation_rule" defaultValue="all_players" className="select">
            <option value="all_players">All players</option>
            <option value="majority">Majority</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="status">Status</label>
        <select id="status" name="status" defaultValue="draft" className="select">
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      <SubmitButton />
    </form>
  )
}
