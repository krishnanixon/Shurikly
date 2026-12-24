import { NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { Toaster } from 'sonner'
import { Bot, Bug, MessageSquare, ScanSearch, Send, Server, Settings } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { GlobalSearch } from '@/modules/api-studio/components/GlobalSearch'
import { ErrorBoundary } from '@/shared/components/ui/error-boundary'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { isMacClient } from '@/shared/hooks/useMacWindowChrome'
import { cn } from '@/shared/lib/utils'
import { AssistantPanel } from '@/features/assistant/AssistantPanel'
import { useAssistantStore } from '@/features/assistant/assistant.store'
import { UpdatePrompt } from '@/features/updates/UpdatePrompt'
import { PRODUCT_NAME } from '@shared/constants/product'
import { usePointerEventsGuard } from '@/shared/hooks/usePointerEventsGuard'

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean }

const PRIMARY_NAV: NavItem[] = [
  { to: '/', label: 'Requests', icon: Send, end: true },
  { to: '/mock-servers', label: 'Mock Servers', icon: Server },
  { to: '/ai-engineer', label: 'AI Engineer', icon: Bot },
  { to: '/code-scanner', label: 'Code Scanner', icon: ScanSearch }
]

const SECONDARY_NAV: NavItem[] = [
  { to: '/diagnostics', label: 'Bug Reports', icon: Bug },
  { to: '/settings', label: 'Settings', icon: Settings }
]

function HeaderLink({ to, label, icon: Icon, end }: NavItem) {
  // Resolved here rather than via NavLink's className callback: TooltipTrigger's
  // Slot merges className as a string and would stringify the function.
  const isActive = useMatch({ path: to, end: end ?? false }) !== null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <NavLink
          to={to}
          end={end}
          aria-label={label}
          className={cn(
            'flex h-7 w-8 items-center justify-center rounded-md transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isActive
              ? 'bg-sidebar-accent text-sidebar-accent-foreground'
              : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground'
          )}
        >
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </NavLink>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="px-2 py-1">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

function AssistantToggle() {
  const { open, setOpen } = useAssistantStore()
  return (
    <button
      type="button"
      aria-label="Assistant"
      title="Assistant"
      aria-pressed={open}
      onClick={() => setOpen(!open)}
      className={cn(
        'flex h-7 w-8 items-center justify-center rounded-md transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        open ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground'
      )}
    >
      <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
    </button>
  )
}

function TitleBar() {
  const mac = isMacClient()

  return (
    <header
      className={cn(
        // Left inset for the traffic lights comes from globals.css, which drops it in full screen.
        'workbench-titlebar drag-region flex shrink-0 items-center gap-2 border-b border-border bg-sidebar px-3 text-sidebar-foreground',
        mac ? 'h-[38px]' : 'h-10'
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2" />
      <GlobalSearch className="w-[min(420px,36vw)] shrink-0" />
      <nav aria-label="Main" className="flex flex-1 items-center justify-end gap-1">
        {PRIMARY_NAV.map((item) => (
          <HeaderLink key={item.to} {...item} />
        ))}
        <AssistantToggle />
        <span aria-hidden className="mx-1 h-4 w-px bg-border" />
        {SECONDARY_NAV.map((item) => (
          <HeaderLink key={item.to} {...item} />
        ))}
      </nav>
    </header>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const assistantOpen = useAssistantStore((s) => s.open)
  usePointerEventsGuard()

  useEffect(() => {
    const reportError = (event: ErrorEvent) => {
      void window.electronAPI?.log?.write({
        level: 'error',
        context: 'Renderer',
        message: `${event.message}${event.filename ? ` (${event.filename}:${event.lineno}:${event.colno})` : ''}`
      })
    }
    const reportRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error
          ? (event.reason.stack ?? event.reason.message)
          : String(event.reason)
      void window.electronAPI?.log?.write({
        level: 'error',
        context: 'RendererPromise',
        message: reason
      })
    }
    window.addEventListener('error', reportError)
    window.addEventListener('unhandledrejection', reportRejection)
    return () => {
      window.removeEventListener('error', reportError)
      window.removeEventListener('unhandledrejection', reportRejection)
    }
  }, [])

  useEffect(() => {
    if (!window.electronAPI?.app?.onNavigate) return
    return window.electronAPI.app.onNavigate((path) => navigate(path))
  }, [navigate])

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <TitleBar />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* Keyed by route so navigating away clears a previous failure. */}
          <ErrorBoundary key={pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
        {assistantOpen && <AssistantPanel />}
        {/* Watermark: the brand moved out of the title bar. Never intercepts clicks. */}
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-1 right-3 z-0 select-none text-[10px] font-semibold tracking-[0.2em] text-muted-foreground/30"
        >
          {PRODUCT_NAME.toUpperCase()}
        </span>
      </div>
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: 'rounded-xl border border-border bg-card text-foreground shadow-float',
          duration: 3500
        }}
      />
      <UpdatePrompt />
    </div>
  )
}
