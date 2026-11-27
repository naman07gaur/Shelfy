import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/layout/prose-page";

export const metadata: Metadata = { title: "Community guidelines" };

export default function GuidelinesPage() {
  return (
    <ProsePage
      kicker="Community guidelines"
      title="Be the reader you’d want to swap with."
      lede="Shelfy works because readers trust each other. These guidelines keep it that way."
    >
      <ProseSection title="List honestly">
        <ul>
          <li>Photograph the actual copy you’re giving, not a stock cover.</li>
          <li>
            Choose the condition that truly matches the book. Mention highlights, notes or damage.
          </li>
          <li>Enter the real original price printed on the book.</li>
          <li>Only list books you own and are ready to hand over.</li>
        </ul>
      </ProseSection>
      <ProseSection title="Meet safely">
        <ul>
          <li>Meet in busy public places: cafés, libraries, college campuses, metro stations.</li>
          <li>Never share your home address. Shelfy will never ask you to.</li>
          <li>Tell a friend where you’re going, and trust your instincts.</li>
        </ul>
      </ProseSection>
      <ProseSection title="Keep your word">
        <ul>
          <li>Reply to requests promptly, and decline kindly if plans change.</li>
          <li>Show up when you’ve agreed to. If you can’t, cancel in the app with a reason.</li>
          <li>Confirm the handover as soon as it happens, so credits move fairly.</li>
        </ul>
      </ProseSection>
      <ProseSection title="Not allowed">
        <ul>
          <li>Counterfeit, pirated or photocopied books.</li>
          <li>Asking for cash or payments outside Shelfy for books.</li>
          <li>Fake listings, fake accounts, or exchanges arranged to farm credits.</li>
          <li>Harassment, hate, or unwanted contact.</li>
        </ul>
        <p>
          You can report a listing, a reader or a message at any time. Our team reviews every
          report, and we may remove listings or suspend accounts that break these guidelines.
        </p>
      </ProseSection>
    </ProsePage>
  );
}
