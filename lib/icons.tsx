import type { JSX } from "react";

const PATHS: Record<string, JSX.Element> = {
  moon: <path d="M20.5 14.8A8.6 8.6 0 0 1 9.2 3.5 8.6 8.6 0 1 0 20.5 14.8Z" />,
  drop: <path d="M12 3.4c3.6 4 5.5 6.7 5.5 9.3a5.5 5.5 0 0 1-11 0c0-2.6 1.9-5.3 5.5-9.3Z" />,
  book: <path d="M12 6.4C9.6 5 6.9 4.7 4 5.4v12.9c2.9-.7 5.6-.4 8 1 2.4-1.4 5.1-1.7 8-1V5.4c-2.9-.7-5.6-.4-8 1Zm0 0v12.9" />,
  wave: (
    <>
      <circle cx="16.5" cy="6.5" r="1.6" />
      <path d="M3 14.6c1.9 0 1.9-1.6 3.8-1.6s1.9 1.6 3.8 1.6 1.9-1.6 3.8-1.6 1.9 1.6 3.8 1.6M3 19c1.9 0 1.9-1.6 3.8-1.6s1.9 1.6 3.8 1.6 1.9-1.6 3.8-1.6S17.1 19 19 19M6 12l4-3.2 3.4 2.2" />
    </>
  ),
  bolt: <path d="M13.4 2.8 5.6 13.4h5.6l-1.4 7.8 8.6-11.2h-5.8Z" />,
  leaf: (
    <>
      <path d="M20 4c0 8.5-5.2 13.2-12.3 13.2 0 0-1.3-8.3 5.1-11.2C15.9 4.6 20 4 20 4Z" />
      <path d="M11 14.2 5 20" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.6v2.2M12 19.2v2.2M21.4 12h-2.2M4.8 12H2.6M18.6 5.4 17 7M7 17l-1.6 1.6M18.6 18.6 17 17M7 7 5.4 5.4" />
    </>
  ),
  heart: <path d="M12 20.2s-7.2-4.4-7.2-9.4a4.1 4.1 0 0 1 7.2-2.7 4.1 4.1 0 0 1 7.2 2.7c0 5-7.2 9.4-7.2 9.4Z" />,
  pen: (
    <>
      <path d="M4.5 19.5 5.6 15 16.2 4.4l3.4 3.4L9 18.4Z" />
      <path d="M14.4 6.2 17.8 9.6" />
    </>
  ),
  cup: (
    <>
      <path d="M4.6 7h11.2v5.2a5.6 5.6 0 0 1-5.6 5.6h0a5.6 5.6 0 0 1-5.6-5.6Z" />
      <path d="M15.8 8.4h1.8a2.6 2.6 0 0 1 0 5.2h-1.8M4 21h12" />
    </>
  ),
  note: (
    <>
      <path d="M9.4 17.6V5.2l9-2v12.4" />
      <circle cx="6.9" cy="17.6" r="2.5" />
      <circle cx="15.9" cy="15.6" r="2.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.2V12l3.2 2" />
    </>
  ),
};

export const ICON_KEYS = Object.keys(PATHS);

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name] ?? PATHS.sun}
    </svg>
  );
}
