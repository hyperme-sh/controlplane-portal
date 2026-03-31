import { createContext } from "react";
import type {
    AppConfigurationDto,
    NotificationBannerSettingDto,
    TenantDto,
} from "@/api";

export interface AppConfigContextValue extends AppConfigurationDto {
    reloadAppConfig: () => Promise<void>;
    shouldShowTenantSelection?: boolean;
    redirectToTenantDomain: (tenant: TenantDto) => void;
    notificationBannerSetting: NotificationBannerSettingDto;
}

export const defaultAppConfigContextValue: AppConfigContextValue = {
    is_multi_tenant_enabled: false,
    multi_tenancy_strategy: "none",
    host_main_domain: "",
    is_user_logged_in: false,
    user_preferences: {
        preferences: {},
        user_id: "",
    },
    reloadAppConfig: async () => {},
    redirectToTenantDomain: () => {},
    environment: "development",
    notificationBannerSetting: {
        is_enabled: false,
        message: "",
    },
};

export const AppConfigContext = createContext<AppConfigContextValue>(
    defaultAppConfigContextValue
);
