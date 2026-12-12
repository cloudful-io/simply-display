const CLIP = '/demo/simply-display.webm'
// A frame from 4.2 seconds in: the tablet showing a photo with the clock and the first caption.
const POSTER = '/demo/simply-display-poster.jpg'

/**
 * The homepage's short demo clip. It waits for the visitor to press play, showing the poster until then,
 * and downloads nothing before that. Browsers that can't play WebM keep showing the poster.
 */
export default function DemoClip() {
  return (
    <video
      className="home-video home-clip"
      poster={POSTER}
      controls
      playsInline
      preload="none"
      aria-label="A 27-second tour of Simply Display: the photo slideshow, the calendar and weather, choosing calendars, and pairing a tablet"
    >
      <source src={CLIP} type="video/webm" />
    </video>
  )
}
