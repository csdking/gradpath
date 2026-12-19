import { useEffect, useMemo, useState } from "react";
import { resolveUniversityLogoCandidates } from "../db/universityLogos";

interface UniversityLogoProps {
  name: string;
  shortName: string;
  logoUrl?: string;
  badgeColor: string;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "h-9 w-9 rounded-lg text-xs",
  md: "h-12 w-12 rounded-xl text-sm",
  lg: "h-16 w-16 rounded-2xl text-xl",
};

const PADDING_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "p-1",
  md: "p-1.5",
  lg: "p-2",
};

export function UniversityLogo({
  name,
  shortName,
  logoUrl,
  badgeColor,
  size = "md",
}: UniversityLogoProps) {
  const candidates = useMemo(
    () => resolveUniversityLogoCandidates(name, logoUrl),
    [name, logoUrl],
  );
  const [loadedSrc, setLoadedSrc] = useState("");
  const [attemptIndex, setAttemptIndex] = useState(0);

  useEffect(() => {
    setAttemptIndex(0);
  }, [name, logoUrl]);

  const currentSrc = candidates[attemptIndex] ?? "";

  if (currentSrc) {
    return (
      <div
        className={`logo-surface relative flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-xs ring-1 ring-slate-200/90 ${SIZE_CLASSES[size]} ${PADDING_CLASSES[size]}`}
      >
        {loadedSrc !== currentSrc && (
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center font-bold text-white"
            style={{ backgroundColor: badgeColor }}>
            {(shortName || name).slice(0, 2)}
          </span>
        )}
        <img
          onLoad={() => setLoadedSrc(currentSrc)}
          src={currentSrc}
          alt={`${name}校徽`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setAttemptIndex((prev) => prev + 1)}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center font-bold text-white shadow-xs ${SIZE_CLASSES[size]}`}
      style={{ backgroundColor: badgeColor }}
    >
      {(shortName || name).slice(0, 2)}
    </div>
  );
}
