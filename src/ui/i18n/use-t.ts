import { useCallback } from 'react';
import { useStore } from '../state/store';
import { translate, type Params } from '.';

export type T = (key: string, params?: Params) => string;

export function useT(): T {
  const locale = useStore((s) => s.locale);
  return useCallback((key: string, params?: Params) => translate(locale, key, params), [locale]);
}
