import { LoginClient } from "@/app/login/login-client";
import { safeCallbackUrl } from "@/lib/auth-guard";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const params = await searchParams;
  return <LoginClient callbackUrl={safeCallbackUrl(params.callbackUrl)} />;
}
