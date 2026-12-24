"use client";

import { Check, Copy, Link2, LogOut, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ROLE_LABEL, ROLE_NOTE } from "@/lib/brains/labels";
import type { BrainInvite, BrainPerson, BrainRole } from "@/lib/brains/queries";
import { useT } from "@/lib/i18n/client";
import { INTL_LOCALE, type Translate } from "@/lib/i18n/locales";
import { startNavigationProgress } from "@/components/nav/navigation-progress";


const ROLES: BrainRole[] = ["owner", "editor", "viewer"];

/** Tanggal pendek (mis. "30 November") sesuai bahasa antarmuka. */
function shortDate(iso: string, t: Translate) {
  return new Intl.DateTimeFormat(INTL_LOCALE[t.locale], { day: "numeric", month: "long" }).format(new Date(iso));
}

/**
 * Anggota Collective Brain dan tautan undangan (Fase 3 potongan pertama). Pemilik mengubah peran, mengeluarkan
 * anggota, serta membuat dan mencabut undangan; anggota lain bisa keluar sendiri. Hak akses tetap dijaga database.
 */
export function MembersPanel({
  brainId,
  people,
  invites,
  myRole,
  meId,
}: {
  brainId: string;
  people: BrainPerson[];
  invites: BrainInvite[];
  myRole: BrainRole;
  meId: string;
}) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; url: string; role: "editor" | "viewer" } | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const owner = myRole === "owner";

  /** `failure` sudah diterjemahkan pemanggil; pesan dari server diterjemahkan di sini. */
  async function call(key: string, input: RequestInfo, init: RequestInit, failure: string): Promise<Response | null> {
    setError(null);
    setBusy(key);
    const response = await fetch(input, init).catch(() => null);
    setBusy(null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: unknown } | null;
      setError(typeof body?.error === "string" ? t(body.error) : failure);
      return null;
    }
    return response;
  }

  async function invite(role: "editor" | "viewer") {
    const response = await call(
      `invite-${role}`,
      `/api/brains/${brainId}/invites`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role }) },
      t("Link undangan gagal dibuat. Coba lagi."),
    );
    if (!response) return;
    const body = (await response.json()) as { id: string; path: string };
    setCopied(null);
    setCreated({ id: body.id, url: new URL(body.path, window.location.origin).toString(), role });
    router.refresh();
  }

  async function copy() {
    if (!created) return;
    const ok = await navigator.clipboard?.writeText(created.url).then(
      () => true,
      () => false,
    );
    setCopied(ok ? "yes" : "failed");
  }

  async function changeRole(person: BrainPerson, role: BrainRole) {
    if (person.userId === meId && role !== "owner" && !window.confirm(t("Turunkan peranmu sendiri? Kamu tidak bisa menaikkannya lagi tanpa pemilik lain."))) {
      router.refresh();
      return;
    }
    const response = await call(
      `role-${person.userId}`,
      `/api/brains/${brainId}/members/${encodeURIComponent(person.userId)}`,
      { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ role }) },
      t("Peran {nama} gagal diubah. Coba lagi.", { nama: person.name }),
    );
    if (response) router.refresh();
  }

  async function remove(person: BrainPerson) {
    const self = person.userId === meId;
    const question = self
      ? t("Keluar dari brain ini? Kamu tidak bisa melihatnya lagi sampai diundang ulang.")
      : t("Keluarkan {nama} dari brain ini?", { nama: person.name });
    if (!window.confirm(question)) return;
    const response = await call(
      `remove-${person.userId}`,
      `/api/brains/${brainId}/members/${encodeURIComponent(person.userId)}`,
      { method: "DELETE" },
      self ? t("Gagal keluar dari brain. Coba lagi.") : t("{nama} gagal dikeluarkan. Coba lagi.", { nama: person.name }),
    );
    if (!response) return;
    if (self) {
      startNavigationProgress();
      router.push("/beranda");
    }
    else router.refresh();
  }

  async function revoke(item: BrainInvite) {
    const response = await call(`revoke-${item.id}`, `/api/brains/${brainId}/invites/${item.id}`, { method: "DELETE" }, t("Undangan gagal dicabut. Coba lagi."));
    if (!response) return;
    // Tautan yang baru dibuat dan kini dicabut tidak boleh tetap tampil untuk disalin.
    if (created?.id === item.id) setCreated(null);
    router.refresh();
  }

  return (
    <section aria-labelledby="anggota-brain" className="flex flex-col gap-4">
      <div>
        <h2 id="anggota-brain" className="text-xl font-bold text-nila-pekat">
          {t("Anggota")}{" "}<span className="text-base font-semibold text-muted-foreground">({people.length})</span>
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {t("Anggota melihat rekaman yang dimasukkan ke brain ini, beserta summary versi brain ini. Summary pribadi, rekap suara, dan rekaman lain tetap hanya untuk pemiliknya.")}</p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <ul className="divide-y divide-border">
          {people.map((person) => {
            const self = person.userId === meId;
            return (
              <li key={person.userId} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="min-w-0">
                  <p className="font-bold text-nila-pekat">
                    {person.name}
                    {self && <span className="ml-2 text-sm font-semibold text-muted-foreground">{t("(kamu)")}</span>}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {person.creator ? t("Pembuat brain. ") : ""}
                    {t(ROLE_NOTE[person.role])}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {owner && !person.creator ? (
                    <label className="flex items-center gap-2 text-sm">
                      <span className="sr-only">{t("Peran")}{" "}{person.name}</span>
                      <select
                        value={person.role}
                        disabled={busy !== null}
                        onChange={(event) => void changeRole(person, event.target.value as BrainRole)}
                        className="h-11 rounded-lg border border-input bg-card px-2 text-sm font-semibold text-nila-pekat sm:h-9"
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {t(ROLE_LABEL[role])}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                      {t(ROLE_LABEL[person.role])}
                    </span>
                  )}
                  {!person.creator && (owner || self) && (
                    <Button
                      variant="ghost"
                      className="h-11 gap-1.5 px-2.5 text-muted-foreground hover:text-destructive sm:h-9"
                      onClick={() => void remove(person)}
                      disabled={busy !== null}
                      aria-label={self ? t("Keluar dari brain ini") : t("Keluarkan {v0}", { v0: person.name })}
                    >
                      {busy === `remove-${person.userId}` ? (
                        <Spinner />
                      ) : self ? (
                        <LogOut className="size-4" aria-hidden="true" />
                      ) : (
                        <X className="size-4" aria-hidden="true" />
                      )}
                      <span className="text-sm">{self ? t("Keluar") : t("Keluarkan")}</span>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {owner && (
          <div className="flex flex-col gap-4 border-t border-border bg-background/60 px-5 py-5 sm:px-6">
            <div>
              <p className="font-bold text-nila-pekat">{t("Undang anggota")}</p>
              <p className="text-sm text-muted-foreground">
                {t("Buat link, lalu kirim lewat pesan. Siapa pun yang membuka link dan masuk akan bergabung dengan peran yang dipilih. Berlaku 7 hari.")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["editor", "viewer"] as const).map((role) => (
                <Button key={role} variant="outline" className="h-10 gap-2 bg-card px-4" onClick={() => void invite(role)} disabled={busy !== null}>
                  {busy === `invite-${role}` ? <Spinner /> : <Link2 className="size-4" aria-hidden="true" />}
                  {t("Link untuk {peran}", { peran: t(ROLE_LABEL[role]).toLowerCase() })}
                </Button>
              ))}
            </div>
            {created && (
              <div className="flex flex-col gap-2 rounded-xl border border-nila/30 bg-card p-3">
                <p className="text-sm font-semibold text-nila-pekat">
                  {t("Link untuk {peran}. Copy sekarang; link ini hanya ditampilkan sekali.", { peran: t(ROLE_LABEL[created.role]).toLowerCase() })}</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    readOnly
                    value={created.url}
                    onFocus={(event) => event.currentTarget.select()}
                    aria-label={t("Link undangan")}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-sm"
                  />
                  <Button className="h-10 gap-2 px-4" onClick={() => void copy()}>
                    {copied === "yes" ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                    {copied === "yes" ? t("Sudah di-copy") : t("Copy")}
                  </Button>
                </div>
                <p role="status" className="text-sm text-muted-foreground">
                  {copied === "yes"
                    ? t("Link sudah di-copy.")
                    : copied === "failed"
                      ? t("Tidak bisa copy otomatis. Pilih link di atas lalu copy manual.")
                      : ""}
                </p>
              </div>
            )}
            {invites.length > 0 && (
              <ul className="flex flex-col gap-2">
                {invites.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">
                      {t("Link untuk {peran}, berlaku sampai {tanggal}", { peran: t(ROLE_LABEL[item.role]).toLowerCase(), tanggal: shortDate(item.expiresAt, t) })}
                    </span>
                    <Button
                      variant="ghost"
                      className="h-11 px-2.5 text-sm text-muted-foreground hover:text-destructive sm:h-8"
                      onClick={() => void revoke(item)}
                      disabled={busy !== null}
                      aria-label={t("Cabut link untuk {v0}, berlaku sampai {v1}", { v0: t(ROLE_LABEL[item.role]).toLowerCase(), v1: shortDate(item.expiresAt, t) })}
                    >
                      {busy === `revoke-${item.id}` ? <Spinner /> : t("Cabut")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
