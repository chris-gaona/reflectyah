// Connects the testimony form to its story editor screen. The form binds while it is open, and the editor reads and writes the story through that binding.
// Only one form is open at a time, so a single slot is enough.
export type StoryBinding = {
  read: () => string
  write: (body: string) => void
}

let active: StoryBinding | null = null

// Returns the unbind function. Unbinding only clears the slot if this binding still owns it.
export function bindStoryEditor(binding: StoryBinding): () => void {
  active = binding

  return () => {
    if (active === binding) {
      active = null
    }
  }
}

export function getStoryEditor(): StoryBinding | null {
  return active
}
