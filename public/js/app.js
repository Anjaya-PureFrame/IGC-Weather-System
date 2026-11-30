const API_BASE = '/api';

// Inisialisasi Peta Leaflet
const map = L.map('map').setView([-2.5489, 118.0149], 4);
window.map = map;
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const markersLayer = L.layerGroup().addTo(map);
let selectedWeatherAdm4 = '';
const ADM4_PATTERN = /^(?:\d{2}\.\d{2}\.\d{2}\.\d{4}|\d{10})$/;
let earthquakeStatus = {
    type: 'normal',
    icon: 'circle-check',
    text: 'Sistem aman. Menunggu pembaruan data gempa.'
};

// Manajemen Tema Gelap / Terang
function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light') {
        document.body.classList.add('light-mode');
    }
    document.getElementById('theme-toggle').addEventListener('click', () => {
        document.body.classList.toggle('light-mode');
        const isLight = document.body.classList.contains('light-mode');
        localStorage.setItem('theme', isLight ? 'light' : 'dark');
    });
}

// Update Status Banner dengan sentuhan interaktif ala command-center swasta
function updateStatusBanner(type, icon, text) {
    earthquakeStatus = { type, icon, text };
    const earthquakeSection = document.getElementById('section-earthquake');
    if (!earthquakeSection || earthquakeSection.classList.contains('active')) {
        renderStatusBanner(type, icon, text);
    }
}

function renderStatusBanner(type, icon, text) {
    const banner = document.getElementById('status-banner');
    if (type === 'danger') {
        banner.className = 'status-banner danger danger-pulse';
    } else if (type === 'warning') {
        banner.className = 'status-banner warning';
    } else {
        banner.className = 'status-banner normal-pulse';
    }

    document.getElementById('status-icon').innerHTML = `<i data-lucide="${icon}" aria-hidden="true"></i>`;
    document.getElementById('status-text').textContent = text;
    if (window.lucide) lucide.createIcons();
}

function getWeatherStatusLabel(condition) {
    const value = String(condition || '').toLocaleLowerCase('id-ID');
    if (/petir|badai|thunder|storm/.test(value)) return 'Badai Petir';
    if (/hujan|gerimis|rain|shower/.test(value)) return 'Hujan';
    if (/mendung|overcast/.test(value)) return 'Mendung';
    if (/berawan|cloud/.test(value)) return 'Berawan';
    if (/cerah|clear|sunny/.test(value)) return 'Cerah';
    return condition || 'Kondisi tidak diketahui';
}

function getWeatherStatusIcon(condition) {
    const label = getWeatherStatusLabel(condition);
    if (label === 'Badai Petir') return 'cloud-lightning';
    if (label === 'Hujan') return 'cloud-rain';
    if (label === 'Mendung') return 'cloudy';
    if (label === 'Berawan') return 'cloud';
    if (label === 'Cerah') return 'sun';
    return 'cloud-sun';
}

function getWeatherLocationLabel(regionName) {
    return String(regionName || '').split(',')[0].trim() || 'wilayah ini';
}

function updateWeatherStatus(weather) {
    const forecast = weather.forecast?.[0];
    if (!forecast) {
        renderStatusBanner('warning', 'clock-3', 'Data cuaca untuk wilayah ini belum tersedia.');
        return;
    }

    const regionName = getWeatherLocationLabel(weather.region.name || weather.region.adm4);
    const temperature = forecast.temperature === undefined ? '--' : `${forecast.temperature}°C`;
    renderStatusBanner(
        'normal',
        getWeatherStatusIcon(forecast.condition),
        `Cuaca ${regionName} - ${getWeatherStatusLabel(forecast.condition)} (${temperature})`
    );
}

function getTimeBasedHeroTheme() {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 11) return 'dawn';
    if (hour >= 11 && hour < 17) return 'sunny';
    if (hour >= 17 && hour < 20) return 'dusk';
    return 'night';
}

function getWeatherHeroTheme(condition) {
    const weather = String(condition || '').toLocaleLowerCase('id-ID');
    if (/petir|badai|thunder|storm/.test(weather)) return 'storm';
    if (/hujan|gerimis|rain|shower/.test(weather)) return 'rain';
    if (/berawan|mendung|cloud/.test(weather)) return 'cloudy';
    if (/cerah|clear|sunny/.test(weather)) return 'sunny';
    return null;
}

