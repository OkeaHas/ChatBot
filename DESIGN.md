# DESIGN.md — DSChat

Arah visual untuk antarmuka DSChat (chat AI internal Developer Student Club).
Dokumen ini ditulis sebagai arahan awal (draft arah), masih bisa diganti pengurus DSC.

## Identitas

DSChat adalah ruang kerja AI milik himpunan mahasiswa developer: dipakai harian, di HP dan laptop, malam hari sambil ngoding. Nuansa yang dituju: tenang, padat, tidak berisik. Bukan landing page, bukan pameran efek. Referensi yang diminta user: pola kerja chatgpt.com / claude.ai (sidebar riwayat, thread tengah, composer bawah), tapi warna dan tipografi milik DSC sendiri.

## Dials

- ENERGY 1: tenang. Tidak ada efek dekoratif, tidak ada gradient pamer.
- RHYTHM 2: shell konsisten (sidebar + thread + composer), empty state punya komposisi sendiri (sapaan + saran prompt), jadi tidak seragam total.
- MOTION 1: hover/focus/transisi 120-160ms saja, plus kursor streaming. Menghormati `prefers-reduced-motion`.

## Palet

2 warna inti + 1 aksen. Semua di CSS variable (`:root` / `.dark`), dicek kontras WCAG AA.

| Token | Light | Dark | Alasan |
|---|---|---|---|
| `--bg` | `#f7f7f4` | `#131514` | Kertas hangat / graphite, bukan putih dan bukan hitam pekat |
| `--surface` | `#ffffff` | `#1a1d1b` | Kartu pesan asisten & panel |
| `--surface-2` | `#efeee9` | `#222624` | Hover baris sidebar, bubble user |
| `--border` | `#e2e0d8` | `#2e3330` | Garis 1px, tipis, tidak ramai |
| `--text` | `#1b1c1a` | `#eceae4` | Kontras tinggi |
| `--muted` | `#63615a` | `#9aa19b` | Metadata, timestamp, placeholder |
| `--accent` | `#0d6e5e` | `#3ecfae` | Hijau-teal DSC: satu aksen (tombol kirim, state aktif, fokus). Bukan biru-ungu default AI |

Alasan aksen: satu warna dipakai di momen kunci saja (kirim, aktif, fokus), sisanya netral. Bukan gradient.

## Tipografi

- Sans: **Plus Jakarta Sans** (buatan Tokotype, Jakarta). Alasan: identitas Indonesia + bentuk huruf geometris yang enak dibaca untuk UI padat.
- Mono: **JetBrains Mono**. Alasan: blok kode adalah isi utama chat developer; ligature dan tinggi x-legible di ukuran 13-14px.
- Ukuran: body 15px/1.6, judul sidebar 13px, meta 12px, kode 13px.

## Bentuk & elevasi

- Radius: 10px (tombol/input), 16px (kartu pesan, panel), 999px hanya untuk avatar bulat & indikator.
- Shadow: hampir tidak ada. Hanya popover/dialog yang boleh punya bayangan (karena memang terangkat dari halaman).
- Border 1px sebagai pemisah utama.

## Ikon

`lucide-react` (sudah ada di dependensi): dipilih karena stroke 1.5-2px sepadan dengan ketebalan teks 15px; ikon hanya untuk aksi yang tidak jelas dengan teks (kirim, stop, tutup, tema, menu). Ikon dekoratif dihindari.

## Motif identitas

- Logo resmi DSC (`public/logo-dsc.png`, dari `dsc/assets/logo-dsc.png`) sebagai ikon aplikasi + favicon (`app/icon.png`, `app/apple-icon.png`, `app/favicon.ico`) dan di samping tulisan "DSChat" di sidebar, login, dan register.
- Pesan asisten memakai kartu bergaris (surface + border), pesan user memakai bubble `--surface-2` rata kanan. Pola ini konsisten di semua layar.

## Tema

- **Terang**: kertas hangat (token `:root`).
- **Gelap**: graphite (class `.dark`).
- **Liquid Glass** (iOS 26): class `.glass` di `<html>`. Latar mesh radial lembut (teal/biru/pasir), permukaan translusen dengan `backdrop-filter` blur 46px + saturate 2.1, border putih terang (`rgba(255,255,255,0.95)`), inner highlight. Dipilih pemilik produk; *override* aturan antislop R-10 (glassmorphism) dicatat di sini: blur dipakai pada sidebar, header, kartu asisten, popover, dan composer sekaligus karena tema ini memang tentang material translusen. Di tema ini semua teks tetap di atas permukaan cukup terang sehingga kontras AA bertahan.

## Yang sengaja tidak dipakai

- Gradient ungu-biru, glow, glassmorphism, grid latar, emoji dekoratif, badge kapsul "AI".
- Kartu statistik palsu, testimoni, angka tanpa sumber.
- Kontrol mati: setiap tombol harus bekerja; fitur yang belum ada tidak ditampilkan (atau berlabel "Segera" bila perlu).
