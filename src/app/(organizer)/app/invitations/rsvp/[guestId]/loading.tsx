export default function RsvpGuestDetailLoading() {
  return <main className="mx-auto w-full max-w-5xl animate-pulse px-4 py-6 sm:px-6 lg:px-8"><div className="h-5 w-44 rounded bg-surface-container" /><div className="mt-6 h-20 rounded-2xl bg-surface-container" /><div className="mt-5 grid gap-3 sm:grid-cols-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="h-24 rounded-2xl bg-surface-container" />)}</div><div className="mt-6 space-y-2">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-24 rounded-2xl bg-surface-container" />)}</div></main>;
}
