"use client";

import { useCallback } from "react";
import { useAuth } from "./auth";

/** Llamadas a las rutas del servidor con el token de la sesión. Los errores traen texto para mostrar. */
export function useApi() {
  const { getToken } = useAuth();
  return useCallback(
    async (path: string, init?: RequestInit) => {
      const token = await getToken();
      const response = await fetch(path, {
        ...init,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "La operación no se pudo completar.");
      return body;
    },
    [getToken],
  );
}
