/**
 * iPhone: opens the share sheet (Save to Files, AirDrop, Mail); elsewhere downloads the file.
 * False = the person closed the share sheet, so nothing was saved.
 */
export async function shareBlob(blob: Blob, name: string): Promise<boolean> {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

export const shareOrDownload = (data: unknown, name: string): Promise<boolean> =>
  shareBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), name);
