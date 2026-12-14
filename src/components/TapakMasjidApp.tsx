"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AccountPublic,
  MosqueEvent,
  PrayerTimesResult,
  StorageMode,
  TreasuryEntry,
  TreasurySummary,
  UserRole,
} from "@/types/amanah";
import type { ShariaReference } from "@/lib/sharia/policyEngine";
import { ROLE_LABELS } from "@/lib/mosque/formatters";
import AuthModal from "./AuthModal";
import PublicConsole from "./PublicConsole";
import VaultE2EEConsole from "./VaultE2EEConsole";
import SovereigntyConsole from "./SovereigntyConsole";
import RoleOperationsConsole from "./RoleOperationsConsole";
import AuditTajassusConsole from "./AuditTajassusConsole";

type WorkspaceTab = "public" | "vault" | "sovereignty" | "roles" | "audit";

interface OverviewResponse {
  mosque_name: string;
  storage_mode: StorageMode;
  prayer_times: PrayerTimesResult;
  cities: Array<{ id: string; city: string; province: string }>;
  events: MosqueEvent[];
  treasury_summary: TreasurySummary;
  treasury_entries: TreasuryEntry[];
  sharia_references: ShariaReference[];
  rbac_matrix: Array<{
    action: string;
    description: string;
    jamaah: boolean;
    takmir: boolean;
    bendahara: boolean;
    auditor_syariah: boolean;
  }>;
  role_descriptions: Record<UserRole, { label: string; scope: string; boundary: string }>;
}

const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "public", label: "Beranda" },
  { id: "vault", label: "Catatan Pribadi" },
  { id: "sovereignty", label: "Data Saya" },
  { id: "roles", label: "Pengurus" },
  { id: "audit", label: "Keamanan" },
];

const QUICK_SANDBOX_ROLES: Array<{ pseudonym: string; label: string; role: UserRole }> = [
  { pseudonym: "jamaah_demo", label: "Jamaah", role: "jamaah" },
  { pseudonym: "takmir_amanah", label: "Takmir", role: "takmir" },
  { pseudonym: "bendahara_amanah", label: "Bendahara", role: "bendahara" },
  { pseudonym: "auditor_amanah", label: "Pengawas", role: "auditor_syariah" },
];

