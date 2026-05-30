"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function LoginForm({ reason }: { reason?: string }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoading(true)
    setError(null)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-badge">Coal Creek Yardage Book</div>
        <h1 className="page-title" style={{ marginTop: 16 }}>Coal Creek Admin</h1>
        <p className="page-subtitle">
          Tournament, round, player, and scoring management for Coal Creek Yardage Book.
        </p>
        <p className="login-kicker">
          Sign in with an admin account to manage tournament operations, live scoring, and roster workflows.
        </p>

        {reason === 'not-admin' ? (
          <div className="notice" style={{ marginTop: 16 }}>
            Your account is signed in, but it does not have admin access.
          </div>
        ) : null}

        {error ? <div className="error-box">{error}</div> : null}

        <form className="form" style={{ marginTop: 20 }} onSubmit={handleLogin}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button className="button" type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In to Coal Creek Admin'}
          </button>
        </form>
      </div>
    </div>
  )
}
