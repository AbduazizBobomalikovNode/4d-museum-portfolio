import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { ExhibitMedia as Media } from '@/data/types'
import { useStore } from '@/state/store'
import { asset } from '@/lib/geo'
import { ANISO } from '@/lib/tier'
import { boxMaybeInView } from '@/lib/viewCull'
import { bid, mayPlay, withdraw } from '@/lib/videoBudget'

/** The poster starts loading inside this distance (metres) ... */
const PRELOAD_DIST = 14
/** ... a clip or slideshow only runs inside this one, and only while the plane is on screen. */
const NEAR_DIST = 9
/** Past this distance the video element and its texture are released. */
const DROP_DIST = 22
const TICK = 0.25 // seconds between decisions; per-frame work stays at one early return
const SLIDE_SECONDS = 3.5

const _p = new THREE.Vector3()
const _box = new THREE.Box3()

let darkTex: THREE.DataTexture | null = null
/** 1x1 placeholder so the material has a map from its first frame (a later swap never recompiles it). */
function placeholder(): THREE.DataTexture {
  if (!darkTex) {
    darkTex = new THREE.DataTexture(new Uint8Array([13, 17, 23, 255]), 1, 1)
    darkTex.colorSpace = THREE.SRGBColorSpace
    darkTex.needsUpdate = true
  }
  return darkTex
}

function loadImage(url: string, done: (t: THREE.Texture) => void): THREE.Texture {
  const t = new THREE.TextureLoader().load(url, () => done(t))
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = ANISO
  return t
}

function worldVisible(o: THREE.Object3D | null): boolean {
  for (let n = o; n; n = n.parent) if (!n.visible) return false
  return true
}

interface Props {
  id: string
  media: Media
  /** Plane size in metres (16:9) and position inside the frame group. */
  w: number
  h: number
  position: [number, number, number]
}

/**
 * Live README animation inside a frame. The poster is a plain image texture; a clip or slideshow is
 * created lazily, only while the visitor is close, the plane is on screen and the quality tier is not low.
 * Video: muted, playsInline, loop; at most two play at once (see videoBudget).
 */
export function ExhibitMedia({ id, media, w, h, position }: Props) {
  const low = useStore((s) => s.quality === 'low')
  const mesh = useRef<THREE.Mesh>(null)
  const mat = useRef<THREE.MeshBasicMaterial>(null)
  const st = useRef({
    last: -1,
    poster: null as THREE.Texture | null,
    video: null as HTMLVideoElement | null,
    vtex: null as THREE.VideoTexture | null,
    vready: false,
    slides: [] as (THREE.Texture | null)[],
    slideAt: 0,
    slideIdx: 0,
  })
  const blank = useMemo(() => placeholder(), [])

  const show = (tex: THREE.Texture | null) => {
    const m = mat.current
    if (m && tex && m.map !== tex) m.map = tex
  }

  const dropVideo = () => {
    const s = st.current
    if (s.video) { s.video.pause(); s.video.removeAttribute('src'); s.video.load(); s.video = null }
    if (s.vtex) { s.vtex.dispose(); s.vtex = null }
    s.vready = false
    withdraw(id)
    show(s.poster)
  }

  const dropSlides = () => {
    const s = st.current
    for (const t of s.slides) t?.dispose()
    s.slides = []
    s.slideIdx = 0
    show(s.poster)
  }

  useEffect(() => {
    const s = st.current
    return () => {
      if (s.video) { s.video.pause(); s.video.removeAttribute('src'); s.video.load() }
      s.vtex?.dispose()
      s.poster?.dispose()
      for (const t of s.slides) t?.dispose()
      withdraw(id)
    }
  }, [id])

  // dropping to the low tier mid-session (PerformanceMonitor) releases whatever was running
  useEffect(() => {
    if (!low) return
    dropVideo()
    dropSlides()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [low])

  useFrame(({ camera, clock }) => {
    const s = st.current
    const now = clock.elapsedTime
    if (now - s.last < TICK) return
    s.last = now
    const m = mesh.current
    if (!m) return

    m.getWorldPosition(_p)
    const d = _p.distanceTo(camera.position)

    if (d < PRELOAD_DIST && !s.poster) {
      s.poster = loadImage(asset(media.poster), (t) => { if (!s.video || !s.vready) show(t) })
    }
    if (low) return

    let active = d < NEAR_DIST && !document.hidden && worldVisible(m)
    if (active) { _box.setFromObject(m); active = boxMaybeInView(camera, _box, 1) }

    if (media.kind === 'video' && media.src) {
      if (!active) {
        withdraw(id)
        s.video?.pause()
        if (d > DROP_DIST) dropVideo()
        return
      }
      bid(id, d, now)
      if (!mayPlay(id, now)) { s.video?.pause(); return }
      if (!s.video) {
        const v = document.createElement('video')
        v.muted = true
        v.defaultMuted = true
        v.loop = true
        v.playsInline = true
        v.preload = 'auto'
        v.crossOrigin = 'anonymous'
        v.setAttribute('muted', '')
        v.setAttribute('playsinline', '')
        v.src = asset(media.src)
        const tex = new THREE.VideoTexture(v)
        tex.colorSpace = THREE.SRGBColorSpace
        tex.minFilter = THREE.LinearFilter
        tex.generateMipmaps = false
        v.addEventListener('loadeddata', () => { s.vready = true; show(tex) }, { once: true })
        s.video = v
        s.vtex = tex
      }
      if (s.video.paused) s.video.play().catch(() => { /* autoplay refused: the poster stays */ })
      return
    }

    if (media.kind === 'slides' && media.slides?.length) {
      if (!active) { if (d > DROP_DIST) dropSlides(); return }
      if (!s.slides.length) {
        s.slides = media.slides.map((url, i) => loadImage(asset(url), () => { if (i === s.slideIdx) show(s.slides[i]) }))
        s.slideAt = now
      }
      if (now - s.slideAt >= SLIDE_SECONDS) {
        s.slideAt = now
        const next = (s.slideIdx + 1) % s.slides.length
        const t = s.slides[next]
        if (t?.image) { s.slideIdx = next; show(t) }
      }
    }
  })

  return (
    <mesh ref={mesh} position={position}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial ref={mat} map={blank} toneMapped={false} />
    </mesh>
  )
}
