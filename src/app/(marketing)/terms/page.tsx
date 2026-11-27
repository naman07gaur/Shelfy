import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/layout/prose-page";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <ProsePage
      kicker="Terms"
      title="Terms of use"
      lede="A plain-language summary of how Shelfy works and what we each agree to."
      notice="Draft for product development. These terms must be reviewed by a qualified lawyer before Shelfy launches publicly."
    >
      <ProseSection title="What Shelfy is">
        <p>
          Shelfy helps readers find each other and exchange physical books. We facilitate
          connections and manage platform credits. We do not buy, sell, store, ship or inspect
          books, and we are not a party to the handover between readers.
        </p>
      </ProseSection>
      <ProseSection title="Credits">
        <ul>
          <li>Credits are a platform-only unit used to request books on Shelfy.</li>
          <li>Credits have no cash value and cannot be withdrawn, refunded as money, or sold.</li>
          <li>Credits cannot be transferred directly between accounts.</li>
          <li>
            We may correct balances affected by errors, fraud or abuse. Every change is recorded.
          </li>
        </ul>
      </ProseSection>
      <ProseSection title="Exchanges">
        <ul>
          <li>Readers arrange meetups or shipping themselves, including any shipping costs.</li>
          <li>
            Credits transfer only after both readers confirm, or automatically after the
            confirmation window unless a dispute is raised.
          </li>
          <li>Disputes are reviewed by Shelfy, and our decision on credit outcomes is final.</li>
        </ul>
      </ProseSection>
      <ProseSection title="Your account">
        <ul>
          <li>You must provide accurate information and keep your password secure.</li>
          <li>You are responsible for the books you list and how you describe them.</li>
          <li>We may suspend accounts that break our community guidelines.</li>
        </ul>
      </ProseSection>
    </ProsePage>
  );
}
