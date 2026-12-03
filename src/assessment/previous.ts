import { packs } from '../data/packs.ts'
import { checkIn, readDraft } from '../assess/session.ts'
import { encodeProfile } from '../profile/codec.ts'
import { scoreCheckIn } from '../profile/score.ts'

export function earlierProfile() {
  const draft = readDraft()
  if (!draft) return null
  return encodeProfile(scoreCheckIn(checkIn(draft, packs[draft.packId], draft.buckets)).profile)
}
