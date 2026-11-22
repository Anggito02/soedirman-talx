"use client";

import { Check, Copy, Link2, LogOut, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ROLE_LABEL, ROLE_NOTE } from "@/lib/brains/labels";
import type { BrainInvite, BrainPerson, BrainRole } from "@/lib/brains/queries";

const ROLES: BrainRole[] = ["owner", "editor", "viewer"];

const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long" });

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
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; url: string; role: "editor" | "viewer" } | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const owner = myRole === "owner";

  async function call(key: string, input: RequestInfo, init: RequestInit, failure: string): Promise<Response | null> {
    setError(null);
    setBusy(key);
    const response = await fetch(input, init).catch(() => null);
    setBusy(null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? failure);
      return null;
    }
    return response;
  }

  async function invite(role: "editor" | "viewer") {
    const response = await call(
      `invite-${role}`,
      `/api/brains/${brainId}/invites`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role }) },
      "Link undangan gagal dibuat. Coba lagi.",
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
    if (person.userId === meId && role !== "owner" && !window.confirm("Turunkan peranmu sendiri? Kamu tidak bisa menaikkannya lagi tanpa pemilik lain.")) {
      router.refresh();
      return;
    }
    const response = await call(
      `role-${person.userId}`,
      `/api/brains/${brainId}/members/${encodeURIComponent(person.userId)}`,
      { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ role }) },
      `Peran ${person.name} gagal diubah. Coba lagi.`,
    );
    if (response) router.refresh();
  }

  async function remove(person: BrainPerson) {
    const self = person.userId === meId;
    const question = self
      ? "Keluar dari brain ini? Kamu tidak bisa melihatnya lagi sampai diundang ulang."
      : `Keluarkan ${person.name} dari brain ini?`;
    if (!window.confirm(question)) return;
    const response = await call(
      `remove-${person.userId}`,
      `/api/brains/${brainId}/members/${encodeURIComponent(person.userId)}`,
      { method: "DELETE" },
      self ? "Gagal keluar dari brain. Coba lagi." : `${person.name} gagal dikeluarkan. Coba lagi.`,
    );
    if (!response) return;
    if (self) router.push("/beranda");
    else router.refresh();
  }

  async function revoke(item: BrainInvite) {
    const response = await call(`revoke-${item.id}`, `/api/brains/${brainId}/invites/${item.id}`, { method: "DELETE" }, "Undangan gagal dicabut. Coba lagi.");
    if (!response) return;
    // Tautan yang baru dibuat dan kini dicabut tidak boleh tetap tampil untuk disalin.
    if (created?.id === item.id) setCreated(null);
    router.refresh();
  }

  return (
    <section aria-labelledby="anggota-brain" className="flex flex-col gap-4">
      <div>
        <h2 id="anggota-brain" className="text-xl font-bold text-nila-pekat">
          Anggota <span className="text-base font-semibold text-muted-foreground">({people.length})</span>
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Anggota melihat rekaman yang dimasukkan ke brain ini, beserta summary versi brain ini. Summary pribadi,
          rekap suara, dan rekaman lain tetap hanya untuk pemiliknya.
        </p>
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
                    {self && <span className="ml-2 text-sm font-semibold text-muted-foreground">(kamu)</span>}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {person.creator ? "Pembuat brain. " : ""}
                    {ROLE_NOTE[person.role]}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {owner && !person.creator ? (
                    <label className="flex items-center gap-2 text-sm">
                      <span className="sr-only">Peran {person.name}</span>
                      <select
                        value={person.role}
                        disabled={busy !== null}
                        onChange={(event) => void changeRole(person, event.target.value as BrainRole)}
                        className="h-9 rounded-lg border border-input bg-card px-2 text-sm font-semibold text-nila-pekat"
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABEL[role]}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                      {ROLE_LABEL[person.role]}
                    </span>
                  )}
                  {!person.creator && (owner || self) && (
                    <Button
                      variant="ghost"
                      className="h-9 gap-1.5 px-2.5 text-muted-foreground hover:text-destructive"
                      onClick={() => void remove(person)}
                      disabled={busy !== null}
                      aria-label={self ? "Keluar dari brain ini" : `Keluarkan ${person.name}`}
                    >
                      {busy === `remove-${person.userId}` ? (
                        <Spinner />
                      ) : self ? (
                        <LogOut className="size-4" aria-hidden="true" />
                      ) : (
                        <X className="size-4" aria-hidden="true" />
                      )}
                      <span className="text-sm">{self ? "Keluar" : "Keluarkan"}</span>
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
              <p className="font-bold text-nila-pekat">Undang anggota</p>
              <p className="text-sm text-muted-foreground">
                Buat link, lalu kirim lewat pesan. Siapa pun yang membuka link dan masuk akan bergabung dengan peran
                yang dipilih. Berlaku 7 hari.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["editor", "viewer"] as const).map((role) => (
                <Button key={role} variant="outline" className="h-10 gap-2 bg-card px-4" onClick={() => void invite(role)} disabled={busy !== null}>
                  {busy === `invite-${role}` ? <Spinner /> : <Link2 className="size-4" aria-hidden="true" />}
                  Link untuk {ROLE_LABEL[role].toLowerCase()}
                </Button>
              ))}
            </div>
            {created && (
              <div className="flex flex-col gap-2 rounded-xl border border-nila/30 bg-card p-3">
                <p className="text-sm font-semibold text-nila-pekat">
                  Link untuk {ROLE_LABEL[created.role].toLowerCase()}. Copy sekarang; link ini hanya ditampilkan sekali.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    readOnly
                    value={created.url}
                    onFocus={(event) => event.currentTarget.select()}
                    aria-label="Link undangan"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-sm"
                  />
                  <Button className="h-10 gap-2 px-4" onClick={() => void copy()}>
                    {copied === "yes" ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                    {copied === "yes" ? "Sudah di-copy" : "Copy"}
                  </Button>
                </div>
                <p role="status" className="text-sm text-muted-foreground">
                  {copied === "yes"
                    ? "Link sudah di-copy."
                    : copied === "failed"
                      ? "Tidak bisa copy otomatis. Pilih link di atas lalu copy manual."
                      : ""}
                </p>
              </div>
            )}
            {invites.length > 0 && (
              <ul className="flex flex-col gap-2">
                {invites.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">
                      Link untuk {ROLE_LABEL[item.role].toLowerCase()}, berlaku sampai {dateFormat.format(new Date(item.expiresAt))}
                    </span>
                    <Button
                      variant="ghost"
                      className="h-8 px-2.5 text-sm text-muted-foreground hover:text-destructive"
                      onClick={() => void revoke(item)}
                      disabled={busy !== null}
                      aria-label={`Cabut link untuk ${ROLE_LABEL[item.role].toLowerCase()}, berlaku sampai ${dateFormat.format(new Date(item.expiresAt))}`}
                    >
                      {busy === `revoke-${item.id}` ? <Spinner /> : "Cabut"}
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
