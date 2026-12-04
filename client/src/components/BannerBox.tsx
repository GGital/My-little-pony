import React from 'react'

export interface BannerBoxProps {
  /** The saved event, or null while the event is still being created. */
  eventId: number | null
  bannerUrl: string | null
  /** After a banner is stored (its URL) or removed (null). */
  onUploaded: (url: string | null) => void
  /** Without an event id: the chosen picture, to upload after the first save (null when it is removed). */
  onPick?: (file: Blob | null) => void
}

/** Stub for the red run (S3-06): the real banner box arrives in the green commit. */
export const BannerBox: React.FC<BannerBoxProps> = () => null
