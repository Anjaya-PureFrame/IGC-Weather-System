const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Melayani file static frontend dari folder 'public' (HTML, CSS, JS)
app.use(express.static('public'));

// Konfigurasi Cache & TTL (sesuai SRD)
const cache = {
  data: {},
  timestamps: {},
  ttls: {
    'earthquake:latest': 30 * 1000,   // 30 detik
    'earthquake:recent': 60 * 1000,   // 60 detik
    'earthquake:felt': 60 * 1000,     // 60 detik
    'weather': 10 * 60 * 1000,        // 10 menit
    'locations': 24 * 60 * 60 * 1000  // 24 jam
  }
};

const REGION_API_BASE = 'https://bmkg-api.dhanypedia.com/v1';

// Circuit Breaker sederhana (3x gagal -> pause 30 detik)
const circuit = {
  failures: 0,
  openUntil: 0
};

function getCached(key, ttlKey) {
  const item = cache.data[key];
  const ts = cache.timestamps[key];
  if (!item) return { hit: false, stale: false, data: null, ts: null };

  const ttl = cache.ttls[ttlKey] || 60000;
  const isStale = (Date.now() - ts) > ttl;
  return { hit: true, stale: isStale, data: item, ts };
}

async function fetchBMKG(url) {
  if (Date.now() < circuit.openUntil) {
    throw new Error('CIRCUIT_OPEN');
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await axios.get(url, { 
        timeout: 5000, 
        headers: { 'User-Agent': 'DashboardGempaCuaca/1.0' } 
      });
      circuit.failures = 0;
      return res.data;
    } catch (err) {
      if (attempt === 2) {
        circuit.failures++;
        if (circuit.failures >= 3) {
          circuit.openUntil = Date.now() + 30 * 1000;
        }
        throw err;
      }
      await new Promise(r => setTimeout(r, 400));
    }
  }
}

async function handleProxyRequest(res, cacheKey, ttlKey, fetcher) {
  const cached = getCached(cacheKey, ttlKey);

  if (cached.hit && !cached.stale) {
    return res.json({
      success: true,
      source: 'BMKG',
      fetchedAt: new Date(cached.ts).toISOString(),
      cached: true,
      stale: false,
      data: cached.data
    });
  }

  try {
    const normalized = await fetcher();
    cache.data[cacheKey] = normalized;
    cache.timestamps[cacheKey] = Date.now();

    return res.json({
      success: true,
      source: 'BMKG',
      fetchedAt: new Date().toISOString(),
      cached: false,
      stale: false,
      data: normalized
    });
  } catch (err) {
    if (cached.hit) {
      return res.json({
        success: true,
        source: 'BMKG',
        fetchedAt: new Date(cached.ts).toISOString(),
        cached: true,
        stale: true,
        data: cached.data,
        warning: { code: 'STALE_DATA', message: 'Data belum berhasil diperbarui dari BMKG.' }
      });
    }

    return res.status(503).json({
      success: false,
      error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Data belum dapat dimuat. Silakan coba lagi.' },
      source: 'BMKG', fetchedAt: null, cached: false, stale: false, data: null
    });
  }
}

async function fetchRegionList(cacheKey, endpoint, params) {
  const cached = getCached(cacheKey, 'locations');
  if (cached.hit && !cached.stale) return cached.data;

  const response = await axios.get(`${REGION_API_BASE}${endpoint}`, {
    params,
    timeout: 5000,
    headers: { 'User-Agent': 'DashboardGempaCuaca/1.0' }
  });
  if (!Array.isArray(response.data?.data)) {
    throw new Error('Invalid region list response');
  }

  cache.data[cacheKey] = response.data.data;
  cache.timestamps[cacheKey] = Date.now();
  return response.data.data;
}

// 1. Health Check
app.get('/api/health', (req, res) => {
  res.json({ success: true, service: 'earthquake-weather-dashboard', status: 'healthy', uptime: Math.floor(process.uptime()) });
});

