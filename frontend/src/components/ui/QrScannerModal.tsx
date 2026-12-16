import { useEffect, useRef, useState } from "react"
import { Camera, QrCode, AlertCircle } from "lucide-react"
import { Modal } from "@/components/ui/Modal"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { extractTicketFromQr } from "@/lib/format"

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike
  }
}

export function QrScannerModal({
  open,
  onClose,
  onDetected,
}: {
  open: boolean
  onClose: () => void
  onDetected: (ticketOrToken: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [manualValue, setManualValue] = useState("")
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [scannerSupported, setScannerSupported] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    let rafId = 0

    const stopStream = () => {
      if (rafId) cancelAnimationFrame(rafId)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }

    const startCamera = async () => {
      setCameraError(null)
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Live camera stream is unavailable in this browser. Enter or paste the ticket code below.")
        return
      }

      const hasDetector = typeof window.BarcodeDetector === "function"
      setScannerSupported(hasDetector)

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }

        if (!hasDetector) {
          setCameraError(
            "Automatic QR decoding is not supported by this browser. Aim or type the ticket number below."
          )
          return
        }

        const detector = new window.BarcodeDetector!({ formats: ["qr_code"] })
        const tick = async () => {
          if (cancelled || !videoRef.current) return
          try {
            if (videoRef.current.readyState >= 2) {
              const codes = await detector.detect(videoRef.current)
              const raw = codes[0]?.rawValue
              if (raw) {
                const parsed = extractTicketFromQr(raw)
                if (parsed) {
                  stopStream()
                  onDetected(parsed)
                  onClose()
                  return
                }
              }
            }
          } catch {
            // continue scanning
          }
          rafId = window.requestAnimationFrame(() => void tick())
        }
        rafId = window.requestAnimationFrame(() => void tick())
      } catch {
        setCameraError(
          "Camera permission denied or unavailable. Enter or paste the ticket number below."
        )
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      stopStream()
    }
  }, [open, onClose, onDetected])

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = extractTicketFromQr(manualValue)
    if (!parsed) return
    setManualValue("")
    onDetected(parsed)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="TICKET LOOKUP"
      title="Scan ticket QR"
      subtitle="Point the rear camera at the driver's digital ticket or enter the ticket ID manually."
    >
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-xl bg-[#0F2135] aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-44 w-44 rounded-2xl border-2 border-teal-400/80 shadow-[0_0_0_9999px_rgba(15,33,53,0.45)]" />
          </div>
          {scannerSupported && !cameraError && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/70 px-3 py-1 text-[11px] font-medium text-teal-300 flex items-center gap-1.5">
              <Camera className="h-3.5 w-3.5" />
              Scanning for QR code...
            </div>
          )}
        </div>

        {cameraError && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        <form onSubmit={handleManualSubmit} className="space-y-3">
          <Input
            label="Or enter ticket number / QR link"
            placeholder="e.g. PKG-20261216-000001"
            value={manualValue}
            onChange={(e) => setManualValue(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!manualValue.trim()} icon={<QrCode className="h-4 w-4" />}>
              Lookup ticket
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  )
}
