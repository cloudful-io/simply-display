export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  return (
    <main className="login">
      <form method="post" action="/api/login">
        <h1>Simply Display</h1>
        <p>Enter the access token to set up this screen. You only need to do this once per device.</p>
        <input name="token" type="password" autoComplete="current-password" placeholder="Access token" required autoFocus />
        {error ? <p className="login-error">That token didn’t match.</p> : null}
        <button type="submit">Continue</button>
      </form>
    </main>
  )
}
