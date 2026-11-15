// Browser-side upload helper — delegates to the server-side /api/public/upload
// endpoint. No R2 credentials are exposed to the browser.

export type BrowserUploadResult = {
  key: string;
  bucket: string;
  publicUrl: string;
};

function sanitizeName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

export function makeBrowserKey(prefix: string, filename: string): string {
  const p = prefix.replace(/^\/+|\/+$/g, "");
  return `${p}/${crypto.randomUUID()}-${sanitizeName(filename)}`;
}

/** Upload a File/Blob to R2 via the server endpoint (no credentials in browser). */
export async function uploadToR2Browser(params: {
  file: File | Blob;
  key?: string;
  contentType?: string;
}): Promise<BrowserUploadResult> {
  const file = params.file instanceof File ? params.file : new File([params.file], "blob");
  const fd = new FormData();
  fd.append("file", file);
  fd.append("purpose", "other");

  const res = await fetch("/api/public/upload", {
    method: "POST",
    body: fd,
  });
  const json = await res.json() as { ok?: boolean; key?: string; bucket?: string; url?: string; publicUrl?: string; error?: string };
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `فشل رفع R2 (${res.status})`);
  }
  return {
    key: json.key!,
    bucket: json.bucket!,
    publicUrl: json.publicUrl || json.url || "",
  };
}
