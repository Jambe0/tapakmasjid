"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountPublic, AuditChainVerification, AuditLogEntry } from "@/types/amanah";
import {
  formatActorName,
  formatActorRole,
  formatAuditAction,
  formatAuditDecision,
  formatDateTimeId,
} from "@/lib/mosque/formatters";

interface AuditTajassusConsoleProps {
  account: AccountPublic | null;
  evaluatorMode: boolean;
}

const SCENARIO_PROBES: Array<{
  id: string;
  title: string;
  meta: string;
  buttonLabel: string;
  payload: string;
}> = [
  {
    id: "tajassus_nik_gps",
    title: "Kirim Nomor KTP & Lokasi GPS",
    meta: "Otomatis ditolak sistem",
    buttonLabel: "Coba Uji",
    payload: JSON.stringify(
      {
        pseudonym: "uji_privasi",
        nik: "3273010101010001",
        latitude: -6.9175,
        longitude: 107.6191,
        imei: "356938035643809",
      },
      null,
      2
    ),
  },
  {
    id: "tajassus_tracker",
    title: "Kirim Data Pelacak Perangkat",
    meta: "Otomatis ditolak sistem",
    buttonLabel: "Coba Uji",
    payload: JSON.stringify(
      {
        action: "kunjungan_agenda",
        device_fingerprint: "fp_98a7bc45",
        mac_address: "00:1A:2B:3C:4D:5E",
        fbclid: "IwAR0sample",
      },
      null,
      2
    ),
  },
  {
    id: "clean_payload",
    title: "Kirim Data Biasa Tanpa Pelacak",
    meta: "Diizinkan masuk",
    buttonLabel: "Coba Uji",
    payload: JSON.stringify(
      {
        pseudonym: "jamaah_bandung",
        city_preset: "bandung",
        consent_version: "amanah-v1.0",
      },
      null,
      2
    ),
  },
];

function decisionClassName(decision: AuditLogEntry["decision"]): string {
  switch (decision) {
    case "ALLOW":
      return "status-text is-ok";
    case "DENY":
    case "BLOCK_TAJASSUS":
      return "status-text is-blocked";
    case "ERASE":
      return "status-text is-accent";
    default:
      return "status-text";
  }
}

