import { toPng } from 'html-to-image';
import { useCallback, useState } from 'react';
import { saveExportPng } from '../api/client';

async function waitForImagesLoaded(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        });
      }
      if (typeof img.decode === 'function') {
        await img.decode().catch(() => undefined);
      }
    }),
  );
}

function formatFilenameTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

async function renderBoardPngDataUrl(element: HTMLElement): Promise<string> {
  await waitForImagesLoaded(element);
  return toPng(element, {
    pixelRatio: 2,
    backgroundColor: '#18181b',
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
        return false;
      }
      return true;
    },
  });
}

export function useExportPng() {
  const [isExporting, setIsExporting] = useState(false);

  const downloadPng = useCallback(
    async (element: HTMLElement, packId: string, tierId: string) => {
      setIsExporting(true);
      try {
        const dataUrl = await renderBoardPngDataUrl(element);
        const timestamp = formatFilenameTimestamp(new Date());
        const filename = `${packId}_${tierId}_${timestamp}.png`;

        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        return filename;
      } finally {
        setIsExporting(false);
      }
    },
    [],
  );

  const savePngToExports = useCallback(
    async (element: HTMLElement, packId: string, tierId: string) => {
      setIsExporting(true);
      try {
        const dataUrl = await renderBoardPngDataUrl(element);
        return await saveExportPng(packId, dataUrl, tierId);
      } finally {
        setIsExporting(false);
      }
    },
    [],
  );

  return {
    isExporting,
    downloadPng,
    savePngToExports,
  };
}
