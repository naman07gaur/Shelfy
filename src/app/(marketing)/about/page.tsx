import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/layout/prose-page";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <ProsePage
      kicker="About Shelfy"
      title="Good books deserve more than one reader."
      lede="People buy books, read them once, and leave them on a shelf for years. Meanwhile, someone nearby is looking for exactly that book. Shelfy connects them."
    >
      <ProseSection title="Why we’re building this">
        <p>
          A finished book is still a whole story. It just needs a new reader. Shelfy is a community
          where books keep moving: you give the ones you’ve read a new home, and you discover your
          next read from people around you.
        </p>
        <p>
          It’s better for your wallet, better for the planet, and it gets more stories into more
          hands.
        </p>
      </ProseSection>
      <ProseSection title="Not a marketplace">
        <p>
          There’s no haggling and no cash changes hands for books. Every book has a fair credit
          value suggested by Shelfy. You earn credits when someone gets your book, and you spend
          them on your next one. If two readers each want the other’s book, they can simply swap.
        </p>
      </ProseSection>
      <ProseSection title="What we believe">
        <ul>
          <li>
            <strong>Physical books matter.</strong> The margins, the worn spine, the bus ticket used
            as a bookmark.
          </li>
          <li>
            <strong>Reading should be accessible.</strong> Your next book shouldn’t cost a full
            cover price.
          </li>
          <li>
            <strong>Trust is built in the open.</strong> Fair values, two-sided confirmation, and
            honest reviews.
          </li>
        </ul>
      </ProseSection>
    </ProsePage>
  );
}