function updateWeatherHero(weather) {
    const hero = document.getElementById('weather-hero');
    const forecast = weather.forecast?.[0];
    const condition = forecast?.condition || '';
    const weatherTheme = getWeatherHeroTheme(condition);
    const theme = weatherTheme || getTimeBasedHeroTheme();

    hero.dataset.theme = theme;
    hero.dataset.weatherDriven = String(Boolean(weatherTheme));
    document.getElementById('hero-condition').textContent = condition || {
        dawn: 'Pagi hari',
        sunny: 'Siang cerah',
        dusk: 'Sore hari',
        night: 'Malam hari'
    }[theme];
    document.getElementById('hero-region').textContent = weather.region.name || weather.region.adm4;
    document.getElementById('hero-temperature').textContent = forecast?.temperature ?? '--';
    document.getElementById('hero-summary').textContent = forecast?.time
        ? `Prakiraan berikutnya · ${forecast.time}`
        : 'Prakiraan mengikuti waktu setempat';
}

function updateHeroDeviceLocation(latitude, longitude, accuracy) {
    document.getElementById('hero-device-location-text').textContent =
        `Lokasi Anda · ${latitude.toFixed(4)}, ${longitude.toFixed(4)} · akurasi ±${Math.round(accuracy)} m`;
    document.getElementById('hero-device-location').hidden = false;
}

function getIndonesiaTimeZoneLabel(date) {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timeZone === 'Asia/Makassar' || timeZone === 'Asia/Brunei' || timeZone === 'Asia/Kuala_Lumpur') return 'WITA';
    if (timeZone === 'Asia/Jayapura' || timeZone === 'Pacific/Port_Moresby') return 'WIT';
    if (timeZone === 'Asia/Jakarta' || timeZone === 'Asia/Pontianak' || timeZone === 'Asia/Bangkok') return 'WIB';

    const offsetMinutes = -date.getTimezoneOffset();
    return offsetMinutes >= 540 ? 'WIT' : offsetMinutes >= 480 ? 'WITA' : 'WIB';
}

function initWeatherHero() {
    const hero = document.getElementById('weather-hero');
    const localTime = document.getElementById('hero-local-time');
    const updateTime = () => {
        localTime.textContent = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit'
        });
        if (hero.dataset.weatherDriven !== 'true') {
            hero.dataset.theme = getTimeBasedHeroTheme();
        }
    };

    updateTime();
    setInterval(updateTime, 60000);
}

// 1. Load Gempa Terbaru & Update Peta
async function loadLatestEarthquake() {
    try {
        const res = await fetch(`${API_BASE}/earthquake/latest`);
        const json = await res.json();

        if (json.success && json.data) {
            const d = json.data;
            const staleTag = json.stale ? ' (menggunakan data tersimpan)' : '';
            const updateClock = new Date(json.fetchedAt).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit'
            });
            document.getElementById('update-time').innerHTML = `
                <span class="update-indicator" aria-hidden="true"><i data-lucide="radio"></i></span>
                <span>Diperbarui ${updateClock} ${getIndonesiaTimeZoneLabel(new Date(json.fetchedAt))}${staleTag}</span>
            `;
            if (window.lucide) lucide.createIcons();

            if (d.potentialTsunami) {
                updateStatusBanner('danger', 'siren', 'Gempa & Tsunami - Potensi tsunami terdeteksi. Ikuti informasi resmi BMKG.');
            } else if (json.stale) {
                updateStatusBanner('warning', 'clock-3', 'Gempa & Tsunami - Pembaruan tertunda, menampilkan data tersimpan.');
            } else {
                updateStatusBanner('normal', 'circle-check', 'Gempa & Tsunami - Aman, tidak ada potensi tsunami terkini.');
            }

            document.getElementById('latest-eq').innerHTML = `
                <p><strong>Magnitudo:</strong> <span style="color: var(--accent); font-size: 1.15rem; font-weight: bold;">${d.magnitude} SR</span></p>
                <p><strong>Waktu:</strong> ${d.time}</p>
                <p><strong>Kedalaman:</strong> ${d.depth}</p>
                <p><strong>Wilayah:</strong> ${d.location}</p>
                <p><strong>Pesan:</strong> Gempa ini dirasakan oleh masyarakat di ${d.dirasakan || d.location} dan sekitarnya.</p>
                <p><strong>Potensi:</strong> ${d.potentialTsunami ? 'Berpotensi tsunami.' : 'Tidak berpotensi tsunami.'}</p>
            `;

            if (d.coordinates) {
                markersLayer.clearLayers();
                const { latitude: lat, longitude: lon } = d.coordinates;
                map.setView([lat, lon], 6);

                L.marker([lat, lon])
                    .addTo(markersLayer)
                    .bindPopup(`<b>${d.location}</b><br>Magnitudo: ${d.magnitude} SR<br>Kedalaman: ${d.depth}`)
                    .openPopup();
            }
        }
    } catch (err) {
        updateStatusBanner('warning', 'triangle-alert', 'Gempa & Tsunami - Data belum diperbarui. Periksa koneksi internet Anda.');
        document.getElementById('latest-eq').innerHTML = '<span class="error-text">Data gempa belum dapat dimuat.</span>';
    }
}

