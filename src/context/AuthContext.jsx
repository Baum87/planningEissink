import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // undefined = sessie nog aan het laden, null = niet ingelogd, object = ingelogd
  const [user, setUser] = useState(undefined)
  const [rol, setRol] = useState(null)
  const [naam, setNaam] = useState(null)
  const [initialen, setInitialen] = useState(null)
  const [moetWachtwoordInstellen, setMoetWachtwoordInstellen] = useState(false)
  const [linkFout, setLinkFout] = useState(null)

  function verwerkUser(u) {
    setUser(u ?? null)
    setRol(u?.app_metadata?.rol ?? null)
    setNaam(u?.app_metadata?.naam ?? u?.email ?? null)
    setInitialen(u?.app_metadata?.afkorting ?? null)
  }

  useEffect(() => {
    let subscription

    // Pas ná deze initiële afhandeling gaan we luisteren naar auth-events, zodat een
    // eventuele nog actieve (stale) sessie nooit tussentijds via onAuthStateChange
    // wordt teruggezet terwijl de invite/recovery-link nog wordt verwerkt.
    async function init() {
      const hashParams = new URLSearchParams(window.location.hash.slice(1))
      const queryParams = new URLSearchParams(window.location.search)
      const type = hashParams.get('type') || queryParams.get('type')
      const code = queryParams.get('code')
      const tokenHash = queryParams.get('token_hash')
      const accessToken = hashParams.get('access_token')
      const refreshToken = hashParams.get('refresh_token')
      const linkFoutCode = hashParams.get('error_code') || queryParams.get('error_code')
      const heeftToken = !!code || !!tokenHash || (!!accessToken && !!refreshToken)

      if (linkFoutCode) {
        // Supabase stuurt terug met #error_code=... als de link al gebruikt of verlopen
        // is (bijv. doordat een virusscanner in de mail de link al heeft geopend).
        window.history.replaceState(null, '', window.location.pathname)
        setLinkFout(`Deze link is verlopen of al gebruikt (${linkFoutCode}). Vraag een nieuwe uitnodiging of reset-link aan.`)
        setUser(null)
      } else if (heeftToken) {
        // Drie mogelijke linkformaten van Supabase:
        //  - token_hash (?token_hash=...&type=...) — werkt ook op een ander apparaat/browser
        //  - PKCE (?code=...) — alleen in de browser waar de reset is aangevraagd
        //  - implicit (#access_token=...&refresh_token=...) — o.a. links vanuit het dashboard
        // Let op: NIET vooraf uitloggen — signOut() wist ook de PKCE code-verifier,
        // waardoor exchangeCodeForSession altijd faalde. Een geslaagde wissel vervangt
        // een eventuele oude sessie vanzelf; bij een mislukte wissel loggen we hieronder uit.
        const { data: resultaat, error } = tokenHash
          ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type || 'recovery' })
          : code
            ? await supabase.auth.exchangeCodeForSession(code)
            : await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })

        window.history.replaceState(null, '', window.location.pathname)
        if (error) {
          // Nooit een oude sessie stilzwijgend laten hangen als de link niet werkte.
          await supabase.auth.signOut()
          setLinkFout('Deze link is verlopen of al gebruikt. Vraag een nieuwe uitnodiging of reset-link aan.')
          setUser(null)
        } else {
          const { data: { user } } = await supabase.auth.getUser()
          verwerkUser(user)
          const isUitnodigingOfReset =
            type === 'invite' || type === 'recovery' || resultaat?.redirectType === 'recovery'
          if (isUitnodigingOfReset) setMoetWachtwoordInstellen(true)
        }
      } else {
        const { data: { user } } = await supabase.auth.getUser()
        verwerkUser(user)
      }

      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        verwerkUser(session?.user)
      })
      subscription = data.subscription
    }
    init()

    return () => subscription?.unsubscribe()
  }, [])

  async function uitloggen() {
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider value={{ user, rol, naam, initialen, uitloggen, moetWachtwoordInstellen, setMoetWachtwoordInstellen, linkFout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

export function isGebruiker(rol)      { return rol === 'gebruiker' }
export function isManagement(rol)     { return rol === 'management' }
export function kanPrognose(rol)      { return rol === 'admin' || rol === 'management' }

export function heeftVolledigeToegang(rol) {
  return rol === 'admin' || rol === 'planner'
}
