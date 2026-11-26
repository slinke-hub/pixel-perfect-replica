import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/features/events/auth-context";
import { meta } from "@/features/events/model";

type OAuthAuthorizationDetails = {
  client?: { name?: string | null; uri?: string | null } | null;
  redirect_uri?: string | null;
  redirect_url?: string | null;
  redirect_to?: string | null;
  scope?: string | null;
  scopes?: string[] | null;
};

type OAuthDecisionResult = {
  redirect_url?: string | null;
  redirect_to?: string | null;
};

type SupabaseOAuthApi = {
  getAuthorizationDetails: (
    authorizationId: string,
  ) => Promise<{ data: OAuthAuthorizationDetails | null; error: { message: string } | null }>;
  approveAuthorization: (
    authorizationId: string,
  ) => Promise<{ data: OAuthDecisionResult | null; error: { message: string } | null }>;
  denyAuthorization: (
    authorizationId: string,
  ) => Promise<{ data: OAuthDecisionResult | null; error: { message: string } | null }>;
};

function oauthApi(): SupabaseOAuthApi {
  const auth = supabase.auth as unknown as { oauth?: SupabaseOAuthApi };
  if (!auth.oauth) throw new Error("OAuth authorization is not available in this client.");
  return auth.oauth;
}

function formatScopeLabel(scope: string): string {
  switch (scope) {
    case "openid":
      return "Verify your account identity";
    case "email":
      return "Share your email address";
    case "profile":
      return "Share your basic profile";
    default:
      return `Additional permission requested: ${scope}`;
  }
}

function parseScopes(details: OAuthAuthorizationDetails | null): string[] {
  if (Array.isArray(details?.scopes) && details.scopes.length > 0) {
    return details.scopes.filter((s): s is string => typeof s === "string" && s.trim().length > 0);
  }
  if (typeof details?.scope === "string" && details.scope.trim().length > 0) {
    return details.scope.trim().split(/\s+/);
  }
  return [];
}

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  head: () => meta("Authorize connection", "Review and approve access to your WAHAJ event designs."),
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "",
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("Missing or expired authorization request.");
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      const next = location.pathname + location.searchStr;
      throw redirect({ to: "/auth", search: { next } });
    }
  },
  loader: async ({ location }) => {
    const authorizationId = new URLSearchParams(location.searchStr).get("authorization_id") ?? "";
    if (!authorizationId) throw new Error("Missing or expired authorization request.");
    const { data, error } = await oauthApi().getAuthorizationDetails(authorizationId);
    if (error) throw new Error(error.message);
    const immediate = data?.redirect_url ?? data?.redirect_to;
    if (immediate && !data?.client) throw redirect({ href: immediate });
    return data;
  },
  component: Consent,
  errorComponent: ({ error }) => (
    <main className="auth-layout">
      <Sparkles className="text-primary size-8 mb-6" strokeWidth={1} />
      <h1 className="section-heading">Connection unavailable</h1>
      <p className="text-sm text-muted-foreground mt-3 leading-6">
        {error instanceof Error ? error.message : "Could not load this authorization request."}
      </p>
      <Button asChild className="mt-6">
        <Link to="/">Return to WAHAJ</Link>
      </Button>
    </main>
  ),
});

function Consent() {
  const details = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const { user } = useAccount();
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clientName = details?.client?.name?.trim() || "An external assistant";
  const scopes = parseScopes(details);
  const redirectHost = (() => {
    const raw = details?.redirect_uri ?? details?.client?.uri;
    if (!raw) return null;
    try {
      return new URL(raw).origin;
    } catch {
      return raw;
    }
  })();

  async function decide(approve: boolean) {
    setBusy(approve ? "approve" : "deny");
    setError(null);
    try {
      const { data, error: decisionError } = approve
        ? await oauthApi().approveAuthorization(authorization_id)
        : await oauthApi().denyAuthorization(authorization_id);
      if (decisionError) {
        setError(decisionError.message);
        setBusy(null);
        return;
      }
      const target = data?.redirect_url ?? data?.redirect_to;
      if (!target) {
        setError("No redirect returned by the authorization server.");
        setBusy(null);
        return;
      }
      window.location.href = target;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to complete authorization.");
      setBusy(null);
    }
  }

  return (
    <main className="auth-layout">
      <Sparkles className="text-primary size-8 mb-6" strokeWidth={1} />
      <p className="eyebrow mb-3">ACCOUNT ACCESS REQUEST</p>
      <h1 className="section-heading">Connect {clientName} to WAHAJ</h1>
      <p className="text-sm text-muted-foreground mt-3 leading-6">
        This lets {clientName} use WAHAJ as you. {clientName} will be able to call WAHAJ&apos;s enabled tools while you are signed in.
      </p>

      <div className="mt-6 border border-border rounded-md p-5 space-y-4 text-xs">
        {user?.email && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Signed in as</span>
            <span className="font-medium text-right">{user.email}</span>
          </div>
        )}
        {redirectHost && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Redirect destination</span>
            <span className="font-medium text-right break-all">{redirectHost}</span>
          </div>
        )}
        {scopes.length > 0 && (
          <div className="border-t border-border pt-4">
            <p className="text-muted-foreground mb-2">Identity details requested</p>
            <ul className="space-y-1.5">
              {scopes.map((scope) => (
                <li key={scope} className="flex items-center gap-2">
                  <ShieldCheck className="size-3.5 text-primary shrink-0" />
                  <span>{formatScopeLabel(scope)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="border-t border-border pt-4">
          <p className="text-muted-foreground mb-2">WAHAJ tools available</p>
          <ul className="space-y-1.5 text-muted-foreground">
            <li>View your saved event projects, concepts, and budgets</li>
            <li>Update décor checklist selections on your projects</li>
            <li>Browse WAHAJ style options and color palettes</li>
          </ul>
        </div>
        <p className="border-t border-border pt-4 text-muted-foreground leading-5">
          This does not bypass WAHAJ&apos;s permissions or backend policies.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive mt-4 leading-6">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3">
        <Button size="lg" className="w-full" disabled={busy !== null} onClick={() => decide(true)}>
          {busy === "approve" && <LoaderCircle className="animate-spin" />}
          Approve connection
        </Button>
        <Button size="lg" variant="outline" className="w-full" disabled={busy !== null} onClick={() => decide(false)}>
          {busy === "deny" && <LoaderCircle className="animate-spin" />}
          Cancel connection
        </Button>
      </div>
    </main>
  );
}