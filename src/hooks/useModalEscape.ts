import { useLayoutEffect, useRef, type RefObject } from "react";

type Layer = RefObject<HTMLElement | null>;
const layers = new Map<Layer, () => void>();
const transients: Array<() => void> = [];

function topLayer(): Layer | undefined {
  let top: Layer | undefined;
  for (const layer of layers.keys()) {
    if (layer.current && top?.current &&
        (layer.current.compareDocumentPosition(top.current) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    top = layer;
  }
  return top;
}

type EscapeEvent = Pick<KeyboardEvent, "key" | "isComposing" | "keyCode" | "defaultPrevented" | "repeat">;
type TransientEscapeEvent = EscapeEvent & Pick<KeyboardEvent,
  "preventDefault" | "stopPropagation" | "stopImmediatePropagation">;

function isDismissEscape(event: EscapeEvent): boolean {
  return event.key === "Escape" && !event.isComposing && event.keyCode !== 229 && !event.defaultPrevented;
}

function handleEscape(event: KeyboardEvent) {
  if (!isDismissEscape(event)) return;
  const layer = topLayer();
  if (!layer) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) layers.get(layer)?.();
}

export function hasModalLayer(): boolean {
  return layers.size > 0 || Boolean(document.querySelector('[aria-modal="true"], dialog[open]'));
}

export function shouldDismissTransientOnEscape(event: EscapeEvent): boolean {
  return isDismissEscape(event) && !event.repeat && !hasModalLayer();
}

export function dispatchTransientEscape(event: TransientEscapeEvent): void {
  const dismiss = transients[transients.length - 1];
  if (!dismiss || !shouldDismissTransientOnEscape(event)) return;
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  dismiss();
}

export function registerTransientEscape(onDismiss: () => void): () => void {
  const entry = () => onDismiss();
  // Let local React handlers run first, then stop Escape before window shortcuts.
  if (!transients.length) document.addEventListener("keydown", dispatchTransientEscape);
  transients.push(entry);
  return () => {
    const index = transients.indexOf(entry);
    if (index < 0) return;
    transients.splice(index, 1);
    if (!transients.length) document.removeEventListener("keydown", dispatchTransientEscape);
  };
}

export function useTransientEscape(onDismiss: () => void, enabled: boolean): void {
  const latest = useRef(onDismiss);
  useLayoutEffect(() => { latest.current = onDismiss; });
  useLayoutEffect(() => {
    if (enabled) return registerTransientEscape(() => latest.current());
  }, [enabled]);
}

export function isTopModal(layer: Layer): boolean {
  return topLayer() === layer;
}

export function useCaptureEscape(onEscape: () => void, layer: Layer, enabled = true): void {
  const latest = useRef(onEscape);
  useLayoutEffect(() => { latest.current = onEscape; });
  useLayoutEffect(() => {
    if (!enabled) return;
    if (!layers.size) window.addEventListener("keydown", handleEscape, true);
    layers.set(layer, () => latest.current());
    return () => {
      layers.delete(layer);
      if (!layers.size) window.removeEventListener("keydown", handleEscape, true);
    };
  }, [enabled, layer]);
}

export function useModalEscape<T extends HTMLElement = HTMLElement>(onClose: () => void, enabled = true): RefObject<T | null> {
  const layer = useRef<T>(null);
  useCaptureEscape(onClose, layer, enabled);
  return layer;
}
