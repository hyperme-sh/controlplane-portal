import { useContext } from "react";
import { AppConfigContext } from "./app-config-context";

export function useAppConfig() {
    return useContext(AppConfigContext);
}
