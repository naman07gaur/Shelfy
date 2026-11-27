"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { removeAvatarAction } from "@/server/actions/profile";
import { AVATAR_RULES } from "@/config/security";

const MAX_MB = AVATAR_RULES.maxBytes / 1024 / 1024;

export function AvatarUploader({
  name,
  handle,
  initialUrl,
}: {
  name: string;
  handle: string;
  initialUrl: string | null;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, startRemove] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function upload(file: File) {
    setError(null);
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`Use an image under ${MAX_MB} MB.`);
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.set("avatar", file);
      const res = await fetch("/api/uploads/avatar", { method: "POST", body });
      const json = (await res.json()) as
        { ok: true; data: { url: string } } | { ok: false; error: { message: string } };
      if (json.ok) {
        setUrl(json.data.url);
        toast.success("Photo updated");
        router.refresh();
      } else setError(json.error.message);
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      <Avatar name={name} seed={handle} src={url} size={80} />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="quiet"
            size="sm"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy ? "Uploading…" : url ? "Change photo" : "Add a photo"}
          </Button>
          {url && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || removing}
              onClick={() =>
                startRemove(async () => {
                  const r = await removeAvatarAction();
                  if (r.ok) {
                    setUrl(null);
                    toast.success("Photo removed");
                    router.refresh();
                  }
                })
              }
            >
              Remove
            </Button>
          )}
        </div>
        <p className="text-[0.8125rem] text-ink-2">
          JPEG, PNG or WebP, up to {MAX_MB} MB. We strip location data from photos.
        </p>
        {error && (
          <p role="alert" className="text-[0.8125rem] text-brick">
            {error}
          </p>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
    </div>
  );
}
