/**
 * Capture pixels per CSS pixel.
 *
 * macOS scaled display modes can report a `devicePixelRatio` that differs from
 * the captured frame, so the ratio is measured from the frame itself there.
 * Elsewhere the reported ratio is exact and measuring would only add rounding.
 */

import { isMacPlatform } from './platform';

export function captureScale(
  image: Pick<HTMLImageElement, 'naturalWidth'> | null,
  viewportWidth: number = window.innerWidth,
  devicePixelRatio: number = window.devicePixelRatio || 1,
  isMac: boolean = isMacPlatform(),
): number {
  if (!isMac || !image || image.naturalWidth <= 0 || viewportWidth <= 0) return devicePixelRatio;
  return image.naturalWidth / viewportWidth;
}
