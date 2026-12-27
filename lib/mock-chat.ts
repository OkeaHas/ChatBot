// Balasan tiruan untuk mode demo frontend (backend belum tersambung).
// Saat router 9router sudah ada, modul ini diganti panggilan /api/chat streaming.

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const CODE_REPLY = `Berikut contoh fungsi \`debounce\` di TypeScript, tanpa dependensi:

\`\`\`ts
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  delay = 300,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  return (...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
\`\`\`

Poin pentingnya:

- Timer disimpan di closure, jadi tiap pemanggilan membatalkan jadwal sebelumnya.
- Tipe \`Parameters<T>\` menjaga argumen tetap sesuai fungsi aslinya.
- Untuk versi yang bisa dibatalkan manual, tambahkan method \`cancel()\`.

Kalau mau, kirim potongan kode kamu sendiri biar saya sesuaikan.`;

const DOC_REPLY = `Format ringkas yang biasa dipakai:

1. **Latar belakang**: satu paragraf, alasan kegiatan.
2. **Tujuan**: 2-3 poin terukur.
3. **Rundown**: tabel waktu, kegiatan, penanggung jawab.
4. **Anggaran**: pemasukan dan pengeluaran dipisah.
5. **Lampiran**: daftar hadir dan dokumentasi.

Kalau ada dokumen acuan dari pengurus, tempel bagian yang relevan, nanti saya samakan strukturnya.`;

const GENERAL_REPLY = `Siap. Ini balasan demo dari antarmuka ChatDSC, jadi isinya belum datang dari model sungguhan.

Yang sudah jalan di tampilan ini:

- Riwayat percakapan tersimpan di database ChatDSC.
- Streaming token dengan tombol **Stop**.
- Pilih model, atur system prompt dan temperature.
- Markdown lengkap dengan blok kode dan tombol salin.

Begitu AI gateway (9router) tersambung, bagian ini diganti jawaban model asli.`;

const IMAGE_REPLY = `Saya menerima gambarnya. Di mode demo ini gambar belum dikirim ke model vision, tapi alurnya sudah jalan:

- Lampiran tampil di composer dan di bubble pesan.
- Metadata gambar ikut tersimpan bersama percakapan.
- Berkas gambar disimpan sementara di IndexedDB browser.

Begitu backend 9router tersambung, gambar akan dikirim ke model yang punya capability vision.`;

export function pickReply(prompt: string, hasImages = false): string {
  if (hasImages) return IMAGE_REPLY;
  const p = prompt.toLowerCase();
  if (/(kode|code|typescript|javascript|fungsi|function|next|flutter|react|python)/.test(p)) {
    return CODE_REPLY;
  }
  if (/(lpj|proposal|rundown|format|dokumen)/.test(p)) {
    return DOC_REPLY;
  }
  return GENERAL_REPLY;
}

export async function* streamMockReply(
  prompt: string,
  signal?: AbortSignal,
  hasImages = false,
): AsyncGenerator<string, void, unknown> {
  const full = pickReply(prompt, hasImages);
  await sleep(260, signal);

  let i = 0;
  while (i < full.length) {
    const size = 5 + Math.floor(Math.random() * 9);
    yield full.slice(i, i + size);
    i += size;
    await sleep(14, signal);
  }
}