// 2. Load Daftar Gempa M5.0+
async function loadRecentEarthquakes() {
    const listDiv = document.getElementById('recent-eq-list');
    try {
        const res = await fetch(`${API_BASE}/earthquake/recent`);
        const json = await res.json();

        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
            listDiv.innerHTML = json.data.slice(0, 8).map(eq => `
                <div class="list-item">
                    <strong>Mag ${eq.magnitude}</strong> • ${eq.time}<br>
                    <span class="muted-text">${eq.location} (Kedalaman: ${eq.depth})</span>
                </div>
            `).join('');
        } else {
            listDiv.textContent = 'Belum ada data gempa magnitudo 5,0+ yang tersedia.';
        }
    } catch (err) {
        listDiv.innerHTML = '<span class="error-text">Daftar gempa magnitudo 5,0+ belum dapat dimuat.</span>';
    }
}

// 3. Load Daftar Gempa Dirasakan
async function loadFeltEarthquakes() {
    const listDiv = document.getElementById('felt-eq-list');
    try {
        const res = await fetch(`${API_BASE}/earthquake/felt`);
        const json = await res.json();

        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
            listDiv.innerHTML = json.data.slice(0, 8).map(eq => {
                const areas = eq.feltAreas.map(a => a.mmi ? `${a.region} (${a.mmi} MMI)` : a.region).join(', ');
                return `
                    <div class="list-item">
                        <strong>Mag ${eq.magnitude}</strong> • ${eq.location}<br>
                        <span class="muted-text">Dirasakan: ${areas}</span>
                    </div>
                `;
            }).join('');
        } else {
            listDiv.textContent = 'Belum ada laporan gempa yang dirasakan.';
        }
    } catch (err) {
        listDiv.innerHTML = '<span class="error-text">Informasi gempa yang dirasakan belum dapat dimuat.</span>';
    }
}

// 4. Load Prakiraan Cuaca ADM4
async function loadWeather() {
    const adm4 = selectedWeatherAdm4 || document.getElementById('adm4-input').value.trim();
    const resDiv = document.getElementById('weather-result');

    if (!ADM4_PATTERN.test(adm4)) {
        resDiv.innerHTML = '<span class="error-text">Pilih wilayah dari saran pencarian atau masukkan kode ADM4 yang valid.</span>';
        return;
    }

    resDiv.textContent = 'Memuat prakiraan cuaca...';

    try {
        const res = await fetch(`${API_BASE}/weather?adm4=${encodeURIComponent(adm4)}`);
        const json = await res.json();

        if (json.success && json.data) {
            const w = json.data;
            updateWeatherHero(w);
            if (document.getElementById('section-weather').classList.contains('active')) {
                updateWeatherStatus(w);
            }
            const itemsHtml = w.forecast.slice(0, 8).map(f => `
                <div class="list-item">
                    <strong>${f.time}</strong> — ${f.condition}<br>
                    <span class="muted-text">Suhu: ${f.temperature}°C | Kelembapan: ${f.humidity}% | Angin: ${f.windSpeed} km/j</span>
                </div>
            `).join('');

            resDiv.innerHTML = `<strong style="color: var(--accent);">${w.region.name || w.region.adm4}</strong><div style="margin-top: 8px;">${itemsHtml}</div>`;
        } else {
            resDiv.innerHTML = `<span class="error-text">${json.error?.message || 'Data cuaca tidak ditemukan.'}</span>`;
        }
    } catch (err) {
        resDiv.innerHTML = '<span class="error-text">Prakiraan cuaca belum dapat dimuat.</span>';
    }
}

