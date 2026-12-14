"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  MosqueEvent,
  PrayerTimesResult,
  TreasuryEntry,
  TreasurySummary,
} from "@/types/amanah";
import type { ShariaReference } from "@/lib/sharia/policyEngine";
import {
  EVENT_CATEGORY_LABELS,
  formatDateId,
  formatRupiah,
  TREASURY_CATEGORY_LABELS,
} from "@/lib/mosque/formatters";

interface PublicConsoleProps {
  mosqueName: string;
  prayerTimes: PrayerTimesResult | null;
  cities: Array<{ id: string; city: string; province: string }>;
  selectedCity: string;
  onChangeCity: (cityId: string) => void;
  events: MosqueEvent[];
  treasurySummary: TreasurySummary | null;
  treasuryEntries: TreasuryEntry[];
  shariaReferences: ShariaReference[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: "vault" | "sovereignty" | "audit") => void;
}

function parseMinutes(timeStr: string): number {
  const hhmm = timeStr.split(" ")[0] || "00:00";
  const [hh, mm] = hhmm.split(":").map(Number);
  return (hh || 0) * 60 + (mm || 0);
}

function formatRemaining(minutesLeft: number): string {
  const hrs = Math.floor(minutesLeft / 60);
  const mins = minutesLeft % 60;
  if (hrs <= 0) return `${mins} menit lagi`;
  if (mins === 0) return `${hrs} jam lagi`;
  return `${hrs} jam ${mins} menit lagi`;
}

function getNextPrayerInfo(
  times: PrayerTimesResult["times"],
  nowMinutes: number
): {
  key: keyof PrayerTimesResult["times"];
  label: string;
  time: string;
  remainingText: string;
} {
  const ordered: Array<{ key: keyof PrayerTimesResult["times"]; label: string }> = [
    { key: "subuh", label: "Subuh" },
    { key: "dzuhur", label: "Dzuhur" },
    { key: "ashar", label: "Ashar" },
    { key: "maghrib", label: "Maghrib" },
    { key: "isya", label: "Isya" },
  ];

  for (const item of ordered) {
    const targetMin = parseMinutes(times[item.key]);
    if (targetMin > nowMinutes) {
      return {
        key: item.key,
        label: item.label,
        time: times[item.key],
        remainingText: formatRemaining(targetMin - nowMinutes),
      };
    }
  }

  const tomorrowSubuhMin = parseMinutes(times.subuh) + 24 * 60;
  return {
    key: "subuh",
    label: "Subuh",
    time: times.subuh,
    remainingText: formatRemaining(tomorrowSubuhMin - nowMinutes),
  };
}

