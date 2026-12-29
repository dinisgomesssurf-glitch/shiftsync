import { useEffect, useState } from 'react'

/** A QR code as plain SVG. The encoder loads only when one is shown. */
export default function QrCode({ text, label, onReady }) {
  const [qr, setQr] = useState(null)
  useEffect(() => {
    let live = true
    import('uqr').then(({ encode }) => {
      if (!live) return
      const { size, data } = encode(text, { ecc: 'M', border: 4 })
      setQr({ size, d: data.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('') })
    }).catch(() => {}) // offline: the link and the code still work
    return () => { live = false }
  }, [text])
  useEffect(() => { if (qr) onReady?.() }, [qr, onReady])
  return (
    <svg className="qr" viewBox={`0 0 ${qr?.size || 1} ${qr?.size || 1}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width="100%" height="100%" fill="#fff" />{qr && <path d={qr.d} fill="#2A1F33" />}
    </svg>
  )
}
