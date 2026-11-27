import type { Route } from "next";

export const SITE = {
  name: "Shelfy",
  tagline: "A book shouldn't end on your shelf. It should find its next reader.",
  description:
    "Give your old reads a new home. Discover books from readers around you, exchange stories, and keep your next chapter going.",
} as const;

/** Primary navigation. */
export const MARKETING_NAV: { href: Route; label: string }[] = [
  { href: "/discover", label: "Explore" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/about", label: "About" },
];

export const FOOTER_NAV: { href: Route; label: string }[] = [
  { href: "/about", label: "About" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/discover", label: "Explore books" },
  { href: "/guidelines", label: "Community guidelines" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/contact", label: "Contact" },
];
