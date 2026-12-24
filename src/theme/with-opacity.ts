// Adds transparency to a 6-digit hex colour, such as a theme token. Returns an 8-digit hex colour.
export function withOpacity(hex: string, opacity: number): string {
  const alpha = Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0')
  return `${hex}${alpha}`
}