function initWeatherLocationSearch() {
    const input = document.getElementById('adm4-input');
    const button = document.getElementById('btn-weather');
    const suggestions = document.getElementById('location-suggestions');
    const status = document.getElementById('location-search-status');
    let searchTimer;
    let requestId = 0;

    function clearSuggestions() {
        suggestions.replaceChildren();
        suggestions.hidden = true;
        input.setAttribute('aria-expanded', 'false');
    }

    function getRegionLevelName(level) {
        return {
            district: 'Kabupaten/Kota',
            subdistrict: 'Kecamatan',
            village: 'Desa/Kelurahan'
        }[level] || 'Wilayah';
    }

    function renderSuggestions(regions, prompt) {
        suggestions.replaceChildren();
        status.textContent = prompt;

        regions.forEach((region) => {
            const option = document.createElement('button');
            option.type = 'button';
            option.className = 'location-option';
            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', 'false');

            const name = document.createElement('span');
            name.textContent = region.name;
            const path = document.createElement('small');
            path.textContent = `${region.fullPath || region.name} · ${getRegionLevelName(region.level)}`;
            option.append(name, path);
            option.addEventListener('click', () => selectRegion(region));
            suggestions.appendChild(option);
        });

        suggestions.hidden = regions.length === 0;
        input.setAttribute('aria-expanded', String(!suggestions.hidden));
    }

    async function fetchLocationList(url, id) {
        const response = await fetch(url);
        if (id !== requestId) return null;
        if (response.status === 404) {
            const error = new Error('Endpoint pencarian wilayah belum aktif. Restart server.js lalu muat ulang halaman.');
            error.name = 'LocationEndpointError';
            throw error;
        }

        let json;
        try {
            json = await response.json();
        } catch {
            throw new Error('Server mengirim respons pencarian wilayah yang tidak valid.');
        }
        if (!response.ok || !json.success) {
            throw new Error(json.error?.message || 'Pencarian wilayah belum berhasil.');
        }
        return json.data;
    }

    function normalizeRegionName(name) {
        return name.toLocaleLowerCase('id-ID')
            .replace(/^(kabupaten|kota administrasi|kota)\s+/, '')
            .trim();
    }

    async function searchLocations(query, id) {
        status.textContent = 'Mencari wilayah...';
        clearSuggestions();

        try {
            const data = await fetchLocationList(
                `${API_BASE}/locations/search?q=${encodeURIComponent(query)}`,
                id
            );
            if (!data) return;

            const levelPriority = { district: 0, subdistrict: 1, village: 2 };
            const normalizedQuery = normalizeRegionName(query);
            const regions = data.slice().sort((a, b) => {
                const exactMatch = Number(normalizeRegionName(a.name) !== normalizedQuery)
                    - Number(normalizeRegionName(b.name) !== normalizedQuery);
                return exactMatch || levelPriority[a.level] - levelPriority[b.level];
            }).slice(0, 12);

            if (!regions.length) {
                status.textContent = 'Wilayah tidak ditemukan. Coba nama kota atau kecamatan lain.';
                return;
            }

            renderSuggestions(regions, 'Pilih kota, kabupaten, kecamatan, atau desa/kelurahan.');
        } catch (error) {
            if (id !== requestId) return;
            console.error('Gagal mencari wilayah:', error);
            status.textContent = error.name === 'LocationEndpointError'
                ? error.message
                : 'Pencarian wilayah belum berhasil. Periksa koneksi lalu coba lagi.';
        }
    }

    async function selectRegion(region) {
        input.value = region.fullPath || region.name;

        if (region.level === 'village' && ADM4_PATTERN.test(region.code)) {
            selectedWeatherAdm4 = region.code;
            clearSuggestions();
            status.textContent = `Wilayah dipilih: ${region.name}. Memuat prakiraan...`;
            await loadWeather();
            return;
        }

        if (region.level !== 'district' && region.level !== 'subdistrict') return;

        const id = ++requestId;
        clearSuggestions();
        status.textContent = region.level === 'district'
            ? `Memuat daftar kecamatan di ${region.name}...`
            : `Memuat daftar desa/kelurahan di ${region.name}...`;

        const params = new URLSearchParams({ code: region.code, level: region.level });
        try {
            const children = await fetchLocationList(`${API_BASE}/locations/children?${params}`, id);
            if (!children) return;

            const childRegions = children.map(child => ({
                ...child,
                fullPath: `${region.fullPath || region.name} > ${child.name}`
            }));
            if (!childRegions.length) {
                status.textContent = 'Tidak ada wilayah turunan yang tersedia.';
                return;
            }

            renderSuggestions(childRegions, region.level === 'district'
                ? `Pilih kecamatan di ${region.name}.`
                : `Pilih desa/kelurahan di ${region.name}.`);
        } catch (error) {
            if (id !== requestId) return;
            console.error('Gagal memuat wilayah turunan:', error);
            status.textContent = error.name === 'LocationEndpointError'
                ? error.message
                : 'Daftar wilayah berikutnya belum dapat dimuat. Coba pilih lokasi lagi.';
        }
    }

    function submitSearch() {
        const query = input.value.trim();
        if (selectedWeatherAdm4 || ADM4_PATTERN.test(query)) {
            clearSuggestions();
            status.textContent = 'Memuat prakiraan berdasarkan kode ADM4...';
            loadWeather();
            return;
        }
        if (query.length < 2) {
            status.textContent = 'Ketik minimal 2 karakter nama wilayah.';
            return;
        }

        clearTimeout(searchTimer);
        searchLocations(query, ++requestId);
    }

    input.addEventListener('input', () => {
        selectedWeatherAdm4 = '';
        clearTimeout(searchTimer);
        const query = input.value.trim();
        const id = ++requestId;

        if (ADM4_PATTERN.test(query)) {
            clearSuggestions();
            status.textContent = 'Kode ADM4 dikenali. Tekan “Cek Cuaca” untuk melanjutkan.';
            return;
        }
        if (query.length < 2) {
            clearSuggestions();
            status.textContent = 'Ketik minimal 2 karakter nama wilayah.';
            return;
        }

        searchTimer = setTimeout(() => searchLocations(query, id), 300);
    });

    button.addEventListener('click', submitSearch);
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            submitSearch();
        } else if (event.key === 'Escape') {
            clearSuggestions();
        }
    });
}

