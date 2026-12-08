import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { createDesktopPomodoro, MiniPomodoroAction, MiniPomodoroSnapshot } from "../utils/desktopWidgets";
import { errorMessage } from "../utils/errorMessage";

interface WidgetSession {
  widget?: ReturnType<typeof createDesktopPomodoro>;
  opened: Promise<void>;
  pending?: MiniPomodoroSnapshot;
  sending: boolean;
}

export function useDesktopPomodoro(
  enabled: boolean, snapshot: MiniPomodoroSnapshot,
  onAction: (action: MiniPomodoroAction) => void, onNotify: (message: string) => void,
) {
  const [isOpen, setIsOpen] = useState(false);
  const current = useRef<WidgetSession | null>(null);
  const closing = useRef<Promise<void> | null>(null);
  const latest = useRef({ enabled, snapshot, onAction, onNotify });
  useLayoutEffect(() => { latest.current = { enabled, snapshot, onAction, onNotify }; });

  const close = useCallback((notify = true): Promise<void> => {
    const session = current.current;
    if (!session) return closing.current ?? Promise.resolve();
    current.current = null;
    if (notify) setIsOpen(false);
    const operation = session.opened.then(() => session.widget?.close(), () => {}).catch((err) => {
      if (notify) latest.current.onNotify(errorMessage("无法关闭悬浮番茄钟", err));
    }).finally(() => session.widget?.detach());
    closing.current = operation;
    void operation.then(() => { if (closing.current === operation) closing.current = null; });
    return operation;
  }, []);

  const send = useCallback(async (session: WidgetSession) => {
    if (session.sending) return;
    session.sending = true;
    try {
      await session.opened;
      while (session.pending && current.current === session) {
        const snapshot = session.pending;
        session.pending = undefined;
        if (!await session.widget?.update(snapshot) && current.current === session) await close();
      }
    } catch (err) {
      if (current.current === session) {
        latest.current.onNotify(errorMessage("悬浮番茄钟同步失败", err));
        await close();
      }
    } finally {
      session.sending = false;
    }
  }, [close]);

  const toggle = useCallback(() => {
    if (current.current) {
      void close();
      return;
    }
    if (!latest.current.enabled || closing.current) return;
    const opened = import("../utils/desktopWidgets").then(({ createDesktopPomodoro }) => {
      if (current.current !== session || !latest.current.enabled) return;
      const widget = createDesktopPomodoro((action) => {
        if (current.current !== session || !latest.current.enabled) return;
        if (action === "close") {
          current.current = null;
          widget.detach();
          setIsOpen(false);
        } else {
          latest.current.onAction(action);
        }
      });
      session.widget = widget;
      return widget.open(latest.current.snapshot);
    });
    const session: WidgetSession = { opened, sending: false };
    current.current = session;
    setIsOpen(true);
    void session.opened.catch((err) => {
      if (current.current === session) {
        latest.current.onNotify(errorMessage("无法打开悬浮番茄钟", err));
        void close();
      }
    });
  }, [close]);

  useEffect(() => {
    if (!enabled) {
      void close();
      return;
    }
    const session = current.current;
    if (!session) return;
    session.pending = snapshot;
    void send(session);
  }, [close, enabled, send, snapshot]);
  useEffect(() => () => { void close(false); }, [close]);

  return { isOpen, toggle, close };
}
