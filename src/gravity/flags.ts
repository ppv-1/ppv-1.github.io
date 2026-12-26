// Switches for work that is not released yet (specs/gravity/editor.md rule 1). Turning one on is the whole release step.
import { readStored, writeStored } from './storage.ts'

/** Building, saving and testing levels in this browser. */
const EDITOR_ON: boolean = false
/** Submitting, reviewing and playing community levels. Needs the matching firestore.rules deployed. */
const COMMUNITY_ON: boolean = false

const asked = new URLSearchParams(window.location.search).get('preview')
if (asked === '1' || asked === '0') writeStored('preview', asked)
const preview = import.meta.env.DEV || (asked ?? readStored('preview')) === '1'

export const editorOn = EDITOR_ON || preview
export const communityOn = COMMUNITY_ON || preview
