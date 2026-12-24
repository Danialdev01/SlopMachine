import { useEffect } from "react";
import { useRevalidator } from "react-router";

/** Reloads the page's data every few seconds while something is running and the tab is visible. */
export function useRefresh(on: boolean, seconds = 3) {
  const { revalidate, state } = useRevalidator();
  useEffect(() => {
    if (!on || state !== "idle") return;
    const timer = setTimeout(function again() {
      if (document.visibilityState === "visible") void revalidate();
    }, seconds * 1000);
    const shown = () => { if (document.visibilityState === "visible") void revalidate(); };
    document.addEventListener("visibilitychange", shown);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", shown); };
  }, [on, state, revalidate, seconds]);
}
