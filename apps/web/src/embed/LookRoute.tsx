import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { parsePeekParams, type PeekDeps } from './peek';
import { defaultPeekDeps } from './PeekRoute';
import { LookApp } from './LookApp';

/** `/embed/look?shop=pk_…&product=…` (D55): a transparent page that fills the frame the theme gives a product photo. */
export function LookRoute(): ReactNode {
  const { search } = useLocation();
  const [params] = useState(() => parsePeekParams(search));
  const [deps] = useState<PeekDeps>(defaultPeekDeps);
  useEffect(() => {
    for (const el of [document.documentElement, document.body]) {
      el.style.background = 'transparent';
      el.style.overflow = 'hidden';
      el.style.height = '100%';
    }
    document.body.style.margin = '0';
    const root = document.body.firstElementChild as HTMLElement | null;
    if (root) root.style.height = '100%';
  }, []);
  return <LookApp params={params} deps={deps} />;
}
