"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logo, navLeft, navRight, type NavItem } from "../content/site";

const portalLinks = [
  { label: "Client Login", href: "/client/login" },
  { label: "Admin", href: "/admin/login" },
];

function DesktopNav({ items, align }: { items: NavItem[]; align: "left" | "right" }) {
  return (
    <nav className={`desktop-nav desktop-nav--${align}`} aria-label={align === "left" ? "Primary" : "Secondary"}>
      <ul className="nav-list">
        {items.map((item) => (
          <li key={item.label} className={item.children ? "nav-item has-sub" : "nav-item"}>
            <div className="nav-link-group">
              <Link className="nav-link" href={item.href}>
                {item.label}
              </Link>
              {item.children ? (
                <button type="button" className="nav-plus" aria-label={`Open ${item.label} menu`}>
                  +
                </button>
              ) : null}
            </div>
            {item.children ? (
              <ul className="dropdown">
                {item.children.map((child) => (
                  <li key={child.label}>
                    <Link href={child.href}>{child.label}</Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
        {align === "right"
          ? portalLinks.map((item) => (
              <li key={item.href} className="nav-item">
                <Link className="nav-link nav-link--quiet" href={item.href}>
                  {item.label}
                </Link>
              </li>
            ))
          : null}
      </ul>
    </nav>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const onHome = pathname === "/";
  const [open, setOpen] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 48);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const mobileItems = [...navLeft, ...navRight];

  return (
    <header className={`site-header${open ? " is-open" : ""}${!onHome || stuck ? " is-stuck" : ""}`}>
      <div className="header-bar">
        <DesktopNav items={navLeft} align="left" />
        <Link href="/" className="logo" aria-label={logo.alt}>
          {logo.src ? (
            // The client logo will replace this temporary monogram.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo.src} alt="" width={3600} height={2400} />
          ) : (
            <>
              <span className="logo-mark">{logo.monogram}</span>
              <span className="logo-name">{logo.name}</span>
              <span className="logo-sub">{logo.sub}</span>
            </>
          )}
        </Link>
        <DesktopNav items={navRight} align="right" />
        <button
          type="button"
          className="burger"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
        >
          <span />
          <span />
          <span />
        </button>
      </div>

      <div id="mobile-menu" className="mobile-menu" aria-hidden={!open}>
        <ul className="mobile-list">
          {mobileItems.map((item) => (
            <li key={item.label}>
              {item.children ? (
                <>
                  <div className="mobile-parent-row">
                    <Link className="mobile-link" href={item.href} onClick={() => setOpen(false)}>
                      {item.label}
                    </Link>
                    <button
                      type="button"
                      className="mobile-plus"
                      aria-expanded={portfolioOpen}
                      aria-label={`Open ${item.label} menu`}
                      onClick={() => setPortfolioOpen((value) => !value)}
                    >
                      {portfolioOpen ? "–" : "+"}
                    </button>
                  </div>
                  {portfolioOpen ? (
                    <ul className="mobile-sub">
                      {item.children.map((child) => (
                        <li key={child.label}>
                          <Link href={child.href} onClick={() => setOpen(false)}>
                            {child.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : (
                <Link className="mobile-link" href={item.href} onClick={() => setOpen(false)}>
                  {item.label}
                </Link>
              )}
            </li>
          ))}
          {portalLinks.map((item) => (
            <li key={item.href}>
              <Link className="mobile-link mobile-link--quiet" href={item.href} onClick={() => setOpen(false)}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </header>
  );
}
