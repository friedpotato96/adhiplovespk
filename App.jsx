import { useEffect, useMemo, useRef, useState } from 'react'
import { isSupabaseConfigured, supabase } from './supabase'
import { sendTherapyMessage } from './therapyWebhook'

const CONSENT_KEY = 'lumora-consent'
const backgroundImage =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1800&q=80'

const initialMessages = [
  {
    id: 'welcome',
    role: 'assistant',
    text: 'I am here with you. Start with whatever feels most present right now.',
  },
]

function App() {
  const [hasConsent, setHasConsent] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem(CONSENT_KEY) === 'accepted'
  })
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [declined, setDeclined] = useState(false)
  const [chatStarted, setChatStarted] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState(initialMessages)
  const [isSending, setIsSending] = useState(false)
  const [conversationsOpen, setConversationsOpen] = useState(false)
  const voiceMeter = useVoiceMeter(chatStarted)

  const assistantStatus = useMemo(() => {
    if (!chatStarted) return 'Ready when you are'
    if (isSending) return 'Thinking with you'
    return 'Send what you want to say'
  }, [chatStarted, isSending])

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsAuthenticated(false)
      setAuthReady(true)
      return undefined
    }

    let mounted = true

    async function loadSession() {
      const { data, error } = await supabase.auth.getSession()
      if (mounted) {
        setCurrentUser(error ? null : (data.session?.user ?? null))
        setIsAuthenticated(!error && Boolean(data.session))
        setAuthReady(true)
      }
    }

    loadSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setCurrentUser(session?.user ?? null)
      setIsAuthenticated(Boolean(session))
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  function acceptConsent() {
    window.localStorage.setItem(CONSENT_KEY, 'accepted')
    setHasConsent(true)
  }

  function declineConsent() {
    setDeclined(true)
    window.setTimeout(() => {
      window.location.replace('about:blank')
    }, 350)
  }

  function beginChat() {
    setChatStarted(true)
  }

  async function handleSend(event) {
    event.preventDefault()
    const cleanText = draft.trim()
    if (!cleanText || isSending) return

    const userMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: cleanText,
    }
    const pendingReply = {
      id: crypto.randomUUID(),
      role: 'assistant',
      text: '...',
      pending: true,
    }
    const nextMessages = [...messages, userMessage]

    setChatStarted(true)
    setMessages([...nextMessages, pendingReply])
    setDraft('')
    setComposerOpen(false)
    setIsSending(true)

    try {
      const replyText = await sendTherapyMessage({
        message: cleanText,
        user: currentUser,
        conversation: nextMessages.map((message) => ({
          role: message.role,
          content: message.text,
        })),
      })

      if (!replyText.trim()) return

      setMessages((current) =>
        current.map((message) =>
          message.id === pendingReply.id
            ? { ...message, text: replyText, pending: false }
            : message,
        ),
      )
    } catch (error) {
      setMessages((current) => current)
    } finally {
      setIsSending(false)
    }
  }

  if (declined) {
    return (
      <main className="grid min-h-screen place-items-center bg-glow-pearl p-6 text-glow-ink">
        <section className="glass-panel max-w-md p-8 text-center">
          <p className="text-sm font-semibold uppercase text-glow-coral">
            Session closed
          </p>
          <h1 className="mt-3 text-2xl font-semibold">You are leaving now.</h1>
          <p className="mt-4 text-sm leading-6 text-black/70">
            Your choice has been respected. No therapy session was started.
          </p>
        </section>
      </main>
    )
  }

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-glow-pearl text-glow-ink">
      <img
        className="ambient-photo"
        src={backgroundImage}
        alt=""
        aria-hidden="true"
      />
      <div className="app-surface" />

      {authReady && isAuthenticated && (
        <div className="relative z-10 flex min-h-screen flex-col">
          <Header />

          <ConversationDock
            chatStarted={chatStarted}
            isOpen={conversationsOpen}
            onToggle={() => setConversationsOpen((current) => !current)}
            onBeginChat={beginChat}
            messageCount={messages.length}
          />

          <section className="therapy-stage relative flex min-h-[720px] flex-1 flex-col items-center px-5 pb-36 pt-4 sm:px-8 lg:min-h-0">
            <p className="mb-5 text-sm font-medium text-black/60">
              {assistantStatus}
            </p>

            <VoiceBlob
              level={voiceMeter.level}
              active={chatStarted}
              permission={voiceMeter.permission}
            />

            <div className="mt-8 max-w-xl text-center">
              <h1 className="text-3xl font-semibold leading-tight text-black sm:text-5xl">
                {chatStarted ? 'Speak freely.' : 'Start a quiet check-in.'}
              </h1>
              <p className="mx-auto mt-4 max-w-lg text-base leading-7 text-black/70">
                {chatStarted
                  ? 'Say what is on your mind, or open the keyboard when words feel easier to type.'
                  : 'A calm space for one thought, one feeling, and one next breath.'}
              </p>
            </div>

            <ConversationPreview messages={messages} />

            <Composer
              open={composerOpen}
              draft={draft}
              disabled={isSending}
              onDraftChange={setDraft}
              onToggle={() => setComposerOpen((current) => !current)}
              onSubmit={handleSend}
            />
          </section>
        </div>
      )}

      {!hasConsent && (
        <ConsentGate onAccept={acceptConsent} onDecline={declineConsent} />
      )}

      {hasConsent && authReady && !isAuthenticated && <AuthGate />}
    </main>
  )
}

