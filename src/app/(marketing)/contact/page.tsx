import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/layout/prose-page";
import { env } from "@/config/env";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage() {
  const email = env.CONTACT_EMAIL || null;
  return (
    <ProsePage
      kicker="Contact"
      title="Talk to the Shelfy team"
      lede="Questions, feedback, or a problem with an exchange? We’d love to hear from you."
    >
      <ProseSection title="Email">
        {email ? (
          <p>
            Write to{" "}
            <a href={`mailto:${email}`} className="text-sage underline underline-offset-4">
              {email}
            </a>
            . We usually reply within two working days.
          </p>
        ) : (
          <p>Our support inbox opens with our public launch. Its address will be listed here.</p>
        )}
      </ProseSection>
      <ProseSection title="Problems with an exchange">
        <p>
          The fastest way to get help with a specific exchange is to report it from the exchange
          page. That gives our team the full context, and your credits stay safely on hold while we
          look into it.
        </p>
      </ProseSection>
    </ProsePage>
  );
}
