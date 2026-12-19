import type { ReactNode } from "react";

export function StudyBanner({ title, subtitle, children }: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <header className="study-banner">
      <svg aria-hidden="true" className="flight" viewBox="0 0 400 130" fill="none">
        <path d="M4 91C64 36 143 118 168 69C190 25 125 40 146 73S246 89 294 48"
          stroke="white" strokeWidth="2" strokeLinecap="round" strokeDasharray="5 7" />
        <g className="plane">
          <path d="M257 31L354 9L312 68L300 48L287 58L283 42Z" fill="#fff"/>
          <path d="M283 42L354 9L295 46L287 58Z" fill="#92a9f0"/>
          <path d="M287 58L295 46L303 48Z" fill="#596bbe"/>
          <path d="M295 46L354 9L312 68Z" fill="#e3ecff"/>
        </g>
      </svg>
      <div className="relative">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-[13px] text-slate-600">{subtitle}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </header>
  );
}
