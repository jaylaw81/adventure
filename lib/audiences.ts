// Who a story is for. Stories without a choice are 'all' (the database default).
export const AUDIENCE_OPTIONS = [
  { value: 'all', label: 'All Ages', description: 'Family-friendly, suitable for everyone' },
  { value: 'teens', label: 'Teens', description: 'Appropriate for teenagers, no adult content' },
  { value: 'adults', label: 'Adults Only', description: 'Mature themes, adults only' },
] as const

export type Audience = (typeof AUDIENCE_OPTIONS)[number]['value']

export const isAudience = (value: unknown): value is Audience =>
  AUDIENCE_OPTIONS.some(o => o.value === value)
