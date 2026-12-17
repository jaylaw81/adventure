// Client-safe. Ready-made audiences for the Insights action cards: each opens Email Blast
// (/admin/messages?segment=<key>) with the matching custom segment already filled in.
import type { SegmentCondition } from './segmentTypes'

export const SEGMENT_PRESETS = {
  trials_expiring: {
    label: 'Trials expiring this week',
    conditions: [{ field: 'trial_ends_within_days', value: 7 }, { field: 'has_stories', value: true }],
  },
  never_published: {
    label: 'Stories never published',
    conditions: [{ field: 'has_stories', value: true }, { field: 'has_public_stories', value: false }],
  },
  new_no_story: {
    label: 'New signups, no stories',
    conditions: [{ field: 'joined_last_days', value: 14 }, { field: 'has_stories', value: false }],
  },
  engaged_unsubscribed: {
    label: 'Engaged but unsubscribed',
    conditions: [{ field: 'billing_status', value: 'needs_billing' }, { field: 'has_stories', value: true }],
  },
  unfinished_stories: {
    label: 'Abandoned stories',
    conditions: [{ field: 'has_unfinished_story_days', value: 7 }],
  },
  linear_stories: {
    label: 'Linear stories (no choices)',
    conditions: [{ field: 'has_linear_stories', value: true }],
  },
} satisfies Record<string, { label: string; conditions: SegmentCondition[] }>

export type SegmentPresetKey = keyof typeof SEGMENT_PRESETS

export function segmentPreset(key: string | null) {
  return key && key in SEGMENT_PRESETS ? { key: key as SegmentPresetKey, ...SEGMENT_PRESETS[key as SegmentPresetKey] } : null
}

export const presetHref = (key: SegmentPresetKey) => `/admin/messages?segment=${key}`