// Navigasi tab utama dan penyegaran ukuran peta saat kembali ke tab gempa.
function switchTab(tabName) {
    const validTabs = ['earthquake', 'weather'];
    if (!validTabs.includes(tabName)) return;

    document.querySelectorAll('.tab-btn').forEach(button => {
        const isActive = button.dataset.tab === tabName;
        button.classList.toggle('active', isActive);
        button.setAttribute('aria-selected', String(isActive));
    });
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.toggle('active', content.id === `section-${tabName}`);
    });

    if (tabName === 'earthquake') {
        renderStatusBanner(earthquakeStatus.type, earthquakeStatus.icon, earthquakeStatus.text);
        setTimeout(() => window.map.invalidateSize(), 100);
    } else {
        const condition = document.getElementById('hero-condition').textContent;
        const region = document.getElementById('hero-region').textContent;
        const temperature = document.getElementById('hero-temperature').textContent;
        if (condition === 'Menunggu data cuaca' || region === 'Pilih wilayah') {
            renderStatusBanner('normal', 'cloud-sun', 'Pilih wilayah untuk melihat kondisi cuaca.');
        } else {
            renderStatusBanner(
                'normal',
                getWeatherStatusIcon(condition),
                `Cuaca ${getWeatherLocationLabel(region)} - ${getWeatherStatusLabel(condition)} (${temperature}°C)`
            );
        }
    }
}

