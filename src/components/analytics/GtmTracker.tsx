import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
  }
}

/**
 * Tracks SPA virtual pageviews via Google Tag Manager (dataLayer)
 * without duplicating the initial page load event that GTM automatically handles.
 */
export function GtmTracker() {
  const location = useLocation();
  const isInitialLoad = useRef(true);
  const lastTrackedPath = useRef<string | null>(null);

  useEffect(() => {
    const currentPath = location.pathname + location.search + location.hash;

    // 1. Skip the initial page load to prevent duplicate pageview with GTM's native gtm.js initialization
    if (isInitialLoad.current) {
      isInitialLoad.current = false;
      lastTrackedPath.current = currentPath;
      return;
    }

    // 2. Prevent duplicate fires if the URL path has not changed
    if (lastTrackedPath.current === currentPath) {
      return;
    }
    lastTrackedPath.current = currentPath;

    // 3. Defer slightly to ensure page component useEffects have updated document.title
    const timer = setTimeout(() => {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: "page_view",
        page_path: currentPath,
        page_location: window.location.href,
        page_title: document.title,
      });
    }, 50);

    return () => clearTimeout(timer);
  }, [location.pathname, location.search, location.hash]);

  return null;
}
