import { Component, Suspense, useRef, type ReactNode } from "react";
import { useCaptureEscape } from "../hooks/useModalEscape";

interface ErrorBoundaryProps {
  children: ReactNode;
  onReturnToOverview: () => void;
  fallback?: ReactNode;
  onError?: () => void;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    console.error("视图渲染异常");
    this.props.onError?.();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback) return this.props.fallback;
    return (
      <section role="alert" className="mx-auto mt-12 max-w-lg rounded-2xl border border-rose-200 p-6">
        <h2 className="font-bold text-rose-700">当前视图无法显示</h2>
        <p className="mt-2 text-sm text-slate-600">加载该功能时发生错误。您可以重试，或返回院校总览。</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white"
            onClick={() => this.setState({ failed: false })}
          >
            重新加载当前视图
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium"
            onClick={() => {
              this.setState({ failed: false });
              this.props.onReturnToOverview();
            }}
          >
            返回总览
          </button>
        </div>
      </section>
    );
  }
}

export function LazyOverlay({ title, onClose, onErrorClose, children, captureEscape }: {
  title: string;
  onClose: () => void;
  onErrorClose?: () => void;
  children: ReactNode;
  captureEscape?: boolean;
}) {
  const renderStatus = (failed: boolean) => (
    <OverlayStatus title={title} failed={failed} captureEscape={captureEscape} onClose={() => {
      if (failed) onErrorClose?.();
      onClose();
    }} />
  );
  return (
    <ErrorBoundary onReturnToOverview={onClose} fallback={renderStatus(true)}>
      <Suspense fallback={renderStatus(false)}>{children}</Suspense>
    </ErrorBoundary>
  );
}

function OverlayStatus({ title, failed, captureEscape, onClose }: {
  title: string;
  failed: boolean;
  captureEscape?: boolean;
  onClose: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  useCaptureEscape(onClose, layer, captureEscape === true);
  return (
    <div ref={layer} data-capture-escape={captureEscape || undefined}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div role={failed ? "alert" : "status"} className="flex items-center gap-4 rounded-xl bg-white p-4 text-sm shadow-xl">
        <span>{failed ? `${title}加载失败，请刷新后重试。` : `正在加载${title}…`}</span>
        <button
          type="button"
          className="rounded-lg border border-slate-200 px-3 py-1.5"
          onClick={onClose}
        >
          {failed ? "关闭" : "取消"}
        </button>
      </div>
    </div>
  );
}
