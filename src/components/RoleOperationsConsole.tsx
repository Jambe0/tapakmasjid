"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AccountPublic,
  EventCategory,
  MosqueEvent,
  StorageMode,
  TreasuryCategory,
  TreasuryEntryType,
  UserRole,
} from "@/types/amanah";
import { formatDateId, ROLE_LABELS } from "@/lib/mosque/formatters";

interface RbacRow {
  action: string;
  description: string;
  jamaah: boolean;
  takmir: boolean;
  bendahara: boolean;
  auditor_syariah: boolean;
}

interface RoleOperationsConsoleProps {
  account: AccountPublic | null;
  evaluatorMode: boolean;
  storageMode: StorageMode;
  events: MosqueEvent[];
  rbacMatrix: RbacRow[];
  onOpenAuth: () => void;
  onQuickSwitchRole: (pseudonym: string) => void;
  onDataMutated: () => Promise<void>;
}

export default function RoleOperationsConsole({
  account,
  evaluatorMode,
  storageMode,
  events,
  rbacMatrix,
  onOpenAuth,
  onQuickSwitchRole,
  onDataMutated,
}: RoleOperationsConsoleProps) {
  const [evTitle, setEvTitle] = useState("");
  const [evCategory, setEvCategory] = useState<EventCategory>("kajian");
  const [evSpeaker, setEvSpeaker] = useState("");
  const [evDate, setEvDate] = useState(new Date().toISOString().slice(0, 10));
  const [evTime, setEvTime] = useState("18:30 WIB");
  const [evLocation, setEvLocation] = useState("Ruang Utama");
  const [evNotes, setEvNotes] = useState("");

  const [trType, setTrType] = useState<TreasuryEntryType>("pemasukan");
  const [trCategory, setTrCategory] = useState<TreasuryCategory>("infaq_jumat");
  const [trAmount, setTrAmount] = useState("500000");
  const [trDesc, setTrDesc] = useState("");
  const [trDonor, setTrDonor] = useState("Hamba Allah (Anonim)");
  const [trDate, setTrDate] = useState(new Date().toISOString().slice(0, 10));

  const [managedAccounts, setManagedAccounts] = useState<AccountPublic[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountSearch, setAccountSearch] = useState("");
  const [draftRoles, setDraftRoles] = useState<Record<string, UserRole>>({});
  const [savingRoleId, setSavingRoleId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  const loadManagedAccounts = useCallback(async () => {
    if (account?.role !== "takmir") {
      setManagedAccounts([]);
      return;
    }
    setLoadingAccounts(true);
    try {
      const res = await fetch("/api/stewards/roles");
      const data = await res.json();
      if (!res.ok) {
        return;
      }
      const list = (data.accounts as AccountPublic[]) ?? [];
      setManagedAccounts(list);
      const nextDrafts: Record<string, UserRole> = {};
      for (const item of list) {
        nextDrafts[item.id] = item.role;
      }
      setDraftRoles(nextDrafts);
    } finally {
      setLoadingAccounts(false);
    }
  }, [account?.role]);

  useEffect(() => {
    void loadManagedAccounts();
  }, [loadManagedAccounts]);

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (!q) return managedAccounts;
    return managedAccounts.filter(
      (item) =>
        item.pseudonym.toLowerCase().includes(q) ||
        ROLE_LABELS[item.role].toLowerCase().includes(q)
    );
  }, [managedAccounts, accountSearch]);

  function fillSampleEvent() {
    setEvTitle("Bincang Sore: Merawat Masjid Ramah Lansia dan Anak");
    setEvCategory("kajian");
    setEvSpeaker("Ust. Hendra Wijaya");
    setEvTime("15:45 WIB");
    setEvLocation("Serambi Timur");
    setEvNotes("Terbuka untuk seluruh warga.");
  }

  function fillSampleTreasury() {
    setTrType("pemasukan");
    setTrCategory("kotak_amal");
    setTrAmount("635000");
    setTrDesc("Kotak amal kajian ba'da Subuh Ahad");
    setTrDonor("Jamaah Subuh (Anonim)");
  }

  async function handleCreateEvent(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: evTitle,
          category: evCategory,
          speaker: evSpeaker,
          event_date: evDate,
          event_time: evTime,
          location: evLocation,
          notes: evNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ kind: "error", text: data.error || "Gagal menerbitkan agenda." });
        return;
      }
      setEvTitle("");
      setEvSpeaker("");
      setEvNotes("");
      setFeedback({ kind: "success", text: "Agenda berhasil diterbitkan." });
      await onDataMutated();
    } catch {
      setFeedback({ kind: "error", text: "Koneksi terganggu." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEvent(id: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/events/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ kind: "error", text: data.error || "Gagal menghapus agenda." });
        return;
      }
      setFeedback({ kind: "success", text: "Agenda dihapus." });
      await onDataMutated();
    } catch {
      setFeedback({ kind: "error", text: "Koneksi terganggu." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAccountRole(target: AccountPublic) {
    const nextRole = draftRoles[target.id] ?? target.role;
    if (nextRole === target.role) return;

    setSavingRoleId(target.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/stewards/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account_id: target.id, role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ kind: "error", text: data.error || "Gagal mengubah peran." });
        return;
      }
      setFeedback({
        kind: "success",
        text: `Peran ${target.pseudonym} diperbarui menjadi ${ROLE_LABELS[nextRole]}.`,
      });
      await loadManagedAccounts();
    } catch {
      setFeedback({ kind: "error", text: "Koneksi terganggu." });
    } finally {
      setSavingRoleId(null);
    }
  }

  async function handleCreateTreasury(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/treasury", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_type: trType,
          category: trCategory,
          amount_idr: Number(trAmount),
          description: trDesc,
          donor_label: trDonor,
          entry_date: trDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ kind: "error", text: data.error || "Gagal menyimpan kas." });
        return;
      }
      setTrDesc("");
      setFeedback({ kind: "success", text: "Catatan kas berhasil disimpan." });
      await onDataMutated();
    } catch {
      setFeedback({ kind: "error", text: "Koneksi terganggu." });
    } finally {
      setBusy(false);
    }
  }

  async function testUnauthorizedBoundary(target: "events" | "treasury") {
    setBusy(true);
    setFeedback(null);
    try {
      const endpoint = target === "events" ? "/api/events" : "/api/treasury";
      const samplePayload =
        target === "events"
          ? {
              title: "Uji Batas Akses",
              category: "kajian",
              speaker: "Penguji",
              event_date: evDate,
              event_time: "19:00 WIB",
              location: "Ruang Uji",
            }
          : {
              entry_type: "pemasukan",
              category: "infaq_jumat",
              amount_idr: 100000,
              description: "Uji Batas Akses Kas",
              donor_label: "Hamba Allah (Anonim)",
              entry_date: trDate,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(samplePayload),
      });
      const data = await res.json();
      if (res.status === 403 || res.status === 401) {
        setFeedback({
          kind: "success",
          text: evaluatorMode
            ? `Akses lintas peran ditolak (HTTP ${res.status}) dan tercatat di log audit.`
            : "Akses ditolak karena bukan wewenang peran Anda.",
        });
      } else {
        setFeedback({
          kind: "error",
          text: data.error || "Permintaan diizinkan oleh peran aktif Anda.",
        });
      }
    } catch {
      setFeedback({ kind: "error", text: "Gagal menjalankan uji." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Pengurus Masjid</h1>
          <p className="page-sub">
            {account
              ? `Masuk sebagai ${ROLE_LABELS[account.role]}`
              : "Khusus Takmir (agenda & penetapan pengurus) dan Bendahara (laporan kas)."}
          </p>
        </div>
        {!account ? (
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            Masuk Pengurus
          </button>
        ) : null}
      </header>

      {feedback ? (
        <div
          className={`notice-banner ${feedback.kind === "error" ? "notice-error" : ""}`}
          role="status"
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setFeedback(null)}
          >
            Tutup
          </button>
        </div>
      ) : null}

      <div className="split-equal">
        <section className="surface" aria-labelledby="takmir-heading">
          <div className="surface-head">
            <h2 id="takmir-heading">Kelola Agenda</h2>
            {account?.role === "takmir" ? (
              evaluatorMode ? (
                <button type="button" className="btn btn-ghost btn-small" onClick={fillSampleEvent}>
                  Isi Contoh
                </button>
              ) : (
                <span className="status-text is-ok">Aktif · Takmir</span>
              )
            ) : (
              <span className="surface-meta">Khusus Takmir</span>
            )}
          </div>

          {account?.role === "takmir" ? (
            <>
              <form className="form-stack" onSubmit={handleCreateEvent}>
                <div className="field">
                  <label htmlFor="ev-title">Judul</label>
                  <input
                    id="ev-title"
                    type="text"
                    value={evTitle}
                    onChange={(ev) => setEvTitle(ev.target.value)}
                    placeholder="Judul kegiatan"
                    required
                  />
                </div>
                <div className="form-row">
                  <div className="field">
                    <label htmlFor="ev-category">Kategori</label>
                    <select
                      id="ev-category"
                      value={evCategory}
                      onChange={(ev) => setEvCategory(ev.target.value as EventCategory)}
                    >
                      <option value="kajian">Kajian</option>
                      <option value="jumat">Jumat</option>
                      <option value="sosial">Sosial</option>
                      <option value="remaja">Remaja</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ev-speaker">Pemateri</label>
                    <input
                      id="ev-speaker"
                      type="text"
                      value={evSpeaker}
                      onChange={(ev) => setEvSpeaker(ev.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="field">
                    <label htmlFor="ev-date">Tanggal</label>
                    <input
                      id="ev-date"
                      type="date"
                      value={evDate}
                      onChange={(ev) => setEvDate(ev.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ev-time">Jam</label>
                    <input
                      id="ev-time"
                      type="text"
                      value={evTime}
                      onChange={(ev) => setEvTime(ev.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="ev-location">Lokasi</label>
                  <input
                    id="ev-location"
                    type="text"
                    value={evLocation}
                    onChange={(ev) => setEvLocation(ev.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="ev-notes">Catatan (Opsional)</label>
                  <input
                    id="ev-notes"
                    type="text"
                    value={evNotes}
                    onChange={(ev) => setEvNotes(ev.target.value)}
                    placeholder="Keterangan singkat"
                  />
                </div>
                <div>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    {busy ? "Menyimpan..." : "Terbitkan Agenda"}
                  </button>
                </div>
              </form>

              {events.length > 0 ? (
                <div className="manage-list">
                  {events.map((ev) => (
                    <div key={ev.id} className="manage-row">
                      <span>
                        {formatDateId(ev.event_date)} · {ev.title}
                      </span>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-small"
                        onClick={() => handleDeleteEvent(ev.id)}
                        disabled={busy}
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <div>
              <p className="field-hint" style={{ marginBottom: "0.9rem" }}>
                Hanya pengurus Takmir yang dapat mengelola agenda dan menetapkan peran pengurus.
              </p>
              <div className="action-row">
                {evaluatorMode && storageMode === "local_sandbox" ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => onQuickSwitchRole("takmir_amanah")}
                  >
                    Pakai Akun Takmir
                  </button>
                ) : !account ? (
                  <button type="button" className="btn btn-secondary btn-small" onClick={onOpenAuth}>
                    Masuk sebagai Takmir
                  </button>
                ) : null}
                {evaluatorMode ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    disabled={busy}
                    onClick={() => testUnauthorizedBoundary("events")}
                  >
                    Uji Tolak Akses (403)
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </section>

        <section className="surface" aria-labelledby="bendahara-heading">
          <div className="surface-head">
            <h2 id="bendahara-heading">Catat Laporan Kas</h2>
            {account?.role === "bendahara" ? (
              evaluatorMode ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={fillSampleTreasury}
                >
                  Isi Contoh
                </button>
              ) : (
                <span className="status-text is-ok">Aktif · Bendahara</span>
              )
            ) : (
              <span className="surface-meta">Khusus Bendahara</span>
            )}
          </div>

          {account?.role === "bendahara" ? (
            <form className="form-stack" onSubmit={handleCreateTreasury}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="tr-type">Jenis</label>
                  <select
                    id="tr-type"
                    value={trType}
                    onChange={(ev) => setTrType(ev.target.value as TreasuryEntryType)}
                  >
                    <option value="pemasukan">Pemasukan</option>
                    <option value="pengeluaran">Pengeluaran</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="tr-category">Kategori</label>
                  <select
                    id="tr-category"
                    value={trCategory}
                    onChange={(ev) => setTrCategory(ev.target.value as TreasuryCategory)}
                  >
                    <option value="infaq_jumat">Infaq Jumat</option>
                    <option value="kotak_amal">Kotak Amal</option>
                    <option value="wakaf_fasilitas">Wakaf Fasilitas</option>
                    <option value="operasional_listrik_air">Listrik & Air</option>
                    <option value="santunan_yatim">Santunan Yatim</option>
                    <option value="pendidikan_tpa">Pendidikan TPA</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="tr-amount">Nominal (Rp)</label>
                  <input
                    id="tr-amount"
                    type="number"
                    min={1000}
                    step={1000}
                    value={trAmount}
                    onChange={(ev) => setTrAmount(ev.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="tr-date">Tanggal</label>
                  <input
                    id="tr-date"
                    type="date"
                    value={trDate}
                    onChange={(ev) => setTrDate(ev.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="tr-desc">Keterangan</label>
                <input
                  id="tr-desc"
                  type="text"
                  value={trDesc}
                  onChange={(ev) => setTrDesc(ev.target.value)}
                  placeholder="Contoh: Kotak infaq Jumat pekan ini"
                  required
                />
              </div>

              {trType === "pemasukan" ? (
                <div className="field">
                  <label htmlFor="tr-donor">Label Donatur</label>
                  <input
                    id="tr-donor"
                    type="text"
                    value={trDonor}
                    onChange={(ev) => setTrDonor(ev.target.value)}
                  />
                </div>
              ) : null}

              <div>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? "Menyimpan..." : "Simpan Laporan Kas"}
                </button>
              </div>
            </form>
          ) : (
            <div>
              <p className="field-hint" style={{ marginBottom: "0.9rem" }}>
                Hanya Bendahara yang dapat mencatat pemasukan dan pengeluaran kas masjid.
              </p>
              <div className="action-row">
                {evaluatorMode && storageMode === "local_sandbox" ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => onQuickSwitchRole("bendahara_amanah")}
                  >
                    Pakai Akun Bendahara
                  </button>
                ) : !account ? (
                  <button type="button" className="btn btn-secondary btn-small" onClick={onOpenAuth}>
                    Masuk sebagai Bendahara
                  </button>
                ) : null}
                {evaluatorMode ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    disabled={busy}
                    onClick={() => testUnauthorizedBoundary("treasury")}
                  >
                    Uji Tolak Akses (403)
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </section>
      </div>

      {account?.role === "takmir" ? (
        <section className="surface section-band" aria-labelledby="steward-roles-heading">
          <div className="surface-head">
            <div>
              <h2 id="steward-roles-heading">Kelola Peran Pengurus</h2>
              <p className="field-hint" style={{ marginTop: "0.2rem" }}>
                Angkat akun jamaah yang sudah terdaftar menjadi Takmir, Bendahara, atau Pengawas.
              </p>
            </div>
            <span className="surface-meta">{managedAccounts.length} akun</span>
          </div>

          <div className="filter-bar">
            <label htmlFor="steward-search-input" className="sr-only">
              Cari nama panggilan akun
            </label>
            <input
              id="steward-search-input"
              type="search"
              value={accountSearch}
              onChange={(ev) => setAccountSearch(ev.target.value)}
              placeholder="Cari nama panggilan..."
            />
          </div>

          {loadingAccounts && managedAccounts.length === 0 ? (
            <div className="loading-state" role="status">
              Memuat daftar akun...
            </div>
          ) : filteredAccounts.length === 0 ? (
            <div className="empty-state">
              <h3>Tidak ada akun yang cocok</h3>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Nama Panggilan</th>
                    <th scope="col">Peran Saat Ini</th>
                    <th scope="col">Ubah Peran</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAccounts.map((item) => {
                    const isSelf = item.id === account.id;
                    const draft = draftRoles[item.id] ?? item.role;
                    const unchanged = draft === item.role;
                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.pseudonym}</strong>
                          {isSelf ? <div className="field-hint">Akun Anda</div> : null}
                        </td>
                        <td>
                          <span
                            className={
                              item.role === "jamaah" ? "status-text" : "status-text is-ok"
                            }
                          >
                            {ROLE_LABELS[item.role]}
                          </span>
                        </td>
                        <td>
                          {isSelf ? (
                            <span className="field-hint">Takmir aktif</span>
                          ) : (
                            <div className="action-row">
                              <label htmlFor={`role-select-${item.id}`} className="sr-only">
                                Peran untuk {item.pseudonym}
                              </label>
                              <select
                                id={`role-select-${item.id}`}
                                value={draft}
                                style={{ width: "auto", minWidth: "135px" }}
                                disabled={savingRoleId === item.id}
                                onChange={(ev) =>
                                  setDraftRoles((prev) => ({
                                    ...prev,
                                    [item.id]: ev.target.value as UserRole,
                                  }))
                                }
                              >
                                <option value="jamaah">Jamaah</option>
                                <option value="takmir">Takmir</option>
                                <option value="bendahara">Bendahara</option>
                                <option value="auditor_syariah">Pengawas</option>
                              </select>
                              <button
                                type="button"
                                className="btn btn-secondary btn-small"
                                disabled={unchanged || savingRoleId === item.id}
                                onClick={() => void handleSaveAccountRole(item)}
                              >
                                {savingRoleId === item.id ? "Menyimpan..." : "Simpan"}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <section aria-labelledby="rbac-matrix-heading">
        <details className="clean-disclosure" open={evaluatorMode}>
          <summary>Pembagian Tugas &amp; Wewenang Pengurus</summary>
          <div className="disclosure-body">
            <h2 id="rbac-matrix-heading" className="sr-only">
              Pembagian Wewenang Peran
            </h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Fitur</th>
                    <th scope="col">Jamaah</th>
                    <th scope="col">Takmir</th>
                    <th scope="col">Bendahara</th>
                    <th scope="col">Pengawas</th>
                  </tr>
                </thead>
                <tbody>
                  {rbacMatrix.map((row) => (
                    <tr key={row.action}>
                      <td>{row.description}</td>
                      <td>
                        <span className={row.jamaah ? "status-text is-ok" : "status-text"}>
                          {row.jamaah ? "Boleh" : "Terkunci"}
                        </span>
                      </td>
                      <td>
                        <span className={row.takmir ? "status-text is-ok" : "status-text"}>
                          {row.takmir ? "Boleh" : "Terkunci"}
                        </span>
                      </td>
                      <td>
                        <span className={row.bendahara ? "status-text is-ok" : "status-text"}>
                          {row.bendahara ? "Boleh" : "Terkunci"}
                        </span>
                      </td>
                      <td>
                        <span
                          className={row.auditor_syariah ? "status-text is-ok" : "status-text"}
                        >
                          {row.auditor_syariah ? "Boleh" : "Terkunci"}
                        </span>
                      </td>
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
