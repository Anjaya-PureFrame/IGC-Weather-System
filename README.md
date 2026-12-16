# Informasi Gempa & Cuaca - Beta Version

Dashboard command center ringan untuk memantau gempa bumi, potensi tsunami,
dan prakiraan cuaca wilayah Indonesia melalui data BMKG. Website menyediakan
pencarian wilayah ADM4, deteksi lokasi GPS, peta episenter, tema gelap/terang,
serta tampilan yang ramah pengguna untuk perangkat mobile.

## Fitur

- Monitoring gempa terbaru, gempa magnitudo 5,0+, dan gempa yang dirasakan.
- Peta sebaran episenter menggunakan Leaflet.
- Prakiraan cuaca berdasarkan nama wilayah atau kode ADM4.
- Reverse lookup lokasi GPS ke wilayah ADM4.
- Tab navigasi, Dynamic Hero Card, status banner, dan dukungan mobile.

## Persyaratan

- Node.js 18 atau lebih baru
- npm
- Koneksi internet untuk API BMKG, reverse geocoding, peta, font, dan ikon

## Instalasi

```bash
git clone https://github.com/Anjaya-PureFrame/system-cuaca-web.git
cd system-cuaca-web
npm install
```

Jalankan server:

```bash
npm start
```

Buka `http://localhost:3001` di browser.

Port dapat diubah melalui environment variable:

```powershell
$env:PORT=3010
node server.js
```

## Sumber Data

- Data gempa dan prakiraan cuaca: BMKG.
- Data wilayah: wilayah.id.
- Peta: OpenStreetMap melalui Leaflet.
- Reverse geocoding: Nominatim OpenStreetMap.

## Kredit

Dibuat oleh [Java Keymond](https://github.com/Anjaya-PureFrame).
