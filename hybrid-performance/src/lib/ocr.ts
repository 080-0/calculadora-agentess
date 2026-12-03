// Leitura de texto em imagens (OCR) com Tesseract.js, executado no próprio aparelho.
// Na primeira utilização, o motor e o idioma (~10 MB) são baixados da CDN oficial e depois ficam em cache.
// Requer conexão na primeira vez. Nenhuma imagem é enviada a servidores.
export async function ocrImage(file: File | Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['por', 'eng'], 1, {
    logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') onProgress?.(m.progress); },
  });
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
