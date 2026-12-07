import { createClient } from "@supabase/supabase-js";
import { selfHosted, localBackend } from "./localBackend";
import { personalStorageClient } from "./personalStorage";
import {runtimeSelected,runtimeBackend} from './runtimeBackend';
export const personalStorageRequired =
  !selfHosted && import.meta.env.VITE_PERSONAL_STORAGE === "true";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configured = selfHosted || Boolean(url && key);
export const supabase = selfHosted
  ? localBackend
  : configured
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: typeof window === "undefined" || window.location.pathname !== "/storage",
          flowType: "pkce",
        },
      })
    : null;
export function db() {
  if(runtimeSelected())return runtimeBackend;
  const personal = personalStorageClient();
  if (personal) return personal;
  if (personalStorageRequired)
    throw new Error(
      "Connect your own database in Storage setup before opening a workspace.",
    );
  return accountDb();
}
export function accountDb() {
  if (!supabase)
    throw new Error("Supabase is not configured. Follow the setup guide.");
  return supabase;
}
