const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const WIKI_URL = 'https://ru.wikipedia.org/w/api.php';
const REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

const $ = id => document.getElementById(id);
let unit = 'celsius';
let lastCity = null;

const CODES = {
  0:['☀️','Ясно'],1:['🌤','Преимущественно ясно'],2:['⛅','Переменная облачность'],3:['☁️','Пасмурно'],
  45:['🌫','Туман'],48:['🌫','Изморозь'],51:['🌦','Морось'],53:['🌦','Морось'],55:['🌦','Сильная морось'],
  61:['🌧','Небольшой дождь'],63:['🌧','Дождь'],65:['🌧','Сильный дождь'],
  71:['🌨','Небольшой снег'],73:['🌨','Снег'],75:['❄️','Сильный снег'],
  80:['🌧','Ливень'],81:['🌧','Ливень'],82:['⛈','Сильный ливень'],95:['⛈','Гроза'],96:['⛈','Гроза с градом'],99:['⛈','Гроза с градом']
};
const info = c => CODES[c] || ['❓','Неизвестно'];

async function search() {
  const name = $('city').value.trim();
  if (!name) return setStatus('Введите название города');
  setStatus('Загрузка...');
  try {
    const g = await (await fetch(`${GEO_URL}?name=${encodeURIComponent(name)}&count=1&language=ru`)).json();
    if (!g.results) return setStatus('Город не найден');
    lastCity = g.results[0];
    await loadWeather();
  } catch (e) {
    setStatus('Ошибка сети. Проверьте подключение.');
  }
}

function locate() {
  if (!navigator.geolocation) return setStatus('Геолокация не поддерживается браузером');
  setStatus('Определяем местоположение...');
  navigator.geolocation.getCurrentPosition(async pos => {
    const { latitude, longitude } = pos.coords;
    let name = 'Моё местоположение', country = '';
    try {
      const r = await (await fetch(`${REVERSE_URL}?latitude=${latitude}&longitude=${longitude}&localityLanguage=ru`)).json();
      name = r.city || r.locality || name;
      country = r.countryName || '';
    } catch (e) { /* не удалось узнать название — покажем «Моё местоположение» */ }
    lastCity = { latitude, longitude, name, country };
    try {
      await loadWeather();
    } catch (e) {
      setStatus('Ошибка сети. Проверьте подключение.');
    }
  }, err => {
    setStatus(err.code === 1 ? 'Доступ к геолокации запрещён' : 'Не удалось определить местоположение');
  }, { timeout: 10000, maximumAge: 300000 });
}

const sym = () => unit === 'celsius' ? '°C' : '°F';
const uvLabel = v => v < 3 ? 'Низкий' : v < 6 ? 'Умеренный' : v < 8 ? 'Высокий' : v < 11 ? 'Очень высокий' : 'Экстремальный';
const aqLabel = n => n <= 3 ? 'Низкий' : n <= 6 ? 'Умеренный' : n <= 9 ? 'Высокий' : 'Очень высокий';
const hm = t => t ? t.slice(11, 16) : '—';
let days = null;

async function loadWeather() {
  const { latitude, longitude, name, country } = lastCity;
  const url = `${WEATHER_URL}?latitude=${latitude}&longitude=${longitude}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max` +
    `&timezone=auto&forecast_days=7&temperature_unit=${unit}`;
  const d = await (await fetch(url)).json();
  let a = null;
  try {
    a = (await (await fetch(`${AIR_URL}?latitude=${latitude}&longitude=${longitude}&current=european_aqi,pm2_5,pm10`)).json()).current;
  } catch (e) { /* без данных о воздухе */ }

  days = d.daily;
  const c = d.current, [ic, text] = info(c.weather_code);
  $('icon').textContent = ic;
  $('temp').textContent = Math.round(c.temperature_2m) + sym();
  $('desc').textContent = text;
  $('hum').textContent = c.relative_humidity_2m + '%';
  $('wind').textContent = c.wind_speed_10m + ' км/ч';
  $('place').textContent = [name, country].filter(Boolean).join(', ');
  $('forecast').innerHTML = days.time.map((t, i) => {
    const w = new Date(t + 'T12:00').toLocaleDateString('ru-RU', { weekday: 'short' });
    return `<div class="pill"><span>${Math.round(days.temperature_2m_max[i])}${sym()}</span><i>${info(days.weather_code[i])[0]}</i><span>${w[0].toUpperCase() + w.slice(1)}</span></div>`;
  }).join('');
  show(0);

  if (a && a.european_aqi != null) {
    const n = Math.min(10, Math.max(1, Math.ceil(a.european_aqi / 10)));
    $('aq').textContent = `${n} — ${aqLabel(n)} риск`;
    $('aqBar').style.setProperty('--p', n * 10 + '%');
    $('aqMore').textContent = `PM2.5: ${a.pm2_5} · PM10: ${a.pm10} мкг/м³`;
  } else {
    $('aq').textContent = 'Нет данных';
    $('aqBar').style.setProperty('--p', '0%');
    $('aqMore').textContent = '';
  }
  renderFavs();
  if (name !== imgFor) { imgFor = name; loadImage(name); }
  setStatus('');
}

function show(i) {
  $('range').textContent = `Макс: ${Math.round(days.temperature_2m_max[i])}°   Мин: ${Math.round(days.temperature_2m_min[i])}°`;
  $('sunrise').textContent = hm(days.sunrise[i]);
  $('sunset').textContent = 'Закат: ' + hm(days.sunset[i]);
  const uv = Math.round(days.uv_index_max[i] || 0);
  $('uv').textContent = uv;
  $('uvText').textContent = uvLabel(uv);
  tip(i);
  [...$('forecast').children].forEach((el, k) => el.classList.toggle('on', k === i));
}