function initTabs() {
    document.querySelectorAll('.tab-btn').forEach(button => {
        button.addEventListener('click', () => switchTab(button.dataset.tab));
    });
}

    // Fungsi simulasi progress bar ala Rockstar
    function animateLoader() {
        const bar = document.getElementById('loader-bar');
        const loader = document.getElementById('rockstar-loader');
        
        let progress = 0;
        const interval = setInterval(() => {
            progress += Math.floor(Math.random() * 15) + 5;
            if (progress > 90) progress = 90; // Tahan di 90% sampai data fetch benar-benar beres
            bar.style.width = `${progress}%`;
        }, 150);

        return {
            complete: () => {
                clearInterval(interval);
                bar.style.width = '100%';
                setTimeout(() => {
                    loader.classList.add('fade-out');
                }, 400); // Hilang mulus setelah progress 100%
            }
        };
    }

    document.addEventListener('DOMContentLoaded', () => 
    {
        if (window.lucide) lucide.createIcons();
        initTheme();
        initWeatherHero();
        // Loading Screen
        const loaderController = animateLoader();

        try {
            Promise.all([
                loadLatestEarthquake(),
                loadRecentEarthquakes(),
                loadFeltEarthquakes(),
                loadWeather()
            ]);
        } catch (err) {
            console.error('Inisialisasi data selesai dengan kendala', err);
        } finally {
            loaderController.complete();
        }

        // Inisialisasi tombol Geolocation GPS
        initUserGeolocation();
        initWeatherLocationSearch();
        initTabs();

        // Auto-refresh data gempa setiap 60 detik
        setInterval(() => {
            loadLatestEarthquake();
            loadRecentEarthquakes();
            loadFeltEarthquakes();
        }, 60000);

        // --- Fitur Geolocation Browser ---
        function initUserGeolocation() {
            const btnGeo = document.getElementById('btn-geolocation');
            const locationStatus = document.getElementById('location-status');
            const locationDetect = document.getElementById('location-detect');
            let locationStatusTimer;

            if (!navigator.geolocation) {
                locationDetect.hidden = true;
                return;
            }

            function detectLocation() {
                clearTimeout(locationStatusTimer);
                btnGeo.disabled = true;
                btnGeo.setAttribute('aria-busy', 'true');
                locationStatus.hidden = false;
                locationStatus.textContent = 'Sedang mendeteksi lokasi...';

                navigator.geolocation.getCurrentPosition(
                    async (position) => {
                        const lat = position.coords.latitude;
                        const lon = position.coords.longitude;
                        localStorage.setItem('igc-location-enabled', 'true');
                        updateHeroDeviceLocation(lat, lon, position.coords.accuracy);

                        map.setView([lat, lon], 13);
                        L.marker([lat, lon], {
                            title: 'Lokasi Anda'
                        }).addTo(markersLayer)
                            .bindPopup(`<b>Lokasi Anda Saat Ini</b><br>Lat: ${lat.toFixed(4)}, Lon: ${lon.toFixed(4)}`)
                            .openPopup();

                        locationStatus.textContent = 'Lokasi ditemukan. Menyesuaikan prakiraan cuaca...';
                        try {
                            const response = await fetch(`${API_BASE}/locations/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
                            const json = await response.json();
                            if (!response.ok || !json.success || !json.data?.code) {
                                throw new Error(json.error?.message || 'Kode wilayah dari lokasi tidak ditemukan.');
                            }

                            selectedWeatherAdm4 = json.data.code;
                            document.getElementById('adm4-input').value = json.data.fullPath || json.data.name;
                            document.getElementById('location-search-status').textContent =
                                `Lokasi GPS dipilih: ${json.data.name}.`;
                            await loadWeather();
                            locationStatus.textContent = `Prakiraan diperbarui untuk ${json.data.name}.`;
                        } catch (error) {
                            console.error('Gagal menyesuaikan prakiraan dengan lokasi:', error);
                            locationStatus.textContent =
                                'Lokasi ditemukan, tetapi wilayah cuaca belum dapat ditentukan. Pilih wilayah secara manual.';
                            locationStatusTimer = setTimeout(() => {
                                locationStatus.hidden = true;
                            }, 6000);
                        } finally {
                            btnGeo.disabled = false;
                            btnGeo.removeAttribute('aria-busy');
                        }
                    },
                    (error) => {
                        console.error('Gagal mendeteksi lokasi:', error);
                        const messages = {
                            1: 'Izin lokasi ditolak. Aktifkan izin lokasi di browser untuk mencoba lagi.',
                            2: 'Lokasi tidak tersedia. Periksa GPS atau koneksi perangkat.',
                            3: 'Deteksi lokasi terlalu lama. Silakan coba lagi.'
                        };

                        locationStatus.textContent = messages[error.code] || 'Lokasi gagal dideteksi. Silakan coba lagi.';
                        btnGeo.disabled = false;
                        btnGeo.removeAttribute('aria-busy');
                    },
                    { timeout: 10000, enableHighAccuracy: true }
                );
            }

            btnGeo.addEventListener('click', detectLocation);

            if (navigator.permissions?.query) {
                navigator.permissions.query({ name: 'geolocation' })
                    .then(permission => {
                        if (permission.state === 'granted' || localStorage.getItem('igc-location-enabled') === 'true') {
                            detectLocation();
                        }
                    })
                    .catch(error => {
                        console.warn('Status izin lokasi tidak dapat diperiksa:', error);
                    });
            } else if (localStorage.getItem('igc-location-enabled') === 'true') {
                detectLocation();
            }
        }
});

