import React from 'react'
import './EventBanner.css'

/** The pattern shown when an event has no banner: card zones on a playmat, with no game or publisher name (design-direction §5.4). */
const Playmat: React.FC = () => (
  <svg className="event-banner__playmat" data-testid="playmat" viewBox="0 0 1200 240" preserveAspectRatio="xMidYMid slice" focusable="false">
    <rect width="1200" height="240" className="event-banner__mat" />
    <g fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" strokeDasharray="8 8">
      <rect x="560" y="40" width="96" height="134" rx="10" />
      <rect x="676" y="40" width="96" height="134" rx="10" />
      <rect x="792" y="40" width="96" height="134" rx="10" />
      <rect x="908" y="40" width="96" height="134" rx="10" />
    </g>
    <g fill="none" stroke="currentColor" strokeOpacity=".55" strokeWidth="2">
      <rect x="1040" y="40" width="96" height="134" rx="10" />
      <rect x="1046" y="34" width="96" height="134" rx="10" />
    </g>
    <path d="M0 206h1200" stroke="currentColor" strokeOpacity=".2" />
  </svg>
)

/**
 * The picture across the top of an event page (Sprint 3 Feature-V): the event's banner (a 3 : 1 upload, cropped to 240 px
 * high on a wide screen, shown whole on a phone), or the playmat. It is decoration: nothing is written in it, and the title
 * is set below it. Hidden from assistive technology.
 */
export const EventBanner: React.FC<{ url: string | null }> = ({ url }) => (
  <div className="event-banner" aria-hidden="true" data-testid="event-banner">
    {url ? <img className="event-banner__img" src={url} alt="" /> : <Playmat />}
  </div>
)
