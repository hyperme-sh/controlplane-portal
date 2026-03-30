import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { NavLink } from "react-router";
import { Logo } from "@/components/shared/logo";
import { useAppConfig } from "@/components/providers/app-config-provider";
import { TenantSelection } from "../tenant/tenant-selection";
import { useAuthContext } from "@/components/providers/auth-provider";
import { isKeycloakConfigured } from "@/lib/keycloak";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function Login() {
    const [error, setError] = useState<string | null>(null);
    const { login, keycloakReady } = useAuthContext();
    const appConfig = useAppConfig();

    useEffect(() => {
        if (appConfig.current_tenant) {
            appConfig.redirectToTenantDomain(appConfig.current_tenant);
        }
    }, [appConfig]);

    async function onKeycloakLogin() {
        setError(null);
        try {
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
                    <Button
                        type="button"
                        className="w-full"
                        disabled={!keycloakReady || !isKeycloakConfigured()}
                        onClick={() => void onKeycloakLogin()}
                    >
                        Continue with Keycloak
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