function Header() {
  return (
    <header className="relative z-20 flex items-center justify-center px-5 py-5 sm:px-8">
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 place-items-center rounded-[8px] border border-white/60 bg-white/60 text-glow-coral shadow-glass backdrop-blur-xl">
          <SparkIcon className="h-6 w-6" />
        </div>
        <p className="text-3xl font-semibold leading-none tracking-normal text-black sm:text-4xl">
          Lumora
        </p>
      </div>
    </header>
  )
}

function ConversationDock({
  chatStarted,
  isOpen,
  onToggle,
  onBeginChat,
  messageCount,
}) {
  return (
    <aside
      className={`conversation-dock ${isOpen ? 'conversation-dock-open' : ''}`}
      onMouseLeave={() => isOpen && onToggle()}
    >
      <button
        className="conversation-trigger"
        type="button"
        aria-label="Open conversations"
        aria-expanded={isOpen}
        onClick={onToggle}
      >
        <SparkIcon className="h-5 w-5" />
      </button>

      <div className="conversation-panel">
        <div>
          <p className="text-sm font-semibold text-black/70">Conversations</p>
          <p className="mt-1 text-xs leading-5 text-black/50">
            Saved sessions will live here.
          </p>
        </div>

        <button
          className="solid-button mt-5 w-full"
          type="button"
          onClick={onBeginChat}
        >
          {chatStarted ? 'New chat' : 'Open new chat'}
        </button>

        <div className="history-row mt-5">
          <span className="h-2 w-2 rounded-full bg-glow-teal" />
          <span>
            {messageCount > 1 ? 'Current session' : 'No saved sessions yet'}
          </span>
        </div>

        <p className="mt-5 text-xs leading-5 text-black/50">
          If you might hurt yourself or someone else, contact local emergency
          help now.
        </p>
      </div>
    </aside>
  )
}

function VoiceBlob({ level, active, permission }) {
  const visualLevel = active
    ? Math.max(level, permission === 'active' ? 0.08 : 0.16)
    : 0.04

  return (
    <div
      className={`voice-blob ${active ? 'voice-blob-active' : ''}`}
      style={{ '--voice-level': visualLevel.toFixed(3) }}
      aria-label="AI voice presence"
      role="img"
    >
      <span className="voice-aura" />
      <span className="voice-core" />
      <span className="voice-color voice-color-one" />
      <span className="voice-color voice-color-two" />
      <span className="voice-color voice-color-three" />
      <span className="voice-shine" />
    </div>
  )
}

function ConversationPreview({ messages }) {
  const endRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  return (
    <div className="conversation-stream mt-8 w-full max-w-2xl space-y-3">
      {messages.map((message) => (
        <div
          className={`message-row ${
            message.role === 'user' ? 'message-row-user' : 'message-row-ai'
          } ${message.pending ? 'message-row-pending' : ''} ${
            message.error ? 'message-row-error' : ''
          }`}
          key={message.id}
        >
          {message.text}
        </div>
      ))}
      <span ref={endRef} />
    </div>
  )
}

