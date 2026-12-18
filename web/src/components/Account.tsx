import { useEffect, useState, type FormEvent } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { SharedWorld } from './SharedWorld'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const auth = url && key ? createClient(url, key).auth : null

export function Account() {
  const [session, setSession] = useState<Session | null>(null)
  const [recovery, setRecovery] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const listener = auth?.onAuthStateChange((event, next) => {
      setSession(next)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') setRecovery(false)
    })
    return () => listener?.data.subscription.unsubscribe()
  }, [])
  if (!auth || location.search === '?guest') return <SharedWorld />
  if (session && !recovery)
    return (
      <SharedWorld
        key={session.user.id}
        accessToken={session.access_token}
        logout={() => void auth?.signOut({ scope: 'local' })}
      />
    )
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth || busy) return
    const form = new FormData(
      event.currentTarget,
      (event.nativeEvent as SubmitEvent).submitter,
    )
    const email = String(form.get('email') ?? '').trim(),
      password = String(form.get('password') ?? '')
    const action = form.get('action')
    if (action !== 'reset' && !password) {
      setMessage('请输入密码。')
      return
    }
    setBusy(true)
    try {
      const result = recovery
        ? await auth.updateUser({ password })
        : action === 'reset'
          ? await auth.resetPasswordForEmail(email, {
              redirectTo: location.origin,
            })
          : action === 'signup'
            ? await auth.signUp({ email, password })
            : await auth.signInWithPassword({ email, password })
      if (result.error) setMessage(result.error.message)
      else {
        setRecovery(false)
        setMessage('请查收邮件。')
      }
    } catch {
      setMessage('连接失败，请稍后再试。')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={submit}
      className="m-auto flex w-full max-w-sm flex-col gap-4 overflow-auto p-5"
    >
      <h1 className="text-xl text-amber-300">
        风云 · {recovery ? '更新密码' : '登录江湖'}
      </h1>
      {!recovery && (
        <label className="grid gap-1">
          邮箱
          <input
            className="rounded border p-2"
            type="email"
            name="email"
            autoComplete="email"
            required
          />
        </label>
      )}
      <label className="grid gap-1">
        {recovery ? '新密码' : '密码'}
        <input
          className="rounded border p-2"
          type="password"
          name="password"
          autoComplete={recovery ? 'new-password' : 'current-password'}
        />
      </label>
      <button disabled={busy} className="rounded bg-emerald-800 p-2">
        {recovery ? '保存密码' : '登录'}
      </button>
      {!recovery && (
        <div className="flex justify-between">
          <button disabled={busy} name="action" value="signup">
            注册账号
          </button>
          <button disabled={busy} name="action" value="reset">
            忘记密码
          </button>
          <a href="?guest">临时试玩</a>
        </div>
      )}
      <p role="status">{message}</p>
    </form>
  )
}
