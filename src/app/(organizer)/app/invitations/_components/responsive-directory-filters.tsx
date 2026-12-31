"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { LoadingSpinner } from "@/components/loading-spinner";
import { UiIcon } from "@/components/ui-icon";

export type DirectoryFilterField = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
};

export function ResponsiveDirectoryFilters({ search, fields, pending, onApply, onClear, title = "Filter invitations" }: {
  search: { value: string; onChange: (value: string) => void; placeholder: string };
  fields: DirectoryFilterField[];
  pending: boolean;
  onApply: () => void;
  onClear: () => void;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const activeCount = fields.filter((field) => field.value).length;
  const hasFilters = Boolean(activeCount || search.value.trim());

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpen(false);
    onApply();
  }

  return (
    <>
      <form onSubmit={apply} className="border-b border-outline-variant/60 p-3">
        <div className="flex gap-2 xl:hidden">
          <SearchField {...search} pending={pending} />
          <button type="button" disabled={pending} onClick={() => setOpen(true)} className="relative inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container-low px-3.5 text-sm font-semibold text-on-surface hover:bg-surface-container-high disabled:opacity-60">
            <UiIcon name="tune" className="h-4 w-4 text-primary" />
            <span className="hidden sm:inline">Filters</span>
            {activeCount ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] text-white">{activeCount}</span> : null}
          </button>
        </div>
        <div className="hidden grid-cols-[minmax(15rem,1.8fr)_repeat(3,minmax(8rem,1fr))_auto_auto] gap-2 xl:grid">
          <SearchField {...search} pending={pending} />
          {fields.map((field) => <FilterSelect key={field.label} field={field} pending={pending} />)}
          <button type="submit" disabled={pending} className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary disabled:opacity-60">{pending ? <LoadingSpinner className="h-4 w-4" /> : "Apply"}</button>
          <button type="button" disabled={pending || !hasFilters} onClick={onClear} aria-label="Reset filters" title="Reset filters" className="inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant bg-white px-3 text-on-surface-variant hover:text-primary disabled:opacity-35"><UiIcon name="refresh" className="h-4 w-4" /></button>
        </div>
      </form>

      {open ? <div className="fixed inset-0 z-[70] xl:hidden">
        <button type="button" aria-label="Close filters" className="absolute inset-0 h-full w-full bg-on-surface/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
        <section role="dialog" aria-modal="true" aria-labelledby="directory-filter-title" className="absolute inset-x-0 bottom-0 max-h-[85svh] overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl sm:left-auto sm:right-0 sm:top-0 sm:h-full sm:max-h-none sm:w-96 sm:rounded-none">
          <div className="flex items-center justify-between gap-4">
            <div><h2 id="directory-filter-title" className="font-headline-lg text-2xl font-semibold text-on-surface">{title}</h2><p className="text-sm text-on-surface-variant">Choose any combination of filters.</p></div>
            <button ref={closeRef} type="button" aria-label="Close filters" onClick={() => setOpen(false)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-outline-variant bg-white text-on-surface-variant"><UiIcon name="close" className="h-4 w-4" /></button>
          </div>
          <form onSubmit={apply} className="mt-6 space-y-5">
            {fields.map((field) => <label key={field.label} className="block"><span className="mb-2 block text-sm font-semibold text-on-surface">{field.label}</span><FilterSelect field={field} pending={pending} /></label>)}
            <div className="flex flex-col-reverse gap-3 border-t border-outline-variant/60 pt-5 sm:flex-row">
              <button type="button" disabled={pending || !hasFilters} onClick={() => { setOpen(false); onClear(); }} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-surface-container text-sm font-semibold text-on-surface disabled:opacity-40">Clear all</button>
              <button type="submit" disabled={pending} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary disabled:opacity-60">{pending ? <LoadingSpinner className="h-4 w-4" /> : "Apply filters"}</button>
            </div>
          </form>
        </section>
      </div> : null}
    </>
  );
}

function SearchField({ value, onChange, placeholder, pending }: { value: string; onChange: (value: string) => void; placeholder: string; pending: boolean }) {
  return <label className="relative min-w-0 flex-1"><span className="sr-only">Search</span><UiIcon name="search" className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-outline" /><input value={value} disabled={pending} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="min-h-10 w-full rounded-xl border border-outline-variant bg-surface-container-low pl-9 pr-3 text-sm outline-none focus:border-primary disabled:opacity-60" /></label>;
}

function FilterSelect({ field, pending }: { field: DirectoryFilterField; pending: boolean }) {
  return <select aria-label={field.label} value={field.value} disabled={pending} onChange={(event) => field.onChange(event.target.value)} className={`min-h-10 w-full rounded-xl border px-3 text-sm outline-none transition-colors focus:border-primary disabled:opacity-60 ${field.value ? "border-primary bg-primary-fixed/70 font-semibold text-primary" : "border-outline-variant bg-surface-container-low"}`}>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>;
}
