// Output sizes. `safe` keeps text away from edges that the apps crop or cover.

export const FORMATS = Object.freeze({
  portrait: { id: 'portrait', label: 'Instagram post 4:5', width: 1080, height: 1350, safe: { top: 88, right: 88, bottom: 88, left: 88 } },
  grid: { id: 'grid', label: 'Instagram post 3:4', width: 1080, height: 1440, safe: { top: 92, right: 88, bottom: 92, left: 88 } },
  // The profile grid shows 3:4 thumbnails, so a square loses about 135px on each side there.
  square: { id: 'square', label: 'Instagram / Facebook square 1:1', width: 1080, height: 1080, safe: { top: 80, right: 80, bottom: 80, left: 80 } },
  // Top and bottom are covered by the app interface in Stories and Reels.
  story: { id: 'story', label: 'Story 9:16', width: 1080, height: 1920, safe: { top: 250, right: 88, bottom: 340, left: 88 } },
  facebook: { id: 'facebook', label: 'Facebook link image 1.91:1', width: 1200, height: 630, safe: { top: 60, right: 68, bottom: 60, left: 68 } },
});

export const FORMAT_IDS = Object.freeze(Object.keys(FORMATS));

export const isWide = (format) => format.width / format.height > 1.3;

/** Safe area as a rectangle. */
export function safeBox(format) {
  const { top, right, bottom, left } = format.safe;
  return { x: left, y: top, w: format.width - left - right, h: format.height - top - bottom };
}