app.get('/api/locations/search', async (req, res) => {
  const query = String(req.query.q || '').trim();
  if (query.length < 2 || query.length > 100) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_PARAMETER', message: 'Nama wilayah harus terdiri dari 2 sampai 100 karakter.' } });
  }

  try {
    const regions = await fetchRegionList(
      `locations:search:${query.toLocaleLowerCase('id-ID')}`,
      '/wilayah/search',
      { q: query, limit: 50 }
    );
    const data = regions
      .filter(region => (
        (region.level === 'district' && /^\d{2}\.\d{2}$/.test(region.code)) ||
        (region.level === 'subdistrict' && /^\d{2}\.\d{2}\.\d{2}$/.test(region.code)) ||
        (region.level === 'village' && /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(region.code))
      ))
      .map(region => ({
        code: String(region.code),
        name: String(region.name),
        level: region.level,
        fullPath: String(region.full_path || region.name)
      }));

    res.json({ success: true, data });
  } catch (err) {
    console.error('Gagal mencari data wilayah:', err.message);
    res.status(503).json({ success: false, error: { code: 'LOCATION_SEARCH_UNAVAILABLE', message: 'Pencarian wilayah sementara tidak tersedia.' } });
  }
});

app.get('/api/locations/children', async (req, res) => {
  const code = String(req.query.code || '').trim();
  const level = String(req.query.level || '').trim();
  let endpoint;
  let params;
  let childLevel;

  if (level === 'district' && /^\d{2}\.\d{2}$/.test(code)) {
    endpoint = '/wilayah/subdistricts';
    params = { district: code };
    childLevel = 'subdistrict';
  } else if (level === 'subdistrict' && /^\d{2}\.\d{2}\.\d{2}$/.test(code)) {
    endpoint = '/wilayah/villages';
    params = { subdistrict: code };
    childLevel = 'village';
  } else {
    return res.status(400).json({ success: false, error: { code: 'INVALID_PARAMETER', message: 'Kode wilayah induk tidak valid.' } });
  }

  try {
    const regions = await fetchRegionList(`locations:children:${code}`, endpoint, params);
    const childCodePattern = childLevel === 'village'
      ? /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/
      : /^\d{2}\.\d{2}\.\d{2}$/;
    const data = regions
      .filter(region => childCodePattern.test(region.code))
      .map(region => ({
        code: String(region.code),
        name: String(region.name),
        level: childLevel
      }));
    res.json({ success: true, data });
  } catch (err) {
    console.error('Gagal memuat wilayah turunan:', err.message);
    res.status(503).json({ success: false, error: { code: 'LOCATION_SEARCH_UNAVAILABLE', message: 'Daftar wilayah turunan sementara tidak tersedia.' } });
  }
});

app.get('/api/locations/reverse', async (req, res) => {
  const latitude = Number(req.query.lat);
  const longitude = Number(req.query.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || latitude < -11 || latitude > 6 || longitude < 95 || longitude > 141) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_PARAMETER', message: 'Koordinat Indonesia tidak valid.' } });
  }

  try {
    const reverseResponse = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: { lat: latitude, lon: longitude, format: 'jsonv2', zoom: 18, addressdetails: 1 },
      timeout: 5000,
      headers: { 'User-Agent': 'IGC-Weather-System/1.0 (javakeymond.my.id)' }
    });
    const address = reverseResponse.data?.address || {};
    const villageName = address.village || address.suburb || address.town || address.city_district;
    const localityName = address.city || address.town || address.municipality || address.county;
    const queries = [...new Set([villageName, localityName].filter(Boolean))];
    if (!queries.length) {
      return res.status(404).json({ success: false, error: { code: 'LOCATION_NOT_FOUND', message: 'Nama wilayah dari koordinat tidak ditemukan.' } });
    }

    const regionLists = await Promise.all(queries.map(query => fetchRegionList(
      `locations:search:${query.toLocaleLowerCase('id-ID')}`,
      '/wilayah/search',
      { q: query, limit: 100 }
    )));
    const regions = regionLists.flat();
    const normalize = value => String(value || '')
      .toLocaleLowerCase('id-ID')
      .replace(/^(desa|kelurahan)\s+/, '')
      .trim();
    const normalizedVillage = normalize(villageName);
    const normalizedLocality = normalize(localityName);
    const match = regions.find(region =>
      region.level === 'village'
      && normalize(region.name) === normalizedVillage
      && (!normalizedLocality || normalize(region.full_path).includes(normalizedLocality))
    ) || regions.find(region =>
      region.level === 'village' && normalize(region.name) === normalizedVillage
    );

    if (!match) {
      return res.status(404).json({ success: false, error: { code: 'LOCATION_NOT_FOUND', message: 'Kode ADM4 untuk lokasi ini belum ditemukan.' } });
    }

    return res.json({
      success: true,
      data: {
        code: String(match.code),
        name: String(match.name),
        fullPath: String(match.full_path || match.name)
      }
    });
  } catch (err) {
    console.error('Gagal mencari wilayah dari koordinat:', err.message);
    return res.status(503).json({ success: false, error: { code: 'LOCATION_REVERSE_UNAVAILABLE', message: 'Pencarian wilayah berdasarkan lokasi sementara tidak tersedia.' } });
  }
});

