/** Deliver public Cloudinary uploads directly from its CDN at the requested size. */
export function getIssueImageUrl(src: string, width?: number): string {
  try {
    const url = new URL(src);
    if (
      url.hostname !== "res.cloudinary.com" ||
      !["http:", "https:"].includes(url.protocol) ||
      url.search ||
      !/^\/[^/]+\/image\/upload\/(?!s--)/.test(url.pathname)
    ) {
      return src;
    }

    url.protocol = "https:";
    if (width) {
      url.pathname = url.pathname.replace(
        "/image/upload/",
        `/image/upload/c_limit,w_${width}/f_auto/q_auto/`
      );
    }
    return url.toString();
  } catch {
    return src;
  }
}

export function getIssueImageRetryUrl(src: string, attempt: number): string {
  try {
    const url = new URL(src);
    // Keep signed URLs and URLs with existing query parameters intact.
    if (["http:", "https:"].includes(url.protocol) && !url.search && !url.pathname.includes("/s--")) {
      url.searchParams.set("__nivaran_retry", String(attempt));
      return url.toString();
    }
  } catch {
    // Local files and object URLs can be retried without rewriting them.
  }
  return src;
}
