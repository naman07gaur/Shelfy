import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/layout/prose-page";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <ProsePage
      kicker="Privacy"
      title="Your privacy, in plain words"
      lede="We collect as little as we can, and we never show your exact location."
      notice="Draft for product development. This policy must be reviewed by a qualified lawyer before Shelfy launches publicly."
    >
      <ProseSection title="What we collect">
        <ul>
          <li>
            <strong>Account:</strong> your name, email, password (stored only as a secure hash), and
            optional profile photo.
          </li>
          <li>
            <strong>Location:</strong> the city and neighbourhood you choose from a list. We don’t
            use GPS and never ask for your address.
          </li>
          <li>
            <strong>Activity:</strong> your listings, wishlist, exchanges, messages, reviews and
            credit history.
          </li>
        </ul>
      </ProseSection>
      <ProseSection title="What other readers can see">
        <ul>
          <li>
            Your first name, profile photo, bio, neighbourhood and city, favourite genres, listings,
            ratings and reviews.
          </li>
          <li>
            Distances are rounded (for example “~4 km”) and measured between neighbourhoods, never
            between people.
          </li>
          <li>Your email address is never shown to other readers.</li>
          <li>
            Messages and meetup plans are visible only to the two readers in an exchange (and to our
            team when reviewing a report or dispute).
          </li>
        </ul>
      </ProseSection>
      <ProseSection title="Photos">
        <p>
          When you upload a photo we re-process it and remove hidden metadata, including any GPS
          location your phone may have embedded.
        </p>
      </ProseSection>
      <ProseSection title="Your choices">
        <p>
          You can edit your profile at any time. Account deletion and data export will be available
          before public launch.
        </p>
      </ProseSection>
    </ProsePage>
  );
}
