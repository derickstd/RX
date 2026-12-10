import type { ReactNode } from 'react'

export function PageShell({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-4 pb-8 pt-5 sm:px-6 sm:pt-7 ${className}`}>{children}</div>
}

export function PageHeading({ eyebrow, title, description, actions }: {
  eyebrow: string
  title: string
  description?: ReactNode
  actions?: ReactNode
}) {
  return <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-leaf sm:text-xs">{eyebrow}</p>
      <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-lake sm:text-3xl">{title}</h1>
      {description && <p className="mt-1.5 max-w-2xl text-sm leading-6 text-ink/55">{description}</p>}
    </div>
    {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
  </header>
}

export function SurfaceCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-mist/80 bg-white shadow-[0_8px_24px_rgba(14,59,67,.055)] ${className}`}>{children}</section>
}

export function EmptyState({ icon, title, description, action }: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return <div className="flex flex-col items-center px-5 py-12 text-center sm:py-16">
    <span className="grid h-14 w-14 place-items-center rounded-2xl bg-lake/[0.06] text-lake/70">{icon}</span>
    <h2 className="mt-4 font-display text-lg font-bold text-lake">{title}</h2>
    <p className="mt-1.5 max-w-sm text-sm leading-6 text-ink/55">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
}
