import { useEffect, useLayoutEffect, useRef } from "react";
import { isStudyShortcut } from "../utils/studyShortcuts";
import { hasModalLayer } from "./useModalEscape";

export function useStudyShortcut(active: boolean, handle: (event: KeyboardEvent) => void) {
  const latest = useRef(handle);
  useLayoutEffect(() => { latest.current = handle; });
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isStudyShortcut(event) && !hasModalLayer()) {
        latest.current(event);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);
}
