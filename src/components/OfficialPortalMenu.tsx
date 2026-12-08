import { ExternalLink } from "lucide-react";
import { openExternalUrl } from "../db/storage";
import { OFFICIAL_PORTALS } from "../utils/officialPortals";

export function OfficialPortalMenu() {
  return (
    <details className="relative">
      <summary className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">官方直达</summary>
      <div className="absolute right-0 z-20 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
        {OFFICIAL_PORTALS.map(({ id, title, subtitle, url }) => (
          <button key={id} type="button" onClick={(event) => {
            event.currentTarget.closest("details")?.removeAttribute("open");
            void openExternalUrl(url);
          }} title={subtitle}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50">
            {title}<ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </button>
        ))}
      </div>
    </details>
  );
}