// 2. Gempa Terbaru
app.get('/api/earthquake/latest', (req, res) => {
  handleProxyRequest(res, 'earthquake:latest', 'earthquake:latest', async () => {
    const raw = await fetchBMKG('https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json');
    const g = raw.Infogempa.gempa;
    const [lat, lon] = g.Coordinates.split(',').map(Number);
    return {
      magnitude: parseFloat(g.Magnitude),
      time: `${g.Tanggal} ${g.Jam}`,
      location: g.Wilayah,
      depth: g.Kedalaman,
      coordinates: { latitude: lat, longitude: lon },
      potentialTsunami: g.Potensi ? g.Potensi.toLowerCase().includes('berpotensi tsunami') : false,
      potensiText: g.Potensi || '-',
      dirasakan: g.Dirasakan || '-'
    };
  });
});

// 3. Gempa M5.0+
app.get('/api/earthquake/recent', (req, res) => {
  handleProxyRequest(res, 'earthquake:recent', 'earthquake:recent', async () => {
    const raw = await fetchBMKG('https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json');
    const list = raw.Infogempa.gempa || [];
    return list.map((g, idx) => {
      const [lat, lon] = g.Coordinates.split(',').map(Number);
      return {
        id: `eq-m5-${idx + 1}`,
        magnitude: parseFloat(g.Magnitude),
        time: `${g.Tanggal} ${g.Jam}`,
        location: g.Wilayah,
        depth: g.Kedalaman,
        coordinates: { latitude: lat, longitude: lon },
        potentialTsunami: g.Potensi ? g.Potensi.toLowerCase().includes('berpotensi tsunami') : false
      };
    });
  });
});

// 4. Gempa Dirasakan
app.get('/api/earthquake/felt', (req, res) => {
  handleProxyRequest(res, 'earthquake:felt', 'earthquake:felt', async () => {
    const raw = await fetchBMKG('https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json');
    const list = raw.Infogempa.gempa || [];
    return list.map((g, idx) => {
      const [lat, lon] = g.Coordinates.split(',').map(Number);
      return {
        id: `eq-felt-${idx + 1}`,
        magnitude: parseFloat(g.Magnitude),
        time: `${g.Tanggal} ${g.Jam}`,
        location: g.Wilayah,
        depth: g.Kedalaman,
        coordinates: { latitude: lat, longitude: lon },
        feltAreas: [{ region: g.Dirasakan || '-', mmi: null }]
      };
    });
  });
});

// 5. Prakiraan Cuaca ADM4
app.get('/api/weather', (req, res) => {
  const adm4 = String(req.query.adm4 || '').trim();
  if (!/^(\d{2}\.\d{2}\.\d{2}\.\d{4}|\d{10})$/.test(adm4)) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_PARAMETER', message: 'Kode wilayah ADM4 tidak valid.' } });
  }

  const formattedAdm4 = adm4.includes('.') ? adm4 : `${adm4.slice(0,2)}.${adm4.slice(2,4)}.${adm4.slice(4,6)}.${adm4.slice(6,10)}`;

  handleProxyRequest(res, `weather:${formattedAdm4}`, 'weather', async () => {
    const raw = await fetchBMKG(`https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${formattedAdm4}`);
    const lokasi = raw.lokasi || {};
    const cuacaGroups = raw.data?.[0]?.cuaca || [];
    const flatForecast = cuacaGroups.flat().map(item => ({
      time: item.local_datetime || item.utc_datetime,
      condition: item.weather_desc,
      temperature: item.t,
      humidity: item.hu,
      windSpeed: item.ws
    }));

    return {
      region: { adm4: formattedAdm4, name: [lokasi.desa, lokasi.kecamatan, lokasi.kotkab, lokasi.provinsi].filter(Boolean).join(', ') },
      forecast: flatForecast
    };
  });
});

app.listen(PORT, () => {
  console.log(`Server lokal berjalan di http://localhost:${PORT}`);
});