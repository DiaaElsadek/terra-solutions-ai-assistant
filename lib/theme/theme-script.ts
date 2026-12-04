import { STORAGE_KEYS } from "@/constants/config";

export const THEME_STORAGE_KEY = STORAGE_KEYS.theme;

/**
 * Synchronous pre-paint script injected in root `<head>` to resolve saved or system
 * theme before first paint, eliminating light/dark FOUC across SSR and hydration.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var s=localStorage.getItem(k);if(s){s=s.replace(/^"|"$/g,'')}var t=(s==='light'||s==='dark')?s:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');var r=document.documentElement;r.dataset.theme=t;r.classList.toggle('dark',t==='dark');r.style.colorScheme=t}catch(e){var r=document.documentElement;r.dataset.theme='dark';r.classList.add('dark');r.style.colorScheme='dark'}})();`;
