export type Note = { slug: string; title: string; date: string; excerpt?: string }

/** No notes are published yet, so the lists render empty, same as the live site. */
export const notes: Note[] = []
