"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, Copy, KeyRound, Link2, Plug, RefreshCw, Send, ShieldOff } from "lucide-react";

interface NexusState {
  key: { hint: string; createdAt: string; createdBy: string | null; lastUsedAt: string | null } | null;
  envKeyConfigured: boolean;
  webhook: {
    url: string | null; secretSet: boolean; signatureStyle: "hex" | "prefixed"; active: boolean; updatedAt: string | null;
    stats: { pending: number; failed: number; sentLast24h: number; lastSentAt: string | null };
    recent: { event: string; status: string; attempts: number; lastStatus: number | null; lastError: string | null; createdAt: string; sentAt: string | null }[];
  };
  recent: { at: string; agent: string | null; method: string; path: string; status: number }[];
}

function when(iso: string | null): string {
  if (!iso) return "never";
  const d = new Date(iso);
  const mins = Math.floor((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)} h ago`;
  return d.toLocaleString();
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const t = document.createElement("textarea");
      t.value = value;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      document.body.removeChild(t);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={copy} className="gap-2 shrink-0">
      {copied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
      {copied ? "Copied" : label}
    </Button>
  );
}

export default function AdminNexusPage() {
  const qc = useQueryClient();
  const [newKey, setNewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [secretInput, setSecretInput] = useState("");
  const [style, setStyle] = useState<"hex" | "prefixed">("hex");
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);

  // The address the Nexus should call: this site's own address plus /support/v1
  const supportUrl = typeof window !== "undefined" ? `${window.location.origin}/support/v1` : "";

  const { data, isLoading, isError } = useQuery<NexusState>({
    queryKey: ["admin-nexus"],
    queryFn: async () => {
      const res = await fetch("/api/v1/admin/nexus", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    refetchInterval: 30_000,
  });

  // Fill the webhook fields once, from what is already saved
  useEffect(() => {
    if (data && !loaded) {
      setUrlInput(data.webhook.url ?? "");
      setStyle(data.webhook.signatureStyle);
      setLoaded(true);
    }
  }, [data, loaded]);

  const hookCall = async (method: string, body?: unknown) => {
    const res = await fetch("/api/v1/admin/nexus/webhook", {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
    return json;
  };

  const saveHook = useMutation({
    mutationFn: () => hookCall("PUT", { url: urlInput.trim(), ...(secretInput.trim() ? { secret: secretInput.trim() } : {}), signatureStyle: style }),
    onSuccess: () => {
      setSecretInput(""); setNewSecret(null); setError(null); setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      qc.invalidateQueries({ queryKey: ["admin-nexus"] });
    },
    onError: (e: Error) => setError(e.message),
  });

  const genSecret = useMutation({
    mutationFn: () => hookCall("POST"),
    onSuccess: (r: { secret: string }) => { setNewSecret(r.secret); setError(null); qc.invalidateQueries({ queryKey: ["admin-nexus"] }); },
    onError: (e: Error) => setError(e.message),
  });

  const offHook = useMutation({
    mutationFn: () => hookCall("DELETE"),
    onSuccess: () => { setNewSecret(null); setUrlInput(""); setError(null); qc.invalidateQueries({ queryKey: ["admin-nexus"] }); },
    onError: (e: Error) => setError(e.message),
  });

  function onGenSecret() {
    if (data?.webhook.secretSet && !window.confirm(
      "Generate a new webhook secret?\n\nThe old one stops working. Paste the new one into the Nexus, or its webhooks will be rejected.",
    )) return;
    genSecret.mutate();
  }

  function onOffHook() {
    if (!window.confirm("Switch webhooks off?\n\nThe Nexus will only learn about changes at its regular one-minute check.")) return;
    offHook.mutate();
  }

  const generate = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/v1/admin/nexus", { method: "POST" });
      if (!res.ok) throw new Error("Could not generate a key");
      return (await res.json()) as { key: string };
    },
    onSuccess: (r) => { setNewKey(r.key); setError(null); qc.invalidateQueries({ queryKey: ["admin-nexus"] }); },
    onError: (e: Error) => setError(e.message),
  });

  const revoke = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/v1/admin/nexus", { method: "DELETE" });
      if (!res.ok) throw new Error("Could not revoke the key");
    },
    onSuccess: () => { setNewKey(null); setError(null); qc.invalidateQueries({ queryKey: ["admin-nexus"] }); },
    onError: (e: Error) => setError(e.message),
  });

  function onGenerate() {
    if (data?.key && !window.confirm(
      "Generate a new key?\n\nThe current key stops working immediately. You will need to paste the new key into the Nexus.",
    )) return;
    generate.mutate();
  }

  function onRevoke() {
    if (!window.confirm("Revoke the key?\n\nThe Nexus will lose access to CloudSourceHRM support tickets immediately.")) return;
    revoke.mutate();
  }

  const hasKey = Boolean(data?.key);
  const hook = data?.webhook;
  const connected = hasKey && data?.key?.lastUsedAt;

  return (
    <div className="p-8 space-y-8 max-w-4xl">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Plug className="w-6 h-6" /> Nexus Integration
          </h1>
          <p className="text-muted-foreground text-sm mt-1 max-w-2xl">
            Lets the Application Nexus read CloudSourceHRM support tickets and send replies, so your support team can
            handle them from one place. Follow the three steps below.
          </p>
        </div>
        {!isLoading && (
          connected ? <Badge className="bg-green-100 text-green-700">Connected · last call {when(data!.key!.lastUsedAt)}</Badge>
          : hasKey ? <Badge className="bg-yellow-100 text-yellow-700">Key ready · Nexus has not connected yet</Badge>
          : <Badge className="bg-gray-100 text-gray-600">Not set up</Badge>
        )}
      </div>

      {(isError || error) && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error ?? "Could not load the integration status. Please refresh the page."}
        </div>
      )}

      {/* Step 1 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Link2 className="w-4 h-4" /> Step 1 · Support API address</CardTitle>
          <CardDescription>Copy this into the Nexus field called &quot;Support API address&quot;.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded-md border bg-gray-50 px-3 py-2 text-sm break-all">{supportUrl || "…"}</code>
            <CopyButton value={supportUrl} label="Copy address" />
          </div>
        </CardContent>
      </Card>

      {/* Step 2 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><KeyRound className="w-4 h-4" /> Step 2 · API key</CardTitle>
          <CardDescription>
            The key proves to CloudSourceHRM that a request really comes from your Nexus.
            For safety it is shown only once, right after you generate it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {newKey && (
            <div className="rounded-lg border-2 border-green-300 bg-green-50 p-4 space-y-3">
              <p className="text-sm font-medium text-green-800">
                Your new key. Copy it now and paste it into the Nexus. You will not be able to see it again.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md border bg-white px-3 py-2 text-sm break-all select-all">{newKey}</code>
                <CopyButton value={newKey} label="Copy key" />
              </div>
              <p className="text-xs text-green-700">
                Lost it? Just generate a new one. Generating a new key switches the old one off.
              </p>
            </div>
          )}

          {!hasKey && !newKey && (
            <p className="text-sm text-muted-foreground">No key yet.</p>
          )}

          {hasKey && !newKey && data?.key && (
            <div className="text-sm space-y-1">
              <p><span className="text-muted-foreground">Current key: </span><code>{data.key.hint}</code></p>
              <p className="text-muted-foreground">
                Created {when(data.key.createdAt)}{data.key.createdBy ? ` by ${data.key.createdBy}` : ""} ·
                last used {when(data.key.lastUsedAt)}
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button onClick={onGenerate} disabled={generate.isPending || isLoading} className="gap-2">
              <RefreshCw className={`w-4 h-4 ${generate.isPending ? "animate-spin" : ""}`} />
              {hasKey ? "Generate a new key" : "Generate API key"}
            </Button>
            {hasKey && (
              <Button variant="outline" onClick={onRevoke} disabled={revoke.isPending} className="gap-2 text-destructive">
                <ShieldOff className="w-4 h-4" /> Revoke key
              </Button>
            )}
          </div>

          {data?.envKeyConfigured && (
            <p className="text-xs text-muted-foreground">
              A key is also set in the server settings (NEXUS_SUPPORT_KEY). It keeps working alongside this one.
              Remove it from the server settings if you want this page to be the only way in.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Step 3: webhook */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Send className="w-4 h-4" /> Step 3 · Webhook (instant updates)</CardTitle>
          <CardDescription>
            With a webhook, CloudSourceHRM tells the Nexus the moment a ticket or reply arrives, instead of waiting for the
            Nexus&apos;s one-minute check. Messages are signed with a shared secret so the Nexus knows they are genuine.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* secret */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Webhook secret {hook?.secretSet && <Badge className="ml-2 bg-green-100 text-green-700">Saved</Badge>}</p>
            {newSecret && (
              <div className="rounded-lg border-2 border-green-300 bg-green-50 p-4 space-y-3">
                <p className="text-sm font-medium text-green-800">
                  Your new webhook secret. Paste it into the &quot;Webhook secret&quot; field in the Nexus. It is shown only once.
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-md border bg-white px-3 py-2 text-sm break-all select-all">{newSecret}</code>
                  <CopyButton value={newSecret} label="Copy secret" />
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={onGenSecret} disabled={genSecret.isPending || isLoading} className="gap-2">
                <KeyRound className="w-4 h-4" /> {hook?.secretSet ? "Generate a new secret" : "Generate secret"}
              </Button>
              <span className="text-xs text-muted-foreground">or paste the one the Nexus gave you:</span>
              <input
                type="password" autoComplete="off" value={secretInput} onChange={(e) => setSecretInput(e.target.value)}
                placeholder="Paste secret from the Nexus"
                className="h-9 flex-1 min-w-[220px] rounded-md border border-input bg-background px-3 text-sm"
              />
            </div>
          </div>

          {/* address */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Nexus webhook address</p>
            <p className="text-xs text-muted-foreground">
              The Nexus shows this on the CloudSourceHRM card after you add it (it looks like
              {" "}<code>https://…/webhooks/cloudsourcehrm</code>). Paste it here.
            </p>
            <input
              type="url" value={urlInput} onChange={(e) => setUrlInput(e.target.value)} placeholder="https://"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>

          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Advanced: signature format</summary>
            <div className="mt-2 space-y-1">
              <select
                value={style} onChange={(e) => setStyle(e.target.value as "hex" | "prefixed")}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="hex">Plain: X-Signature: &lt;hex&gt; (default)</option>
                <option value="prefixed">Prefixed: X-Signature: sha256=&lt;hex&gt;</option>
              </select>
              <p className="text-xs text-muted-foreground">Change this only if the Nexus rejects the signature. Both are HMAC-SHA256 of the message body.</p>
            </div>
          </details>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => saveHook.mutate()} disabled={saveHook.isPending || !urlInput.trim()} className="gap-2">
              {saved ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              {saved ? "Saved" : "Save webhook settings"}
            </Button>
            {(hook?.url || hook?.secretSet) && (
              <Button variant="outline" onClick={onOffHook} disabled={offHook.isPending} className="gap-2 text-destructive">
                <ShieldOff className="w-4 h-4" /> Switch webhooks off
              </Button>
            )}
          </div>

          {hook && (
            <div className="rounded-md bg-gray-50 border px-3 py-2 text-sm space-y-1">
              <p>
                {hook.active
                  ? <span className="text-green-700 font-medium">Webhooks are on.</span>
                  : <span className="text-yellow-700 font-medium">Webhooks are off{hook.url && !hook.secretSet ? " (secret missing)" : hook.secretSet && !hook.url ? " (address missing)" : ""}.</span>}
                {" "}Sent in the last 24 hours: <strong>{hook.stats.sentLast24h}</strong> · waiting to retry: <strong>{hook.stats.pending}</strong> ·
                gave up: <strong>{hook.stats.failed}</strong> · last sent {when(hook.stats.lastSentAt)}
              </p>
              {hook.recent.length > 0 && (
                <ul className="text-xs text-muted-foreground space-y-0.5 pt-1">
                  {hook.recent.slice(0, 5).map((e, i) => (
                    <li key={i}>
                      <span className="font-mono">{e.event}</span> · {when(e.createdAt)} ·{" "}
                      {e.status === "sent" ? "delivered" : e.status === "failed" ? "gave up" : `retrying (try ${e.attempts})`}
                      {e.lastError ? ` · ${e.lastError}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 4 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Step 4 · Add CloudSourceHRM in the Nexus</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal pl-5 text-sm space-y-1.5">
            <li>Open the Nexus, go to <strong>Apps</strong>, and choose <strong>Add application</strong>.</li>
            <li>Application name: <strong>CloudSourceHRM</strong>.</li>
            <li>Support API address: paste the address from Step 1.</li>
            <li>API key: paste the key from Step 2.</li>
            <li>Webhook secret: paste the secret from Step 3.</li>
            <li>Save. Copy the <strong>webhook address</strong> shown on the new CloudSourceHRM card and paste it into Step 3 above.</li>
            <li>Press <strong>Test connection</strong> in the Nexus. The status at the top of this page turns to Connected.</li>
          </ol>
        </CardContent>
      </Card>

      {/* Recent activity */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent activity</CardTitle>
          <CardDescription>The last calls from the Nexus and changes made to the key on this page.</CardDescription>
        </CardHeader>
        <CardContent>
          {!data?.recent?.length ? (
            <p className="text-sm text-muted-foreground">Nothing yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-4">When</th><th className="py-2 pr-4">Who</th>
                    <th className="py-2 pr-4">What</th><th className="py-2">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.map((r, i) => (
                    <tr key={i} className="border-t">
                      <td className="py-2 pr-4 whitespace-nowrap">{when(r.at)}</td>
                      <td className="py-2 pr-4">{r.agent ?? "-"}</td>
                      <td className="py-2 pr-4 font-mono text-xs">{r.method === "ADMIN" ? r.path : `${r.method} ${r.path}`}</td>
                      <td className="py-2">
                        <Badge className={r.status < 400 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}>{r.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
