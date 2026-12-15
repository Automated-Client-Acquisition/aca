import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Globe } from "lucide-react";
import { Link } from "react-router-dom";
import "@/styles/acquisition-brand.css";

export function AcquisitionHeader({ children, mobileNav }: { children: ReactNode; mobileNav?: ReactNode }) {
  return (
    <header className="acq-header">
      <div className="acq-wrap acq-header__inner">
        <Link to="/" className="acq-logo" aria-label="ACA home">
          <img src="/logo.svg" alt="ACA" width="112" height="42" />
        </Link>
        {children}
      </div>
      {mobileNav}
    </header>
  );
}

export function AcquisitionWebsiteInput(props: ComponentPropsWithoutRef<"input">) {
  return (
    <div className="acq-website">
      <Globe size={18} aria-hidden="true" />
      <input type="text" inputMode="url" autoComplete="url" placeholder="yourcompany.com" {...props} />
    </div>
  );
}
