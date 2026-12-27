// Remembers the id of the testimony a new-testimony save just created, so the list can show it when the user
// comes back to it. Held in memory only. It is read once, on the next list focus, and is lost on app restart,
// which is fine because the list then starts at the top anyway.
let newTestimonyId: string | null = null

export function markNewTestimonySaved(id: string): void {
  newTestimonyId = id
}

// Returns the saved id once, then null.
export function takeNewTestimonySaved(): string | null {
  const id = newTestimonyId
  newTestimonyId = null

  return id
}
