import type { PrayerTimesResult } from "@/types/amanah";

export interface CityPreset {
  id: string;
  city: string;
  province: string;
  latitude: number;
  longitude: number;
  timezoneOffsetHours: number;
}

export const PRESET_CITIES: readonly CityPreset[] = [
  {
    id: "bandung",
    city: "Bandung",
    province: "Jawa Barat",
    latitude: -6.9175,
    longitude: 107.6191,
    timezoneOffsetHours: 7,
  },
  {
    id: "jakarta",
    city: "Jakarta",
    province: "DKI Jakarta",
    latitude: -6.2088,
    longitude: 106.8456,
    timezoneOffsetHours: 7,
  },
  {
    id: "yogyakarta",
    city: "Yogyakarta",
    province: "DI Yogyakarta",
    latitude: -7.7956,
    longitude: 110.3695,
    timezoneOffsetHours: 7,
  },
  {
    id: "surabaya",
    city: "Surabaya",
    province: "Jawa Timur",
    latitude: -7.2575,
    longitude: 112.7521,
    timezoneOffsetHours: 7,
  },
  {
    id: "makassar",
    city: "Makassar",
    province: "Sulawesi Selatan",
    latitude: -5.1477,
    longitude: 119.4327,
    timezoneOffsetHours: 8,
  },
  {
    id: "medan",
    city: "Medan",
    province: "Sumatera Utara",
    latitude: 3.5952,
    longitude: 98.6722,
    timezoneOffsetHours: 7,
  },
] as const;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function normalizeAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function julianDate(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
}

function solarCoordinates(jd: number): { declinationDeg: number; equationOfTimeHours: number } {
  const d = jd - 2451545.0;
  const g = normalizeAngle(357.529 + 0.98560028 * d);
  const q = normalizeAngle(280.459 + 0.98564736 * d);
  const l = normalizeAngle(
    q + 1.915 * Math.sin(g * DEG_TO_RAD) + 0.02 * Math.sin(2 * g * DEG_TO_RAD)
  );
  const e = 23.439 - 0.00000036 * d;
  const ra =
    Math.atan2(Math.cos(e * DEG_TO_RAD) * Math.sin(l * DEG_TO_RAD), Math.cos(l * DEG_TO_RAD)) *
    RAD_TO_DEG;
  const raHours = normalizeAngle(ra) / 15;
  const declinationDeg = Math.asin(Math.sin(e * DEG_TO_RAD) * Math.sin(l * DEG_TO_RAD)) * RAD_TO_DEG;
  let eqt = q / 15 - raHours;
  if (eqt > 12) eqt -= 24;
  if (eqt < -12) eqt += 24;
  return { declinationDeg, equationOfTimeHours: eqt };
}

function hourAngleForAltitude(latDeg: number, declDeg: number, altitudeDeg: number): number {
  const num =
    Math.sin(altitudeDeg * DEG_TO_RAD) -
    Math.sin(latDeg * DEG_TO_RAD) * Math.sin(declDeg * DEG_TO_RAD);
  const den = Math.cos(latDeg * DEG_TO_RAD) * Math.cos(declDeg * DEG_TO_RAD);
  const cosH = Math.min(1, Math.max(-1, num / den));
  return (Math.acos(cosH) * RAD_TO_DEG) / 15;
}

function formatHours(hours: number, tzLabel: string): string {
  const wrapped = ((hours % 24) + 24) % 24;
  const totalMinutes = Math.round(wrapped * 60);
  const hh = Math.floor(totalMinutes / 60) % 24;
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")} ${tzLabel}`;
}

// Kemenag RI criteria: Fajr -20 deg, Isha -18 deg, Shafi'i Asr, +2m ihtiyat
export function calculateLocalPrayerTimes(cityId = "bandung", dateInput?: Date): PrayerTimesResult {
  const preset =
    PRESET_CITIES.find((item) => item.id === cityId.toLowerCase()) ?? PRESET_CITIES[0];
  const now = dateInput ?? new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();

  const jd = julianDate(year, month, day) - preset.longitude / (15 * 24);
  const { declinationDeg, equationOfTimeHours } = solarCoordinates(jd);

  const solarNoon = 12 + preset.timezoneOffsetHours - preset.longitude / 15 - equationOfTimeHours;

  const fajrDelta = hourAngleForAltitude(preset.latitude, declinationDeg, -20);
  const sunriseDelta = hourAngleForAltitude(preset.latitude, declinationDeg, -0.833);
  const ishaDelta = hourAngleForAltitude(preset.latitude, declinationDeg, -18);

  const asrShadowAngle =
    Math.atan(1 / (1 + Math.tan(Math.abs(preset.latitude - declinationDeg) * DEG_TO_RAD))) *
    RAD_TO_DEG;
  const asrDelta = hourAngleForAltitude(preset.latitude, declinationDeg, asrShadowAngle);

  const ihtiyatHours = 2 / 60;
  const tzLabel = preset.timezoneOffsetHours === 8 ? "WITA" : "WIB";

  return {
    city: preset.city,
    province: preset.province,
    date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    method: "Kalkulasi Astronomis Lokal (Kriteria Kemenag RI: Subuh 20 deg, Isya 18 deg)",
    privacy_note: "Dihitung lokal dari kota rujukan; tanpa izin GPS dan tanpa panggilan API pihak ketiga.",
    times: {
      subuh: formatHours(solarNoon - fajrDelta + ihtiyatHours, tzLabel),
      terbit: formatHours(solarNoon - sunriseDelta, tzLabel),
      dzuhur: formatHours(solarNoon + ihtiyatHours, tzLabel),
      ashar: formatHours(solarNoon + asrDelta + ihtiyatHours, tzLabel),
      maghrib: formatHours(solarNoon + sunriseDelta + ihtiyatHours, tzLabel),
      isya: formatHours(solarNoon + ishaDelta + ihtiyatHours, tzLabel),
    },
  };
}
