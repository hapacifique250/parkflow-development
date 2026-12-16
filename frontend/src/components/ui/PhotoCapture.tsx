import { useRef, useState } from "react"
import { Camera, ImagePlus, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react"
import { prepareVehiclePhoto, type PreparedPhoto } from "@/lib/image"
import { cn } from "@/lib/utils"

export function PhotoCapture({
  label = "Vehicle photo",
  required = true,
  value,
  onChange,
  disabled = false,
  helperText = "Capture with camera or choose an existing JPEG, PNG, or WebP photo (max 5 MB).",
}: {
  label?: string
  required?: boolean
  value: PreparedPhoto | null
  onChange: (photo: PreparedPhoto | null) => void
  disabled?: boolean
  helperText?: string
}) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setProcessing(true)
    try {
      const prepared = await prepareVehiclePhoto(file)
      if (value?.previewUrl) URL.revokeObjectURL(value.previewUrl)
      onChange(prepared)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process image.")
    } finally {
      setProcessing(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-700">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </span>
        {value && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Ready ({Math.round(value.finalBytes / 1024)} KB)
          </span>
        )}
      </div>

      {/* Camera capture input */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        disabled={disabled || processing}
        onChange={(e) => {
          void handleFileChange(e.target.files?.[0])
          e.target.value = ""
        }}
      />

      {/* Fallback gallery/file input without capture attribute */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        disabled={disabled || processing}
        onChange={(e) => {
          void handleFileChange(e.target.files?.[0])
          e.target.value = ""
        }}
      />

      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
          <img
            src={value.previewUrl}
            alt="Vehicle evidence preview"
            className="h-16 w-20 rounded-lg border border-teal-200 object-cover bg-white shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{value.file.name}</p>
            <p className="mt-0.5 text-xs text-slate-600">
              {value.width}×{value.height}px · {Math.round(value.finalBytes / 1024)} KB
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={disabled || processing}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Retake
              </button>
              <button
                type="button"
                disabled={disabled || processing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <ImagePlus className="h-3 w-3" />
                Choose file
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-4 text-center transition-colors",
            error && "border-red-300 bg-red-50/40"
          )}
        >
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              disabled={disabled || processing}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0D9488] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0F766E] disabled:opacity-50 sm:w-auto cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              {processing ? "Preparing photo..." : "Capture vehicle photo"}
            </button>
            <button
              type="button"
              disabled={disabled || processing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto cursor-pointer"
            >
              <ImagePlus className="h-4 w-4" />
              Select image
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">{helperText}</p>
        </div>
      )}

      {error && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-red-600">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  )
}
