import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  return {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...props,
  };
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.5" y="10" width="15" height="10" rx="2.5" />
      <path d="M8 10V7.5a4 4 0 1 1 8 0V10" />
      <path d="M12 14v2.5" />
    </svg>
  );
}

export function LogOutIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M10 8l-4 4 4 4" />
      <path d="M6 12h9" />
    </svg>
  );
}

export function BulbIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9 18h6" />
      <path d="M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3Z" />
    </svg>
  );
}

export function FuelIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14" />
      <path d="M3 20h12" />
      <path d="M6 8h6" />
      <path d="M14 9h3a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2" />
      <path d="M19 6v3" />
    </svg>
  );
}

export function HighBeamIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 12h2" />
      <path d="M5 8h2" />
      <path d="M5 16h2" />
      <path d="M9 7h5a5 5 0 0 1 0 10H9z" />
    </svg>
  );
}

export function BeamIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 8h5a4 4 0 0 1 0 8H4z" />
      <path d="M13 9h2" />
      <path d="M13 12h4" />
      <path d="M13 15h2" />
    </svg>
  );
}

export function SignalIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 20v-3" />
      <path d="M9 20v-6" />
      <path d="M14 20v-9" />
      <path d="M19 20V8" />
    </svg>
  );
}

export function DoorIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M14 12h.01" />
      <path d="M5 21h14" />
    </svg>
  );
}

export function StarterIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13 2 4 14h6l-1 8 9-12h-6z" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m5 12 4.5 4.5L19 7" />
    </svg>
  );
}

export function XIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}

export function SaveIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M8 3v5h7V3" />
      <path d="M8 21v-7h8v7" />
    </svg>
  );
}

export function ResetIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 10a8 8 0 1 1 1.5 5" />
      <path d="M4 4v6h6" />
    </svg>
  );
}

export function SendIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M21 3 10 14" />
      <path d="M21 3l-7 18-4-7-7-4z" />
    </svg>
  );
}

export function WifiIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 8.5a15 15 0 0 1 20 0" />
      <path d="M5 12a10.5 10.5 0 0 1 14 0" />
      <path d="M8.5 15.3a5.5 5.5 0 0 1 7 0" />
      <path d="M12 19h.01" />
    </svg>
  );
}

export function InstallIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 4v10" />
      <path d="m8 10 4 4 4-4" />
      <path d="M5 19h14" />
    </svg>
  );
}

export function WifiOffIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 8.5a15 15 0 0 1 5-2.7" />
      <path d="M14.5 6.2A15 15 0 0 1 22 8.5" />
      <path d="M5 12a10.5 10.5 0 0 1 3-1.6" />
      <path d="M16 10.4a10.5 10.5 0 0 1 3 1.6" />
      <path d="M8.5 15.3a5.5 5.5 0 0 1 7 0" />
      <path d="M12 19h.01" />
      <path d="m3 3 18 18" />
    </svg>
  );
}