export default function AuditTajassusConsole({
  account,
  evaluatorMode,
}: AuditTajassusConsoleProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [scope, setScope] = useState<string>("public_summary");
  const [chainStatus, setChainStatus] = useState<AuditChainVerification | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [probeJson, setProbeJson] = useState(SCENARIO_PROBES[0].payload);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    status: number;
    passed: boolean;
    summary: string;
    body: Record<string, unknown>;
  } | null>(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/audit");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memuat catatan keamanan.");
        return;
      }
      setLogs(data.logs as AuditLogEntry[]);
      setScope(data.scope as string);
      setChainStatus(data.chain_verification as AuditChainVerification);
    } catch {
      setError("Koneksi terganggu.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAudit();
  }, [account, loadAudit]);

  async function handleVerifyChain() {
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch("/api/audit/verify");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Pemeriksaan gagal.");
        return;
      }
      setChainStatus(data.verification as AuditChainVerification);
      await loadAudit();
    } catch {
      setError("Koneksi terganggu.");
    } finally {
      setVerifying(false);
    }
  }

  async function executeProbe(jsonText: string) {
    setProbing(true);
    setProbeResult(null);
    setError(null);
    try {
      JSON.parse(jsonText);
    } catch {
      setError("Format data uji tidak valid.");
      setProbing(false);
      return;
    }

    try {
      const res = await fetch("/api/privacy/tajassus-probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: jsonText,
      });
      const body = (await res.json()) as Record<string, unknown>;
      const summary = res.ok
        ? "Data aman tanpa pelacak, diizinkan masuk."
        : "Perlindungan bekerja: data sensitif atau pelacak otomatis ditolak tanpa disimpan.";

      setProbeResult({
        status: res.status,
        passed: res.ok,
        summary,
        body,
      });
      await loadAudit();
    } catch {
      setError("Uji perlindungan gagal.");
    } finally {
      setProbing(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Keamanan Privasi</h1>
          <p className="page-sub">Bukti perlindungan anti-pelacakan dan keaslian catatan.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleVerifyChain}
          disabled={verifying}
        >
          {verifying ? "Memeriksa..." : "Periksa Keaslian Catatan"}
        </button>
      </header>

      {error ? (
        <div className="notice-banner notice-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={loadAudit}>
            Muat Ulang
          </button>
        </div>
      ) : null}

      <div className="split-main">
        <section className="surface" aria-labelledby="probe-heading">
          <div className="surface-head">
            <h2 id="probe-heading">Uji Perlindungan Privasi</h2>
            <span className="surface-meta">QS. Al-Hujurat: 12</span>
          </div>

          <div>
            {SCENARIO_PROBES.map((scenario) => (
              <div key={scenario.id} className="test-row">
                <div>
                  <strong style={{ display: "block", fontSize: "0.92rem" }}>
                    {scenario.title}
                  </strong>
                  <span className="field-hint">{scenario.meta}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={probing}
                  onClick={() => {
                    setProbeJson(scenario.payload);
                    void executeProbe(scenario.payload);
                  }}
                >
                  {scenario.buttonLabel}
                </button>
              </div>
            ))}
          </div>

          {probeResult ? (
            <div
              className={`notice-banner ${probeResult.passed ? "" : "notice-error"}`}
              style={{ marginTop: "0.95rem", flexDirection: "column", alignItems: "stretch" }}
              role="status"
            >
              <strong>{probeResult.summary}</strong>
              {evaluatorMode ? (
                <details className="clean-disclosure inline-disclosure" style={{ marginTop: "0.5rem" }}>
                  <summary>Detail Teknis (HTTP {probeResult.status})</summary>
                  <div className="disclosure-body">
                    <pre className="mono" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                      {JSON.stringify(probeResult.body, null, 2)}
                    </pre>
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}

          {evaluatorMode ? (
            <details className="clean-disclosure inline-disclosure">
              <summary>Uji Payload JSON Kustom (Penguji)</summary>
              <div className="disclosure-body">
                <form
                  className="form-stack"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    void executeProbe(probeJson);
                  }}
                >
                  <div className="field">
                    <label htmlFor="tajassus-json-input" className="sr-only">
                      JSON Uji
                    </label>
                    <textarea
                      id="tajassus-json-input"
                      className="mono"
                      style={{ minHeight: "125px" }}
                      value={probeJson}
                      onChange={(ev) => setProbeJson(ev.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <button type="submit" className="btn btn-secondary btn-small" disabled={probing}>
                      Kirim Uji
                    </button>
                  </div>
                </form>
              </div>
            </details>
          ) : null}
        </section>

        <section
          className="mihrab-anchor"
          style={{ borderRadius: "12px" }}
          aria-labelledby="chain-heading"
        >
          <div className="mihrab-anchor-top">
            <div>
              <div className="mihrab-eyebrow" style={{ marginTop: 0 }}>
                Integritas Catatan
              </div>
              <h2 id="chain-heading" className="mihrab-mosque-title" style={{ marginTop: "0.2rem" }}>
                Keaslian Riwayat
              </h2>
            </div>
            <svg
              className="icon-inline"
              style={{ width: "22px", height: "22px", color: "var(--hero-accent)" }}
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M10 2.5 16 5v4.8c0 3.7-2.5 6.8-6 7.7-3.5-.9-6-4-6-7.7V5l6-2.5Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path
                d="m7.3 10.1 1.8 1.8 3.7-3.8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {chainStatus ? (
            <div>
              <div className="mihrab-hero-line">
                <span className="mihrab-hero-name" style={{ fontSize: "1.65rem" }}>
                  {chainStatus.valid ? "Utuh & Asli" : "Ada Perubahan"}
                </span>
                <span className="mihrab-hero-clock" style={{ fontSize: "1.2rem" }}>
                  {chainStatus.checked_entries} catatan
                </span>
              </div>
              <p className="mihrab-hero-meta">
                {scope === "full_auditor_syariah"
                  ? "Tampilan lengkap (Pengawas)"
                  : scope === "personal_and_policy"
                    ? "Aktivitas saya & perlindungan"
                    : "Ringkasan publik"}{" "}
                · Diperiksa {formatDateTimeId(chainStatus.verified_at)}
              </p>
            </div>
          ) : (
            <p className="mihrab-hero-meta">Memeriksa keaslian catatan...</p>
          )}
        </section>
      </div>

      <section className="surface" aria-labelledby="audit-table-heading">
        <div className="surface-head">
          <h2 id="audit-table-heading">Riwayat Keamanan</h2>
          <span className="surface-meta">{logs.length} catatan</span>
        </div>

        {loading && logs.length === 0 ? (
          <div className="loading-state" role="status">
            Memuat catatan...
          </div>
        ) : logs.length === 0 ? (
          <div className="empty-state">
            <h3>Belum ada catatan</h3>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Waktu</th>
                  <th scope="col">Pengguna</th>
                  <th scope="col">Aktivitas</th>
                  <th scope="col">Hasil</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="mono-nowrap">{formatDateTimeId(entry.created_at)}</td>
                    <td>
                      <strong>{formatActorName(entry.actor_pseudonym)}</strong>
                      <div className="field-hint">{formatActorRole(entry.actor_role)}</div>
                    </td>
                    <td>
                      <strong>{formatAuditAction(entry.action)}</strong>
                      {evaluatorMode ? (
                        <div className="field-hint mono">
                          {entry.action} · {entry.entry_hash.slice(0, 14)}...
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className={decisionClassName(entry.decision)}>
                        {formatAuditDecision(entry.decision)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
