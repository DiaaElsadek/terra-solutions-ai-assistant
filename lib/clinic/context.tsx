"use client";

/**
 * Global Clinic Context Provider.
 *
 * Manages the active Terra Solutions clinic selection across Chat, Search,
 * and other authenticated features with hydration-safe localStorage persistence
 * and cross-tab synchronization.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  DEFAULT_CLINIC_ID,
  getClinicConfig,
  getPublicClinicList,
  isValidClinicId,
  toPublicClinicInfo,
} from "@/constants/clinics";
import { STORAGE_KEYS } from "@/constants/config";
import * as storage from "@/lib/storage/local-storage";
import type { ClinicId, ClinicPublicInfo } from "@/types/clinic-search";

interface ClinicContextValue {
  clinics: ClinicPublicInfo[];
  selectedClinicId: ClinicId;
  selectedClinic: ClinicPublicInfo;
  isHydrated: boolean;
  /** Monotonic revision incremented on every clinic change for stale-request guards. */
  clinicRevision: number;
  setSelectedClinicId: (clinicId: ClinicId) => void;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

const listeners = new Set<() => void>();

function notifyClinicListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribeClinicStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readStoredClinicId(): ClinicId {
  const stored = storage.getItem<unknown>(STORAGE_KEYS.selectedClinic, null);
  return isValidClinicId(stored) ? stored : DEFAULT_CLINIC_ID;
}

function getClientClinicSnapshot(): ClinicId {
  return readStoredClinicId();
}

function getServerClinicSnapshot(): ClinicId {
  return DEFAULT_CLINIC_ID;
}

const noopSubscribe = () => () => {};

export function ClinicProvider({ children }: { children: ReactNode }) {
  const isHydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const storedClinicId = useSyncExternalStore(
    subscribeClinicStore,
    getClientClinicSnapshot,
    getServerClinicSnapshot
  );

  const [clinicRevision, setClinicRevision] = useState(0);

  // Sync across browser tabs if another tab updates the selected clinic
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.selectedClinic) {
        setClinicRevision((r) => r + 1);
        notifyClinicListeners();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const selectedClinicId: ClinicId = isHydrated ? storedClinicId : DEFAULT_CLINIC_ID;

  const setSelectedClinicId = useCallback((nextId: ClinicId) => {
    if (!isValidClinicId(nextId)) return;
    const current = readStoredClinicId();
    storage.setItem(STORAGE_KEYS.selectedClinic, nextId);
    if (current !== nextId) {
      setClinicRevision((r) => r + 1);
    }
    notifyClinicListeners();
  }, []);

  const clinics = useMemo(() => getPublicClinicList(), []);
  const selectedClinic = useMemo(
    () => toPublicClinicInfo(getClinicConfig(selectedClinicId)),
    [selectedClinicId]
  );

  return (
    <ClinicContext.Provider
      value={{
        clinics,
        selectedClinicId,
        selectedClinic,
        isHydrated,
        clinicRevision,
        setSelectedClinicId,
      }}
    >
      {children}
    </ClinicContext.Provider>
  );
}

/** Access the global selected clinic context. Must be used within ClinicProvider. */
export function useClinic(): ClinicContextValue {
  const ctx = useContext(ClinicContext);
  if (!ctx) {
    throw new Error("useClinic must be used within a ClinicProvider");
  }
  return ctx;
}
