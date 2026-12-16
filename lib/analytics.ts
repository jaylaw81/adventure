type GaParam = string | number | boolean | Record<string, string | number>[]

export function track(event: string, params?: Record<string, GaParam>) {
  if (typeof window === 'undefined' || !window.gtag) return
  if (window.location.pathname.startsWith('/admin')) return
  if (/(?:^|; )sq_no_track=1(?:;|$)/.test(document.cookie)) return
  window.gtag('event', event, params)
}

// --- Reader ---
export const analytics = {
  storyStart: (adventureId: string, adventureTitle: string) =>
    track('story_start', { adventure_id: adventureId, adventure_title: adventureTitle }),

  sceneView: (adventureId: string, nodeId: string, nodeType: string) =>
    track('scene_view', { adventure_id: adventureId, node_id: nodeId, node_type: nodeType }),

  choiceSelected: (adventureId: string, choiceLabel: string, choiceIndex: number) =>
    track('choice_selected', { adventure_id: adventureId, choice_label: choiceLabel, choice_index: choiceIndex }),

  storyComplete: (adventureId: string, adventureTitle: string) =>
    track('story_complete', { adventure_id: adventureId, adventure_title: adventureTitle }),

  storyRestart: (adventureId: string) =>
    track('story_restart', { adventure_id: adventureId }),

  sceneCopied: (adventureId: string) =>
    track('scene_copied', { adventure_id: adventureId }),

  endingWriteCtaClicked: (adventureId: string) =>
    track('ending_write_cta_clicked', { adventure_id: adventureId }),

  // --- Creator ---
  adventureCreated: (adventureTitle: string) =>
    track('adventure_created', { adventure_title: adventureTitle }),

  adventureDeleted: (adventureId: string) =>
    track('adventure_deleted', { adventure_id: adventureId }),

  adventureSettingsSaved: (adventureId: string, audience: string) =>
    track('adventure_settings_saved', { adventure_id: adventureId, audience }),

  sceneAdded: (adventureId: string) =>
    track('scene_added', { adventure_id: adventureId }),

  sceneStatusChanged: (adventureId: string, nodeId: string, status: string) =>
    track('scene_status_changed', { adventure_id: adventureId, node_id: nodeId, status }),

  sceneTypeChanged: (adventureId: string, nodeId: string, nodeType: string) =>
    track('scene_type_changed', { adventure_id: adventureId, node_id: nodeId, node_type: nodeType }),

  choiceCreated: (adventureId: string) =>
    track('choice_created', { adventure_id: adventureId }),

  choiceDeleted: (adventureId: string) =>
    track('choice_deleted', { adventure_id: adventureId }),

  choiceLabelEdited: (adventureId: string) =>
    track('choice_label_edited', { adventure_id: adventureId }),

  imageGenerated: (adventureId: string, nodeId: string) =>
    track('image_generated', { adventure_id: adventureId, node_id: nodeId }),

  imageRegenerated: (adventureId: string, nodeId: string, attempt: number) =>
    track('image_regenerated', { adventure_id: adventureId, node_id: nodeId, attempt }),

  imageRemoved: (adventureId: string, nodeId: string) =>
    track('image_removed', { adventure_id: adventureId, node_id: nodeId }),

  // --- Sharing ---
  publishedStoryShared: (adventureId: string, method: string) =>
    track('published_story_shared', { adventure_id: adventureId, method }),

  shareEnabled: (adventureId: string) =>
    track('share_enabled', { adventure_id: adventureId }),

  shareDisabled: (adventureId: string) =>
    track('share_disabled', { adventure_id: adventureId }),

  shareLinkCopied: (adventureId: string) =>
    track('share_link_copied', { adventure_id: adventureId }),

  // --- Explore / Landing ---
  exploreStoryClicked: (adventureId: string, adventureTitle: string) =>
    track('explore_story_clicked', { adventure_id: adventureId, adventure_title: adventureTitle }),

  landingSignInClicked: (location: string) =>
    track('landing_sign_in_clicked', { location }),

  // --- Sound ---
  sceneSoundPlay: (soundTitle: string, trigger: 'manual' | 'autoplay') =>
    track('scene_sound_play', { sound_title: soundTitle, trigger }),

  sceneSoundPause: (soundTitle: string) =>
    track('scene_sound_pause', { sound_title: soundTitle }),

  sceneSoundEnded: (soundTitle: string) =>
    track('scene_sound_ended', { sound_title: soundTitle }),

  sceneSoundLocalMute: (muted: boolean) =>
    track('scene_sound_local_mute', { muted }),

  globalSoundToggle: (muted: boolean) =>
    track('global_sound_toggle', { muted }),

  // --- Surveys ---
  surveyShown: (slug: string, title: string) =>
    track('survey_shown', { survey_slug: slug, survey_title: title }),

  surveyDismissed: (slug: string, title: string) =>
    track('survey_dismissed', { survey_slug: slug, survey_title: title }),

  surveyCompleted: (slug: string, title: string, answeredCount: number) =>
    track('survey_completed', { survey_slug: slug, survey_title: title, answered_count: answeredCount }),

  // Text answers are excluded (may contain PII). Structured answers only.
  surveyAnswer: (slug: string, questionKey: string, questionType: string, answerValue: string) =>
    track('survey_answer', { survey_slug: slug, question_key: questionKey, question_type: questionType, answer_value: answerValue }),

  // --- Auth ---
  // Email sign-ups only: Google accounts are created in the OAuth callback and reported from the server
  // (sendGaGoogleSignup). The lead converts on their first payment, also server-side.
  userRegistered: () => {
    track('user_registered', { method: 'credentials' })
    track('generate_lead', { method: 'credentials' })
  },

  // --- Billing (purchase itself is sent server-side from the Stripe webhook) ---
  beginCheckout: (interval: string, priceCents: number) => {
    const value = priceCents / 100
    const name = ({ day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' } as Record<string, string>)[interval] ?? 'Subscription'
    track('begin_checkout', {
      currency: 'USD',
      value,
      items: [{ item_id: interval, item_name: `StoryQuestor ${name}`, item_category: 'Subscription', price: value, quantity: 1 }],
    })
  },

  // --- Retention / churn ---
  emailUnsubscribed: (method: 'email_link' | 'profile_settings') =>
    track('email_unsubscribed', { method }),

  accountDeleted: () =>
    track('account_deleted'),
}
