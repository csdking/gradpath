import { useEffect, useState } from "react";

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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const trimmed = logoUrl?.trim() ?? "";

  if (trimmed && !failed) {
    return (
      <div
        className={`logo-surface flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-xs ring-1 ring-slate-200/90 ${SIZE_CLASSES[size]} ${PADDING_CLASSES[size]}`}
      >
        <img
          src={trimmed}
          alt={`${name}校徽`}
          onError={() => setFailed(true)}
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
      {shortName.slice(0, 2)}
    </div>
  );
}
