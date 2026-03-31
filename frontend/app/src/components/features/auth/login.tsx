import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { NavLink, useNavigate } from "react-router";
import { Logo } from "@/components/shared/logo";
import { useAppConfig } from "@/components/providers/use-app-config";
import { TenantSelection } from "../tenant/tenant-selection";
import { useAuthContext } from "@/components/providers/use-auth-context";
import { isKeycloakConfigured, keycloak } from "@/lib/keycloak";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function Login() {
    const [error, setError] = useState<string | null>(null);
    const navigate = useNavigate();
    const { login, keycloakReady, isLoggedIn, refreshCurrentUser, logoutKeycloak } =
        useAuthContext();
    const appConfig = useAppConfig();

    const kcSessionWithoutAppUser =
        Boolean(keycloak?.authenticated) && keycloakReady && !isLoggedIn;

    useEffect(() => {
        if (keycloakReady && isLoggedIn) {
            navigate("/dashboard", { replace: true });
        }
    }, [keycloakReady, isLoggedIn, navigate]);

    useEffect(() => {
        if (appConfig.current_tenant) {
            appConfig.redirectToTenantDomain(appConfig.current_tenant);
        }
    }, [appConfig.current_tenant, appConfig.redirectToTenantDomain]);

    async function onKeycloakLogin() {
        setError(null);
        try {
            // If Keycloak already has a session but /account/me failed, do not call login()
            // again — that SSO round-trip causes a redirect loop.
            if (keycloak?.authenticated) {
                await refreshCurrentUser();
                return;
            }
            await login();
        } catch {
            setError("Sign-in failed. Is Keycloak running and realm imported?");
        }
    }

    return (
        <div className="flex flex-col items-center justify-center pt-10 pb-10">
            {appConfig.shouldShowTenantSelection && <TenantSelection />}
            <Card className="w-full max-w-md shadow-lg">
                <CardHeader>
                    <CardTitle className="text-2xl font-bold text-center">
                        <Logo className="justify-center" showText={false} size="sm" />
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    {!isKeycloakConfigured() && (
                        <Alert variant="destructive">
                            <AlertTitle>Keycloak env missing</AlertTitle>
                            <AlertDescription>
                                Set VITE_KEYCLOAK_URL, VITE_KEYCLOAK_REALM, and
                                VITE_KEYCLOAK_CLIENT_ID (see docs/oidc-console.md).
                            </AlertDescription>
                        </Alert>
                    )}
                    {isKeycloakConfigured() && kcSessionWithoutAppUser && (
                        <Alert variant="destructive">
                            <AlertTitle>Signed in with Keycloak, API did not load your user</AlertTitle>
                            <AlertDescription className="space-y-2">
                                <p>
                                    The gateway rejected <code className="text-xs">/account/me</code> or
                                    your user is not provisioned (email must match a row seeded or created
                                    from Keycloak claims). Fix the API, then retry — or sign out of Keycloak
                                    to use a different account.
                                </p>
                                <div className="flex flex-wrap gap-2 pt-1">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => void refreshCurrentUser()}
                                    >
                                        Retry sync
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => void logoutKeycloak()}
                                    >
                                        Sign out of Keycloak
                                    </Button>
                                </div>
                            </AlertDescription>
                        </Alert>
                    )}
                    <Button
                        type="button"
                        className="w-full"
                        disabled={!keycloakReady || !isKeycloakConfigured()}
                        onClick={() => void onKeycloakLogin()}
                    >
                        {kcSessionWithoutAppUser
                            ? "Retry loading account"
                            : "Continue with Keycloak"}
                    </Button>
                    <p className="text-xs text-muted-foreground text-center">
                        Social and enterprise IdPs are configured in Keycloak (see
                        infra/keycloak/README.md).
                    </p>
                    {error && (
                        <Alert variant="destructive">
                            <AlertTitle>Error</AlertTitle>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}
                    <div className="text-center text-sm text-muted-foreground border-t pt-4">
                        Need an account?{" "}
                        <NavLink
                            to="/register"
                            className="text-primary underline hover:text-primary/80"
                        >
                            Register via Keycloak
                        </NavLink>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
