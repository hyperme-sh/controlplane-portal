"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountMe } from "@/hooks/use-account-me";
import { publicSetting, usesInternalQuota } from "@/lib/public-runtime-config";
import { userServiceFetch } from "@/lib/portal-fetch";

const PROVIDERS = [
  { alias: "microsoft", label: "Microsoft" },
  { alias: "github", label: "GitHub" },
  { alias: "google", label: "Google" },
] as const;

function providerStart(alias: string): string {
  const next = "/dashboard/register";
  return `/signup?provider=${alias}&callbackUrl=${encodeURIComponent(next)}`;
}

export function RegisterPage() {
  const account = useAccountMe();
  const me = account.data;
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!me) return;
    setFirstName(me.first_name ?? "");
    setLastName(me.last_name ?? "");
  }, [me]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!me?.id) {
      setError("Sign in before registering this account.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await userServiceFetch(`/api/v1/users/${me.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
        }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration did not save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Register</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign in with Microsoft, GitHub, or Google first. This form saves the
          account after that login. New email and password accounts are not
          available.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Identity provider</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {PROVIDERS.map((provider) => (
            <a
              key={provider.alias}
              className={buttonVariants({ variant: "outline" })}
              href={providerStart(provider.alias)}
            >
              {provider.label}
            </a>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={(event) => void onSubmit(event)}>
            <div>
              <Label htmlFor="reg-email">Email</Label>
              <Input id="reg-email" value={me?.email ?? ""} readOnly />
            </div>
            <div>
              <Label htmlFor="reg-first">First name</Label>
              <Input
                id="reg-first"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="reg-last">Last name</Label>
              <Input
                id="reg-last"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={saving || !me}>
              {saving ? "Saving…" : "Save registration"}
            </Button>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {done && (
              <p className="text-sm">
                Registration saved.{" "}
                {!usesInternalQuota() && publicSetting("NEXT_PUBLIC_VERIFICATION_ENABLED") === "true" ? (
                  <Link href="/dashboard/register/verification">Verify contact details</Link>
                ) : (
                  <Link href="/dashboard/hypermesh/enroll">Continue to Hypermesh</Link>
                )}
              </p>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
