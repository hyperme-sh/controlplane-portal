import { CreateUserDto, Gender, Permission, type MeResponseDto } from "@/api";
import { useProfileImage } from "@/hooks/use-profile-image";
import { keycloak } from "@/lib/keycloak";
import { getApiClient, getTenant } from "@/lib/utils";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";

const notProtectedRoutes = [
    "/password_reset_confirmation",
    "/password-reset-request",
    "/register",
    "/forgot-password",
    "/magic_link_login",
];

export type UpdateProfileType = {
    firstName: string;
    lastName: string;
    gender: Gender;
    imageUrl: string | null;
};

type AuthProviderState = {
    isLoggedIn: boolean;
    keycloakReady: boolean;
    user: MeResponseDto | null;
    can: (action: Permission) => boolean;
    onUpdateProfile: (data: UpdateProfileType) => Promise<void>;
    refreshCurrentUser: () => Promise<void>;
    accessToken: string;
    /** Redirects to Keycloak (password form removed). */
    login: (data?: { email: string; password: string }) => Promise<void>;
    register: (data?: CreateUserDto) => Promise<void>;
    resendActivationEmail: () => Promise<void>;
    logoutKeycloak: () => Promise<void>;
};

const authContext = createContext<AuthProviderState>({
    isLoggedIn: false,
    keycloakReady: false,
    user: null,
    can: () => false,
    onUpdateProfile: async () => {},
    refreshCurrentUser: async () => {},
    accessToken: "",
    login: async () => {},
    register: async () => {},
    resendActivationEmail: async () => {},
    logoutKeycloak: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [keycloakReady, setKeycloakReady] = useState(false);
    const [isLoggedInState, setIsLoggedInState] = useState(false);
    const [user, setUser] = useState<MeResponseDto | null>(null);
    const [accessToken, setAccessToken] = useState("");

    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { getProfileImage } = useProfileImage(accessToken);

    const syncFromKeycloak = useCallback(async () => {
        if (!keycloak) {
            return;
        }
        try {
            await keycloak.updateToken(30);
        } catch {
            setIsLoggedInState(false);
            setUser(null);
            setAccessToken("");
            return;
        }
        const t = keycloak.token;
        if (!t || !keycloak.authenticated) {
            setIsLoggedInState(false);
            setUser(null);
            setAccessToken("");
            return;
        }
        setAccessToken(t);
        try {
            const apiClient = getApiClient(t);
            const u = await apiClient.account.readUsersMeApiV1AccountMeGet();
            let imageUrl = u.image_url;
            if (u.image_url) {
                imageUrl = await getProfileImage(u.image_url);
            }
            setUser({ ...u, image_url: imageUrl });
            setIsLoggedInState(true);
        } catch (e) {
            console.error("Failed to load /account/me:", e);
            setIsLoggedInState(false);
            setUser(null);
            setAccessToken("");
        }
    }, [getProfileImage]);

    useEffect(() => {
        if (!keycloak) {
            setKeycloakReady(true);
            return;
        }
        void (async () => {
            try {
                const ok = await keycloak.init({
                    onLoad: "check-sso",
                    pkceMethod: "S256",
                });
                if (ok && keycloak.authenticated) {
                    await syncFromKeycloak();
                }
            } catch (e) {
                console.error("Keycloak init failed:", e);
            } finally {
                setKeycloakReady(true);
            }
        })();
    }, [syncFromKeycloak]);

    useEffect(() => {
        const worker = new Worker(new URL("../../worker.ts", import.meta.url));
        worker.addEventListener("message", () => {});
        window.addEventListener("tenant_set", () => {
            const tenant = getTenant();
            if (tenant) {
                worker.postMessage({ tenantId: tenant.id });
            }
        });
        window.addEventListener("tenant_removed", () => {
            worker.postMessage({ tenantId: null });
        });
        return () => worker.terminate();
    }, []);

    useEffect(() => {
        if (notProtectedRoutes.includes(pathname)) {
            return;
        }
        if (keycloakReady && keycloak?.authenticated) {
            void syncFromKeycloak();
        }
    }, [pathname, keycloakReady, syncFromKeycloak]);

    async function resendActivationEmail() {
        toast.message("Use Keycloak account settings / email verification.", {
            position: "top-right",
        });
    }

    function can(action: Permission) {
        return user?.role?.permissions?.includes(action) ?? false;
    }

    async function onUpdateProfile(data: UpdateProfileType) {
        if (!user) return;
        if (keycloak) {
            try {
                await keycloak.updateToken(30);
            } catch {
                toast.error("Session expired; please sign in again.");
                navigate("/login");
                return;
            }
        }
        const t = keycloak?.token ?? accessToken;
        try {
            const apiClient = getApiClient(t);
            await apiClient.users.updateUserApiV1UsersUserIdPut({
                userId: user.id,
                requestBody: {
                    first_name: data.firstName,
                    last_name: data.lastName,
                    gender: data.gender,
                },
            });
            toast.success("Profile updated successfully", { richColors: true });
            await syncFromKeycloak();
        } catch (error) {
            console.error("Error updating profile:", error);
            toast.error("Failed to update profile", { richColors: true });
        }
    }

    async function refreshCurrentUser() {
        await syncFromKeycloak();
    }

    async function login(_data?: { email: string; password: string }) {
        if (!keycloak) {
            toast.error(
                "Set VITE_KEYCLOAK_URL, VITE_KEYCLOAK_REALM, VITE_KEYCLOAK_CLIENT_ID in .env"
            );
            return;
        }
        await keycloak.login();
    }

    async function register(_data?: CreateUserDto) {
        if (!keycloak) {
            toast.error("Keycloak is not configured.");
            return;
        }
        await keycloak.register();
    }

    async function logoutKeycloak() {
        if (!keycloak) {
            setUser(null);
            setAccessToken("");
            setIsLoggedInState(false);
            navigate("/login");
            return;
        }
        await keycloak.logout({ redirectUri: window.location.origin + "/login" });
    }

    return (
        <authContext.Provider
            value={{
                isLoggedIn: isLoggedInState,
                keycloakReady,
                user,
                can,
                onUpdateProfile,
                refreshCurrentUser,
                accessToken,
                login,
                register,
                resendActivationEmail,
                logoutKeycloak,
            }}
        >
            {children}
        </authContext.Provider>
    );
}

export function useAuthContext() {
    const context = useContext(authContext);
    if (!context) {
        throw new Error("useAuthContext must be used within an AuthProvider");
    }
    return context;
}
