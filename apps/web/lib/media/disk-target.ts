"use client";

/**
 * Onde o arquivo final é gravado enquanto é gerado.
 *
 * Antes, o vídeo inteiro era montado na memória (BufferTarget): um vídeo de 1,8 GB pedia ~2 GB de RAM e o
 * celular fechava a página no fim da exportação. Agora, para arquivos grandes, a saída vai direto para o
 * armazenamento privado do navegador (OPFS) em pedaços de 8 MB, e o resultado é um arquivo em disco
 * (não ocupa memória). Navegadores sem OPFS gravável seguem como antes.
 *
 * Com saída em disco o índice do MP4 fica no fim (fastStart desligado): toca e compartilha normalmente.
 */
import { BufferTarget, StreamTarget, type Target } from "mediabunny";

/** A partir deste tamanho de entrada, a saída vai para o disco. */
export const DISK_OUTPUT_FROM_BYTES = 120 * 1024 * 1024;

const DIR = "mixpro-saida";

export type OutputSink = {
  target: Target;
  /** fastStart do MP4: "in-memory" só faz sentido com a saída na memória. */
  fastStart: "in-memory" | false;
  /** Devolve o arquivo pronto (chame depois de output.finalize()). */
  finish: (type: string) => Promise<Blob>;
  /** Descarta o que foi gravado (falha ou cancelamento). */
  discard: () => Promise<void>;
};

type WritableHandle = FileSystemFileHandle & { createWritable?: () => Promise<FileSystemWritableFileStream> };

async function diskSink(): Promise<OutputSink | null> {
  try {
    const root = await navigator.storage?.getDirectory?.();
    if (!root) return null;
    const dir = await root.getDirectoryHandle(DIR, { create: true });
    // só um arquivo final por vez: o anterior já foi entregue (ou é sobra de uma queda)
    for await (const name of (dir as unknown as { keys: () => AsyncIterable<string> }).keys()) await dir.removeEntry(name).catch(() => {});
    const name = `saida-${Date.now().toString(36)}`;
    const handle = (await dir.getFileHandle(name, { create: true })) as WritableHandle;
    if (typeof handle.createWritable !== "function") {
      await dir.removeEntry(name).catch(() => {});
      return null;
    }
    const writable = await handle.createWritable();
    let closed = false;
    return {
      target: new StreamTarget(writable as unknown as WritableStream, { chunked: true, chunkSize: 8 * 1024 * 1024 }),
      fastStart: false,
      finish: async (type) => {
        closed = true;
        const file = await handle.getFile();
        return new Blob([file], { type });
      },
      discard: async () => {
        if (!closed) await writable.abort().catch(() => {});
        await dir.removeEntry(name).catch(() => {});
      },
    };
  } catch {
    return null;
  }
}

function memorySink(): OutputSink {
  const target = new BufferTarget();
  return {
    target,
    fastStart: "in-memory",
    finish: async (type) => {
      if (!target.buffer) throw new Error("Falha ao gerar o arquivo.");
      return new Blob([target.buffer], { type });
    },
    discard: async () => {},
  };
}

/** Destino da saída: disco para arquivos grandes (quando o navegador permite), memória nos demais. */
export async function outputSink(inputBytes: number): Promise<OutputSink> {
  if (inputBytes >= DISK_OUTPUT_FROM_BYTES && typeof navigator !== "undefined") {
    const disk = await diskSink();
    if (disk) return disk;
  }
  return memorySink();
}
