/** "Hoje" / "Ontem" / "9 out" between days in a conversation (WhatsApp-style chip). */
export function DateSeparator({ label }: { label: string }) {
  return (
    <li className="sticky top-2 z-10 flex justify-center py-2">
      <span className="rounded-lg bg-white/95 px-3 py-1 text-xs font-medium text-slate-600 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] backdrop-blur">{label}</span>
    </li>
  )
}
