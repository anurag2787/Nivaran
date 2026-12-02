"use client";

import Image, { type ImageLoaderProps } from "next/image";
import { useEffect, useState } from "react";
import { getIssueImageRetryUrl, getIssueImageUrl } from "@/services/imageUrls";

interface IssueImageProps {
  src?: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}

const cloudinaryLoader = ({ src, width }: ImageLoaderProps) => getIssueImageUrl(src, width);
const MAX_RETRIES = 2;
const DEFAULT_ISSUE_IMAGE = "/default.png";

export function IssueImage(props: IssueImageProps) {
  const src = props.src?.trim() || DEFAULT_ISSUE_IMAGE;
  // Changing the photo must also reset any previous load failure or pending retry.
  return (
    <IssueImageRequest
      key={src}
      {...props}
      src={src}
      alt={src === DEFAULT_ISSUE_IMAGE ? "Default civic issue illustration" : props.alt}
    />
  );
}

function IssueImageRequest({
  src,
  alt,
  className = "object-cover",
  sizes = "(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw",
  priority = false,
}: IssueImageProps) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "loaded" | "retrying" | "failed">("loading");

  useEffect(() => {
    if (status !== "retrying") return;
    const timeout = window.setTimeout(() => {
      setAttempt((previous) => previous + 1);
      setStatus("loading");
    }, 600 * (attempt + 1));
    return () => window.clearTimeout(timeout);
  }, [attempt, status]);

  const originalSrc = src ? getIssueImageUrl(src) : "";
  const optimize = attempt === 0 && !!src && getIssueImageUrl(src, 800) !== originalSrc;
  const imageSrc = attempt > 0 ? getIssueImageRetryUrl(originalSrc, attempt) : originalSrc;

  return (
    <div className="relative w-full h-full bg-slate-100 dark:bg-slate-800" aria-busy={!!src && status !== "loaded" && status !== "failed"}>
      {src && status !== "loaded" && status !== "failed" && (
        <div className="absolute inset-0 flex items-center justify-center animate-pulse text-xs text-slate-500 dark:text-slate-400" role="status">
          Loading photo…
        </div>
      )}
      {src && (
        <Image
          key={attempt}
          src={imageSrc}
          alt={alt}
          fill
          sizes={sizes}
          loader={optimize ? cloudinaryLoader : undefined}
          unoptimized={!optimize && src !== DEFAULT_ISSUE_IMAGE}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className={`${className} ${status === "retrying" || status === "failed" ? "opacity-0" : ""}`}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus(attempt < MAX_RETRIES ? "retrying" : "failed")}
        />
      )}
      {(!src || status === "failed") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400" role="status">
          <span>{src ? "Photo could not be loaded" : "No photo provided"}</span>
          {src && (
            <button
              type="button"
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              onClick={(event) => {
                event.stopPropagation();
                setAttempt(0);
                setStatus("loading");
              }}
            >
              Retry photo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
