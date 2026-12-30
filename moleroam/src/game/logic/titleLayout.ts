import type { Layout } from './layout';
import { verticalOffset } from './layout';

/** Vertical anchors of the Title in canvas coordinates (docs/spec/title-demo.md "Title layout"); x is the centre. */
export interface TitleLayout {
    portrait: boolean;
    nameY: number;
    /** The row of rule marks (mole ✓ +10, cat ✗ -20). */
    rulesY: number;
    ruleSize: number;
    buttonY: number;
}

const POSITIONS = {
    landscape: { name: 150, rules: 270, ruleSize: 44, button: 620 },
    portrait: { name: 230, rules: 390, ruleSize: 40, button: 900 },
} as const;

/**
 * Horizontal layout of the rule mark row (docs/spec/title-demo.md "Title layout"): each group's centre
 * from the screen centre, the icon and the label from the group centre, and the icon's scale.
 */
export const RULE_GAP_X = 160;
export const RULE_ICON_X = -96;
export const RULE_TEXT_X = 56;
export const RULE_ICON_SCALE = 0.85;

export const computeTitleLayout = (layout: Layout): TitleLayout => {
    const portrait = layout.viewH > layout.viewW;
    const pos = portrait ? POSITIONS.portrait : POSITIONS.landscape;
    const dy = verticalOffset(layout);
    return {
        portrait,
        nameY: pos.name + dy,
        rulesY: pos.rules + dy,
        ruleSize: pos.ruleSize,
        buttonY: pos.button + dy,
    };
};
