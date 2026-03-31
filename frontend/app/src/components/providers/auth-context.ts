import { createContext } from "react";
import type { CreateUserDto, Gender, Permission, MeResponseDto } from "@/api";

export type UpdateProfileType = {
    firstName: string;
    lastName: string;
    gender: Gender;
    imageUrl: string | null;
};

export type AuthProviderState = {
    isLoggedIn: boolean;
    keycloakReady: boolean;
    user: MeResponseDto | null;
    can: (action: Permission) => boolean;
    onUpdateProfile: (data: UpdateProfileType) => Promise<void>;
    refreshCurrentUser: () => Promise<void>;
    accessToken: string;
    login: (data?: { email: string; password: string }) => Promise<void>;
    register: (data?: CreateUserDto) => Promise<void>;
    resendActivationEmail: () => Promise<void>;
    logoutKeycloak: () => Promise<void>;
};

export const defaultAuthContextValue: AuthProviderState = {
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
};

export const AuthContext = createContext<AuthProviderState>(defaultAuthContextValue);
