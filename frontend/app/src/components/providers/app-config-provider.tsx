import type {
    AppConfigurationDto,
    NotificationBannerSettingDto,
    TenantDto,
} from "@/api";
import { getApiClient, setTenant } from "@/lib/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppConfigContext } from "./app-config-context";
import { useAuthContext } from "./use-auth-context";

interface AppConfigProviderProps {
    children: React.ReactNode;
}

export function AppConfigProvider({ children }: AppConfigProviderProps) {
    const { accessToken } = useAuthContext();

    const [appConfig, setAppConfig] = useState<AppConfigurationDto>({
        is_multi_tenant_enabled: false,
        multi_tenancy_strategy: "none",
        host_main_domain: "",
        is_user_logged_in: false,
        user_preferences: {
            preferences: {},
            user_id: "",
        },
        current_tenant: null,
        environment: "development",
    });
    const [shouldShowTenantSelection, setShouldShowTenantSelection] =
        useState(false);
    const [notificationBannerSetting, setNotificationBannerSetting] =
        useState<NotificationBannerSettingDto>({
            is_enabled: false,
            message: "",
        });

    const reloadAppConfig = useCallback(async function reloadAppConfig() {
        try {
            const [config, notificationSetting] = await Promise.all([
                getApiClient(accessToken).appConfiguration.getAppConfigurationApiV1AppConfigurationGet(),
                getApiClient(accessToken).notifications.getNotificationBannerApiV1NotificationsBannerGet(),
            ]);
            setAppConfig(config);
            setNotificationBannerSetting(notificationSetting);
        } catch (e) {
            console.error("reloadAppConfig failed:", e);
        }
    }, [accessToken]);

    useEffect(() => {
        const fetchConfig = async () => {
            try {
                const [config, notificationSetting] = await Promise.all([
                    getApiClient(accessToken).appConfiguration.getAppConfigurationApiV1AppConfigurationGet(),
                    getApiClient(accessToken).notifications.getNotificationBannerApiV1NotificationsBannerGet(),
                ]);
                setAppConfig(config);
                setNotificationBannerSetting(notificationSetting);
                if (config.is_multi_tenant_enabled === false) {
                    setTenant(null);
                }
            } catch (e) {
                console.error(
                    "App configuration request failed. Start the gateway (e.g. docker compose) and ensure Vite proxies /api — see frontend/app/.env.example:",
                    e
                );
            }
        };
        void fetchConfig();
    }, [accessToken]);

    useEffect(() => {
        if (appConfig.is_multi_tenant_enabled && !appConfig.current_tenant) {
            setShouldShowTenantSelection(true);
        }
        if (appConfig.current_tenant) {
            setTenant(appConfig.current_tenant);
        }
    }, [appConfig, accessToken, appConfig.current_tenant]);

    const redirectToTenantDomain = useCallback(
        (tenant: TenantDto) => {
            const host = window.location.hostname;
            if (host === "localhost" || host === "127.0.0.1") {
                return;
            }
            const protocol =
                appConfig.environment === "development" ? "http" : "https";
            const port =
                appConfig.environment === "development" && window.location.port
                    ? `:${window.location.port}`
                    : "";
            const url = `${protocol}://${tenant.custom_domain || tenant.subdomain}${port}`;
            const currentHostname = window.location.hostname;
            if (tenant.custom_domain) {
                if (currentHostname !== tenant.custom_domain) {
                    window.location.href = url;
                }
            } else if (currentHostname !== tenant.subdomain) {
                window.location.href = url;
            }
        },
        [appConfig.environment]
    );

    const value = useMemo(
        () => ({
            ...appConfig,
            reloadAppConfig,
            shouldShowTenantSelection,
            redirectToTenantDomain,
            notificationBannerSetting,
        }),
        [
            appConfig,
            reloadAppConfig,
            shouldShowTenantSelection,
            redirectToTenantDomain,
            notificationBannerSetting,
        ]
    );

    return (
        <AppConfigContext.Provider value={value}>
            {children}
        </AppConfigContext.Provider>
    );
}
