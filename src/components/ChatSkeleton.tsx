/** Decorative chat-shaped placeholders; never mount account controls during recovery. */
function Bar({ className = '' }: { className?: string }) {
  return <div className={`rounded-full bg-surface-4 ${className}`} />
}

export function ConversationSkeleton() {
  return (
    <div data-testid="conversation-skeleton" role="status" aria-label="Loading conversation" aria-busy="true" className="mx-auto w-full max-w-3xl px-4 py-6">
      <div aria-hidden="true" className="space-y-10 motion-safe:animate-pulse motion-reduce:animate-none">
        <div className="ml-auto w-2/3 space-y-3 rounded-2xl bg-surface-2 p-4">
          <Bar className="h-3 w-full" /><Bar className="h-3 w-2/3" />
        </div>
        <div className="space-y-3">
          <Bar className="mb-5 h-7 w-7" />
          <Bar className="h-3 w-11/12" /><Bar className="h-3 w-full" />
          <Bar className="h-3 w-4/5" /><Bar className="h-3 w-1/2" />
        </div>
      </div>
    </div>
  )
}

export function ChatSkeleton() {
  return (
    <main data-testid="session-skeleton" aria-label="Loading" aria-busy="true" className="flex h-dvh min-h-0 w-full overflow-hidden bg-surface-0">
      <div aria-hidden="true" className="hidden w-64 shrink-0 space-y-6 border-r border-line bg-surface-1 p-5 motion-safe:animate-pulse motion-reduce:animate-none xl:block">
        <Bar className="mb-12 h-7 w-24" />
        <Bar className="h-3 w-4/5" /><Bar className="h-3 w-2/3" /><Bar className="h-3 w-3/4" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div aria-hidden="true" className="flex h-16 shrink-0 items-center border-b border-line px-4 motion-safe:animate-pulse motion-reduce:animate-none">
          <Bar className="h-5 w-28" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto"><ConversationSkeleton /></div>
        <div aria-hidden="true" className="mx-auto w-full max-w-3xl shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
          <div className="space-y-5 rounded-2xl border border-line bg-surface-1 p-4 motion-safe:animate-pulse motion-reduce:animate-none">
            <Bar className="h-3 w-2/5" /><Bar className="h-7 w-7" />
          </div>
        </div>
      </div>
    </main>
  )
}
