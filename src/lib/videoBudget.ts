/**
 * Arbitration for exhibit videos: at most MAX_PLAYING play at once. Every frame that wants to play
 * re-bids with its distance a few times a second; the nearest bidders win, and the one that is already
 * playing gets a small head start so two equally distant frames do not trade places every tick.
 */
export const MAX_PLAYING = 2
const BID_TTL = 0.9 // seconds; a bid that is not renewed (frame left view, unmounted) lapses
const INCUMBENT_BONUS = 2 // metres

const bids = new Map<string, { d: number; t: number }>()
const playing = new Set<string>()

export function bid(id: string, distance: number, now: number): void {
  bids.set(id, { d: distance, t: now })
}

export function withdraw(id: string): void {
  bids.delete(id)
  playing.delete(id)
}

/** True when `id` is among the MAX_PLAYING best fresh bidders. Call after `bid`. */
export function mayPlay(id: string, now: number): boolean {
  const ranked: [string, number][] = []
  for (const [k, b] of bids) {
    if (now - b.t > BID_TTL) { bids.delete(k); playing.delete(k); continue }
    ranked.push([k, b.d - (playing.has(k) ? INCUMBENT_BONUS : 0)])
  }
  ranked.sort((a, b) => a[1] - b[1])
  const win = ranked.slice(0, MAX_PLAYING).some(([k]) => k === id)
  if (win) playing.add(id)
  else playing.delete(id)
  return win
}
