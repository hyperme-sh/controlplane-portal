import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NavLink, useNavigate } from "react-router";
import { Logo } from "@/components/shared/logo";
import { useAuthContext } from "@/components/providers/use-auth-context";
import { useEffect } from "react";
import { isKeycloakConfigured } from "@/lib/keycloak";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function Register() {
    const navigate = useNavigate();
    const { register, keycloakReady, isLoggedIn } = useAuthContext();

    useEffect(() => {
        if (keycloakReady && isLoggedIn) {
            navigate("/dashboard", { replace: true });
        }
    }, [keycloakReady, isLoggedIn, navigate]);

    return (
        <div className="flex flex-col items-center justify-center pt-10 pb-10">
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
                                Set VITE_KEYCLOAK_* variables (see .env.example).
                            </AlertDescription>
                        </Alert>
                    )}
                    <p className="text-sm text-muted-foreground text-center">
                        Registration is handled by Keycloak. If self-registration is disabled
                        in the realm, ask an administrator for an account.
                    </p>
                    <Button
                        type="button"
                        className="w-full"
                        disabled={!keycloakReady || !isKeycloakConfigured()}
                        onClick={() => void register()}
                    >
                        Register with Keycloak
                    </Button>
                    <div className="text-center text-sm">
                        <NavLink to="/login" className="text-primary underline">
                            Back to sign in
                        </NavLink>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
