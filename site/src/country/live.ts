/* What is being added right now, from /live.json. The shape is in docs, and the Worker makes it. */
export type Step = 'held' | 'sent' | 'checked' | 'ready';
export interface Now { id: string; place: string; name: string; record: string; step: Step; since: string; lat: number | null; lon: number | null; pull: number | null; by?: string | null }
export interface Newest { id: string; place: string; name: string; record: string; lights: number; says: string; by: string | null; test?: boolean; steps: Partial<Record<'started' | 'sent' | 'checked' | 'read' | 'merged' | 'on', string>>; lat: number | null; lon: number | null }
/** What people gave for one place, with no account. The address is only here when it is the place's own. */
export interface Given { record: string; since: string; state: 'waiting' | 'shown' | 'unsure'; /** A page that waits until we know whose website it is on. */ needs?: 'website'; website?: string; by?: 'list' | 'program' }
export interface Live { /** Only with ?place= */ given?: Given[]; at: string; counts: { lit: number; states: number; sources: number; people: number; sent_7d: number; merged_7d: number; hours_to_merge: number | null }; now: Now[]; new: Newest[]; fixed: { id: string; name: string; what: string; on: string }[]; readers_wanted: number }
