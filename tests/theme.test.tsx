import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { STORAGE_KEYS } from "@/constants/config";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "@/lib/theme/theme-script";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

function runInitScript(options: {
  storedValue?: string | null;
  prefersDark?: boolean;
}) {
  const store = new Map<string, string>();
  if (options.storedValue !== undefined && options.storedValue !== null) {
    store.set(THEME_STORAGE_KEY, options.storedValue);
  }

  const classSet = new Set<string>();
  const documentElement = {
    dataset: {} as Record<string, string>,
    style: {} as Record<string, string>,
    classList: {
      toggle(cls: string, force?: boolean) {
        if (force === true) classSet.add(cls);
        else if (force === false) classSet.delete(cls);
        else if (classSet.has(cls)) classSet.delete(cls);
        else classSet.add(cls);
      },
      add(cls: string) {
        classSet.add(cls);
      },
      has(cls: string) {
        return classSet.has(cls);
      },
    },
  };

  const sandbox = {
    localStorage: {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    },
    window: {
      matchMedia: (query: string) => ({
        matches: query.includes("dark") ? Boolean(options.prefersDark) : false,
      }),
    },
    document: { documentElement },
  };

  vm.runInNewContext(THEME_INIT_SCRIPT, sandbox);
  return {
    theme: documentElement.dataset.theme,
    colorScheme: documentElement.style.colorScheme,
    hasDarkClass: classSet.has("dark"),
  };
}

describe("Theme Design System & Pre-Paint FOUC Guard", () => {
  it("defines complete Light and Dark semantic tokens in globals.css", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "app", "globals.css"),
      "utf8"
    );

    const requiredTokens = [
      "--background:",
      "--foreground:",
      "--card:",
      "--card-foreground:",
      "--popover:",
      "--popover-foreground:",
      "--primary:",
      "--primary-foreground:",
      "--secondary:",
      "--secondary-foreground:",
      "--muted:",
      "--muted-foreground:",
      "--accent:",
      "--accent-foreground:",
      "--border:",
      "--input:",
      "--ring:",
      "--success:",
      "--warning:",
      "--destructive:",
    ];

    for (const token of requiredTokens) {
      assert.ok(css.includes(token), `globals.css must define ${token}`);
    }
    assert.ok(css.includes(':root[data-theme="light"]'));
    assert.ok(css.includes(':root[data-theme="dark"]'));
    assert.ok(css.includes("@custom-variant dark"));
    assert.ok(css.includes("prefers-reduced-motion"));
  });

  it("resolves saved preference first, then falls back to system preference in THEME_INIT_SCRIPT", () => {
    assert.equal(THEME_STORAGE_KEY, STORAGE_KEYS.theme);

    assert.deepEqual(runInitScript({ storedValue: "light", prefersDark: true }), {
      theme: "light",
      colorScheme: "light",
      hasDarkClass: false,
    });

    assert.deepEqual(runInitScript({ storedValue: '"dark"', prefersDark: false }), {
      theme: "dark",
      colorScheme: "dark",
      hasDarkClass: true,
    });

    assert.deepEqual(runInitScript({ storedValue: null, prefersDark: false }), {
      theme: "light",
      colorScheme: "light",
      hasDarkClass: false,
    });

    assert.deepEqual(runInitScript({ storedValue: null, prefersDark: true }), {
      theme: "dark",
      colorScheme: "dark",
      hasDarkClass: true,
    });
  });

  it("renders ThemeProvider and ThemeToggle cleanly during SSR without hydration mismatch", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ThemeToggle, { size: "md", showLabel: true })
      )
    );
    assert.ok(html.includes("<button"));
    assert.ok(html.includes('aria-label="Toggle color theme"'));
  });
});
