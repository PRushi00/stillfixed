/**
 * frontend/tallButton.jsx - a button at least 44 px tall that looks like Jira's own.
 *
 * UI Kit's Button is always 32 px and has no height prop, which is too small to
 * tap reliably on a phone (BUG-002). Pressable is Atlassian's primitive "for
 * building custom buttons" (https://developer.atlassian.com/platform/forge/ui-kit/components/pressable/):
 * it is a real <button>, so Tab, Enter, Space and the focus ring come with it.
 * Styling uses design tokens only (https://developer.atlassian.com/platform/forge/ui-kit/components/xcss/).
 */
import React from 'react';
import { Pressable, Text, xcss } from '@forge/react';

// Jira's buttons: 6 px corners (radius.medium), 12 px side padding, medium-weight 14 px text.
// max-content: like Button, never narrower than its label, so a narrow table column grows instead of the button spilling out.
const shape = { minHeight: '44px', minWidth: 'max-content', borderRadius: 'radius.medium' };

const STYLES = {
  primary: xcss({
    ...shape,
    backgroundColor: 'color.background.brand.bold',
    color: 'color.text.inverse',
    ':hover': { backgroundColor: 'color.background.brand.bold.hovered' },
    ':active': { backgroundColor: 'color.background.brand.bold.pressed' },
  }),
  default: xcss({
    ...shape,
    backgroundColor: 'color.background.neutral.subtle',
    color: 'color.text.subtle',
    borderWidth: 'border.width',
    borderStyle: 'solid',
    borderColor: 'color.border',
    ':hover': { backgroundColor: 'color.background.neutral.subtle.hovered' },
    ':active': { backgroundColor: 'color.background.neutral.subtle.pressed' },
  }),
  disabled: xcss({
    ...shape,
    backgroundColor: 'color.background.disabled',
    color: 'color.text.disabled',
  }),
};

// Same props as the Button calls it replaces: appearance ('primary' or default), isDisabled, onClick, text.
const TallButton = ({ appearance = 'default', isDisabled = false, onClick, children }) => (
  <Pressable
    xcss={STYLES[isDisabled ? 'disabled' : appearance]}
    paddingInline="space.150"
    isDisabled={isDisabled}
    onClick={onClick}
  >
    <Text as="span" weight="medium" color="inherit">
      {children}
    </Text>
  </Pressable>
);

export default TallButton;
