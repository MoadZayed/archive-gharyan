import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

const DATA_SAVER_STORAGE_KEY = "gita_data_saver";

interface DataSaverContextValue {
  dataSaverEnabled: boolean;
  setDataSaverEnabled: (enabled: boolean) => void;
  toggleDataSaver: () => void;
  isSyncing: boolean;
}

const DataSaverContext = createContext<DataSaverContextValue>({
  dataSaverEnabled: false,
  setDataSaverEnabled: () => {},
  toggleDataSaver: () => {},
  isSyncing: false,
});

export function DataSaverProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [dataSaverEnabled, setLocalState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DATA_SAVER_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const setServerMutation = trpc.library.setDataSaver.useMutation();

  useEffect(() => {
    if (user && typeof (user as any).dataSaverEnabled === "boolean") {
      const serverVal = Boolean((user as any).dataSaverEnabled);
      try {
        if (localStorage.getItem(DATA_SAVER_STORAGE_KEY) === null) {
          setLocalState(serverVal);
          localStorage.setItem(DATA_SAVER_STORAGE_KEY, serverVal ? "1" : "0");
        }
      } catch {}
    }
  }, [user]);

  const setDataSaverEnabled = useCallback(
    (enabled: boolean) => {
      setLocalState(enabled);
      try {
        localStorage.setItem(DATA_SAVER_STORAGE_KEY, enabled ? "1" : "0");
      } catch {}
      if (user && user.role === "student") {
        setServerMutation.mutate({ enabled });
      }
    },
    [user, setServerMutation]
  );

  const toggleDataSaver = useCallback(() => {
    setDataSaverEnabled(!dataSaverEnabled);
  }, [dataSaverEnabled, setDataSaverEnabled]);

  return (
    <DataSaverContext.Provider
      value={{
        dataSaverEnabled,
        setDataSaverEnabled,
        toggleDataSaver,
        isSyncing: setServerMutation.isPending,
      }}
    >
      {children}
    </DataSaverContext.Provider>
  );
}

export function useDataSaver() {
  return useContext(DataSaverContext);
}