function Composer({
  open,
  draft,
  disabled,
  onDraftChange,
  onToggle,
  onSubmit,
}) {
  return (
    <div className={`composer-dock ${open ? 'composer-dock-open' : ''}`}>
      {open && (
        <form className="composer-panel mb-3" onSubmit={onSubmit}>
          <label className="sr-only" htmlFor="message">
            Type your message
          </label>
          <input
            id="message"
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder="Type what you want to say..."
            disabled={disabled}
            className="min-w-0 flex-1 bg-transparent text-base text-black outline-none placeholder:text-black/40"
          />
          <button className="solid-button" type="submit" disabled={disabled}>
            {disabled ? 'Sending...' : 'Send'}
          </button>
        </form>
      )}

      <div className="flex justify-center">
        <button
          className="keyboard-button"
          type="button"
          aria-pressed={open}
          onClick={onToggle}
        >
          <KeyboardIcon className="h-5 w-5" />
          <span className="sr-only">Open keyboard</span>
        </button>
      </div>
    </div>
  )
}

function ConsentGate({ onAccept, onDecline }) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-white/40 px-5 backdrop-blur-2xl">
      <section className="glass-panel max-w-lg p-6 sm:p-8">
        <p className="text-sm font-semibold text-glow-coral">Before we begin</p>
        <h2 className="mt-3 text-2xl font-semibold leading-tight text-black">
          Your privacy matters here.
        </h2>
        <p className="mt-4 text-sm leading-6 text-black/70">
          This AI support space is for reflection, not emergency or medical
          care. Your words stay private in this preview and are not recorded or
          used for testing. Answers are tailored for you in the moment.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            className="solid-button w-full"
            type="button"
            onClick={onAccept}
          >
            I agree
          </button>
          <button
            className="glass-button w-full"
            type="button"
            onClick={onDecline}
          >
            Decline
          </button>
        </div>
      </section>
    </div>
  )
}

function AuthGate() {
  const [mode, setMode] = useState('log in')
  const [status, setStatus] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isLogin = mode === 'log in'
  const isSignup = mode === 'sign up'
  const title = isLogin ? 'Welcome back.' : 'Create your account.'
  const description = isLogin
    ? 'Enter the email and password you used to create your account.'
    : 'Create your email, password, and the name the AI should use.'

  function switchMode(nextMode) {
    setMode(nextMode)
    setStatus('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!isSupabaseConfigured) {
      setStatus(
        'Supabase is not connected yet. Paste your project URL and anon key in src/supabase.js.',
      )
      return
    }

    const formData = new FormData(event.currentTarget)
    const email = String(formData.get('email')).trim()
    const password = String(formData.get('password'))
    const displayName = String(formData.get('displayName') || '').trim()

    setIsSubmitting(true)
    setStatus('')

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              display_name: displayName,
            },
          },
        })
        if (error) throw error
        if (!data.session) {
          setStatus(
            'Account created. Please check your email to confirm it, then log in.',
          )
        }
      }
    } catch (error) {
      setStatus(getAuthErrorMessage(error, isLogin))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-shell fixed inset-0 z-50 grid place-items-center bg-white/40 px-5 backdrop-blur-xl">
      <section className="glass-panel auth-card w-full max-w-md p-6">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-[8px] border border-white/60 bg-white/60 text-glow-coral shadow-glass backdrop-blur-xl">
            <SparkIcon className="h-5 w-5" />
          </div>
          <p className="text-3xl font-semibold leading-none text-black">
            Lumora
          </p>
        </div>

        <div className="mt-7 grid grid-cols-2 gap-2 rounded-[8px] border border-white/60 bg-white/45 p-1 backdrop-blur-xl">
          <button
            className={`auth-tab ${isLogin ? 'auth-tab-active' : ''}`}
            type="button"
            onClick={() => switchMode('log in')}
          >
            Log in
          </button>
          <button
            className={`auth-tab ${mode === 'sign up' ? 'auth-tab-active' : ''}`}
            type="button"
            onClick={() => switchMode('sign up')}
          >
            Sign up
          </button>
        </div>

        <div className="auth-copy mt-6" key={mode}>
          <p className="text-sm font-semibold text-glow-teal">
            {isLogin ? 'Log in' : 'Sign up'}
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-black">{title}</h2>
          <p className="mt-3 text-sm leading-6 text-black/60">{description}</p>
        </div>

        <form className="mt-6 space-y-3" onSubmit={handleSubmit}>
          <div className="auth-copy space-y-3" key={mode}>
            <label className="auth-field">
              <span>Email</span>
              <input
                name="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </label>
            <label className="auth-field">
              <span>Password</span>
              <input
                name="password"
                type="password"
                placeholder="Eight characters or more"
                minLength="8"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                required
              />
            </label>
            {isSignup && (
              <label className="auth-field auth-copy" key="display-name">
                <span>Name</span>
                <input
                  name="displayName"
                  type="text"
                  placeholder="What should Lumora call you?"
                  minLength="2"
                  maxLength="40"
                  autoComplete="nickname"
                  required={isSignup}
                />
              </label>
            )}
          </div>
          {status && (
            <p className="auth-status" role="alert">
              {status}
            </p>
          )}
          <button
            className="solid-button w-full"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Checking...' : isLogin ? 'Log in' : 'Sign up'}
          </button>
        </form>
      </section>
    </div>
  )
}

