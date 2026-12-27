'use client';

import { useEffect, useRef } from 'react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import {
  AppearancePreferences,
  DEFAULT_APPEARANCE,
  NumeralStyleId,
  applyAppearanceToDocument,
  formatDigitsByStyle,
  readLocalAppearance,
  sanitizeAppearance,
} from '@/lib/appearance';

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEXTAREA',
  'INPUT',
  'CODE',
  'PRE',
]);

function isNodeExempt(node: Node): boolean {
  let curr: Node | null = node.parentNode;
  while (curr && curr !== document.body) {
    if (curr instanceof HTMLElement) {
      if (
        SKIP_TAGS.has(curr.tagName) ||
        curr.isContentEditable ||
        curr.dataset.numeralExempt === 'true'
      ) {
        return true;
      }
    }
    curr = curr.parentNode;
  }
  return false;
}

function hasConvertibleDigits(text: string, style: NumeralStyleId): boolean {
  if (!text) return false;
  return style === 'arabic' ? /[0-9]/.test(text) : /[٠-٩]|[۰-۹]/.test(text);
}

function applyDigitsToTree(root: Node, style: NumeralStyleId) {
  if (typeof document === 'undefined') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current: Node | null = walker.nextNode();

  while (current) {
    const textVal = current.nodeValue;
    if (textVal && hasConvertibleDigits(textVal, style) && !isNodeExempt(current)) {
      const formatted = formatDigitsByStyle(textVal, style);
      if (formatted !== textVal) {
        current.nodeValue = formatted;
      }
    }
    current = walker.nextNode();
  }
}

export default function AppearanceProvider() {
  const activeStyleRef = useRef<NumeralStyleId>(DEFAULT_APPEARANCE.numeralStyle);
  const isMutatingRef = useRef(false);

  useEffect(() => {
    let active = true;
    let rafId: number | null = null;
    let settleTimer: number | null = null;
    let observerStarted = false;

    const localPrefs = readLocalAppearance();
    const initialPrefs = localPrefs || DEFAULT_APPEARANCE;
    activeStyleRef.current = initialPrefs.numeralStyle;

    const runTransform = (target: Node) => {
      if (isMutatingRef.current) return;
      isMutatingRef.current = true;
      try {
        if (target.nodeType === Node.TEXT_NODE) {
          const val = target.nodeValue;
          if (
            val &&
            hasConvertibleDigits(val, activeStyleRef.current) &&
            !isNodeExempt(target)
          ) {
            const nextVal = formatDigitsByStyle(val, activeStyleRef.current);
            if (nextVal !== val) {
              target.nodeValue = nextVal;
            }
          }
        } else {
          applyDigitsToTree(target, activeStyleRef.current);
        }
      } finally {
        isMutatingRef.current = false;
      }
    };

    const observer = new MutationObserver((mutations) => {
      if (isMutatingRef.current) return;
      for (const m of mutations) {
        if (m.type === 'characterData') {
          runTransform(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((added) => runTransform(added));
        }
      }
    });

    const startPostHydrationDomTransforms = () => {
      if (!active || observerStarted) return;
      observerStarted = true;
      if (document.body) {
        runTransform(document.body);
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      }
    };

    const schedulePostHydration = () => {
      if (!active) return;
      // Apply CSS variables after initial paint frame
      rafId = window.requestAnimationFrame(() => {
        if (!active) return;
        applyAppearanceToDocument(initialPrefs, false);
        // Wait for any streamed Suspense boundaries to finish hydrating before touching text nodes
        settleTimer = window.setTimeout(() => {
          startPostHydrationDomTransforms();
        }, 300);
      });
    };

    const onWindowLoad = () => schedulePostHydration();
    if (document.readyState === 'complete') {
      schedulePostHydration();
    } else {
      window.addEventListener('load', onWindowLoad, { once: true });
    }

    const handleAppearanceEvent = (e: Event) => {
      const detail = (e as CustomEvent<AppearancePreferences>).detail;
      if (detail?.numeralStyle) {
        activeStyleRef.current = detail.numeralStyle;
        if (observerStarted && document.body) {
          runTransform(document.body);
        }
      }
    };

    window.addEventListener('appearance-change', handleAppearanceEvent);

    let lastSyncedUid: string | null = null;
    const syncFromServer = async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) return;
        const res = await fetch('/api/settings/appearance', { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.appearance) {
          const clean = sanitizeAppearance(data.appearance);
          activeStyleRef.current = clean.numeralStyle;
          applyAppearanceToDocument(clean, true);
        }
      } catch (err) {
        console.error('Appearance sync error:', err);
      }
    };

    const unsub = onAnyAuthStateChanged((user) => {
      if (!user) {
        lastSyncedUid = null;
        return;
      }
      if (user.uid === lastSyncedUid) return;
      lastSyncedUid = user.uid;
      syncFromServer();
    });

    return () => {
      active = false;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      window.removeEventListener('load', onWindowLoad);
      observer.disconnect();
      window.removeEventListener('appearance-change', handleAppearanceEvent);
      unsub();
    };
  }, []);

  return null;
}