function setStatus(m) { $('status').textContent = m; }

/* --- Совет: что надеть и брать ли зонт --- */
const toC = v => unit === 'celsius' ? v : (v - 32) * 5 / 9;
function tip(i) {
  const t = toC((days.temperature_2m_max[i] + days.temperature_2m_min[i]) / 2);
  const code = days.weather_code[i], p = days.precipitation_probability_max[i] || 0;
  const wear = t < -10 ? 'Очень холодно: пуховик, шапка, шарф и перчатки.'
    : t < 0 ? 'Мороз: тёплая куртка, шапка и перчатки.'
    : t < 10 ? 'Прохладно: куртка и закрытая обувь.'
    : t < 18 ? 'Свежо: лёгкая куртка или свитер.'
    : t < 25 ? 'Комфортно: футболка и лёгкие брюки или джинсы.'
    : 'Жарко: лёгкая одежда, головной убор и вода.';
  const rain = p >= 50 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  const snow = [71, 73, 75, 77, 85, 86].includes(code);
  const wet = rain ? '☂️ Возьмите зонт.' : snow ? '❄️ Будет снег — нужна непромокаемая обувь.'
    : p >= 30 ? '☂️ Зонт лучше взять на всякий случай.' : '😎 Зонт не нужен.';
  const uv = Math.round(days.uv_index_max[i] || 0);
  $('tip').textContent = `${wear} ${wet}` + (uv >= 6 ? ' Нужны солнцезащитные очки и крем с SPF.' : '');
}

/* --- Избранное --- */
const FKEY = 'weather-favs';
const loadFavs = () => { try { return JSON.parse(localStorage.getItem(FKEY)) || []; } catch (e) { return []; } };
const saveFavs = f => { try { localStorage.setItem(FKEY, JSON.stringify(f)); } catch (e) {} };
const sameCity = (a, b) => Math.abs(a.latitude - b.latitude) < 0.01 && Math.abs(a.longitude - b.longitude) < 0.01;

function renderFavs() {
  const favs = loadFavs();
  const on = !!lastCity && favs.some(f => sameCity(f, lastCity));
  $('favBtn').textContent = on ? '★ В избранном' : '☆ В избранное';
  $('favBtn').classList.toggle('on', on);
  $('favs').replaceChildren(...favs.map((f, i) => {
    const chip = document.createElement('span');
    chip.className = 'chip'; chip.dataset.i = i; chip.textContent = f.name;
    const x = document.createElement('b');
    x.dataset.x = i; x.title = 'Убрать'; x.textContent = '×';
    chip.append(x);
    return chip;
  }));
}

/* --- Фото города (Википедия) --- */
let imgFor = null, imgTok = 0;
async function loadImage(name) {
  const my = ++imgTok, img = $('cityImg');
  img.hidden = true;
  if (!name || name === 'Моё местоположение') return;
  try {
    const r = await (await fetch(`${WIKI_URL}?action=query&prop=pageimages&pithumbsize=900&redirects=1&format=json&origin=*&titles=${encodeURIComponent(name)}`)).json();
    const p = Object.values(r.query.pages)[0];
    if (my === imgTok && p.thumbnail) { img.alt = name; img.src = p.thumbnail.source; }
  } catch (e) { /* без фото */ }
}

$('forecast').addEventListener('click', e => {
  const p = e.target.closest('.pill');
  if (p) show([...p.parentNode.children].indexOf(p));
});
const slide = k => () => $('forecast').scrollBy({ left: k * $('forecast').clientWidth, behavior: 'smooth' });
$('prev').addEventListener('click', slide(-1));
$('next').addEventListener('click', slide(1));
$('moreBtn').addEventListener('click', () => { $('aqMore').hidden = !$('aqMore').hidden; });

$('searchBtn').addEventListener('click', search);
$('locBtn').addEventListener('click', locate);
$('city').addEventListener('keydown', e => e.key === 'Enter' && search());
$('unitBtn').addEventListener('click', async () => {
  unit = unit === 'celsius' ? 'fahrenheit' : 'celsius';
  $('unitBtn').textContent = unit === 'celsius' ? '°C' : '°F';
  if (lastCity) await loadWeather();
});

$('cityImg').addEventListener('load', e => { e.target.hidden = false; });
$('favBtn').addEventListener('click', () => {
  if (!lastCity) return;
  let favs = loadFavs();
  if (favs.some(f => sameCity(f, lastCity))) favs = favs.filter(f => !sameCity(f, lastCity));
  else favs.push({ name: lastCity.name, country: lastCity.country || '', latitude: lastCity.latitude, longitude: lastCity.longitude });
  saveFavs(favs);
  renderFavs();
});
$('favs').addEventListener('click', async e => {
  const favs = loadFavs();
  if (e.target.dataset.x !== undefined) { favs.splice(+e.target.dataset.x, 1); saveFavs(favs); return renderFavs(); }
  const chip = e.target.closest('.chip');
  if (!chip) return;
  lastCity = favs[+chip.dataset.i];
  setStatus('Загрузка...');
  try { await loadWeather(); } catch (err) { setStatus('Ошибка сети. Проверьте подключение.'); }
});
renderFavs();

$('city').value = 'Bishkek';
search();
