import { useState } from 'react'
import { Crosshair } from 'lucide-react'
import { toast } from 'sonner'
import { findUgandaDistrict } from '../lib/districtLocation'

function locationErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === 1) return 'Location permission was denied'
    if (error.code === 2) return 'Your device could not determine its location'
    if (error.code === 3) return 'The location request timed out'
  }
  return error instanceof Error ? error.message : String(error)
}

export default function UseDeviceDistrictButton({ onDistrictChange, className = '' }: {
  onDistrictChange: (district: string) => void
  className?: string
}) {
  const [locating, setLocating] = useState(false)

  const locate = async () => {
    if (!navigator.geolocation) {
      toast.error('This device cannot share its location. Enter your district manually.')
      return
    }
    setLocating(true)
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12_000,
          maximumAge: 300_000,
        })
      })
      const district = await findUgandaDistrict(position.coords.latitude, position.coords.longitude)
      if (!district) {
        toast.info('Your location did not match the available 2020 Uganda district boundaries. Enter or correct it manually.')
        return
      }
      onDistrictChange(district)
      toast.success(`Detected ${district}. You can edit the locality if needed.`)
    } catch (error) {
      toast.error(`${locationErrorMessage(error)}. Enter your district manually instead.`)
    } finally {
      setLocating(false)
    }
  }

  return <div className={`min-w-0 ${className}`}>
    <button type="button" onClick={() => void locate()} disabled={locating}
      className="inline-flex items-center gap-1.5 rounded-xl border border-lake/15 bg-paper px-3 py-2.5 text-xs font-semibold text-lake transition hover:bg-lake/5 disabled:opacity-50">
      <Crosshair size={15} />{locating ? 'Finding district…' : 'Use device location'}
    </button>
    <p className="mt-1 text-[10px] leading-4 text-ink/50">Coordinates stay on this device; district results use 2020 boundaries and can be edited.</p>
  </div>
}