function getAuthErrorMessage(error, isLogin) {
  const message = error?.message?.toLowerCase() ?? ''

  if (message.includes('invalid login credentials')) {
    return isLogin
      ? 'No account was found for these credentials. Please sign up first.'
      : 'These credentials could not be used. Try another email.'
  }

  if (
    message.includes('already registered') ||
    message.includes('already exists')
  ) {
    return 'This email already has an account. Please log in instead.'
  }

  if (message.includes('password')) {
    return isLogin
      ? 'That password does not match this account.'
      : 'Please use a password with at least 8 characters.'
  }

  if (message.includes('email')) {
    return 'Please enter a valid email address.'
  }

  if (message.includes('rate limit')) {
    return 'Too many attempts. Please wait a moment and try again.'
  }

  if (message.includes('fetch') || message.includes('failed')) {
    return 'Supabase could not be reached. Check your project URL and anon key.'
  }

  return 'Something went wrong. Please try again.'
}

function useVoiceMeter(enabled) {
  const [level, setLevel] = useState(0)
  const [permission, setPermission] = useState('idle')
  const animationRef = useRef(null)
  const streamRef = useRef(null)
  const audioContextRef = useRef(null)

  useEffect(() => {
    if (!enabled) {
      setLevel(0)
      setPermission('idle')
      return undefined
    }

    let mounted = true

    async function startMeter() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setPermission('denied')
        return
      }

      try {
        setPermission('pending')
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        })
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        const AudioContextClass =
          window.AudioContext || window.webkitAudioContext
        if (!AudioContextClass) {
          setPermission('denied')
          return
        }
        const audioContext = new AudioContextClass()
        const analyser = audioContext.createAnalyser()
        const microphone = audioContext.createMediaStreamSource(stream)

        analyser.fftSize = 1024
        analyser.smoothingTimeConstant = 0.82
        const data = new Uint8Array(analyser.fftSize)
        microphone.connect(analyser)
        streamRef.current = stream
        audioContextRef.current = audioContext
        setPermission('active')

        function readLevel() {
          analyser.getByteTimeDomainData(data)
          let sum = 0
          for (let index = 0; index < data.length; index += 1) {
            const value = (data[index] - 128) / 128
            sum += value * value
          }
          const rms = Math.sqrt(sum / data.length)
          setLevel(Math.min(1, rms * 3.8))
          animationRef.current = requestAnimationFrame(readLevel)
        }

        readLevel()
      } catch (error) {
        setPermission('denied')
        setLevel(0.12)
      }
    }

    startMeter()

    return () => {
      mounted = false
      if (animationRef.current) cancelAnimationFrame(animationRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      audioContextRef.current?.close()
      animationRef.current = null
      streamRef.current = null
      audioContextRef.current = null
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled || permission === 'active') return undefined
    let frame = 0
    let mounted = true

    function simulate() {
      frame += 1
      if (mounted) {
        setLevel(0.08 + Math.sin(frame / 24) * 0.035)
        animationRef.current = requestAnimationFrame(simulate)
      }
    }

    simulate()
    return () => {
      mounted = false
    }
  }, [enabled, permission])

  return { level, permission }
}

function SparkIcon({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 3l1.8 5.1L19 10l-5.2 1.9L12 17l-1.8-5.1L5 10l5.2-1.9L12 3z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function KeyboardIcon({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3.5"
        y="6.5"
        width="17"
        height="11"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M7 10h.1M10.3 10h.1M13.6 10h.1M16.9 10h.1M7 13.7h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function CloseIcon({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M7 7l10 10M17 7L7 17"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

export default App
