export default function RsvpLoading() {
  return (
    <main className="mx-auto w-full max-w-7xl animate-pulse px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <div className="h-11 w-72 rounded-xl bg-surface-container-high" />
      <div className="mt-6 h-12 w-80 rounded-xl bg-surface-container" />
      <div className="mt-6 h-36 rounded-2xl bg-surface-container" />
      <div className="mt-6 flex gap-4 overflow-hidden">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-44 min-w-64 flex-1 rounded-2xl bg-surface-container" />)}</div>
      <div className="mt-6 h-16 rounded-2xl bg-surface-container" />
      <div className="mt-3 space-y-2">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-24 rounded-xl bg-surface-container" />)}</div>
    </main>
  );
}