export default function PublicConsole({
  mosqueName,
  prayerTimes,
  cities,
  selectedCity,
  onChangeCity,
  events,
  treasurySummary,
  treasuryEntries,
  shariaReferences,
  loading,
  error,
  onRetry,
  onNavigateTab,
}: PublicConsoleProps) {
  const [eventQuery, setEventQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("semua");
  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return events.filter((ev) => {
      const matchCategory = categoryFilter === "semua" || ev.category === categoryFilter;
      const matchQuery =
        q.length === 0 ||
        ev.title.toLowerCase().includes(q) ||
        ev.speaker.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q);
      return matchCategory && matchQuery;
    });
  }, [events, eventQuery, categoryFilter]);

  const nextPrayer = useMemo(() => {
    if (!prayerTimes) return null;
    return getNextPrayerInfo(prayerTimes.times, nowMinutes);
  }, [prayerTimes, nowMinutes]);

  if (loading && !prayerTimes) {
    return (
      <div className="loading-state" role="status" aria-live="polite">
        Memuat informasi masjid...
      </div>
    );
  }

  if (error) {
    return (
      <div className="notice-banner notice-error" role="alert">
        <span>{error}</span>
        <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
          Muat Ulang
        </button>
      </div>
    );
  }

  const prayerSlots: Array<{ key: keyof PrayerTimesResult["times"]; label: string }> = [
    { key: "subuh", label: "Subuh" },
    { key: "terbit", label: "Terbit" },
    { key: "dzuhur", label: "Dzuhur" },
    { key: "ashar", label: "Ashar" },
    { key: "maghrib", label: "Maghrib" },
    { key: "isya", label: "Isya" },
  ];

  return (
    <div>
      {prayerTimes && nextPrayer ? (
        <section className="mihrab-band" aria-label="Jadwal shalat dan informasi masjid">
          <div className="mihrab-anchor">
            <div className="mihrab-anchor-top">
              <div>
                <h1 className="mihrab-mosque-title">{mosqueName}</h1>
                <div className="mihrab-eyebrow">Waktu Shalat Berikutnya</div>
              </div>
              <div>
                <label htmlFor="city-preset-select" className="sr-only">
                  Pilih kota jadwal shalat
                </label>
                <select
                  id="city-preset-select"
                  className="hero-select"
                  value={selectedCity}
                  onChange={(ev) => onChangeCity(ev.target.value)}
                  aria-label="Pilih kota jadwal shalat"
                >
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.city}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="mihrab-hero-line">
                <span className="mihrab-hero-name">{nextPrayer.label}</span>
                <span className="mihrab-hero-clock">{nextPrayer.time}</span>
              </div>
              <p className="mihrab-hero-meta" role="status">
                {nextPrayer.remainingText} · {formatDateId(prayerTimes.date)} · Tanpa GPS
              </p>
            </div>
          </div>

          <div className="mihrab-daylight">
            <div className="mihrab-daylight-head">
              <strong>
                Jadwal Hari Ini ({prayerTimes.city}, {prayerTimes.province})
              </strong>
              <span>Kriteria Kemenag RI</span>
            </div>

            <div className="prayer-grid">
              {prayerSlots.map((slot) => {
                const isNext = nextPrayer.key === slot.key;
                const shortClock = prayerTimes.times[slot.key].split(" ")[0];
                return (
                  <div key={slot.key} className={`prayer-slot ${isNext ? "is-next" : ""}`}>
                    <span className="prayer-slot-label">{slot.label}</span>
                    <span className="prayer-slot-time">{shortClock}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      <section className="split-main" aria-label="Agenda dan laporan kas masjid">
        <div className="surface">
          <div className="surface-head">
            <h2>Agenda Masjid</h2>
            <span className="surface-meta">{filteredEvents.length} kegiatan</span>
          </div>

          <div className="filter-bar">
            <label htmlFor="event-search-input" className="sr-only">
              Cari agenda
            </label>
            <input
              id="event-search-input"
              type="search"
              value={eventQuery}
              onChange={(ev) => setEventQuery(ev.target.value)}
              placeholder="Cari kegiatan atau pemateri..."
            />
            <label htmlFor="event-category-filter" className="sr-only">
              Kategori
            </label>
            <select
              id="event-category-filter"
              value={categoryFilter}
              onChange={(ev) => setCategoryFilter(ev.target.value)}
            >
              <option value="semua">Semua</option>
              <option value="kajian">Kajian</option>
              <option value="jumat">Jumat</option>
              <option value="sosial">Sosial</option>
              <option value="remaja">Remaja</option>
            </select>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="empty-state">
              <h3>Tidak ada kegiatan</h3>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                style={{ marginTop: "0.65rem" }}
                onClick={() => {
                  setEventQuery("");
                  setCategoryFilter("semua");
                }}
              >
                Reset Filter
              </button>
            </div>
          ) : (
            <div className="agenda-list">
              {filteredEvents.map((ev) => (
                <article key={ev.id} className="agenda-row">
                  <div>
                    <h3 className="agenda-title">{ev.title}</h3>
                    <div className="agenda-meta">
                      <span className="category-text">{EVENT_CATEGORY_LABELS[ev.category]}</span>
                      <span> · {ev.speaker}</span>
                      <span> · {ev.location}</span>
                    </div>
                  </div>
                  <div className="agenda-when">
                    <span className="agenda-date">{formatDateId(ev.event_date)}</span>
                    <span className="agenda-time">{ev.event_time}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <aside className="surface" aria-labelledby="kas-summary-heading">
          <div className="surface-head">
            <h2 id="kas-summary-heading">Laporan Kas Masjid</h2>
            <span className="surface-meta">Dicatat Bendahara</span>
          </div>

          {treasurySummary ? (
            <div className="saldo-block">
              <span className="saldo-caption">Saldo tercatat</span>
              <div className="saldo-figure">{formatRupiah(treasurySummary.saldo_idr)}</div>
              <div className="flow-inline">
                <span>
                  Masuk{" "}
                  <strong className="amount-in">
                    +{formatRupiah(treasurySummary.total_pemasukan_idr)}
                  </strong>
                </span>
                <span>
                  Keluar{" "}
                  <strong className="amount-out">
                    -{formatRupiah(treasurySummary.total_pengeluaran_idr)}
                  </strong>
                </span>
              </div>
            </div>
          ) : null}

          {treasuryEntries.length === 0 ? (
            <div className="empty-state">
              <h3>Belum ada catatan kas</h3>
            </div>
          ) : (
            <div>
              {treasuryEntries.map((item) => (
                <div key={item.id} className="ledger-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="ledger-desc">{item.description}</div>
                    <div className="ledger-sub">
                      {formatDateId(item.entry_date)} · {TREASURY_CATEGORY_LABELS[item.category]} ·{" "}
                      {item.donor_label}
                    </div>
                  </div>
                  <div
                    className={`mono-nowrap ${item.entry_type === "pemasukan" ? "amount-in" : "amount-out"
                      }`}
                  >
                    {item.entry_type === "pemasukan" ? "+" : "-"}
                    {formatRupiah(item.amount_idr)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </section>

      <section className="utility-bar" aria-label="Layanan pribadi jamaah">
        <span className="surface-meta">Layanan Privasi Jamaah</span>
        <div className="action-row">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => onNavigateTab("vault")}
          >
            Catatan Pribadi
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => onNavigateTab("sovereignty")}
          >
            Data Saya
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => onNavigateTab("audit")}
          >
            Keamanan
          </button>
        </div>
      </section>

      <section aria-label="Dasar Syariat">
        <details className="clean-disclosure" style={{ marginTop: 0 }}>
          <summary>Dasar Syariat &amp; Privasi ({shariaReferences.length} Prinsip)</summary>
          <div className="disclosure-body">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Prinsip</th>
                    <th scope="col">Dalil</th>
                    <th scope="col">Maqashid</th>
                  </tr>
                </thead>
                <tbody>
                  {shariaReferences.map((ref) => (
                    <tr key={ref.code}>
                      <td>
                        <strong>{ref.principle}</strong>
                      </td>
                      <td>{ref.source}</td>
                      <td>{ref.maqashid}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
