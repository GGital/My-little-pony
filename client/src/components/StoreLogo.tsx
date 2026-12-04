import React from 'react'
import './StoreLogo.css'

/** "QC" for "Quantum Cards", "DD" for "Dragon's Den", "MI" for "Mint": the first letters of the first two words, or the first two. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length >= 2 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '').slice(0, 2)
  return letters.toUpperCase()
}

/**
 * The store's logo, or its initials when it has none (design-direction §5.4): 80 px on the event page, 64 px on phones, 32 px
 * in lists, 96 px in the profile. Decorative: the store's name is always written next to it. `overlap` is the event page's
 * logo: a white ring and a shadow, so it can sit over the banner's corner.
 */
export const StoreLogo: React.FC<{ name: string; url: string | null; size?: 'sm' | 'md' | 'lg' | 'xl'; overlap?: boolean }> = ({ name, url, size = 'lg', overlap = false }) => (
  <span className={`store-logo store-logo--${size}${overlap ? ' store-logo--ring store-logo--responsive' : ''}`} aria-hidden="true">
    {url ? <img src={url} alt="" /> : initials(name)}
  </span>
)