export default function TapakMasjidApp() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("public");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [evaluatorMode, setEvaluatorMode] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);

  const [account, setAccount] = useState<AccountPublic | null>(null);
  const [selectedCity, setSelectedCity] = useState("bandung");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [globalBanner, setGlobalBanner] = useState<string | null>(null);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("tapakmasjid_theme");
    const initialTheme = savedTheme === "dark" ? "dark" : "light";
    setTheme(initialTheme);
    document.documentElement.dataset.theme = initialTheme;

    const savedEval = window.localStorage.getItem("tapakmasjid_evaluator_mode");
    if (savedEval === "1") {
      setEvaluatorMode(true);
    }
  }, []);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("tapakmasjid_theme", next);
  }

  function toggleEvaluatorMode() {
    const next = !evaluatorMode;
    setEvaluatorMode(next);
    window.localStorage.setItem("tapakmasjid_evaluator_mode", next ? "1" : "0");
  }

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return;
      const data = await res.json();
      setAccount((data.account as AccountPublic | null) ?? null);
    } catch {
      // Beranda tetap bisa diakses tanpa sesi aktif
    }
  }, []);

  const loadOverview = useCallback(async (cityId: string) => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch(`/api/public/overview?city=${encodeURIComponent(cityId)}`);
      const data = await res.json();
      if (!res.ok) {
        setOverviewError(data.error || "Gagal memuat data masjid.");
        return;
      }
      setOverview(data as OverviewResponse);
    } catch {
      setOverviewError("Tidak dapat terhubung saat ini.");
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    void loadOverview(selectedCity);
  }, [selectedCity, loadOverview]);

  async function handleQuickSwitchSandbox(pseudonym: string) {
    setSwitchingRole(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pseudonym, password: "Amanah2026!" }),
      });
      const data = await res.json();
      if (res.ok && data.account) {
        const nextAcc = data.account as AccountPublic;
        setAccount(nextAcc);
        setGlobalBanner(`Masuk sebagai ${nextAcc.pseudonym} (${ROLE_LABELS[nextAcc.role]}).`);
      }
    } finally {
      setSwitchingRole(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAccount(null);
    setGlobalBanner("Anda sudah keluar.");
  }

  function handleSelectTab(tab: WorkspaceTab) {
    setActiveTab(tab);
    setMobileNavOpen(false);
  }

  const storageMode: StorageMode = overview?.storage_mode ?? "local_sandbox";

  return (
    <div className="app-shell">
      <a href="#main-workspace" className="skip-link">
        Ke konten utama
      </a>

      <header className="site-header">
        <div className="container">
          <div className="header-row">
            <div className="wordmark-group">
              <button
                type="button"
                className="wordmark"
                onClick={() => handleSelectTab("public")}
                aria-label="TapakMasjid Beranda"
              >
                TapakMasjid
              </button>
              {evaluatorMode ? (
                <span className="storage-status">
                  {storageMode === "supabase" ? "Supabase" : "Sandbox Lokal"}
                </span>
              ) : null}
            </div>

            <nav
              id="workspace-navigation"
              className={`nav-bar ${mobileNavOpen ? "nav-open" : ""}`}
              aria-label="Navigasi TapakMasjid"
            >
              <div role="tablist" aria-label="Menu utama" style={{ display: "contents" }}>
                {WORKSPACE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className="nav-tab"
                    onClick={() => handleSelectTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </nav>

            <div className="header-actions">
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={toggleTheme}
                aria-pressed={theme === "dark"}
                aria-label={theme === "light" ? "Ubah ke tema gelap" : "Ubah ke tema terang"}
              >
                {theme === "light" ? (
                  <svg className="icon-inline" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path
                      d="M15.8 12.6A6.5 6.5 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4Z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  <svg className="icon-inline" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="10" cy="10" r="3.6" stroke="currentColor" strokeWidth="1.6" />
                    <path
                      d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
                <span>{theme === "light" ? "Gelap" : "Terang"}</span>
              </button>

              {account ? (
                <>
                  <span className="user-inline">
                    <strong>{account.pseudonym}</strong>
                    <span className="user-role-muted">· {ROLE_LABELS[account.role]}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={handleLogout}
                  >
                    Keluar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={() => setAuthModalOpen(true)}
                >
                  Masuk
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary btn-small mobile-menu-toggle"
                aria-expanded={mobileNavOpen}
                aria-controls="workspace-navigation"
                onClick={() => setMobileNavOpen((prev) => !prev)}
              >
                {mobileNavOpen ? "Tutup" : "Menu"}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main id="main-workspace" className="main-content">
        <div className="container">
          {evaluatorMode && storageMode === "local_sandbox" ? (
            <div className="eval-strip" aria-label="Ganti akun uji cepat">
              <span className="eval-label">Mode Penguji · Ganti Peran</span>
              <div className="inline-tabs" role="group" aria-label="Pilih peran demo">
                {QUICK_SANDBOX_ROLES.map((item) => {
                  const isActive = account?.pseudonym === item.pseudonym;
                  return (
                    <button
                      key={item.pseudonym}
                      type="button"
                      className="inline-tab-btn"
                      aria-pressed={isActive}
                      disabled={switchingRole}
                      onClick={() => {
                        if (!isActive) void handleQuickSwitchSandbox(item.pseudonym);
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {globalBanner ? (
            <div className="notice-banner" role="status">
              <span>{globalBanner}</span>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => setGlobalBanner(null)}
              >
                Tutup
              </button>
            </div>
          ) : null}

          {activeTab === "public" ? (
            <PublicConsole
              mosqueName={overview?.mosque_name || "Masjid Darussalam Bandung"}
              prayerTimes={overview?.prayer_times ?? null}
              cities={overview?.cities ?? [{ id: "bandung", city: "Bandung", province: "Jawa Barat" }]}
              selectedCity={selectedCity}
              onChangeCity={(cityId) => setSelectedCity(cityId)}
              events={overview?.events ?? []}
              treasurySummary={overview?.treasury_summary ?? null}
              treasuryEntries={overview?.treasury_entries ?? []}
              shariaReferences={overview?.sharia_references ?? []}
              loading={loadingOverview}
              error={overviewError}
              onRetry={() => void loadOverview(selectedCity)}
              onNavigateTab={(target) => handleSelectTab(target)}
            />
          ) : null}

          {activeTab === "vault" ? (
            <VaultE2EEConsole
              account={account}
              evaluatorMode={evaluatorMode}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          ) : null}

          {activeTab === "sovereignty" ? (
            <SovereigntyConsole
              account={account}
              evaluatorMode={evaluatorMode}
              onOpenAuth={() => setAuthModalOpen(true)}
              onAccountUpdated={(updated) => setAccount(updated)}
              onAccountErased={(msg) => {
                setAccount(null);
                setActiveTab("public");
                setGlobalBanner(msg);
                void loadOverview(selectedCity);
              }}
            />
          ) : null}

          {activeTab === "roles" ? (
            <RoleOperationsConsole
              account={account}
              evaluatorMode={evaluatorMode}
              storageMode={storageMode}
              events={overview?.events ?? []}
              rbacMatrix={overview?.rbac_matrix ?? []}
              onOpenAuth={() => setAuthModalOpen(true)}
              onQuickSwitchRole={(pseudonym) => void handleQuickSwitchSandbox(pseudonym)}
              onDataMutated={() => loadOverview(selectedCity)}
            />
          ) : null}

          {activeTab === "audit" ? (
            <AuditTajassusConsole account={account} evaluatorMode={evaluatorMode} />
          ) : null}
        </div>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>TapakMasjid</div>
          <button
            type="button"
            className={evaluatorMode ? "btn btn-secondary btn-small" : "btn btn-ghost btn-small"}
            aria-pressed={evaluatorMode}
            onClick={toggleEvaluatorMode}
          >
            {evaluatorMode ? "Tutup Mode Penguji" : "Mode Penguji"}
          </button>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        storageMode={storageMode}
        evaluatorMode={evaluatorMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(authenticatedAccount) => {
          setAccount(authenticatedAccount);
          setGlobalBanner(
            `Masuk sebagai ${authenticatedAccount.pseudonym} (${ROLE_LABELS[authenticatedAccount.role]}).`
          );
        }}
      />
    </div>
  );
}
