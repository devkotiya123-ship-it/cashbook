export default function AppLoadingSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-6 w-44 rounded-lg bg-slate-200" />
          <div className="h-3.5 w-64 rounded-md bg-slate-200/80" />
        </div>
        <div className="hidden h-10 w-36 rounded-xl bg-slate-200 sm:block" />
      </div>

      <div className="h-32 w-full rounded-2xl bg-indigo-100/70" />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="h-20 rounded-2xl bg-slate-200/80" />
        <div className="h-20 rounded-2xl bg-slate-200/80" />
        <div className="h-20 rounded-2xl bg-slate-200/80" />
        <div className="h-20 rounded-2xl bg-slate-200/80" />
      </div>

      <div className="space-y-2.5">
        <div className="h-16 rounded-2xl bg-slate-200/70" />
        <div className="h-16 rounded-2xl bg-slate-200/70" />
        <div className="h-16 rounded-2xl bg-slate-200/70" />
      </div>
    </div>
  );
}
