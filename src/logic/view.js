/**
 * view.js - the two admin-dependent controls on the ticket panel, worked out the
 * same way for EVERY reply that replaces the panel's view (BUG-033): before, only
 * getCheck set canReroute, so "Re-route to" vanished after "No" or "Next step now"
 * until a reload.
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`.
 */
import { canReroute } from './escalation.js';
import { mayMarkWorkaround, needsAdminCheck } from './workaround.js';

/** Does either control depend on whether this viewer is a project admin? (Then the caller asks Jira.) */
export const needsAdmin = (check, accountId) => canReroute(check) || needsAdminCheck(check, accountId);

/**
 * @param {{check: object|null, accountId: string, isAdmin: boolean}} args - isAdmin from Jira, asked as the user
 * @returns {{canReroute: boolean, canMarkWorkaround: boolean}}
 */
export function panelFlags({ check, accountId, isAdmin }) {
  return {
    canReroute: canReroute(check) && isAdmin === true,
    canMarkWorkaround: mayMarkWorkaround({ check, accountId, isAdmin }),
  };
}
