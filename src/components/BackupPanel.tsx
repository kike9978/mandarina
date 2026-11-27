import { useEffect, useRef, useState } from 'react'
import { languageById, type LanguageId } from '../data/languages'
import {
  downloadBackup,
  exportBackup,
  keepStorage,
  lastBackupAt,
  parseBackup,
  restoreBackup,
  summarizeBackup,
  type BackupFile,
} from '../learning/backup'
import { PrimaryCta } from './ui'

function when(iso: string | null): string {
  if (!iso) return 'never'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'unknown' : date.toLocaleDateString()
}

/** Download everything as a file, or bring a file back onto this device. */
export function BackupPanel() {
  const [last, setLast] = useState<string | null>(null)
  const [kept, setKept] = useState<boolean | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    if (window.location.hash === '#backup') panel.current?.scrollIntoView({ block: 'start' })
  }, [])

  useEffect(() => {
    let cancel = false
    void Promise.all([lastBackupAt(), keepStorage()]).then(([at, persisted]) => {
      if (cancel) return
      setLast(at)
      setKept(persisted)
    })
    return () => {
      cancel = true
    }
  }, [])

  async function download() {
    setBusy(true)
    try {
      const file = await exportBackup()
      downloadBackup(file)
      setLast(file.exportedAt)
      setMessage('Backup saved to your downloads. Keep it somewhere safe, like your cloud drive.')
    } finally {
      setBusy(false)
    }
  }

  async function pick(fileList: FileList | null) {
    setPending(null)
    setMessage(null)
    const chosen = fileList?.[0]
    if (!chosen) return
    const parsed = parseBackup(await chosen.text())
    if (parsed.error || !parsed.file) {
      setMessage(parsed.error ?? 'That file could not be read.')
      return
    }
    setPending(parsed.file)
  }

  async function restore() {
    if (!pending) return
    setBusy(true)
    try {
      await restoreBackup(pending)
      // Start fresh from the restored data.
      window.location.assign('/')
    } catch {
      setMessage('Restoring failed. Nothing on this device was changed.')
      setBusy(false)
    }
  }

  const summary = pending ? summarizeBackup(pending) : null

  return (
    <section
      ref={panel}
      id="backup"
      className="grid gap-2.5 rounded-[22px] border-[3px] border-ink bg-paper/90 p-4"
      aria-label="Your data"
    >
      <h2 className="text-lg">Keep your progress safe</h2>
      <p className="leading-snug font-bold text-ink-soft">
        Everything lives in this browser only. A backup file brings it back on a new phone or after
        clearing the browser.
      </p>
      <p className="text-sm font-bold">
        Last backup: {when(last)}
        {kept === true && ' · this browser keeps your data'}
        {kept === false && ' · this browser may clear data when space runs low'}
      </p>
      <PrimaryCta disabled={busy} onClick={() => void download()}>
        Download a backup
      </PrimaryCta>
      <button
        type="button"
        className="min-h-11 text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4"
        onClick={() => input.current?.click()}
      >
        Restore from a backup file
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          void pick(event.target.files)
          event.target.value = ''
        }}
      />
      {summary && (
        <div className="grid gap-2 rounded-2xl border-[2.5px] border-ink bg-soft-error/30 p-3">
          <p className="m-0 font-bold">
            Backup from {when(summary.exportedAt)}
            {summary.learner ? ` · ${summary.learner}` : ''} ·{' '}
            {summary.languages.map((id) => languageById(id as LanguageId).name).join(', ') || 'no lessons yet'}{' '}
            · {summary.attempts} practice moments · {summary.words} saved phrases
          </p>
          <p className="m-0 font-bold">
            Restoring replaces everything on this device with this backup. Progress made here since
            then is lost.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className="min-h-11 rounded-full border-[2.5px] border-ink bg-paper px-3.5 font-extrabold"
              onClick={() => void restore()}
            >
              Replace with this backup
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full border-[2.5px] border-ink bg-grid px-3.5 font-extrabold"
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && <p className="m-0 font-bold">{message}</p>}
    </section>
  )
}
