"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { API_SCOPES, SCOPE_LABEL, type ApiScope } from "@/lib/admin/roles";
import type { ApiClientInfo } from "@/lib/admin/store";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Secret baru yang baru saja dibuat: tampil sekali di atas daftar sampai ditutup. */
interface Revealed {
  clientId: string;
  name: string;
  secret: string;
}

async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: unknown }> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  const data: unknown = await response?.json().catch(() => null);
  return { ok: Boolean(response?.ok), data };
}

function errorOf(data: unknown): string | null {
  return data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string" ? (data as { error: string }).error : null;
}

/**
 * Daftar aplikasi Open API di halaman admin (docs/PLAN.md bagian 41): tambah, ubah, nonaktifkan, dan buat ulang secret.
 * Secret hanya tampil sekali setelah dibuat.
 */
export function ClientManager({ initial }: { initial: ApiClientInfo[] }) {
  const t = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<string | "baru" | null>(initial.length === 0 ? "baru" : null);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmElement] = useConfirm();
  const addButton = useRef<HTMLButtonElement>(null);

  async function toggle(client: ApiClientInfo) {
    const active = client.status !== "active";
    if (!active && !(await confirm(t("Nonaktifkan {nama}? Aplikasi ini tidak bisa dipakai sampai diaktifkan lagi.", { nama: client.name }), { confirmLabel: t("Nonaktifkan"), destructive: true }))) return;
    setBusy(client.id);
    setError(null);
    const result = await send(`/api/admin/aplikasi/${client.id}`, "PATCH", { active });
    setBusy(null);
    if (!result.ok) return setError(t(errorOf(result.data) ?? "Perubahan gagal disimpan. Coba lagi."));
    router.refresh();
  }

  async function rotate(client: ApiClientInfo) {
    if (!(await confirm(t("Buat secret baru untuk {nama}? Secret lama langsung tidak berlaku, jadi server aplikasi itu harus segera diperbarui.", { nama: client.name }), { confirmLabel: t("Buat secret baru"), destructive: true }))) return;
    setBusy(client.id);
    setError(null);
    const result = await send(`/api/admin/aplikasi/${client.id}/secret`, "POST");
    setBusy(null);
    const secret = result.data && typeof result.data === "object" ? (result.data as { secret?: unknown }).secret : null;
    if (!result.ok || typeof secret !== "string") return setError(t(errorOf(result.data) ?? "Secret baru gagal dibuat. Coba lagi."));
    setRevealed({ clientId: client.id, name: client.name, secret });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {confirmElement}
      {revealed && (
        <SecretNotice
          key={revealed.secret}
          revealed={revealed}
          onClose={() => {
            setRevealed(null);
            addButton.current?.focus();
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {editing === "baru" ? (
        <ClientForm
          onCancel={initial.length > 0 ? () => setEditing(null) : undefined}
          onSaved={(created) => {
            setEditing(null);
            if (created) setRevealed(created);
            router.refresh();
          }}
        />
      ) : (
        <div>
          <Button ref={addButton} type="button" className="h-10 px-4" onClick={() => setEditing("baru")}>
            {t("Tambah aplikasi")}
          </Button>
        </div>
      )}
      {initial.length > 0 && (
        <ul className="flex flex-col gap-3">
          {initial.map((client) =>
            editing === client.id ? (
              <li key={client.id}>
                <ClientForm
                  client={client}
                  onCancel={() => setEditing(null)}
                  onSaved={() => {
                    setEditing(null);
                    router.refresh();
                  }}
                />
              </li>
            ) : (
              <li key={client.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-bold text-nila-pekat">
                      {client.name}
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-semibold",
                          client.status === "active" ? "bg-secondary text-nila-pekat" : "bg-destructive/10 text-destructive",
                        )}
                      >
                        {client.status === "active" ? t("Aktif") : t("Nonaktif")}
                      </span>
                    </p>
                    {client.description && <p className="mt-1 text-sm text-muted-foreground">{client.description}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {busy === client.id && <Spinner className="size-4 self-center" />}
                    <Button type="button" variant="outline" className="h-9 px-3" disabled={busy !== null} onClick={() => setEditing(client.id)}>
                      {t("Ubah")}
                    </Button>
                    <Button type="button" variant="outline" className="h-9 px-3" disabled={busy !== null} onClick={() => void rotate(client)}>
                      {t("Buat secret baru")}
                    </Button>
                    <Button type="button" variant="outline" className="h-9 px-3" disabled={busy !== null} onClick={() => void toggle(client)}>
                      {client.status === "active" ? t("Nonaktifkan") : t("Aktifkan")}
                    </Button>
                  </div>
                </div>
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
                  <dt className="text-muted-foreground">{t("Client ID")}</dt>
                  <dd className="break-all font-mono text-xs leading-5">{client.id}</dd>
                  <dt className="text-muted-foreground">{t("Secret")}</dt>
                  <dd className="font-mono text-xs leading-5">{client.secretPrefix ? `${client.secretPrefix}…` : "—"}</dd>
                  <dt className="text-muted-foreground">{t("Izin")}</dt>
                  <dd>{client.scopes.map((s) => (s in SCOPE_LABEL ? t(SCOPE_LABEL[s as ApiScope]) : s)).join(", ")}</dd>
                  <dt className="text-muted-foreground">{t("Alamat redirect")}</dt>
                  <dd className="break-all font-mono text-xs leading-5">
                    {client.redirectUris.map((uri) => (
                      <span key={uri} className="block">
                        {uri}
                      </span>
                    ))}
                  </dd>
                  <dt className="text-muted-foreground">{t("Batas rekaman per hari")}</dt>
                  <dd className="tabular-nums">{client.dailyRecordingLimit}</dd>
                </dl>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Kotak secret yang baru dibuat. Dipasang ulang (`key`) untuk tiap secret, jadi tanda "Tersalin" tidak terbawa. Fokus
 * pindah ke judulnya supaya kotak terlihat; isinya tidak diumumkan otomatis, supaya secret tidak dibacakan.
 */
function SecretNotice({ revealed, onClose }: { revealed: Revealed; onClose: () => void }) {
  const t = useT();
  const titleId = useId();
  const title = useRef<HTMLParagraphElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    title.current?.focus();
    title.current?.scrollIntoView({ block: "center" });
  }, []);

  async function copy(label: string, value: string) {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied(null);
      setCopyError(true);
    }
  }
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-2xl border border-kunyit bg-accent/40 px-5 py-4">
      <p ref={title} id={titleId} tabIndex={-1} className="font-bold text-nila-pekat outline-none">
        {t("Simpan secret {nama} sekarang", { nama: revealed.name })}
      </p>
      <p className="text-sm text-muted-foreground">
        {t("Secret ini hanya tampil sekali. Simpan di server aplikasi tersebut, jangan di aplikasi HP atau kode yang disebar. Bila hilang, buat secret baru.")}
      </p>
      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[7rem_1fr_auto] sm:items-center">
        <dt className="text-muted-foreground">{t("Client ID")}</dt>
        <dd className="break-all font-mono text-xs">{revealed.clientId}</dd>
        <dd>
          <Button type="button" variant="outline" className="h-8 px-3" onClick={() => void copy("id", revealed.clientId)}>
            {copied === "id" ? t("Tersalin") : t("Salin")}
          </Button>
        </dd>
        <dt className="text-muted-foreground">{t("Secret")}</dt>
        <dd className="break-all font-mono text-xs">{revealed.secret}</dd>
        <dd>
          <Button type="button" variant="outline" className="h-8 px-3" onClick={() => void copy("secret", revealed.secret)}>
            {copied === "secret" ? t("Tersalin") : t("Salin")}
          </Button>
        </dd>
      </dl>
      {copyError && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t("Gagal menyalin. Pilih teksnya lalu salin manual.")}
        </p>
      )}
      <div>
        <Button type="button" className="h-9 px-4" onClick={onClose}>
          {t("Sudah saya simpan")}
        </Button>
      </div>
    </section>
  );
}

function ClientForm({
  client,
  onCancel,
  onSaved,
}: {
  client?: ApiClientInfo;
  onCancel?: () => void;
  onSaved: (created: Revealed | null) => void;
}) {
  const t = useT();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get("name") ?? ""),
      description: String(form.get("description") ?? ""),
      redirectUris: String(form.get("redirectUris") ?? "")
        .split(/\s+/)
        .filter(Boolean),
      scopes: form.getAll("scopes").map(String),
      dailyRecordingLimit: Number(form.get("dailyRecordingLimit")),
    };
    setPending(true);
    setError(null);
    const result = await send(client ? `/api/admin/aplikasi/${client.id}` : "/api/admin/aplikasi", client ? "PATCH" : "POST", body);
    setPending(false);
    if (!result.ok) return setError(t(errorOf(result.data) ?? "Perubahan gagal disimpan. Coba lagi."));
    if (client) return onSaved(null);
    const created = result.data as { client?: { id?: unknown; name?: unknown }; secret?: unknown } | null;
    const ready = created && typeof created.secret === "string" && typeof created.client?.id === "string" && typeof created.client.name === "string";
    onSaved(ready ? { clientId: String(created.client?.id), name: String(created.client?.name), secret: String(created.secret) } : null);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-5 py-5">
      <p className="font-bold text-nila-pekat">{client ? t("Ubah {nama}", { nama: client.name }) : t("Aplikasi baru")}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-name`} className="text-sm font-semibold">
          {t("Nama aplikasi")}
        </label>
        <Input id={`${id}-name`} name="name" required maxLength={80} defaultValue={client?.name} />
        <p className="text-xs text-muted-foreground">{t("Tampil ke pengguna saat diminta menghubungkan akun.")}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-description`} className="text-sm font-semibold">
          {t("Keterangan")}
        </label>
        <Input id={`${id}-description`} name="description" maxLength={300} defaultValue={client?.description} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-redirect`} className="text-sm font-semibold">
          {t("Alamat redirect")}
        </label>
        <textarea
          id={`${id}-redirect`}
          name="redirectUris"
          required
          rows={3}
          defaultValue={client?.redirectUris.join("\n")}
          placeholder="https://aplikasi.example.com/oauth/callback"
          className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm"
        />
        <p className="text-xs text-muted-foreground">{t("Satu alamat per baris, harus https (http hanya untuk localhost). Paling banyak 10.")}</p>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{t("Izin yang boleh diminta")}</legend>
        {API_SCOPES.map((scope) => (
          <label key={scope} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="scopes" value={scope} defaultChecked={client ? client.scopes.includes(scope) : true} className="size-4" />
            {t(SCOPE_LABEL[scope])} <span className="font-mono text-xs text-muted-foreground">{scope}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-limit`} className="text-sm font-semibold">
          {t("Batas rekaman per hari")}
        </label>
        <Input
          id={`${id}-limit`}
          name="dailyRecordingLimit"
          type="number"
          required
          min={0}
          max={10000}
          defaultValue={client?.dailyRecordingLimit ?? 50}
          className="w-32"
        />
        <p className="text-xs text-muted-foreground">{t("Untuk semua pengguna aplikasi ini sekaligus, supaya jatah AI bersama tidak habis oleh satu aplikasi.")}</p>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-10 gap-2 px-4" disabled={pending}>
          {pending && <Spinner />}
          {client ? t("Simpan perubahan") : t("Tambah aplikasi")}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" className="h-10 px-4" disabled={pending} onClick={onCancel}>
            {t("Batal")}
          </Button>
        )}
      </div>
    </form>
  );
}
