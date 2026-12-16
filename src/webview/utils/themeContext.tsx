import * as React from 'react';
import { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextType {
  theme: ThemeMode;
}

const ThemeContext = createContext<ThemeContextType>({ theme: 'dark' });

// VS Code sets these classes on <body> and swaps them when the user changes theme.
const detectVSCodeTheme = (): ThemeMode => {
  const classes = document.body.classList;
  return classes.contains('vscode-light') || classes.contains('vscode-high-contrast-light') ? 'light' : 'dark';
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [theme, setTheme] = useState<ThemeMode>(detectVSCodeTheme);

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(detectVSCodeTheme()));
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return (
    <ThemeContext.Provider value={{ theme }}>
      <div
        data-theme={theme}
        style={{
          width: '100%',
          height: '100%',
          transition: 'background-color 0.3s ease, color 0.3s ease'
        }}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
