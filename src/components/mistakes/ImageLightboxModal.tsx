import {
  X,
} from "lucide-react";
import { useModalEscape } from "../../hooks/useModalEscape";
import { MediaImage } from "../MediaImage";
export function ImageLightboxModal({ src, onClose }: { src: string; onClose: () => void }) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-label="错题原图预览"
        className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white p-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 rounded-full bg-slate-900/70 p-1.5 text-white hover:bg-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
        <MediaImage source={src} alt="错题原图预览" className="max-h-[82vh] rounded-xl object-contain" />
      </div>
    </div>
  );
}
