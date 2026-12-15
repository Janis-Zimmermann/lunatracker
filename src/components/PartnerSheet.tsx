import { useState } from 'react'
import { format } from 'date-fns'
import { de } from 'date-fns/locale'
import { Copy, ExternalLink, Share2, UserRound, X } from 'lucide-react'
import { createPartnerInviteUrl, getPartnerInviteExpiresAt, isPartnerInviteExpired } from '../lib/partnerLinks'
import type { PartnerLink } from '../lib/types'
import BottomSheet from './BottomSheet'

type Props = {
  open: boolean
  onClose: () => void
  ownerLink: PartnerLink | null
  incomingLink: PartnerLink | null
  incomingName: string
  busy: boolean
  onCreateInvite: () => void
  onUpdateShare: (field: 'share_cycle' | 'share_logs' | 'share_contraception', value: boolean) => void
  onDelete: (link: PartnerLink) => void
  onFeedback: (message: string, isError?: boolean) => void
}

const shareOptions: { field: 'share_cycle' | 'share_logs' | 'share_contraception'; label: string }[] = [
  { field: 'share_cycle', label: 'Periode & Prognose' },
  { field: 'share_logs', label: 'Stimmung & Symptome' },
  { field: 'share_contraception', label: 'Verhütung' },
]

export default function PartnerSheet({
  open, onClose, ownerLink, incomingLink, incomingName, busy, onCreateInvite, onUpdateShare, onDelete, onFeedback,
}: Props) {
  const [confirmLink, setConfirmLink] = useState<PartnerLink | null>(null)
  const ownerInviteUrl = ownerLink?.status === 'pending'
    ? createPartnerInviteUrl(window.location.origin, ownerLink.invite_code)
    : ''
  const inviteExpiresAt = ownerLink ? getPartnerInviteExpiresAt(ownerLink.created_at) : null
  const inviteExpired = Boolean(ownerLink?.status === 'pending' && isPartnerInviteExpired(ownerLink.created_at))

  async function copyInvite() {
    if (!ownerInviteUrl) return
    try {
      await navigator.clipboard.writeText(ownerInviteUrl)
      onFeedback('Einladungslink kopiert.')
    } catch (error) {
      onFeedback(`Link konnte nicht kopiert werden: ${error instanceof Error ? error.message : 'Bitte Berechtigung prüfen.'}`, true)
    }
  }

  async function shareInvite() {
    if (!ownerInviteUrl || !navigator.share) return
    try {
      await navigator.share({
        title: 'ZyklusTracker',
        text: 'Ich möchte meinen Zyklus mit dir teilen.',
        url: ownerInviteUrl,
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      onFeedback('Einladung konnte nicht geteilt werden.', true)
    }
  }

  function confirmDelete() {
    if (!confirmLink) return
    onDelete(confirmLink)
    setConfirmLink(null)
  }

  return (
    <>
      <BottomSheet title="Partner" eyebrow="TEILEN" open={open} onClose={() => { setConfirmLink(null); onClose() }} className="partner-sheet">
        {!ownerLink && (
          <section className="partner-section">
            <p className="partner-description">Teile ausgewählte Zyklusdaten mit einer vertrauten Person.</p>
            <button type="button" className="button button-primary full-width sheet-action" onClick={onCreateInvite} disabled={busy}>
              <UserRound size={18} /> {busy ? 'Erstellt …' : 'Partner einladen'}
            </button>
          </section>
        )}

        {ownerLink?.status === 'pending' && (
          <section className="partner-section">
            <h3>Einladung ausstehend</h3>
            <p className="partner-description">
              {inviteExpired
                ? 'Dieser Link ist abgelaufen.'
                : `Link gültig bis ${inviteExpiresAt ? format(inviteExpiresAt, 'd. MMMM, HH:mm', { locale: de }) : ''}.`}
            </p>
            {!inviteExpired && (
              <>
                <div className="partner-invite-link">{ownerInviteUrl}</div>
                <div className="partner-share-actions">
                  <a className="button button-secondary" href={`https://wa.me/?text=${encodeURIComponent(`Ich möchte meinen Zyklus mit dir teilen: ${ownerInviteUrl}`)}`} target="_blank" rel="noreferrer">
                    <ExternalLink size={16} /> Per WhatsApp senden
                  </a>
                  <button type="button" className="button button-secondary" onClick={() => { void copyInvite() }}><Copy size={16} /> Link kopieren</button>
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                    <button type="button" className="button button-secondary" onClick={() => { void shareInvite() }}><Share2 size={16} /> Teilen</button>
                  )}
                </div>
                <p className="partner-footnote">Link ist 7 Tage gültig.</p>
              </>
            )}
            {inviteExpired && (
              <button type="button" className="button button-primary full-width sheet-action" onClick={onCreateInvite} disabled={busy}>
                {busy ? 'Erstellt …' : 'Einladung erneuern'}
              </button>
            )}
            <button type="button" className="text-link danger-link partner-end-link" onClick={() => setConfirmLink(ownerLink)} disabled={busy}>Einladung abbrechen</button>
          </section>
        )}

        {ownerLink?.status === 'active' && (
          <section className="partner-section">
            <div className="partner-connected">
              <span className="more-avatar"><UserRound size={21} /></span>
              <span><strong>Partner verbunden</strong><small>Freigaben kannst du jederzeit ändern.</small></span>
            </div>
            <div className="partner-share-options">
              {shareOptions.map(({ field, label }) => (
                <label key={field} className="partner-share-row">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={ownerLink[field]}
                    disabled={busy}
                    onChange={(event) => onUpdateShare(field, event.target.checked)}
                  />
                </label>
              ))}
            </div>
            <button type="button" className="button button-danger full-width sheet-action" onClick={() => setConfirmLink(ownerLink)} disabled={busy}>Freigabe beenden</button>
          </section>
        )}

        {incomingLink && (
          <section className="partner-section">
            <div className="partner-connected">
              <span className="more-avatar"><UserRound size={21} /></span>
              <span><strong>Verbunden mit {incomingName || 'Partner'}</strong><small>Du kannst die geteilten Daten ansehen.</small></span>
            </div>
            <button type="button" className="button button-danger full-width sheet-action" onClick={() => setConfirmLink(incomingLink)} disabled={busy}>Verbindung beenden</button>
          </section>
        )}
      </BottomSheet>

      <BottomSheet
        title={confirmLink?.status === 'pending'
          ? 'Einladung abbrechen?'
          : confirmLink?.id === ownerLink?.id ? 'Freigabe beenden?' : 'Verbindung beenden?'}
        open={Boolean(confirmLink)}
        onClose={() => setConfirmLink(null)}
        className="confirm-sheet"
      >
        <p>{confirmLink?.status === 'pending'
          ? 'Der Einladungslink wird ungültig.'
          : 'Die Verbindung und der Zugriff auf geteilte Daten werden beendet.'}</p>
        <div className="sheet-actions">
          <button type="button" className="button button-danger full-width sheet-action" onClick={confirmDelete} disabled={busy}>
            <X size={17} /> {confirmLink?.status === 'pending' ? 'Einladung abbrechen' : 'Beenden'}
          </button>
          <button type="button" className="button button-secondary full-width sheet-action" onClick={() => setConfirmLink(null)}>Abbrechen</button>
        </div>
      </BottomSheet>
    </>
  )
}
