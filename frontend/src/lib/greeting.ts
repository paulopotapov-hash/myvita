/** "Bom dia" / "Boa tarde" / "Boa noite" by the clinic's clock (Europe/Lisbon). */
export function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat('pt-PT', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Lisbon' }).format(now))
  if (hour < 12) return 'Bom dia'
  if (hour < 20) return 'Boa tarde'
  return 'Boa noite'
}
