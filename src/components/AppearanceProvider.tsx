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

function applyDigitsToTree(root: Node, style: NumeralStyleId) {
  if (typeof document === 'undefined') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current: Node | null = walker.nextNode();

  while (current) {
    const textVal = current.nodeValue;
    if (textVal && /\d|[٠-٩]|[۰-۹]/.test(textVal) && !isNodeExempt(current)) {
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
    const localPrefs = readLocalAppearance();
    const initialPrefs = localPrefs || DEFAULT_APPEARANCE;
    activeStyleRef.current = initialPrefs.numeralStyle;
    applyAppearanceToDocument(initialPrefs, false);

    const runTransform = (target: Node) => {
      if (isMutatingRef.current) return;
      isMutatingRef.current = true;
      try {
        if (target.nodeType === Node.TEXT_NODE) {
          const val = target.nodeValue;
          if (val && /\d|[٠-٩]|[۰-۹]/.test(val) && !isNodeExempt(target)) {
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

    if (document.body) {
      runTransform(document.body);
    }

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

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    const handleAppearanceEvent = (e: Event) => {
      const detail = (e as CustomEvent<AppearancePreferences>).detail;
      if (detail?.numeralStyle) {
        activeStyleRef.current = detail.numeralStyle;
        if (document.body) {
          runTransform(document.body);
        }
      }
    };

    window.addEventListener('appearance-change', handleAppearanceEvent);

    let active = true;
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
      if (user) {
        syncFromServer();
      }
    });

    return () => {
      active = false;
      observer.disconnect();
      window.removeEventListener('appearance-change', handleAppearanceEvent);
      unsub();
    };
  }, []);

  return null;
}
