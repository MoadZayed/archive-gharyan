import React, { createContext, useContext, useEffect, useState } from "react";

export type GenderTheme = "male" | "female";
export type ModeTheme = "dark" | "light";

interface ThemeContextType {
  gender: GenderTheme;
  mode: ModeTheme;
  theme: ModeTheme;
  setGender: (gender: GenderTheme) => void;
  setMode: (mode: ModeTheme) => void;
  toggleMode: () => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const MODE_STORAGE_KEY = "gita-mode-v2";

interface ThemeProviderProps {
  children: React.ReactNode;
  defaultTheme?: ModeTheme;
  switchable?: boolean;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  defaultTheme = "light",
}) => {
  const [gender, setGenderState] = useState<GenderTheme>(() => {
    const saved = localStorage.getItem("gita-gender");
    if (saved === "male" || saved === "female") return saved;
    return "male";
  });

  const [mode, setModeState] = useState<ModeTheme>(() => {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
    return defaultTheme;
  });

  useEffect(() => {
    localStorage.setItem("gita-gender", gender);
    document.documentElement.setAttribute("data-gender", gender);
  }, [gender]);

  useEffect(() => {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
    document.documentElement.setAttribute("data-mode", mode);
    document.documentElement.style.colorScheme = mode;
  }, [mode]);

  const setGender = (newGender: GenderTheme) => {
    setGenderState(newGender);
  };

  const setMode = (newMode: ModeTheme) => {
    setModeState(newMode);
  };

  const toggleMode = () => {
    setModeState((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <ThemeContext.Provider
      value={{
        gender,
        mode,
        theme: mode,
        setGender,
        setMode,
        toggleMode,
        toggleTheme: toggleMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
