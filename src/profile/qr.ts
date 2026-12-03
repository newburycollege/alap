import { qrcodegen } from '../vendor/qrcodegen.ts'
import { decodeResultsLink } from './evidence-codec.ts'

export const quietZone = 4
export const maximumQrVersion = 6

export interface QrGraphic {
  size: number
  version: number
  path: string
}

export function createQrGraphic(link: URL): QrGraphic {
  if (!['https:', 'http:'].includes(link.protocol) || link.search || link.username ||
      link.password || !decodeResultsLink(link.hash)) {
    throw new RangeError('Expected an ALAP profile link')
  }
  const { QrCode, QrSegment } = qrcodegen
  const segments = QrSegment.makeSegments(link.href)
  const code = QrCode.encodeSegments(segments, QrCode.Ecc.MEDIUM, 1, maximumQrVersion, -1, false)
  const path: string[] = []
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size;) {
      if (!code.getModule(x, y)) {
        x++
        continue
      }
      const start = x
      do { x++ } while (x < code.size && code.getModule(x, y))
      path.push(`M${start + quietZone} ${y + quietZone}h${x - start}v1H${start + quietZone}z`)
    }
  }
  return { size: code.size + 2 * quietZone, version: code.version, path: path.join('') }
}

export function renderQrSvg(graphic: QrGraphic): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', `0 0 ${graphic.size} ${graphic.size}`)
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', 'QR code for this profile link')
  svg.setAttribute('shape-rendering', 'crispEdges')

  const background = document.createElementNS(ns, 'rect')
  background.setAttribute('width', String(graphic.size))
  background.setAttribute('height', String(graphic.size))
  background.setAttribute('fill', '#fff')
  const modules = document.createElementNS(ns, 'path')
  modules.setAttribute('fill', '#161616')
  modules.setAttribute('d', graphic.path)
  svg.append(background, modules)
  return svg
}
