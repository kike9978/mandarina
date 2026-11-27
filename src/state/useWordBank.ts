import { useEffect, useState } from 'react'
import { loadWordBank, type WordBank } from '../learning/wordBank'
import { useAppState } from './AppState'

/** The learner's word bank for the current language. Null while it loads. */
export function useWordBank(): WordBank | null {
  const { profile, stash, abilities } = useAppState()
  const [bank, setBank] = useState<WordBank | null>(null)
  const firstDone = abilities.find((a) => a.id === 'talk-today')?.status === 'done'

  useEffect(() => {
    let cancel = false
    void loadWordBank(profile.languageId, stash, firstDone, profile.register).then((found) => {
      if (!cancel) setBank(found)
    })
    return () => {
      cancel = true
    }
  }, [profile.languageId, profile.register, stash, firstDone])

  return bank
}
