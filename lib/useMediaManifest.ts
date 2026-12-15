"use client";

import { useEffect, useState } from "react";
import { fetchMediaManifest, type MediaManifest } from "./media";

/**
 * The media manifest, fetched once per page load and cached in memory for
 * the whole session (a page refresh re-fetches it). Concurrent mounts share
 * one in-flight request. A failed fetch caches null for the session: cards
 * fall back to stored/YouTube thumbnails and a reload retries.
 */
let cachedManifest: MediaManifest | null = null;
let manifestLoaded = false;
let inflight: Promise<MediaManifest | null> | null = null;

function loadManifestOnce(): Promise<MediaManifest | null> {
  if (manifestLoaded) return Promise.resolve(cachedManifest);
  if (!inflight) {
    inflight = fetchMediaManifest()
      .then((manifest) => {
        cachedManifest = manifest;
        manifestLoaded = true;
        return manifest;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useMediaManifest(): MediaManifest | null {
  const [manifest, setManifest] = useState<MediaManifest | null>(() =>
    manifestLoaded ? cachedManifest : null,
  );

  useEffect(() => {
    let cancelled = false;
    void loadManifestOnce().then((next) => {
      if (!cancelled) setManifest(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return manifest;
}
