import { useEffect, useState } from 'react'
import { useStore } from '@/state/store'
import { exhibitById } from '@/data/exhibits'
import { roomById } from '@/data/rooms'
import { useL, useT } from '@/lib/useT'
import { asset } from '@/lib/geo'
import type { ExhibitMedia } from '@/data/types'

/** The exhibit's README animation: the original SVG(s), the clip, or the slideshow. Low tier: stills only. */
function PanelMedia({ media, alt }: { media: ExhibitMedia; alt: string }) {
  const low = useStore((s) => s.quality === 'low')
  const [i, setI] = useState(0)
  const n = media.slides?.length ?? 0
  useEffect(() => {
    if (low || media.kind !== 'slides' || n < 2) return
    const t = setInterval(() => setI((v) => (v + 1) % n), 3500)
    return () => clearInterval(t)
  }, [low, media.kind, n])

  if (media.svg?.length) {
    return <div className="panel-media">{media.svg.map((u) => <img key={u} src={asset(u)} alt={alt} loading="lazy" />)}</div>
  }
  if (media.kind === 'video' && media.src) {
    return (
      <div className="panel-media">
        {low
          ? <img src={asset(media.poster)} alt={alt} />
          : <video src={asset(media.src)} poster={asset(media.poster)} muted loop playsInline autoPlay preload="auto" aria-label={alt} />}
      </div>
    )
  }
  if (media.slides?.length) {
    const at = low ? 0 : i
    return (
      <div className="panel-media">
        <img src={asset(media.slides[at])} alt={alt} />
        {n > 1 && !low && (
          <div className="panel-dots">
            {media.slides.map((u, k) => <button key={u} className={k === at ? 'on' : ''} onClick={() => setI(k)} aria-label={String(k + 1)} />)}
          </div>
        )}
      </div>
    )
  }
  return null
}

/** Glass DOM panel for the selected exhibit. Esc / × closes. */
export function InspectPanel() {
  const id = useStore((s) => s.inspectId)
  const inspect = useStore((s) => s.inspect)
  const t = useT()
  const L = useL()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') inspect(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inspect])

  if (!id) return null
  const ex = exhibitById[id]
  if (!ex) return null
  const room = roomById[ex.roomId]
  return (
    <aside className="panel" role="dialog" aria-labelledby="panel-title" style={{ ['--accent' as string]: ex.accent ?? room.accent }}>
      <button className="panel-close" onClick={() => inspect(null)} aria-label={t('close')}>×</button>
      <div className="eyebrow">{L(room.eyebrow)}{ex.year ? ` · ${ex.year}` : ''}</div>
      <h2 id="panel-title">{ex.title}</h2>
      {ex.subtitle && <div className="panel-sub">{L(ex.subtitle)}</div>}
      {ex.media && <PanelMedia key={ex.id} media={ex.media} alt={ex.title} />}
      <p>{L(ex.description)}</p>
      {ex.tags && (
        <div className="tags">{ex.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>
      )}
      <div className="panel-actions">
        {/* jonli sahifa birinchi: ko'pchilik avval ko'rmoqchi, keyin kodga qaraydi */}
        {ex.demo && (
          <a className="btn primary small" href={ex.demo} target="_blank" rel="noreferrer">{t('openDemo')}</a>
        )}
        {ex.link && (
          <a className={`btn small ${ex.demo ? '' : 'primary'}`} href={ex.link} target="_blank" rel="noreferrer">
            {ex.demo ? t('openCode') : t('open')}
          </a>
        )}
      </div>
    </aside>
  )
}
