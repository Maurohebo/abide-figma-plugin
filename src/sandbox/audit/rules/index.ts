import { logoRule } from './brand';
import { colorRule } from './color';
import { detachedRule, foreignInstanceRule, overrideRule } from './components';
import { effectsRule } from './effects';
import { foreignStyleRule, foreignVariableRule } from './origin';
import { radiusRule } from './radius';
import { spacingRule } from './spacing';
import { strokeRule } from './stroke';
import { primitiveDirectRule, scopeMismatchRule } from './tokens';
import type { Rule } from './types';
import { typographyRule } from './typography';

/** Registered rules, in report order. New rules are added here. */
export const ALL_RULES: Rule[] = [
  colorRule,
  spacingRule,
  radiusRule,
  strokeRule,
  typographyRule,
  effectsRule,
  foreignVariableRule,
  foreignStyleRule,
  foreignInstanceRule,
  detachedRule,
  overrideRule,
  logoRule,
  primitiveDirectRule,
  scopeMismatchRule,
];
